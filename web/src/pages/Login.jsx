import { useEffect, useState } from 'react';
import { api, navigate } from '../lib/api.jsx';
import { Brand, Orbits } from '../components/ui.jsx';

export default function Login({ onLogin }) {
  const [setup, setSetup] = useState(false);
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/api/setup').then((r) => setSetup(r.needed)).catch(() => {}); }, []);
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api.post(setup ? '/api/setup' : '/api/login', f); navigate('/', { replace: true }); await onLogin(); }
    catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <div style={{ minHeight: '100%', display: 'flex', flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 480px', background: 'var(--ink)', color: '#F3F4F6', padding: 'clamp(32px, 6vw, 64px)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 40, position: 'relative', overflow: 'hidden', minHeight: 360 }}>
        <Orbits tone="dark" size={620} style={{ right: -220, bottom: -200 }} />
        <Brand sub={false} onDark />
        <p className="serif" style={{ margin: 0, maxWidth: 520, fontSize: 'clamp(32px, 4vw, 46px)', lineHeight: 1.1, fontWeight: 700, position: 'relative' }}>
          Um livro, muitas mãos, <i style={{ color: '#F0A57C', fontWeight: 600 }}>nenhuma</i> versão perdida.
        </p>
        <span style={{ fontSize: 13, color: '#9AA3AF', position: 'relative' }}>Improbabilis Labs · by Fabio Bombarda</span>
      </div>
      <div style={{ flex: '1 1 420px', background: 'var(--paper-2)', display: 'grid', placeItems: 'center', padding: '48px 24px' }}>
        <form onSubmit={submit} style={{ width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <h1 style={{ fontSize: 32 }}>{setup ? 'Primeiro acesso' : 'Entrar'}</h1>
          <p className="muted" style={{ margin: 0, fontSize: 15 }}>{setup ? 'Crie a conta do administrador. Depois você cadastra os autores e revisores.' : 'Use o e-mail e a senha que o organizador do livro criou para você.'}</p>
          {setup && <label className="field">Seu nome<input className="input" value={f.name} onChange={set('name')} required autoComplete="name" /></label>}
          <label className="field">E-mail<input className="input" type="email" value={f.email} onChange={set('email')} required autoComplete="email" placeholder="voce@exemplo.com" /></label>
          <label className="field">Senha<input className="input" type="password" value={f.password} onChange={set('password')} required minLength={setup ? 8 : undefined} autoComplete={setup ? 'new-password' : 'current-password'} /></label>
          {err && <div className="banner bad" role="alert">{err}</div>}
          <button className="btn primary" style={{ height: 46, justifyContent: 'center', fontSize: 15 }} disabled={busy}>{busy ? 'Entrando…' : setup ? 'Criar e entrar' : 'Entrar'}</button>
          {!setup && <p className="muted small" style={{ margin: 0 }}>Esqueceu a senha? Peça ao organizador para redefini-la.</p>}
        </form>
      </div>
    </div>
  );
}
