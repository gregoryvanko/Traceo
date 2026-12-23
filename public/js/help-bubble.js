// Bulles d'aide « ? » (première : création d'une étape, demande de Gregory, 15/12/2026).
// Un bouton porte data-help="<id de la bulle>". La bulle s'ouvre :
//   - au survol, quand l'appareil a une souris (« hover: hover ») : elle se referme en sortant ;
//   - au toucher ou au clic (iPad, iPhone n'ont pas de survol ; clavier aussi) : elle reste
//     ouverte jusqu'à un nouveau toucher du « ? », un toucher ailleurs ou la touche Échap.
// Le bouton n'a pas d'attribut title : l'info-bulle du navigateur doublerait la bulle.

const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export function setupHelpBubbles(root = document) {
  for (const button of root.querySelectorAll('[data-help]')) {
    const bubble = document.getElementById(button.dataset.help);
    if (!bubble) continue;
    let pinned = false; // ouverte par un toucher ou un clic

    const show = (open) => {
      bubble.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      if (!open) return;
      // La pointe de la bulle vise le « ? », où qu'il soit dans l'en-tête.
      const icon = button.getBoundingClientRect();
      const box = bubble.getBoundingClientRect();
      bubble.style.setProperty('--help-arrow', `${icon.left + icon.width / 2 - box.left - bubble.clientLeft}px`);
    };
    const close = () => { pinned = false; show(false); };

    button.addEventListener('mouseenter', () => { if (canHover()) show(true); });
    button.addEventListener('mouseleave', () => { if (canHover() && !pinned) show(false); });
    button.addEventListener('click', () => {
      // Avec une souris, la bulle est déjà visible au survol : le clic la fige ou la referme.
      // Bulle cachée entre-temps par l'écran qui la porte : ce clic la rouvre.
      pinned = !(pinned && !bubble.hidden);
      show(pinned || (canHover() && button.matches(':hover')));
    });
    document.addEventListener('pointerdown', (event) => {
      if (!bubble.hidden && !button.contains(event.target) && !bubble.contains(event.target)) close();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || bubble.hidden) return;
      event.preventDefault(); // dans un dialogue (« Mon compte ») : ferme la bulle, pas le dialogue
      close();
      button.focus();
    });
  }
}
