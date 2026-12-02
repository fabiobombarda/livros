// Importador .docx -> livro (partes, capítulos em HTML) preservando tabelas, cores de célula,
// cor/negrito/itálico do texto, alinhamento, listas, links e imagens.
// Feito para rodar no navegador (JSZip + DOMParser) e, para testes, no Node (@xmldom/xmldom).
import JSZip from 'jszip';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';

const Parser = typeof DOMParser !== 'undefined' ? DOMParser : XDOMParser;
const parse = (s) => new Parser().parseFromString(s, 'text/xml');
const kids = (el, name) => { const o = []; if (!el) return o; for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && n.namespaceURI === W && (!name || n.localName === name)) o.push(n); return o; };
const kid = (el, name) => kids(el, name)[0] || null;
const wv = (el, attr = 'val') => (el ? el.getAttributeNS(W, attr) || el.getAttribute('w:' + attr) : null);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const onOff = (el) => el && wv(el) !== 'false' && wv(el) !== '0' && wv(el) !== 'none';
const hex = (v) => (v && v !== 'auto' && /^[0-9A-Fa-f]{6}$/.test(v) ? '#' + v.toUpperCase() : null);

export async function importDocx(buf, { imageHandler } = {}) {
  // imageHandler(bytes, path, ext) -> url
  const zip = await JSZip.loadAsync(buf);
  const read = async (p) => { const f = zip.file(p); return f ? parse(await f.async('string')) : null; };
  const doc = await read('word/document.xml');
  const stylesDoc = await read('word/styles.xml');
  const numDoc = await read('word/numbering.xml');
  const relsDoc = await read('word/_rels/document.xml.rels');

  // --- relações (links e imagens)
  const rels = {};
  if (relsDoc) for (const r of Array.from(relsDoc.getElementsByTagName('Relationship'))) rels[r.getAttribute('Id')] = { target: r.getAttribute('Target'), mode: r.getAttribute('TargetMode') };

  // --- estilos: nível de título e tamanho/cor padrão
  const styles = {};
  if (stylesDoc) for (const s of Array.from(stylesDoc.getElementsByTagNameNS(W, 'style'))) {
    const id = wv(s, 'styleId'); const name = (wv(kid(s, 'name')) || '').toLowerCase();
    const pPr = kid(s, 'pPr'); const outl = wv(kid(pPr, 'outlineLvl'));
    let level = null; const m = name.match(/^heading (\d)$/); if (m) level = +m[1]; else if (outl != null && name.startsWith('heading')) level = +outl + 1;
    styles[id] = { name, level, basedOn: wv(kid(s, 'basedOn')), toc: /^toc \d/.test(name) };
  }

  // --- numeração (listas)
  const abstract = {}, nums = {};
  if (numDoc) {
    for (const an of Array.from(numDoc.getElementsByTagNameNS(W, 'abstractNum'))) {
      const lv = {}; for (const l of kids(an, 'lvl')) lv[wv(l, 'ilvl')] = wv(kid(l, 'numFmt')) || 'bullet';
      abstract[wv(an, 'abstractNumId')] = lv;
    }
    for (const n of Array.from(numDoc.getElementsByTagNameNS(W, 'num'))) nums[wv(n, 'numId')] = abstract[wv(kid(n, 'abstractNumId'))] || {};
  }

  const stats = { paragraphs: 0, tables: 0, shadedCells: 0, coloredRuns: 0, images: 0, links: 0, lists: 0, mergedCells: 0, skippedToc: 0, unsupported: {} };
  const note = (k) => { stats.unsupported[k] = (stats.unsupported[k] || 0) + 1; };

  // ---------- runs
  async function runsHtml(p) {
    let out = '';
    for (let n = p.firstChild; n; n = n.nextSibling) {
      if (n.nodeType !== 1) continue;
      const ln = n.localName;
      if (n.namespaceURI === W && ln === 'r') out += await runHtml(n);
      else if (n.namespaceURI === W && ln === 'hyperlink') {
        const rid = n.getAttributeNS(R, 'id') || n.getAttribute('r:id'); const inner = await runsHtml(n);
        if (rid && rels[rid]) { stats.links++; out += `<a href="${esc(rels[rid].target)}">${inner}</a>`; } else out += inner; // âncoras internas (sumário) viram texto
      } else if (n.namespaceURI === W && (ln === 'ins' || ln === 'smartTag' || ln === 'fldSimple' || ln === 'sdt' || ln === 'sdtContent')) out += await runsHtml(n);
      else if (ln === 'AlternateContent') note('formas/caixas de texto');
    }
    return out;
  }
  async function runHtml(r) {
    const rPr = kid(r, 'rPr');
    if (rPr && onOff(kid(rPr, 'vanish'))) return '';
    let text = '';
    for (const c of kids(r)) {
      const ln = c.localName;
      if (ln === 't') text += esc(c.textContent);
      else if (ln === 'tab') text += '&emsp;';
      else if (ln === 'br') text += wv(c, 'type') === 'page' ? '' : '<br>';
      else if (ln === 'drawing') text += await drawingHtml(c);
      else if (ln === 'sym') { note('símbolos de fonte (Wingdings etc.)'); }
      else if (ln === 'instrText' || ln === 'fldChar') {}
      else if (ln === 'pict' || ln === 'object') note('objetos antigos (VML/OLE)');
      else if (ln === 'footnoteReference') note('notas de rodapé');
    }
    if (!text) return '';
    if (!rPr) return text;
    const css = [];
    const color = hex(wv(kid(rPr, 'color'))); if (color && color !== '#000000') { css.push('color:' + color); stats.coloredRuns++; }
    const sz = wv(kid(rPr, 'sz')); if (sz && +sz !== 21) css.push('font-size:' + (+sz / 2) + 'pt');
    const shd = hex(wv(kid(rPr, 'shd'), 'fill')); if (shd) css.push('background:' + shd);
    const hl = wv(kid(rPr, 'highlight')); if (hl && hl !== 'none') css.push('background:' + hl);
    if (onOff(kid(rPr, 'caps'))) css.push('text-transform:uppercase');
    if (onOff(kid(rPr, 'smallCaps'))) css.push('font-variant:small-caps');
    let h = css.length ? `<span style="${css.join(';')}">${text}</span>` : text;
    if (onOff(kid(rPr, 'b'))) h = `<strong>${h}</strong>`;
    if (onOff(kid(rPr, 'i'))) h = `<em>${h}</em>`;
    const u = kid(rPr, 'u'); if (u && wv(u) !== 'none') h = `<u>${h}</u>`;
    if (onOff(kid(rPr, 'strike'))) h = `<s>${h}</s>`;
    const va = wv(kid(rPr, 'vertAlign')); if (va === 'superscript') h = `<sup>${h}</sup>`; else if (va === 'subscript') h = `<sub>${h}</sub>`;
    return h;
  }
  async function drawingHtml(d) {
    const blip = d.getElementsByTagNameNS(A, 'blip')[0]; if (!blip) { note('desenhos sem imagem'); return ''; }
    const rid = blip.getAttributeNS(R, 'embed') || blip.getAttribute('r:embed'); const rel = rels[rid]; if (!rel) return '';
    const path = 'word/' + rel.target.replace(/^\/?word\//, '').replace(/^\.\//, '');
    const f = zip.file(path); if (!f) return '';
    const ext = (path.split('.').pop() || '').toLowerCase();
    if (ext === 'emf' || ext === 'wmf') note('imagens EMF/WMF (precisam conversão)');
    const extent = d.getElementsByTagNameNS(WP, 'extent')[0];
    const wpx = extent ? Math.round(+extent.getAttribute('cx') / 9525) : null;
    stats.images++;
    const bytes = await f.async('uint8array');
    const src = imageHandler ? await imageHandler(bytes, path, ext) : `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${Buffer.from(bytes).toString('base64')}`;
    return `<img src="${src}" alt=""${wpx ? ` style="max-width:100%;width:${wpx}px"` : ''}>`;
  }

  // ---------- parágrafos
  function pInfo(p) {
    const pPr = kid(p, 'pPr'); const sid = wv(kid(pPr, 'pStyle')) || 'Normal';
    let st = styles[sid], level = st && st.level; let s2 = st;
    while (!level && s2 && s2.basedOn) { s2 = styles[s2.basedOn]; level = s2 && s2.level; }
    const numPr = kid(pPr, 'numPr');
    const list = numPr ? { numId: wv(kid(numPr, 'numId')), ilvl: +(wv(kid(numPr, 'ilvl')) || 0) } : null;
    if (list && list.numId === '0') list.numId = null;
    return { pPr, sid, level: level || null, toc: !!(st && st.toc), list: list && list.numId ? list : null };
  }
  async function paraHtml(p, info) {
    stats.paragraphs++;
    const inner = await runsHtml(p);
    const css = [];
    const jc = wv(kid(info.pPr, 'jc')); if (jc === 'center') css.push('text-align:center'); else if (jc === 'right' || jc === 'end') css.push('text-align:right'); else if (jc === 'both') css.push('text-align:justify');
    const shd = hex(wv(kid(info.pPr, 'shd'), 'fill')); if (shd) css.push('background:' + shd);
    const tagLvl = info.level && info.level <= 4;
    if (!tagLvl) { // espaço antes/depois do parágrafo (Word: 0 quando não definido)
      const sp = kid(info.pPr, 'spacing'); const b = +(wv(sp, 'before') || 0), a = +(wv(sp, 'after') || 0);
      css.push(`margin:${+(b / 20).toFixed(1)}pt 0 ${+(a / 20).toFixed(1)}pt`);
      const ind = kid(info.pPr, 'ind'); const left = +(wv(ind, 'left') || wv(ind, 'start') || 0); if (left > 0) css.push(`margin-left:${Math.round(left / 15)}px`);
    }
    const st = css.length ? ` style="${css.join(';')}"` : '';
    const tag = info.level && info.level <= 4 ? 'h' + info.level : 'p';
    if (!inner.trim() && tag !== 'p') return '';
    return `<${tag}${st}>${inner || ''}</${tag}>`;
  }

  // ---------- tabelas
  const border = (b) => { if (!b) return null; const v = wv(b); if (!v || v === 'nil' || v === 'none') return 'none'; const sz = Math.max(1, Math.round((+wv(b, 'sz') || 4) / 8)); return `${sz}px solid ${hex(wv(b, 'color')) || '#000000'}`; };
  async function tableHtml(tbl) {
    stats.tables++;
    const tblPr = kid(tbl, 'tblPr'); const tb = kid(tblPr, 'tblBorders');
    const def = {}; for (const s of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']) def[s] = border(kid(tb, s));
    const grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map((g) => +wv(g, 'w') || 0); const gsum = grid.reduce((a, b) => a + b, 0) || 1;
    const hasBorders = !!tb; // sem bordas na tabela: só aparecem as definidas célula a célula (como no Word)
    const cm = kid(tblPr, 'tblCellMar'); const pad = (side, d) => Math.round((+(wv(kid(cm, side), 'w') ?? d) || d) / 15);
    const padCss = `padding:${pad('top', 0)}px ${pad('right', 108) || pad('end', 108)}px ${pad('bottom', 0)}px ${pad('left', 108) || pad('start', 108)}px`;
    const tw = kid(tblPr, 'tblW'); const twType = wv(tw, 'type'); const twVal = +wv(tw, 'w') || 0;
    const tjc = wv(kid(tblPr, 'jc'));
    const tcss = [];
    if (twType === 'dxa' && twVal) tcss.push(`width:${Math.round(twVal / 15)}px`); else if (twType === 'pct' && twVal) tcss.push(`width:${(twVal / 50).toFixed(0)}%`);
    if (tjc === 'center') tcss.push('margin-left:auto', 'margin-right:auto'); else if (tjc === 'right' || tjc === 'end') tcss.push('margin-left:auto', 'margin-right:0');
    const rows = kids(tbl, 'tr');
    // matriz para vMerge
    const cells = rows.map((tr) => { let col = 0; return kids(tr, 'tc').map((tc) => { const tcPr = kid(tc, 'tcPr'); const span = +(wv(kid(tcPr, 'gridSpan')) || 1); const vm = kid(tcPr, 'vMerge'); const c = { tc, tcPr, col, span, vm: vm ? (wv(vm) === 'restart' ? 'restart' : 'cont') : null, rowspan: 1 }; col += span; return c; }); });
    cells.forEach((row, ri) => row.forEach((c) => { if (c.vm === 'restart') { for (let k = ri + 1; k < cells.length; k++) { const d = cells[k].find((x) => x.col === c.col); if (d && d.vm === 'cont') { c.rowspan++; d.skip = true; } else break; } } }));
    let h = `<table${tcss.length ? ` style="${tcss.join(';')}"` : ''}><colgroup>${grid.map((g) => `<col style="width:${Math.max(20, Math.round(g / 15))}px">`).join('')}</colgroup><tbody>`;
    for (let ri = 0; ri < rows.length; ri++) {
      const isHead = onOff(kid(kid(rows[ri], 'trPr'), 'tblHeader'));
      h += '<tr>';
      for (const c of cells[ri]) {
        if (c.skip) continue;
        const css = [];
        const fill = hex(wv(kid(c.tcPr, 'shd'), 'fill')); if (fill) { css.push('background:' + fill); stats.shadedCells++; }
        const tcb = kid(c.tcPr, 'tcBorders');
        const first = c.col === 0, last = c.col + c.span >= grid.length, top = ri === 0, bottom = ri + c.rowspan >= rows.length;
        const bs = { top: border(kid(tcb, 'top')) || (top ? def.top : def.insideH), bottom: border(kid(tcb, 'bottom')) || (bottom ? def.bottom : def.insideH), left: border(kid(tcb, 'left')) || border(kid(tcb, 'start')) || (first ? def.left : def.insideV), right: border(kid(tcb, 'right')) || border(kid(tcb, 'end')) || (last ? def.right : def.insideV) };
        for (const [k, v] of Object.entries(bs)) css.push(`border-${k}:${v || (hasBorders ? '1px solid #000000' : 'none')}`);
        css.push(padCss);
        const va = wv(kid(c.tcPr, 'vAlign')); if (va === 'center') css.push('vertical-align:middle'); else if (va === 'bottom') css.push('vertical-align:bottom');
        if (c.span > 1 || c.rowspan > 1) stats.mergedCells++;
        const tag = isHead ? 'th' : 'td';
        const cw = grid.slice(c.col, c.col + c.span).map((g) => Math.max(20, Math.round(g / 15))).join(',');
        h += `<${tag}${cw ? ` colwidth="${cw}"` : ''}${c.span > 1 ? ` colspan="${c.span}"` : ''}${c.rowspan > 1 ? ` rowspan="${c.rowspan}"` : ''}${css.length ? ` style="${css.join(';')}"` : ''}>${(await blocksHtml(kids(c.tc))).html || '<p></p>'}</${tag}>`;
      }
      h += '</tr>';
    }
    return h + '</tbody></table>';
  }

  // ---------- blocos (com agrupamento de listas)
  async function blocksHtml(elements) {
    let html = ''; const stack = []; // {tag, ilvl}
    const closeTo = (lvl) => { while (stack.length && stack[stack.length - 1].ilvl >= lvl) html += `</li></${stack.pop().tag}>`; };
    for (const el of elements) {
      if (el.localName === 'p') {
        const info = pInfo(el);
        if (info.toc) { stats.skippedToc++; continue; }
        if (info.list) {
          const fmt = (nums[info.list.numId] || {})[String(info.list.ilvl)] || 'bullet';
          const tag = fmt === 'bullet' || fmt === 'none' ? 'ul' : 'ol';
          const top = stack[stack.length - 1];
          if (top && top.ilvl === info.list.ilvl && top.tag === tag) html += '</li><li>';
          else if (top && top.ilvl > info.list.ilvl) { closeTo(info.list.ilvl + 1); const t2 = stack[stack.length - 1]; if (t2 && t2.ilvl === info.list.ilvl) html += '</li><li>'; else { stack.push({ tag, ilvl: info.list.ilvl }); html += `<${tag}><li>`; } }
          else if (top && top.ilvl === info.list.ilvl) { closeTo(info.list.ilvl); stack.push({ tag, ilvl: info.list.ilvl }); html += `<${tag}><li>`; }
          else { stack.push({ tag, ilvl: info.list.ilvl }); html += `<${tag}${fmt === 'lowerLetter' ? ' type="a"' : ''}><li>`; stats.lists++; }
          html += await runsHtml(el); continue;
        }
        closeTo(0);
        html += await paraHtml(el, info);
      } else if (el.localName === 'tbl') { closeTo(0); html += await tableHtml(el); }
      else if (el.localName === 'sdt') { closeTo(0); html += (await blocksHtml(kids(kid(el, 'sdtContent')))).html; }
    }
    closeTo(0);
    return { html };
  }

  // ---------- divisão em partes e capítulos
  const body = kid(doc.documentElement, 'body');
  const els = kids(body).filter((e) => e.localName !== 'sectPr');
  const textOf = (e) => Array.from(e.getElementsByTagNameNS(W, 't')).map((t) => t.textContent).join('').trim();
  const h1In = (e) => {
    const ps = e.localName === 'p' ? [e] : Array.from(e.getElementsByTagNameNS(W, 'p'));
    for (const p of ps) { const i = pInfo(p); if (i.level === 1 && !i.toc && textOf(p)) return textOf(p); }
    return null;
  };
  const h2Of = (e) => { if (e.localName !== 'p') return null; const i = pInfo(e); return i.level === 2 && !i.toc && textOf(e) ? textOf(e) : null; };
  // 1) corta o documento em pedaços a cada Título 1 e Título 2 (cada pedaço é convertido uma vez só)
  const segs = []; let seg = { type: 'start', title: 'Abertura', els: [] }; segs.push(seg);
  let pendingSection = null; let hasSectionMarks = false;
  for (const el of els) {
    const t = el.localName === 'p' ? textOf(el) : null;
    if (el.localName === 'p' && /^SE[ÇC][ÃA]O\s+\S+$/i.test(t || '')) { pendingSection = t; hasSectionMarks = true; continue; }
    const h1 = h1In(el);
    if (h1) {
      if (pendingSection && el.localName === 'p') { seg = { type: 'sec', label: pendingSection, title: h1, els: [] }; segs.push(seg); pendingSection = null; continue; }
      pendingSection = null; seg = { type: 'h1', title: h1, els: [el] }; segs.push(seg); continue;
    }
    const h2 = h2Of(el);
    if (h2) { seg = { type: 'h2', title: h2, els: [el] }; segs.push(seg); continue; }
    seg.els.push(el);
  }
  for (const sg of segs) sg.html = (await blocksHtml(sg.els)).html;
  const hasText = (sg) => sg.els.some((e) => textOf(e) || e.localName === 'tbl' || e.getElementsByTagNameNS(W, 'drawing').length);
  const shift = (h) => h.replace(/<(\/?)h([3-6])(?=[\s>])/g, (m, sl, n) => `<${sl}h${n - 1}`);
  // 2a) modo "Título 1": cada Título 1 é um capítulo (Título 2 fica dentro dele)
  const byH1 = []; let c1 = null;
  for (const sg of segs) {
    if (sg.type === 'start') { c1 = { kind: 'chapter', title: 'Abertura', html: sg.html, keep: hasText(sg) }; byH1.push(c1); }
    else if (sg.type === 'sec') { byH1.push({ kind: 'part', label: sg.label, title: sg.title, html: sg.html }); c1 = null; }
    else if (sg.type === 'h1') { c1 = { kind: 'chapter', title: sg.title, html: sg.html }; byH1.push(c1); }
    else { if (!c1) { c1 = { kind: 'chapter', title: sg.title, html: '' }; byH1.push(c1); } c1.html += sg.html; }
  }
  // 2b) modo "Título 2": cada Título 1 vira seção e cada Título 2 vira capítulo
  const byH2 = [];
  for (const sg of segs) {
    if (sg.type === 'start') byH2.push({ kind: 'chapter', title: 'Abertura', html: sg.html, keep: hasText(sg) });
    else if (sg.type === 'sec' || sg.type === 'h1') {
      byH2.push({ kind: 'part', label: sg.label || null, title: sg.title, html: '' });
      const intro = sg.html.replace(/^\s*<h1[^>]*>[\s\S]*?<\/h1>/, '');
      if (hasText({ els: sg.els.filter((e) => h1In(e) !== sg.title) })) {
        const plain = intro.replace(/<[^>]+>/g, '').trim();
        if (plain.length < 1200 && !/<(table|img)/.test(intro)) byH2[byH2.length - 1].html = intro; // texto curto: abre a seção
        else byH2.push({ kind: 'chapter', title: 'Introdução', html: shift(intro) });
      }
    } else byH2.push({ kind: 'chapter', title: sg.title, html: shift(sg.html.replace(/^\s*<h2([^>]*)>/, '<h1$1>').replace(/^(\s*<h1[^>]*>[\s\S]*?<\/)h2>/, '$1h1>')) });
  }
  const clean = (list) => list.filter((it) => !(it.title === 'Abertura' && it.keep === false)).map(({ keep, ...it }) => it);
  // 3) escolha automática: com marcas "SEÇÃO X" (como no manual) ou poucos Título 2, fica Título 1;
  //    se quase todo Título 1 tem vários Título 2 dentro (partes com capítulos), sugere Título 2
  const nH1 = segs.filter((x) => x.type === 'h1').length, nSec = segs.filter((x) => x.type === 'sec').length, nH2 = segs.filter((x) => x.type === 'h2').length;
  let withH2 = 0; { let cnt = -1; for (const sg of segs) { if (sg.type === 'h1' || sg.type === 'sec') { if (cnt >= 2) withH2++; cnt = 0; } else if (sg.type === 'h2' && cnt >= 0) cnt++; } if (cnt >= 2) withH2++; }
  const groups = nH1 + nSec;
  const suggested = !hasSectionMarks && groups >= 1 && nH2 >= 2 * groups && withH2 >= Math.max(1, Math.ceil(groups * 0.6)) ? 'h2' : 'h1';
  const splits = { h1: clean(byH1), h2: nH2 ? clean(byH2) : null };
  const out = splits[suggested];
  // configuração de página e fonte do Word (para a prévia ficar igual ao documento original)
  let page = null;
  try {
    const sects = Array.from(doc.getElementsByTagNameNS(W, 'sectPr')); const sp = sects[sects.length - 1];
    const sz = kid(sp, 'pgSz'), mg = kid(sp, 'pgMar'); const tw = (v, d) => Math.round(((+v || d) / 1440) * 25.4 * 10) / 10;
    const dflt = stylesDoc && stylesDoc.getElementsByTagNameNS(W, 'rPrDefault')[0];
    const fonts = dflt && dflt.getElementsByTagNameNS(W, 'rFonts')[0]; const fsz = dflt && dflt.getElementsByTagNameNS(W, 'sz')[0];
    page = { w: tw(wv(sz, 'w'), 11906), h: tw(wv(sz, 'h'), 16838), margins: { top: tw(wv(mg, 'top'), 1134), right: tw(wv(mg, 'right'), 1134), bottom: tw(wv(mg, 'bottom'), 1134), left: tw(wv(mg, 'left'), 1134) },
      font: fonts ? (fonts.getAttributeNS(W, 'ascii') || fonts.getAttribute('w:ascii')) : null, size: fsz ? (+(fsz.getAttributeNS(W, 'val') || fsz.getAttribute('w:val')) / 2) : null };
  } catch {}
  let title = null; try { const core = await read('docProps/core.xml'); title = core?.getElementsByTagName('dc:title')[0]?.textContent?.trim() || null; } catch {}
  return { items: out, splits, split: suggested, stats, title, page };
}
