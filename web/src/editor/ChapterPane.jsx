// Um capítulo aberto: cabeçalho, barra de formatação, texto, salvamento automático, conflitos, painel lateral.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { buildExtensions } from './extensions.js';
import Toolbar from './Toolbar.jsx';
import RightPanel from './RightPanel.jsx';
import { api, toast, when, debounce } from '../lib/api.jsx';
import { Icon, Avatar, Modal } from '../components/ui.jsx';
import { fontCss, pageBox, metaLine, FORMATS } from '../lib/book.js';

const SAVE_DELAY = 2000;

const ChapterPane = forwardRef(function ChapterPane({ book, nodeId, me, presence, onHeadings, onChanged }, ref) {
  const [node, setNode] = useState(null);
  const [status, setStatus] = useState('idle'); // idle | dirty | saving | saved | error
  const [conflict, setConflict] = useState(null);
  const [remote, setRemote] = useState(null);
  const [pageMode, setPageMode] = useState(() => localStorage.getItem('livros-pagemode') === '1');
  const [zoom, setZoomState] = useState(() => +localStorage.getItem('livros-zoom') || 100);
  const setZoom = (z) => { setZoomState(z); try { localStorage.setItem('livros-zoom', String(z)); } catch {} };
  const togglePage = () => setPageMode((v) => { try { localStorage.setItem('livros-pagemode', v ? '0' : '1'); } catch {} return !v; });
  const [breaks, setBreaks] = useState([]);
  const [title, setTitle] = useState('');
  const [rightTab, setRightTab] = useState('notas');
  const [showRight, setShowRight] = useState(window.innerWidth > 1180);
  const [notesTick, setNotesTick] = useState(0);
  const [verDlg, setVerDlg] = useState(false);
  const scheduleRef = useRef(); const sendFocusRef = useRef(); const breaksRef = useRef(); const editorRef = useRef();
  const nodeRef = useRef(null); const dirtyRef = useRef(false); const savingRef = useRef(false); const contentRef = useRef(); const fileRef = useRef();
  nodeRef.current = node;
  const s = book.settings;
  const canEdit = !!node?.canEdit;
  const draftKey = `livros-rascunho-${nodeId}`;

  const editor = useEditor({
    extensions: buildExtensions(), content: '', editable: false, immediatelyRender: true, shouldRerenderOnTransaction: false,
    editorProps: { attributes: { class: 'book-content', spellcheck: 'true', lang: 'pt-BR', 'aria-label': 'Texto do capítulo' },
      handlePaste: (view, event) => { const f = [...(event.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (f) { uploadImage(f); return true; } return false; },
      handleDrop: (view, event) => { const f = [...(event.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/')); if (f) { event.preventDefault(); uploadImage(f); return true; } return false; } },
    onUpdate: ({ editor: ed }) => {
      if (!ed.isEditable) return;
      dirtyRef.current = true; setStatus('dirty');
      try { localStorage.setItem(draftKey, JSON.stringify({ rev: nodeRef.current?.rev, html: ed.getHTML(), at: Date.now() })); } catch {}
      scheduleRef.current?.(); sendFocusRef.current?.(true); emitHeadings(ed);
    },
  });

  const emitHeadings = useMemo(() => debounce((ed) => {
    const hs = []; ed.state.doc.descendants((n) => { if (n.type.name === 'heading' && (n.attrs.level === 2 || n.attrs.level === 3)) hs.push({ level: n.attrs.level, text: n.textContent }); });
    onHeadings?.(hs); breaksRef.current?.();
  }, 500), []);
  const sendFocus = useMemo(() => { let last = 0; return (editing) => { const t = Date.now(); if (t - last < 15000) return; last = t; api.post(`/api/books/${book.id}/focus`, { nodeId, editing }).catch(() => {}); }; }, [book.id, nodeId]);

  editorRef.current = editor; sendFocusRef.current = sendFocus;
  // ---------- carregar
  const loadNode = useCallback(async (keepScroll = false) => {
    const n = await api.get(`/api/nodes/${nodeId}`);
    setNode(n); setTitle(n.title); setRemote(null);
    if (editor) {
      const y = contentRef.current?.closest('.ed-canvas')?.scrollTop;
      editor.commands.setContent(n.content || '', { emitUpdate: false });
      editor.setEditable(!!n.canEdit);
      if (keepScroll && y != null) requestAnimationFrame(() => { const c = contentRef.current?.closest('.ed-canvas'); if (c) c.scrollTop = y; });
      emitHeadings(editor);
    }
    dirtyRef.current = false; setStatus('idle');
    // rascunho local mais novo que o servidor (ex.: queda de conexão)?
    try { const d = JSON.parse(localStorage.getItem(draftKey) || 'null'); if (d && n.canEdit && d.rev === n.rev && d.html !== n.content && Date.now() - d.at < 7 * 864e5) { if (window.confirm('Há alterações suas neste capítulo que não chegaram a ser salvas (rascunho guardado neste navegador). Recuperar?')) { editor.commands.setContent(d.html, { emitUpdate: true }); } else localStorage.removeItem(draftKey); } } catch {}
    return n;
  }, [nodeId, editor]);
  useEffect(() => { if (editor) loadNode().catch((e) => toast(e.message, 'bad')); }, [editor, loadNode]);

  // ---------- salvar
  const save = useCallback(async ({ explicit = false, label = null, extra = {} } = {}) => {
    const editor = editorRef.current; const n = nodeRef.current; if (!n || !editor) return;
    if (savingRef.current) { setTimeout(() => save({ explicit, label, extra }), 400); return; }
    if (!dirtyRef.current && !explicit && !Object.keys(extra).length) return;
    savingRef.current = true; setStatus('saving');
    const html = editor.getHTML(); const wasDirty = dirtyRef.current; dirtyRef.current = false;
    try {
      const r = await api.put(`/api/nodes/${n.id}`, { content: html, rev: n.rev, explicit, label, ...extra });
      setNode((cur) => ({ ...cur, ...r, content: undefined })); nodeRef.current = { ...n, ...r };
      setStatus(dirtyRef.current ? 'dirty' : 'saved');
      if (!dirtyRef.current) try { localStorage.removeItem(draftKey); } catch {}
      if (explicit) toast('Versão salva'); if (extra.title || extra.meta) onChanged?.();
    } catch (e) {
      dirtyRef.current = wasDirty || dirtyRef.current;
      if (e.status === 409) { setConflict(e.body?.current); setStatus('error'); }
      else { setStatus('error'); toast(e.message || 'Não foi possível salvar. Tentaremos de novo.', 'bad'); setTimeout(() => dirtyRef.current && save(), 8000); }
    } finally { savingRef.current = false; }
  }, []);
  const scheduleSave = useMemo(() => debounce(() => save(), SAVE_DELAY), [save]);
  scheduleRef.current = scheduleSave;
  useEffect(() => () => { scheduleSave.cancel(); }, [scheduleSave]);
  // ao sair do capítulo ou fechar a aba, salva o que estiver pendente
  useEffect(() => {
    const flush = () => { const n = nodeRef.current; if (dirtyRef.current && n && editor) { fetch(`/api/nodes/${n.id}`, { method: 'PUT', keepalive: true, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: editor.getHTML(), rev: n.rev }) }); dirtyRef.current = false; } };
    const before = (e) => { if (dirtyRef.current) { flush(); } };
    window.addEventListener('beforeunload', before);
    return () => { window.removeEventListener('beforeunload', before); flush(); };
  }, [editor]);
  useEffect(() => { const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (canEdit) setVerDlg(true); } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [canEdit]);

  // ---------- tempo real
  useImperativeHandle(ref, () => ({
    remoteUpdate: (d) => {
      if (d.id !== nodeId || d.byId === me.id) return;
      if (!dirtyRef.current && !savingRef.current) { loadNode(true); toast(`${d.by} atualizou este capítulo`); }
      else setRemote(d);
    },
    notesChanged: (d) => { if (d.nodeId === nodeId) setNotesTick((t) => t + 1); },
    scrollToHeading: (i, text) => { const hs = contentRef.current?.querySelectorAll('.book-content h2, .book-content h3'); const el = [...(hs || [])].find((h) => h.textContent === text) || hs?.[i]; el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
    findText: (q) => findText(q),
  }), [nodeId, me.id, loadNode]);

  function findText(q) {
    if (!editor || !q) return; const nq = q.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); let found = null;
    editor.state.doc.descendants((n, pos) => { if (found || !n.isText) return; const t = n.text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); const i = t.indexOf(nq); if (i >= 0) found = { from: pos + i, to: pos + i + q.length }; });
    if (found) { editor.commands.setTextSelection(found); const dom = editor.view.domAtPos(found.from).node; (dom.nodeType === 3 ? dom.parentElement : dom)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); editor.commands.focus(); }
    else toast('Trecho não encontrado no texto atual', 'bad');
  }

  // ---------- imagens
  async function uploadImage(file) {
    try { const r = await api.upload(`/api/books/${book.id}/assets`, file); editor.chain().focus().setImage({ src: r.url }).run(); }
    catch (e) { toast(e.message, 'bad'); }
  }
  const addToIndex = async () => {
    const { from, to } = editor.state.selection; const t = editor.state.doc.textBetween(from, to, ' ').trim();
    if (!t || t.length > 80) return toast('Selecione uma palavra ou expressão curta para o índice', 'bad');
    try { await api.put(`/api/books/${book.id}/terms`, { terms: [{ term: t }] }); toast(`“${t}” adicionado ao índice remissivo`); } catch (e) { toast(e.message, 'bad'); }
  };

  // ---------- quebras de página (aproximadas pelo tamanho da página do livro)
  const box = pageBox(s);
  const computeBreaks = useCallback(() => {
    if (!pageMode || !contentRef.current) { setBreaks([]); return; }
    const wrap = contentRef.current; const H = wrap.scrollHeight; const out = [];
    // respeita quebras manuais: recomeça a contagem nelas
    const manual = [...wrap.querySelectorAll('.page-break')].map((el) => el.offsetTop);
    let start = 0, page = 1; const marks = [...manual, H + 1];
    for (const mk of marks) { let y = start + box.textH; while (y < mk - 4) { out.push({ y, page: ++page }); y += box.textH; } if (mk <= H) { start = mk; page++; } }
    setBreaks(out);
  }, [pageMode, box.textH]);
  breaksRef.current = computeBreaks;
  useEffect(() => { computeBreaks(); }, [pageMode, node, computeBreaks]);
  useEffect(() => { if (!pageMode) return; const ro = new ResizeObserver(() => computeBreaks()); contentRef.current && ro.observe(contentRef.current); return () => ro.disconnect(); }, [pageMode, computeBreaks]);

  if (!node) return <main className="ed-main"><div className="row muted" style={{ padding: 40, justifyContent: 'center' }}><span className="spin" /> Abrindo capítulo…</div></main>;
  const m = node.meta || {};
  const band = s.meta?.band !== false && !m.hide_band && m.code;
  const line = s.meta?.show !== false && !m.hide_meta ? metaLine(m, s) : '';
  const colors = s.bandColors || { code: '#2E7D8C', title: '#1F3A5F' };
  const statusText = { idle: node.updated_at ? `Salvo · ${when(node.updated_at)}${node.updated_by_name ? ' por ' + node.updated_by_name.split(' ')[0] : ''}` : '', dirty: 'Alterações não salvas…', saving: 'Salvando…', saved: 'Tudo salvo', error: 'Não salvo' }[status];
  const editingNow = presence.filter((p) => p.editing);
  const bookVars = { '--book-font': fontCss(s.font), '--book-size': `${s.fontSize || 11}pt`, '--book-lh': s.lineHeight || 1.45 };
  const saveTitle = () => { if (title.trim() && title !== node.title) save({ extra: { title: title.trim() } }); };

  return (
    <>
      <main className="ed-main">
        {canEdit ? (
          <Toolbar editor={editor} onImage={() => fileRef.current?.click()} onNote={() => { setShowRight(true); setRightTab('notas'); setTimeout(() => document.getElementById('nova-nota')?.focus(), 50); }}
            pageMode={pageMode} onPageBreakToggle={togglePage} onIndexTerm={book.canManage ? addToIndex : null} bookFont={s.font} bookSize={s.fontSize || 12} zoom={zoom} onZoom={setZoom} />
        ) : (
          <div className="toolbar"><span className="row muted" style={{ padding: '4px 6px' }}><Icon name="lock" size={15} /> Somente leitura — você pode ler este capítulo, mas não editá-lo.</span><span className="spacer" /><select className="tb-select" style={{ width: 76 }} aria-label="Zoom" value={zoom} onChange={(e) => setZoom(+e.target.value)}>{[50, 75, 90, 100, 110, 125, 150, 200].map((z) => <option key={z} value={z}>{z}%</option>)}</select><button className={`tb wide ${pageMode ? 'on' : ''}`} onClick={togglePage}><Icon name="file" size={16} /> Quebras</button></div>
        )}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr" onChange={(e) => { const f = e.target.files[0]; if (f) uploadImage(f); e.target.value = ''; }} />
        <div className="row" style={{ padding: '6px 16px', background: 'var(--paper-2)', borderBottom: '1px solid var(--line)', fontSize: 12.5, minHeight: 36, flexWrap: 'wrap' }}>
          <span className={`row ${status === 'error' ? '' : 'muted'}`} style={{ color: status === 'error' ? 'var(--bad)' : undefined }}>{status === 'saving' ? <span className="spin" style={{ width: 12, height: 12 }} /> : status === 'saved' || status === 'idle' ? <Icon name="check" size={14} style={{ color: 'var(--ok)' }} /> : null}{statusText}</span>
          <span className="muted">· {node.word_count?.toLocaleString('pt-BR')} palavras</span>
          <span className="muted hide-sm">· Página {s.format === 'custom' ? `${s.pageW}×${s.pageH} mm` : (FORMATS[s.format]?.name || 'A4')} · {String(s.fontSize || 12).replace('.', ',')} pt</span>
          {editingNow.length > 0 && <span className="row" style={{ color: 'var(--accent-2)' }}>· {editingNow.map((p) => <Avatar key={p.id} user={p} />)} {editingNow.map((p) => p.name.split(' ')[0]).join(', ')} {editingNow.length > 1 ? 'estão' : 'está'} editando agora</span>}
          <span className="spacer" />
          {canEdit && <button className="btn sm primary" onClick={() => setVerDlg(true)}><Icon name="check" size={15} /> Salvar versão</button>}
          <button className={`icon-btn ${showRight ? 'on' : ''}`} onClick={() => setShowRight(!showRight)} aria-label="Notas e versões" title="Notas, versões e dados"><Icon name="note" /></button>
        </div>
        {remote && <div className="banner warn" style={{ margin: '10px 16px 0' }}><Icon name="info" /> {remote.by} salvou este capítulo enquanto você editava. <span className="spacer" /><button className="btn sm" onClick={() => loadNode(true)}>Ver a versão dele (descarta a minha)</button><button className="btn sm" onClick={() => { setRemote(null); save({ explicit: false }); }}>Manter a minha</button></div>}
        <div className="ed-canvas">
          <div className={`ed-page ${pageMode ? 'pagemode' : ''}`} style={{ ...bookVars, zoom: zoom / 100, ...(pageMode ? { width: box.textW + mm2(box.mm.left) + mm2(box.mm.right), maxWidth: 'none', padding: `${mm2(box.mm.top)}px ${mm2(box.mm.right)}px ${mm2(box.mm.bottom)}px ${mm2(box.mm.left)}px` } : {}) }}>
            <div className="ed-head" style={{ fontFamily: 'var(--book-font)', fontSize: 'var(--book-size)' }}>
              {band ? (
                <div className="band"><div className="code" style={{ background: colors.code }}>{m.code}</div>
                  <div className="ttl" style={{ background: colors.title }}><TitleBox value={title} onChange={setTitle} onBlur={saveTitle} readOnly={!canEdit} /></div></div>
              ) : <div style={{ color: '#1F3A5F' }}><TitleBox value={title} onChange={setTitle} onBlur={saveTitle} readOnly={!canEdit} /></div>}
              {line && <div className="meta-line">{line}</div>}
            </div>
            <div className="pm-wrap" ref={contentRef}>
              {breaks.map((b) => <div key={b.y} className="pm-line" style={{ top: b.y }}><span>pág. {b.page}</span></div>)}
              <EditorContent editor={editor} />
            </div>
          </div>
        </div>
      </main>
      {showRight && <RightPanel book={book} node={node} me={me} tab={rightTab} setTab={setRightTab} notesTick={notesTick} editor={editor} onFind={findText}
        onSaveMeta={(meta) => save({ extra: { meta }, explicit: true, label: 'Dados do capítulo' })} onRestored={() => loadNode(true)} onChanged={onChanged} onClose={() => setShowRight(false)} />}
      {conflict && (
        <Modal onClose={null} label="Conflito de edição">
          <h2>Alguém salvou antes de você</h2>
          <p style={{ margin: 0 }}><b>{conflict.updated_by_name || 'Outra pessoa'}</b> salvou este capítulo {when(conflict.updated_at)} enquanto você editava. Como prefere seguir?</p>
          <div className="col">
            <button className="btn" onClick={() => { setConflict(null); loadNode(true); }}>Ver a versão atual e descartar as minhas alterações</button>
            <button className="btn primary" onClick={() => { setNode((n) => ({ ...n, rev: conflict.rev })); nodeRef.current = { ...nodeRef.current, rev: conflict.rev }; setConflict(null); dirtyRef.current = true; save({ explicit: true, label: 'Mantida após conflito' }); }}>Manter as minhas (a versão da outra pessoa fica no histórico)</button>
          </div>
        </Modal>
      )}
      {verDlg && <SaveVersion onClose={() => setVerDlg(false)} onSave={(label) => { setVerDlg(false); save({ explicit: true, label }); }} />}
    </>
  );
});
export default ChapterPane;
const mm2 = (mm) => mm * 3.7795;

function TitleBox({ value, onChange, onBlur, readOnly }) {
  const ref = useRef();
  useEffect(() => { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }, [value]);
  return <textarea ref={ref} rows={1} className="title-input" value={value} readOnly={readOnly} aria-label="Título do capítulo" onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))} onBlur={onBlur} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />;
}
function SaveVersion({ onClose, onSave }) {
  const [label, setLabel] = useState('');
  return (
    <Modal onClose={onClose} label="Salvar versão">
      <h2>Salvar versão</h2>
      <p className="muted" style={{ margin: 0 }}>O texto já é salvo automaticamente. “Salvar versão” marca este momento no histórico, para você voltar a ele quando quiser.</p>
      <label className="field">Descrição (opcional)<input className="input" autoFocus value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex.: revisada após reunião de 02/12" onKeyDown={(e) => e.key === 'Enter' && onSave(label || null)} /></label>
      <div className="row"><span className="spacer" /><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={() => onSave(label || null)}>Salvar versão</button></div>
    </Modal>
  );
}
