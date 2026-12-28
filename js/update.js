// Keeps the installed app on the newest version. sw.js installs a new version as soon as it's
// found and takes over this page; the page then reloads once into the new app. A home-screen app
// on iOS is resumed rather than reopened, so it also asks for a new version each time it comes
// back to the screen: a new deploy arrives within one app switch. If you're mid-quiz or typing,
// it doesn't reload under you; a small "Update ready" chip waits (and the next page change reloads).
// In a session, nothing is lost either way (answers are saved as you go), but it waits there too.
import { h } from "./dom.js";

const KEY = "potd.swReload";

/** In a session or practice round, partway through a lesson's questions, or typing in a field. */
function busy() {
  const quiz = location.hash.startsWith("#/session") || location.hash.startsWith("#/learn/practice") && !!document.querySelector(".q")
    || !!document.querySelector(".q[data-answered]") && !!document.querySelector(".q:not([data-answered])");
  const a = document.activeElement;
  const typing = !!a?.matches?.("textarea:not([readonly]), input:not([type]), input[type=text], input[type=search], [contenteditable]");
  return quiz || typing || [...document.querySelectorAll("textarea.field")].some((t) => t.value.trim());
}

function reload() {
  // At most one automatic reload in 30 s: a version that keeps changing can't trap the page in a loop.
  const last = Number(sessionStorage.getItem(KEY) || 0);
  if (Date.now() - last < 30_000) return false;
  try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* private mode: the flag below still stops a loop */ }
  location.reload();
  return true;
}

let pending = false;
function chip() {
  if (document.querySelector(".update-chip")) return;
  document.body.append(h("button", { class: "update-chip", onclick: () => location.reload() }, "Update ready"));
  // Leaving the quiz or note (any page change) is a good moment to switch quietly.
  addEventListener("hashchange", () => { if (!busy()) reload(); });
}

/** Registers sw.js, checks for a new version on launch and on every return to the app, and switches to it. */
export function keepFresh() {
  const sw = navigator.serviceWorker;
  let controlled = !!sw.controller;
  sw.addEventListener("controllerchange", () => {
    // The first install takes over a page that came from the network: it's already the new app.
    if (!controlled) { controlled = true; return; }
    if (pending) return;
    pending = true;
    if (busy() || !reload()) chip();
  });
  sw.register("sw.js").then((reg) => {
    const check = () => reg.update().catch(() => { /* offline: next time */ });
    check();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
  }, () => {});
}
