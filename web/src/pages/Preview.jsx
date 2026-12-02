import { useEffect, useMemo, useRef, useState } from 'react';
import { api, Link, toast, debounce, navigate } from '../lib/api.jsx';
import { Icon, Spinner, Modal } from '../components/ui.jsx';
import { UserMenu } from '../components/Header.jsx';
import { FORMATS, MARGINS, FONTS, META_FIELDS, LINE_FIELDS } from '../lib/book.js';
import { buildBookHtml, iframeDoc } from '../lib/paged.js';
import '../editor/editor.css';

const WORD_DEFAULT = { format: 'a4', margins: 'custom', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, font: 'Carlito', fontSize: 10.5, lineHeight: 1.2 };

export default function Preview({ bookId }) {
  const [full, setFull] = useState(null); const [err, setErr] = useState(null);
  const [s, setS] = useState(null);
  const [scope, setScope] = useState('all');
  const [withIndex, setWithIndex] = useState(true);
  const [state, setState] = useState({ phase: 'idle', pages: 0 });
  const [doc, setDoc] = useState('');
  const [bulk, setBulk] = useState(false);
  const frame = useRef();
  const passRef = useRef(null);

  useEffect(() => { api.get(`/api/books/${bookId}/full`).then((b) => {
    // livros grandes: começa mostrando só a primeira seção (o livro inteiro é gerado quando você pedir)
    const nCh = b.nodes.filter((n) => n.kind === 'chapter').length; const firstPart = b.nodes.find((n) => n.kind === 'part');
    if (nCh > 25 && firstPart) setScope(String(firstPart.id));
    setFull(b); setS(b.settings); }).catch(setErr); }, [bookId]);
  const saveSettings = useMemo(() => debounce((ns) => api.patch(`/api/books/${bookId}`, { settings: ns }).catch((e) => toast(e.message, 'bad')), 700), [bookId]);
  const [stale, setStale] = useState(false);
  const upd = (patch) => { const ns = { ...s, ...patch }; setS(ns); saveSettings(ns); setStale(true); };
  const updIn = (k, patch) => upd({ [k]: { ...(s[k] || {}), ...patch } });

  const render = (opts = {}) => {
    if (!full) return;
    const useIndex = scope === 'all' && withIndex && s.index?.show !== false && (full.terms || []).length > 0;
    passRef.current = { useIndex }; setStale(false);
    setState({ phase: useIndex ? 'pass1' : 'pass2', pages: 0 });
    setDoc(iframeDoc(full, s, buildBookHtml(full, s, { scope, withIndex: useIndex }), { pass: useIndex ? 1 : 2 }));
  };
  useEffect(() => {
    const onMsg = (e) => {
      if (e.source !== frame.current?.contentWindow) return;
      const d = e.data || {};
      if (d.type === 'paged-progress') setState((st) => ({ ...st, pages: d.pages }));
      if (d.type === 'paged-done') {
        if (d.pass === 1 && passRef.current?.useIndex) { setState({ phase: 'pass2', pages: 0 }); setDoc(iframeDoc(full, s, buildBookHtml(full, s, { scope, withIndex: true, indexPages: d.ix }), { pass: 2 })); }
        else setState({ phase: 'done', pages: d.pages });
      }
    };
    window.addEventListener('message', onMsg); return () => window.removeEventListener('message', onMsg);
  }, [full, s, scope]);
  useEffect(() => { if (full && s && !doc) render(); }, [full, s, scope]);
  // trechos (seção/capítulo) se atualizam sozinhos ao mudar a configuração; o livro inteiro espera o clique
  useEffect(() => { if (!stale || scope === 'all') return; const t = setTimeout(() => { setStale(false); render(); }, 900); return () => clearTimeout(t); }, [s, stale, scope]);

  if (err) return <div className="empty"><h2>Prévia indisponível</h2><p>{err.message}</p><Link to={`/livro/${bookId}`}>Voltar ao livro</Link></div>;
  if (!full || !s) return <Spinner label="Montando o livro…" />;
  const busy = state.phase === 'pass1' || state.phase === 'pass2';
  const chapters = full.nodes.filter((n) => n.kind === 'chapter').length;

  return (
    <div className="ed-shell">
      <header className="topbar no-print">
        <Link to={`/livro/${bookId}`} className="btn ghost"><Icon name="back" /> <span className="hide-sm">Voltar ao editor</span></Link>
        <span className="divider" />
        <div className="grow" style={{ minWidth: 0 }}><div className="small muted">Prévia e diagramação</div><div className="title">{full.title}</div></div>
        <span className="muted small hide-sm">{busy ? <span className="row"><span className="spin" style={{ width: 14, height: 14 }} /> {state.phase === 'pass1' ? 'Paginando (1ª passada, para o índice)' : 'Paginando'}… {state.pages} pág.</span> : state.phase === 'done' ? `${state.pages} páginas · ${chapters} capítulos` : ''}</span>
        <a className="btn" href={`/api/books/${bookId}/export.docx`}><Icon name="download" /> <span className="hide-sm">Baixar Word</span></a>
        <button className="btn primary" disabled={busy || state.phase !== 'done'} onClick={() => frame.current?.contentWindow?.print()}><Icon name="print" /> <span className="hide-sm">Imprimir / salvar PDF</span></button>
        <UserMenu />
      </header>
      <div className="ed-body">
        <aside className="ed-side no-print" style={{ width: 320 }} aria-label="Diagramação">
          <div className="scroll" style={{ padding: 18 }}>
            <div className="col" style={{ gap: 20 }}>
              <section className="col">
                <div className="panel-title">O que mostrar</div>
                <select className="select" value={scope} onChange={(e) => setScope(e.target.value)}>
                  <option value="all">Livro inteiro (capa, sumário, índice)</option>
                  {full.nodes.map((n) => <option key={n.id} value={n.id}>{n.kind === 'part' ? `▸ ${n.label ? n.label + ' · ' : ''}${n.title}` : `   ${n.title}`}</option>)}
                </select>
                {scope === 'all' && <label className="check"><input type="checkbox" checked={withIndex} onChange={(e) => setWithIndex(e.target.checked)} /> Incluir índice remissivo ({(full.terms || []).length} termos)</label>}
                <button className={`btn ${stale && scope === 'all' ? 'primary' : 'dark'}`} onClick={() => render()} disabled={busy}><Icon name="restore" size={16} /> {stale && scope === 'all' ? 'Aplicar mudanças à prévia' : 'Atualizar prévia'}</button>
                <button className="btn" onClick={() => upd({ ...(s.wordLayout || WORD_DEFAULT) })} title="A4, margens de 2 cm, Calibri (Carlito) 10,5, entrelinha simples — como o arquivo Word"><Icon name="file" size={16} /> Igual ao Word original</button>
                {chapters > 25 && scope === 'all' && <div className="muted small">Livros grandes levam alguns minutos para paginar. Para conferir um trecho, escolha uma seção ou capítulo.</div>}
              </section>
              <section className="col">
                <div className="panel-title">Formato da página</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                  {Object.entries(FORMATS).map(([k, f]) => <button key={k} className="btn" onClick={() => upd({ format: k })} style={{ height: 'auto', padding: '8px 10px', flexDirection: 'column', alignItems: 'flex-start', gap: 1, ...(s.format === k ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)', boxShadow: 'inset 0 0 0 1px var(--accent)' } : {}) }}><b>{f.name}</b><span className="muted small">{f.hint}</span></button>)}
                </div>
                {s.format === 'custom' && <div className="row"><label className="field grow">Largura (mm)<input className="input" type="number" min="80" max="420" value={s.pageW || 210} onChange={(e) => upd({ pageW: +e.target.value })} /></label><label className="field grow">Altura (mm)<input className="input" type="number" min="80" max="600" value={s.pageH || 297} onChange={(e) => upd({ pageH: +e.target.value })} /></label></div>}
                <div className="panel-title" style={{ marginTop: 6 }}>Margens</div>
                <div className="seg">{Object.entries(MARGINS).map(([k, m]) => <button key={k} className={s.margins === k ? 'on' : ''} onClick={() => upd({ margins: k })}>{m.name}</button>)}</div>
                {s.margins === 'custom' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                  {[['top', 'Superior'], ['bottom', 'Inferior'], ['left', 'Esquerda'], ['right', 'Direita']].map(([k, l]) => <label key={k} className="field">{l} (mm)<input className="input" type="number" min="0" max="80" step="0.5" value={s.marginsMm?.[k] ?? 20} onChange={(e) => upd({ marginsMm: { ...(s.marginsMm || {}), [k]: +e.target.value } })} /></label>)}
                </div>}
              </section>
              <section className="col">
                <div className="panel-title">Fonte do texto</div>
                {Object.entries(FONTS).map(([k, f]) => <button key={k} className="btn" onClick={() => upd({ font: k })} style={{ justifyContent: 'space-between', fontFamily: f.css, fontSize: 16, ...(s.font === k ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' } : {}) }}>{k}<span className="muted small" style={{ fontFamily: 'var(--sans)' }}>{f.hint}</span></button>)}
                <div className="row"><label className="field grow">Tamanho<select className="select" value={s.fontSize} onChange={(e) => upd({ fontSize: +e.target.value })}>{[9, 10, 10.5, 11, 11.5, 12, 13, 14, 16].map((v) => <option key={v} value={v}>{String(v).replace('.', ',')} pt</option>)}</select></label>
                  <label className="field grow">Entrelinha<select className="select" value={s.lineHeight} onChange={(e) => upd({ lineHeight: +e.target.value })}>{[1, 1.15, 1.2, 1.3, 1.45, 1.6, 2].map((v) => <option key={v} value={v}>{v === 1 ? 'simples (1,0)' : v === 1.15 ? '1,15 (Word)' : v === 2 ? 'dupla (2,0)' : String(v).replace('.', ',')}</option>)}</select></label></div>
              </section>
              <section className="col">
                <div className="panel-title">Estrutura</div>
                <label className="check"><input type="checkbox" checked={s.cover !== false} onChange={(e) => upd({ cover: e.target.checked })} /> Capa automática (desligue se o livro já tem capa própria)</label>
                <label className="check"><input type="checkbox" checked={s.toc !== false} onChange={(e) => upd({ toc: e.target.checked })} /> Sumário automático</label>
                {s.toc !== false && <div className="seg"><button className={s.tocPosition !== 'afterFirst' ? 'on' : ''} onClick={() => upd({ tocPosition: 'start' })}>Sumário no início</button><button className={s.tocPosition === 'afterFirst' ? 'on' : ''} onClick={() => upd({ tocPosition: 'afterFirst' })}>Depois da abertura</button></div>}
                {s.toc !== false && <div className="seg"><button className={s.tocDepth === 1 ? 'on' : ''} onClick={() => upd({ tocDepth: 1 })}>Só capítulos</button><button className={s.tocDepth === 2 ? 'on' : ''} onClick={() => upd({ tocDepth: 2 })}>+ Títulos 2</button><button className={s.tocDepth === 3 ? 'on' : ''} onClick={() => upd({ tocDepth: 3 })}>+ Títulos 3</button></div>}
                <label className="check"><input type="checkbox" checked={s.chapterNewPage !== false} onChange={(e) => upd({ chapterNewPage: e.target.checked })} /> Cada capítulo começa em página nova</label>
                <label className="check"><input type="checkbox" checked={!!s.oddStart} onChange={(e) => upd({ oddStart: e.target.checked })} /> …sempre numa página ímpar</label>
                <label className="check"><input type="checkbox" checked={s.index?.show !== false} onChange={(e) => updIn('index', { show: e.target.checked })} /> Índice remissivo no fim · <Link to={`/livro/${bookId}/indice`}>termos</Link></label>
              </section>
              <section className="col">
                <div className="panel-title">Cabeçalho e rodapé</div>
                <label className="check"><input type="checkbox" checked={s.header?.show !== false} onChange={(e) => updIn('header', { show: e.target.checked })} /> Cabeçalho</label>
                {s.header?.show !== false && <>
                  <label className="field">Página da esquerda<input className="input" value={s.header?.left ?? ''} onChange={(e) => updIn('header', { left: e.target.value })} /></label>
                  <label className="field">Página da direita<input className="input" value={s.header?.right ?? ''} onChange={(e) => updIn('header', { right: e.target.value })} /></label>
                  <div className="muted small">Use {'{livro}'} para o título do livro e {'{capitulo}'} para o capítulo atual.</div>
                </>}
                <label className="field">Texto do rodapé<input className="input" value={s.footer?.text ?? ''} placeholder="Ex.: Orientação geral de caráter educativo." onChange={(e) => updIn('footer', { text: e.target.value })} /></label>
                <label className="check"><input type="checkbox" checked={s.footer?.pageNumbers !== false} onChange={(e) => updIn('footer', { pageNumbers: e.target.checked })} /> Números de página</label>
              </section>
              <section className="col">
                <div className="panel-title">Dados dos capítulos</div>
                <label className="check"><input type="checkbox" checked={s.meta?.band !== false} onChange={(e) => updIn('meta', { band: e.target.checked })} /> Faixa colorida com o código</label>
                <label className="check"><input type="checkbox" checked={s.meta?.show !== false} onChange={(e) => updIn('meta', { show: e.target.checked })} /> Linha “Versão · Elaboração · …”</label>
                {s.meta?.show !== false && <div className="col" style={{ gap: 4, paddingLeft: 26 }}>{LINE_FIELDS.map(([k, label]) => { const on = (s.meta?.fields || []).includes(k); return <label key={k} className="check small"><input type="checkbox" checked={on} onChange={() => updIn('meta', { fields: on ? s.meta.fields.filter((x) => x !== k) : [...(s.meta?.fields || []), k].sort((a, b) => LINE_FIELDS.findIndex((f) => f[0] === a) - LINE_FIELDS.findIndex((f) => f[0] === b)) })} /> {label}</label>; })}</div>}
                <div className="row"><label className="field grow">Cor do código<input type="color" className="input" style={{ padding: 3 }} value={s.bandColors?.code || '#2E7D8C'} onChange={(e) => updIn('bandColors', { code: e.target.value })} /></label><label className="field grow">Cor do título<input type="color" className="input" style={{ padding: 3 }} value={s.bandColors?.title || '#1F3A5F'} onChange={(e) => updIn('bandColors', { title: e.target.value })} /></label></div>
                <button className="btn" onClick={() => setBulk(true)}><Icon name="pen" size={16} /> Alterar em todos os capítulos…</button>
              </section>
              {full.role === 'owner' && <section className="col">
                <div className="panel-title">Livro</div>
                <button className="btn danger" onClick={async () => { const t = window.prompt(`Para apagar o livro inteiro (capítulos, versões e notas), digite o título exatamente:\n\n${full.title}`); if (t == null) return; if (t.trim() !== full.title.trim()) return toast('O título não confere. Nada foi apagado.', 'bad'); try { await api.del(`/api/books/${bookId}`); toast('Livro apagado'); navigate('/'); } catch (e) { toast(e.message, 'bad'); } }}><Icon name="trash" size={16} /> Apagar este livro…</button>
              </section>}
            </div>
          </div>
        </aside>
        <main className="ed-main" style={{ background: '#ECEAE4', position: 'relative' }}>
          {busy && <div className="no-print" style={{ position: 'absolute', top: 14, left: '50%', transform: 'translateX(-50%)', zIndex: 3 }}><span className="chip accent" style={{ height: 30, padding: '0 14px' }}><span className="spin" style={{ width: 13, height: 13 }} /> Paginando… {state.pages} páginas</span></div>}
          {doc && <iframe ref={frame} title="Prévia do livro" srcDoc={doc} style={{ border: 0, width: '100%', height: '100%', flex: '1 1 auto' }} />}
        </main>
      </div>
      {bulk && <BulkMeta bookId={bookId} onClose={() => setBulk(false)} onDone={() => api.get(`/api/books/${bookId}/full`).then((b) => { setFull(b); setBulk(false); })} />}
    </div>
  );
}

function BulkMeta({ bookId, onClose, onDone }) {
  const [v, setV] = useState({}); const [unset, setUnset] = useState([]); const [busy, setBusy] = useState(false);
  const [rev, setRev] = useState({ date: '', by: '', note: '' });
  const go = async () => {
    const set = Object.fromEntries(Object.entries(v).filter(([, x]) => x.trim()));
    const addRevision = rev.date || rev.by ? rev : null;
    if (!Object.keys(set).length && !unset.length && !addRevision) return;
    if (!window.confirm('Aplicar em todos os capítulos do livro? Cada capítulo ganha uma versão no histórico, então dá para desfazer.')) return;
    setBusy(true); try { const r = await api.post(`/api/books/${bookId}/meta`, { set, unset, addRevision }); toast(`${r.updated} capítulos atualizados`); onDone(); } catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  return (
    <Modal onClose={onClose} label="Alterar dados em todos os capítulos">
      <h2>Dados em todos os capítulos</h2>
      <p className="muted" style={{ margin: 0 }}>Preencha só o que quer mudar. Campos em branco ficam como estão em cada capítulo.</p>
      {META_FIELDS.filter(([k]) => k !== 'code').map(([k, label, ph]) => (
        <div key={k} className="row" style={{ alignItems: 'flex-end' }}>
          <label className="field grow">{label}<input className="input" value={v[k] || ''} placeholder={ph} disabled={unset.includes(k)} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>
          <label className="check small" style={{ height: 40 }}><input type="checkbox" checked={unset.includes(k)} onChange={(e) => setUnset(e.target.checked ? [...unset, k] : unset.filter((x) => x !== k))} /> remover de todos</label>
        </div>
      ))}
      <div className="panel-title" style={{ marginTop: 6 }}>Registrar uma revisão em todos</div>
      <div className="row"><input className="input" type="date" style={{ maxWidth: 170 }} value={rev.date} onChange={(e) => setRev({ ...rev, date: e.target.value })} aria-label="Data" /><input className="input" placeholder="Revisor(a)" value={rev.by} onChange={(e) => setRev({ ...rev, by: e.target.value })} aria-label="Revisor" /></div>
      <input className="input" placeholder="Observação (opcional)" value={rev.note} onChange={(e) => setRev({ ...rev, note: e.target.value })} aria-label="Observação" />
      <div className="row"><span className="spacer" /><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={go} disabled={busy}>{busy ? 'Aplicando…' : 'Aplicar em todos'}</button></div>
    </Modal>
  );
}
