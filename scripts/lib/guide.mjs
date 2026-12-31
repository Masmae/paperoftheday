// What every lesson writer is told about the learner, the two tracks and the books they follow.
// Used by lessons.mjs.

export const ML_LEARNER = `THE LEARNER: an AI researcher who builds new models. Computer-science degree; has taken several graduate courses in machine learning and statistics (probability, linear algebra, optimization, deep learning, Bayesian statistics are fluent), but is new to this lesson's topic and wants it explained from its beginning, step by step. Reads Python. Wants to understand the idea well enough to use it, change it and invent something with it.`;

export const LEARNER = `THE LEARNER: a researcher in AI for transcriptomics and multiomics who builds new models and tools. Computer-science degree; has taken several graduate courses in machine learning and statistics (probability, linear algebra, optimization, deep learning, Bayesian statistics are fluent; measure-theoretic and geometric arguments are welcome). Knows only a little biology, but wants to understand it properly, the way a good textbook teaches it, not as a list of facts or data-analysis recipes. Reads Python. Wants concepts that help invent better models: what generates the data, what a model should assume, where current tools break, and open problems worth working on.`;

export const BOOKS = {
  MBoC7: "Alberts et al., Molecular Biology of the Cell, 7th ed. (2022)",
  IGA12: "Griffiths et al., Introduction to Genetic Analysis, 12th ed. (2020)",
  Weinberg3: "Weinberg, The Biology of Cancer, 3rd ed. (2023)",
  Alon2: "Alon, An Introduction to Systems Biology, 2nd ed. (2019)",
  PBoC2: "Phillips et al., Physical Biology of the Cell, 2nd ed. (2012)",
  Bialek: "Bialek, Biophysics: Searching for Principles (2012)",
  Murphy2: "Murphy, Probabilistic Machine Learning: Advanced Topics (2023)",
  PachterSturmfels: "Pachter & Sturmfels (eds.), Algebraic Statistics for Computational Biology (2005)",
};
export const bookLine = (refs = []) => refs.map((r) => { const k = Object.keys(BOOKS).find((x) => r === x || r.startsWith(`${x} `)); return k ? `${BOOKS[k]}${r.includes("ch.") ? `, ${r.slice(r.indexOf("ch."))}` : ""}` : r; }).join("; ");

// The learner's own words: "their idea and enough theory that I can adapt them to my problems and
// change them"; "enough detail (not too much, not too shallow) to make correct assumptions and models".
export const PURPOSE = `HOW DEEP TO GO
The learner reads this to make correct assumptions and to change models, not to pass an exam. After the lesson they should be able to say what the idea is, why it works, what it assumes, and what would follow if an assumption didn't hold.
- Keep a detail when it changes a modelling decision or is needed to follow the reasoning; leave it out when it is only one more name, number, special case or proof step. Better four ideas understood than ten mentioned.
- Never so shallow that the reader must take the key step on trust: show the reason for it.
- Make the assumptions explicit where they enter, and say what goes wrong when each fails.`;

export const BIO_DEPTH = `HOW TO TEACH BIOLOGY HERE
- Teach the biology itself, with the logic of the anchor textbooks (Molecular Biology of the Cell; Introduction to Genetic Analysis; Weinberg's The Biology of Cancer) but far fewer names: only the molecules the reasoning needs, each introduced by what it does. Write original explanations: never reproduce or closely paraphrase book text.
- Bring out what a model must get right: what causes what, what varies between cells and what is fixed, which steps are fast, slow, random or saturating, what depends on context, and which common simplification is safe or wrong.
- Mechanism first, then evidence: what molecules do, in what order, with what consequences; then how we know (the decisive experiments, with their design and logic, and what they ruled out).
- Genetics is taught as genetic analysis, the way Introduction to Genetic Analysis does: crosses and their ratios, complementation, mutant screens, suppressors and enhancers, epistasis analysis, mapping, model-organism tools, quantitative genetics. Reason from phenotypes and experiments to conclusions.
- Use numbers that matter (rates, copy numbers, affinities, timescales, sizes) with their context, and simple quantitative models where they explain (occupancy, kinetics, population genetics).
- Data analysis is NOT the subject. Measurement and modeling connections belong in the "What this means for models" section, not in the narrative.`;

export const ML_DEPTH = `HOW TO TEACH MACHINE LEARNING HERE
- Don't teach what the learner already knows; go deeper into it. Known, so never derived or taught at length, but recalled in one plain sentence where the lesson first leans on it: maximum likelihood and Bayes' rule, KL divergence, the ELBO and the reparameterization trick, PCA, k-means and EM for Gaussian mixtures, backpropagation, SGD and Adam, regularization and bias-variance, MLPs, CNNs, attention and the standard transformer, the VAE, the GAN, the basic DDPM loss, softmax contrastive learning, graph convolutions, policy gradients in outline. When the lesson's topic is itself one of these, start where a graduate course stops: why it works beyond the usual story, which assumption is quietly doing the work, how it fails, what recent work changed, what is still open.
- Deeper means understanding fewer things better, not packing in more. A lesson has at most THREE main ideas, each with its own worked example. Give each one room: the problem, the move that solves it, a small case worked through with actual numbers, what follows. If the focus lists more than three things, choose the three that matter most for understanding; each of the others gets one plain sentence saying what it is, or is left out.
- Explain the topic for its own sake, as to someone learning it. Examples come from wherever the idea is easiest to see: a handful of numbers, points in the plane, a coin, a small image, a sentence, a ball rolling downhill.
- Concepts lead. Theory is there to generate and judge ideas: include a result when it tells the learner what can or can't work, which design choice matters, or where to look next, and say which of these it does. Leave out theory that is only of historical or technical interest, bounds too loose to guide anything included; if a famous result has little to say about practice, one sentence saying so is enough. Of a bound or rate, give what must beat what ("the bandwidth must exceed the noise and stay below the curvature scale", "samples needed grow exponentially with intrinsic dimension"), never its constants, logarithms, smoothness classes or side conditions. At most about five displayed equations in a lesson, each one needed for an idea.
- The idea first: the problem that forced the method into existence, and the one move that solves it. Then enough theory to own it: state the central objective or result precisely with its assumptions, and derive it by the shortest path that shows why it holds. Name further theorems only when they change what one would do.
- Take the method apart into its choices (likelihood, prior or regulariser, architecture, objective, inference or optimiser) and say for each what it buys, what it assumes and what a different choice would change. Work through one adaptation: a concrete problem where the standard version fails, the piece to change, and how the derivation changes with it.
- Geometric and probabilistic perspectives are welcome (manifolds, information geometry, high-dimensional probability, kernels, random matrices, algebraic and topological views) when they explain something.
- Then practice: failure modes, what empirical work shows (with its scale and conditions), and current research directions with named papers.`;

// The learner: "treat the AI part like a general ml/ai book".
export const ML_GENERAL = `- NO BIOLOGY AT ALL. This is a chapter of a general machine-learning textbook, like those of Bishop, Murphy or Goodfellow. No cells, genes, proteins, sequencing, assays, donors or omics, not in an example, a question, a research idea or a tool, even when a source uses them: take the source's method and explain it with your own neutral example (numbers, coins, points in the plane, images, text, games, weather, sensors, shopping). A program rejects the lesson if biology appears anywhere.
- Standard results that every textbook of the field teaches may be stated from your own knowledge when you are certain of them; what a particular study did or found comes only from its source text.`;

export const MATH = `MATH: use $…$ for inline formulas and symbols and put a central equation or derivation step on its own line between $$…$$; no spaces just inside the dollars. Plain numbers and units stay plain text (12 UMIs, 10 bp, 37 °C). Gene and protein names in backticks (\`TP53\`). Write money as "USD 5". In JSON, escape every backslash (\\\\frac).`;
