// The AI track is a general machine-learning book: outside the lessons marked `applied` in
// learn/curriculum.json it has no biology, not even as an example. Asking the writer wasn't enough,
// so this finds biology in a finished lesson; a lesson that has any isn't published.
const BIOLOGY = /\b(?:genes?|genomes?|genomics?|(?:sc|m|t|r)?RNAs?|DNA|proteins?|proteomics?|(?:multi-?|transcript|metabol)?omics|transcriptom\w*|bioinformatics?|bio(?:logy|logical|logists?|medical|medicine|markers?)|single[- ]cells?|cell (?:types?|states?|lines?|atlas\w*|annotation\w*|populations?)|tissues?|CRISPR|Perturb-seq|enzymes?|chromatin|phylogen\w*|donors?|assays?)\b/gi;

/** The pieces of a lesson ([label, text], as review.mjs lists them) that mention biology: [{ where, words }]. Sources keep their titles. */
export const biologyIn = (pieces) => pieces.filter(([where]) => !where.startsWith("sources")).flatMap(([where, text]) => {
  const words = [...new Set((text.match(BIOLOGY) ?? []).map((w) => w.toLowerCase()))];
  return words.length ? [{ where, words }] : [];
});
