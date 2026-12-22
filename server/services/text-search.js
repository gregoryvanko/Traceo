// Recherche par texte (lot B4, B-10) : index texte MongoDB, sans tenir compte des accents ni des
// majuscules. Langue « none » : avec « french », la racine des mots est calculée AVANT de retirer les
// accents, et « randonnee » ne trouve plus « randonnée ». Contrepartie : mots entiers seulement, ni
// singulier / pluriel ni début de mot.

export const TEXT_INDEX_OPTIONS = Object.freeze({ default_language: 'none', name: 'search' });

// Texte saisi → valeur de $text où TOUS les mots sont exigés (chacun entre guillemets ; sans eux,
// MongoDB se contente d'un seul). Seuls lettres et chiffres sont gardés : aucun opérateur de
// recherche (guillemets, « - » d'exclusion) ne vient de l'utilisateur. null sans aucun mot.
export function textQuery(value) {
  const words = String(value ?? '').normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu);
  return words ? { $search: words.map((w) => `"${w}"`).join(' ') } : null;
}
