// Items whose name looks like a name typed by hand (a new line of a purchase order), so that one item is not added twice:
// another spelling, another order of the words, the other language's name or an earlier name.

/** Upper case, one form of each Arabic letter, no marks, words apart; "8OZ" reads as "8 OZ". */
const words = (s) => String(s || '').toUpperCase().normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u0655\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/(\d)(?=[^\d\s.])|([^\d\s.])(?=\d)/g, '$1$2 ')
  .replace(/[^A-Z0-9.\u0621-\u064a]+/g, ' ').trim().split(' ').map((w) => w.replace(/^ال(?=.{3})/, '').replace(/^\.+|\.+$/g, '')).filter(Boolean);

function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row.push(Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = row;
  }
  return prev[b.length];
}

/** The same word, or nearly: one letter apart from four letters, two from seven. Numbers must be the same. */
const near = (a, b) => {
  if (a === b) return true;
  if (/\d/.test(a + b)) return false;
  const n = Math.min(a.length, b.length), max = n >= 7 ? 2 : n >= 4 ? 1 : 0;
  return max > 0 && distance(a, b, max) <= max;
};

/** 0 (nothing alike) to 1 (the same words): long words count for more than short ones and numbers. */
function score(a, b) {
  const weight = (w) => (/\d/.test(w) ? 1 : Math.min(6, w.length));
  const sum = (l) => l.reduce((s, w) => s + weight(w), 0);
  if (!a.length || !b.length) return 0;
  const left = b.slice();
  let hit = 0;
  a.forEach((w) => { const i = left.findIndex((x) => near(w, x)); if (i >= 0) { hit += weight(w) + weight(left[i]); left.splice(i, 1); } });
  return hit / (sum(a) + sum(b));
}

/** The items most like any of the names, the closest first. */
export function similarItems(names, items, max = 5) {
  const asked = names.map(words).filter((x) => x.length);
  return items.map((it) => {
    const known = [it.name, it.name_ar, ...String(it.aliases || '').split(' | ')].map(words);
    return { it, s: Math.max(0, ...asked.flatMap((a) => known.map((k) => score(a, k)))) };
  }).filter((x) => x.s >= 0.5).sort((a, b) => b.s - a.s).slice(0, max).map((x) => x.it);
}
