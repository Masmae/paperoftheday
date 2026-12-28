// A small valid core lesson (u04-04), for the validator, numeric check and session tests.
const choice = (prompt, choices, answer) => ({
  prompt, choices, answer,
  feedbackByChoice: choices.map((c, i) => (i === answer ? `Right: ${c} follows from comparing shares.` : `Not quite: ${c} treats a count as an absolute amount.`)),
});
const words = (n, w = "library") => Array.from({ length: n }, (_, i) => (i % 9 === 8 ? `${w}.` : w)).join(" ");

export const lesson = () => ({
  schema: 1, id: "u04-04", version: 1, title: "Does normalization remove biology?", minutes: 8,
  question: "Two cells have different library sizes. Which differences should your model preserve?",
  objective: "Distinguish a depth difference from a change in relative abundance.",
  skills: ["normalization", "representation-choice"], prerequisites: ["u01-01"],
  opening: {
    scenario: "Two monocytes from one sample have different library sizes.",
    data: { columns: ["", "Cell A", "Cell B"], rows: [["Total UMIs", 2000, 8000], ["Gene X", 20, 80], ["Gene Y", 40, 40]], illustrative: true },
    prediction: { ...choice("Which gene shows stronger evidence of a change in relative abundance?", ["Gene X", "Gene Y", "Both equally", "Neither"], 1), misconception: "Counts are absolute." },
  },
  blocks: [
    { type: "explanation", status: "established", text: `A count is not an absolute measurement. ${words(160)}`, terms: ["library size"] },
    { type: "diagram", template: "flow", data: { steps: [{ label: "Two cells", detail: "Different RNA content." }, { label: "Raw counts", detail: "Depend on capture." }, { label: "Scaling", detail: "Common total." }] }, caption: "From cells to relative expression.", alt: "Two cells, their counts, and scaling to a common total." },
    { type: "explanation", status: "assumption", text: `Assuming $E[X_{ig}] = s_i q_{ig}$, ${words(160, "scale")}`, terms: ["scale factor"] },
    { type: "check", ...choice("Cell B truly has four times more RNA, every gene scaled. After normalization?", ["The increase disappears", "The increase is preserved", "The increase doubles", "The increase halves"], 0), misconception: "Normalization only removes technical variation." },
    {
      type: "workedExample", title: "Normalize to 10,000", dataset: "illustrative", inputs: { xa: 20, ya: 40, na: 2000, xb: 80, yb: 40, nb: 8000 },
      steps: [
        { text: "Gene X in A", name: "XA", expr: "10000 * xa / na", value: 100 },
        { text: "Gene Y in A", name: "YA", expr: "10000 * ya / na", value: 200 },
        { text: "Gene Y in B", name: "YB", expr: "10000 * yb / nb", value: 50 },
        { text: "Fold difference in Y's share", expr: "YA / YB", value: 4 },
      ],
      result: "Y's share is four times smaller in B.", interpretation: "A share comparison, not an absolute change.",
    },
    { type: "explanation", status: "empirical", text: `Log transformation compresses large values. ${words(100, "variance")}` },
    {
      type: "fadedExample", prompt: "Normalize gene Z in cells C and D.", inputs: { zc: 12, nc: 4000, zd: 15, nd: 10000 },
      suppliedSteps: [{ text: "Cell C", name: "ZC", expr: "10000 * zc / nc", value: 30 }],
      missingSteps: [{ prompt: "Cell D's normalized value", name: "ZD", expr: "10000 * zd / nd", answer: 15, tolerance: 0.02 }],
      hints: ["Divide by the library size, then multiply by 10,000."], solution: "15: higher raw count, half the share.",
      followUp: choice("Can you conclude Z was downregulated?", ["No", "Yes"], 0),
    },
    { type: "code", language: "python", fixture: "pbmc3k", source: "print(adata.shape)", explain: ["Shape."], assumptions: "Raw counts.", deep: true },
  ],
  transfer: { scenario: "A nucleus dataset with varied depth.", task: "Which gene changed share?", ...choice("Which gene changed share?", ["A", "B", "C"], 2), explanation: "C.", rubric: ["Compare shares", "Name what normalization removes"] },
  applyToWork: { prompt: "Think of your last dataset.", options: ["Where are the raw counts?", "What does the model take?"], suggestedCheck: "Check the input representation.", expectedObservation: "Raw counts for count models.", caveats: ["Library size can be biological."] },
  teachBack: { prompt: "Explain why scaling solves and creates a problem.", referenceAnswer: "Scaling makes cells comparable but removes total-count differences.", essentialPoints: ["relative vs absolute", "what is removed"] },
  reviewItems: [
    { id: "u04-04:r1", skill: "normalization", kind: "recall", difficulty: 1, prompt: "What does total-count normalization discard?", answer: "Differences in total counts, technical or biological.", explanation: "It imposes a common total." },
    { id: "u04-04:r2", skill: "normalization", kind: "apply", difficulty: 2, ...choice("Cell P: 6 of 3,000 UMIs; cell Q: 9 of 9,000. Higher share?", ["P", "Q", "Same"], 0), explanation: "0.2% versus 0.1%." },
    { id: "u04-04:r3", skill: "normalization", kind: "transfer", difficulty: 3, prompt: "A paper claims absolute upregulation from CP10k values alone. Critique it.", answer: "Shares can't establish absolute change.", explanation: "Compositional." },
    { id: "u04-04:r4", skill: "representation-choice", kind: "recall", difficulty: 1, ...choice("scVI expects which matrix?", ["Raw counts", "log1p CP10k", "Scaled z-scores"], 0), explanation: "It models counts." },
    { id: "u04-04:r5", skill: "representation-choice", kind: "apply", difficulty: 2, prompt: "PCA for visualization: which representation?", answer: "Log-normalized values (or residuals).", explanation: "Variance-stabilized input." },
    { id: "u04-04:r6", skill: "representation-choice", kind: "diagnose", difficulty: 3, prompt: "A colleague fed CP10k into a negative binomial model. What breaks?", answer: "The likelihood assumes integer counts with depth modeled.", explanation: "Mismatch." },
  ],
  glossary: [{ term: "UMI", definition: "A molecular label." }, { term: "Library size", definition: "Sum of a cell's counts." }, { term: "Compositionality", definition: "Values relative to a total." }],
  sources: [{ id: "lun2016", title: "Lun et al. (2016)", url: "https://doi.org/10.1186/s13059-016-0947-7", locator: "size factors" }],
  paperLinks: [{ concept: "Representation", evidenceQuestion: "What quantity does the model predict?", lookFor: ["raw or normalized"] }],
});

export const course = {
  pilot: ["u01-01", "u04-04", "u05-01"],
  areas: [{ id: "analysis", label: "Analysis" }, { id: "modeling", label: "Modeling" }, { id: "measurement", label: "Measurement" }],
  skills: [
    { id: "normalization", label: "Explain normalization", area: "analysis" },
    { id: "representation-choice", label: "Choose a representation", area: "modeling" },
    { id: "umi-count", label: "Interpret a UMI count", area: "measurement" },
    { id: "pseudoreplication", label: "Unit of replication", area: "analysis" },
  ],
  units: [
    { id: "u01", n: 1, title: "What does a count mean?", question: "?", lessons: [{ id: "u01-01", title: "UMI", question: "?", objective: "o", skills: ["umi-count"], prerequisites: [], concepts: ["scrna"] }] },
    { id: "u04", n: 4, title: "Trust", question: "?", lessons: [{ id: "u04-04", title: "Normalization", question: "?", objective: "o", skills: ["normalization", "representation-choice"], prerequisites: ["u01-01"], concepts: ["scrna"] }] },
    { id: "u05", n: 5, title: "Conditions", question: "?", lessons: [{ id: "u05-01", title: "Replicates", question: "?", objective: "o", skills: ["pseudoreplication"], prerequisites: [], concepts: ["scrna"] }] },
  ],
};
