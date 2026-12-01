// Comparação entre duas versões em HTML: marca texto incluído (verde) e removido (vermelho), preservando tabelas.
import { diffArrays } from 'diff';

const tokenize = (html) => html.match(/<[^>]+>|[^<\s]+|\s+/g) || [];
const isTag = (t) => t.startsWith('<');

export function htmlDiff(oldHtml, newHtml) {
  const a = tokenize(oldHtml || ''), b = tokenize(newHtml || '');
  if (a.length * b.length > 4e8) return { html: newHtml, tooBig: true }; // capítulos gigantes: mostra só a versão nova
  const parts = diffArrays(a, b);
  let out = '', added = 0, removed = 0;
  for (const p of parts) {
    if (!p.added && !p.removed) { out += p.value.join(''); continue; }
    if (p.added) {
      let buf = '';
      for (const t of p.value) { if (isTag(t)) { if (buf) { out += `<ins>${buf}</ins>`; buf = ''; } out += t; } else { buf += t; if (t.trim()) added++; } }
      if (buf) out += `<ins>${buf}</ins>`;
    } else {
      const txt = p.value.filter((t) => !isTag(t)).join('');
      if (txt.trim()) { out += `<del>${txt}</del>`; removed += txt.trim().split(/\s+/).length; }
    }
  }
  return { html: out, added, removed };
}
