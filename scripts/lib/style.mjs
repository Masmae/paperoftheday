// How the lessons must read: the writer's guide, in our own words. The ideas come from William Strunk Jr., The Elements of Style (1918, public domain; via
// obra/the-elements-of-style), blader/humanizer (MIT), backnotprop/pstack "teach" and
// "technical-writing" (MIT), mattpocock/skills "teach" (MIT) and lyndonkl/claude "socratic teaching
// scaffolds" (MIT). The example pairs were written for this project.

export const GUIDE = `HOW IT MUST READ
As easy to read as possible: this comes before everything else about style. The reader is clever, new to this topic, and reading on a phone because they want to understand it. Explain it to them the way a patient teacher talks: plainly, in order, with a reason for every step. When a passage could be simpler, make it simpler; when it covers too much, cover less and explain that well. What is said must still be correct.

Nothing appears before it is explained
- Say in words what every symbol and function stands for before the first formula that uses it, even the familiar ones: "Call the density of the output $q(x)$: how much probability the model puts near the point $x$." Then the formula. A reader must never meet a letter and wonder what it is.
- Every method, model or idea is introduced before it is used or compared with. Don't drop a name the reader hasn't met here ("no discriminator, no Markov chain"): either explain in a plain sentence what it is and why it matters now, or leave it out. This goes for the opening too, which uses only everyday words and things it explains itself.
- Say that example values are an example: "Suppose, for example, that the two random numbers come out as $U_1 = 0.5$ and $U_2 = 0.25$", never "Draw $U_1 = 0.5$" as if the value were part of the method.
- When a step rests on something from another lesson or course, remind the reader of it in one plain sentence.

Order of ideas
- Open the lesson plainly, the way a good textbook chapter does: say what the topic is, which real problem it solves and what the reader will understand by the end. No riddle, no invented scenario, no "Suppose a camera…", no teasing question. A reader should know after two sentences what this lesson is about.
- Within a section, a small case may come before the general rule when the rule is easier to see that way.
- Choose the example a good textbook would choose: the simplest standard one, which shows exactly the idea at hand and needs no story (for entropy, a fair and a biased coin). If its setup takes more than two sentences, or needs made-up costs, devices or characters, it is the wrong example. Never stretch one example over a whole lesson: when the next idea is clearer with another, change it and say so.
- Work every example through. Say what the things in it are, do the steps one after another with actual numbers or objects, then say what it showed. An example the reader has to decode is worse than none: never mention one in passing as if its point were obvious.
- Show a calculation once, in the order it is done, with short steps and round numbers: work it out before you write it. A reader must never watch you correct yourself ("the residual actually goes from 1 to 3"). If the arithmetic takes more than a few lines, choose easier numbers.
- Go at the pace of a reader who thinks each step over once. If a sentence holds two steps of an argument, make it two sentences. If following a paragraph needs a fact the reader may not have at hand, give the fact there.
- Give each paragraph one idea and let its first sentence say what the idea is. The rest explains it, shows it or gives the evidence. Move on when it is done; don't sum it up.
- Start a sentence from what the reader already knows and end it on what is new. The last words carry the stress, so put the word that matters there.
- Build a picture one part at a time. Introduce two players and what they do to each other before the third arrives.
- Bring in at most one new term per sentence and only a few per section. Say what the thing does, then name it, or define it in the same breath. Then keep that name: calling one thing by two names makes the reader look for two things.
- Before an equation, say what it has to express and why. After it, read it back in words and try it on one small case.
- Give every number a meaning: compared with what, and what follows from it.
- Where the reader would naturally ask something ("why doesn't it fall off?"), ask it and answer it. Never ask a question for effect.
- An analogy earns its place when it explains a mechanism. Say where it stops being true.

Sentences
- Put the actor first and give it a verb: "the ribosome stalls", not "stalling of the ribosome is observed". Use the passive when the actor doesn't matter.
- Prefer the specific word and the short one. Say what is so before what isn't.
- Write whole sentences. Clipped notes ("Visible: some structure, no dynamics."), missing verbs, and strings of clauses joined by dashes, colons and semicolons leave the reader to rebuild the thought. Let "because", "so", "but" and "when" carry the logic. A dash is rare.
- Vary the length. A short sentence lands after a longer one. Three short ones in a row sound like slogans.
- Keep words that belong together close. Make every "it" and "this" point at one obvious thing.
- State uncertainty once, exactly where it lies ("in mouse cells", "in this model", "probably"), and then speak plainly. Don't pile hedges, and never drop one that the evidence needs.
- Cut any word whose removal changes nothing.

Leave out
- run-ups ("Here is the key point", "It turns out that", "Note that", "The answer is surprising");
- one-line morals and closing verdicts ("That is the power of feedback.");
- "not X but Y" and "not just X" when nobody claimed X (keep a real correction of a real misunderstanding);
- groups of three made to sound complete, matching sentence pairs, sayings that sound deep;
- opening a section by repeating its heading, and announcing what comes next;
- praise and drama: remarkable, elegant, crucial, powerful, fascinating, dance, symphony, machinery used as decoration.

Three examples (weak, then better)
Weak: "Cooperativity at the promoter: production scales as $x^2$, then saturates — positive feedback, the raw material of memory."
Better: "Suppose the gene is switched on only when two copies of the protein sit on its promoter. When the protein is scarce, finding both places filled is rare, and doubling the protein makes it about four times as likely. Once the promoter is nearly always full, more protein changes nothing."
Weak: "Nonsense-mediated decay, a surveillance pathway triggered by exon-junction complexes retained downstream of a premature termination codon, degrades aberrant transcripts."
Better: "When a cell splices an RNA, it leaves a small protein marker near each seam. The first ribosome to read the RNA knocks the markers off as it passes. If a mutation makes that ribosome stop too early, the markers further along stay on, and the cell reads them as a sign of damage and destroys the RNA. This is called nonsense-mediated decay."
Weak: "Each human cell contains 2 m of DNA. This is not just impressive; it is a profound packaging challenge."
Better: "Each human cell keeps about 2 m of DNA in a nucleus some 6 µm wide. Scale that nucleus up to a beach ball 60 cm across and the DNA would be a thread 200 km long."`;
