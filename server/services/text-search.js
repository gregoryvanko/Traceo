// Recherche par texte (lot B4, B-10) : par morceaux de mots (« alcon » trouve « balcons », demande de
// Gregory, 22/12/2026), sans tenir compte des accents ni des majuscules, sans tolérance aux fautes.
//
// Un index texte MongoDB ne sait chercher que des mots entiers : chaque mot saisi devient ici une
// expression régulière où une lettre accepte ses variantes accentuées. Rien à stocker en plus, mais
// MongoDB relit chaque titre et description publics : à revoir si le contenu public devient très gros.

// Variantes latines de chaque lettre de base, tirées d'Unicode : e → èéêëēĕ… ; ø, ł et đ ne se
// décomposent pas.
const VARIANTS = new Map([['o', 'ø'], ['l', 'ł'], ['d', 'đ']]);
for (let code = 0xc0; code <= 0x24f; code += 1) {
  const char = String.fromCharCode(code).toLowerCase();
  const base = char.normalize('NFD')[0];
  if (base === char || !/[a-z]/.test(base)) continue;
  const known = VARIANTS.get(base) ?? '';
  if (!known.includes(char)) VARIANTS.set(base, known + char);
}
const LIGATURES = Object.freeze({ œ: 'oe', æ: 'ae' });

// Lettre et accents : \p{M}* accepte aussi un accent enregistré à part (« e » suivi de l'accent).
const letter = (char) => (VARIANTS.has(char) ? `[${char}${VARIANTS.get(char)}]\\p{M}*` : `${char}\\p{M}*`);

function wordPattern(word) {
  return word.replace(/oe|ae|./gsu, (part) => {
    if (part === 'oe') return `(?:${letter('o')}${letter('e')}|œ)`;
    if (part === 'ae') return `(?:${letter('a')}${letter('e')}|æ)`;
    return letter(part);
  });
}

// Texte saisi → un motif par mot, tous exigés ; [] sans aucun mot. Seuls lettres et chiffres sont
// gardés : aucun opérateur d'expression régulière ne vient de l'utilisateur.
export function textPatterns(value) {
  const plain = String(value ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[œæ]/g, (c) => LIGATURES[c]);
  return [...new Set(plain.match(/[\p{L}\p{N}]+/gu) ?? [])].map(wordPattern);
}

// Filtre MongoDB : chaque mot est dans l'un des champs.
export function textFilter(patterns, fields) {
  if (!patterns.length) return {};
  return { $and: patterns.map((p) => ({ $or: fields.map((field) => ({ [field]: { $regex: p, $options: 'i' } })) })) };
}

// Pertinence (expression d'agrégation) selon le champ principal : 2 si tous les mots saisis y commencent
// un mot, 1 s'ils y sont tous, 0 sinon (trouvés ailleurs, dans la description).
export function textRank(patterns, field) {
  const all = (prefix) => ({ $and: patterns.map((p) => ({ $regexMatch: { input: `$${field}`, regex: prefix + p, options: 'i' } })) });
  return { $cond: [all('(?<![\\p{L}\\p{N}\\p{M}])'), 2, { $cond: [all(''), 1, 0] }] };
}
