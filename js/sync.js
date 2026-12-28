// Your watch rules live in data/me.json in the repo (public), so the daily run can use them.
// Learning progress, answers and notes never go there: they stay in this browser (js/progress.js). The app writes it through the GitHub API with a token you paste once;
// the token stays in this browser only. Without a token everything still works on this device.
const REPO = "Masmae/paperoftheday";
const PATH = "data/me.json";
const API = `https://api.github.com/repos/${REPO}/contents/${PATH}`;
const LS = "potd.";

const local = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(LS + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch { /* ignore */ } },
  del(k) { try { localStorage.removeItem(LS + k); } catch { /* ignore */ } },
};

export const EMPTY = { version: 1, watch: null };
let me = local.get("me", null);
let status = { state: "local", message: "" };       // local | synced | saving | error
const listeners = new Set();
const emit = () => listeners.forEach((f) => f(me, status));
export const onChange = (f) => { listeners.add(f); return () => listeners.delete(f); };

export const getToken = () => local.get("ghToken", "");
export const getMe = () => me ?? structuredClone(EMPTY);
export const getStatus = () => status;

const b64encode = (str) => { const bytes = new TextEncoder().encode(str); let bin = ""; for (const b of bytes) bin += String.fromCharCode(b); return btoa(bin); };
const b64decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
const headers = (token) => ({ Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" });

async function fetchRemote(token) {
  const res = await fetch(`${API}?ref=main&t=${Date.now()}`, { headers: headers(token), cache: "no-store" });
  if (res.status === 404) return { data: structuredClone(EMPTY), sha: null };
  if (!res.ok) throw new Error(res.status === 401 ? "token rejected" : `GitHub ${res.status}`);
  const j = await res.json();
  return { data: { ...EMPTY, ...JSON.parse(b64decode(j.content)) }, sha: j.sha };
}

/** Two copies merged: fields prefer `a`. Retired fields (old votes, old lesson progress) are dropped, so they leave the public file. */
function merge(a, b) {
  const { votes: _votes, learn: _learn, ...rest } = { ...b, ...a };
  return { ...rest, watch: a.watch ?? b.watch };
}

/** Load: the repo copy (fresh via the API with a token, else the published file), merged with this device's copy. */
export async function load() {
  const token = getToken();
  try {
    if (token) {
      const { data } = await fetchRemote(token);
      me = me ? { ...merge(me, data), watch: data.watch ?? me.watch } : data;   // rules: the repo copy is newest
      status = { state: "synced", message: "" };
    } else {
      const r = await fetch(`${PATH}?t=${Date.now()}`, { cache: "no-store" });
      const data = r.ok ? { ...EMPTY, ...(await r.json()) } : structuredClone(EMPTY);
      me = me ? { ...merge(me, data), watch: data.watch ?? me.watch } : data;   // rules: the repo copy is newest
      status = { state: "local", message: "" };
    }
  } catch (e) {
    me = me ?? structuredClone(EMPTY);
    status = { state: "error", message: e.message };
  }
  local.set("me", me);
  emit();
  return me;
}

let queue = Promise.resolve();
/**
 * Change your data: `mutate(copy)` edits a copy in place. Applied locally at once, then
 * committed to the repo (re-applied on top of the latest remote copy if it changed meanwhile).
 * `mutate` may run more than once, so it must set values (not toggle them).
 */
export function update(mutate, message = "Update preferences from the app") {
  const next = structuredClone(getMe());
  mutate(next);
  me = next; local.set("me", me);
  const token = getToken();
  if (!token) { status = { state: "local", message: "" }; emit(); return Promise.resolve(); }
  status = { state: "saving", message: "" }; emit();
  queue = queue.then(async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const { data, sha } = await fetchRemote(token);
        const merged = merge(me, data);
        mutate(merged);
        const res = await fetch(API, {
          method: "PUT", headers: { ...headers(token), "Content-Type": "application/json" },
          body: JSON.stringify({ message, content: b64encode(JSON.stringify(merged, null, 1) + "\n"), branch: "main", ...(sha ? { sha } : {}) }),
        });
        if (res.status === 409 || res.status === 422) continue;     // someone else committed; retry on the new copy
        if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "token can't write to the repo" : `GitHub ${res.status}`);
        me = merged; local.set("me", me);
        status = { state: "synced", message: "" }; emit();
        return;
      } catch (e) { status = { state: "error", message: e.message }; emit(); return; }
    }
    status = { state: "error", message: "couldn't save, try again" }; emit();
  });
  return queue;
}

export async function setToken(token) {
  token = token.trim();
  if (!token) { local.del("ghToken"); status = { state: "local", message: "" }; emit(); return true; }
  try { await fetchRemote(token); } catch (e) { status = { state: "error", message: e.message }; emit(); return false; }
  local.set("ghToken", token);
  await load();
  // Push anything this device collected before the token was added.
  await update(() => {}, "Sync preferences from a device");
  return status.state === "synced";
}

// ---- On demand: ask GitHub Actions to write something now (.github/workflows/ondemand.yml) ----

/**
 * Start a job (needs the token): kind "summary" (id = a Watching paper key), "outline" (id = a unit:
 * propose three advanced lessons) or "lesson" (id = a lesson: write it now).
 */
export async function requestWrite(kind, id) {
  const token = getToken();
  if (!token) throw new Error("connect GitHub in Settings first");
  const res = await fetch(`https://api.github.com/repos/${REPO}/dispatches`, {
    method: "POST", headers: { ...headers(token), "Content-Type": "application/json" },
    body: JSON.stringify({ event_type: "ondemand", client_payload: { kind, id } }),
  });
  if (res.status !== 204) throw new Error(res.status === 401 || res.status === 403 || res.status === 404 ? "this token can't start jobs" : `GitHub ${res.status}`);
}

/**
 * Changes a JSON file in the repo: `mutate(copy)` edits the current copy (or `fallback` when the file
 * doesn't exist yet), retried on top of a newer copy if someone committed meanwhile. Returns the new content.
 */
export async function commitJSON(path, mutate, message, fallback = {}) {
  const token = getToken();
  if (!token) throw new Error("connect GitHub in Settings first");
  const url = `https://api.github.com/repos/${REPO}/contents/${path}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const cur = await fetch(`${url}?ref=main&t=${Date.now()}`, { headers: headers(token), cache: "no-store" });
    if (!cur.ok && cur.status !== 404) throw new Error(`GitHub ${cur.status}`);
    const j = cur.ok ? await cur.json() : null;
    const data = j ? JSON.parse(b64decode(j.content)) : structuredClone(fallback);
    mutate(data);
    const res = await fetch(url, { method: "PUT", headers: { ...headers(token), "Content-Type": "application/json" },
      body: JSON.stringify({ message, content: b64encode(JSON.stringify(data, null, 1) + "\n"), branch: "main", ...(j ? { sha: j.sha } : {}) }) });
    if (res.status === 409 || res.status === 422) continue;
    if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "this token can't write to the repo" : `GitHub ${res.status}`);
    return data;
  }
  throw new Error("couldn't save, try again");
}

/** A data file read straight from the repo (fresh, before the site redeploys); null if it isn't there. */
export async function repoJSON(path) {
  const token = getToken();
  if (!token) return null;
  const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=main&t=${Date.now()}`,
    { headers: { ...headers(token), Accept: "application/vnd.github.raw+json" }, cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return res.json();
}
