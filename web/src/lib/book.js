// Formatos, fontes e cabeçalho de capítulo — iguais no editor e na prévia.
import '@fontsource/eb-garamond/400.css'; import '@fontsource/eb-garamond/400-italic.css'; import '@fontsource/eb-garamond/600.css'; import '@fontsource/eb-garamond/700.css';
import '@fontsource/libre-baskerville/400.css'; import '@fontsource/libre-baskerville/400-italic.css'; import '@fontsource/libre-baskerville/700.css';
import '@fontsource/carlito/400.css'; import '@fontsource/carlito/400-italic.css'; import '@fontsource/carlito/700.css'; import '@fontsource/carlito/700-italic.css';

export const FORMATS = {
  a4: { name: 'A4', hint: '21 × 29,7 cm', w: 210, h: 297 },
  letter: { name: 'Carta', hint: '21,6 × 27,9 cm', w: 215.9, h: 279.4 },
  '17x24': { name: '17 × 24 cm', hint: 'livro acadêmico', w: 170, h: 240 },
  '16x23': { name: '16 × 23 cm', hint: 'manual técnico', w: 160, h: 230 },
  '14x21': { name: '14 × 21 cm', hint: 'livro de bolso', w: 140, h: 210 },
  a5: { name: 'A5', hint: '14,8 × 21 cm', w: 148, h: 210 },
  custom: { name: 'Personalizado', hint: 'largura × altura', w: 210, h: 297 },
};
export const MARGINS = { narrow: { name: 'Estreitas', mm: 14 }, normal: { name: 'Normais (2 cm)', mm: 20 }, wide: { name: 'Largas', mm: 26 }, custom: { name: 'Personalizadas', mm: 20 } };
// Fonte do Word → fonte equivalente disponível na plataforma
export function fontFromWord(name) {
  const n = String(name || '').toLowerCase();
  if (/calibri|carlito|arial|helvetica|liberation sans|segoe/.test(n)) return 'Carlito';
  if (/garamond/.test(n)) return 'EB Garamond';
  if (/baskerville/.test(n)) return 'Libre Baskerville';
  if (/inter|roboto|open sans|lato/.test(n)) return 'Inter';
  return 'Source Serif 4';
}
export const FONTS = {
  'Source Serif 4': { css: "'Source Serif 4 Variable', 'Source Serif 4', Georgia, serif", hint: 'serifada moderna' },
  'EB Garamond': { css: "'EB Garamond', Garamond, serif", hint: 'clássica de livro' },
  'Libre Baskerville': { css: "'Libre Baskerville', Baskerville, serif", hint: 'elegante, mais larga' },
  Carlito: { css: "Carlito, Calibri, 'Liberation Sans', sans-serif", hint: 'equivalente ao Calibri do Word' },
  Inter: { css: "'Inter Variable', Inter, sans-serif", hint: 'sem serifa, técnica' },
};
export const fontCss = (f) => (FONTS[f] || FONTS['Source Serif 4']).css;
export const mm2px = (mm) => mm * 3.7795;
// Tamanho da página e margens (mm), já considerando formato e margens personalizados.
export function pageBox(s) {
  const f = s.format === 'custom' ? { w: +s.pageW || 210, h: +s.pageH || 297 } : (FORMATS[s.format] || FORMATS.a4);
  const mm = s.margins === 'custom' ? { top: 20, right: 20, bottom: 20, left: 20, ...(s.marginsMm || {}) } : (() => { const v = (MARGINS[s.margins] || MARGINS.normal).mm; return { top: v, right: v, bottom: v, left: v }; })();
  const m = { top: +mm.top || 0, right: +mm.right || 0, bottom: +mm.bottom || 0, left: +mm.left || 0 };
  return { w: f.w, h: f.h, mm: m, m: Math.max(m.left, m.right), textW: mm2px(f.w - m.left - m.right), textH: mm2px(f.h - m.top - m.bottom - 6) };
}
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const META_FIELDS = [
  ['code', 'Código', 'UTI-POP-001'], ['version', 'Versão', '3.0'], ['elaborated', 'Elaboração', 'novembro/2026'],
  ['next_review', 'Próxima revisão', 'novembro/2029'], ['authors', 'Autores', 'Dr. Fábio Bombarda e ...'], ['editors', 'Editores', ''], ['reviewers', 'Revisores', ''],
];
// campos que podem aparecer na linha impressa (cada um liga/desliga na prévia)
export const LINE_FIELDS = [['version', 'Versão'], ['elaborated', 'Elaboração'], ['next_review', 'Próxima revisão'], ['authors', 'Autores'], ['editors', 'Editores'], ['reviewers', 'Revisores'], ['last_review', 'Última revisão (data e revisor)']];
export const fmtDate = (d) => { if (!d) return ''; const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : d; };
export function lastRevision(meta = {}) { const r = (meta.revisions || []).filter((x) => x.date || x.by); return r.length ? [...r].sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).pop() : null; }
export function metaLine(meta = {}, s) {
  const fields = s?.meta?.fields || ['version', 'elaborated', 'next_review', 'authors', 'editors', 'reviewers'];
  const out = [];
  for (const k of fields) {
    if (k === 'last_review') { const r = lastRevision(meta); if (r) out.push(`Revisado${r.date ? ` em ${fmtDate(r.date)}` : ''}${r.by ? ` por ${r.by}` : ''}`); continue; }
    const v = meta[k]; if (!v || typeof v !== 'string') continue;
    const plural = /\se\s|,/.test(v);
    out.push(k === 'version' ? `Versão ${v}` : k === 'elaborated' ? `Elaboração: ${v}` : k === 'next_review' ? `Próxima revisão: ${v}` : k === 'authors' ? `${plural ? 'Autores' : 'Autor'}: ${v}` : k === 'editors' ? `${plural ? 'Editores' : 'Editor'}: ${v}` : `${plural ? 'Revisores' : 'Revisor'}: ${v}`);
  }
  return out.join(' · ');
}
export function chapterHeaderHtml(node, s) {
  const m = node.meta || {};
  if (m.hide_title) return `<span id="n${node.id}"></span>`; // capa/abertura: sem título impresso
  const showBand = s.meta?.band !== false && !m.hide_band && m.code; const showMeta = s.meta?.show !== false && !m.hide_meta;
  const c = s.bandColors || { code: '#2E7D8C', title: '#1F3A5F' };
  let h = showBand
    ? `<div class="ch-band"><div class="ch-code" style="background:${esc(c.code)}">${esc(m.code)}</div><div class="ch-ttl" style="background:${esc(c.title)}"><h1 class="ch-title" id="n${node.id}">${esc(node.title)}</h1></div></div>`
    : `<h1 class="ch-title plain" id="n${node.id}">${esc(node.title)}</h1>`;
  const line = showMeta ? metaLine(m, s) : '';
  if (line) h += `<p class="ch-meta">${esc(line)}</p>`;
  if (s.authorsLine && !line && node.authorsNames?.length) h += `<p class="ch-meta">${esc(node.authorsNames.join(' · '))}</p>`;
  return h;
}

export const TITLES = ['', 'Prof.', 'Prof. Dr.', 'Profa.', 'Profa. Dra.', 'Dr.', 'Dra.', 'Ft.', 'Fta.', 'Enf.', 'Nutr.', 'Farm.', 'Psic.', 'Fono.', 'TO', 'Me.', 'Ma.'];
export const FUNCS = ['Autor', 'Autora', 'Coautor', 'Coautora', 'Editor', 'Editora', 'Revisor', 'Revisora', 'Colaborador', 'Colaboradora', 'Organizador', 'Organizadora'];
export const fullName = (u) => { if (!u) return ''; const t = (u.title || '').trim(); return t && !u.name.toLowerCase().startsWith(t.toLowerCase()) ? `${t} ${u.name}` : u.name; };
