import { useEffect, useMemo, useState } from 'react';
import { api, Link, toast } from '../lib/api.jsx';
import { Icon, Spinner, Modal } from '../components/ui.jsx';
import { AppHeader } from '../components/Header.jsx';

// Extrai termos de um capítulo de índice já existente (tabelas ou parágrafos, sem os números de página).
function termsFromHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'); const out = new Set();
  const clean = (t) => t.replace(/\s+/g, ' ').replace(/[\s.,;:–—-]*(cap\.?|p\.?|pág\.?)?\s*[\d\s,–—-]+$/i, '').replace(/^[•▪\-–—\s]+/, '').trim();
  const rows = doc.querySelectorAll('tr');
  if (rows.length > 5) rows.forEach((tr) => { const c = tr.querySelector('td,th'); const t = c && clean(c.textContent); if (t && t.length > 1 && t.length < 80 && !/^termo$/i.test(t) && !/^[A-Z]$/.test(t)) out.add(t); });
  else doc.querySelectorAll('p,li').forEach((p) => { const t = clean(p.textContent); if (t && t.length > 1 && t.length < 80 && !/^[A-Z]$/.test(t)) out.add(t); });
  return [...out];
}

export default function IndexTerms({ bookId }) {
  const [book, setBook] = useState(null); const [terms, setTerms] = useState(null); const [q, setQ] = useState(''); const [nt, setNt] = useState(''); const [imp, setImp] = useState(null);
  const load = () => Promise.all([api.get(`/api/books/${bookId}`), api.get(`/api/books/${bookId}/terms`)]).then(([b, t]) => { setBook(b); setTerms(t); }).catch((e) => toast(e.message, 'bad'));
  useEffect(() => { load(); }, [bookId]);
  const shown = useMemo(() => (terms || []).filter((t) => !q || t.term.toLowerCase().includes(q.toLowerCase())), [terms, q]);
  const saveOne = async (t) => { try { await api.put(`/api/books/${bookId}/terms`, { terms: [t] }); load(); } catch (e) { toast(e.message, 'bad'); } };
  if (!terms || !book) return <Spinner />;
  const idxCh = book.nodes.filter((n) => n.kind === 'chapter' && /índice|indice|remissivo/i.test(n.title));
  return (
    <div style={{ minHeight: '100%' }}>
      <AppHeader><Link to={`/livro/${bookId}`} className="btn ghost" style={{ color: 'var(--ink)' }}><Icon name="back" /> Voltar ao livro</Link></AppHeader>
      <main style={{ maxWidth: 980, margin: '0 auto', padding: '32px 24px 80px' }} className="col">
        <div><p className="upper" style={{ color: 'var(--accent)', margin: '0 0 8px' }}>{book.title}</p><h1 style={{ fontSize: 36 }}>Índice remissivo</h1>
          <p className="muted" style={{ margin: '8px 0 0', maxWidth: 680 }}>O índice é montado na prévia: a plataforma procura cada termo (e seus sinônimos) no livro e anota as páginas. Ele se atualiza sozinho conforme o livro é escrito.</p></div>
        <div className="card" style={{ padding: 16 }}>
          <div className="row wrap" style={{ gap: 10 }}>
            <input className="input" style={{ maxWidth: 320 }} placeholder="Novo termo…" value={nt} onChange={(e) => setNt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && nt.trim()) { saveOne({ term: nt.trim() }); setNt(''); } }} />
            <button className="btn primary" disabled={!nt.trim()} onClick={() => { saveOne({ term: nt.trim() }); setNt(''); }}><Icon name="plus" /> Adicionar</button>
            <span className="spacer" />
            <button className="btn" onClick={() => setImp({ nodeId: idxCh[0]?.id || '', list: null })}><Icon name="upload" /> Importar termos de um capítulo</button>
          </div>
        </div>
        <div className="row"><input className="input" style={{ maxWidth: 320 }} placeholder={`Filtrar ${terms.length} termos…`} value={q} onChange={(e) => setQ(e.target.value)} /><span className="muted small">Sinônimos separados por vírgula. “Ver” cria uma remissão (ex.: PAM → ver Pressão arterial média).</span></div>
        <div className="card" style={{ overflow: 'hidden' }}>
          <table className="tbl"><thead><tr><th>Termo</th><th>Sinônimos / variações</th><th style={{ width: 200 }}>Ver</th><th style={{ width: 110 }}>Indexar</th><th style={{ width: 50 }} /></tr></thead><tbody>
            {shown.slice(0, 400).map((t) => (
              <tr key={t.id}>
                <td style={{ fontWeight: 500 }}>{t.term}</td>
                <td><input className="input" style={{ height: 32 }} defaultValue={t.aliases.join(', ')} onBlur={(e) => { const a = e.target.value.split(',').map((x) => x.trim()).filter(Boolean); if (a.join() !== t.aliases.join()) saveOne({ ...t, aliases: a }); }} /></td>
                <td><input className="input" style={{ height: 32 }} defaultValue={t.see || ''} onBlur={(e) => { if ((e.target.value || null) !== (t.see || null)) saveOne({ ...t, see: e.target.value || null }); }} /></td>
                <td><select className="select" style={{ height: 32 }} value={t.mode} onChange={(e) => saveOne({ ...t, mode: e.target.value })}><option value="auto">Sim</option><option value="off">Não</option></select></td>
                <td><button className="icon-btn" aria-label={`Apagar ${t.term}`} onClick={async () => { await api.del(`/api/books/${bookId}/terms/${t.id}`); load(); }}><Icon name="trash" size={16} /></button></td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 30 }}>Nenhum termo. Adicione acima, selecione uma palavra no editor e clique em <Icon name="hash" size={13} />, ou importe do índice que já existe no livro.</td></tr>}
          </tbody></table>
          {shown.length > 400 && <div className="muted small" style={{ padding: 10 }}>Mostrando 400 de {shown.length}. Use o filtro.</div>}
        </div>
      </main>
      {imp && (
        <Modal onClose={() => setImp(null)} label="Importar termos">
          <h2>Importar termos</h2>
          <p className="muted" style={{ margin: 0 }}>Escolha o capítulo que já contém um índice remissivo (como o do Word). Os números de página antigos são descartados: a plataforma recalcula.</p>
          <select className="select" value={imp.nodeId} onChange={(e) => setImp({ nodeId: +e.target.value, list: null })}><option value="">Escolha…</option>{book.nodes.filter((n) => n.kind === 'chapter').map((n) => <option key={n.id} value={n.id}>{n.title}</option>)}</select>
          {imp.nodeId && !imp.list && <button className="btn" onClick={async () => { const n = await api.get(`/api/nodes/${imp.nodeId}`); setImp({ ...imp, list: termsFromHtml(n.content) }); }}>Ler termos</button>}
          {imp.list && <><div className="banner info">{imp.list.length} termos encontrados. Ex.: {imp.list.slice(0, 6).join(' · ')}…</div>
            <div className="row"><span className="spacer" /><button className="btn" onClick={() => setImp(null)}>Cancelar</button><button className="btn primary" onClick={async () => { await api.put(`/api/books/${bookId}/terms`, { terms: imp.list.map((term) => ({ term })) }); toast(`${imp.list.length} termos importados`); setImp(null); load(); }}>Importar</button></div></>}
        </Modal>
      )}
    </div>
  );
}
