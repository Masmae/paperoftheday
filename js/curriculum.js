// The syllabus with no DOM: learn/curriculum.json (two tracks of units and lessons, the user's own
// syllabus, expanded), the advanced lessons added per unit (data/learn/extras.json), what to read
// next, the writing order, old links, and the one-time migration of this device's progress.
// Shared by the app, the writer (scripts/lessons.mjs) and the tests.

export const TRACKS = { bio: "Biology", ml: "AI" };

/** The curriculum with each unit's added advanced lessons (extra: true) appended. Doesn't change its inputs. */
export function withExtras(curriculum, extras = null) {
  const add = extras?.units ?? {};
  return { ...curriculum, tracks: curriculum.tracks.map((t) => ({ ...t, units: t.units.map((u) => (add[u.id]?.length
    ? { ...u, lessons: [...u.lessons, ...add[u.id].filter((x) => !u.lessons.some((l) => l.id === x.id)).map((x) => ({ ...x, extra: true }))] } : u)) })) };
}

/** Every lesson, in track order: { ...lesson, track, unit (the unit object), n (1-based position in its unit) }. */
export function lessonsOf(curriculum) {
  return curriculum.tracks.flatMap((t) => t.units.flatMap((u) => u.lessons.map((l, i) => ({ ...l, track: t.id, unit: u, n: i + 1 }))));
}
export const lessonMap = (curriculum) => new Map(lessonsOf(curriculum).map((l) => [l.id, l]));
export const unitOf = (curriculum, id) => curriculum.tracks.flatMap((t) => t.units.map((u) => ({ ...u, track: t.id }))).find((u) => u.id === id) ?? null;
/** "Unit 7" style numbering within a track. */
export const unitNumber = (curriculum, unitId) => {
  for (const t of curriculum.tracks) { const i = t.units.findIndex((u) => u.id === unitId); if (i >= 0) return i + 1; }
  return null;
};

/**
 * What to read next in a track: the first written lesson you haven't read, in syllabus order
 * (advanced extras only after the unit's core). `written` and `read` are Sets of ids. Null when
 * every written lesson in the track is read.
 */
export function nextLesson(curriculum, track, written, read) {
  const t = curriculum.tracks.find((x) => x.id === track);
  if (!t) return null;
  for (const u of t.units) {
    const order = [...u.lessons.filter((l) => !l.extra), ...u.lessons.filter((l) => l.extra)];
    for (const l of order) if (written.has(l.id) && !read.has(l.id)) return { ...l, track, unit: u };
  }
  return null;
}

/**
 * The writing order: two biology lessons, then one AI lesson, each track in its own syllabus order
 * (advanced extras are written on demand, not in this queue). `first` ids go to the front.
 */
export function writingOrder(curriculum, first = []) {
  const track = (id) => lessonsOf(curriculum).filter((l) => l.track === id && !l.extra).map((l) => l.id);
  const bio = track("bio"), ml = track("ml");
  const out = [];
  while (bio.length || ml.length) {
    for (let k = 0; k < 2 && bio.length; k++) out.push(bio.shift());
    if (ml.length) out.push(ml.shift());
  }
  return [...first.filter((id) => out.includes(id)), ...out.filter((id) => !first.includes(id))];
}

/**
 * Where an address of an older version of the app goes now, or null if it's current. `hash` is
 * location.hash; `links` is learn/links.json; `known` is the Set of curriculum lesson ids;
 * `methods` the Set of published Methods notes.
 */
export function redirect(hash, { links, known, methods = new Set() }) {
  const [, page = "", a, b] = String(hash || "#/").split("/");
  const lessonFor = (u) => links?.methods?.[u]?.lessons?.[0];
  if (page === "session") {
    if (a === "club" && b) { const date = links?.clubs?.[b]; return date ? `#/day/${date}` : "#/"; }
    return "#/learn";
  }
  if (page === "watching" && (!a || a === "new" || a === "all")) return "#/library/watching";
  if (page === "library" && (a === "notebook" || a === "week")) return "#/notebook";
  if (page === "library" && a === "history") return "#/library/all";
  if (page !== "learn") return null;
  if (["map", "track", "reference", "club"].includes(a)) return "#/learn";
  if (a === "practice") return "#/learn/review";
  if (a === "lesson" && b && !known.has(b)) {
    if (/^u\d{2}-\d{2}$/.test(b)) return methods.has(b) ? `#/learn/methods/${b}` : lessonFor(b) ? `#/learn/lesson/${lessonFor(b)}` : "#/learn";
    if (/^ref-/.test(b) && known.has(b.slice(4))) return `#/learn/lesson/${b.slice(4)}`;
    return "#/learn";
  }
  if (a === "ref" && b && !links?.references?.[b]) return known.has(b.replace(/^ref-/, "")) ? `#/learn/lesson/${b.replace(/^ref-/, "")}` : "#/learn";
  return null;
}

export const MIGRATION = 3;

/**
 * Moves this device's progress into this version, once (idempotent). `store` is { get(k, d), set(k, v) }
 * over this browser's storage; `oldMe` is the old local copy of data/me.json (whose `learn` field
 * held finished lessons of the first syllabus); `known` is the Set of curriculum lesson ids.
 *  - From the first syllabus (before December 2026): finished lessons become read lessons under the
 *    same ids (marked from: "v1"); notes and reading history on those old lesson pages move to their
 *    archived versions (#/learn/archive/<id>), which are still readable.
 *  - From the December 2026 course: its lessons are now Methods notes; notes and history move to
 *    #/learn/methods/<id>; finished ones stay finished (potd.finished); the review schedule is kept.
 * Saved papers, notes, highlights, reading history and review history are never dropped.
 */
export function migrate(store, oldMe, known, today) {
  const at = store.get("migrated", 0) ?? 0;
  if (at >= MIGRATION) return false;
  const move = (key, rule) => {
    const all = store.get(key, null);
    if (!all) return;
    const out = {};
    for (const [href, v] of Object.entries(all)) {
      const to = rule(href) ?? href;
      out[to] = out[to] && typeof v === "object" && !Array.isArray(v) ? { ...v, ...out[to] } : v;
    }
    store.set(key, out);
  };
  if (at < 2) {
    // The first syllabus's progress (the step every older device went through).
    const done = [...new Set(Object.values(oldMe?.learn ?? {}).flatMap((t) => t?.done ?? []))].filter((id) => known.has(id)).sort();
    store.set("legacy", { ...store.get("legacy", {}), done, finishedOn: store.get("lessonLog", {}) ?? {}, cards: Object.keys(store.get("srs", {}) ?? {}).length, migrated: today });
    const archived = (href) => { const m = href.match(/^#\/learn\/lesson\/(.+)$/); return m && known.has(m[1]) ? `#/learn/archive/${m[1]}` : null; };
    move("notes", archived);
    move("reading", archived);
  }
  // The December 2026 course's lessons are Methods notes now.
  const methods = (href) => { const m = href.match(/^#\/learn\/lesson\/(u\d{2}-\d{2})$/); return m ? `#/learn/methods/${m[1]}` : null; };
  move("notes", methods);
  move("reading", methods);
  // Lessons finished in the first syllabus count as read, under their original ids.
  const legacy = store.get("legacy", {}) ?? {};
  const chapters = { ...store.get("chapters", {}) };
  const day = (x) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}/.test(x) ? x.slice(0, 10) : null);
  for (const id of legacy.done ?? []) if (known.has(id) && !chapters[id]?.read) chapters[id] = { ...chapters[id], read: day(legacy.finishedOn?.[id]) ?? legacy.migrated ?? today, from: "v1" };
  store.set("chapters", chapters);
  store.set("migrated", MIGRATION);
  return true;
}
