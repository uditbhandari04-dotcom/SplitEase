// Divide `total` as evenly as possible among `userIds`.
// 10000 / 3 -> [3334, 3333, 3333]; the remainder goes one paisa at a time to the first people.
export function equalSplit(total, userIds) {
  const base = Math.floor(total / userIds.length);
  const remainder = total - base * userIds.length;
  return userIds.map((userId, i) => ({
    userId,
    amount: base + (i < remainder ? 1 : 0),
  }));
}

// splits: [{ userId, amount }]; must sum exactly to total
export function exactSplit(total, splits) {
  const sum = splits.reduce((s, x) => s + x.amount, 0);
  if (sum !== total) {
    throw new Error(`Split amounts add up to ${sum}, expected ${total}`);
  }
  return splits;
}

// splits: [{ userId, percent }]; percents must sum to 100
// uses the "largest remainder" method so the paise always add up exactly
export function percentSplit(total, splits) {
  // work in basis points (percent * 100) to avoid float issues: 33.33% -> 3333
  const bps = splits.map((s) => ({ userId: s.userId, bp: Math.round(s.percent * 100) }));
  const bpSum = bps.reduce((s, x) => s + x.bp, 0);
  if (bpSum !== 10000) throw new Error("Percentages must add up to 100");

  const parts = bps.map((s) => {
    const exact = (total * s.bp) / 10000;
    return { userId: s.userId, amount: Math.floor(exact), frac: exact - Math.floor(exact) };
  });

  let leftover = total - parts.reduce((s, p) => s + p.amount, 0);
  [...parts]
    .sort((a, b) => b.frac - a.frac)
    .slice(0, leftover)
    .forEach((p) => (p.amount += 1));

  return parts.map(({ userId, amount }) => ({ userId, amount }));
}