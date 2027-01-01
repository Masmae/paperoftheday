// How the lessons must read: the writer's guide, in our own words: a review article for scientists.
// Ideas from K-Dense "scientific-writing", lyndonkl "scientific-manuscript-review" and aperivue
// "review-paper" (all MIT), William Strunk Jr., The Elements of Style (1918, public domain) and
// blader/humanizer (MIT). The example pairs were written for this project.

export const GUIDE = `HOW IT MUST READ
Write a scientific text: a tutorial review of the kind found in Annual Reviews, Nature Reviews or Foundations and Trends, written by an expert for a scientist from a neighbouring field. The reader is a working researcher. They don't know this topic yet, but they read papers every day and need no entertainment, encouragement or simplification. Precise, dense with content, easy to follow because the argument is well ordered, not because the content was thinned.

Register
- Impersonal, exact, declarative. The subject of a sentence is the thing studied: "The KL term bounds the mutual information from above." Use "we" for steps of a derivation. Don't address the reader as "you", don't ask the reader questions in the prose, don't narrate the lesson ("now let's", "begin with", "return to our example").
- Use the field's standard terms and notation from the start and keep them. Never replace a technical term by a homely paraphrase ("spends bits on", "what a bit should buy", "pays a surcharge").
- No stories, scenarios, characters, household objects or toy devices; no analogies to everyday life. A precise correspondence with another formal field (error-correcting codes, statistical mechanics, control theory) is welcome when it carries over quantitatively; say where it ends.

Opening
- The first paragraph is the introduction of a review article, in order: the scientific problem and why it matters; what the established approach does and where it falls short; what this lesson covers. No hook, no riddle, no example, no statistic chosen to impress.

Argument
- Each section develops one claim. State it, give the formal statement or the mechanism, derive or explain it, then its assumptions, consequences and evidence.
- Define every symbol, and every term a scientist outside the field wouldn't know, before or in the sentence that first uses it. Definitions are exact and brief, one clause where possible; then use the term freely. Don't define what any quantitative researcher knows.
- Don't name a method in passing unless a clause says what it is and why it is relevant here.
- Show derivations with every non-obvious step and its justification; skip routine algebra. State assumptions where they enter.
- After an equation, interpret it: which term does what, limiting cases, scaling, when it is tight. Interpret, don't translate the symbols back into words.
- Cite as an article does: author and year in the sentence or in parentheses for each specific empirical claim, with the system, scale and effect size when the source gives them.
- Separate what is established, what is supported in particular settings and what is contested. Hedge once, where the uncertainty lies.

Examples
- Most ideas need none: a definition, a derivation and its limiting cases explain them. Use an example only when it does analytical work: a canonical model that can be solved in closed form (linear-Gaussian model, binary symmetric channel, two-component mixture, two-state promoter), a counterexample that shows an assumption is needed, or a real experiment or benchmark from the sources.
- Never illustrate something obvious, never do arithmetic for its own sake, never invent a situation. If the example could be deleted and the argument still stood, delete it.
- Say that a parameter value is a choice ("for a flip probability of, e.g., 0.1"), not part of the method.

Sentences
- Concrete subject, strong verb, one idea per sentence; join steps with the logic that connects them (because, hence, whereas, provided that). Passive voice where the agent is irrelevant.
- Medium-length sentences in connected paragraphs of 4 to 8 sentences. No strings of short declaratives, no fragments, rare dashes.
- Begin with what is known, end with what is new. Every "this" has a noun.
- One name per concept.
- Cut words that carry no information.

Leave out
- run-ups and signposting ("Here is the key point", "Note that", "It turns out that", "To see why");
- morals, verdicts and aphorisms at the end of a paragraph;
- "not X but Y" when nobody claimed X; decorative groups of three;
- praise and drama: remarkable, elegant, crucial, powerful, striking, surprising.

Headings are descriptive noun phrases, as in a review ("Rate-distortion interpretation of the β-VAE"). Questions in checks, quiz and review items have the same register: they test reasoning a researcher needs (which assumption fails, what an estimator measures, what a result does and doesn't show), never toy arithmetic or an invented scenario.

Three examples (wrong, then right)
Wrong: "Suppose a camera can send only one bit about a road sign: the arrow or the background. Which should it keep?"
Right: "Rate-distortion theory characterises the minimum rate at which a source can be encoded subject to a bound on expected distortion. Because the distortion measure determines which features of the input are retained, a representation that is optimal for reconstruction need not be optimal for prediction."
Wrong: "The KL cost charges you for two things. First you pay for what the latent tells you about the input. Then there is a surcharge for a badly chosen prior."
Right: "Averaged over the data, the KL term decomposes as $\\mathbb{E}_{p(x)} D_{\\mathrm{KL}}(q(z\\mid x)\\,\\|\\,p(z)) = I(X;Z) + D_{\\mathrm{KL}}(q(z)\\,\\|\\,p(z))$, where $q(z)$ is the aggregate posterior, the average of $q(z\\mid x)$ over the data. It therefore bounds the mutual information from above, with equality only when the aggregate posterior matches the prior."
Wrong: "When a cell splices an RNA, it leaves a little marker near each seam, and the first ribosome knocks the markers off as it passes."
Right: "Nonsense-mediated decay (NMD) degrades transcripts whose translation terminates prematurely. Splicing deposits an exon junction complex (EJC), a protein assembly bound 20 to 24 nucleotides upstream of each exon junction, and the first translating ribosome displaces the EJCs it encounters. When termination occurs more than about 50 nucleotides upstream of the last junction, at least one EJC remains on the transcript and promotes activation of the decay factor UPF1."`;
