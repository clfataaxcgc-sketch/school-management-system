// Helpers that turn the plans from the API into display text.
// Nothing here knows any price, limit or feature: it all comes from the server.

export const limitText = (value, noun) => (value === null || value === undefined ? `Unlimited ${noun}` : `Up to ${value} ${noun}`);

// For each plan, the labels of the features that are NEW compared to the plan below it.
export const planHighlights = (plans, featureCatalog) => {
  const labelOf = Object.fromEntries(featureCatalog.map((f) => [f.key, f.comingSoon ? `${f.label} (coming soon)` : f.label]));
  return plans.map((plan, i) => {
    const previous = new Set(i > 0 ? plans[i - 1].features : []);
    const fresh = plan.features.filter((key) => !previous.has(key) && labelOf[key]);
    return { slug: plan.slug, previousName: i > 0 ? plans[i - 1].name : null, labels: fresh.map((key) => labelOf[key]) };
  });
};
