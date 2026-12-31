// The course in reading order (learn/tree.json), with no DOM: parts, chapters, lessons, each after
// everything it builds on; an indented lesson goes deeper into the one above it. Shared by the app,
// the writer (scripts/lessons.mjs) and the tests.
import { lessonsOf } from "./curriculum.js";

const LINE = /^( *)((?:bio|ml)-[a-z0-9-]+)(?: < (.+))?$/;

/**
 * { areas: [{ track, part, n (chapter number in its track), title, about, nodes }], nodes: Map id → { id, depth, parent, needs, children, area } }.
 * `children` are the lessons that build on this one directly. A lesson the learner added that has no
 * place yet follows the last lesson of its unit.
 */
export function buildTree(file, curriculum) {
  const lessons = lessonsOf(curriculum), known = new Map(lessons.map((l) => [l.id, l])), nodes = new Map(), count = {};
  const placed = new Set(file.areas.flatMap((a) => a.lessons.map((x) => x.match(LINE)?.[2])));
  const loose = lessons.filter((l) => l.extra && !placed.has(l.id));
  const last = new Map([...placed].filter((id) => known.has(id) && !known.get(id).extra).map((id) => [known.get(id).unit.id, id]));      // each unit's last lesson in reading order
  const areas = file.areas.map(({ track, part, title, about, lessons: lines }) => {
    const area = { track, part, n: (count[track] = (count[track] ?? 0) + 1), title, about, nodes: [] }, path = [];
    const add = (id, depth, needs = []) => {
      const node = { id, depth, parent: path[depth - 1] ?? null, needs, children: [], area };
      path.length = depth; path[depth] = id;
      nodes.set(id, node); area.nodes.push(node);
    };
    for (const line of lines) {
      const [, indent, id, needs] = line.match(LINE) ?? [];
      if (!known.has(id)) continue;
      add(id, indent.length / 2, needs?.split(" "));
      if (last.get(known.get(id).unit.id) === id) for (const x of loose) if (x.unit.id === known.get(id).unit.id) add(x.id, 1);
    }
    return area;
  });
  const tree = { areas, nodes };
  for (const id of nodes.keys()) for (const b of buildsOn(tree, id)) nodes.get(b)?.children.push(id);
  return tree;
}

/** What a lesson builds on: the one above it, then the others it needs. */
export const buildsOn = (tree, id) => { const n = tree.nodes.get(id); return n ? [n.parent, ...n.needs].filter(Boolean) : []; };

/** The order lessons are written in: the reading order, Biology and AI in turn. The learner's own additions are written on demand, not in this queue. */
export function writingOrder(tree, extras = new Set()) {
  const queue = (track) => [...tree.nodes.values()].filter((n) => n.area.track === track && !extras.has(n.id)).map((n) => n.id);
  const bio = queue("bio"), ml = queue("ml"), out = [];
  while (bio.length || ml.length) out.push(...bio.splice(0, 1), ...ml.splice(0, 1));
  return out;
}

/**
 * What to read next in a track: the next lesson after `after` in reading order, and from the top when
 * there is none. Only written, unread lessons; null when there are none.
 */
export function nextLesson(tree, track, written, read, after = null) {
  const order = tree.areas.filter((a) => a.track === track).flatMap((a) => a.nodes.map((n) => n.id));
  const at = order.indexOf(after) + 1;
  return [...order.slice(at), ...order.slice(0, at)].find((id) => id !== after && written.has(id) && !read.has(id)) ?? null;
}
