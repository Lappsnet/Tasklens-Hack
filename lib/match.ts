export type Pro = {
  id: string;
  name: string;
  category: string;
  rating: number;
  reviews: number;
  rate_usd_hr: number;
  city: string;
};

// Deterministic match: same-category first, then rating. One-line reasons.
// (No AI call here — saves OpenAI credits for quote + verify.)
export function top3(pros: Pro[], category: string): (Pro & { reason: string })[] {
  const same = pros.filter((p) => p.category === category);
  const rest = pros.filter((p) => p.category !== category);
  const ranked = [...same.sort(byScore), ...rest.sort(byScore)].slice(0, 3);
  return ranked.map((p, i) => ({
    ...p,
    reason:
      p.category === category
        ? `#${i + 1} ${p.rating}★ · ${p.reviews} jobs · $${p.rate_usd_hr}/h — ${p.city}`
        : `#${i + 1} ${p.rating}★ cross-trade backup — ${p.city}`,
  }));
}

function byScore(a: Pro, b: Pro) {
  return b.rating * Math.log10(10 + b.reviews) - a.rating * Math.log10(10 + a.reviews);
}
