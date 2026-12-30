// The lessons as trees (learn/tree.json), with no DOM: every lesson sits under the one it builds on,
// so a branch starts from one idea and goes deeper on different sides. Shared by the app, the writer
// (scripts/lessons.mjs) and the tests.
import { lessonsOf } from "./curriculum.js";

const LINE = /^( *)((?:bio|ml)-[a-z0-9-]+)(?: < (.+))?$/;

/**
 * { areas: [{ track, title, about, nodes }], nodes: Map id → { id, depth, parent, needs, children, area } }.
 * The advanced lessons the learner added (extras) hang under their unit's first lesson.
 */
export function buildTree(file, curriculum) {
  const lessons = lessonsOf(curriculum), known = new Set(lessons.map((l) => l.id)), nodes = new Map();
  const areas = file.areas.map(({ track, title, about, lessons: lines }) => {
    const area = { track, title, about, nodes: [] }, path = [];
    const add = (id, depth, needs = []) => {
      const node = { id, depth, parent: path[depth - 1] ?? null, needs, children: [], area };
      path.length = depth; path[depth] = id;
      nodes.set(id, node); area.nodes.push(node);
      nodes.get(node.parent)?.children.push(id);
    };
    for (const line of lines) {
      const [, indent, id, needs] = line.match(LINE) ?? [];
      if (!known.has(id)) continue;
      add(id, indent.length / 2, needs?.split(" "));
      const unit = lessons.find((l) => l.id === id).unit;
      if (unit.lessons[0].id === id) for (const x of unit.lessons) if (x.extra) add(x.id, indent.length / 2 + 1);
    }
    return area;
  });
  return { areas, nodes };
}

/** What a lesson builds on: the one above it, then the others it needs. */
export const buildsOn = (tree, id) => { const n = tree.nodes.get(id); return n ? [n.parent, ...n.needs].filter(Boolean) : []; };

/**
 * What to read next in a track: after lesson `after`, first deeper from it, then onwards through the
 * branches; otherwise from the top. Only written, unread lessons; null when there are none.
 */
export function nextLesson(tree, track, written, read, after = null) {
  const order = tree.areas.filter((a) => a.track === track).flatMap((a) => a.nodes.map((n) => n.id));
  const at = order.indexOf(after) + 1;
  return [...order.slice(at), ...order.slice(0, at)].find((id) => id !== after && written.has(id) && !read.has(id)) ?? null;
}
