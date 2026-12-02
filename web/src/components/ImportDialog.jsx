// Importar um .docx: lê no navegador, mostra seções/capítulos encontrados, envia ao livro.
import { useState } from 'react';
import { api, navigate, toast } from '../lib/api.jsx';
import { Modal, Icon } from './ui.jsx';
import { fontFromWord } from '../lib/book.js';

export default function ImportDialog({ book = null, onClose, onDone }) {
  const [file, setFile] = useState(null);
  const [items, setItems] = useState(null);
  const [stats, setStats] = useState(null);
  const [page, setPage] = useState(null);
  const [splits, setSplits] = useState(null); const [split, setSplit] = useState('h1');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');

  const read = async (f) => {
    setFile(f); setErr(''); setBusy('Lendo o arquivo…'); setItems(null);
    try {
      setBusy('Enviando e convertendo o arquivo… (manuais grandes levam alguns segundos)');
      const res = await api.upload('/api/import/docx', new Blob([await f.arrayBuffer()], { type: 'application/octet-stream' }));
      setItems(res.items.map((it) => ({ ...it, on: true }))); setStats(res.stats); setSplits(res.splits || null); setSplit(res.split || 'h1'); setPage(res.page || null); if (res.title) setTitle(res.title);
      if (!res.title) setTitle(f.name.replace(/\.docx$/i, '').replace(/[_-]+/g, ' ').replace(/\s+v\d+$/i, '').trim());
    } catch (e) { console.error(e); setErr('Não consegui ler este arquivo. Ele é um .docx do Word?'); }
    finally { setBusy(''); }
  };
  const go = async () => {
    setErr('');
    try {
      let target = book;
      if (!target) {
        setBusy('Criando o livro…'); target = await api.post('/api/books', { title: title || 'Livro importado' });
        if (page) { // mesma página e fonte do Word; tamanho de letra começa em 12 (ajustável)
          const isA4 = Math.abs(page.w - 210) < 2 && Math.abs(page.h - 297) < 2;
          const word = { format: isA4 ? 'a4' : 'custom', pageW: page.w, pageH: page.h, margins: 'custom', marginsMm: page.margins, font: fontFromWord(page.font), fontSize: page.size || 11, lineHeight: 1.2 };
          await api.patch(`/api/books/${target.id}`, { settings: { ...word, fontSize: 12, wordLayout: word, cover: false, tocPosition: 'afterFirst' } }).catch(() => {});
        }
      }
      setBusy('Gravando capítulos…');
      const chosen = items.filter((it) => it.on).map(({ on, ...it }) => it);
      // envia em lotes para não estourar o limite
      let sent = 0; const batch = [];
      const flush = async () => { if (batch.length) { await api.post(`/api/books/${target.id}/import`, { items: batch.splice(0), fileName: file.name }); } };
      let size = 0;
      for (const it of chosen) { batch.push(it); size += it.html.length; sent++; if (size > 8e6) { await flush(); size = 0; setBusy(`Gravando capítulos (${sent}/${chosen.length})…`); } }
      await flush();
      toast(`${chosen.length} itens importados`); onDone?.(target); navigate(`/livro/${target.id}`);
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const chooseSplit = (k) => { if (!splits?.[k] || k === split) return; setSplit(k); setItems(splits[k].map((it) => ({ ...it, on: true }))); };
  const count = (list) => ({ pt: list.filter((i) => i.kind === 'part').length, ch: list.filter((i) => i.kind === 'chapter').length });
  const upd = (i, patch) => setItems(items.map((it, k) => (k === i ? { ...it, ...patch } : it)));
  const nCh = items?.filter((i) => i.on && i.kind === 'chapter').length || 0; const nPt = items?.filter((i) => i.on && i.kind === 'part').length || 0;

  return (
    <Modal onClose={busy ? null : onClose} wide={!!items} label="Importar do Word">
      <div className="row"><h2 className="grow">Importar do Word</h2><button className="icon-btn" onClick={onClose} aria-label="Fechar" disabled={!!busy}><Icon name="x" /></button></div>
      {!items && (
        <label style={{ border: '1.5px dashed var(--line-strong)', borderRadius: 12, padding: '36px 20px', textAlign: 'center', cursor: 'pointer', background: 'var(--white)' }}>
          <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr" onChange={(e) => e.target.files[0] && read(e.target.files[0])} />
          <Icon name="upload" size={28} style={{ color: 'var(--accent)' }} />
          <div className="serif" style={{ fontSize: 19, fontWeight: 600, marginTop: 8 }}>{busy || 'Escolha um arquivo .docx'}</div>
          <div className="muted small" style={{ marginTop: 6 }}>O livro é separado pelos títulos do Word ("Título 1"). Tabelas, cores, listas e imagens são mantidas.</div>
        </label>
      )}
      {items && (
        <>
          <div className="banner info"><Icon name="check" /><span>Encontrei <b>{nPt} seções</b> e <b>{nCh} capítulos</b> · {stats.tables.toLocaleString('pt-BR')} tabelas · {stats.images} imagem(ns). Desmarque o que não quiser importar.</span></div>
          {splits?.h2 && (
            <div className="card" style={{ padding: '10px 12px' }}>
              <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Como dividir o livro</div>
              {[['h1', 'Cada "Título 1" do Word é um capítulo'], ['h2', 'Cada "Título 1" é uma seção e cada "Título 2" é um capítulo']].map(([k, lbl]) => { const c = count(splits[k]); return (
                <label key={k} className="row" style={{ gap: 8, padding: '4px 0', cursor: 'pointer' }}>
                  <input type="radio" name="split" checked={split === k} onChange={() => chooseSplit(k)} style={{ accentColor: 'var(--accent)' }} />
                  <span className="grow">{lbl}</span><span className="muted small">{c.pt} seções · {c.ch} capítulos</span>
                </label>); })}
              <div className="muted small" style={{ marginTop: 4 }}>Se os capítulos ficaram grandes demais, escolha a segunda opção. Ao trocar, a lista abaixo é refeita.</div>
            </div>
          )}
          {!book && <label className="field">Título do novo livro<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>}
          {book && <div className="muted">Os itens serão acrescentados ao fim de <b>{book.title}</b>.</div>}
          <div className="card" style={{ maxHeight: '46vh', overflow: 'auto' }}>
            {items.map((it, i) => (
              <div key={i} className="row" style={{ padding: '6px 12px', borderBottom: '1px solid var(--line-2)', paddingLeft: it.kind === 'part' ? 12 : 34, background: it.kind === 'part' ? 'var(--paper-2)' : undefined }}>
                <input type="checkbox" checked={it.on} onChange={(e) => upd(i, { on: e.target.checked })} aria-label={`Importar ${it.title}`} style={{ accentColor: 'var(--accent)', width: 16, height: 16 }} />
                {it.kind === 'part' && <span className="chip accent">{it.label || 'Seção'}</span>}
                <input className="input" style={{ height: 32, border: '1px solid transparent', background: 'transparent', fontWeight: it.kind === 'part' ? 600 : 400 }} value={it.title} onChange={(e) => upd(i, { title: e.target.value })} aria-label="Título" />
                {it.meta?.code && <span className="chip">{it.meta.code}</span>}
                <button className="btn ghost sm" onClick={() => upd(i, { kind: it.kind === 'part' ? 'chapter' : 'part' })} title="Alternar entre seção e capítulo">{it.kind === 'part' ? 'seção' : 'capítulo'}</button>
              </div>
            ))}
          </div>
          {err && <div className="banner bad">{err}</div>}
          <div className="row"><span className="muted small grow">{file?.name}</span><button className="btn" onClick={() => { setItems(null); setFile(null); setSplits(null); }} disabled={!!busy}>Outro arquivo</button><button className="btn primary" onClick={go} disabled={!!busy}>{busy || 'Importar'}</button></div>
        </>
      )}
      {!items && err && <div className="banner bad">{err}</div>}
    </Modal>
  );
}
