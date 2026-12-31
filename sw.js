// Offline and fast on a weak signal.
// - The app's own files: from the cache at once, refreshed in the background (stale-while-revalidate).
// - Papers, lessons and other data: from the network, but after 3 s the cached copy is used (the
//   network answer still updates the cache). Query strings (?t=…) don't make new cache entries.
// - Today's paper (and its open full text for Listen), every written lesson and Methods note, the
//   review prompts and the glossary are cached as soon as the index naming them is fetched, so
//   reading and review work offline.
// - Old caches are deleted when a new version takes over; only page loads fall back to index.html.
// - A new version installs at once and takes over open pages, which then reload into it (js/update.js).
//   Bump SHELL with every change to the app's files: that changes this file, which is how the app
//   (checking on launch and on every return to the screen) learns there's a new version.
const SHELL = "potd-shell-v28";
const DATA = "potd-data";
const KATEX_FONTS = ["AMS-Regular", "Caligraphic-Bold", "Caligraphic-Regular", "Fraktur-Bold", "Fraktur-Regular", "Main-Bold", "Main-BoldItalic", "Main-Italic",
  "Main-Regular", "Math-BoldItalic", "Math-Italic", "SansSerif-Bold", "SansSerif-Italic", "SansSerif-Regular", "Script-Regular", "Size1-Regular", "Size2-Regular",
  "Size3-Regular", "Size4-Regular", "Typewriter-Regular"].map((f) => `vendor/katex/fonts/KaTeX_${f}.woff2`);
const FILES = ["./", "index.html", "style.css", "app.js", "js/theme-boot.js", "js/dom.js", "js/look.js", "js/art.js", "js/text.js", "js/sync.js", "js/speech.js",
  "js/watch.js", "js/learn.js", "js/settings.js", "js/library.js", "js/reader.js", "js/topics.js", "js/cite.js", "js/backup.js", "js/ondemand.js",
  "js/math.js", "js/update.js", "js/blocks.js", "js/diagram.js", "js/coursedata.js", "js/progress.js", "js/curriculum.js", "js/tree.js", "js/chapter.js",
  "js/notebook.js", "js/bakeoff.js", "js/feedback.js", "js/feedback-data.js", "js/redact.js", "js/retrieval.js", "js/schema.js", "js/numeric.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-180.png", "icons/icon-192.png",
  "fonts/bricolage.woff2", "fonts/literata.woff2", "fonts/literata-italic.woff2", "fonts/atkinson-mono.woff2",
  "vendor/katex/katex.min.js", "vendor/katex/katex.min.css", ...KATEX_FONTS];
// Versions before v11 had no reload on takeover, so pages still running one are reloaded from here.
const NO_SELF_RELOAD = 11;

self.addEventListener("install", (e) => e.waitUntil((async () => {
  const cache = await caches.open(SHELL);
  await cache.addAll(FILES.map((f) => new Request(f, { cache: "reload" })));
  await self.skipWaiting();
})()));

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  const names = await caches.keys();
  const fromOld = names.some((n) => Number(/^potd-shell-v(\d+)$/.exec(n)?.[1] ?? NO_SELF_RELOAD) < NO_SELF_RELOAD);
  for (const name of names) if (name !== SHELL && name !== DATA) await caches.delete(name);
  await self.clients.claim();
  // A changed query makes it a real page load (the same address with a #fragment would only scroll).
  if (fromOld) for (const c of await self.clients.matchAll({ type: "window" })) {
    const url = new URL(c.url);
    url.searchParams.set("v", String(NO_SELF_RELOAD));
    c.navigate(url.href).catch(() => {});
  }
})()));

const isData = (url) => /\/(data|learn)\//.test(url.pathname);

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(isData(url) ? fresh(e, url) : shell(e));
});

/** Data: network first with a 3-second limit, then the cached copy. */
async function fresh(e, url) {
  const cache = await caches.open(DATA);
  const key = url.origin + url.pathname;
  const network = fetch(e.request, { cache: "no-cache" }).then((res) => {
    if (res.ok) e.waitUntil(cache.put(key, res.clone()).then(() => prefetch(url, res.clone())));
    return res;
  });
  e.waitUntil(network.then(() => {}, () => {}));
  const cached = await cache.match(key);
  if (!cached) return network.catch(() => new Response("offline", { status: 504, statusText: "Offline" }));
  const slow = new Promise((r) => setTimeout(() => r(null), 3000));
  try { return (await Promise.race([network, slow])) ?? cached; } catch { return cached; }
}

/** After an index is fetched, cache what it names: today's paper; the lessons and what a session needs. */
async function prefetch(url, res) {
  const cache = await caches.open(DATA);
  const want = [];
  try {
    if (url.pathname.endsWith("/data/index.json")) {
      const day = (await res.json()).days?.[0]?.date;
      if (day) want.push(new URL(`${day}.json`, url).href, new URL(`fulltext/${day}.json`, url).href);
    } else if (url.pathname.endsWith("/data/lessons/index.json")) {
      const idx = await res.json();
      for (const id of Object.keys(idx.lessons ?? {})) want.push(new URL(`${id}.json`, url).href);
      for (const id of Object.keys(idx.methods ?? {})) want.push(new URL(`../methods/${id}.json`, url).href);
      want.push(new URL("items.json", url).href, new URL("glossary.json", url).href, new URL("../datasets/pbmc3k.json", url).href, new URL("../datasets/simulations.json", url).href);
    }
  } catch { return; }
  for (const href of want) {
    if (await cache.match(href)) continue;
    try { const r = await fetch(href); if (r.ok) await cache.put(href, r); } catch { /* offline: try next time */ }
  }
}

/** App files: cached copy at once, refreshed in the background. Page loads fall back to index.html. */
async function shell(e) {
  const req = e.request;
  const cache = await caches.open(SHELL);
  const page = req.mode === "navigate";
  const cached = await cache.match(page ? "index.html" : req, { ignoreSearch: true });
  const network = fetch(req).then((res) => {
    if (res.ok && res.type === "basic") e.waitUntil(cache.put(page ? "index.html" : req, res.clone()));
    return res;
  });
  if (cached) { e.waitUntil(network.then(() => {}, () => {})); return cached; }
  return network.catch(async () => (page && (await cache.match("index.html"))) || new Response("offline", { status: 504, statusText: "Offline" }));
}
