// Liste des étapes de la randonnée ouverte (lot 7, A-43, A-44), dans le panneau (tiroir sur
// téléphone ; option choisie par Gregory, 15/12/2026). Chaque étape : icône de fin (bivouac, fin
// d'étape, arrivée), nom (« Étape N » par défaut), chiffres, note. Toucher une étape la met en
// évidence sur la carte et le profil ; le crayon ouvre le dialogue nom / note / nom du bivouac.

const $ = (id) => document.getElementById(id);

const END_ICONS = {
  bivouac: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M2 20h20M12 4 3 20M12 4l9 16M12 13l-3 7M12 13l3 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  end: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M6 21V4M6 4h11l-2.5 4L17 12H6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  plain: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="6" fill="currentColor"/></svg>',
};
const TRASH = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const INFO = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v5.5M12 7.5v.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const PENCIL = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';

// onSelect(index | null) : étape mise en évidence. onEdit(index, { name, note, bivouacName? }) :
// enregistre (renvoie une promesse { ok, code? }). onDelete(index) : supprime l'étape entière
// (demande de Gregory, 18/12/2026), après confirmation. onOpenBivouac(clé) : fiche du bivouac.
// En lecture (randonnée publique d'un autre, lot B2) : ni crayon ni corbeille, mais un bouton qui ouvre
// la fiche du bivouac de l'étape.
export function createStagesPanel({ t, getLanguage, onSelect, onEdit, onDelete, onOpenBivouac }) {
  const list = $('stages-list');
  const dialog = $('stage-edit-dialog');
  const form = dialog.querySelector('form');
  let stages = [];
  let selected = null;
  let readOnly = false;
  let editing = null; // étape en cours de modification

  const number = (value, digits = 0) => value.toLocaleString(getLanguage(), { maximumFractionDigits: digits });
  const km = (meters) => t('hikes.km', { value: number(meters / 1000, 1) });
  const m = (value) => t('hikes.meters', { value: number(Math.round(value)) });

  const stageName = (stage) => stage.name || t('stages.default', { n: stage.index + 1 });

  function stat(icon, text, title) {
    const span = document.createElement('span');
    span.className = 'hike-stat';
    span.title = title;
    span.innerHTML = icon;
    const value = document.createElement('span');
    value.textContent = text;
    span.append(value);
    return span;
  }

  function render() {
    list.replaceChildren();
    $('stages-empty').hidden = stages.length > 0;
    for (const stage of stages) {
      const li = document.createElement('li');
      li.className = 'stage-card';
      li.classList.toggle('is-selected', selected === stage.index);

      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'stage-card__open';
      open.title = t('stages.highlight');
      open.setAttribute('aria-pressed', String(selected === stage.index));
      const head = document.createElement('span');
      head.className = 'stage-card__head';
      const endKind = stage.stop ?? 'plain';
      const icon = document.createElement('span');
      icon.className = `stage-card__end stage-card__end--${endKind}`;
      icon.innerHTML = END_ICONS[endKind];
      icon.title = t(`stages.end.${endKind}`);
      const title = document.createElement('span');
      title.className = 'stage-card__title';
      title.textContent = stageName(stage);
      head.append(icon, title);
      open.append(head);
      if (stage.stop === 'bivouac') {
        const biv = document.createElement('span');
        biv.className = 'stage-card__bivouac';
        biv.textContent = stage.bivouacName || t('track.bivouacs.unnamed');
        open.append(biv);
      }
      const stats = document.createElement('span');
      stats.className = 'hike-stats';
      const s = stage.stats;
      stats.append(
        stat('<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M4 18c4 0 4-12 8-12s4 12 8 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>', km(s.distance), t('profile.distance')),
        stat('<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>', m(s.ascent), t('profile.ascent')),
        stat('<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M12 5v14M6 13l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>', m(s.descent), t('profile.descent')),
      );
      open.append(stats);
      if (stage.note) {
        const note = document.createElement('span');
        note.className = 'stage-card__note';
        note.textContent = stage.note;
        open.append(note);
      }
      open.addEventListener('click', () => {
        selected = selected === stage.index ? null : stage.index;
        render();
        onSelect(selected);
      });

      const actions = document.createElement('span');
      actions.className = 'stage-card__actions';
      li.append(open, actions);
      list.append(li);
      if (readOnly) {
        if (stage.stop !== 'bivouac') continue;
        const sheet = document.createElement('button');
        sheet.type = 'button';
        sheet.className = 'icon-button';
        sheet.innerHTML = INFO;
        sheet.title = t('stages.openBivouac');
        sheet.setAttribute('aria-label', sheet.title);
        sheet.addEventListener('click', () => onOpenBivouac?.(stage.bivouac));
        actions.append(sheet);
        continue;
      }

      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'icon-button stage-card__edit';
      edit.innerHTML = PENCIL;
      edit.setAttribute('aria-label', t('stages.edit'));
      edit.title = t('stages.edit');
      edit.addEventListener('click', () => openDialog(stage));

      actions.append(edit);
      // Une seule étape : rien à supprimer (supprimer la randonnée se fait dans « Mes randonnées »).
      if (stages.length > 1) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'icon-button stage-card__delete';
        del.innerHTML = TRASH;
        del.setAttribute('aria-label', t('stages.delete'));
        del.title = t('stages.delete');
        del.addEventListener('click', () => openDelete(stage));
        actions.append(del);
      }
    }
  }

  function showError(key) {
    const box = form.querySelector('[data-role="error"]');
    box.hidden = !key;
    box.textContent = key ? t(key) : '';
  }

  function openDialog(stage) {
    editing = stage;
    form.name.value = stage.name;
    form.name.placeholder = t('stages.default', { n: stage.index + 1 });
    form.note.value = stage.note;
    const withBivouac = stage.stop === 'bivouac' && stage.canRenameBivouac;
    form.querySelector('[data-role="bivouac"]').hidden = !withBivouac;
    form.bivouacName.value = withBivouac ? stage.bivouacName ?? '' : '';
    showError(null);
    dialog.showModal();
    form.name.focus();
  }

  form.querySelector('[data-action="cancel"]').addEventListener('click', () => dialog.close());

  // Suppression d'une étape : la phrase dit ce que devient la trace (première, milieu, dernière).
  const deleteDialog = $('stage-delete-dialog');
  let deleting = null;
  function openDelete(stage) {
    deleting = stage;
    $('stage-delete-text').textContent = t('stages.delete.title', { name: stageName(stage) });
    let where = 'middle';
    if (stage.index === 0) where = 'first';
    else if (stage.index === stages.length - 1) where = 'last';
    $('stage-delete-note').textContent = `${t(`stages.delete.${where}`)} ${t('stages.delete.undo')}`;
    deleteDialog.showModal();
  }
  deleteDialog.querySelector('[data-action="cancel"]').addEventListener('click', () => deleteDialog.close());
  deleteDialog.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    deleteDialog.close();
    if (!deleting) return;
    const { index } = deleting;
    deleting = null;
    if (selected !== null) {
      selected = null;
      onSelect(null);
    }
    onDelete(index);
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!editing) return;
    const values = { name: form.name.value.trim(), note: form.note.value.trim() };
    if (!form.querySelector('[data-role="bivouac"]').hidden) values.bivouacName = form.bivouacName.value.trim();
    const res = await onEdit(editing.index, values);
    if (res && !res.ok) return showError(res.code ? `error.${res.code}` : 'error.NETWORK');
    dialog.close();
    editing = null;
    return undefined;
  });

  return {
    // stages : stagesWithStats(...) complétées de bivouacName et canRenameBivouac.
    update(next, { readOnly: on = false } = {}) {
      stages = next;
      readOnly = on;
      if (selected !== null && selected >= stages.length) {
        selected = null;
        onSelect(null);
      }
      render();
    },
    clear() {
      stages = [];
      selected = null;
      if (dialog.open) dialog.close();
      if (deleteDialog.open) deleteDialog.close();
      render();
    },
    get selected() {
      return selected;
    },
    refresh: render,
  };
}
