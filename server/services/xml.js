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

// Expressions « collantes » (y) : essayées à un seul endroit, donc un temps proportionnel au texte, même
// sur un fichier fait pour bloquer le serveur (audit de sécurité, 30/12/2026).
const ATTRIBUTE = /\s*([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
const JUNK = /\s*\S+/y;
const NAME = /[A-Za-z_][\w:.-]*/y;

function parseAttributes(source) {
  const attrs = {};
  let at = 0;
  while (at < source.length) {
    ATTRIBUTE.lastIndex = at;
    const match = ATTRIBUTE.exec(source);
    if (match) {
      attrs[localName(match[1])] = decodeEntities(match[2] ?? match[3]);
      at = ATTRIBUTE.lastIndex;
    } else {
      JUNK.lastIndex = at;
      if (!JUNK.test(source)) break;
      at = JUNK.lastIndex;
    }
  }
  return attrs;
}

// Position du « > » qui ferme la balise commencée en from, hors guillemets (et hors [ ] d'un DOCTYPE).
function tagEnd(text, from, brackets = false) {
  let quote = '';
  let inside = false;
  for (let i = from; i < text.length; i += 1) {
    const char = text[i];
    if (quote) {
      if (char === quote) quote = '';
    } else if (inside) {
      if (char === ']') inside = false;
    } else if (brackets && char === '[') inside = true;
    else if (!brackets && (char === '"' || char === "'")) quote = char;
    else if (char === '>') return i;
  }
  throw new XmlError('balise non fermée');
}

function after(text, end, from) {
  const at = text.indexOf(end, from);
  if (at === -1) throw new XmlError('balise non fermée');
  return at;
}

// Renvoie l'élément racine, ou lève XmlError.
export function parseXml(source) {
  if (typeof source !== 'string') throw new XmlError('document absent');
  const text = source.replace(/^\uFEFF/, '');
  const root = { name: '#document', attrs: {}, children: [], text: '' };
  const stack = [root];
  const addText = (raw) => {
    if (stack.length > 1) stack[stack.length - 1].text += raw;
    else if (raw.trim()) throw new XmlError('texte hors de l\'élément racine');
  };
  let at = 0;
  while (at < text.length) {
    const open = text.indexOf('<', at);
    if (open !== at) addText(decodeEntities(text.slice(at, open === -1 ? text.length : open)));
    if (open === -1) break;
    if (text.startsWith('<![CDATA[', open)) {
      const end = after(text, ']]>', open + 9);
      addText(text.slice(open + 9, end));
      at = end + 3;
    } else if (text.startsWith('<!--', open)) at = after(text, '-->', open + 4) + 3;
    else if (text.startsWith('<?', open)) at = after(text, '?>', open + 2) + 2;
    else if (text.startsWith('<!DOCTYPE', open)) at = tagEnd(text, open + 9, true) + 1;
    else {
      const closing = text[open + 1] === '/';
      NAME.lastIndex = open + (closing ? 2 : 1);
      const name = NAME.exec(text)?.[0];
      if (!name) throw new XmlError('balise invalide');
      const end = tagEnd(text, NAME.lastIndex);
      const inner = text.slice(NAME.lastIndex, end);
      at = end + 1;
      if (closing) {
        const element = stack.pop();
        if (inner.trim() || stack.length === 0 || element.name !== localName(name)) throw new XmlError(`fermeture inattendue : ${name}`);
        continue;
      }
      const selfClosing = inner.endsWith('/');
      if (inner && !selfClosing && !/^\s/.test(inner)) throw new XmlError('balise invalide');
      if (stack.length === 1 && root.children.length) throw new XmlError('plusieurs éléments racines');
      const element = { name: localName(name), attrs: parseAttributes(selfClosing ? inner.slice(0, -1) : inner), children: [], text: '' };
      stack[stack.length - 1].children.push(element);
      if (!selfClosing) stack.push(element);
    }
  }
  if (stack.length !== 1) throw new XmlError('élément non fermé');
  if (!root.children.length) throw new XmlError('document vide');
  return root.children[0];
}

// Petites aides de lecture.
export const childrenNamed = (element, name) => element.children.filter((c) => c.name === name);
export const childNamed = (element, name) => element.children.find((c) => c.name === name) ?? null;
export const childText = (element, name) => childNamed(element, name)?.text.trim() ?? '';
