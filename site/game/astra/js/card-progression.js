// Each edition is a separate card. Its two model IDs belong to the same journey.
export const STARTER_CARDS = [32002000,32012000,32022010,32172000,14012010];
export const EVOLUTION_BOONS = 2;
export const EVOLUTION_HP = 20;

export function initialForm(catalog, form) {
  if (!form?.evolved) return form;
  return catalog?.cards?.find(card => card.baseCardId === form.baseCardId);
}

export function nextForm(catalog, form) {
  if (!form || form.evolved) return null;
  return catalog?.evolutions?.get(form.baseCardId) || null;
}
