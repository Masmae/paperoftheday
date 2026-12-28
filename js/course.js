// The curriculum and the old syllabus, with no DOM: lesson specs, skills, old-link redirects and
// the one-time migration of this device's old progress. Shared by the app and the tests.
//
// learn/course.json    12 units × 8 core lessons (specs), the skills and their areas
// learn/manifest.json  every old syllabus lesson (199 + added extras) and what became of it

export const lessonsOf = (course) => course.units.flatMap((u) => u.lessons.map((l) => ({ ...l, unit: u })));
export const specOf = (course, id) => lessonsOf(course).find((l) => l.id === id) ?? null;
export const skillOf = (course, id) => course.skills.find((s) => s.id === id) ?? null;
export const areaLabel = (course, area) => course.areas.find((a) => a.id === area)?.label ?? area;

/**
 * Where an old lesson link goes (#/learn/lesson/bio-042 and the like). Rewritten and merged topics
 * go to their core lesson, unless that isn't written yet and their reference topic is; reference
 * topics go to the Reference library. Returns { href, entry } or null for an unknown id.
 * `written` is { lessons: Set, references: Set } of published ids.
 */
export function redirectOld(id, manifest, written = { lessons: new Set(), references: new Set() }) {
  const entry = manifest.entries.find((e) => e.id === id);
  if (!entry) return null;
  if (entry.target && (written.lessons.has(entry.target) || !(entry.reference && written.references.has(entry.reference))))
    return { href: `#/learn/lesson/${entry.target}`, entry };
  return { href: `#/learn/ref/${entry.reference}`, entry };
}

/** Old syllabus entries that became part of a core lesson or reference topic (for "from the old course"). */
export const oldEntriesFor = (manifest, id) => manifest.entries.filter((e) => e.target === id || e.reference === id);

export const MIGRATION = 2;

/**
 * Moves this device's progress from the old two-track course, once. `store` is { get(k, d), set(k, v) }
 * over this browser's storage; `oldMe` is the old local copy of data/me.json (its `learn` field held
 * finished lessons). Keeps the record of what you finished (as history: no skill state is awarded,
 * since the lessons were rewritten), moves notes and reading history on old lessons to their archived
 * pages, and stops the old review cards from being scheduled (they stay in backups). Idempotent.
 * Returns true if it migrated.
 */
export function migrate(store, oldMe, manifest, today) {
  if ((store.get("migrated", 0) ?? 0) >= MIGRATION) return false;
  const known = new Set(manifest.entries.map((e) => e.id));
  const done = [...new Set(Object.values(oldMe?.learn ?? {}).flatMap((t) => t?.done ?? []))].filter((id) => known.has(id)).sort();
  const log = store.get("lessonLog", {}) ?? {};
  const legacy = { ...store.get("legacy", {}), done, finishedOn: log, cards: Object.keys(store.get("srs", {}) ?? {}).length, migrated: today };
  store.set("legacy", legacy);
  const move = (key) => {
    const all = store.get(key, null);
    if (!all) return;
    const out = {};
    for (const [href, v] of Object.entries(all)) {
      const m = href.match(/^#\/learn\/lesson\/(.+)$/);
      out[m && known.has(m[1]) ? `#/learn/archive/${m[1]}` : href] = v;
    }
    store.set(key, out);
  };
  move("notes");
  move("reading");
  store.set("migrated", MIGRATION);
  return true;
}
