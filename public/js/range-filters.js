// Champs min / max d'une randonnée : étapes, distance (km), D+ (m) (B-11). Communs à la page
// « Rechercher » (search.js) et au panneau « Sur la carte » (places.js).
// box : élément qui contient les champs, <input data-range="stages|distance|ascent" data-bound="min|max">.

// Facteur vers l'unité de l'API (kilomètres → mètres).
const FACTORS = Object.freeze({ stages: 1, distance: 1000, ascent: 1 });

export function rangeFilters(box) {
  const inputs = [...box.querySelectorAll('input[data-range]')];
  const input = (name, bound) => inputs.find((el) => el.dataset.range === name && el.dataset.bound === bound);
  const key = (el) => `${el.dataset.range}.${el.dataset.bound}`;

  return {
    owns: (el) => inputs.includes(el),
    isActive: () => inputs.some((el) => el.value !== '' || !el.validity.valid),
    // { params } pour l'API, ou { error } (clé du message) si une saisie est invalide.
    read() {
      const params = {};
      for (const [name, factor] of Object.entries(FACTORS)) {
        const pair = [input(name, 'min'), input(name, 'max')];
        if (pair.some((el) => !el.validity.valid)) return { error: 'find.invalidNumber' };
        const [min, max] = pair.map((el) => (el.value === '' ? '' : Math.round(Number(el.value) * factor)));
        if (min !== '' && max !== '' && min > max) return { error: 'find.invalidRange' };
        if (min !== '' || max !== '') params[name] = `${min},${max}`;
      }
      return { params };
    },
    clear() {
      for (const el of inputs) el.value = '';
    },
    // Valeurs saisies, à garder dans le navigateur.
    save: () => Object.fromEntries(inputs.filter((el) => el.value !== '').map((el) => [key(el), el.value])),
    restore(values) {
      for (const el of inputs) el.value = values?.[key(el)] ?? '';
    },
  };
}
