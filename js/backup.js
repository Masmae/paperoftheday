// Back up and restore what this browser keeps (no DOM): saved papers, reading history, notes and
// highlights, your notebook (ideas, research checks), your feedback on lessons, your learning (lessons read, answers, the
// review schedule), the history kept from older versions (skill states, sessions, the first
// syllabus), Watching's seen/dismissed, and your watch rules. Never the GitHub token. Restoring
// merges with what's already here; nothing is lost. Old backup files restore too.
const STATES = ["none", "introduced", "practicing", "understood", "retained"];

/** The localStorage keys (under "potd.") a backup holds. */
export const KEYS = ["saved", "reading", "notes", "ideas", "chapters", "answers", "feedback", "lastTrack", "listenRate", "retrieval", "finished", "notebook",
  "skills", "session", "clubs", "clubLog", "sessionLog", "misses", "sessionMode", "readerDepth", "challengeSeen",
  "legacy", "legacyMe", "migrated", "srs", "lessonLog", "watchState", "savedHint", "theme", "me"];

/** A backup file's contents from a getter for each key. */
export function makeBackup(get, now = new Date().toISOString()) {
  const data = {};
  for (const k of KEYS) { const v = get(k); if (v != null) data[k] = v; }
  return { app: "paperoftheday", version: 1, exported: now, data };
}

const later = (a, b) => (String(a ?? "") >= String(b ?? "") ? a : b);
const RANK = { opened: 0, reading: 1, read: 2 };

/** Merges a backup's value for `key` into the current one. */
export function mergeKey(key, cur, inc) {
  if (inc == null) return cur;
  if (cur == null) return inc;
  switch (key) {
    case "saved": { const urls = new Set(cur.map((s) => s.url)); return [...cur, ...inc.filter((s) => !urls.has(s.url))]; }
    case "reading": {
      const out = { ...cur };
      for (const [href, r] of Object.entries(inc)) {
        const c = out[href];
        if (!c) { out[href] = r; continue; }
        const best = (RANK[r.state] ?? 0) > (RANK[c.state] ?? 0) ? r : c;
        out[href] = { ...c, ...r, state: best.state, readAt: best.readAt ?? null, seen: later(c.seen, r.seen), opened: [c.opened, r.opened].filter(Boolean).sort()[0] ?? null };
      }
      return out;
    }
    case "notes": {
      const out = { ...cur };
      for (const [href, n] of Object.entries(inc)) {
        const c = out[href];
        if (!c) { out[href] = n; continue; }
        const newer = String(n.updated ?? "") > String(c.updated ?? "") ? n : c;
        const texts = new Set((c.highlights ?? []).map((x) => x.text));
        out[href] = { ...c, ...n, takeaway: newer.takeaway || c.takeaway || n.takeaway, highlights: [...(c.highlights ?? []), ...(n.highlights ?? []).filter((x) => !texts.has(x.text))], updated: later(c.updated, n.updated) };
      }
      return out;
    }
    case "srs": {
      const out = { ...cur };
      for (const [id, c] of Object.entries(inc)) if (!out[id] || String(c.last ?? c.due ?? "") > String(out[id].last ?? out[id].due ?? "")) out[id] = c;
      return out;
    }
    case "feedback": {
      const out = { ...cur };
      for (const [id, f] of Object.entries(inc)) if (!out[id] || String(f.updated ?? "") > String(out[id].updated ?? "")) out[id] = f;
      return out;
    }
    case "me": return { ...inc, ...cur, watch: cur.watch ?? inc.watch };
    case "skills": {
      // Per skill, the further state wins (ties: the longer evidence log).
      const out = { ...cur };
      const rank = (r) => STATES.indexOf(r?.state ?? "none");
      for (const [k, r] of Object.entries(inc)) if (!out[k] || rank(r) > rank(out[k]) || (rank(r) === rank(out[k]) && (r.log?.length ?? 0) > (out[k].log?.length ?? 0))) out[k] = r;
      return out;
    }
    case "retrieval": {
      const out = { ...cur };
      for (const [k, e] of Object.entries(inc)) if (!out[k] || String(e.last ?? "") > String(out[k].last ?? "")) out[k] = e;
      return out;
    }
    case "notebook": {
      const ids = (xs) => new Set((xs ?? []).map((x) => x.id));
      const have = { checks: ids(cur.checks), entries: ids(cur.entries) };
      return { ...inc, ...cur, checks: [...(cur.checks ?? []), ...(inc.checks ?? []).filter((x) => !have.checks.has(x.id))], entries: [...(cur.entries ?? []), ...(inc.entries ?? []).filter((x) => !have.entries.has(x.id))] };
    }
    case "ideas": { const ids = new Map(cur.map((x) => [x.id, x])); for (const x of inc) if (!ids.has(x.id) || String(x.updated ?? "") > String(ids.get(x.id).updated ?? "")) ids.set(x.id, x); return [...ids.values()].sort((a, b) => String(b.at ?? "").localeCompare(String(a.at ?? ""))); }
    case "chapters": {
      const out = { ...cur };
      for (const [id, c] of Object.entries(inc)) out[id] = { ...c, ...out[id], read: out[id]?.read ?? c.read ?? null, opened: [out[id]?.opened, c.opened].filter(Boolean).sort()[0] ?? null };
      return out;
    }
    case "answers": { const out = { ...cur }; for (const [id, a] of Object.entries(inc)) out[id] = { ...a, ...out[id] }; return out; }
    case "misses": { const key = (x) => `${x.d}|${x.where}|${x.text}`; const seen = new Set(cur.map(key)); return [...inc.filter((x) => !seen.has(key(x))), ...cur].slice(-150); }
    case "lastTrack": case "listenRate": case "theme": case "savedHint": case "session": case "clubs": case "legacy": case "legacyMe": case "migrated": case "sessionMode": case "readerDepth": return cur;
    default: return typeof cur === "object" && !Array.isArray(cur) ? { ...inc, ...cur } : cur;
  }
}

/** Checks a parsed backup file; returns its data or throws with a reason. */
export function readBackup(file) {
  if (file?.app !== "paperoftheday" || typeof file.data !== "object" || !file.data) throw new Error("this isn't a Paper of the Day backup");
  return Object.fromEntries(Object.entries(file.data).filter(([k]) => KEYS.includes(k)));
}
