import { useEffect, useMemo, useState } from 'react';
import { api, Link, navigate, toast, when, usePath } from '../lib/api.jsx';
import { Icon, Spinner } from '../components/ui.jsx';
import { UserMenu } from '../components/Header.jsx';
import { htmlDiff } from '../lib/htmldiff.js';
import { fontCss } from '../lib/book.js';
import '../editor/editor.css';

const KIND = { auto: 'Edição', save: 'Versão salva', import: 'Importação', restore: 'Restauração', create: 'Criação' };

export default function History({ bookId, nodeId }) {
  const path = usePath();
  const [book, setBook] = useState(null); const [node, setNode] = useState(null); const [vs, setVs] = useState(null);
  const [sel, setSel] = useState(null); const [ver, setVer] = useState(null); const [mode, setMode] = useState('diff');
  const [cmp, setCmp] = useState(() => new URLSearchParams(location.search).get('cmp') === 'prev' ? 'prev' : 'current'); const [prev, setPrev] = useState(null);
  const load = async () => {
    const [b, n, v] = await Promise.all([api.get(`/api/books/${bookId}`), api.get(`/api/nodes/${nodeId}`), api.get(`/api/nodes/${nodeId}/versions`)]);
    setBook(b); setNode(n); setVs(v);
    const q = new URLSearchParams(location.search).get('v'); setSel(q ? +q : v[1]?.id || v[0]?.id);
  };
  useEffect(() => { load().catch((e) => toast(e.message, 'bad')); }, [bookId, nodeId]);
  useEffect(() => { if (sel) api.get(`/api/versions/${sel}`).then(setVer); }, [sel]);
  useEffect(() => { setPrev(null); if (!vs || !sel) return; const i = vs.findIndex((v) => v.id === sel); const p = vs[i + 1]; if (p) api.get(`/api/versions/${p.id}`).then(setPrev); }, [vs, sel]);
  const diff = useMemo(() => {
    if (!ver || !node || mode !== 'diff') return null;
    if (cmp === 'prev') return prev ? htmlDiff(prev.content, ver.content) : { html: ver.content, added: 0, removed: 0 };
    return htmlDiff(ver.content, node.content);
  }, [ver, node, mode, cmp, prev]);
  if (!vs || !node || !book) return <Spinner />;
  const cur = vs[0]; const isCur = cmp === 'current' && ver && cur && ver.id === cur.id;
  const restore = async () => { if (!window.confirm('Trazer esta versão de volta como a versão atual? A versão atual continua guardada no histórico.')) return; try { await api.post(`/api/versions/${ver.id}/restore`); toast('Versão restaurada'); navigate(`/livro/${bookId}/capitulo/${nodeId}`); } catch (e) { toast(e.message, 'bad'); } };
  const del = async () => { if (!window.confirm('Apagar esta versão do histórico? Isto não pode ser desfeito.')) return; try { await api.del(`/api/versions/${ver.id}`); toast('Versão apagada'); await load(); } catch (e) { toast(e.message, 'bad'); } };
  const s = book.settings;
  return (
    <div className="ed-shell">
      <header className="topbar">
        <Link to={`/livro/${bookId}/capitulo/${nodeId}`} className="btn ghost"><Icon name="back" /> Voltar ao editor</Link>
        <span className="divider" />
        <div className="grow" style={{ minWidth: 0 }}><div className="small muted">{book.title}</div><div className="title">Histórico · {node.title}</div></div>
        <UserMenu />
      </header>
      <div className="ed-body">
        <aside className="ed-side" style={{ width: 320 }}>
          <div className="panel-title" style={{ padding: '16px 16px 8px' }}>{vs.length} versões salvas</div>
          <div className="scroll">
            {vs.map((v, i) => (
              <div key={v.id} className={`ver ${i === 0 ? 'cur' : ''}`} style={{ background: v.id === sel ? 'var(--white)' : undefined, boxShadow: v.id === sel ? 'inset 3px 0 0 var(--accent)' : undefined }} onClick={() => setSel(v.id)}>
                <span className="dot" />
                <div className="grow"><div className="row" style={{ justifyContent: 'space-between' }}><b style={{ fontSize: 13.5, fontWeight: 600 }}>{i === 0 ? 'Atual' : v.label || KIND[v.kind]}</b><span className="muted small">{when(v.updated_at || v.created_at)}</span></div>
                  <div className="small" style={{ color: 'var(--ink-2)' }}>{v.author}</div>
                  {v.label && i === 0 && <div className="muted small">{v.label}</div>}
                  <div className="muted small">{KIND[v.kind]} · {v.word_count.toLocaleString('pt-BR')} palavras</div></div>
              </div>
            ))}
          </div>
        </aside>
        <main className="ed-main">
          <div className="toolbar" style={{ gap: 10, padding: '10px 16px' }}>
            <div className="seg"><button className={cmp === 'prev' ? 'on' : ''} onClick={() => setCmp('prev')}>O que esta versão mudou</button><button className={cmp === 'current' ? 'on' : ''} onClick={() => setCmp('current')}>Comparar com a atual</button></div>
            {ver && <span style={{ fontSize: 14 }}>{cmp === 'prev' ? <><b>{ver.author}</b> · {when(ver.updated_at || ver.created_at)}{!prev && vs.findIndex((v) => v.id === sel) === vs.length - 1 ? ' · primeira versão' : ''}</> : isCur ? <>Versão <b>atual</b></> : <>Versão de <b>{when(ver.created_at)}</b> ({ver.author}) × <b>atual</b></>}</span>}
            {!isCur && <div className="seg"><button className={mode === 'diff' ? 'on' : ''} onClick={() => setMode('diff')}>Diferenças</button><button className={mode === 'only' ? 'on' : ''} onClick={() => setMode('only')}>Só esta versão</button></div>}
            {diff && !diff.tooBig && <span className="row small"><span style={{ background: '#D9F0E1', color: '#145A32', padding: '1px 6px', borderRadius: 3 }}>+{diff.added} incluídas</span><span style={{ background: '#FBE0DC', color: '#8E2B1E', padding: '1px 6px', borderRadius: 3, textDecoration: 'line-through' }}>−{diff.removed} removidas</span></span>}
            <span className="spacer" />
            {ver && ver.id !== vs[0]?.id && node.canEdit && <button className="btn primary sm" onClick={restore}><Icon name="restore" size={15} /> Restaurar como atual</button>}
            {ver && ver.id !== vs[0]?.id && book.canManage && <button className="btn danger sm" onClick={del}><Icon name="trash" size={15} /> Apagar versão</button>}
          </div>
          <div className="ed-canvas">
            <div className="ed-page" style={{ '--book-font': fontCss(s.font), '--book-size': `${s.fontSize || 11}pt`, '--book-lh': s.lineHeight || 1.45 }}>
              {!ver ? <span className="spin" /> : <>
                <h1 className="serif" style={{ fontSize: 28, marginBottom: 16, color: '#1F3A5F', fontFamily: 'var(--book-font)' }}>{ver.title}</h1>
                <div className="book-content diffview" dangerouslySetInnerHTML={{ __html: isCur || mode === 'only' ? ver.content : diff.html }} />
              </>}
            </div>
          </div>
        </main>
      </div>
      <style>{`.diffview ins{background:#D9F0E1;color:#145A32;text-decoration:none;border-radius:2px}.diffview del{background:#FBE0DC;color:#8E2B1E;border-radius:2px}`}</style>
    </div>
  );
}
