// Who writes and who checks the lessons, and how much each may use: LESSON_PROVIDER (a repository
// variable) is "go" (OpenCode Go, the default), "gemini" (Gemini's paid API, inside the cost
// ledger's budget) or "gpt" (only on the owner's computer: GPT on their ChatGPT plan writes, and
// OpenCode Go does the small steps; once its allowance is nearly used, Claude on the owner's plan
// reviews and GPT finds sources). Each list is tried in order. writers write the lesson; reviewers
// look for errors and are never from the writer's company where the provider has another, so they
// don't share its blind spots; correctors fix them; confirmers
// say whether that settled them (a strong model with a small question), helpers find sources. perLesson: a first guess, in
// percent of the month, until lessons are measured; maxPerLesson: a run starts no further step of a
// lesson once it has used this much.
import { goUsage } from "./papers.mjs";
import { currentLedger } from "./ledger.mjs";

const monthEnd = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
export const PROVIDERS = {
  go: {
    label: "OpenCode Go", writers: ["opencode/glm-5.3"], reviewers: ["opencode/deepseek-v4.1-flash", "opencode/gpt-6-luna"],
    correctors: ["opencode/glm-5.3"], confirmers: ["opencode/qwen4-max", "opencode/gpt-6-luna"], helpers: ["opencode/glm-5.3-flash"], perLesson: 0.5, maxPerLesson: 1,
    meters: goUsage,
    // Measured: "allowance" is in dollars of a $60 month (Kimi counts at list price, GLM at 30% of it).
    percent: (u) => (100 * (u?.allowance ?? 0)) / 60,
  },
  gpt: {
    label: "OpenCode Go", writers: [`codex/${process.env.GPT_WRITER || "gpt-6.2-sol"}`], reviewers: ["opencode/deepseek-v4.1-flash", "claude/claude-opus-5-6"],
    correctors: [`codex/${process.env.GPT_WRITER || "gpt-6.2-sol"}`], confirmers: ["opencode/deepseek-v4.1-flash", "claude/claude-opus-5-6"], helpers: ["opencode/glm-5.3-flash", "codex/gpt-6-luna"], perLesson: 0.05, maxPerLesson: 1,
    meters: goUsage, percent: (u) => (100 * (u?.allowance ?? 0)) / 60,
    effort: "medium",
  },
  gemini: {
    label: "Gemini", writers: ["gemini-3.8-flash", "gemini-3.6-flash"], reviewers: ["gemini-helium"],
    correctors: ["gemini-3.6-flash"], confirmers: ["gemini-3.6-flash"], helpers: ["gemini-3.6-flash"], perLesson: 15, maxPerLesson: 30,
    // The lessons' share of the ledger's monthly budget is the only limit.
    meters: async () => { const l = currentLedger(); return [{ name: "month", used: Math.min(100, Math.round((100 * l.spent().lessons) / l.cap)), share: 100, resetsAt: monthEnd() }]; },
  },
};
export const providerName = () => (process.env.LESSON_PROVIDER || "go").trim();
export function provider(name = providerName()) {
  if (!PROVIDERS[name]) throw new Error(`LESSON_PROVIDER must be one of ${Object.keys(PROVIDERS).join(", ")}`);
  return { name, ...PROVIDERS[name] };
}
