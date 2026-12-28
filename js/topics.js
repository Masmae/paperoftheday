// Topics and concepts, with no DOM and no AI: shared by the app, the daily run and the tests.
//
// - topicTags(text): a paper's biological domain, assay and ML method, from a fixed vocabulary
//   (these are topics, unlike the scoring signals shown as "Matched on").
// - matchLessons(text, curriculum): the lessons that best explain a paper, found by matching the
//   same vocabulary against each lesson's title and declared concepts (3×) and its focus.
//   courseCurriculum(course) adapts learn/course.json to the shape it reads.
// - concepts(...): one or two concepts to explain on a paper's page, each with a plain definition
//   and its best lesson.

// kind: "domain" (biology the paper is about), "assay" (how the data were measured), "method" (the ML).
// `re` is matched as whole words or word starts. `def` is shown under "Understand this paper".
export const VOCAB = [
  // ---- assays
  { id: "scrna", kind: "assay", label: "single-cell RNA-seq", re: /\bsingle[- ](cell|nucleus|nuclei)\b|\bscRNA|\bsnRNA|\bdroplet-based\b/i,
    def: "Sequencing the RNA of thousands to millions of individual cells, giving one gene-expression profile per cell instead of one average per sample." },
  { id: "spatial", kind: "assay", label: "spatial transcriptomics", re: /\bspatial(ly)?[- ]?(resolved )?(transcriptom|omics|gene expression|proteom)|\bVisium\b|\bMERFISH\b|\bXenium\b|\bCosMx\b|\bStereo-seq\b|\bSlide-seq/i,
    def: "Measuring gene expression while keeping each measurement's position in the tissue. Sequencing-based methods capture RNA on a barcoded grid of spots; imaging-based ones count molecules under a microscope." },
  { id: "histology", kind: "assay", label: "histology images", re: /\bH&E\b|\bhematoxylin|\bhaematoxylin|\bhistolog|\bwhole[- ]slide images?|\bpatholog(y|ical) (images?|slides?)/i,
    def: "Stained tissue sections imaged under a microscope; H&E staining colours nuclei blue-purple and cytoplasm and matrix pink, and is routine in every hospital." },
  { id: "atac", kind: "assay", label: "chromatin accessibility", re: /\bATAC\b|\bchromatin accessibility\b|\bopen chromatin\b|\bscATAC/i,
    def: "Which stretches of DNA are open enough for proteins to bind, measured for example with ATAC-seq. Open regions mark active promoters and enhancers." },
  { id: "multiome", kind: "assay", label: "multiomics", re: /\bmulti-?omic|\bmultiome\b|\bCITE-seq\b|\bmultimodal (single[- ]cell|omics)/i,
    def: "Measuring several molecular layers (RNA, chromatin, proteins…) in the same samples or cells, so they can be linked rather than studied apart." },
  { id: "perturbseq", kind: "assay", label: "perturbation screens", re: /\bPerturb-seq\b|\bCROP-seq\b|\bCRISPR (screen|perturbation|knockout screen)s?|\bpooled (CRISPR )?screens?|\bgenetic perturbations?\b|\bperturbation (screen|data|atlas)/i,
    def: "Switching genes off (or on) one at a time, often with CRISPR, and reading out how each cell responds. These data are used to train and test models that predict perturbation effects." },
  { id: "bulk", kind: "assay", label: "bulk RNA-seq", re: /\bbulk (RNA|transcriptom|expression|tissue|data|samples?|profiles?|deconvolution)|\bdeconvolution\b/i,
    def: "Sequencing the RNA of a whole sample at once: one averaged expression profile per sample, cheap and deep, but blind to which cells contributed what." },
  { id: "proteomics", kind: "assay", label: "proteomics", re: /\bproteom|\bmass spectrometry\b|\bphosphoproteom/i,
    def: "Measuring proteins directly, usually by mass spectrometry. Protein levels only loosely follow RNA levels, so proteomics adds information transcriptomics misses." },
  { id: "variants", kind: "assay", label: "genetic variants", re: /\bGWAS\b|\bgenome-wide association|\bvariant effects?\b|\bQTLs?\b|\bnoncoding variants?\b|\bfine-mapping\b|\bpolygenic\b/i,
    def: "Differences in DNA sequence between individuals. Association studies link variants to traits; the hard part is working out which variant does what, in which cell type." },
  { id: "imaging", kind: "assay", label: "cell imaging", re: /\bmicroscop|\bcell painting\b|\bfluorescence imag|\blive-cell imag/i,
    def: "Images of cells or tissues under a microscope. Models can read morphology at scale that people would score by eye." },
  // ---- biological domains
  { id: "protein", kind: "domain", label: "protein structure", re: /\bprotein (structure|design|folding|language)|\bAlphaFold|\bRoseTTAFold|\bbinders?\b|\bantibod(y|ies) design/i,
    def: "How a chain of amino acids folds into a 3D shape, and how that shape lets the protein bind and act. Structure prediction and design models learn this from sequences and solved structures." },
  { id: "generegulation", kind: "domain", label: "gene regulation", re: /\bgene regulat|\bregulatory (network|element|grammar|code)|\btranscription factors?\b|\benhancers?\b|\bcis-regulatory\b|\bGRNs?\b/i,
    def: "How cells decide which genes to switch on: transcription factors bind short DNA motifs in promoters and enhancers, combining like a program into gene regulatory networks." },
  { id: "epigenetics", kind: "domain", label: "epigenetics", re: /\bepigen|\bDNA methylation\b|\bhistone|\bchromatin (state|structure|modification)/i,
    def: "Chemical marks on DNA and its packaging proteins that change which genes can be read, without changing the sequence itself." },
  { id: "cancer", kind: "domain", label: "cancer", re: /\bcancers?\b|\btumou?rs?\b|\boncolog|\bcarcinoma|\bmetasta/i,
    def: "Cells that escape the controls on growth and death through accumulated mutations. Tumours are mixtures of cancer cells and the immune and stromal cells around them." },
  { id: "tme", kind: "domain", label: "tumor microenvironment", re: /\btumou?r microenvironment|\bTME\b|\btumou?r-infiltrating|\bimmuno-?oncology/i,
    def: "The immune cells, fibroblasts, blood vessels and matrix surrounding cancer cells. Its make-up shapes whether a tumour grows and whether immunotherapy works." },
  { id: "immunology", kind: "domain", label: "immunology", re: /\bimmun(e|ity|olog)|\bT[- ]cells?\b|\bB[- ]cells?\b|\bantigens?\b|\bTCRs?\b|\bcytokines?\b/i,
    def: "The body's defence system: innate cells that react fast and generically, and T and B cells whose receptors recognise specific antigens and remember them." },
  { id: "development", kind: "domain", label: "development", re: /\bdevelopment(al)? (biology|atlas|trajector)|\bembryo|\bdifferentiation\b|\bcell fate|\blineage tracing\b|\borganoids?\b|\bstem cells?\b/i,
    def: "How one fertilised cell becomes many specialised cell types, following signals and gene programs that narrow each cell's possible fates." },
  { id: "neuro", kind: "domain", label: "neuroscience", re: /\bneurons?\b|\bneuronal\b|\bneuro(science|degenerat|logic|development|psychiatr)|\bbrain\b|\bcortex\b|\bcortical\b|\bsynap/i,
    def: "The nervous system, from the electrical signalling of single neurons to the many cell types of the brain catalogued by single-cell atlases." },
  { id: "drugs", kind: "domain", label: "drug discovery", re: /\bdrug (discovery|design|response|repurposing)|\bsmall molecules?\b|\bcompounds?\b|\bmolecule generation\b|\btherapeutics?\b/i,
    def: "Finding molecules that change a disease process: identifying a target, then designing or screening compounds and predicting how cells respond to them." },
  { id: "cellatlas", kind: "domain", label: "cell atlases", re: /\bcell atlas|\batlas(es)? of\b|\bHuman Cell Atlas\b|\bcell types? (annotation|identity)|\bcell[- ]type annotation/i,
    def: "Reference maps of every cell type in a tissue or organism, built from single-cell data, that new datasets are compared and annotated against." },
  { id: "virtualcell", kind: "domain", label: "virtual cells", re: /\bvirtual (cells?|tissues?|spatial)\b|\bin silico (perturbation|cell)/i,
    def: "Models that aim to simulate how a cell (or tissue) would look or respond under conditions never measured, standing in for some experiments." },
  { id: "evolution", kind: "domain", label: "evolution", re: /\bevolution(ary)?\b|\bphylogen|\bconserv(ed|ation) (across|of)\b|\bcross-species\b/i,
    def: "How sequences and traits change over generations. Conservation across species is a strong hint that a sequence matters." },
  // ---- ML methods
  { id: "foundation", kind: "method", label: "foundation models", re: /\bfoundation models?\b|\bscFMs?\b|\bpre-?trained (on|models?)\b|\bpretraining\b/i,
    def: "Large models pretrained on broad data without task labels, then reused for many tasks by probing, fine-tuning or prompting. In single-cell biology they are trained on millions of cells." },
  { id: "transformer", kind: "method", label: "transformers", re: /\btransformers?\b|\bself-attention\b|\battention mechanism/i,
    def: "Networks built from attention, which lets every token look at every other token. They underlie language models and most biological foundation models." },
  { id: "llm", kind: "method", label: "language models", re: /\b(large )?language models?\b|\bLLMs?\b|\bGPT-?\d|\bchatbots?\b/i,
    def: "Transformers trained to predict the next (or a masked) token in text. Biology borrows the recipe for DNA, protein and cell 'languages'." },
  { id: "plm", kind: "method", label: "protein language models", re: /\bprotein language models?\b|\bESM(?:-?\d\w*|Fold)?\b|\bProtT5\b/,
    def: "Language models trained on millions of protein sequences. Their embeddings capture structure and function learned from evolution alone." },
  { id: "genomiclm", kind: "method", label: "DNA sequence models", re: /\bgenomic language models?\b|\bDNA (language |foundation )?models?\b|\bsequence-to-function\b|\bEnformer\b|\bBorzoi\b|\bEvo ?2?\b/,
    def: "Models that read DNA sequence directly and predict what it does, such as gene expression or chromatin marks, or learn the sequence's grammar." },
  { id: "generative", kind: "method", label: "generative models", re: /\bgenerative\b|\bdiffusion models?\b|\bflow matching\b|\bscore-based\b|\bdenoising diffusion\b/i,
    def: "Models that learn a whole data distribution so they can sample new examples, for example new protein structures or plausible cell states." },
  { id: "vae", kind: "method", label: "variational autoencoders", re: /\bvariational autoencoders?\b|\bVAEs?\b|\bscVI\b|\blatent variable models?\b/i,
    def: "Models that compress each data point to a few latent variables and learn to reconstruct it. scVI uses one to model single-cell counts while correcting for batches." },
  { id: "gnn", kind: "method", label: "graph neural networks", re: /\bgraph neural|\bGNNs?\b|\bmessage passing\b|\bgraph transformers?\b/i,
    def: "Networks that pass messages along the edges of a graph, such as cells next to each other in a tissue or genes in a regulatory network." },
  { id: "contrastive", kind: "method", label: "self-supervised learning", re: /\bcontrastive\b|\bself-supervised\b|\bmasked (gene|language|token|autoencod)|\bmasked modell?ing\b/i,
    def: "Learning representations without labels, by hiding part of the data and predicting it, or by pulling matched views of the same thing together." },
  { id: "ot", kind: "method", label: "optimal transport", re: /\boptimal transport\b|\bWasserstein\b|\bSinkhorn\b/i,
    def: "The cheapest way to move one distribution onto another. In single-cell work it matches unpaired cells across time points or conditions." },
  { id: "causal", kind: "method", label: "causal inference", re: /\bcausal\b|\bcounterfactual\b|\bconfound/i,
    def: "Reasoning about what would happen under an intervention, not just what co-occurs. It is the right frame for predicting perturbation effects." },
  { id: "perturbpred", kind: "method", label: "perturbation prediction", re: /\bperturbation (prediction|response|effects?|modell?ing)|\bpredict\w* (the )?(effects?|responses?) of (genetic |chemical )?perturbations?|\bunseen perturbations?\b/i,
    def: "Predicting how cells' gene expression changes when a gene is knocked out or a drug is added, ideally for perturbations the model never saw." },
  { id: "benchmark", kind: "method", label: "benchmarking", re: /\bbenchmark|\bbaselines?\b|\bzero-change\b|\bsystematic evaluation\b/i,
    def: "Comparing methods on the same data, splits and metrics. A good benchmark includes simple baselines, which complex models often fail to beat." },
  { id: "leakage", kind: "method", label: "data splits and leakage", re: /\b(data )?leakage\b|\b(donor|patient|sample)-level splits?\b|\bheld-out (donors?|patients?|cohorts?|perturbations?)\b|\btrain(ing)?[/-]test (split|overlap)|\bsplit design\b/i,
    def: "How data are divided into training and test sets. If test examples resemble training ones (same donor, same perturbation, similar sequence), scores look better than they will be on truly new data." },
  { id: "interpretability", kind: "method", label: "interpretability", re: /\binterpretab|\bexplainab|\battribution\b|\bsparse autoencoders?\b|\bsaliency\b/i,
    def: "Working out what a trained model has learned and why it predicts what it does, from feature attributions to finding interpretable internal features." },
  { id: "uncertainty", kind: "method", label: "uncertainty", re: /\buncertaint|\bcalibrat|\bconformal\b|\bout-of-distribution\b/i,
    def: "Knowing when a model's prediction can be trusted: calibrated confidence, prediction sets, and recognising inputs unlike the training data." },
  { id: "finetune", kind: "method", label: "fine-tuning", re: /\bfine-?tun|\blinear prob|\bLoRA\b|\btransfer learning\b|\bfrozen (embeddings?|representations?|models?)/i,
    def: "Adapting a pretrained model to a task: a linear probe on frozen features, light adapters such as LoRA, or updating all weights." },
  { id: "agents", kind: "method", label: "AI agents", re: /\bagentic\b|\b(AI|LLM|autonomous|multi-?agent) agents?\b/i,
    def: "Language-model systems that plan, call tools and act over several steps, for example designing and analysing experiments." },
  { id: "multimodal", kind: "method", label: "multimodal integration", re: /\bmultimodal\b|\bmulti-modal\b|\bcross-modal\b|\bintegrat\w* (modalities|omics layers|data types)/i,
    def: "Combining different kinds of data (images, sequences, expression, text) in one model, either by fusing them or by aligning their representations." },
  { id: "scaling", kind: "method", label: "scaling", re: /\bscaling (law|behaviou?r|effect)s?\b|\bmodel size\b|\bparameters? count\b|\bbillions? of parameters\b/i,
    def: "How performance changes with model size, data and compute. In biology it is still debated how far bigger models keep helping." },
];

const KIND_ORDER = { domain: 0, assay: 1, method: 2 };
export const KIND_LABEL = { domain: "Biology", assay: "Data", method: "Method" };
const BY_ID = new Map(VOCAB.map((c) => [c.id, c]));
export const conceptById = (id) => BY_ID.get(id) ?? null;

/** How often `re` occurs in `text` (whole-text count, capped). */
function count(re, text) {
  if (!text) return 0;
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let n = 0;
  for (const _ of text.matchAll(g)) if (++n >= 6) break;
  return n;
}

/** A paper's text for topics: { title, body } (the body is the abstract plus summary parts when there are any). */
export function paperText(p) {
  const s = p.summary ?? {};
  return { title: p.title ?? "", body: [p.abstract, s.tldr, s.approach, ...(s.findings ?? []), s.result].filter(Boolean).join(" \n ") };
}

/**
 * Concept weights { id → weight } for a paper text ({ title, body }) or a plain string: 3 for a
 * concept named in the title, plus up to 3 for its mentions in the body.
 */
export function conceptWeights(text) {
  const { title = "", body = "" } = typeof text === "string" ? { body: text } : text;
  const w = {};
  for (const c of VOCAB) {
    const n = 3 * Math.min(1, count(c.re, title)) + Math.min(3, count(c.re, body));
    if (n) w[c.id] = n;
  }
  return w;
}

/**
 * Topic tags for a paper (or any text): up to `max` vocabulary labels, strongest first within
 * domain, assay and method. Returns [{ id, label, kind }].
 */
export function topicTags(pOrText, max = 6) {
  const w = conceptWeights(typeof pOrText === "string" ? pOrText : paperText(pOrText));
  const ids = Object.keys(w).sort((a, b) => w[b] - w[a] || VOCAB.indexOf(BY_ID.get(a)) - VOCAB.indexOf(BY_ID.get(b))).slice(0, max);
  return ids.map((id) => BY_ID.get(id)).sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || w[b.id] - w[a.id])
    .map(({ id, label, kind }) => ({ id, label, kind }));
}

// Each lesson's concepts, computed once per curriculum object: 3 for a concept in the title, 1 for
// one in the focus. `n` counts the concepts in the title, so a lesson about one thing wins a tie
// against a lesson that bridges two ("scRNA-seq Technologies" over "Integrating Bulk with Single-Cell").
const lessonCache = new WeakMap();
function lessonConcepts(curriculum) {
  let list = lessonCache.get(curriculum);
  if (list) return list;
  list = [];
  for (const t of curriculum.tracks ?? []) {
    for (const u of t.units ?? []) {
      for (const l of u.lessons ?? []) {
        if (l.extra) continue;                         // optional extras aren't matched to papers
        const w = {};
        let n = 0;
        for (const c of VOCAB) {
          // A concept the lesson declares (core lessons list theirs) counts like one named in its title.
          const inTitle = Math.min(1, count(c.re, l.title) + (l.concepts?.includes(c.id) ? 1 : 0));
          const s = 3 * inTitle + Math.min(1, count(c.re, l.focus ?? ""));
          if (s) w[c.id] = s;
          n += inTitle;
        }
        list.push({ id: l.id, title: l.title, track: t.id, unit: u.id, w, n: Math.max(1, n) });
      }
    }
  }
  lessonCache.set(curriculum, list);
  return list;
}
const publicLesson = ({ w: _w, n: _n, ...rest }) => rest;

/** The core curriculum (learn/course.json) in the shape the matchers read: one track of units, each lesson's focus its question and objective. */
const courseCache = new WeakMap();
export function courseCurriculum(course) {
  let c = courseCache.get(course);
  if (!c) {
    c = { tracks: [{ id: "core", units: course.units.map((u) => ({ id: u.id, lessons: u.lessons.map((l) => ({ id: l.id, title: l.title, focus: `${l.question} ${l.objective}`, concepts: l.concepts })) })) }] };
    courseCache.set(course, c);
  }
  return c;
}

/**
 * The syllabus lessons that best explain a text ({ title, body } or a string): [{ id, title, track,
 * unit, score, via }], best first, at most one per unit, and only lessons sharing a concept the
 * text leans on. `via` is the concept that contributed most. Deterministic: ties go to the more
 * specific lesson, then the earlier one.
 */
export function matchLessons(text, curriculum, { limit = 2, min = 6 } = {}) {
  const w = conceptWeights(text);
  const scored = [];
  for (const L of lessonConcepts(curriculum)) {
    let score = 0, via = null, best = 0;
    for (const [id, lw] of Object.entries(L.w)) {
      if (!w[id]) continue;
      const s = w[id] * lw;
      score += s;
      if (s > best) { best = s; via = id; }
    }
    if (score >= min) scored.push({ ...L, score, via });
  }
  scored.sort((a, b) => b.score - a.score || a.n - b.n);
  const out = [], units = new Set();
  for (const s of scored) {
    if (units.has(s.unit)) continue;
    units.add(s.unit);
    out.push(publicLesson(s));
    if (out.length >= limit) break;
  }
  return out;
}

// For explaining a paper, data and methods come first: they're what a reader is most likely missing.
const EXPLAIN_ORDER = { assay: 0, method: 1, domain: 2 };

/**
 * Concepts to explain on a paper's page: the summary's own (term + definition) when it has them,
 * else the vocabulary's strongest. Each gets its best lesson (or null): [{ id?, term, definition, lesson }].
 */
export function paperConcepts(p, curriculum, max = 2) {
  const own = (p.summary?.concepts ?? []).filter((c) => c?.term && c?.definition).slice(0, max);
  if (own.length) {
    return own.map((c) => ({ term: c.term, definition: c.definition,
      lesson: curriculum ? matchLessons({ title: c.term, body: c.definition }, curriculum, { limit: 1, min: 3 })[0] ?? null : null }));
  }
  const w = conceptWeights(paperText(p));
  const ids = Object.keys(w).sort((a, b) => w[b] - w[a] || EXPLAIN_ORDER[BY_ID.get(a).kind] - EXPLAIN_ORDER[BY_ID.get(b).kind]).slice(0, max);
  return ids.map((id) => {
    const c = BY_ID.get(id);
    return { id, term: c.label, definition: c.def, lesson: curriculum ? lessonFor(id, curriculum) : null };
  });
}

/** The best lesson for one vocabulary concept: the most weight on it, the most specific, the earliest. */
export function lessonFor(id, curriculum) {
  const best = lessonsForConcept(id, curriculum, 1)[0];
  return best && best.score >= 3 ? best : null;          // named in a lesson title, not just its focus
}

/** Every lesson that teaches a concept, best first. */
export function lessonsForConcept(id, curriculum, limit = 4) {
  return lessonConcepts(curriculum).filter((L) => L.w[id])
    .map((L, i) => ({ L, i, s: L.w[id] / L.n }))
    .sort((a, b) => b.s - a.s || a.i - b.i).slice(0, limit)
    .map(({ L }) => ({ ...publicLesson(L), score: L.w[id], via: id }));
}
