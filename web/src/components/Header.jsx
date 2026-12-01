import { useState } from 'react';
import { api, Link, navigate, toast } from '../lib/api.jsx';
import { useMe } from '../App.jsx';
import { Brand, Avatar, Icon, Modal } from './ui.jsx';

export function UserMenu() {
  const { me, setMe } = useMe();
  const [open, setOpen] = useState(false); const [pw, setPw] = useState(null);
  const logout = async () => { await api.post('/api/logout'); setMe(null); navigate('/entrar'); };
  return (
    <div style={{ position: 'relative' }}>
      <button className="btn ghost" style={{ padding: '0 6px 0 4px' }} onClick={() => setOpen(!open)} aria-expanded={open}><Avatar user={me} /><span className="hide-sm">{me.name.split(' ')[0]}</span><Icon name="down" size={14} /></button>
      {open && (
        <div className="card" style={{ position: 'absolute', right: 0, top: 44, width: 220, padding: 6, boxShadow: 'var(--shadow-pop)', zIndex: 30 }} onMouseLeave={() => setOpen(false)}>
          <div style={{ padding: '8px 10px' }}><div style={{ fontWeight: 600 }}>{me.name}</div><div className="muted small">{me.email}</div></div>
          {me.is_admin && <Link to="/pessoas" className="btn ghost" style={{ width: '100%', color: 'var(--ink)' }}><Icon name="users" /> Pessoas e acessos</Link>}
          <button className="btn ghost" style={{ width: '100%' }} onClick={() => { setPw(''); setOpen(false); }}><Icon name="key" /> Trocar minha senha</button>
          <button className="btn ghost" style={{ width: '100%' }} onClick={logout}><Icon name="logout" /> Sair</button>
        </div>
      )}
      {pw != null && (
        <Modal onClose={() => setPw(null)} label="Trocar senha">
          <h2>Trocar minha senha</h2>
          <label className="field">Nova senha (mínimo 8 caracteres)<input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <div className="row"><span className="spacer" /><button className="btn" onClick={() => setPw(null)}>Cancelar</button>
            <button className="btn primary" onClick={async () => { try { await api.patch(`/api/users/${me.id}`, { password: pw }); toast('Senha alterada. Entre novamente.'); setMe(null); navigate('/entrar'); } catch (e) { toast(e.message, 'bad'); } }}>Salvar</button></div>
        </Modal>
      )}
    </div>
  );
}

export function AppHeader({ children }) {
  return (
    <header className="topbar">
      <Link to="/" aria-label="Início"><Brand /></Link>
      <span className="spacer" />
      {children}
      <UserMenu />
    </header>
  );
}
