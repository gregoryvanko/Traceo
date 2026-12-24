// Landing page, authentification (lot 2) et coquille de l'application (lot 3).
// Vues : chargement, landing (connexion / inscription / mot de passe oublié), nouveau mot de passe,
// application (carte plein écran + panneau « Mes randonnées »). Un visiteur sans compte entre dans
// l'application en lecture seule (lot B7, LP-20 à LP-22), par la landing page ou un lien de partage. Les liens reçus par e-mail arrivent avec le jeton dans le
// fragment de l'URL (#verify-email=… ou #reset-password=…), jamais envoyé au serveur par le navigateur.

import { initI18n, setLanguage, getLanguage, onLanguageChange, t, SUPPORTED_LANGUAGES } from './i18n.js';
import { api, getToken, setToken } from './api.js';
import { createMap } from './map.js';
import { setupPlaceSearch } from './place-search.js';
import { setupHikes } from './hikes.js';
import { setupTrackEditor } from './track-editor.js';
import { setupPlaces } from './places.js';
import { setupCreateDialog } from './create-dialog.js';
import { setupHikeTraces } from './hike-traces.js';
import { setupHelpBubbles } from './help-bubble.js';
import { setupHelp } from './help.js';
import { setupAdmin } from './admin.js';
import { setupRecords } from './records.js';
import { setupReviews } from './reviews.js';
import { setupSearch } from './search.js';
import { setupUserProfile } from './user-profile.js';
import { setupAccount } from './account.js';
import { share, takeSharedLink } from './share.js';
import { createMarkerGroup } from './marker-groups.js';
import { connection, watchConnection } from './connection.js';
import { setupAppUpdate } from './app-update.js';
import { readFollow, writeFollow } from './follow-memory.js';
import { setupOffline, readStoredUser } from './offline.js';
import { createPendingPlaces } from './pending-places.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['view-loading', 'view-landing', 'view-reset', 'view-app', 'view-offline'];
// Au démarrage, au-delà de cette attente, Traceo s'ouvre comme sans réseau (réseau très faible).
const START_TIMEOUT_MS = 8000;

let currentUser = null;
let visitor = false; // application ouverte sans compte, en lecture seule (lot B7)
let resume = null; // { kind, id } : fiche à rouvrir une fois connecté
let following = false; // mode « suivre » (lot C1-4)
let savedFollow = false; // suivie depuis l'appareil, session du serveur pas encore ouverte (lot C1-5)
let resetToken = null;
let notice = null; // { key, kind: 'ok' | 'error', legalLinks }
let mapView = null; // carte, créée à la première entrée dans l'application
let placeSearch = null;
let hikesPanel = null; // « Mes randonnées » (lot 4), onglet de « Mes enregistrements »
let records = null; // page « Mes enregistrements » (19/12/2026)
let reviews = null; // avis des fiches (lot B5)
let search = null; // page « Rechercher » (lot B4)
let userProfile = null; // page du profil public d'un utilisateur (lot B6)
let trackEditor = null; // randonnée ouverte et construction de la trace (lot 5)
let places = null; // « Mes bivouacs », bivouacs et POI sur la carte (lot 8)
let hikeTraces = null; // traces des randonnées de la zone visible à partir du zoom 12, icônes en dessous
let admin = null; // écran d'administration (lot 11), administrateur seulement
let appUpdate = null; // mises à jour de l'application gardée sur l'appareil (lot C1-1)
let updateReady = false; // nouvelle version prête, message affiché
let offline = null; // randonnées gardées sur l'appareil (lot C1-5)
let account = null; // « Mon compte » (lot 12) : export des données, suppression du compte

// Bivouacs et POI créés sans réseau (C-24) : envoyés dès qu'une session est ouverte et que Traceo répond.
const pendingPlaces = createPendingPlaces({
  api,
  storage: () => localStorage,
  getUserId: () => (currentUser ?? readStoredUser())?.id ?? null,
  isOnline: () => Boolean(currentUser) && connection.isOnline(),
  onChange: () => {
    renderPendingPlaces();
    places?.pendingChanged();
  },
  onSent: (entry, place) => {
    if (entry.hikeId) offline.keepPlace(entry.hikeId, place.id, place);
    places?.queuedSent(entry, place);
    records?.refresh();
    setNotice('places.sent', 'ok', { params: { name: place.name } });
  },
  onRejected: (entry) => {
    places?.queuedRejected(entry);
    setNotice('places.notSent', 'error', { params: { name: entry.body.name } });
  },
});

function renderPendingPlaces() {
  const count = pendingPlaces.list().length;
  $('offline-unsent').hidden = !count;
  $('offline-unsent').textContent = t('offline.unsent', { count });
}

// ---- Affichage -------------------------------------------------------------

function showView(id) {
  for (const view of VIEWS) $(view).hidden = view !== id;
  // La carte occupe tout l'écran sous l'en-tête : mise en page propre à l'application.
  document.body.classList.toggle('is-app', id === 'view-app');
  $('header-login').hidden = id !== 'view-landing';
}

function renderNotice() {
  const el = $('notice');
  // Nouvelle version prête : dite quand aucun autre message n'est affiché.
  const update = !notice && updateReady;
  el.hidden = !notice && !update;
  $('notice-reload').hidden = !update;
  if (update) {
    $('notice-text').textContent = t('update.ready');
    el.className = 'notice notice--ok';
  }
  if (!notice) return;
  $('notice-text').textContent = t(notice.key, notice.params);
  // Avis de changement des textes juridiques (lot 13) : liens vers les deux textes à la suite.
  if (notice.legalLinks) {
    ['terms', 'privacy'].forEach((doc, i) => {
      const link = document.createElement('a');
      link.href = legalHref(doc);
      link.dataset.legalLink = doc;
      link.textContent = t(`legal.${doc}`);
      $('notice-text').append(i ? ' · ' : ' ', link);
    });
  }
  el.className = `notice notice--${notice.kind}`;
}

// Les messages d'information s'effacent seuls après NOTICE_TIMEOUT_MS (demande de Gregory, 18/12/2026) ;
// les erreurs et l'avis des textes juridiques (liens à suivre) restent jusqu'au ×.
const NOTICE_TIMEOUT_MS = 5000;
let noticeTimer = null;

// Message d'information affiché : effacé après l'attente, comptée à partir de cet appel.
function startNoticeTimer() {
  clearTimeout(noticeTimer);
  if (!notice || notice.kind !== 'ok' || notice.legalLinks) return;
  const shown = notice;
  noticeTimer = setTimeout(() => {
    if (notice === shown && !$('help-dialog').open) setNotice(null); // caché derrière l'aide : relancé à sa fermeture
  }, NOTICE_TIMEOUT_MS);
}

function setNotice(key, kind = 'ok', { legalLinks = false, params } = {}) {
  if (key === 'error.NETWORK' && !$('view-offline').hidden) return; // la page sans réseau le dit déjà
  notice = key ? { key, kind, legalLinks, params } : null;
  startNoticeTimer();
  renderNotice();
}

// ---- Textes juridiques (lot 13) ----------------------------------------------

// Une page par texte et par langue : /legal/terms.fr.html, /legal/privacy.en.html…
function legalHref(doc) {
  return `/legal/${doc}.${getLanguage()}.html`;
}

function renderLegalLinks() {
  for (const link of document.querySelectorAll('[data-legal-link]')) link.href = legalHref(link.dataset.legalLink);
}

// CGU-04, PC-03 : quand les CGU ou la politique de confidentialité changent, l'utilisateur en est
// simplement informé, une fois par navigateur, sans nouvelle acceptation. Les versions vues sont gardées
// dans le navigateur ; sans trace, les CGU acceptées à l'inscription comptent comme vues si elles sont
// celles en vigueur.
const LEGAL_SEEN_KEY = 'traceo.legalSeen';

function readLegalSeen() {
  try {
    return JSON.parse(localStorage.getItem(LEGAL_SEEN_KEY));
  } catch {
    return null;
  }
}

function storeLegalSeen(versions) {
  try {
    localStorage.setItem(LEGAL_SEEN_KEY, JSON.stringify(versions));
  } catch {
    // Stockage indisponible : l'avis pourra revenir à la prochaine visite.
  }
}

async function checkLegalUpdates(user) {
  const res = await api('GET', '/legal');
  if (!res.ok || currentUser !== user) return;
  const current = { terms: res.data.terms.version, privacy: res.data.privacy.version };
  const seen = readLegalSeen();
  const upToDate = seen ? seen.terms === current.terms && seen.privacy === current.privacy : user.cguVersion === current.terms;
  if (upToDate) return storeLegalSeen(current);
  if (notice) return; // un autre message est affiché : l'avis attendra la prochaine visite
  storeLegalSeen(current);
  setNotice('legal.changed', 'ok', { legalLinks: true });
}

// Retire le message seulement s'il est encore celui affiché (un autre l'a peut-être remplacé).
function clearNotice(key) {
  if (notice?.key === key) setNotice(null);
}

// Panneau de gauche « Sur la carte » : randonnées, bivouacs et POI de la zone visible, avec un filtre
// qui vaut aussi pour la carte (décisions de Gregory, 19/12/2026) ; refermable pour libérer la carte
// (tiroir sur téléphone, T-02). Les listes de mes enregistrements sont dans « Mes enregistrements » ;
// la fiche d'un point, la création d'une randonnée et les étapes sont des cartes flottantes
// (option B, 19/12/2026).
const isPhone = () => window.matchMedia('(max-width: 47.99rem)').matches;

function setPanelOpen(open) {
  $('view-app').classList.toggle('panel-open', open);
  $('panel-toggle').setAttribute('aria-expanded', String(open));
  if (open) {
    places?.showList();
    // Téléphone : un seul tiroir à la fois en bas de l'écran.
    if (isPhone()) closeFloatCards();
  } else places?.hideList();
  mapView?.refresh();
}

function showPlacesPanel() {
  $('app-panel').scrollTop = 0;
  setPanelOpen(true);
}

// Cartes flottantes : une seule à la fois (même place à droite, ou tiroir en bas sur téléphone).
function setStagesOpen(open) {
  if (open) {
    places?.closeSheet();
    $('hike-create-card').hidden = true;
    if (isPhone()) setPanelOpen(false);
  }
  $('stages-view').hidden = !open;
  renderStagesToggle();
  mapView?.refresh();
}

function closeFloatCards() {
  places?.closeSheet();
  $('hike-create-card').hidden = true;
  if (!$('stages-view').hidden) setStagesOpen(false);
}

function renderStagesToggle() {
  $('track-stages-toggle').setAttribute('aria-pressed', String(!$('stages-view').hidden));
}

// Partie de la carte cachée par le panneau (à gauche sur grand écran, en bas sur téléphone) et par
// la carte flottante ouverte (à droite sur grand écran, en bas sur téléphone) : même seuil que le
// CSS, 48rem.
function panelCover() {
  const map = $('map').getBoundingClientRect();
  const wide = window.matchMedia('(min-width: 48rem)').matches;
  const cover = { left: 0, right: 0, bottom: 0 };
  if ($('view-app').classList.contains('panel-open')) {
    // Position de repos du panneau, sans sa translation d'ouverture (offset* ignore les transform) :
    // juste après l'ouverture, il est encore en train de glisser (recette du lot 14).
    const el = $('app-panel');
    const parent = el.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const panel = { right: parent.left + el.offsetLeft + el.offsetWidth, top: parent.top + el.offsetTop };
    if (wide) cover.left = Math.max(0, panel.right - map.left);
    else cover.bottom = Math.max(0, map.bottom - panel.top);
  }
  const card = [...document.querySelectorAll('.float-card')].find((el) => !el.hidden);
  if (card) {
    const box = card.getBoundingClientRect();
    if (wide) cover.right = Math.max(0, map.right - box.left);
    else cover.bottom = Math.max(cover.bottom, map.bottom - box.top);
  }
  return cover;
}

function ensureMap() {
  if (mapView) return mapView.refresh();
  if (!window.L) return setNotice('error.MAP_UNAVAILABLE', 'error'); // script Leaflet non chargé
  mapView = createMap($('map'), { t, getLanguage, isMember: () => Boolean(currentUser), onMessage: setNotice, onClearMessage: clearNotice, covered: panelCover, onPosition: () => trackEditor?.positionChanged() });
  placeSearch = setupPlaceSearch({
    form: $('search-form'),
    list: $('search-results'),
    message: $('search-message'),
    getFocus: () => mapView.center(),
    onPlace: async (place) => {
      // Réponse arrivée après le passage en édition : la recherche est masquée, la carte ne bouge pas.
      if ($('map-search').hidden) return;
      // La carte part ailleurs : la randonnée ouverte se ferme, comme avec × (demande de Gregory, 23/12/2026).
      await trackEditor?.close();
      if (window.matchMedia('(max-width: 47.99rem)').matches) setPanelOpen(false);
      mapView.showPlace(place);
    },
    // Champ vidé : le repère du lieu trouvé disparaît (demande de Gregory, 14/12/2026).
    onEmpty: () => mapView.clearPlace(),
    onUnauthorized: sessionExpired,
    t,
    getLanguage,
  });
  // Toucher ou déplacer la carte efface le message de la recherche (décision de Gregory, 14/12/2026).
  mapView.map.on('click movestart', () => placeSearch.dismissMessage());
  // Un seul groupe d'icônes pour les randonnées (sous le zoom 12), les bivouacs et les POI : leurs
  // groupes ne se superposent plus (décision de Gregory, 17/12/2026).
  const markerGroup = createMarkerGroup(mapView.map, { zoomInOn: mapView.zoomInOn, isBusy: () => places?.takesMapClick() ?? false });
  reviews = setupReviews({ requireAccount, t, getLanguage, onUnauthorized: sessionExpired, onMessage: setNotice, onOpenProfile: openProfile });
  places = setupPlaces({
    pending: pendingPlaces,
    getHikeId: () => trackEditor?.openHikeId ?? null,
    onKept: (place, id) => offline.keepPlace(trackEditor?.openHikeId, id, place),
    reviews,
    mapView,
    markerGroup,
    t,
    getLanguage,
    getUser: () => currentUser,
    onUnauthorized: sessionExpired,
    onMessage: setNotice,
    // Fiche d'un point ouverte (carte flottante) : les étapes et la création d'une randonnée se
    // ferment ; sur téléphone, le tiroir du panneau aussi.
    onShowPanel: () => {
      $('hike-create-card').hidden = true;
      if (!$('stages-view').hidden) setStagesOpen(false);
      if (isPhone()) setPanelOpen(false);
    },
    // Sur téléphone, le tiroir cache la carte : il se referme le temps de toucher la carte.
    onPlacing: (on) => {
      if (on) setNotice(null); // un message cacherait la consigne et ses boutons
      if (on && isPhone()) setPanelOpen(false);
      // Téléphone : la fiche s'efface le temps de toucher la carte (CSS).
      document.body.classList.toggle('is-placing', on);
    },
    onOpenProfile: openProfile,
    requireAccount,
    onShare,
    onBivouacChanged: (change) => trackEditor?.bivouacChanged(change),
    // Panneau « Sur la carte » (19/12/2026) : randonnées de la zone dans la liste, filtre appliqué
    // aussi à leurs traces.
    getHikes: () => hikeTraces?.list() ?? [],
    onOpenHike: (id) => {
      if (trackEditor?.openHikeId !== id) return openHikeById(id, { fit: true });
      // Déjà ouverte : seulement recadrée, sans la recharger (une modification en cours continue).
      if (isPhone()) setPanelOpen(false);
      return trackEditor.fit();
    },
    onRangesChange: (params) => hikeTraces?.setRanges(params),
    onFilterChange: () => hikeTraces?.setShown(places.showsHikes(), { mineOnly: places.mineOnly() }),
  });
  hikeTraces = setupHikeTraces({
    mapView,
    markerGroup,
    // Touchée sur la carte : centrée, sans changer le zoom ; choisie dans un éventail : cadrée en
    // entier (demandes de Gregory, 23/12/2026).
    onOpen: (id, { fanned = false } = {}) => openHikeById(id, { fit: fanned ? true : 'center' }),
    onUnauthorized: sessionExpired,
    onMessage: setNotice,
    onLimitOver: () => clearNotice('error.TOO_MANY_REQUESTS'),
    onItems: () => places?.hikesChanged(),
    isBusy: () => places?.takesMapClick() ?? false,
  });
  hikeTraces.setRanges(places.hikeRanges());
  return undefined;
}

function renderUser() {
  // Sans réseau, aucune fonction des phases A et B (C-21) : ni menu, ni carte.
  const inApp = (Boolean(currentUser) || visitor) && $('view-offline').hidden;
  $('user-area').hidden = !inApp || following;
  $('follow-create').hidden = !inApp || !following;
  $('header-lang').hidden = inApp;
  for (const el of document.querySelectorAll('[data-member]')) el.hidden = visitor;
  for (const el of document.querySelectorAll('[data-visitor]')) el.hidden = !visitor;
  if (visitor) {
    $('user-login').textContent = t('visitor.label');
    $('verify-banner').hidden = true;
    $('admin-badge').hidden = true;
    $('admin-toggle').hidden = true;
  }
  if (!currentUser) return setAppMenuOpen(false);
  $('user-login').textContent = currentUser.login;
  $('verify-banner').hidden = currentUser.role === 'admin' || currentUser.emailVerified;
  // Administrateur : icône à côté du pseudo (demande de Gregory, 14/12/2026).
  $('admin-badge').hidden = currentUser.role !== 'admin';
  // Lot 11 : entrée « Administration » du menu, administrateur seulement.
  $('admin-toggle').hidden = currentUser.role !== 'admin';
}

// Bouton de langue : globe + code de la langue active ; un toucher passe à l'autre langue.
function renderLanguageButtons() {
  for (const code of document.querySelectorAll('.lang-toggle__code')) {
    code.textContent = getLanguage().toUpperCase();
  }
}

// Onglets de la carte d'authentification : login, signup, forgot.
function showTab(name) {
  for (const tab of document.querySelectorAll('.tab')) {
    tab.setAttribute('aria-selected', String(tab.dataset.tab === name || (name === 'forgot' && tab.dataset.tab === 'login')));
  }
  for (const panel of document.querySelectorAll('[data-panel]')) {
    panel.hidden = panel.dataset.panel !== name;
    clearError(panel);
  }
}

// Erreurs : le code stable de l'API est traduit (clé error.<CODE>) ; message générique sinon.
function errorKey(code) {
  const key = `error.${code}`;
  return t(key) === key ? 'error.UNKNOWN' : key;
}

function showError(form, key) {
  const box = form.querySelector('[data-role="error"]');
  box.dataset.key = key;
  box.textContent = t(key);
  box.hidden = false;
}

function clearError(form) {
  const box = form.querySelector('[data-role="error"]');
  if (!box) return;
  box.hidden = true;
  delete box.dataset.key;
}

function retranslateErrors() {
  for (const box of document.querySelectorAll('[data-role="error"][data-key]')) {
    box.textContent = t(box.dataset.key);
  }
}

// Empêche le double envoi pendant un appel.
async function submitting(form, action) {
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  clearError(form);
  try {
    await action();
  } finally {
    button.disabled = false;
  }
}

// ---- Session ---------------------------------------------------------------

// Commun à l'utilisateur connecté et au visiteur : carte, recherche, profils publics.
function showApp() {
  showView('view-app');
  renderUser();
  if (mapView) mapView.accessChanged();
  ensureMap();
  places?.start();
  hikeTraces?.setShown(places.showsHikes(), { mineOnly: places.mineOnly() });
  hikeTraces?.start();
  // Ma position, si l'autorisation est déjà donnée (C-10) : la carte ne bouge pas.
  mapView?.position.startIfGranted(() => Boolean(currentUser) || visitor);
  // Lot B4 : contenu public, par texte, zone et filtres.
  search ??= setupSearch({
    t,
    getLanguage,
    getBbox: () => mapView.bboxParam(),
    onUnauthorized: sessionExpired,
    // Une fiche restée ouverte cacherait la randonnée sur téléphone.
    onOpenHike: (id) => {
      closeFloatCards();
      return openHikeById(id, { fit: true });
    },
    onOpenPlace: (kind, id) => places?.open(kind, id),
    onClose: () => $('find-toggle').setAttribute('aria-expanded', 'false'),
  });
  // Lot B6 : profil public, ouvert en touchant un pseudo.
  userProfile ??= setupUserProfile({
    t,
    getLanguage,
    onUnauthorized: sessionExpired,
    onOpenHike: (id) => {
      closeFloatCards();
      return openHikeById(id, { fit: true });
    },
    onOpenPlace: (kind, id) => places?.open(kind, id),
  });
}

// Lot B7 : application en lecture seule, sans compte. Rien n'est gardé : un rechargement revient à la
// landing page.
function enterVisitor() {
  visitor = true;
  resume = null;
  setNotice(null);
  showApp();
}

// « Mes randonnées » et ses dialogues, dont l'export GPX, utile aussi en suivi.
function ensureHikesPanel() {
  hikesPanel ??= setupHikes({
    // Carte « Nouvelle randonnée » ouverte : elle prend la place des autres cartes flottantes.
    onCreateOpen: () => {
      records?.close();
      search?.close();
      userProfile?.close();
      places?.closeSheet();
      if (!$('stages-view').hidden) setStagesOpen(false);
      if (isPhone()) setPanelOpen(false);
    },
    t,
    getLanguage,
    onUnauthorized: sessionExpired,
    onMessage: setNotice,
    // Randonnée touchée dans « Mes enregistrements » : la page se ferme, la carte s'ouvre dessus.
    onOpen: (hike) => {
      records?.close();
      return openHike(hike);
    },
    onChanged: (hike) => {
      trackEditor?.changed(hike);
      hikeTraces?.refresh();
    },
    onOffline: (hike) => offline.openDialog(hike),
    // Export GPX d'après la copie de l'appareil (C-14) : sans réseau, quand le serveur ne répond pas, ou
    // quand c'est elle qui est suivie.
    savedCopy: (id, { serverFailed = false } = {}) => (serverFailed || savedFollow || !connection.isOnline() ? offline.packOf(id) : null),
    onDeleted: (id) => {
      offline.remove(id);
      hikeTraces?.refresh();
      if (trackEditor?.openHikeId === id) {
        trackEditor.close({ silent: true, discard: true });
      }
    },
  });
}

function enterApp(user, token) {
  if (token) setToken(token);
  currentUser = user;
  visitor = false;
  savedFollow = false;
  offline.signedIn(user);
  showApp();
  ensureHikesPanel();
  records ??= setupRecords({
    t,
    getLanguage,
    onUnauthorized: sessionExpired,
    onMessage: setNotice,
    onShowHikes: () => hikesPanel?.show(),
    onShowOffline: () => offline.check(),
    // Bivouac ou POI : carte centrée dessus seulement (décision de Gregory, 19/12/2026).
    onOpenPlace: (place) => (place.queued ? places?.open(place.kind, place.id) : places?.show(place)),
    getQueued: () => places?.queued() ?? [],
    // Favori (B-41) : ouvert comme depuis la carte, en lecture, cadré sur sa trace.
    onOpenHike: (id) => openHikeById(id, { fit: true }),
    onFavoriteChanged: (id, favorite) => {
      trackEditor?.favoriteChanged(id, favorite);
      places?.favoriteChanged(id, favorite);
    },
    onClose: () => $('records-toggle').setAttribute('aria-expanded', 'false'),
  });
  // À l'arrivée, seule la carte s'affiche (décision de Gregory, 19/12/2026, qui remplace LP-12) ;
  // la liste des randonnées est chargée pour « Mes enregistrements ».
  hikesPanel.show();
  if (user.role === 'admin') setupAdminView();
  pendingPlaces.sync();
  checkLegalUpdates(user);
  // Connexion demandée depuis une fiche (invitation), ou lien de partage reçu : la fiche s'ouvre.
  // Sinon, la randonnée suivie quand l'application s'est arrêtée reprend (C-20).
  if (resume) {
    writeFollow(null);
    openShared(resume);
  } else if (readFollow()) resumeFollow();
  // Premier usage (T-17). Une fiche ou un suivi à rouvrir passe avant : l'aide attend la prochaine ouverture.
  else help.first('map');
  resume = null;
}

// ---- Mode « suivre » (lot C1-4, C-20) ------------------------------------------

// Seules restent la randonnée suivie, les bivouacs et POI de la zone visible, ma position : ni menu, ni
// recherche, ni panneau, ni autre randonnée. Dit par l'éditeur à chaque changement.
function setFollowing({ following: on, openId, distance }) {
  if (on === following) return;
  following = on;
  document.body.classList.toggle('is-following', on);
  if (on) {
    setPanelOpen(false);
    closeFloatCards();
    mapView.clearPlace();
    mapView.position.start();
    writeFollow({ user: currentUser.id, id: openId, distance: distance === null ? null : Math.round(distance) });
  } else writeFollow(null);
  places.setFollowing(on);
  // Gardée sur l'appareil : carte, bivouacs, POI et photos en viennent, avec ou sans réseau.
  const pack = on ? offline.packOf(openId) : null;
  const device = pack && offline.deviceOf(pack);
  mapView.setDevice(device);
  places.setDevice(device);
  renderUser();
}

// ---- Suivre depuis l'appareil (lot C1-5, C-20, C-21) ------------------------------

// Randonnée ouverte telle qu'elle est gardée, en lecture seule, sans attendre le serveur. La session
// s'ouvrira en quittant le suivi, s'il y a du réseau.
function followSaved(pack, { fit = true, distance = null } = {}) {
  if (trackEditor && !trackEditor.isSaved()) return setNotice('track.save.failed', 'error');
  currentUser = readStoredUser();
  if (!currentUser) return undefined;
  visitor = false;
  savedFollow = true;
  setNotice(null);
  showApp();
  ensureHikesPanel();
  openHike({ ...pack.hike, canEdit: false }, { fit, follow: true, distance });
  if (pack.gone) setNotice('offline.gone.open', 'error', { params: { title: pack.hike.title } });
  else if (pack.status !== 'ready') setNotice('offline.partial.open', 'error');
  offline.check();
  pendingPlaces.sync();
  return undefined;
}

// Quitter le suivi. Vrai : l'éditeur continue avec la randonnée ouverte ; faux : on reste en suivi, ou tout
// est déjà fait ici.
async function beforeStop() {
  const id = trackEditor.openHikeId;
  const pack = offline.packOf(id);
  const gone = Boolean(pack?.gone);
  // Q3 : plus lisible, elle est effacée une fois fermée ; annuler la garde ouverte.
  if (gone && !(await offline.confirmGone(pack.hike.title))) return false;
  if (!gone && !savedFollow) {
    if (!connection.isOnline() && offline.hasPacks()) showOffline();
    return true;
  }
  const fromDevice = savedFollow;
  const linked = Boolean(resume); // un lien de partage s'ouvrira à la place
  await trackEditor.close({ discard: true });
  if (gone) {
    await offline.remove(id);
    setNotice('offline.gone.erased', 'ok', { params: { title: pack.hike.title } });
  }
  if (!fromDevice) return false;
  savedFollow = false;
  currentUser = null;
  if (!connection.isOnline()) showOffline();
  else if (!(await openSession())) setNotice('error.UNAUTHENTICATED', 'error');
  // Relue sur le serveur : elle retrouve ses autres actions.
  else if (currentUser && !gone && !linked) await openHikeById(id, { fit: false });
  return false;
}

// Téléphone : en suivi, les boutons de la carte restent au-dessus de la barre, profil ouvert compris
// (CSS), pour toujours pouvoir revenir à ma position (C-11).
new ResizeObserver(() => {
  $('view-app').style.setProperty('--track-bar-height', `${$('track-toolbar').offsetHeight}px`);
}).observe($('track-toolbar'));

// Carte laissée où elle était : la vue est gardée dans le navigateur.
async function resumeFollow() {
  const followed = readFollow();
  if (!followed) return;
  await offline.load();
  if (followed.user !== currentUser.id) writeFollow(null);
  else await openHikeById(followed.id, { fit: false, follow: true, distance: followed.distance ?? null });
}

// ---- Accès sans compte (lot B7) -----------------------------------------------

// Action réservée : vrai avec un compte ; sinon l'invitation à se connecter s'ouvre (LP-21, H-23).
function requireAccount() {
  if (currentUser) return true;
  setAppMenuOpen(false);
  if (!$('invite-dialog').open) $('invite-dialog').showModal();
  return false;
}

// Vers la connexion ou l'inscription ; la fiche ouverte reviendra ensuite.
function goToAuth(tab) {
  $('invite-dialog').close();
  const hikeId = trackEditor?.openHikeId;
  const target = places?.openTarget() ?? (hikeId ? { kind: 'hike', id: hikeId } : null);
  setNotice(null);
  leaveApp();
  resume = target;
  showTab(tab);
  const form = $(`${tab}-form`);
  form.scrollIntoView({ block: 'center' });
  form.elements.login.focus({ preventScroll: true });
}

const onShare = (target) => share(target, { onMessage: setNotice });

// Fiche désignée par un lien de partage (B-27).
async function openShared({ kind, id }) {
  // Randonnée suivie à effacer une fois fermée : même confirmation qu'en quittant le suivi.
  if (following && offline.packOf(trackEditor.openHikeId)?.gone) {
    await beforeStop();
    if (following) return undefined;
  }
  for (const page of [records, search, userProfile, admin]) page?.close();
  const goneKey = `share.gone.${kind}`;
  if (kind !== 'hike') return places?.open(kind, id, { goneKey });
  closeFloatCards();
  return openHikeById(id, { fit: true, goneKey });
}

// Lot 11 : écran d'administration, créé à la première entrée de l'administrateur.
function setupAdminView() {
  admin ??= setupAdmin({
    getUser: () => currentUser,
    t,
    getLanguage,
    onUnauthorized: sessionExpired,
    onMessage: setNotice,
    // Randonnée d'un autre : ouverte sur la carte, recadrée sur sa trace.
    onOpenHike: async (id) => {
      const res = await api('GET', `/hikes/${encodeURIComponent(id)}`);
      if (res.status === 401) return sessionExpired();
      if (!res.ok) return setNotice(errorKey(res.code), 'error');
      return openHike(res.data.hike);
    },
    // Bivouac ou POI d'un autre : sa fiche dans le panneau, la carte centrée dessus.
    onOpenPlace: (kind, id) => places?.open(kind, id),
    onOpenAccount: (user) => openAccount(user),
    onPlacesChanged: (deleted) => {
      if (deleted) places?.deletedElsewhere(deleted);
      else places?.refresh();
    },
    // Renommer, exporter, supprimer : mêmes dialogues que « Mes randonnées »
    // (choix 15, Gregory, 16/12/2026) ; hikes.js prévient déjà l'éditeur et les traces.
    onHikeAction: (action, hike, done) => hikesPanel?.act(action, hike, done),
    onClose: () => $('admin-toggle').setAttribute('aria-expanded', 'false'),
  });
}

function openRecords(tab) {
  if (!records) return;
  admin?.close();
  search?.close();
  userProfile?.close();
  records.open(tab);
  $('records-toggle').setAttribute('aria-expanded', 'true');
}

function openSearch() {
  if (!search || !mapView) return;
  records?.close();
  admin?.close();
  userProfile?.close();
  search.open();
  $('find-toggle').setAttribute('aria-expanded', 'true');
}

function openAdmin() {
  if (!admin) return;
  records?.close();
  search?.close();
  userProfile?.close();
  admin.open();
  $('admin-toggle').setAttribute('aria-expanded', 'true');
}

// Lot B6 (B-40) : la fiche d'où l'on vient reste ouverte dessous, et revient à la fermeture.
function openProfile(login) {
  if (!userProfile) return;
  records?.close();
  search?.close();
  admin?.close();
  userProfile.open(login);
}

// Lot 5 : la randonnée s'ouvre sur la carte, panneau refermé pour laisser la place à la trace
// (hypothèse du lot 5) ; la fermer rouvre « Mes randonnées ». options.fit : 'center' pour
// centrer la trace sans changer le zoom (randonnée touchée sur la carte).
function openHike(hike, options) {
  if (!mapView) return;
  if (!window.L?.Editable || !window.Chart) return setNotice('error.MAP_UNAVAILABLE', 'error'); // plugin ou Chart.js non chargé
  trackEditor ??= setupTrackEditor({
    mapView,
    t,
    getLanguage,
    onSaved: (saved) => {
      hikesPanel?.update(saved);
      // Trace tout juste dessinée : la randonnée entre dans la liste « Sur la carte ».
      if (!hikeTraces?.list().some((h) => h.id === saved.id)) hikeTraces?.refresh();
    },
    // Lot B3 (B-22) : export GPX de la randonnée publique d'un autre, même dialogue que les miennes.
    onExport: (source) => requireAccount() && hikesPanel?.act('export', source),
    // Publier, rendre privée, titre et description en mode « édition » (Gregory, 23/12/2026) : dialogues de hikes.js. Pour la
    // randonnée d'un autre (administrateur), comme depuis la liste globale de l'administration.
    onHikeAction: (action, hike) => hikesPanel?.act(action, hike, hike.mine === false ? () => {} : undefined),
    onShare,
    onOffline: (hike) => offline.openDialog(hike),
    beforeFollow: (hike) => offline.propose(hike),
    beforeStop,
    canFollow: () => Boolean(currentUser),
    onStateChange: (state) => {
      hikeTraces?.setState(state);
      // Recherche de lieux masquée pendant l'édition d'une randonnée (demande de Gregory, 23/12/2026).
      $('map-search').hidden = state.editing || state.following;
      setFollowing(state);
    },
    // Randonnée fermée : le panneau revient à la liste de la carte, sans s'ouvrir d'office.
    // Randonnée fermée : ses étapes aussi.
    onClose: () => setStagesOpen(false),
    onUnauthorized: sessionExpired,
    onMessage: setNotice,
    onClearMessage: clearNotice,
    onOpenProfile: openProfile,
    places,
    reviews,
    covered: panelCover,
    // Sur téléphone, le tiroir cache la carte : il se referme pour montrer l'étape choisie.
    onFocusStage: (index) => {
      if (index !== null && isPhone()) setStagesOpen(false);
    },
  });
  // Barre minimale : étapes (ou fiche d'une randonnée publique) et profil fermés, leurs boutons les
  // ouvrent (demande de Gregory, 23/12/2026).
  setStagesOpen(false);
  if (isPhone()) setPanelOpen(false);
  // Une autre randonnée ouverte : celle qui était suivie est oubliée.
  if (currentUser && !options?.follow) writeFollow(null);
  trackEditor.open(hike, options);
  return undefined;
}

// Randonnée chargée, puis ouverte sur la carte. fit : true, cadrée en entier (listes, lien de
// partage) ; 'center', centrée sans changer le zoom (trace ou icône touchée sur la carte, hors éventail).
// goneKey : message si elle n'est plus lisible (lien de partage).
async function openHikeById(id, { fit = true, goneKey = null, follow = false, distance = null } = {}) {
  const res = await api('GET', `/hikes/${encodeURIComponent(id)}`);
  if (res.status === 401) return sessionExpired();
  if (!res.ok) {
    hikeTraces?.refresh(); // supprimée entre-temps : la zone est rechargée
    if (follow && res.status === 404) writeFollow(null); // supprimée ou redevenue privée
    return setNotice(goneKey && res.status === 404 ? goneKey : errorKey(res.code), 'error');
  }
  if (!currentUser && !visitor) return undefined; // application quittée pendant le chargement
  return openHike(res.data.hike, { fit, follow, distance });
}

function leaveApp() {
  setToken(null);
  currentUser = null;
  visitor = false;
  resume = null;
  placeSearch?.reset();
  trackEditor?.close({ silent: true, discard: true });
  setPanelOpen(false);
  closeFloatCards();
  hikesPanel?.reset();
  records?.reset();
  search?.reset();
  userProfile?.reset();
  places?.reset();
  hikeTraces?.reset();
  admin?.reset();
  account?.reset();
  mapView?.exitFullscreen();
  mapView?.position.stop();
  help.close();
  setAppMenuOpen(false);
  renderUser();
  showTab('login');
  showView('view-landing');
}

// ---- Sans réseau (lot C1-1, C-15, C-21) -----------------------------------------

// Liste des randonnées enregistrées sur l'appareil (lot C1-5, offline.js) : page d'accueil sans réseau,
// ou ouverte depuis l'application par l'indicateur « Hors ligne », et refermable dans ce cas.
function showOffline() {
  mapView?.exitFullscreen();
  setAppMenuOpen(false);
  $('offline-close').hidden = !currentUser;
  showView('view-offline');
  renderUser();
  renderPendingPlaces();
  offline.load();
}

function closeOffline() {
  showView('view-app');
  renderUser();
  mapView?.refresh();
}

function renderConnection() {
  const pill = $('offline-pill');
  pill.hidden = connection.isOnline();
  pill.disabled = !currentUser; // un visiteur n'a pas de randonnée enregistrée
}

connection.onChange((online) => {
  renderConnection();
  mapView?.connectionChanged();
  if (!online) return clearNotice('offline.back');
  appUpdate?.check();
  if (!$('view-offline').hidden) {
    if (!currentUser) return openSession(); // ouverte sans réseau : l'application complète revient
    closeOffline();
  }
  if (!currentUser && !visitor) return clearNotice('error.NETWORK');
  setNotice('offline.back');
  places?.refresh();
  hikeTraces?.refresh();
  if (currentUser) offline.check();
  pendingPlaces.sync();
  return undefined;
});

$('offline-pill').addEventListener('click', showOffline);
$('offline-close').addEventListener('click', closeOffline);
$('offline-retry').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  await connection.check();
  button.disabled = false;
});

// Jeton refusé en cours d'utilisation (expiré, révoqué) : retour à la connexion.
// Un visiteur n'a pas de session : l'action refusée demande un compte.
function sessionExpired() {
  if (visitor) return requireAccount();
  setNotice('error.UNAUTHENTICATED', 'error');
  if (savedFollow) return undefined; // le suivi depuis l'appareil n'a pas besoin de session
  // La randonnée suivie reprendra à la reconnexion : seule la déconnexion l'oublie.
  const followed = readFollow();
  leaveApp();
  writeFollow(followed);
  return undefined;
}

// ---- Formulaires -----------------------------------------------------------

$('login-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  submitting(form, async () => {
    const res = await api('POST', '/auth/login', { login: form.login.value.trim(), password: form.password.value });
    if (!res.ok) return showError(form, errorKey(res.code));
    form.reset();
    setNotice(null);
    enterApp(res.data.user, res.data.token);
  });
});

$('signup-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  // Vérifications locales (l'API refait les mêmes).
  if (!/^[A-Za-z0-9_-]{3,30}$/.test(form.login.value.trim())) return showError(form, 'error.INVALID_LOGIN');
  if (!form.email.checkValidity() || !form.email.value.trim()) return showError(form, 'error.INVALID_EMAIL');
  if (form.password.value.length < 8) return showError(form, 'error.INVALID_PASSWORD');
  if (!form.acceptCgu.checked) return showError(form, 'error.CGU_NOT_ACCEPTED');
  submitting(form, async () => {
    const res = await api('POST', '/auth/signup', {
      login: form.login.value.trim(),
      email: form.email.value.trim(),
      password: form.password.value,
      acceptCgu: true,
      lang: getLanguage(),
    });
    if (!res.ok) return showError(form, errorKey(res.code));
    form.reset();
    setNotice('signup.done');
    enterApp(res.data.user, res.data.token);
  });
});

$('forgot-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  submitting(form, async () => {
    const res = await api('POST', '/auth/forgot-password', { login: form.login.value.trim(), lang: getLanguage() });
    if (!res.ok) return showError(form, errorKey(res.code));
    form.reset();
    setNotice('forgot.sent');
    showTab('login');
  });
});

$('reset-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (form.password.value.length < 8) return showError(form, 'error.INVALID_PASSWORD');
  submitting(form, async () => {
    const res = await api('POST', `/auth/reset-password/${encodeURIComponent(resetToken)}`, { password: form.password.value });
    if (!res.ok) return showError(form, errorKey(res.code));
    form.reset();
    resetToken = null;
    // Toutes les connexions ont été révoquées : on se reconnecte avec le nouveau mot de passe.
    setNotice('reset.done');
    leaveApp();
  });
});

async function logout() {
  // La trace en cours est enregistrée avant de rendre le jeton.
  await trackEditor?.close({ silent: true });
  await api('POST', '/auth/logout');
  setNotice(null);
  leaveApp();
}
$('logout-button').addEventListener('click', async () => {
  setAppMenuOpen(false);
  // Q12 : la déconnexion efface les randonnées gardées sur l'appareil.
  // Les points créés sans réseau partent d'abord ; ceux qui restent seraient perdus : dit avant.
  await pendingPlaces.sync();
  const unsent = pendingPlaces.list().length;
  if ((offline.hasPacks() || unsent) && !(await offline.confirmLogout({ unsent }))) return;
  pendingPlaces.clear();
  writeFollow(null);
  await logout();
  await offline.clear();
});

// Menu hamburger (connecté, toutes tailles d'écran) : pseudo et déconnexion, ajouts,
// autres écrans, puis textes juridiques et langue (ordre demandé par Gregory, 23/12/2026). S'ouvre au clic, se ferme au clic ailleurs ou avec Échap.
function setAppMenuOpen(open) {
  $('app-menu').hidden = !open;
  $('menu-button').setAttribute('aria-expanded', String(open));
}
$('menu-button').addEventListener('click', () => setAppMenuOpen($('app-menu').hidden));
document.addEventListener('click', (event) => {
  if (!event.target.closest('.app-menu')) setAppMenuOpen(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('app-menu').hidden) {
    setAppMenuOpen(false);
    $('menu-button').focus();
  }
});

$('resend-button').addEventListener('click', async () => {
  const res = await api('POST', '/auth/resend-verification', { lang: getLanguage() });
  if (res.ok) setNotice('verify.resent');
  else if (res.code === 'ALREADY_VERIFIED') {
    currentUser.emailVerified = true;
    renderUser();
  } else setNotice(errorKey(res.code), 'error');
});

// Lot 12 : « Mon compte » (T-07), dialogue créé au premier usage.
// user : utilisateur consulté par l'administrateur ; sans lui, mon compte.
function openAccount(user) {
  account ??= setupAccount({
    t,
    getLanguage,
    getUser: () => currentUser,
    onUnauthorized: sessionExpired,
    onOpenProfile: openProfile,
    onDeleted: () => {
      pendingPlaces.clear();
      offline.clear();
      leaveApp();
      setNotice('account.deleted');
    },
  });
  account.open(user);
}
$('account-toggle').addEventListener('click', () => {
  setAppMenuOpen(false);
  openAccount();
});

$('admin-toggle').addEventListener('click', () => {
  setAppMenuOpen(false);
  if (admin?.isOpen()) admin.close();
  else openAdmin();
});
// « Mes enregistrements » (19/12/2026) : une seule entrée du menu, à la place de « Mes randonnées » et
// de « Bivouacs et POI ».
$('records-toggle').addEventListener('click', () => {
  setAppMenuOpen(false);
  if (records?.isOpen()) records.close();
  else openRecords();
});
// Lot B4 : « Rechercher », ouvert seulement depuis le menu (demande de Gregory, 23/12/2026).
$('find-toggle').addEventListener('click', () => {
  setAppMenuOpen(false);
  if (search?.isOpen()) search.close();
  else openSearch();
});
// Bouton de la carte : panneau de la liste de la carte (bivouacs et POI de la zone visible).
$('panel-toggle').addEventListener('click', () => {
  if ($('view-app').classList.contains('panel-open')) return setPanelOpen(false);
  showPlacesPanel();
  return undefined;
});
// Aides (T-17, Gregory, 24/12/2026) : chacune s'ouvre d'elle-même une fois par compte, puis par le menu.
const help = setupHelp({
  t,
  getUser: () => currentUser,
  // Le message de bienvenue, caché derrière l'aide, garde toute sa durée une fois celle-ci fermée.
  onClose: startNoticeTimer,
});
$('help-toggle').addEventListener('click', () => {
  setAppMenuOpen(false);
  $('menu-button').focus(); // le focus y reviendra à la fermeture
  help.openList();
});
// « Créer » (demande de Gregory, 23/12/2026) : une randonnée (carte flottante de création), ou un
// bivouac ou un POI hors édition (toucher la carte, puis remplir la fiche).
const openCreateDialog = setupCreateDialog({
  onChoose: async (kind) => {
    await help.first(kind === 'hike' ? 'hike' : 'place');
    if (!currentUser) return undefined; // session perdue pendant la lecture de l'aide
    admin?.close();
    if (kind === 'hike') return hikesPanel?.startCreate();
    records?.close();
    search?.close();
    userProfile?.close();
    return places?.create(kind);
  },
});
$('create-toggle').addEventListener('click', () => {
  if (!requireAccount()) return;
  setAppMenuOpen(false);
  // Le menu est caché : le focus reviendra à son bouton si le dialogue est fermé sans choisir.
  $('menu-button').focus();
  openCreateDialog();
});
// Suivi (demande de Gregory, 24/12/2026) : « + » à la place du menu, pour ajouter un bivouac ou un POI.
$('follow-create').addEventListener('click', () => openCreateDialog({ hike: false }));
$('track-stages-toggle').addEventListener('click', () => {
  if (!$('stages-view').hidden) return setStagesOpen(false);
  setStagesOpen(true);
  // Le panneau couvre une partie de la carte : la trace est recadrée à côté (recette du lot 14,
  // point 1, option A).
  // En suivi, la carte reste où elle est.
  if (!following) trackEditor?.fit();
  return undefined;
});
$('stages-back').addEventListener('click', () => setStagesOpen(false));
// Ajouter un GPX en étape(s) supplémentaire(s) à la fin de la randonnée ouverte (Gregory,
// 18/12/2026) : la trace est enregistrée, le serveur ajoute le GPX, la randonnée est rechargée
// (même mode, panneau des étapes gardé, trace recadrée en entier).
$('stages-import').addEventListener('click', () => {
  const hikeId = trackEditor?.openHikeId;
  if (!hikeId || !hikesPanel) return;
  hikesPanel.importInto({
    hikeId,
    prepare: () => trackEditor.flush(),
    done: async (hike) => {
      if (trackEditor.openHikeId !== hikeId) return;
      await trackEditor.open(hike, { keepEditing: true, discard: true });
      hikeTraces?.refresh();
    },
  });
});
setupHelpBubbles();
// La croix quitte aussi la fiche ouverte d'un bivouac ou d'un POI (demande de Gregory, 18/12/2026).
$('panel-close').addEventListener('click', () => {
  setPanelOpen(false);
});
$('notice-close').addEventListener('click', () => {
  if (!notice) updateReady = false;
  setNotice(null);
});
// Nouvelle version (lot C1-1) : la trace en cours est enregistrée avant de recharger.
$('notice-reload').addEventListener('click', async () => {
  await trackEditor?.flush();
  if (trackEditor && !trackEditor.isSaved()) return setNotice('track.save.failed', 'error');
  return appUpdate.apply();
});

// Lot B7 : entrées sans compte de la landing page (LP-20, LP-22), invitation et menu du visiteur.
$('landing-map').addEventListener('click', enterVisitor);
$('landing-find').addEventListener('click', () => {
  enterVisitor();
  openSearch();
});
for (const button of document.querySelectorAll('[data-auth]')) {
  button.addEventListener('click', () => goToAuth(button.dataset.auth));
}
// Retour à la page d'accueil depuis le menu du visiteur : un lien, pas un bouton (Gregory, 23/12/2026).
$('visitor-home').addEventListener('click', (event) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return; // autre onglet : le lien suffit
  event.preventDefault();
  setNotice(null);
  leaveApp();
  window.scrollTo(0, 0);
});
$('invite-dialog').querySelector('[data-action="cancel"]').addEventListener('click', () => $('invite-dialog').close());
// La recherche de lieux demande un compte (A-02) : dit dès le toucher du champ, avant la saisie.
$('search-form').elements.searchQuery.addEventListener('click', (event) => {
  if (!requireAccount()) event.target.blur();
});

// Lot 13 : bouton « Se connecter » de l'en-tête (téléphone) : amène au formulaire de connexion.
// Boutons « Créer un compte » de la landing page : même chose, onglet d'inscription.
function showAuthForm(tab) {
  showTab(tab);
  const form = $(`${tab}-form`);
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  form.elements.login.focus({ preventScroll: true });
}
$('header-login').addEventListener('click', () => showAuthForm('login'));
for (const button of document.querySelectorAll('[data-landing-auth]')) {
  button.addEventListener('click', () => showAuthForm(button.dataset.landingAuth));
}

for (const el of document.querySelectorAll('[data-tab]')) {
  el.addEventListener('click', () => showTab(el.dataset.tab));
}
for (const button of document.querySelectorAll('.lang-toggle')) {
  button.addEventListener('click', () => {
    const others = SUPPORTED_LANGUAGES.filter((lang) => lang !== getLanguage());
    setLanguage(others[0]);
  });
}

onLanguageChange(() => {
  renderLanguageButtons();
  renderLegalLinks();
  renderNotice();
  if (visitor) $('user-login').textContent = t('visitor.label');
  retranslateErrors();
  mapView?.relocalize();
  placeSearch?.relocalize();
  hikesPanel?.relocalize();
  trackEditor?.relocalize();
  places?.relocalize();
  admin?.relocalize();
  records?.relocalize();
  search?.relocalize();
  userProfile?.relocalize();
  offline?.relocalize();
  renderPendingPlaces();
});

// ---- Démarrage -------------------------------------------------------------

// Lit un jeton reçu par e-mail dans le fragment, puis l'efface de l'URL et de l'historique.
function takeLinkFromHash() {
  const match = /^#(verify-email|reset-password)=([A-Za-z0-9_-]+)$/.exec(window.location.hash);
  if (!match) return null;
  history.replaceState(null, '', window.location.pathname + window.location.search);
  return { purpose: match[1], token: match[2] };
}

// Traite un lien reçu par e-mail. Renvoie true si l'écran « nouveau mot de passe » est affiché.
async function handleLink() {
  const link = takeLinkFromHash();
  if (link?.purpose === 'verify-email') {
    const res = await api('POST', `/auth/verify-email/${encodeURIComponent(link.token)}`);
    setNotice(res.ok ? 'verify.done' : errorKey(res.code), res.ok ? 'ok' : 'error');
    if (res.ok && currentUser) {
      currentUser.emailVerified = true;
      renderUser();
    }
  }
  if (link?.purpose === 'reset-password') {
    // Le lien de réinitialisation passe avant une éventuelle session ouverte.
    resetToken = link.token;
    showView('view-reset');
    return true;
  }
  return false;
}

// Utilisateur déjà connecté : l'application s'ouvre, ou la liste des randonnées enregistrées si Traceo
// ne répond pas. Seul un refus du serveur (401) fait oublier la connexion. Renvoie false dans ce cas.
let opening = null;
function openSession() {
  opening ??= openSessionOnce().finally(() => { opening = null; });
  return opening;
}

async function openSessionOnce() {
  const res = await api('GET', '/auth/me', undefined, { timeout: START_TIMEOUT_MS });
  if (res.ok && res.data?.user) {
    enterApp(res.data.user);
    return true;
  }
  if (res.status === 401) {
    setToken(null);
    leaveApp();
    return false;
  }
  connection.lost(); // nouvel essai régulier, jusqu'au retour de Traceo
  showOffline();
  return true;
}

async function start() {
  watchConnection();
  appUpdate = setupAppUpdate({
    onReady: () => {
      updateReady = true;
      renderNotice();
    },
  });
  await initI18n();
  offline = setupOffline({
    t,
    getLanguage,
    onMessage: setNotice,
    onUnauthorized: sessionExpired,
    isFollowed: (id) => following && trackEditor.openHikeId === id,
    onOpen: (id) => {
      records?.close();
      return openHikeById(id, { fit: true });
    },
    onFollow: (pack) => {
      records?.close();
      return followSaved(pack);
    },
  });
  renderConnection();
  renderLanguageButtons();
  renderLegalLinks();
  showTab('login');

  if (await handleLink()) return;
  const shared = takeSharedLink();

  // Suivie quand l'application s'est arrêtée et gardée sur l'appareil : rouverte aussitôt, réseau ou non.
  const followed = readFollow();
  const storedUser = readStoredUser();
  if (followed && !shared && followed.user === storedUser?.id) {
    await offline.load();
    const pack = offline.packOf(followed.id);
    if (pack) return followSaved(pack, { fit: false, distance: followed.distance ?? null });
  }
  // Session expirée : les randonnées gardées s'ouvrent quand même sans réseau.
  if (!getToken() && storedUser && !shared && !(await connection.check())) return showOffline();

  // LP-15 : déjà connecté → directement dans l'application.
  if (getToken()) {
    resume = shared; // ouvert dès que l'application l'est, même si le réseau ne revient que plus tard
    if (await openSession()) return undefined;
  }
  if (shared) {
    enterVisitor();
    return openShared(shared);
  }
  leaveApp();
  if (!connection.isOnline()) setNotice('error.NETWORK', 'error');
  return undefined;
}

// Lien ouvert dans un onglet où Traceo est déjà chargé : seul le fragment change.
function followLink() {
  const shared = takeSharedLink();
  if (!shared) return handleLink();
  if (savedFollow) {
    resume = shared; // ouvert avec la session, une fois le suivi quitté
    return beforeStop().then(() => { if (savedFollow) resume = null; });
  }
  if (!$('view-offline').hidden && !currentUser) {
    resume = shared; // sans réseau : au retour de Traceo
    return undefined;
  }
  if (!currentUser && !visitor) enterVisitor();
  return openShared(shared);
}

// Un lien arrivé pendant le démarrage attend sa fin : sinon le démarrage revenait à la landing page
// par-dessus la fiche tout juste ouverte (lot B9).
start().finally(() => {
  followLink();
  window.addEventListener('hashchange', followLink);
});
