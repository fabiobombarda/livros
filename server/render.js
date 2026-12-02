// Montagem do HTML de cada capítulo para prévia e exportação: faixa de código, título e linha de dados.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const META_LABELS = { version: 'Versão', elaborated: 'Elaboração', next_review: 'Próxima revisão', authors: 'Autores', editors: 'Editores', reviewers: 'Revisor' };
const fmtDate = (d) => { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : (d || ''); };

export function metaLine(meta = {}, settings) {
  const f = settings?.meta?.fields || Object.keys(META_LABELS);
  const parts = [];
  for (const k of f) {
    if (k === 'last_review') { const r = (meta.revisions || []).filter((x) => x.date || x.by).sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).pop(); if (r) parts.push(`Revisado${r.date ? ` em ${esc(fmtDate(r.date))}` : ''}${r.by ? ` por ${esc(r.by)}` : ''}`); continue; }
    const v = meta[k]; if (!v || typeof v !== 'string') continue;
    if (k === 'version') parts.push(`Versão ${esc(v)}`);
    else if (k === 'authors') parts.push(`${/\se\s|,/.test(v) ? 'Autores' : 'Autor'}: ${esc(v)}`);
    else if (k === 'editors') parts.push(`${/\se\s|,/.test(v) ? 'Editores' : 'Editor'}: ${esc(v)}`);
    else if (k === 'reviewers') parts.push(`${/\se\s|,/.test(v) ? 'Revisores' : 'Revisor'}: ${esc(v)}`);
    else parts.push(`${META_LABELS[k]}: ${esc(v)}`);
  }
  return parts.join(' · ');
}

export function chapterHeader(node, settings, { forWord = false } = {}) {
  const m = node.meta || {}; const s = settings || {};
  if (m.hide_title) return '';
  const showBand = s.meta?.band !== false && !m.hide_band;
  const showMeta = s.meta?.show !== false && !m.hide_meta;
  const colors = s.bandColors || { code: '#2E7D8C', title: '#1F3A5F' };
  let h = '';
  if (showBand && m.code) {
    h += `<table class="ch-band" style="width:100%;border-collapse:collapse"><tbody><tr>` +
      `<td style="background:${colors.code};color:#FFFFFF;width:22%;text-align:center;vertical-align:middle;padding:8px"><strong>${esc(m.code)}</strong></td>` +
      `<td style="background:${colors.title};color:#FFFFFF;vertical-align:middle;padding:8px 12px"><h1 class="ch-title" style="color:#FFFFFF;margin:0">${esc(node.title)}</h1></td></tr></tbody></table>`;
  } else {
    h += `<h1 class="ch-title">${esc(node.title)}</h1>`;
  }
  const line = showMeta ? metaLine(m, s) : '';
  if (line) h += `<p class="ch-meta" style="color:#6F6F6F;font-size:8pt"><em>${line}</em></p>`;
  return h;
}
