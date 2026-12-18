// src/modules/receipt/combine.ts
// A long receipt taken in two pictures: join the rows into one receipt, without counting the rows
// both pictures show twice.

/** Letters and digits only, upper case: "Milk 2L   3.10" and "MILK 2L 3.1O" compare as near the same */
function key(line: string): string {
  return line.toUpperCase().replace(/O/g, "0").replace(/[^A-Z0-9]/g, "");
}

/** 0..1, how alike two rows are (edit distance) */
export function similarity(a: string, b: string): number {
  const x = key(a), y = key(b);
  if (!x.length && !y.length) return 1;
  if (!x.length || !y.length) return 0;
  const prev = new Array(y.length + 1).fill(0).map((_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= y.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (x[i - 1] === y[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return 1 - prev[y.length] / Math.max(x.length, y.length);
}

const HEADER = /\b(ABN|TAX\s+INVOICE|WELCOME)\b/i;
const FOOTER = /\b(TOTAL|EFTPOS|VISA|MASTERCARD|AMEX|CASH|CHANGE|THANK)\b/i;

function hasHeader(lines: string[]) {
  return lines.slice(0, 6).some((l) => HEADER.test(l));
}
function hasFooter(lines: string[]) {
  return lines.slice(-8).some((l) => FOOTER.test(l));
}

/**
 * Joins the rows of two pictures of one receipt. Works in either order (top half first or bottom half
 * first). Rows at the end of the top picture that the bottom picture starts with are kept once.
 */
export function joinPictures(first: string[], second: string[]): string[] {
  let top = first, bottom = second;
  // Taken bottom half first: the "first" has the total, the "second" has the shop's name
  if (hasFooter(first) && !hasFooter(second) && hasHeader(second) && !hasHeader(first)) [top, bottom] = [second, first];

  // The longest run where the end of the top picture matches the start of the bottom one.
  // The row at the cut can be half visible in one of them, so one weak row is allowed.
  const most = Math.min(top.length, bottom.length, 25);
  for (let k = most; k >= 1; k--) {
    const tail = top.slice(top.length - k);
    const head = bottom.slice(0, k);
    const scores = tail.map((row, i) => similarity(row, head[i]));
    const strong = scores.filter((s) => s >= 0.8).length;
    const meaningful = tail.filter((row) => key(row).length >= 4).length;
    if (meaningful === 0) continue;
    if (strong >= k - (k >= 3 ? 1 : 0) && strong >= 1) return [...top.slice(0, top.length - k), ...bottom];
  }
  return [...top, ...bottom];
}
