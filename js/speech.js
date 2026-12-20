// ---- Listen: the device's own text-to-speech (free, offline, only when tapped) ----
import { splitSentences } from "./text.js";

export const speech = "speechSynthesis" in window ? window.speechSynthesis : null;
let speaking = false, session = 0;
export const isSpeaking = () => speaking;
function bestVoice() {
  const voices = speech.getVoices().filter((v) => v.lang?.startsWith("en"));
  const prefer = [/premium|enhanced|natural|neural/i, /samantha|ava|zoe|daniel|karen|serena|google us english/i];
  for (const re of prefer) { const v = voices.find((x) => re.test(x.name)); if (v) return v; }
  return voices.find((v) => v.lang === "en-US") ?? voices[0] ?? null;
}
export function stopSpeaking() { session++; if (speech) speech.cancel(); speaking = false; }
export function speak(parts, onEnd) {
  stopSpeaking();
  // Short utterances (one sentence each): long ones get cut off on iOS.
  const sentences = splitSentences(parts.filter(Boolean).join(" "));
  if (!sentences.length) return;
  const voice = bestVoice();
  const mine = ++session;
  // Ends once: after the last sentence, or on an error (an interrupted voice must not leave "Stop" showing).
  const finish = () => { if (mine !== session) return; session++; speaking = false; speech.cancel(); onEnd(); };
  speaking = true;
  sentences.forEach((text, i) => {
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.rate = 1.0;
    u.onerror = finish;
    if (i === sentences.length - 1) u.onend = finish;
    speech.speak(u);
  });
}
window.addEventListener("hashchange", stopSpeaking);
