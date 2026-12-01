// Formatos, fontes e cabeçalho de capítulo — iguais no editor e na prévia.
import '@fontsource/eb-garamond/400.css'; import '@fontsource/eb-garamond/400-italic.css'; import '@fontsource/eb-garamond/600.css'; import '@fontsource/eb-garamond/700.css';
import '@fontsource/libre-baskerville/400.css'; import '@fontsource/libre-baskerville/400-italic.css'; import '@fontsource/libre-baskerville/700.css';
import '@fontsource/carlito/400.css'; import '@fontsource/carlito/400-italic.css'; import '@fontsource/carlito/700.css'; import '@fontsource/carlito/700-italic.css';

export const FORMATS = {
  '14x21': { name: '14 × 21 cm', hint: 'livro de bolso', w: 140, h: 210 },
  '16x23': { name: '16 × 23 cm', hint: 'manual técnico', w: 160, h: 230 },
  '17x24': { name: '17 × 24 cm', hint: 'livro acadêmico', w: 170, h: 240 },
  a5: { name: 'A5', hint: '14,8 × 21 cm', w: 148, h: 210 },
  a4: { name: 'A4', hint: 'apostila / protocolo', w: 210, h: 297 },
};
export const MARGINS = { narrow: { name: 'Estreitas', mm: 14 }, normal: { name: 'Normais', mm: 20 }, wide: { name: 'Largas', mm: 26 } };
export const FONTS = {
  'Source Serif 4': { css: "'Source Serif 4 Variable', 'Source Serif 4', Georgia, serif", hint: 'serifada moderna' },
  'EB Garamond': { css: "'EB Garamond', Garamond, serif", hint: 'clássica de livro' },
  'Libre Baskerville': { css: "'Libre Baskerville', Baskerville, serif", hint: 'elegante, mais larga' },
  Carlito: { css: "Carlito, Calibri, 'Liberation Sans', sans-serif", hint: 'equivalente ao Calibri do Word' },
  Inter: { css: "'Inter Variable', Inter, sans-serif", hint: 'sem serifa, técnica' },
};
export const fontCss = (f) => (FONTS[f] || FONTS['Source Serif 4']).css;
export const mm2px = (mm) => mm * 3.7795;
export function pageBox(s) {
  const f = FORMATS[s.format] || FORMATS['16x23']; const m = (MARGINS[s.margins] || MARGINS.normal).mm;
  return { w: f.w, h: f.h, m, textW: mm2px(f.w - 2 * m), textH: mm2px(f.h - 2 * m - 8) };
}
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const META_FIELDS = [
  ['code', 'Código', 'UTI-POP-001'], ['version', 'Versão', '3.0'], ['elaborated', 'Elaboração', 'novembro/2026'],
  ['next_review', 'Próxima revisão', 'novembro/2029'], ['authors', 'Autores', 'Dr. Fábio Bombarda e ...'], ['reviewers', 'Revisores', ''],
];
export function metaLine(meta = {}, s) {
  const fields = s?.meta?.fields || ['version', 'elaborated', 'next_review', 'authors', 'reviewers'];
  const out = [];
  for (const k of fields) {
    const v = meta[k]; if (!v) continue;
    const plural = /\se\s|,/.test(v);
    out.push(k === 'version' ? `Versão ${v}` : k === 'elaborated' ? `Elaboração: ${v}` : k === 'next_review' ? `Próxima revisão: ${v}` : k === 'authors' ? `${plural ? 'Autores' : 'Autor'}: ${v}` : `${plural ? 'Revisores' : 'Revisor'}: ${v}`);
  }
  return out.join(' · ');
}
export function chapterHeaderHtml(node, s) {
  const m = node.meta || {}; const showBand = s.meta?.band !== false && !m.hide_band && m.code; const showMeta = s.meta?.show !== false && !m.hide_meta;
  const c = s.bandColors || { code: '#2E7D8C', title: '#1F3A5F' };
  let h = showBand
    ? `<div class="ch-band"><div class="ch-code" style="background:${esc(c.code)}">${esc(m.code)}</div><div class="ch-ttl" style="background:${esc(c.title)}"><h1 class="ch-title" id="n${node.id}">${esc(node.title)}</h1></div></div>`
    : `<h1 class="ch-title plain" id="n${node.id}">${esc(node.title)}</h1>`;
  const line = showMeta ? metaLine(m, s) : '';
  if (line) h += `<p class="ch-meta">${esc(line)}</p>`;
  if (s.authorsLine && !line && node.authorsNames?.length) h += `<p class="ch-meta">${esc(node.authorsNames.join(' · '))}</p>`;
  return h;
}
