// Barra de formatação estilo Word.
import { useEffect, useReducer, useRef, useState } from 'react';
import { Icon } from '../components/ui.jsx';
import { FONTS } from '../lib/book.js';

const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 36];

const TEXT_COLORS = ['#1A1A1A', '#1F3A5F', '#2E7D8C', '#1E4620', '#6B1F12', '#5A4600', '#C2410C', '#6F6F6F', '#FFFFFF'];
const FILL_COLORS = ['#1F3A5F', '#2E7D8C', '#E8F1F4', '#EEF4FB', '#E6F2E1', '#FFF2CC', '#FFF4E5', '#FBE5E1', '#F4F8F1', '#FFFFFF'];
const HL = ['#FCE7A6', '#D9F0E1', '#DCEBFA', '#FBE0DC', '#EDE4F7'];

function Pop({ icon, label, children, active }) {
  const [open, setOpen] = useState(false); const ref = useRef();
  useEffect(() => { const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" className={`tb ${active ? 'on' : ''}`} aria-label={label} title={label} aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(!open)}>{icon}<Icon name="down" size={11} /></button>
      {open && <div className="tb-pop card" onClick={(e) => { if (e.target.closest('[data-close]')) setOpen(false); }}>{children}</div>}
    </div>
  );
}
const Swatches = ({ colors, onPick, none = 'Sem cor', onNone }) => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 28px)', gap: 6 }}>
    {colors.map((c) => <button key={c} data-close type="button" title={c} aria-label={c} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(c)} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--line-strong)', background: c, cursor: 'pointer' }} />)}
    {onNone && <button data-close type="button" onMouseDown={(e) => e.preventDefault()} onClick={onNone} className="btn ghost sm" style={{ gridColumn: 'span 5', justifyContent: 'center' }}>{none}</button>}
  </div>
);

export default function Toolbar({ editor, onImage, onNote, onPageBreakToggle, pageMode, onIndexTerm, bookFont, bookSize, zoom, onZoom }) {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => { if (!editor) return; editor.on('transaction', force); return () => editor.off('transaction', force); }, [editor]);
  if (!editor) return null;
  const c = () => editor.chain().focus();
  const B = ({ name, label, run, active, children, disabled }) => (
    <button type="button" className={`tb ${active ? 'on' : ''}`} aria-label={label} title={label} aria-pressed={!!active} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={run}>{children || <Icon name={name} size={17} />}</button>
  );
  const block = editor.isActive('heading', { level: 1 }) ? 'h1' : editor.isActive('heading', { level: 2 }) ? 'h2' : editor.isActive('heading', { level: 3 }) ? 'h3' : editor.isActive('heading', { level: 4 }) ? 'h4' : 'p';
  const inTable = editor.isActive('table');
  const setCellColor = (color) => {
    const cur = editor.getAttributes(editor.isActive('tableHeader') ? 'tableHeader' : 'tableCell').cellStyle || '';
    const next = (cur.replace(/background(-color)?\s*:[^;]+;?/gi, '').trim() + (color ? `;background:${color}` : '')).replace(/^;+/, '');
    c().setCellAttribute('cellStyle', next || null).run();
  };
  return (
    <div className="toolbar" role="toolbar" aria-label="Formatação">
      <B name="undo" label="Desfazer (Ctrl+Z)" run={() => c().undo().run()} disabled={!editor.can().undo()} />
      <B name="redo" label="Refazer (Ctrl+Shift+Z)" run={() => c().redo().run()} disabled={!editor.can().redo()} />
      <span className="divider" />
      <select className="tb-select" aria-label="Estilo do parágrafo" value={block} onChange={(e) => { const v = e.target.value; if (v === 'p') c().setParagraph().run(); else c().setHeading({ level: +v[1] }).run(); }}>
        <option value="p">Texto normal</option><option value="h1">Título 1</option><option value="h2">Título 2</option><option value="h3">Título 3</option><option value="h4">Título 4</option>
      </select>
      <select className="tb-select" style={{ width: 150 }} aria-label="Fonte" title="Fonte do trecho selecionado" value={Object.keys(FONTS).find((k) => FONTS[k].css === editor.getAttributes('textStyle').fontFamily) || ''} onChange={(e) => { const v = e.target.value; if (!v) c().unsetFontFamily().run(); else c().setFontFamily(FONTS[v].css).run(); }}>
        <option value="">Fonte do livro ({bookFont})</option>{Object.keys(FONTS).map((k) => <option key={k} value={k}>{k}</option>)}
      </select>
      <select className="tb-select" style={{ width: 78 }} aria-label="Tamanho da fonte" title="Tamanho do trecho selecionado (pt)" value={(editor.getAttributes('textStyle').fontSize || '').replace('pt', '')} onChange={(e) => { const v = e.target.value; if (!v) c().unsetFontSize().run(); else c().setFontSize(`${v}pt`).run(); }}>
        <option value="">{String(bookSize).replace('.', ',')} pt</option>{SIZES.map((v) => <option key={v} value={v}>{String(v).replace('.', ',')}</option>)}
      </select>
      <span className="divider" />
      <B label="Negrito (Ctrl+B)" run={() => c().toggleBold().run()} active={editor.isActive('bold')}><b style={{ fontSize: 15 }}>B</b></B>
      <B label="Itálico (Ctrl+I)" run={() => c().toggleItalic().run()} active={editor.isActive('italic')}><i className="serif" style={{ fontSize: 17 }}>I</i></B>
      <B label="Sublinhado (Ctrl+U)" run={() => c().toggleUnderline().run()} active={editor.isActive('underline')}><u style={{ fontSize: 15 }}>S</u></B>
      <B label="Tachado" run={() => c().toggleStrike().run()} active={editor.isActive('strike')}><s style={{ fontSize: 15 }}>ab</s></B>
      <B label="Sobrescrito" run={() => c().toggleSuperscript().run()} active={editor.isActive('superscript')}><span style={{ fontSize: 13 }}>x²</span></B>
      <B label="Subscrito" run={() => c().toggleSubscript().run()} active={editor.isActive('subscript')}><span style={{ fontSize: 13 }}>x₂</span></B>
      <Pop label="Cor do texto" icon={<span style={{ fontWeight: 700, borderBottom: `3px solid ${editor.getAttributes('textStyle').color || 'var(--ink)'}`, lineHeight: 1, fontSize: 15 }}>A</span>}>
        <div className="panel-title" style={{ marginBottom: 8 }}>Cor do texto</div>
        <Swatches colors={TEXT_COLORS} onPick={(col) => c().setColor(col).run()} onNone={() => c().unsetColor().run()} none="Cor automática" />
      </Pop>
      <Pop label="Realce" icon={<Icon name="marker" size={17} />} active={editor.isActive('highlight')}>
        <div className="panel-title" style={{ marginBottom: 8 }}>Realce</div>
        <Swatches colors={HL} onPick={(col) => c().toggleHighlight({ color: col }).run()} onNone={() => c().unsetHighlight().run()} none="Sem realce" />
      </Pop>
      <span className="divider" />
      <B name="alignL" label="Alinhar à esquerda" run={() => c().setTextAlign('left').run()} active={editor.isActive({ textAlign: 'left' })} />
      <B name="align" label="Centralizar" run={() => c().setTextAlign('center').run()} active={editor.isActive({ textAlign: 'center' })} />
      <B name="alignR" label="Alinhar à direita" run={() => c().setTextAlign('right').run()} active={editor.isActive({ textAlign: 'right' })} />
      <B name="alignJ" label="Justificar" run={() => c().setTextAlign('justify').run()} active={editor.isActive({ textAlign: 'justify' })} />
      <span className="divider" />
      <B name="list" label="Lista com marcadores" run={() => c().toggleBulletList().run()} active={editor.isActive('bulletList')} />
      <B name="olist" label="Lista numerada" run={() => c().toggleOrderedList().run()} active={editor.isActive('orderedList')} />
      <B name="quote" label="Citação" run={() => c().toggleBlockquote().run()} active={editor.isActive('blockquote')} />
      <Pop label="Tabela" icon={<Icon name="table" size={17} />} active={inTable}>
        <div className="col" style={{ gap: 2, minWidth: 210 }}>
          <button data-close className="btn ghost sm" onClick={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>Inserir tabela 3 × 3</button>
          {inTable && <>
            <div className="panel-title" style={{ margin: '8px 8px 2px' }}>Linhas e colunas</div>
            <button data-close className="btn ghost sm" onClick={() => c().addRowAfter().run()}>Linha abaixo</button>
            <button data-close className="btn ghost sm" onClick={() => c().addColumnAfter().run()}>Coluna à direita</button>
            <button data-close className="btn ghost sm" onClick={() => c().deleteRow().run()}>Apagar linha</button>
            <button data-close className="btn ghost sm" onClick={() => c().deleteColumn().run()}>Apagar coluna</button>
            <button data-close className="btn ghost sm" onClick={() => c().mergeOrSplit().run()}>Mesclar / dividir células</button>
            <button data-close className="btn ghost sm" onClick={() => c().toggleHeaderRow().run()}>Linha de cabeçalho</button>
            <div className="panel-title" style={{ margin: '8px 8px 6px' }}>Cor da célula</div>
            <div style={{ padding: '0 8px 6px' }}><Swatches colors={FILL_COLORS} onPick={setCellColor} onNone={() => setCellColor(null)} none="Sem cor" /></div>
            <button data-close className="btn ghost sm danger" onClick={() => c().deleteTable().run()}>Apagar tabela</button>
          </>}
        </div>
      </Pop>
      <B name="image" label="Inserir imagem" run={onImage} />
      <B name="link" label="Link" active={editor.isActive('link')} run={() => { const prev = editor.getAttributes('link').href || ''; const url = window.prompt('Endereço do link (vazio para remover):', prev); if (url === null) return; if (!url) c().unsetLink().run(); else c().setLink({ href: url }).run(); }} />
      <B name="break" label="Quebra de página" run={() => c().setPageBreak().run()} />
      <B name="users" label="Inserir lista automática de autores e revisores (pessoas com acesso ao livro)" run={() => c().insertAuthorsList().run()} />
      <B name="clear" label="Limpar formatação" run={() => c().unsetAllMarks().clearNodes().run()} />
      <span className="spacer" />
      {onIndexTerm && <B name="hash" label="Adicionar seleção ao índice remissivo" run={onIndexTerm} />}
      <select className="tb-select" style={{ width: 76 }} aria-label="Zoom" title="Zoom da página" value={zoom} onChange={(e) => onZoom(+e.target.value)}>{[50, 75, 90, 100, 110, 125, 150, 200].map((z) => <option key={z} value={z}>{z}%</option>)}</select>
      <button type="button" className={`tb wide ${pageMode ? 'on' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={onPageBreakToggle} title="Mostrar o capítulo no tamanho da página do livro, com as quebras de página"><Icon name="file" size={16} /> Quebras</button>
      {onNote && <button type="button" className="tb wide note" onMouseDown={(e) => e.preventDefault()} onClick={onNote}><Icon name="note" size={16} /> Nota na margem</button>}
    </div>
  );
}
