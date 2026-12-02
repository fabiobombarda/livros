// Limpeza do HTML dos capítulos (impede scripts) e utilidades de texto.
import sanitizeHtml from 'sanitize-html';

const color = [/^#[0-9a-fA-F]{3,8}$/, /^rgba?\([\d\s.,%]+\)$/, /^[a-z]+$/];
const len = [/^-?\d+(\.\d+)?(px|pt|em|rem|%|cm|mm)?$/];
const border = [/^[\w\s.#(),%-]+$/];
const styles = {
  '*': {
    color, background: [...color], 'background-color': color,
    'text-align': [/^(left|right|center|justify)$/], 'vertical-align': [/^(top|middle|bottom)$/],
    'font-size': len, 'font-weight': [/^(bold|normal|\d00)$/], 'font-style': [/^(italic|normal)$/],
    'text-transform': [/^(uppercase|lowercase|capitalize|none)$/], 'font-variant': [/^(small-caps|normal)$/],
    border, 'border-top': border, 'border-bottom': border, 'border-left': border, 'border-right': border,
    width: len, 'max-width': len, 'min-width': len, height: len,
    margin: [/^[-\d.\s]+(pt|px|em|%|mm)?(\s+[-\d.]+(pt|px|em|%|mm)?){0,3}$/, /^auto$/, /^[\w\s.%-]+$/], 'margin-top': [...len, /^auto$/], 'margin-bottom': [...len, /^auto$/], 'margin-left': [...len, /^auto$/], 'margin-right': [...len, /^auto$/],
    padding: [/^[\d.\s]+(px|pt|em|mm)?(\s+[\d.]+(px|pt|em|mm)?){0,3}$/],
  },
};
const OPTS = {
  allowedTags: ['p', 'h1', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 's', 'sup', 'sub', 'span', 'mark', 'br', 'a', 'ul', 'ol', 'li',
    'table', 'colgroup', 'col', 'thead', 'tbody', 'tr', 'td', 'th', 'img', 'blockquote', 'hr', 'div', 'code', 'pre', 'figure', 'figcaption'],
  allowedAttributes: {
    '*': ['style', 'data-type', 'data-index-term', 'class', 'data-color'],
    a: ['href', 'target', 'rel'], img: ['src', 'alt', 'width', 'height'], td: ['colspan', 'rowspan', 'colwidth'], th: ['colspan', 'rowspan', 'colwidth'],
    ol: ['type', 'start'], col: ['span'],
  },
  allowedClasses: { '*': ['page-break', 'index-term', 'tableWrapper', 'authors-list'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['data', 'http', 'https'] },
  allowedStyles: styles,
  allowProtocolRelative: false,
  transformTags: { b: 'strong', i: 'em' },
};
export const clean = (html) => sanitizeHtml(String(html || ''), OPTS);

export const stripTags = (h) => String(h || '').replace(/<br\s*\/?>/gi, ' ').replace(/<\/(p|h\d|li|td|th|tr|div)>/gi, ' \n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&emsp;/g, ' ');
export const wordCount = (h) => (stripTags(h).match(/[\p{L}\p{N}]+/gu) || []).length;
export function headingsOf(h) {
  const out = []; const re = /<h([2-3])[^>]*>([\s\S]*?)<\/h\1>/gi; let m;
  while ((m = re.exec(h))) { const t = stripTags(m[2]).replace(/\s+/g, ' ').trim(); if (t) out.push({ level: +m[1], text: t }); }
  return out;
}
