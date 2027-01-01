// How the lessons must read: a tutorial review article with one fixed structure, its paragraphs and
// sentences built by the usual rules of scientific writing. GUIDE goes to the writer, editPrompt to
// the language editor that goes over the draft, and styleProblems finds by program what can be found so.
// Ideas from K-Dense "scientific-writing", master-cai "research-paper-writing" (MIT), yuan1z0825
// "nature-polishing" (Apache-2.0), and Strunk, The Elements of Style (public domain); wording and
// examples are this project's own.
import { pieces, show } from "./review.mjs";

/** The sections of every lesson, in order: [headings allowed, what the section does]. */
export const STRUCTURE = {
  ml: [
    [["Background and notation"], "the setting, the quantities involved and their notation, and the prior result or standard method the topic starts from. Every symbol used later is defined here or where it first appears."],
    [["Formulation"], "the method or central result: its formal statement with its assumptions, and the derivation."],
    [["Theoretical analysis"], "what follows from the formulation: interpretation of its terms, limiting cases, conditions for validity, relation to neighbouring methods."],
    [["Empirical evidence"], "what has been measured: the studies, their setting and scale, the effect sizes, and what they do and don't establish. The experiment block goes here."],
    [["Limitations and extensions"], "where the assumptions fail, the consequences, and the modifications that address each failure."],
  ],
  bio: [
    [["Background"], "the biological problem, the molecules or structures involved, each introduced by its function, and what was known before."],
    [["Molecular mechanism", "Structure and organization"], "the steps in causal order: which molecule acts on what, with what result. (Use \"Structure and organization\" when the topic is a structure, not a process.)"],
    [["Regulation and quantitative behavior"], "what controls the process, its rates, affinities, copy numbers and timescales, and a simple quantitative model where one explains the behavior."],
    [["Experimental evidence"], "the decisive experiments: design, result, inference, and what remained open. The experiment block goes here."],
    [["Biological significance and exceptions"], "consequences for the cell or organism and for disease, variation between contexts and species, and exceptions to the general mechanism."],
  ],
};
export const structureText = (track) => STRUCTURE[track].map(([names, job], i) => `${i + 1}. ${names.map((n) => `"${n}"`).join(" or ")}: ${job}`).join("\n");

const PARAGRAPH = `Paragraphs
- One paragraph, one message. Its first sentence states that message as a complete claim or definition (the topic sentence). The next sentences support it: definition, derivation, mechanism, evidence or condition, each following from the one before. The last sentence gives the consequence or the limit of the claim; it never repeats the first and never delivers a moral.
- Before a definition, equation or result, say what it is needed for; after it, say what follows. The reader should never wonder why a statement is there.
- Refer only to what the text has already set up: no "the Gaussian model" or "the paired-view objective" before the paragraph that defines it. A question never introduces a setting that the text then relies on.
- Test: the first sentences of a section's paragraphs, read alone in order, give a correct summary of the section.
- 4 to 7 sentences, 70 to 150 words. When a second message appears, start a new paragraph.
- A paragraph that opens a new topic within a section begins with a bold run-in heading, a noun phrase of 2 to 6 words naming it with the field's own term: "**Evidence lower bound.** ...", "**Mismatch recognition.** ...". Two to four per section.

Sentences
- Connected prose, not a list of statements. Vary the length: a short sentence for a definition or a conclusion, a longer one (up to 30 words) that joins a claim with its reason, condition or contrast. Two short neighbours that state a cause and its effect belong in one sentence. Never three sentences in a row of the same form.
- Concrete before abstract: name who or what acts, on what, with what result. Do not stack abstract nouns ("the objectives of prediction from compressed representations"); turn them into verbs ("a model is trained to predict Y from a compressed representation of X"). If a sentence only makes sense to someone who already knows the topic, rewrite it as two that explain it.
- One proposition per sentence, with its reason or condition. Subject and verb stay close together, near the beginning. The subject is the thing studied.
- Begin with what the reader already has, end with what is new. Every "this" or "these" has a noun.
- Join sentences by their logical relation (because, therefore, whereas, provided that, in contrast), not by "moreover" or "additionally".
- Present tense for established facts and for mathematics, past tense for what a study did and found.

Words
- American spelling (behavior, normalize, tumor).
- Use the standard term of the field, as its textbooks and the sources use it, and the same term every time. Never coin a name or a compound of your own ("two-exit approximation", "observation geometry", "identity audit"), never replace a term by a paraphrase or a metaphor ("spends bits", "surcharge", "route", "recipe", "the move").
- Say "distribution", not "law", for a probability distribution: the data distribution $p$, the model distribution $q$, the joint distribution; never "source law" or "coding law".
- Plain verbs: is, has, shows, binds, increases, maximizes. No figurative verbs for molecules or models (wants, decides, cares, pays, buys, knows, speaks).
- No evaluation or drama: remarkable, elegant, crucial, powerful, striking, surprising, key, simply, of course.
- No "you", no questions in the text, no contractions, no dashes as punctuation, no announcements ("Note that", "It turns out that", "We now turn to").`;

const EXAMPLES = `Examples
- None by default. A definition, a mechanism or a derivation with its limiting cases explains the idea without one.
- Permitted only when it does analytical work: a standard model of the field solved in closed form (linear-Gaussian model, two-component mixture, two-state promoter), a known counterexample that shows an assumption is necessary, or a real experiment, organism, gene or benchmark from the sources. Never an invented situation, never everyday objects, never arithmetic with chosen numbers.`;

export const GUIDE = `HOW IT MUST READ
A tutorial review article, as in Annual Reviews, Nature Reviews or Foundations and Trends, written by a specialist for a scientist of a neighbouring field. The reader is a working researcher who is new to this topic. It must be understood at first reading, without going back: that is the first requirement, and scientific exactness is the second. An expert's compressed summary of the topic is a failure, even if every statement in it is right. Clarity comes from order, definitions and explicit logical steps, not from simplification, examples or informal language.

Introduction (the "hook" field)
- In this order: the topic and why it matters (1–2 sentences); what is established (1–2); the specific problem or limitation (1–2); what the lesson covers, in the order of its sections (1). No hook, no riddle, no example, no bold run-in heading.
- A reader who knows none of the lesson's terms must understand every sentence of it at first reading. Say concretely what each method does, to what, and for what purpose, with a term explained in the same sentence or left for later. Do not summarize the whole lesson in abstract nouns.
  Wrong: "Information theory expresses the objectives of density estimation, lossy reconstruction, and prediction from compressed representations in bits. A coding interpretation requires both a probability law that defines the cost and a specification of what the decoder must recover."
  Right: "Many machine-learning models are trained either to assign high probability to data or to compress data into a small representation. Information theory describes both tasks with one quantity, the number of bits needed to encode the data. A model that assigns high probability to an observation can encode it in few bits, so maximizing likelihood is equivalent to minimizing code length."

Content
- At most three main ideas in the whole lesson, each developed fully and carried through the sections: formulated, analysed, tested, limited. When the focus lists more, choose the three a researcher needs most and leave the rest out; never compress a result into a clause to fit it in.
- Mention an earlier lesson only as a reference in parentheses: (see *How DNA Is Copied*).
- Teach each idea in this order: (1) the question it answers, in plain words; (2) the answer, in plain words; (3) the formal statement, with its symbols; (4) what the formula says, term by term, and what follows from it. A formula must never be the first place where the reader meets an idea.
- Technical conditions (finiteness, integrability, regularity, alphabets, block lengths) appear only if the reader would make a mistake without them; otherwise state one standing assumption at the start ("All variables are discrete unless stated otherwise") and do not repeat it. Leave out proofs of classical theorems: state the theorem, its meaning, and the one reason it is true.
- Define every symbol, and every term a scientist outside the field would not know, in or before the sentence that first uses it: one exact clause. Do not define what any quantitative researcher knows.
- Derivations: state the assumptions, then each non-obvious step with its justification. After a central equation, say what each term represents and what happens in the limiting cases.
- Each specific empirical claim names its study by author and year, with the system and the size of the effect when the source gives them. Group studies by what they show, not one after another.
- The sources you are given may be abstracts or excerpts. Never mention that, or what "the abstract" does or doesn't say: report what the study found, and choose for the experiment block the study whose design and result you know best from the sources.
- Separate what is established, what holds in particular settings and what is disputed. Hedge once, where the uncertainty is.

${PARAGRAPH}

${EXAMPLES}

Questions in checks, quiz and review items are direct questions ending in a question mark ("Which coordinate receives rate first, and why?"), never commands ("Identify which…"), and have the same register: which assumption fails, what an estimator measures, what a result does and does not show. No invented scenario, no arithmetic.

Two model paragraphs
Machine learning: "**Evidence lower bound.** The evidence lower bound (ELBO) replaces an intractable marginal likelihood by a tractable objective. For observations $x$, latent variables $z$ and any distribution $q(z)$, Jensen's inequality gives $\\log p(x) \\ge \\mathbb{E}_{q}[\\log p(x,z) - \\log q(z)]$. The difference between the two sides equals $D_{\\mathrm{KL}}(q(z)\\,\\|\\,p(z\\mid x))$. Maximizing the bound over $q$ is therefore equivalent to minimizing the divergence from the exact posterior. When the variational family does not contain that posterior, the bound remains strict, and maximizing it over the model parameters can yield estimates that differ from maximum likelihood."
Biology: "**Recognition of premature termination codons.** Nonsense-mediated decay (NMD) degrades messenger RNAs on which translation terminates prematurely. Splicing deposits an exon junction complex (EJC) 20 to 24 nucleotides upstream of each exon junction, and the first translating ribosome removes the EJCs it encounters. An EJC therefore remains on the transcript only when translation terminates upstream of it. The remaining EJC promotes phosphorylation of the helicase UPF1, which recruits the decay enzymes. Because the last exon has no downstream junction, a premature codon there usually escapes this pathway."`;

// ---------------------------------------------------------------- what a program can check

const WORDS = /\b(?:remarkabl[ey]|strikingly|striking|elegant(?:ly)?|surprising(?:ly)?|crucial(?:ly)?|powerful|quietly|simply|of course|notably|importantly|interestingly|in essence|at its heart|it turns out|note that|moreover|additionally|furthermore|recipe|surcharge|pays? (?:for|a)|buys?|the abstract|excerpts?|(?:probability|coding|source|joint|marginal|conditional|reference|target|output|reconstruction|noise|encoder|product|population) laws?)\b/gi;
const ADDRESS = /\b(?:you|your|yours|let's|don't|doesn't|isn't|can't|won't|it's|aren't)\b/gi;
const plain = (t) => t.replace(/\$\$[\s\S]*?\$\$/g, " ").replace(/\$[^$]*\$/g, "X").replace(/`[^`]*`/g, "X");
const count = (t) => t.split(/\s+/).filter(Boolean).length;
const sentences = (t) => t.replace(/\b(?:et al|e\.g|i\.e|vs|cf|approx|Fig|Eq)\./g, (x) => x.replace(/\./g, "")).replace(/^\*\*[^*]+\*\*\s*/, "").split(/(?<=[.!?])\s+(?=[A-Z"*])/).filter((s) => count(s) > 1);

/**
 * Where a lesson departs from the structure and the style: { errors, warnings } as sentences for the
 * editor. Errors: other sections than STRUCTURE's, or words the guide rules out. Warnings: lengths.
 */
export function styleProblems(C) {
  const errors = [], warnings = [], want = STRUCTURE[C.track], have = C.sections ?? [];
  if (have.length !== want.length || want.some(([names], i) => !names.includes(have[i]?.heading)))
    errors.push(`sections: must be exactly these, in order: ${want.map(([n]) => n.join(" or ")).join(" | ")} (now: ${have.map((s) => s.heading).join(" | ")})`);
  if (/^\s*\*\*/.test(C.hook ?? "")) errors.push("hook: the introduction has a bold run-in heading");
  const prose = [["hook", C.hook ?? ""], ...have.flatMap((s, i) => (s.blocks ?? []).flatMap((b, j) => (b.type === "text" ? [[`sections[${i}].blocks[${j}]`, b.text ?? ""]]
    : b.type === "experiment" ? [[`sections[${i}].blocks[${j}]`, [b.design, b.result, b.logic].join("\n\n")]] : [])))];
  for (const [where, text] of prose) {
    const t = plain(text);
    const words = [...new Set([...(t.match(WORDS) ?? []), ...(t.match(ADDRESS) ?? [])].map((x) => x.toLowerCase()))];
    if (words.length) errors.push(`${where}: uses ${words.map((x) => `"${x}"`).join(", ")}`);
    if (t.includes("?")) errors.push(`${where}: asks a question in the text`);
    if (/—|\s–\s/.test(t)) errors.push(`${where}: uses a dash as punctuation`);
    for (const s of sentences(t)) if (count(s) > 36) warnings.push(`${where}: a sentence of ${count(s)} words: "${s.slice(0, 70)}…"`);
    for (const p of t.split(/\n{2,}/)) if (count(p) > 180) warnings.push(`${where}: a paragraph of ${count(p)} words: "${p.slice(0, 60)}…"`);
  }
  for (const [i, s] of have.entries()) if (!(s.blocks ?? []).some((b) => b.type === "text" && /^\*\*[^*]+\*\*/m.test(b.text ?? ""))) warnings.push(`sections[${i}]: no bold run-in heading`);
  return { errors, warnings };
}

/** The language editor's request: the draft as labelled pieces, and the problems a program found. */
export const editPrompt = (C, { errors, warnings }) => `You are the scientific editor of a review journal. Edit the lesson "${C.title}" so that it reads as a published tutorial review: clear, exact, well ordered. The author's facts, equations, numbers, citations and argument stay as they are; you change how they are said and in what order. Add no facts.

Go through the introduction and every text paragraph and apply these rules. Rewrite a paragraph completely when its message is not stated in its first sentence, when it carries more than one message, or when a sentence needs a second reading.

${PARAGRAPH}

${EXAMPLES}

SECTIONS (fixed; headings exactly as given):
${structureText(C.track)}

Start with the introduction: would a scientist who has never met these terms understand each sentence at first reading? If not, write it anew, concretely.
Ask of each paragraph: What is its one message, and is that the first sentence? Does each sentence follow from the one before? Is each term the field's standard term, defined before use? Could a specialist object to a word as unusual, invented or figurative? Would a scientist from another field understand it at first reading, or does it only remind an expert of what they know? Is each idea said in words before its formula? Is a side condition interrupting an explanation that is right without it? Delete any example that does no analytical work.
Read each section aloud: join choppy neighbouring sentences by their logical relation, and give each paragraph its reason for being there. Word every check, quiz and review prompt as a direct question ending in a question mark.
Apply the same rules to the other parts (experiment, models, ideas, recap, glossary, questions) where their wording is informal, invented or unclear. Keep the keyed answers and the meaning of every choice.
${errors.length + warnings.length ? `\nA PROGRAM FOUND (fix all):\n${[...errors, ...warnings].map((x) => `- ${x}`).join("\n")}\n` : ""}
LESSON (each piece under its label):

${show(pieces(C))}

Reply with JSON only, giving ONLY the pieces you change, each complete, under its label:
{"changes": [{"where": "<label>", "value": <its complete new content: a string for a text block, heading, introduction, recap line, process or design; the whole object for anything else>}, …]}
Keep paragraphs separated by blank lines and math as $…$ and $$…$$. In JSON, escape every backslash (\\\\frac).`;
