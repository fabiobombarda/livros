// Monta o documento paginado do livro (renderizado num iframe com Paged.js).
import { pageBox, fontCss, chapterHeaderHtml, fullName } from './book.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cssStr = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
function headerContent(v, title) {
  if (!v) return 'none';
  return v.split(/(\{livro\}|\{capitulo\})/).filter(Boolean).map((p) => (p === '{livro}' ? cssStr(title) : p === '{capitulo}' ? 'string(chapter)' : cssStr(p))).join(' ');
}

export function bookCss(book, s) {
  const pb = pageBox(s); const f = { w: pb.w, h: pb.h }; const M = pb.mm; const m = Math.min(M.top, M.bottom);
  const H = s.header || {}; const F = s.footer || {};
  const hdr = (side) => (H.show === false ? 'none' : headerContent(side === 'left' ? H.left : H.right, book.title));
  const pn = F.pageNumbers === false ? 'none' : 'counter(page)';
  return `
@page { size: ${f.w}mm ${f.h}mm; margin: ${M.top}mm ${M.right}mm ${M.bottom}mm ${M.left}mm;
  @bottom-center { content: ${F.text ? cssStr(F.text) : 'none'}; font: 7pt 'Inter', sans-serif; color: #8A8576; }
  @top-left { font: 7.5pt 'Inter', sans-serif; color: #6F6F6F; letter-spacing: .03em; } @top-right { font: 7.5pt 'Inter', sans-serif; color: #6F6F6F; letter-spacing: .03em; }
  @bottom-left { font: 8.5pt ${fontCss(s.font)}; color: #3E4856; } @bottom-right { font: 8.5pt ${fontCss(s.font)}; color: #3E4856; } }
@page :left { @top-left { content: ${hdr('left')}; } @bottom-left { content: ${pn}; } }
@page :right { @top-right { content: ${hdr('right')}; } @bottom-right { content: ${pn}; } }
@page cover { margin: 0; @top-left { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-right { content: none; } @bottom-center { content: none; } }
@page front { @top-left { content: none; } @top-right { content: none; } }
@page part { @top-left { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-right { content: none; } }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: ${fontCss(s.font)}; font-size: ${s.fontSize || 11}pt; line-height: ${s.lineHeight || 1.45}; color: #1A1A1A; hyphens: auto; }
.cover { page: cover; height: ${f.h}mm; background: #1B2230; color: #F4F3EF; position: relative; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; padding: 18mm 16mm; box-sizing: border-box; }
.cover h1 { font-family: ${fontCss(s.font)}; font-size: 28pt; line-height: 1.08; margin: 0 0 4mm; color: #fff; }
.cover .sub { font-size: 12pt; color: #C5CBD3; margin: 0 0 10mm; } .cover .by { font: 9pt 'Inter', sans-serif; color: #C5CBD3; letter-spacing: .04em; }
.cover .rule { width: 18mm; height: 1.2mm; background: #C2410C; margin-bottom: 6mm; }
.cover svg { position: absolute; right: -40mm; top: -30mm; width: 150mm; height: 150mm; }
.front { page: front; break-before: page; }
.toc h1, .index h1 { font-size: 20pt; color: #1B2230; margin: 0 0 8mm; }
.toc ol { list-style: none; padding: 0; margin: 0; } .toc li { margin: 0; }
.toc a { display: flex; align-items: baseline; gap: 2mm; color: inherit; text-decoration: none; padding: .9mm 0; }
.toc a::after { content: target-counter(attr(href), page); font-variant-numeric: tabular-nums; }
.toc a .d { flex: 1 1 auto; border-bottom: .6pt dotted #9A9488; transform: translateY(-1mm); min-width: 4mm; }
.toc .t-part { margin-top: 4mm; font: 600 8pt 'Inter', sans-serif; letter-spacing: .08em; text-transform: uppercase; color: #C2410C; }
.toc .t-ch a { font-weight: 600; } .toc .t-h2 a { padding-left: 5mm; font-size: .92em; color: #3E4856; } .toc .t-h3 a { padding-left: 10mm; font-size: .88em; color: #5B6573; }
.part-page { page: part; break-before: ${s.oddStart ? 'right' : 'page'}; display: flex; flex-direction: column; justify-content: center; min-height: ${f.h - M.top - M.bottom - 10}mm; text-align: center; }
.part-page .lbl { font: 600 9pt 'Inter', sans-serif; letter-spacing: .14em; color: #C2410C; text-transform: uppercase; }
.part-page h1 { font-size: 24pt; margin: 4mm 0; color: #1B2230; } .part-page .intro { font-size: .95em; color: #3E4856; max-width: 80%; margin: 0 auto; }
.chapter { ${s.chapterNewPage !== false ? `break-before: ${s.oddStart ? 'right' : 'page'};` : 'margin-top: 10mm;'} }
h1.ch-title { string-set: chapter content(text); font-size: 1.55em; line-height: 1.15; color: #1F3A5F; margin: 0 0 2mm; break-after: avoid; }
.ch-band { display: flex; margin-bottom: 2mm; break-inside: avoid; } .ch-code { flex: 0 0 22%; color: #fff; font: 700 .85em 'Inter', sans-serif; display: flex; align-items: center; justify-content: center; padding: 2mm; text-align: center; }
.ch-ttl { flex: 1 1 auto; padding: 2mm 3mm; display: flex; align-items: center; } .ch-ttl h1.ch-title { color: #fff; margin: 0; font-size: 1.35em; }
.ch-meta { color: #6F6F6F; font-size: .72em; font-style: italic; margin: 1mm 0 5mm; }
p { margin: 0 0 .55em; orphans: 2; widows: 2; } h2 { font-size: 1.12em; color: #1F3A5F; border-bottom: .8pt solid #2E7D8C; padding-bottom: .6mm; margin: 1.2em 0 .45em; break-after: avoid; } h3 { font-size: 1em; color: #2E7D8C; margin: .9em 0 .3em; break-after: avoid; } h4 { font-size: 1em; margin: .8em 0 .3em; break-after: avoid; }
ul, ol { margin: 0 0 .6em; padding-left: 1.4em; } li > p { margin: 0 0 .15em; }
table { border-collapse: collapse; width: 100%; max-width: 100%; margin: .3em 0 .5em; table-layout: fixed; }
td, th { padding: .9mm 1.6mm; vertical-align: top; border: .5pt solid #D4D9DE; text-align: left; font-weight: inherit; } td p, th p { margin: 0 0 .1em; }
img { max-width: 100%; height: auto; max-height: ${Math.round(f.h - M.top - M.bottom - 30)}mm; object-fit: contain; vertical-align: top; } a { color: #1F5FA8; } blockquote { margin: .6em 0; padding: .2em .9em; border-left: 2pt solid #E7C3AE; color: #3E4856; }
.page-break { break-after: page; height: 0; }
.chapter-body > p:first-child, .ch-meta + .chapter-body > p:first-child { margin-top: 0 !important; } mark { padding: 0 .3mm; }
.index { break-before: page; page: front; } .index .cols { columns: 2; column-gap: 7mm; font-size: .86em; }
.index .ix-l { font: 700 10pt 'Inter', sans-serif; color: #C2410C; margin: 3mm 0 1mm; break-after: avoid; } .index .ix-e { margin: 0 0 .5mm; padding-left: 3mm; text-indent: -3mm; } .index .ix-e b { font-weight: 600; } .index .ix-p { color: #3E4856; font-variant-numeric: tabular-nums; }
`;
}

const ORBIT = `<svg viewBox="0 0 560 560" fill="none"><circle cx="280" cy="280" r="270" stroke="rgba(243,244,246,.16)"/><circle cx="280" cy="280" r="200" stroke="rgba(243,244,246,.14)" stroke-dasharray="2 8"/><circle cx="280" cy="280" r="130" stroke="rgba(231,195,174,.4)"/><ellipse cx="280" cy="280" rx="270" ry="96" stroke="rgba(243,244,246,.14)" transform="rotate(-28 280 280)"/><circle cx="518" cy="160" r="9" fill="#C2410C"/><circle cx="150" cy="420" r="5" fill="#F3F4F6"/></svg>`;

// Marca ocorrências dos termos do índice (para descobrir as páginas depois da paginação).
function markTerms(html, matcher) {
  if (!matcher) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT); const nodes = []; let n; while ((n = walker.nextNode())) nodes.push(n);
  for (const t of nodes) {
    const txt = t.nodeValue; matcher.re.lastIndex = 0; if (!matcher.re.test(txt)) continue; matcher.re.lastIndex = 0;
    const frag = doc.createDocumentFragment(); let last = 0, m;
    while ((m = matcher.re.exec(txt))) { const id = matcher.map.get(m[1].toLocaleLowerCase('pt-BR')); if (id == null) continue; frag.append(txt.slice(last, m.index)); const sp = doc.createElement('span'); sp.className = 'ix'; sp.dataset.ix = id; sp.textContent = m[1]; frag.append(sp); last = m.index + m[1].length; }
    frag.append(txt.slice(last)); t.replaceWith(frag);
  }
  return doc.body.innerHTML;
}
export function buildMatcher(terms) {
  const map = new Map(); const words = [];
  for (const t of terms) { if (t.mode === 'off') continue; for (const w of [t.term, ...(t.aliases || [])]) { const k = w.trim(); if (k.length < 2) continue; map.set(k.toLocaleLowerCase('pt-BR'), t.id); words.push(k); } }
  if (!words.length) return null;
  words.sort((a, b) => b.length - a.length);
  const alt = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return { re: new RegExp(`(?<![\\p{L}\\p{N}])(${alt})(?![\\p{L}\\p{N}])`, 'giu'), map };
}
const ranges = (pages) => { const p = [...new Set(pages)].sort((a, b) => a - b); const out = []; for (let i = 0; i < p.length; i++) { let j = i; while (j + 1 < p.length && p[j + 1] === p[j] + 1) j++; out.push(j > i + 1 ? `${p[i]}–${p[j]}` : j === i + 1 ? `${p[i]}, ${p[j]}` : `${p[i]}`); i = j; } return out.join(', '); };
export function indexHtml(terms, pagesById, title) {
  const list = terms.filter((t) => t.mode !== 'off' && (pagesById[t.id]?.length || t.see)).sort((a, b) => a.term.localeCompare(b.term, 'pt-BR', { sensitivity: 'base' }));
  let h = `<section class="index"><h1>${esc(title || 'Índice remissivo')}</h1><div class="cols">`; let letter = '';
  for (const t of list) {
    const L = t.term.normalize('NFD')[0].toUpperCase(); if (L !== letter) { letter = L; h += `<div class="ix-l">${esc(L)}</div>`; }
    h += `<div class="ix-e"><b>${esc(t.term)}</b>${pagesById[t.id]?.length ? `, <span class="ix-p">${ranges(pagesById[t.id])}</span>` : ''}${t.see ? ` <i>ver</i> ${esc(t.see)}` : ''}</div>`;
  }
  return h + '</div></section>';
}

// Pessoas com acesso ao livro (sem o assistente de IA), em ordem alfabética, sem repetir quem já aparece no texto.
export function authorsListHtml(full, contextText = '') {
  const norm = (x) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const ctx = norm(contextText.replace(/<[^>]+>/g, ' '));
  const people = [full.owner, ...full.members].filter((u, i, a) => u && !u.is_bot && a.findIndex((x) => x.id === u.id) === i)
    .filter((u) => !ctx.includes(norm(u.name))).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  return people.map((u) => { const sub = [u.specialty, u.func].filter(Boolean).join(' · ');
    return `<p style="text-align:center;margin:0 0 ${sub ? '0' : '4pt'}"><strong><span style="font-size:13pt">${esc(fullName(u))}</span></strong></p>${sub ? `<p style="text-align:center;margin:0 0 5pt"><span style="font-size:9.5pt;color:#5B6573">${esc(sub)}</span></p>` : ''}`; }).join('');
}
const fillAuthors = (html, full) => html.replace(/<div[^>]*data-type="authors-list"[^>]*>\s*<\/div>/g, (m, off) => authorsListHtml(full, html.slice(0, off)));

export function buildBookHtml(full, s, { scope = 'all', withIndex = false, indexPages = null } = {}) {
  const nodes = full.nodes; const names = Object.fromEntries([full.owner, ...full.members].map((u) => [u.id, u.name]));
  let pick = nodes;
  if (scope !== 'all') { const id = +scope; const n = nodes.find((x) => x.id === id); pick = n?.kind === 'part' ? nodes.filter((x) => x.id === id || x.parent_id === id) : nodes.filter((x) => x.id === id); }
  const matcher = withIndex ? buildMatcher(full.terms || []) : null;
  let h = '';
  let tocHtml = '';
  if (scope === 'all') {
    const org = full.owner?.name;
    if (s.cover !== false) h += `<section class="cover">${ORBIT}<div class="rule"></div><h1>${esc(full.title)}</h1>${full.subtitle ? `<p class="sub">${esc(full.subtitle)}</p>` : ''}<p class="by">${esc(org || '')}</p></section>`;
    if (s.toc !== false) {
      tocHtml += '<section class="front toc"><h1>Sumário</h1><ol>';
      for (const n of nodes) {
        if (n.kind === 'part') tocHtml += `<li class="t-part">${esc(n.label ? n.label + ' · ' : '')}${esc(n.title)}</li>`;
        else if (n.meta?.hide_title) continue;
        else { tocHtml += `<li class="t-ch"><a href="#n${n.id}"><span>${esc(n.title)}</span><span class="d"></span></a></li>`; if ((s.tocDepth || 2) >= 2) n.headings.forEach((x, i) => { if (x.level <= (s.tocDepth || 2)) tocHtml += `<li class="t-h${x.level}"><a href="#h${n.id}-${i}"><span>${esc(x.text)}</span><span class="d"></span></a></li>`; }); }
      }
      tocHtml += '</ol></section>';
    }
    if (s.tocPosition !== 'afterFirst') { h += tocHtml; tocHtml = ''; }
  }
  for (const n of pick) {
    if (n.kind === 'part') { h += `<section class="part-page" id="n${n.id}">${n.label ? `<div class="lbl">${esc(n.label)}</div>` : ''}<h1>${esc(n.title)}</h1>${n.content ? `<div class="intro">${fillAuthors(n.content, full)}</div>` : ''}</section>`; continue; }
    let body = fillAuthors(n.content || '', full); let hi = 0;
    body = body.replace(/<h([23])(\s[^>]*)?>/g, (m0, lv, attrs = '') => (n.headings[hi] ? `<h${lv} id="h${n.id}-${hi++}"${attrs}>` : m0));
    if (matcher) body = markTerms(body, matcher);
    const node = { ...n, authorsNames: (n.editors || []).map((u) => names[u]).filter(Boolean) };
    h += `<section class="chapter${n.meta?.hide_title ? ' no-title' : ''}">${chapterHeaderHtml(node, s)}<div class="chapter-body">${body}</div></section>`;
    if (tocHtml) { h += tocHtml; tocHtml = ''; } // sumário logo depois da abertura (como no Word)
  }
  if (withIndex && indexPages) h += indexHtml(full.terms || [], indexPages, s.index?.title);
  // a primeira seção não força página nova (evita página em branco no início)
  return h.replace(/<section class="(chapter|part-page|front toc)/, '<section style="break-before:auto" class="$1');
}

const SCREEN_CSS = '@media screen { body { background: #ECEAE4; } .pagedjs_pages { display: flex; flex-wrap: wrap; justify-content: center; gap: 22px 4px; padding: 28px 12px 80px; }   .pagedjs_page { background: #fff; box-shadow: 0 1px 2px rgba(27,34,48,.08), 0 10px 26px -10px rgba(27,34,48,.3); }   .pagedjs_left_page { margin-left: 18px; } .pagedjs_first_page { margin-left: calc(var(--pagedjs-width) + 22px); } }';

export function iframeDoc(full, s, bodyHtml, { pass }) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(full.title)}</title>
<link rel="stylesheet" href="/vendor/fonts.css"><style>${bookCss(full, s)}</style>
<script>
window.PagedConfig = { auto: true,
  before: async () => { await document.fonts.ready; let n = 0; class P extends Paged.Handler { afterPageLayout() { n++; if (n % 5 === 0) parent.postMessage({ type: 'paged-progress', pages: n }, '*'); } } Paged.registerHandlers(P); },
  after: (flow) => {
    const st = document.createElement('style'); st.textContent = ${JSON.stringify(SCREEN_CSS)}; document.head.appendChild(st);
    const ix = {}; if (${pass === 1 ? 'true' : 'false'}) document.querySelectorAll('.ix').forEach((el) => { const p = el.closest('.pagedjs_page'); if (!p) return; const num = +p.dataset.pageNumber; (ix[el.dataset.ix] ||= []).push(num); });
    parent.postMessage({ type: 'paged-done', pages: flow.total, pass: ${pass}, ix }, '*');
  } };
</script>
<script src="/vendor/paged.polyfill.min.js"></script></head><body>${bodyHtml}</body></html>`;
}
