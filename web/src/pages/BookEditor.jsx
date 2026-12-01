import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, navigate, toast, Link, ROLE } from '../lib/api.jsx';
import { useMe } from '../App.jsx';
import { Icon, Avatar, Brand, Modal, Spinner } from '../components/ui.jsx';
import { UserMenu } from '../components/Header.jsx';
import ImportDialog from '../components/ImportDialog.jsx';
import ChapterPane from '../editor/ChapterPane.jsx';
import '../editor/editor.css';

// Tempo real: presença e alterações do livro.
function useBookEvents(bookId, handlers) {
  const ref = useRef(handlers); ref.current = handlers;
  useEffect(() => {
    let es, closed = false, retry;
    const open = () => {
      es = new EventSource(`/api/books/${bookId}/events`);
      for (const t of ['presence', 'node', 'outline', 'book', 'notes']) es.addEventListener(t, (e) => ref.current[t]?.(JSON.parse(e.data)));
      es.onerror = () => { es.close(); if (!closed) retry = setTimeout(open, 3000); };
    };
    open();
    return () => { closed = true; clearTimeout(retry); es?.close(); };
  }, [bookId]);
}

export default function BookEditor({ bookId, nodeId }) {
  const { me } = useMe();
  const [book, setBook] = useState(null);
  const [err, setErr] = useState(null);
  const [presence, setPresence] = useState([]);
  const [sideTab, setSideTab] = useState('caps');
  const [collapsed, setCollapsed] = useState({});
  const [dlg, setDlg] = useState(null);
  const [q, setQ] = useState(''); const [results, setResults] = useState(null);
  const [showSide, setShowSide] = useState(window.innerWidth > 860);
  const [drag, setDrag] = useState(null); const [dropOn, setDropOn] = useState(null);
  const [liveHeadings, setLiveHeadings] = useState(null);
  const paneRef = useRef();

  const load = useCallback(() => api.get(`/api/books/${bookId}`).then(setBook).catch((e) => setErr(e)), [bookId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (book && !nodeId) { const first = book.nodes.find((n) => n.kind === 'chapter'); if (first) navigate(`/livro/${bookId}/capitulo/${first.id}`, { replace: true }); }
  }, [book, nodeId, bookId]);
  useEffect(() => { api.post(`/api/books/${bookId}/focus`, { nodeId: nodeId || null }).then(setPresence).catch(() => {}); }, [bookId, nodeId]);

  useBookEvents(bookId, {
    presence: setPresence,
    outline: () => load(), book: () => load(),
    node: (d) => { setBook((b) => b && ({ ...b, nodes: b.nodes.map((n) => (n.id === d.id ? { ...n, title: d.title, rev: d.rev } : n)) })); paneRef.current?.remoteUpdate(d); },
    notes: (d) => paneRef.current?.notesChanged(d),
  });

  const tree = useMemo(() => {
    if (!book) return [];
    const out = []; let cur = null;
    for (const n of book.nodes) {
      if (n.kind === 'part') { cur = { part: n, items: [] }; out.push(cur); }
      else if (n.parent_id && cur && cur.part.id === n.parent_id) cur.items.push(n);
      else { if (!cur || cur.part) { cur = { part: null, items: [] }; out.push(cur); } cur.items.push(n); }
    }
    return out;
  }, [book]);
  const online = useMemo(() => new Set(presence.map((p) => p.id)), [presence]);
  const where = useMemo(() => { const m = {}; for (const p of presence) if (p.nodeId && p.id !== me.id) (m[p.nodeId] ||= []).push(p); return m; }, [presence, me.id]);

  useEffect(() => { if (q.trim().length < 2) { setResults(null); return; } const t = setTimeout(() => api.get(`/api/books/${bookId}/search?q=${encodeURIComponent(q)}`).then(setResults), 300); return () => clearTimeout(t); }, [q, bookId]);

  if (err) return <div className="empty"><h2>Não foi possível abrir este livro</h2><p>{err.message}</p><Link to="/">Voltar à biblioteca</Link></div>;
  if (!book) return <Spinner />;
  const node = book.nodes.find((n) => n.id === nodeId);
  const canStructure = book.canManage || book.role === 'editor_all';
  const people = [book.owner, ...book.members.filter((m) => m.id !== book.owner.id)];

  const go = (id) => { if (window.innerWidth <= 860) setShowSide(false); navigate(`/livro/${bookId}/capitulo/${id}`); };
  const addNode = async (kind, parent_id = null) => {
    const title = window.prompt(kind === 'part' ? 'Nome da nova seção:' : 'Título do novo capítulo:'); if (!title) return;
    try { const after = node?.id && kind === 'chapter' ? node.id : null; const n = await api.post(`/api/books/${bookId}/nodes`, { kind, title, parent_id: kind === 'chapter' ? (parent_id ?? node?.parent_id ?? null) : null, after }); await load(); if (kind === 'chapter') go(n.id); }
    catch (e) { toast(e.message, 'bad'); }
  };
  const doDrop = async (target) => {
    if (!drag || drag === target.id) return;
    const list = book.nodes.filter((n) => n.id !== drag); const moving = book.nodes.find((n) => n.id === drag);
    const idx = list.findIndex((n) => n.id === target.id);
    const parent = target.kind === 'part' ? target.id : target.parent_id;
    list.splice(idx + 1, 0, { ...moving, parent_id: moving.kind === 'part' ? null : parent });
    setDrag(null); setDropOn(null);
    try { await api.put(`/api/books/${bookId}/order`, { order: list.map((n) => ({ id: n.id, parent_id: n.parent_id })) }); load(); } catch (e) { toast(e.message, 'bad'); }
  };
  const dragProps = (n) => (book.canManage ? {
    draggable: true, onDragStart: () => setDrag(n.id), onDragEnd: () => { setDrag(null); setDropOn(null); },
    onDragOver: (e) => { if (drag) { e.preventDefault(); setDropOn(n.id); } }, onDrop: (e) => { e.preventDefault(); doDrop(n); },
  } : {});

  const ChapterBtn = ({ n }) => (
    <button className={`tree-ch ${n.id === nodeId ? 'on' : ''} ${dropOn === n.id ? 'drop' : ''}`} onClick={() => go(n.id)} {...dragProps(n)} title={n.canEdit ? 'Você pode editar' : 'Somente leitura'}>
      <span className="grow">{n.meta?.code && <span className="code">{n.meta.code}</span>}{n.title}</span>
      {where[n.id] && <span className="who">{where[n.id].slice(0, 2).map((p) => <Avatar key={p.id} user={p} title={`${p.name} ${p.editing ? 'está editando' : 'está lendo'}`} />)}</span>}
      {n.canEdit ? <Icon name="pen" size={14} className="ic edit" /> : <Icon name="lock" size={14} className="ic" />}
    </button>
  );

  return (
    <div className="ed-shell">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setShowSide(!showSide)} aria-label="Mostrar capítulos"><Icon name="menu" /></button>
        <Link to="/" aria-label="Biblioteca" className="hide-sm"><Brand sub={false} /></Link>
        <span className="divider hide-sm" />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="small muted hide-sm" style={{ lineHeight: 1 }}>{ROLE[book.role]}</div>
          <div className="title">{book.title}</div>
        </div>
        <div className="avatars hide-sm" aria-label="Participantes">
          {people.slice(0, 6).map((p) => <Avatar key={p.id} user={p} online={online.has(p.id)} title={`${p.name}${online.has(p.id) ? ' — online' : ''}`} />)}
          {people.length > 6 && <span className="avatar" style={{ background: 'var(--line-2)', color: 'var(--ink-2)' }}>+{people.length - 6}</span>}
        </div>
        {book.canManage && <Link to={`/livro/${bookId}/previa`} className="btn"><Icon name="eye" /> <span className="hide-sm">Ver o livro</span></Link>}
        <UserMenu />
      </header>
      <div className="ed-body">
        <nav className={`ed-side ${showSide ? '' : 'hidden'}`} aria-label="Capítulos" style={showSide ? null : { display: 'none' }}>
          <div className="tabs">
            <button className={sideTab === 'caps' ? 'on' : ''} onClick={() => setSideTab('caps')}>Capítulos</button>
            <button className={sideTab === 'toc' ? 'on' : ''} onClick={() => setSideTab('toc')}>Sumário</button>
            <button className={sideTab === 'busca' ? 'on' : ''} onClick={() => setSideTab('busca')} aria-label="Buscar"><Icon name="search" size={15} /></button>
          </div>
          <div className="scroll">
            {sideTab === 'caps' && (
              <div style={{ paddingBottom: 12 }}>
                {canStructure && <div className="row" style={{ padding: '10px 12px 0', gap: 6 }}><button className="btn sm grow" onClick={() => addNode('chapter')}><Icon name="plus" size={15} /> Capítulo</button><button className="btn sm grow" onClick={() => addNode('part')}><Icon name="plus" size={15} /> Seção</button></div>}
                {tree.map((g, gi) => (
                  <div key={g.part?.id || `g${gi}`}>
                    {g.part && (
                      <div className={`tree-part ${dropOn === g.part.id ? 'drop' : ''}`} onClick={() => setCollapsed({ ...collapsed, [g.part.id]: !collapsed[g.part.id] })} {...dragProps(g.part)}>
                        <Icon name={collapsed[g.part.id] ? 'right' : 'down'} size={13} />
                        <span className="t">{g.part.label ? `${g.part.label} · ` : ''}{g.part.title}</span>
                        <span className="muted" style={{ fontWeight: 500 }}>{g.items.length}</span>
                      </div>
                    )}
                    {!collapsed[g.part?.id] && g.items.map((n) => <ChapterBtn key={n.id} n={n} />)}
                  </div>
                ))}
                {!book.nodes.length && <div className="empty small">Livro vazio. {canStructure ? 'Crie o primeiro capítulo ou importe do Word.' : ''}</div>}
              </div>
            )}
            {sideTab === 'toc' && (
              <div style={{ padding: '6px 6px 16px' }}>
                <p className="muted small" style={{ padding: '6px 10px', margin: 0 }}>Atualizado enquanto o livro é escrito. Os números de página aparecem na prévia.</p>
                {book.nodes.map((n) => n.kind === 'part'
                  ? <div key={n.id} className="toc-row part">{n.label ? `${n.label} · ` : ''}{n.title}</div>
                  : (
                    <div key={n.id}>
                      <a className={`toc-row toc-l1 ${n.id === nodeId ? 'cur' : ''}`} onClick={() => go(n.id)}>{n.title}</a>
                      {(n.id === nodeId && liveHeadings ? liveHeadings : n.headings).filter((h) => h.level <= (book.settings.tocDepth || 2)).map((h, i) => (
                        <a key={i} className={`toc-row h${h.level}`} onClick={() => { if (n.id === nodeId) paneRef.current?.scrollToHeading(i, h.text); else go(n.id); }}>{h.text}</a>
                      ))}
                    </div>
                  ))}
              </div>
            )}
            {sideTab === 'busca' && (
              <div style={{ padding: 12 }} className="col">
                <input className="input" autoFocus placeholder="Buscar no livro…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar no livro" />
                {results && <div className="muted small">{results.length} resultado(s)</div>}
                {results?.map((r, i) => (
                  <button key={i} className="tree-ch" style={{ flexDirection: 'column', alignItems: 'flex-start', margin: 0, width: '100%' }} onClick={() => { go(r.nodeId); setTimeout(() => paneRef.current?.findText(q), 400); }}>
                    <b style={{ fontSize: 12.5 }}>{r.title}</b><span className="muted" style={{ fontSize: 12 }}>{r.excerpt}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="side-foot">
            {book.canManage && <button className="btn ghost sm" onClick={() => setDlg('import')}><Icon name="upload" size={16} /> Importar do Word (.docx)</button>}
            {book.canManage && <Link to={`/livro/${bookId}/pessoas`} className="btn ghost sm"><Icon name="users" size={16} /> Pessoas e permissões</Link>}
            {book.canManage && <Link to={`/livro/${bookId}/indice`} className="btn ghost sm"><Icon name="hash" size={16} /> Índice remissivo</Link>}
            {!book.canManage && <div className="muted small" style={{ padding: 8 }}>Você edita os capítulos com <Icon name="pen" size={12} style={{ color: 'var(--accent)', verticalAlign: -2 }} /> e lê os demais.</div>}
          </div>
        </nav>
        {node ? (
          <ChapterPane key={node.id} ref={paneRef} book={book} nodeId={node.id} me={me} presence={presence.filter((p) => p.nodeId === node.id && p.id !== me.id)} onHeadings={setLiveHeadings} onChanged={load} />
        ) : (
          <main className="ed-main" style={{ display: 'grid', placeItems: 'center' }}>
            <div className="empty"><h2 style={{ color: 'var(--ink)' }}>{book.nodes.length ? 'Escolha um capítulo' : 'Comece o livro'}</h2>
              {canStructure && !book.nodes.length && <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}><button className="btn primary" onClick={() => addNode('chapter')}><Icon name="plus" /> Novo capítulo</button>{book.canManage && <button className="btn" onClick={() => setDlg('import')}><Icon name="upload" /> Importar do Word</button>}</div>}
            </div>
          </main>
        )}
      </div>
      {dlg === 'import' && <ImportDialog book={book} onClose={() => setDlg(null)} onDone={() => { setDlg(null); load(); }} />}
    </div>
  );
}
