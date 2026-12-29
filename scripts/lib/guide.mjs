// What every lesson writer is told about the learner, the two tracks and the books they follow.
// Shared by the brief writer (briefs.mjs) and the lesson writer (lessons.mjs).

export const LEARNER = `THE LEARNER: a researcher in AI for transcriptomics and multiomics who builds new models and tools. Computer-science degree; has taken several graduate courses in machine learning and statistics (probability, linear algebra, optimization, deep learning, Bayesian statistics are fluent; measure-theoretic and geometric arguments are welcome). Knows only a little biology, but wants to understand it properly, the way a good textbook teaches it, not as a list of facts or data-analysis recipes. Reads Python. Wants concepts that help invent better models: what generates the data, what a model should assume, where current tools break, and open problems worth working on.`;

export const BOOKS = {
  MBoC7: "Alberts et al., Molecular Biology of the Cell, 7th ed. (2022)",
  IGA12: "Griffiths et al., Introduction to Genetic Analysis, 12th ed. (2020)",
  Weinberg3: "Weinberg, The Biology of Cancer, 3rd ed. (2023)",
  Alon2: "Alon, An Introduction to Systems Biology, 2nd ed. (2019)",
  PBoC2: "Phillips et al., Physical Biology of the Cell, 2nd ed. (2012)",
  Bialek: "Bialek, Biophysics: Searching for Principles (2012)",
  PachterSturmfels: "Pachter & Sturmfels (eds.), Algebraic Statistics for Computational Biology (2005)",
};
export const bookLine = (refs = []) => refs.map((r) => { const k = Object.keys(BOOKS).find((x) => r === x || r.startsWith(`${x} `)); return k ? `${BOOKS[k]}${r.includes("ch.") ? `, ${r.slice(r.indexOf("ch."))}` : ""}` : r; }).join("; ");

export const BIO_DEPTH = `HOW TO TEACH BIOLOGY HERE
- Teach the biology itself, at the depth and with the logic of the anchor textbooks (Molecular Biology of the Cell; Introduction to Genetic Analysis; Weinberg's The Biology of Cancer). Follow their structure for this topic, but write original explanations: never reproduce or closely paraphrase book text.
- Mechanism first, then evidence: what molecules do, in what order, with what consequences; then how we know (the decisive experiments, with their design and logic, and what they ruled out).
- Genetics is taught as genetic analysis, the way Introduction to Genetic Analysis does: crosses and their ratios, complementation, mutant screens, suppressors and enhancers, epistasis analysis, mapping, model-organism tools, quantitative genetics. Reason from phenotypes and experiments to conclusions.
- Use numbers that matter (rates, copy numbers, affinities, timescales, sizes) with their context, and simple quantitative models where they explain (occupancy, kinetics, population genetics).
- Data analysis is NOT the subject. Measurement and modeling connections belong in the "What this means for models" section, not in the narrative.`;

export const ML_DEPTH = `HOW TO TEACH MACHINE LEARNING HERE
- Research depth for someone who has taken several graduate ML and statistics courses. Skip basics entirely.
- Theory first-class: state definitions and theorems precisely (with their assumptions), derive the key result or sketch its proof, and give the intuition for why it holds and when the assumptions fail. Prefer the cleanest derivation over a survey.
- Geometric and probabilistic perspectives are welcome (manifolds, information geometry, high-dimensional probability, kernels, random matrices, algebraic and topological views) when they explain something.
- Then practice: failure modes, what empirical work shows (with its scale and conditions), and current research directions with named papers.
- Biology appears where the method meets biological data: how to use this when designing a biological model.`;

export const MATH = `MATH: use $…$ for inline formulas and symbols and put a central equation or derivation step on its own line between $$…$$; no spaces just inside the dollars. Plain numbers and units stay plain text (12 UMIs, 10 bp, 37 °C). Gene and protein names in backticks (\`TP53\`). Write money as "USD 5". In JSON, escape every backslash (\\\\frac).`;
