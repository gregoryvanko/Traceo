// Durée en toutes lettres, à partir d'heures : « 24 heures », « 36 heures », « 7 jours » (jours entiers à
// partir de 2). Pur, partagé par l'application et les pages juridiques.
export function formatDelay(hours, lang) {
  const days = hours >= 48 && hours % 24 === 0;
  return new Intl.NumberFormat(lang, { style: 'unit', unit: days ? 'day' : 'hour', unitDisplay: 'long' })
    .format(days ? hours / 24 : hours);
}
