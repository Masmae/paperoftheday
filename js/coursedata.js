// Loading the course: the syllabus (learn/curriculum.json with each unit's added advanced lessons,
// data/learn/extras.json), the optional links (learn/links.json), what has been written
// (data/lessons/index.json), the review prompts and the glossary, and single lessons, Methods notes,
// archived reference topics and journal clubs on demand. Cached for the life of the page; the
// service worker keeps copies offline.
import { getJSON } from "./dom.js";
import { validateChapter, validateLesson, validateReference, validateClub } from "./schema.js";
import { withExtras, lessonMap } from "./curriculum.js";
import { buildTree } from "./tree.js";
import { VOCAB } from "./topics.js";

let base = null;
/**
 * { curriculum (with extras), tree (js/tree.js), links, books (the reading list, learn/books.json), index, specs: Map id → lesson (track, unit, n),
 *   written: { lessons, methods, references }: Sets of published ids, archived: Set of first-syllabus lessons with an archived text }
 */
export function loadCourse() {
  return (base ??= (async () => {
    const [cur, tree, extras, links, index, archive, books] = await Promise.all([
      getJSON("learn/curriculum.json"), getJSON("learn/tree.json"), getJSON("data/learn/extras.json").catch(() => null), getJSON("learn/links.json").catch(() => ({ methods: {} })),
      getJSON("data/lessons/index.json").catch(() => ({})), getJSON("data/learn/index.json").catch(() => ({ lessons: {} })),
      getJSON("learn/books.json").catch(() => ({ tracks: {} })),
    ]);
    const curriculum = withExtras(cur, extras);
    const ix = { lessons: {}, methods: {}, references: {}, clubs: {}, ...index };
    return {
      curriculum, tree: buildTree(tree, curriculum), links, books, index: ix, specs: lessonMap(curriculum),
      written: { lessons: new Set(Object.keys(ix.lessons)), methods: new Set(Object.keys(ix.methods)), references: new Set(Object.keys(ix.references)) },
      archived: new Set(Object.keys(archive.lessons ?? {})),
    };
  })().catch((e) => { base = null; throw e; }));
}
/** Forget the cached course (after an advanced lesson was added or written). */
export const reloadCourse = () => { base = null; cache.clear(); return loadCourse(); };

const cache = new Map();
const once = (key, f) => { if (!cache.has(key)) cache.set(key, f().catch((e) => { cache.delete(key); throw e; })); return cache.get(key); };

/** A published lesson, or null if it isn't written or doesn't validate. */
export const loadChapter = (id) => once(`l:${id}`, async () => {
  const { curriculum, written } = await loadCourse();
  if (!written.lessons.has(id)) return null;
  const C = await getJSON(`data/lessons/${id}.json`);
  return validateChapter(C, { curriculum }).errors.length ? null : C;
});
/** A Methods note (a lesson of the December 2026 course), or null. */
export const loadMethod = (id) => once(`m:${id}`, async () => {
  const { written } = await loadCourse();
  if (!written.methods.has(id)) return null;
  const L = await getJSON(`data/methods/${id}.json`);
  return validateLesson(L).errors.length ? null : L;
});
export const loadReference = (id) => once(`r:${id}`, async () => {
  const { written } = await loadCourse();
  if (!written.references.has(id)) return null;
  const R = await getJSON(`data/reference/${id}.json`);
  return validateReference(R).errors.length ? null : R;
});
export const loadClub = (id) => once(`c:${id}`, async () => {
  const { index } = await loadCourse();
  const c = index.clubs?.[id];
  if (!c) return null;
  const C = await getJSON(`data/club/${c.date}.json`);
  return validateClub(C).errors.length ? null : C;
});
/** Review prompts by key (a lesson id, or a Methods note's skill): { key → [items] }. */
export const loadItems = () => once("items", async () => (await getJSON("data/lessons/items.json").catch(() => ({ items: {} }))).items ?? {});
/** Every glossary term: lessons, Methods notes, reference topics, and the paper topic vocabulary. */
export const loadGlossary = () => once("glossary", async () => {
  const terms = (await getJSON("data/lessons/glossary.json").catch(() => ({ terms: [] }))).terms ?? [];
  const have = new Set(terms.map((t) => t.term.toLowerCase()));
  for (const v of VOCAB) if (!have.has(v.label.toLowerCase())) terms.push({ term: v.label, definition: v.def, from: [{ kind: "concept", id: v.id, title: v.label }] });
  return terms.sort((a, b) => a.term.localeCompare(b.term, undefined, { sensitivity: "base" }));
});
/** The papers archive (rows with tags), newest first. */
export const loadArchive = () => once("archive", async () => (await getJSON("data/archive.json")).papers ?? []);
/** A term lookup for a lesson: its own glossary first, then the shared one. */
export async function termLookup(local = []) {
  const all = await loadGlossary().catch(() => []);
  const map = new Map([...all, ...local].map((g) => [g.term.toLowerCase(), g]));
  return (t) => map.get(String(t).toLowerCase()) ?? map.get(String(t).toLowerCase().replace(/s$/, "")) ?? null;
}
