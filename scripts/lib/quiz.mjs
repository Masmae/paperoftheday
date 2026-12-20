// Quiz checks for lessons (scripts/learn.mjs): the right answer shouldn't give itself away by
// being the longest option, and right answers should be spread over the positions.

/** The right answer is the single longest option, at least 15% longer than every other one. */
export function answerStandsOut(q) {
  const lens = q.options.map((o) => String(o).length);
  const right = lens[q.answer];
  const others = lens.filter((_, i) => i !== q.answer);
  return others.length > 0 && right >= 1.15 * Math.max(...others);
}

/** At most a quarter of the questions (1 of 4) may have a right answer that stands out by length. */
export const quizBalanced = (quiz) => Array.isArray(quiz) && quiz.filter(answerStandsOut).length <= Math.floor(quiz.length / 4);

/** Shuffles each question's options (keeping `answer` pointing at the same text). `random` is injectable for tests. */
export function shuffleQuiz(quiz, random = Math.random) {
  return quiz.map((q) => {
    const order = q.options.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    return { ...q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
  });
}
