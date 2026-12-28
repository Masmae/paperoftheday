// A complete, valid chapter (schema 2) for the validator tests. Text is filler of the right length.
const para = (topic, n) => Array.from({ length: n }, (_, i) => `Sentence ${i + 1} about ${topic} explains one step of the mechanism with care and precision.`).join(" ");

export const sources = new Map([
  ["lindahl1993", { id: "lindahl1993", title: "Lindahl (1993) Instability and decay of the primary structure of DNA. Nature", url: "https://doi.org/10.1038/362709a0" }],
  ["openstax-ch14", { id: "openstax-ch14", title: "OpenStax Biology 2e, Ch. 14", url: "https://openstax.org/books/biology-2e/pages/14-introduction" }],
]);

const check = (kind, prompt) => ({ type: "check", kind, prompt, choices: ["Mismatch repair fixes it", "Excision repair fixes it", "Nothing fixes it at all"], answer: 0,
  feedbackByChoice: ["Yes: the strand signal tells which base is new.", "Excision repair acts on damaged bases, not on mismatches.", "Several systems act on such errors."], misconception: "All repair is the same" });

export function chapter() {
  return {
    schema: 2, kind: "chapter", id: "bio-012", version: 1, track: "bio", unit: "bio-u03", title: "Fidelity and DNA Repair Pathways", minutes: 9,
    question: "How does a cell keep its genome nearly error-free?",
    hook: para("a striking phenomenon", 6),
    sections: [
      { heading: "Copying with proofreading", blocks: [check("predict", "Which system fixes a mismatch left after replication?"), { type: "text", text: para("proofreading", 22) }] },
      { heading: "The landmark experiment", blocks: [{ type: "text", text: para("spontaneous decay", 20) },
        { type: "experiment", title: "Lindahl's measurement of DNA decay (1993)", source: "lindahl1993", question: "How unstable is DNA?", design: "Measured rates of base loss in vitro.", result: "Thousands of lesions per cell per day.", logic: "Repair must be constant, not occasional." }] },
      { heading: "Breaks and their two repairs", blocks: [{ type: "text", text: para("double-strand breaks with $\\Delta G$ shown", 22) },
        { type: "diagram", template: "flow", data: { steps: [{ label: "Break", detail: "Both strands are cut." }, { label: "Choice", detail: "NHEJ or HR is chosen." }] }, caption: "Repair choice.", alt: "A break, then a choice." },
        check("concept", "A cell lacking BRCA2 must rely on which pathway for breaks?")] },
    ],
    models: {
      process: para("measurement", 8), design: para("design", 5),
      biases: [{ name: "Strand asymmetry", why: para("asymmetry", 1) }, { name: "Context dependence", why: para("context", 1) }],
      tools: [{ name: "SigProfiler", how: "Decomposes mutation spectra.", breaks: "Confuses similar flat signatures." }, { name: "CRISPR outcome predictors", how: "Predict repair outcomes.", breaks: "Trained on few cell types." }],
    },
    ideas: [{ title: "Repair-aware editing", idea: "Predict edits from repair state.", test: "Compare predictions with outcomes in held-out cell types.", risk: "State is unmeasured." },
      { title: "Signatures in single cells", idea: "Call signatures per clone.", test: "Agreement with bulk WGS in matched samples." }],
    recap: ["Replication errors are rare because of three layers.", "Breaks are repaired by NHEJ or HR.", "Loss of HR creates a vulnerability."],
    quiz: [
      { kind: "recall", prompt: "Which enzyme activity proofreads during replication?", choices: ["A 3' to 5' exonuclease", "A 5' to 3' exonuclease", "A helicase in the fork"], answer: 0, feedbackByChoice: ["Right.", "That removes primers.", "It unwinds."], explanation: "Proofreading removes the last base." },
      { kind: "apply", prompt: "A tumor lacks BRCA1. Which drug class exploits that?", choices: ["PARP inhibitors", "Topoisomerase poisons", "Antimetabolite drugs"], answer: 0, feedbackByChoice: ["Right.", "Not specific to HR loss.", "Not specific."], explanation: "Synthetic lethality." },
      { kind: "transfer", prompt: "A yeast strain lacking Ku is irradiated in G1. What happens to breaks?", choices: ["They persist unrepaired", "HR fixes them quickly", "They do not form at all"], answer: 0, feedbackByChoice: ["Right.", "No sister in G1.", "They form."], explanation: "NHEJ needs Ku." },
    ],
    reviewItems: [
      { id: "bio-012:r1", kind: "recall", difficulty: 1, prompt: "Name the two main double-strand break pathways.", answer: "NHEJ and homologous recombination.", explanation: "Two strategies." },
      { id: "bio-012:r2", kind: "apply", difficulty: 2, prompt: "Why does HR need a sister chromatid?", answer: "It copies from a template.", explanation: "Template-based repair." },
      { id: "bio-012:r3", kind: "critique", difficulty: 3, prompt: "Someone says repair is perfect. What is wrong?", answer: "NHEJ can lose bases.", explanation: "Error-prone pathway." },
      { id: "bio-012:r4", kind: "transfer", difficulty: 3, prompt: "Where would you expect more indels after Cas9 cutting?", choices: ["In NHEJ-dominant cells", "In HR-dominant cells", "Equally in all cells"], answer: 0, feedbackByChoice: ["Right.", "HR is precise.", "Pathway use differs."], explanation: "NHEJ leaves indels." },
    ],
    glossary: [{ term: "NHEJ", definition: "Joining broken ends directly." }, { term: "HR", definition: "Repair copying a template." }, { term: "Proofreading", definition: "Removing a wrong base just added." }],
    sources: [{ id: "lindahl1993", title: sources.get("lindahl1993").title, url: sources.get("lindahl1993").url, locator: "DNA decay rates", role: "landmark" },
      { id: "openstax-ch14", title: sources.get("openstax-ch14").title, url: sources.get("openstax-ch14").url, locator: "replication basics", role: "textbook" }],
  };
}
