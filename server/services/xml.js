// Lecture XML minimale, pour les fichiers GPX importés (lot 10). Module pur, testé par node:test.
//
// Un GPX n'utilise qu'une petite partie de XML : éléments, attributs, texte, CDATA, commentaires.
// Ce lecteur construit un arbre { name, attrs, children, text } et refuse un document mal formé
// (balise non fermée, fermeture qui ne correspond pas…). Les préfixes d'espace de noms sont retirés
// (« gpx:trkpt » devient « trkpt »). Les DOCTYPE sont ignorés et aucune entité externe n'est lue :
// seules les entités XML de base et les références numériques sont décodées (pas d'attaque XXE).

export class XmlError extends Error {
  constructor(message) {
    super(message);
    this.name = 'XmlError';
  }
}

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

export function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (match, ref) => {
    if (ref[0] === '#') {
      const code = ref[1] === 'x' || ref[1] === 'X' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return ENTITIES[ref] ?? match;
  });
}

const localName = (name) => name.slice(name.indexOf(':') + 1);

function parseAttributes(source) {
  const attrs = {};
  const pattern = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = pattern.exec(source))) attrs[localName(match[1])] = decodeEntities(match[2] ?? match[3]);
  return attrs;
}

const TOKEN = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^[>]|\[[\s\S]*?\])*>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+(?:[^>"']|"[^"]*"|'[^']*')*?)?)\s*(\/?)>/g;

// Renvoie l'élément racine, ou lève XmlError.
export function parseXml(source) {
  if (typeof source !== 'string') throw new XmlError('document absent');
  const text = source.replace(/^﻿/, '');
  const root = { name: '#document', attrs: {}, children: [], text: '' };
  const stack = [root];
  let last = 0;
  let match;
  TOKEN.lastIndex = 0;
  const addText = (raw) => {
    if (stack.length > 1) stack[stack.length - 1].text += raw;
    else if (raw.trim()) throw new XmlError('texte hors de l\'élément racine');
  };
  while ((match = TOKEN.exec(text))) {
    const between = text.slice(last, match.index);
    if (between.includes('<')) throw new XmlError('balise invalide');
    if (between) addText(decodeEntities(between));
    last = TOKEN.lastIndex;
    const [token, cdata, closing, name, attrSource, selfClosing] = match;
    if (cdata !== undefined) {
      addText(cdata);
      continue;
    }
    if (!name) continue; // commentaire, instruction, DOCTYPE
    if (closing) {
      const open = stack.pop();
      if (stack.length === 0 || open.name !== localName(name)) throw new XmlError(`fermeture inattendue : ${name}`);
      continue;
    }
    if (stack.length === 1 && root.children.length) throw new XmlError('plusieurs éléments racines');
    const element = { name: localName(name), attrs: parseAttributes(attrSource ?? ''), children: [], text: '' };
    stack[stack.length - 1].children.push(element);
    if (!selfClosing && !token.endsWith('/>')) stack.push(element);
  }
  const rest = text.slice(last);
  if (rest.includes('<')) throw new XmlError('balise invalide');
  if (rest.trim()) addText(decodeEntities(rest));
  if (stack.length !== 1) throw new XmlError('élément non fermé');
  if (!root.children.length) throw new XmlError('document vide');
  return root.children[0];
}

// Petites aides de lecture.
export const childrenNamed = (element, name) => element.children.filter((c) => c.name === name);
export const childNamed = (element, name) => element.children.find((c) => c.name === name) ?? null;
export const childText = (element, name) => childNamed(element, name)?.text.trim() ?? '';

// Écriture : texte et attributs échappés.
export function escapeXml(value) {
  return String(value).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c])
    // Caractères interdits en XML 1.0 (contrôles), retirés.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}
