// Fabrication des fichiers GPX 1.1 (A-64 à A-66), partagée par le serveur et le navigateur (lot C1-6,
// C-14) : sans réseau, le fichier est le même que celui du serveur. Module pur, testé par node:test ;
// l'import est dans server/services/gpx.js.
//
// Décisions de Gregory (16/12/2026) : GPX STANDARD SEUL, sans extension propre à Traceo ; AUCUN POI
// (ils ne sont liés à aucune randonnée depuis le lot 8), seulement les bivouacs des étapes, en wpt
// marqués <type>bivouac</type>.

import { buildProfile } from './track-stats.js';
import { listStages } from './stages.js';

export const GPX_FORMATS = Object.freeze(['tracks', 'segments', 'files']);
export const DEFAULT_GPX_FORMAT = 'tracks'; // une trk par jour (A-64, défaut validé le 12/12/2026)
export const BIVOUAC_TYPE = 'bivouac';
export const GPX_CREATOR = 'Traceo';
// Mention obligatoire (A-66).
export const OSM_NOTICE = '© contributeurs OpenStreetMap (ODbL)';
export const ODBL_URL = 'https://opendatacommons.org/licenses/odbl/';

// Écriture : texte et attributs échappés.
export function escapeXml(value) {
  return String(value).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c])
    // Caractères interdits en XML 1.0 (contrôles), retirés.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

const LABELS = {
  fr: { stage: (n) => `Étape ${n}`, bivouac: 'Bivouac', hike: 'Randonnée' },
  en: { stage: (n) => `Stage ${n}`, bivouac: 'Bivouac', hike: 'Hike' },
};
const labelsFor = (lang) => LABELS[lang] ?? LABELS.fr;

const round = (value, digits) => Number(value.toFixed(digits));

// Points [lon, lat, ele?] d'une suite de segments, sans doublon aux jonctions.
function stagePoints(segments) {
  const points = [];
  for (const s of segments) {
    for (const c of s.coordinates ?? []) {
      const last = points[points.length - 1];
      if (last && last[0] === c[0] && last[1] === c[1]) {
        if (last.length < 3 && c.length > 2 && Number.isFinite(c[2])) last[2] = c[2];
        continue;
      }
      points.push([...c]);
    }
  }
  return points;
}

// Étapes d'une randonnée pour l'export : [{ index, name, note, pieces, start, end }] ; pieces :
// les portions de points de l'étape, séparées par les sauts.
// bivouacsById : Map id → bivouac ({ name, description, remarks, elevation }).
export function exportStages(hike, bivouacsById, lang = 'fr') {
  const labels = labelsFor(lang);
  const waypoints = hike.waypoints ?? [];
  const bivouacAt = (i) => {
    const w = waypoints[i];
    if (w?.stop !== 'bivouac' || !w.bivouac) return null;
    const doc = bivouacsById.get(String(w.bivouac));
    return { lat: w.lat, lon: w.lon, name: doc?.name || labels.bivouac, description: doc?.description ?? '', remarks: doc?.remarks ?? '', elevation: doc?.elevation ?? null, id: String(w.bivouac) };
  };
  // Altitudes : celles du profil de Traceo, estimées comprises (lignes droites interpolées), pour
  // que l'appli qui ouvre le fichier montre le même profil et le même D+ (choix 9, Gregory, 16/12/2026).
  const profile = buildProfile(hike.segments ?? []);
  const profilePoints = (stage) => {
    const first = profile.segmentRanges[stage.startWaypoint];
    const last = profile.segmentRanges[stage.endWaypoint - 1];
    if (!first || !last) return stagePoints((hike.segments ?? []).slice(stage.startWaypoint, stage.endWaypoint));
    return profile.points.slice(first.from, last.to + 1);
  };
  // Un saut (transport…) coupe la trace : un trkseg par portion, pour que l'appli qui ouvre le
  // fichier ne compte pas la ligne droite du saut (Gregory, 18/12/2026).
  const pieces = (points) => {
    const out = [[]];
    points.forEach((p, i) => {
      if (Array.isArray(p)) return out[0].push(p);
      if (p.jump && i > 0) out.push([]);
      out[out.length - 1].push(p.elevation === null ? [p.lon, p.lat] : [p.lon, p.lat, p.elevation]);
      return undefined;
    });
    return out.filter((piece) => piece.length);
  };
  return listStages({ waypoints, finalStage: hike.finalStage }).map((stage) => ({
    index: stage.index,
    name: stage.name || labels.stage(stage.index + 1),
    note: stage.note ?? '',
    pieces: pieces(profilePoints(stage)),
    start: bivouacAt(stage.startWaypoint),
    end: bivouacAt(stage.endWaypoint),
  }));
}

function trkptXml(p, tag = 'trkpt', indent = '      ') {
  const ele = p.length > 2 && Number.isFinite(p[2]) ? `<ele>${round(p[2], 1)}</ele>` : '';
  return `${indent}<${tag} lat="${round(p[1], 7)}" lon="${round(p[0], 7)}">${ele}</${tag}>`;
}

function wptXml(b) {
  // Remarques en commentaire (cmt), description en desc : les deux reviennent au réimport.
  return [
    `  <wpt lat="${round(b.lat, 7)}" lon="${round(b.lon, 7)}">`,
    Number.isFinite(b.elevation) ? `    <ele>${round(b.elevation, 1)}</ele>` : null,
    `    <name>${escapeXml(b.name)}</name>`,
    b.remarks?.trim() ? `    <cmt>${escapeXml(b.remarks.trim())}</cmt>` : null,
    b.description?.trim() ? `    <desc>${escapeXml(b.description.trim())}</desc>` : null,
    '    <sym>Campground</sym>',
    `    <type>${BIVOUAC_TYPE}</type>`,
    '  </wpt>',
  ].filter(Boolean).join('\n');
}

function documentXml({ name, description, waypoints, body, time }) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<gpx version="1.1" creator="${GPX_CREATOR}" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">`,
    '  <metadata>',
    `    <name>${escapeXml(name)}</name>`,
    description ? `    <desc>${escapeXml(description)}</desc>` : null,
    `    <copyright author="${escapeXml(OSM_NOTICE)}">`,
    `      <license>${ODBL_URL}</license>`,
    '    </copyright>',
    `    <time>${time.toISOString()}</time>`,
    '  </metadata>',
    ...waypoints.map(wptXml),
    body,
    '</gpx>',
    '',
  ].filter((line) => line !== null && line !== '').join('\n');
}

// Bivouacs distincts, dans l'ordre de la trace.
function uniqueBivouacs(list) {
  const seen = new Set();
  return list.filter((b) => b && !seen.has(b.id) && seen.add(b.id));
}

function trkXml(name, note, segmentsPoints) {
  const segs = segmentsPoints.filter((pts) => pts.length).map((pts) => ['    <trkseg>', ...pts.map((p) => trkptXml(p)), '    </trkseg>'].join('\n'));
  return [
    '  <trk>',
    `    <name>${escapeXml(name)}</name>`,
    note ? `    <desc>${escapeXml(note)}</desc>` : null,
    ...segs,
    '  </trk>',
  ].filter((l) => l !== null).join('\n');
}

// Nom de fichier sûr : lettres, chiffres, tirets.
export function fileSlug(text, fallback = 'traceo') {
  const slug = String(text ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || fallback;
}

// Fichiers de l'export : [{ name, content }]. Un seul fichier, sauf format 'files' (un par jour,
// à livrer en ZIP). stage : index d'une étape seule (A-64), ou null pour toute la randonnée.
export function buildGpxFiles(hike, bivouacsById, { format = DEFAULT_GPX_FORMAT, stage = null, lang = 'fr', time = new Date() } = {}) {
  const stages = exportStages(hike, bivouacsById, lang);
  const title = hike.title || labelsFor(lang).hike;
  const base = fileSlug(title);
  const doc = (name, description, list, body) => documentXml({ name, description, waypoints: uniqueBivouacs(list), body, time });

  if (stage !== null) {
    const s = stages[stage];
    if (!s) return null;
    return [{ name: `${base}-${String(stage + 1).padStart(2, '0')}.gpx`, content: doc(`${title} : ${s.name}`, s.note, [s.start, s.end], trkXml(s.name, s.note, s.pieces)) }];
  }
  const allBivouacs = stages.flatMap((s) => [s.start, s.end]);
  if (format === 'segments') {
    return [{ name: `${base}.gpx`, content: doc(title, hike.description, allBivouacs, trkXml(title, hike.description, stages.flatMap((s) => s.pieces))) }];
  }
  if (format === 'files') {
    return stages.map((s) => ({
      name: `${base}-${String(s.index + 1).padStart(2, '0')}.gpx`,
      content: doc(`${title} : ${s.name}`, s.note, [s.start, s.end], trkXml(s.name, s.note, s.pieces)),
    }));
  }
  return [{ name: `${base}.gpx`, content: doc(title, hike.description, allBivouacs, stages.map((s) => trkXml(s.name, s.note, s.pieces)).join('\n')) }];
}

// Randonnée gardée sur l'appareil (lot C1-5) : { hike, places } → son fichier { name, content }, toute la
// randonnée ou une étape. Pas d'archive ZIP (Q11).
export function buildSavedGpx({ hike, places }, { format, stage, lang, time }) {
  const bivouacsById = new Map(places.map((place) => [place.id, place]));
  return buildGpxFiles(hike, bivouacsById, { format, stage, lang, time })?.[0] ?? null;
}
