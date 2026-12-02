// Painel direito do capítulo: notas na margem, versões, dados do capítulo.
import { useEffect, useState } from 'react';
import { api, toast, when, navigate } from '../lib/api.jsx';
import { Icon, Avatar } from '../components/ui.jsx';
import { META_FIELDS, fmtDate } from '../lib/book.js';

export default function RightPanel({ book, node, me, tab, setTab, notesTick, editor, onFind, onSaveMeta, onClose, onChanged }) {
  return (
    <aside className="ed-right" aria-label="Notas, versões e dados">
      <div className="tabs">
        <button className={tab === 'notas' ? 'on' : ''} onClick={() => setTab('notas')}>Notas</button>
        <button className={tab === 'versoes' ? 'on' : ''} onClick={() => setTab('versoes')}>Versões</button>
        <button className={tab === 'dados' ? 'on' : ''} onClick={() => setTab('dados')}>Dados</button>
        <button style={{ flex: '0 0 40px' }} onClick={onClose} aria-label="Fechar painel"><Icon name="x" size={15} /></button>
      </div>
      <div className="scroll">
        {tab === 'notas' && <Notes node={node} me={me} book={book} tick={notesTick} editor={editor} onFind={onFind} />}
        {tab === 'versoes' && <Versions book={book} node={node} />}
        {tab === 'dados' && <Data book={book} node={node} onSaveMeta={onSaveMeta} onChanged={onChanged} />}
      </div>
    </aside>
  );
}

function Notes({ node, me, book, tick, editor, onFind }) {
  const [notes, setNotes] = useState(null); const [body, setBody] = useState(''); const [quote, setQuote] = useState(''); const [showDone, setShowDone] = useState(false);
  const load = () => api.get(`/api/nodes/${node.id}/notes`).then(setNotes).catch(() => {});
  useEffect(() => { load(); }, [node.id, tick]);
  useEffect(() => {
    if (!editor) return; const f = () => { const { from, to } = editor.state.selection; const t = editor.state.doc.textBetween(from, to, ' ').trim(); if (t) setQuote(t.slice(0, 300)); };
    editor.on('selectionUpdate', f); return () => editor.off('selectionUpdate', f);
  }, [editor]);
  const add = async () => { if (!body.trim()) return; try { await api.post(`/api/nodes/${node.id}/notes`, { body, quote: quote || null }); setBody(''); setQuote(''); load(); } catch (e) { toast(e.message, 'bad'); } };
  const open = notes?.filter((n) => !n.resolved) || []; const done = notes?.filter((n) => n.resolved) || [];
  const Card = ({ n }) => (
    <div className={`note-card ${n.resolved ? 'resolved' : 'open'}`}>
      <div className="row" style={{ gap: 8 }}><Avatar user={{ name: n.author, color: n.color }} /><b style={{ fontSize: 13 }}>{n.author}</b><span className="muted small grow">{when(n.created_at)}</span></div>
      {n.quote && <div className="q" onClick={() => onFind(n.quote)} title="Mostrar no texto">“{n.quote}”</div>}
      <div style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{n.body}</div>
      <div className="row" style={{ gap: 12, fontSize: 12.5 }}>
        {node.canEdit && <a href="#" onClick={async (e) => { e.preventDefault(); await api.patch(`/api/notes/${n.id}`, { resolved: !n.resolved }); load(); }}>{n.resolved ? 'Reabrir' : 'Marcar resolvida'}</a>}
        {(n.author_id === me.id || book.canManage) && <a href="#" style={{ color: 'var(--ink-3)' }} onClick={async (e) => { e.preventDefault(); if (!window.confirm('Apagar esta nota?')) return; await api.del(`/api/notes/${n.id}`); load(); }}>Apagar</a>}
      </div>
    </div>
  );
  return (
    <div className="col" style={{ padding: 14, gap: 12 }}>
      {node.canEdit ? (
        <div className="col" style={{ gap: 8 }}>
          <label className="field" htmlFor="nova-nota">Nova nota {quote && <span className="muted small" style={{ fontWeight: 400 }}>sobre “{quote.slice(0, 60)}{quote.length > 60 ? '…' : ''}” <a href="#" onClick={(e) => { e.preventDefault(); setQuote(''); }}>(tirar)</a></span>}</label>
          <textarea id="nova-nota" className="textarea" rows={3} placeholder="Selecione um trecho no texto e escreva sua nota…" value={body} onChange={(e) => setBody(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(); }} />
          <div className="row"><span className="muted small grow">Ctrl+Enter envia</span><button className="btn sm primary" onClick={add} disabled={!body.trim()}>Deixar nota</button></div>
        </div>
      ) : <div className="muted small">Notas só podem ser deixadas por quem edita este capítulo.</div>}
      {!notes ? <span className="spin" /> : !open.length && !done.length ? <div className="muted small" style={{ textAlign: 'center', padding: 20 }}>Nenhuma nota neste capítulo.</div> : null}
      {open.map((n) => <Card key={n.id} n={n} />)}
      {done.length > 0 && <button className="btn ghost sm" onClick={() => setShowDone(!showDone)}>{showDone ? 'Esconder' : 'Mostrar'} {done.length} resolvida(s)</button>}
      {showDone && done.map((n) => <Card key={n.id} n={n} />)}
    </div>
  );
}

const KIND = { auto: '', save: 'versão salva', import: 'importação', restore: 'restauração', create: 'criação' };
function Versions({ book, node }) {
  const [vs, setVs] = useState(null);
  useEffect(() => { api.get(`/api/nodes/${node.id}/versions`).then(setVs).catch(() => {}); }, [node.id, node.rev]);
  const open = (vid) => navigate(`/livro/${book.id}/capitulo/${node.id}/historico${vid ? `?v=${vid}` : ''}`);
  return (
    <div>
      <div className="row" style={{ padding: '12px 14px 6px' }}><span className="panel-title grow">{vs ? `${vs.length} versões` : 'Versões'}</span><button className="btn sm" onClick={() => open()}>Comparar</button></div>
      {!vs ? <div style={{ padding: 14 }}><span className="spin" /></div> : vs.map((v, i) => (
        <div key={v.id} className={`ver ${i === 0 ? 'cur' : ''}`} onClick={() => open(v.id)}>
          <span className="dot" />
          <div className="grow" style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 500 }}>{v.label || (i === 0 ? 'Versão atual' : KIND[v.kind] ? KIND[v.kind][0].toUpperCase() + KIND[v.kind].slice(1) : 'Edição')}</div>
            <div className="muted small">{v.author} · {when(v.updated_at || v.created_at)} · {v.word_count.toLocaleString('pt-BR')} palavras</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Data({ book, node, onSaveMeta, onChanged }) {
  const [m, setM] = useState(node.meta || {}); const [eds, setEds] = useState(node.editors || []);
  const [rv, setRv] = useState({ date: new Date().toISOString().slice(0, 10), by: '', note: '' });
  useEffect(() => { setM(node.meta || {}); setEds(node.editors || []); }, [node.id, node.rev]);
  const set = (k, v) => setM({ ...m, [k]: v });
  const can = book.canManage; // só o organizador altera dados e visibilidade
  const chosen = book.members.filter((x) => x.role === 'editor_some');
  const revs = Array.isArray(m.revisions) ? m.revisions : [];
  return (
    <div className="col" style={{ padding: 14, gap: 12 }}>
      <div className="panel-title">Dados do capítulo</div>
      <p className="muted small" style={{ margin: 0 }}>{can ? 'Geram a faixa colorida e a linha “Versão · Elaboração · …”. O que aparece impresso você escolhe aqui (neste capítulo) e na prévia (em todos).' : 'Somente o organizador do livro altera estes dados.'}</p>
      {META_FIELDS.map(([k, label, ph]) => (
        <label key={k} className="field">{label}<input className="input" value={m[k] || ''} placeholder={can ? ph : ''} disabled={!can} onChange={(e) => set(k, e.target.value)} /></label>
      ))}
      <div className="panel-title" style={{ marginTop: 6 }}>Histórico de revisões</div>
      {revs.length === 0 && <div className="muted small">Nenhuma revisão registrada.</div>}
      {revs.map((r, i) => (
        <div key={i} className="row" style={{ alignItems: 'flex-start', gap: 8, padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 8 }}>
          <div className="grow"><div style={{ fontSize: 13.5, fontWeight: 500 }}>{fmtDate(r.date) || 'sem data'} · {r.by || '—'}</div>{r.note && <div className="muted small">{r.note}</div>}</div>
          {can && <button className="icon-btn" aria-label="Remover revisão" onClick={() => set('revisions', revs.filter((_, k) => k !== i))}><Icon name="x" size={14} /></button>}
        </div>
      ))}
      {can && (
        <div className="col" style={{ gap: 6, padding: 10, background: 'var(--paper-2)', borderRadius: 8 }}>
          <div className="row" style={{ gap: 6 }}><input className="input" type="date" value={rv.date} onChange={(e) => setRv({ ...rv, date: e.target.value })} style={{ maxWidth: 150 }} aria-label="Data da revisão" /><input className="input" placeholder="Revisor(a)" value={rv.by} onChange={(e) => setRv({ ...rv, by: e.target.value })} aria-label="Revisor" /></div>
          <input className="input" placeholder="Observação (opcional)" value={rv.note} onChange={(e) => setRv({ ...rv, note: e.target.value })} aria-label="Observação" />
          <button className="btn sm" disabled={!rv.by && !rv.date} onClick={() => { set('revisions', [...revs, rv]); setRv({ date: new Date().toISOString().slice(0, 10), by: '', note: '' }); }}><Icon name="plus" size={14} /> Adicionar revisão</button>
        </div>
      )}
      <div className="panel-title" style={{ marginTop: 6 }}>Neste capítulo</div>
      <label className="check"><input type="checkbox" checked={!!m.hide_title} disabled={!can} onChange={(e) => set('hide_title', e.target.checked)} /> Não imprimir o título (capa, abertura, créditos)</label>
      <label className="check"><input type="checkbox" checked={!!m.hide_band} disabled={!can} onChange={(e) => set('hide_band', e.target.checked)} /> Esconder a faixa colorida</label>
      <label className="check"><input type="checkbox" checked={!!m.hide_meta} disabled={!can} onChange={(e) => set('hide_meta', e.target.checked)} /> Esconder a linha de dados</label>
      {can && <button className="btn primary" onClick={() => onSaveMeta(m)}>Salvar dados</button>}
      {book.canManage && (
        <>
          <div className="panel-title" style={{ marginTop: 10 }}>Quem edita este capítulo</div>
          <p className="muted small" style={{ margin: 0 }}>Valem para quem tem “Edita capítulos escolhidos”. Quem edita o livro todo pode editar qualquer capítulo.</p>
          {chosen.length === 0 ? <div className="muted small">Ninguém com edição por capítulo neste livro. <a href={`/livro/${book.id}/pessoas`}>Gerenciar pessoas</a></div> :
            chosen.map((u) => <label key={u.id} className="check"><input type="checkbox" checked={eds.includes(u.id)} onChange={(e) => setEds(e.target.checked ? [...eds, u.id] : eds.filter((x) => x !== u.id))} /> {u.name}</label>)}
          {chosen.length > 0 && <button className="btn" onClick={async () => { try { await api.put(`/api/nodes/${node.id}/editors`, { userIds: eds }); toast('Permissões do capítulo salvas'); onChanged?.(); } catch (e) { toast(e.message, 'bad'); } }}>Salvar quem edita</button>}
          <div className="panel-title" style={{ marginTop: 10 }}>Capítulo</div>
          <button className="btn danger" onClick={async () => { if (!window.confirm(`Apagar o capítulo “${node.title}” e todo o seu histórico? Isto não pode ser desfeito.`)) return; try { await api.del(`/api/nodes/${node.id}`); toast('Capítulo apagado'); navigate(`/livro/${book.id}`); } catch (e) { toast(e.message, 'bad'); } }}><Icon name="trash" /> Apagar capítulo</button>
        </>
      )}
    </div>
  );
}
