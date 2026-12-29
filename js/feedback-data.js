// The choices (and what is sent) of the feedback card at the end of a lesson (js/feedback.js), shared with the scripts
// that read what was sent (scripts/lib/feedback.mjs). No DOM.
import { redact } from "./redact.js";
export const WRITING = { clear: "Clear", dense: "Too dense", thin: "Too thin" };
export const LEVEL = { basic: "Too basic", right: "Right", hard: "Too hard" };
/** What is sent: the choices and the redacted note, nothing else from this device. */
export const outgoing = (f, version) => ({ writing: f.writing ?? null, level: f.level ?? null, wrong: !!f.wrong, note: redact((f.note ?? "").trim()).slice(0, 400), version, at: f.updated });
