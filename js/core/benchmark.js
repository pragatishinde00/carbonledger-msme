// Peer benchmark percentile. Lower intensity is better. Returns "rank" = share of peers you are WORSE than (0-100).
export function percentileOf(value, b) {
  const pts = [[b.p10, 10], [b.p25, 25], [b.p50, 50], [b.p75, 75], [b.p90, 90]];
  if (!Number.isFinite(value)) return null;
  if (value <= pts[0][0]) return Math.max(1, Math.round(10 * (value / pts[0][0])));
  for (let i = 1; i < pts.length; i++) {
    if (value <= pts[i][0]) { const [v0, p0] = pts[i - 1], [v1, p1] = pts[i]; return Math.round(p0 + ((value - v0) / (v1 - v0)) * (p1 - p0)); }
  }
  return Math.min(99, Math.round(90 + 9 * (1 - pts[4][0] / value)));
}
export const betterThan = (pct) => 100 - pct;
export function sizeBand(revenueInr) { const cr = revenueInr / 1e7; return cr < 5 ? '<5 Cr' : cr < 10 ? '5-10 Cr' : cr < 25 ? '10-25 Cr' : cr < 100 ? '25-100 Cr' : '100+ Cr'; }
