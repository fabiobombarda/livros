// Exportação do livro completo para Word (.docx). Só o organizador/administrador (checado em fullBook).
import HTMLtoDOCX from '@turbodocx/html-to-docx';
import fs from 'node:fs';
import path from 'node:path';
import { fullBook } from './service.js';
import { chapterHeader } from './render.js';
import { DATA_DIR, log } from './db.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
// Imagens internas viram data: para irem dentro do .docx
function inlineAssets(html) {
  return html.replace(/src="\/assets\/([\w.]+)"/g, (m, key) => {
    try { const ext = key.split('.').pop(); const b = fs.readFileSync(path.join(DATA_DIR, 'assets', key)); return `src="data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${b.toString('base64')}"`; } catch { return m; }
  });
}

export async function exportDocx(user, bookId) {
  const b = fullBook(user, bookId);
  const s = b.settings;
  let html = `<h1 style="text-align:center">${esc(b.title)}</h1>${b.subtitle ? `<p style="text-align:center">${esc(b.subtitle)}</p>` : ''}`;
  for (const n of b.nodes) {
    html += '<div class="page-break" style="page-break-after: always"></div>';
    if (n.kind === 'part') html += `<p style="text-align:center;color:#C2410C"><strong>${esc(n.label || '')}</strong></p><h1 style="text-align:center">${esc(n.title)}</h1>${n.content || ''}`;
    else html += chapterHeader(n, s, { forWord: true }) + (n.content || '');
  }
  html = inlineAssets(html).replace(/<h1/g, '<h1 style="font-size:16pt"');
  const buffer = await HTMLtoDOCX(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(b.title)}</title></head><body>${html}</body></html>`, null, {
    title: b.title, creator: 'Livros — Improbabilis Labs', lang: 'pt-BR', font: 'Calibri', fontSize: 21, table: { row: { cantSplit: true } }, pageNumber: true, footer: true,
    margins: { top: 1134, bottom: 1134, left: 1134, right: 1134 },
  }, `<p style="text-align:center;font-size:8pt;color:#6F6F6F">${esc(b.title)}</p>`);
  log(user.id, 'baixou o livro em Word', { bookId });
  return { buffer, filename: `${b.title.replace(/[\\/:*?"<>|]+/g, '-')}.docx` };
}
