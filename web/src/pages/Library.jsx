import { useEffect, useState } from 'react';
import { api, Link, navigate, toast, when, ROLE } from '../lib/api.jsx';
import { useMe } from '../App.jsx';
import { Icon, Avatar, Cover, Modal, Spinner, Orbits } from '../components/ui.jsx';
import { AppHeader } from '../components/Header.jsx';
import ImportDialog from '../components/ImportDialog.jsx';

export default function Library() {
  const { me } = useMe();
  const [books, setBooks] = useState(null);
  const [dlg, setDlg] = useState(null);
  const [nb, setNb] = useState({ title: '', subtitle: '' });
  const load = () => api.get('/api/books').then(setBooks).catch((e) => toast(e.message, 'bad'));
  useEffect(() => { load(); }, []);
  const create = async () => { try { const b = await api.post('/api/books', nb); navigate(`/livro/${b.id}`); } catch (e) { toast(e.message, 'bad'); } };

  return (
    <div style={{ minHeight: '100%' }}>
      <AppHeader>{me.is_admin && <Link to="/pessoas" className="btn ghost hide-sm" style={{ color: 'var(--ink)' }}><Icon name="users" /> Pessoas e acessos</Link>}</AppHeader>
      <main style={{ maxWidth: 1180, margin: '0 auto', padding: '44px 28px 80px', position: 'relative' }}>
        <Orbits size={420} style={{ right: -140, top: -60, opacity: 0.7 }} />
        <div className="row wrap" style={{ alignItems: 'flex-end', gap: 16, marginBottom: 32, position: 'relative' }}>
          <div className="grow" style={{ minWidth: 280 }}>
            <p className="upper" style={{ color: 'var(--accent)', margin: '0 0 10px' }}>Biblioteca</p>
            <h1 style={{ fontSize: 44, fontWeight: 700, lineHeight: 1.05 }}>Meus livros</h1>
            <p className="muted" style={{ margin: '10px 0 0', fontSize: 15 }}>Livros que você organiza ou em que foi convidado a escrever.</p>
          </div>
          {me.is_admin && <>
            <button className="btn" onClick={() => setDlg('import')}><Icon name="upload" /> Importar livro do Word</button>
            <button className="btn primary" onClick={() => setDlg('new')}><Icon name="plus" /> Novo livro</button>
          </>}
        </div>
        {!books ? <Spinner /> : books.length === 0 ? (
          <div className="empty card" style={{ position: 'relative' }}>
            <h2 style={{ fontSize: 24, color: 'var(--ink)' }}>Nenhum livro ainda</h2>
            <p>{me.is_admin ? 'Crie um livro em branco ou importe um arquivo do Word.' : 'Quando o organizador convidar você para um livro, ele aparece aqui.'}</p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 20, position: 'relative' }}>
            {books.map((b) => (
              <Link key={b.id} to={`/livro/${b.id}`} className="card book-card" style={{ display: 'flex', gap: 20, padding: 20, color: 'var(--ink)', transition: 'box-shadow .15s, transform .15s' }}>
                <Cover title={b.title} />
                <div className="col grow" style={{ gap: 6 }}>
                  <div className="serif" style={{ fontSize: 20, fontWeight: 600, lineHeight: 1.22 }}>{b.title}</div>
                  {b.subtitle && <div className="muted small">{b.subtitle}</div>}
                  <div className="row wrap" style={{ gap: 6 }}><span className="chip accent">{ROLE[b.role]}</span></div>
                  <div className="muted small">{b.chapters} capítulos · {b.words.toLocaleString('pt-BR')} palavras</div>
                  <div className="row" style={{ marginTop: 'auto', gap: 10 }}>
                    <div className="avatars">{b.people.slice(0, 5).map((p) => <Avatar key={p.id} user={p} />)}</div>
                    {b.people.length > 5 && <span className="muted small">+{b.people.length - 5}</span>}
                    <span className="muted small grow" style={{ textAlign: 'right' }}>{b.last_edit ? `${b.last_edit.by?.split(' ')[0] || ''} · ${when(b.last_edit.at)}` : ''}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
      <style>{`.book-card:hover{box-shadow:var(--shadow-page);transform:translateY(-2px)}`}</style>
      {dlg === 'import' && <ImportDialog onClose={() => setDlg(null)} onDone={load} />}
      {dlg === 'new' && (
        <Modal onClose={() => setDlg(null)} label="Novo livro">
          <h2>Novo livro</h2>
          <label className="field">Título<input className="input" autoFocus value={nb.title} onChange={(e) => setNb({ ...nb, title: e.target.value })} /></label>
          <label className="field">Subtítulo (opcional)<input className="input" value={nb.subtitle} onChange={(e) => setNb({ ...nb, subtitle: e.target.value })} /></label>
          <div className="row"><span className="spacer" /><button className="btn" onClick={() => setDlg(null)}>Cancelar</button><button className="btn primary" onClick={create} disabled={!nb.title.trim()}>Criar livro</button></div>
        </Modal>
      )}
    </div>
  );
}
