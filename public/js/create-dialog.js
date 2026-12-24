// « Créer » (demande de Gregory, 23/12/2026) : un seul bouton du menu, puis le choix de ce que l'on
// crée : une randonnée, un bivouac ou un des types de POI.

import { HIKE_ICON, kindIcon } from './places.js';

// onChoose(kind) : 'hike', 'bivouac', 'water', 'viewpoint' ou 'danger'. Renvoie la fonction qui ouvre
// le dialogue.
export function setupCreateDialog({ onChoose }) {
  const dialog = document.getElementById('create-dialog');
  for (const button of dialog.querySelectorAll('[data-create]')) {
    const kind = button.dataset.create;
    button.querySelector('[data-role="icon"]').innerHTML = kind === 'hike' ? HIKE_ICON : kindIcon(kind, 18);
    // Fermé d'abord : le focus peut aller ensuite au premier champ de la carte de création.
    button.addEventListener('click', () => {
      dialog.close();
      onChoose(kind);
    });
  }
  dialog.querySelector('[data-action="cancel"]').addEventListener('click', () => dialog.close());
  // hike : faux pendant le suivi, où l'on n'ajoute qu'un bivouac ou un POI.
  return ({ hike = true } = {}) => {
    dialog.querySelector('[data-create="hike"]').hidden = !hike;
    if (!dialog.open) dialog.showModal();
  };
}
