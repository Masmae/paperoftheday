// "How was this lesson?" at the end of a lesson: the writing, the level, something wrong, a note.
// Kept on this device (and in the Settings backup). Sending is a separate tap: it goes to the public
// repo (data/learn/feedback.json) through the GitHub connection, redacted here and again by the
// scripts that read it.
import { h, kids, store, icon, announce, toast } from "./dom.js";
import { WRITING, LEVEL, outgoing } from "./feedback-data.js";

const all = () => store.get("feedback", {});
export const feedbackOf = (id) => all()[id] ?? {};
const isEmpty = (f) => !f.writing && !f.level && !f.wrong && !f.note;
function save(id, patch) {
  const next = { ...feedbackOf(id), ...patch, updated: new Date().toISOString() };
  store.set("feedback", { ...all(), [id]: next });
  return next;
}
export function feedbackCard(sync, { id, version }) {
  const status = h("p", { class: "note fb-status", role: "status" });
  const foot = h("div", { class: "fb-foot" });
  const change = (patch) => { save(id, patch); drawFoot(); };
  const choice = (key, legend, options) => {
    const seg = h("div", { class: "segmented wide", role: "group", "aria-label": legend });
    const draw = () => seg.replaceChildren(...Object.entries(options).map(([v, label]) => h("button", { class: "seg", type: "button", "aria-pressed": String(feedbackOf(id)[key] === v),
      onclick: () => { change({ [key]: feedbackOf(id)[key] === v ? null : v }); draw(); [...seg.children][Object.keys(options).indexOf(v)].focus(); } }, label)));
    draw();
    return h("div", { class: "fb-q" }, h("p", { class: "fb-k", "aria-hidden": "true" }, legend), seg);
  };
  const wrong = h("button", { class: "btn fb-wrong", type: "button", "aria-pressed": String(!!feedbackOf(id).wrong), onclick: () => {
    const on = !feedbackOf(id).wrong;
    change({ wrong: on });
    wrong.setAttribute("aria-pressed", String(on));
    if (on) { note.focus(); announce("Marked. Say what looks wrong in the note if you can."); }
  } }, icon("warn"), "Something looks wrong");
  const note = h("textarea", { class: "field", id: "fb-note", rows: "2", maxlength: "400", placeholder: "What was unclear, wrong or especially good?" });
  note.value = feedbackOf(id).note ?? "";
  let t = 0;
  note.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => change({ note: note.value }), 400); });

  function drawFoot() {
    const f = feedbackOf(id);
    if (isEmpty(f)) { status.textContent = "Optional. It stays on this device unless you send it."; foot.replaceChildren(status); return; }
    if (f.sent && f.sent === f.updated) {
      status.textContent = `Sent, thank you.${f.wrong ? " This lesson will be checked again before the next new one is written." : ""}`;
      foot.replaceChildren(status); return;
    }
    if (!sync.getToken()) {
      status.replaceChildren("Kept on this device. To send it, connect GitHub in ", h("a", { href: "#/settings" }, "Settings"), ".");
      foot.replaceChildren(status); return;
    }
    status.textContent = "Kept on this device. If you send it, it becomes public in this project's GitHub repository.";
    const send = h("button", { class: "btn primary", type: "button", onclick: async () => {
      clearTimeout(t);
      const cur = note.value !== (feedbackOf(id).note ?? "") ? save(id, { note: note.value }) : feedbackOf(id);
      send.disabled = true;
      try {
        await sync.commitJSON("data/learn/feedback.json", (d) => { d.lessons = { ...d.lessons, [id]: outgoing(cur, version) }; }, `Reader feedback: ${id}`, { lessons: {} });
        store.set("feedback", { ...all(), [id]: { ...feedbackOf(id), sent: cur.updated } });
        toast("Feedback sent.");
      } catch (e) { send.disabled = false; status.textContent = `Couldn't send: ${e.message}. It's still kept on this device.`; return; }
      drawFoot();
    } }, f.sent ? "Send again" : "Send");
    foot.replaceChildren(...kids(status, send));
  }
  drawFoot();
  return h("section", { class: "fb", "aria-labelledby": "fb-h" },
    h("h3", { class: "section-title", id: "fb-h" }, "How was this lesson?"),
    choice("writing", "The writing", WRITING), choice("level", "The level", LEVEL),
    wrong,
    h("label", { class: "label", for: "fb-note" }, "Note ", h("span", { class: "fb-opt" }, "optional")), note,
    foot);
}
