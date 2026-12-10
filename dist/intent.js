// Small, offline nearest-example intent classifier. Out-of-vocabulary notes abstain.
// Only six preference slots can reach the planner. No model supplies dates or fees.
const examples = {
  weekdays: [
    "only monday through friday",
    "skip saturday and sunday",
    "cannot go on weekends",
    "stay away from weekend crowds",
    "workdays only",
  ],
  weekends: [
    "only saturday or sunday",
    "i work monday to friday",
    "work keeps us busy during the week",
    "available on saturday and sunday only",
    "weekends only",
  ],
  morning: [
    "we want sunrise",
    "at dawn",
    "get an early start",
    "first light",
    "start before breakfast",
    "as early as possible",
  ],
  afternoon: [
    "after lunch",
    "sleep in and start late",
    "late start",
    "later in the day",
    "after midday",
    "in the afternoon",
  ],
  valley: [
    "start in the valley",
    "begin in yosemite valley",
    "walk the whole john muir trail",
    "the full route from happy isles",
    "start at happy isles",
  ],
  lyell: [
    "begin at tuolumne",
    "from tuolumne meadows",
    "lyell canyon start",
    "start closer to donohue pass",
  ],
};
const stop = new Set(
  "a an and are as at be can for from go i in it me my of on or our the then to us want we with would".split(
    " ",
  ),
);
const tokens = (sentence) => [
  ...new Set(
    sentence
      .toLowerCase()
      .replace(/[^a-z ]/g, " ")
      .split(/\s+/)
      .filter((w) => w && !stop.has(w)),
  ),
];
const corpus = Object.entries(examples).flatMap(([tag, phrases]) =>
  phrases.map((phrase) => ({ tag, words: tokens(phrase) })),
);
const frequencies = new Map();
for (const { words } of corpus)
  for (const w of words) frequencies.set(w, (frequencies.get(w) || 0) + 1);
const weight = (w) =>
  1 + Math.log((corpus.length + 1) / (1 + (frequencies.get(w) || 0)));
function similarity(a, b) {
  const common = a.filter((w) => b.includes(w));
  if (!common.length) return 0;
  const norm = (words) =>
    Math.sqrt(words.reduce((sum, w) => sum + weight(w) ** 2, 0));
  return (
    common.reduce((sum, w) => sum + weight(w) ** 2, 0) / (norm(a) * norm(b))
  );
}
export function inferIntents(text) {
  const found = {};
  for (const phrase of text.split(/[.,;!?]|\bbut\b/i)) {
    const words = tokens(phrase);
    if (!words.length) continue;
    const scored = corpus
      .map((e) => ({ tag: e.tag, score: similarity(words, e.words) }))
      .sort((a, b) => b.score - a.score);
    const best = scored[0],
      rival = scored.find((s) => s.tag !== best.tag);
    if (best.score < 0.6 || best.score - rival.score < 0.15) continue;
    // Unknown negated phrasing needs review instead of reversing its meaning.
    if (
      /\b(no|not|avoid|never|don't|cannot|can't)\b/i.test(phrase) &&
      best.score < 0.99
    )
      continue;
    found[best.tag] = true;
  }
  return found;
}
