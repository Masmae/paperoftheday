// Loading the course: the curriculum and manifest (learn/), what has been written (data/lessons/
// index.json, the review items and the glossary), and single lessons, reference topics and journal
// clubs on demand. Everything is cached for the life of the page; the service worker keeps copies offline.
import { getJSON } from "./dom.js";
import { validateLesson, validateReference, validateClub } from "./schema.js";
import { lessonsOf } from "./course.js";
import { VOCAB } from "./topics.js";

let base = null;
/** { course, manifest, index, specs: Map, written: { lessons: Set, references: Set } } */
export function loadCourse() {
  return (base ??= (async () => {
    const [course, manifest, index] = await Promise.all([
      getJSON("learn/course.json"), getJSON("learn/manifest.json"),
      getJSON("data/lessons/index.json").catch(() => ({ lessons: {}, references: {}, clubs: {} })),
    ]);
    const specs = new Map(lessonsOf(course).map((l) => [l.id, l]));
    return { course, manifest, index, specs, written: { lessons: new Set(Object.keys(index.lessons)), references: new Set(Object.keys(index.references)) } };
  })().catch((e) => { base = null; throw e; }));
}

const cache = new Map();
const once = (key, f) => { if (!cache.has(key)) cache.set(key, f().catch((e) => { cache.delete(key); throw e; })); return cache.get(key); };

/** A published lesson merged with its spec (unit, concepts), or null if it isn't written or doesn't validate. */
export const loadLesson = (id) => once(`l:${id}`, async () => {
  const { course, specs, written } = await loadCourse();
  if (!written.lessons.has(id)) return null;
  const L = await getJSON(`data/lessons/${id}.json`);
  if (validateLesson(L, { course }).errors.length) return null;
  return { ...specs.get(id), ...L };
});
export const loadReference = (id) => once(`r:${id}`, async () => {
  const { written, course } = await loadCourse();
  if (!written.references.has(id)) return null;
  const R = await getJSON(`data/reference/${id}.json`);
  return validateReference(R, { course }).errors.length ? null : R;
});
export const loadClub = (id) => once(`c:${id}`, async () => {
  const { index, course } = await loadCourse();
  const c = index.clubs?.[id];
  if (!c) return null;
  const C = await getJSON(`data/club/${c.date}.json`);
  return validateClub(C, { course }).errors.length ? null : C;
});
/** Review items by skill: { skill → [items] }. */
export const loadItems = () => once("items", async () => (await getJSON("data/lessons/items.json").catch(() => ({ items: {} }))).items ?? {});
/** Every glossary term: lessons, reference topics, journal clubs, and the paper topic vocabulary. */
export const loadGlossary = () => once("glossary", async () => {
  const terms = (await getJSON("data/lessons/glossary.json").catch(() => ({ terms: [] }))).terms ?? [];
  const have = new Set(terms.map((t) => t.term.toLowerCase()));
  for (const v of VOCAB) if (!have.has(v.label.toLowerCase())) terms.push({ term: v.label, definition: v.def, from: [{ kind: "concept", id: v.id, title: v.label }] });
  return terms.sort((a, b) => a.term.localeCompare(b.term, undefined, { sensitivity: "base" }));
});
/** Papers that fit each lesson's evidence question: { lessonId → [{ date, also, title }] }, newest first. */
export const loadPaperMatches = () => once("papers", async () => (await getJSON("data/lessons/papers.json").catch(() => ({ lessons: {} }))).lessons ?? {});
/** The papers archive (rows with tags), newest first. */
export const loadArchive = () => once("archive", async () => (await getJSON("data/archive.json")).papers ?? []);
/** A term lookup for a lesson: its own glossary first, then the shared one. */
export async function termLookup(local = []) {
  const all = await loadGlossary().catch(() => []);
  const map = new Map([...all, ...local].map((g) => [g.term.toLowerCase(), g]));
  return (t) => map.get(String(t).toLowerCase()) ?? map.get(String(t).toLowerCase().replace(/s$/, "")) ?? null;
}
