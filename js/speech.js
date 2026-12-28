// ---- Listen: the device's own text-to-speech (free, offline, only when tapped) ----
// One sentence at a time (long utterances get cut off on iOS), so playback can pause, resume where
// it stopped, skip back or ahead, and change speed between sentences.
import { splitSentences } from "./text.js";
import { store } from "./dom.js";

export const speech = "speechSynthesis" in window ? window.speechSynthesis : null;
export const RATES = [0.8, 1, 1.2, 1.4, 1.7];

let state = null;        // { sentences, i, playing, onChange, title, kind }
let run = 0;
const listeners = new Set();
const emit = () => { for (const f of listeners) f(state); };
/** Called whenever playback changes (null when stopped); returns an unsubscribe function. */
export const onSpeech = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const nowPlaying = () => state;
export const isSpeaking = () => !!state?.playing;
export const rate = () => store.get("listenRate", 1);

function bestVoice() {
  const voices = speech.getVoices().filter((v) => v.lang?.startsWith("en"));
  const prefer = [/premium|enhanced|natural|neural/i, /samantha|ava|zoe|daniel|karen|serena|google us english/i];
  for (const re of prefer) { const v = voices.find((x) => re.test(x.name)); if (v) return v; }
  return voices.find((v) => v.lang === "en-US") ?? voices[0] ?? null;
}

function sayFrom(i) {
  const mine = ++run;
  speech.cancel();
  if (!state) return;
  state.i = i;
  if (i >= state.sentences.length) { stopSpeaking(); return; }
  state.playing = true;
  emit();
  const u = new SpeechSynthesisUtterance(state.sentences[i]);
  const voice = bestVoice();
  if (voice) u.voice = voice;
  u.rate = rate();
  u.onend = () => { if (mine === run && state?.playing) sayFrom(state.i + 1); };
  u.onerror = (e) => { if (mine === run && e.error !== "interrupted" && e.error !== "canceled") stopSpeaking(); };
  speech.speak(u);
}

/** Starts reading `parts` (strings) aloud. `kind` names what's playing ("summary", "full", "abstract"). */
export function speak(parts, { kind = "", title = "" } = {}) {
  if (!speech) return;
  const sentences = splitSentences(parts.filter(Boolean).join(" "));
  if (!sentences.length) return;
  state = { sentences, i: 0, playing: false, kind, title };
  sayFrom(0);
}
export function pause() { if (!state) return; run++; speech.cancel(); state.playing = false; emit(); }
export function resume() { if (state && !state.playing) sayFrom(state.i); }
/** Moves by `n` sentences (negative goes back) and keeps playing if it was. */
export function skip(n) {
  if (!state) return;
  const i = Math.max(0, Math.min(state.sentences.length - 1, state.i + n));
  if (state.playing) sayFrom(i); else { state.i = i; emit(); }
}
export function setRate(r) { store.set("listenRate", r); if (state?.playing) sayFrom(state.i); else emit(); }
export function stopSpeaking() { run++; if (speech) speech.cancel(); state = null; emit(); }
window.addEventListener("hashchange", stopSpeaking);
