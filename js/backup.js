// Back up and restore what this browser keeps (no DOM): saved papers, reading history, notes and
// highlights, review cards, lesson log, Watching's seen/dismissed, and your watch rules and
// progress. Never the GitHub token. Restoring merges with what's already here; nothing is lost.

/** The localStorage keys (under "potd.") a backup holds. */
export const KEYS = ["saved", "reading", "notes", "srs", "lessonLog", "lessonOpened", "watchState", "readyLessons", "savedHint", "theme", "me"];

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
    case "me": {
      const learn = { ...cur.learn };
      for (const [t, v] of Object.entries(inc.learn ?? {})) learn[t] = { ...learn[t], ...v, done: [...new Set([...(learn[t]?.done ?? []), ...(v.done ?? [])])] };
      return { ...inc, ...cur, learn, watch: cur.watch ?? inc.watch };
    }
    case "theme": case "lessonOpened": case "savedHint": return cur;
    default: return typeof cur === "object" && !Array.isArray(cur) ? { ...inc, ...cur } : cur;
  }
}

/** Checks a parsed backup file; returns its data or throws with a reason. */
export function readBackup(file) {
  if (file?.app !== "paperoftheday" || typeof file.data !== "object" || !file.data) throw new Error("this isn't a Paper of the Day backup");
  return Object.fromEntries(Object.entries(file.data).filter(([k]) => KEYS.includes(k)));
}
