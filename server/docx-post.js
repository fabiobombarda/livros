// Pós-processamento do HTML importado (no servidor): dados do capítulo e larguras de coluna.
import { parseHTML } from 'linkedom';

const CODE_RE = /^[A-ZÀ-Ú]{2,}(?:-[A-ZÀ-Ú0-9]{2,})+-?\d*$/;
const elKids = (el) => [...el.children];
function frag(html) { const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`); return document.body; }

export function extractMeta(item) {
  if (item.kind !== 'chapter') return { ...item, meta: {} };
  if (item.title === 'Abertura') return { ...item, meta: { hide_title: true } };
  const body = frag(item.html); const meta = {};
  const first = elKids(body).slice(0, 3).find((el) => el.tagName === 'TABLE');
  if (first) {
    const rows = first.querySelectorAll('tr');
    const cells = rows.length === 1 ? [...rows[0].children].filter((c) => /^T[DH]$/.test(c.tagName)) : [];
    if (cells.length === 2 && CODE_RE.test(cells[0].textContent.trim()) && cells[1].textContent.trim()) { meta.code = cells[0].textContent.trim(); first.remove(); }
  }
  const h = elKids(body).slice(0, 2).find((el) => el.tagName === 'H1' && el.textContent.trim() === item.title.trim()); if (h) h.remove();
  const line = elKids(body).slice(0, 4).find((el) => el.tagName === 'P' && /Vers[ãa]o\s*[\d.]+/.test(el.textContent) && el.textContent.includes('·'));
  if (line) {
    for (const part of line.textContent.replace(/\s+/g, ' ').trim().split('·').map((x) => x.trim())) {
      let m;
      if ((m = part.match(/^Vers[ãa]o\s+(.+)$/i))) meta.version = m[1];
      else if ((m = part.match(/^Elabora[çc][ãa]o:\s*(.+)$/i))) meta.elaborated = m[1];
      else if ((m = part.match(/^Pr[óo]xima revis[ãa]o:\s*(.+)$/i))) meta.next_review = m[1];
      else if ((m = part.match(/^Autor(?:es|a|as)?:\s*(.+)$/i))) meta.authors = m[1];
      else if ((m = part.match(/^Revisor(?:es|a|as)?:\s*(.+)$/i))) meta.reviewers = m[1];
    }
    if (meta.version) line.remove();
  }
  while (body.firstElementChild && body.firstElementChild.tagName === 'P' && !body.firstElementChild.textContent.trim() && !body.firstElementChild.querySelector('img')) body.firstElementChild.remove();
  return { ...item, html: body.innerHTML, meta };
}

// Larguras em px por célula (o editor usa "colwidth"); remove o colgroup.
export function addColWidths(html) {
  if (/colwidth="/.test(html)) return html; // o importador já definiu as larguras (px, como no Word)
  const body = frag(html); const TOTAL = 640;
  for (const t of body.querySelectorAll('table')) {
    const cg = elKids(t).find((c) => c.tagName === 'COLGROUP');
    const cols = cg ? elKids(cg).map((c) => parseFloat((c.getAttribute('style') || '').replace(/.*width:\s*/, '')) || 0) : [];
    const tbody = elKids(t).find((c) => c.tagName === 'TBODY');
    if (cols.length && tbody) for (const tr of elKids(tbody)) {
      let ci = 0;
      for (const td of elKids(tr)) { const span = +td.getAttribute('colspan') || 1; const ws = cols.slice(ci, ci + span); if (ws.length) td.setAttribute('colwidth', ws.map((w) => Math.max(30, Math.round(TOTAL * w / 100))).join(',')); ci += span; }
    }
    cg?.remove();
  }
  return body.innerHTML;
}
