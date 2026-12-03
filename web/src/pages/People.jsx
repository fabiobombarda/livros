// Pessoas, permissões por livro e capítulo, registro de atividade e chaves dos conectores do Claude.
import { useEffect, useState } from 'react';
import { api, Link, toast, when, ROLE, navigate } from '../lib/api.jsx';
import { useMe } from '../App.jsx';
import { Icon, Avatar, Modal, Spinner } from '../components/ui.jsx';
import { AppHeader } from '../components/Header.jsx';
import '../editor/editor.css';
import { TITLES, FUNCS, fullName } from '../lib/book.js';

const ROLES = [['none', 'Não participa'], ['viewer', 'Só visualiza'], ['editor_some', 'Edita capítulos escolhidos'], ['editor_all', 'Edita o livro todo']];
const genPass = () => { const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint32Array(12)); return [...r].map((x) => a[x % a.length]).join(''); };

export default function People({ bookId = null }) {
  const { me } = useMe();
  const [users, setUsers] = useState(null); const [books, setBooks] = useState([]); const [details, setDetails] = useState({});
  const [sel, setSel] = useState(null); const [tab, setTab] = useState('acesso'); const [dlg, setDlg] = useState(null); const [log, setLog] = useState(null);
  const load = async () => {
    const [u, b] = await Promise.all([api.get('/api/users'), api.get('/api/books')]);
    const manageable = b.filter((x) => x.role === 'owner' || x.role === 'admin');
    const shown = bookId ? manageable.filter((x) => x.id === bookId) : manageable;
    const det = {}; for (const x of shown) det[x.id] = await api.get(`/api/books/${x.id}`);
    setUsers(u); setBooks(shown); setDetails(det); if (!sel) setSel(u.find((x) => x.id !== me.id && !x.is_bot)?.id || u[0]?.id);
  };
  useEffect(() => { load().catch((e) => toast(e.message, 'bad')); }, [bookId]);
  useEffect(() => { if (tab !== 'registro') return; (bookId ? api.get(`/api/books/${bookId}/activity`) : me.is_admin ? api.get('/api/activity') : Promise.resolve([])).then(setLog).catch(() => setLog([])); }, [tab, bookId]);
  if (!users) return <Spinner />;
  if (!me.is_admin && !books.length) return <div className="empty"><h2>Sem permissão</h2><Link to="/">Voltar</Link></div>;
  const u = users.find((x) => x.id === sel);
  const book = bookId ? details[bookId] : null;
  const roleIn = (b, uid) => (b.owner.id === uid ? 'owner' : b.members.find((m) => m.id === uid)?.role || 'none');
  const setRole = async (bid, uid, role) => { try { await api.put(`/api/books/${bid}/members/${uid}`, { role }); setDetails({ ...details, [bid]: await api.get(`/api/books/${bid}`) }); toast('Permissão atualizada'); } catch (e) { toast(e.message, 'bad'); } };
  const toggleCh = async (b, uid, nid, on) => {
    const cur = b.nodes.filter((n) => n.editors.includes(uid)).map((n) => n.id); const next = on ? [...cur, nid] : cur.filter((x) => x !== nid);
    try { await api.put(`/api/books/${b.id}/members/${uid}/chapters`, { nodeIds: next }); setDetails({ ...details, [b.id]: await api.get(`/api/books/${b.id}`) }); } catch (e) { toast(e.message, 'bad'); }
  };
  const list = users.filter((x) => !bookId || true);

  return (
    <div style={{ minHeight: '100%' }}>
      <AppHeader>{bookId && <Link to={`/livro/${bookId}`} className="btn ghost" style={{ color: 'var(--ink)' }}><Icon name="back" /> Voltar ao livro</Link>}</AppHeader>
      <main style={{ maxWidth: 1320, margin: '0 auto', padding: '32px 24px 80px' }}>
        <div className="row wrap" style={{ marginBottom: 22, gap: 14, alignItems: 'flex-end' }}>
          <div className="grow"><p className="upper" style={{ color: 'var(--accent)', margin: '0 0 8px' }}>{book ? book.title : 'Administração'}</p><h1 style={{ fontSize: 36 }}>Pessoas, permissões e registro</h1></div>
          <div className="seg"><button className={tab === 'acesso' ? 'on' : ''} onClick={() => setTab('acesso')}>Permissões</button><button className={tab === 'registro' ? 'on' : ''} onClick={() => setTab('registro')}>Registro de atividade</button>{me.is_admin && <button className={tab === 'claude' ? 'on' : ''} onClick={() => setTab('claude')}>Acesso do Claude</button>}</div>
          {me.is_admin && <button className="btn primary" onClick={() => setDlg({ name: '', email: '', password: genPass() })}><Icon name="plus" /> Novo participante</button>}
        </div>

        {tab === 'acesso' && (
          <div className="row" style={{ alignItems: 'flex-start', gap: 20, flexWrap: 'wrap' }}>
            <section className="card" style={{ flex: '1 1 280px', maxWidth: 330, padding: 8 }}>
              <div className="panel-title" style={{ padding: '8px 10px' }}>{list.length} participantes</div>
              {list.map((x) => (
                <button key={x.id} onClick={() => setSel(x.id)} className="tree-ch" style={{ margin: 0, width: '100%', minHeight: 52, ...(x.id === sel ? { background: 'var(--accent-soft)', boxShadow: 'inset 3px 0 0 var(--accent)' } : {}) }}>
                  <Avatar user={x} size="lg" />
                  <span className="grow"><span style={{ display: 'block', fontWeight: 500 }}>{fullName(x)}</span><span className="muted small">{x.is_bot ? 'Assistente de IA' : x.is_admin ? 'Administrador' : x.active === false ? 'Acesso bloqueado' : book ? ROLE[roleIn(book, x.id)] || 'Não participa' : x.email}</span></span>
                </button>
              ))}
            </section>
            {u && (
              <section style={{ flex: '999 1 520px', minWidth: 0 }} className="col">
                <div className="card" style={{ padding: '20px 24px' }}>
                  <div className="row wrap" style={{ gap: 14 }}>
                    <Avatar user={u} size="lg" />
                    <div className="grow"><div className="serif" style={{ fontSize: 24, fontWeight: 700 }}>{fullName(u)}</div><div className="muted small">{u.specialty ? `${u.specialty} · ` : ''}{u.email || ''}{u.last_login ? ` · último acesso ${when(u.last_login)}` : u.is_bot ? ' · entra pelos conectores' : ' · nunca entrou'}</div></div>
                    {me.is_admin && !u.is_bot && u.id !== me.id && <>
                      <button className="btn" onClick={async () => { const p = window.prompt(`Nova senha para ${u.name} (mínimo 8 caracteres):`, genPass()); if (!p) return; try { await api.patch(`/api/users/${u.id}`, { password: p }); toast('Senha redefinida. Envie a nova senha à pessoa.'); } catch (e) { toast(e.message, 'bad'); } }}><Icon name="key" /> Redefinir senha</button>
                      <button className={`btn ${u.active ? 'danger' : ''}`} onClick={async () => { try { await api.patch(`/api/users/${u.id}`, { active: !u.active }); load(); } catch (e) { toast(e.message, 'bad'); } }}>{u.active ? 'Bloquear acesso' : 'Reativar acesso'}</button>
                    </>}
                  </div>
                </div>
                <Changes user={u} />
                {me.is_admin && !u.is_bot && <Identity key={u.id} u={u} onSaved={load} />}
                {books.map((bl) => {
                  const b = details[bl.id]; if (!b) return null;
                  const role = roleIn(b, u.id);
                  return (
                    <div key={b.id} className="card" style={{ padding: '18px 22px' }}>
                      <div className="row wrap" style={{ gap: 10, marginBottom: role === 'editor_some' ? 14 : 0 }}>
                        <div className="grow"><div className="serif" style={{ fontSize: 18, fontWeight: 600 }}>{b.title}</div><div className="muted small">{b.nodes.filter((n) => n.kind === 'chapter').length} capítulos</div></div>
                        {role === 'owner' ? <span className="chip accent">Organizador</span> : (
                          <div className="seg">{ROLES.map(([k, l]) => <button key={k} className={role === k ? 'on' : ''} onClick={() => setRole(b.id, u.id, k)}>{l}</button>)}</div>
                        )}
                        {role !== 'none' && !u.is_bot && (
                          <label className="row small" style={{ gap: 6 }} title="Como esta pessoa aparece na lista de autores do livro">Função no livro
                            <input className="input" list="funcs" style={{ width: 150, height: 34 }} defaultValue={(role === 'owner' ? b.owner.func : b.members.find((m) => m.id === u.id)?.func) || ''} placeholder="Autor, Revisora…"
                              onBlur={async (e) => { try { await api.put(`/api/books/${b.id}/members/${u.id}/func`, { func: e.target.value }); setDetails({ ...details, [b.id]: await api.get(`/api/books/${b.id}`) }); toast('Função salva'); } catch (er) { toast(er.message, 'bad'); } }} />
                          </label>
                        )}
                      </div>
                      {role === 'editor_some' && (
                        <div style={{ border: '1px solid var(--line)', borderRadius: 10, maxHeight: 420, overflow: 'auto' }}>
                          <table className="tbl"><thead><tr><th>Capítulo</th><th style={{ width: 110, textAlign: 'center' }}>Edita e anota</th></tr></thead><tbody>
                            {b.nodes.map((n) => n.kind === 'part'
                              ? <tr key={n.id}><td colSpan={2} style={{ background: 'var(--paper-2)', color: 'var(--accent)', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em' }}>{n.label ? `${n.label} · ` : ''}{n.title}</td></tr>
                              : <tr key={n.id}><td>{n.meta?.code && <span className="muted small" style={{ marginRight: 8 }}>{n.meta.code}</span>}{n.title}</td><td style={{ textAlign: 'center' }}><input type="checkbox" aria-label={`Edita ${n.title}`} style={{ width: 17, height: 17, accentColor: 'var(--accent)' }} checked={n.editors.includes(u.id)} onChange={(e) => toggleCh(b, u.id, n.id, e.target.checked)} /></td></tr>)}
                          </tbody></table>
                        </div>
                      )}
                      {role === 'editor_some' && <div className="muted small" style={{ marginTop: 8 }}>Nos demais capítulos, {u.name.split(' ')[0]} pode ler, mas não editar.</div>}
                    </div>
                  );
                })}
              </section>
            )}
          </div>
        )}

        {tab === 'registro' && (
          <div className="card" style={{ overflow: 'hidden' }}>
            {!log ? <Spinner /> : (
              <div style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th style={{ width: 150 }}>Quando</th><th style={{ width: 170 }}>Quem</th><th>O quê</th>{!bookId && <th>Livro</th>}<th>Capítulo / detalhe</th></tr></thead><tbody>
                {log.map((a) => <tr key={a.id}><td className="muted">{when(a.created_at)}</td><td><b style={{ fontWeight: 500 }}>{a.user_name || '—'}</b>{a.via && a.via !== 'web' && <span className="chip accent" style={{ marginLeft: 6, height: 20 }}>✦ {a.via === 'claude' ? 'conector' : 'manutenção'}</span>}</td><td>{a.action}</td>{!bookId && <td className="muted">{a.book_title || ''}</td>}<td className="muted">{a.node_title || a.detail || ''}</td></tr>)}
                {!log.length && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 30 }}>Nada registrado ainda.</td></tr>}
              </tbody></table></div>
            )}
          </div>
        )}

        {tab === 'claude' && me.is_admin && <ClaudeAccess users={users} books={books} details={details} onChanged={load} setRole={setRole} />}
      </main>

      <datalist id="funcs">{FUNCS.map((f) => <option key={f} value={f} />)}</datalist>
      {dlg && (
        <Modal onClose={() => setDlg(null)} label="Novo participante">
          <h2>Novo participante</h2>
          <div className="row" style={{ alignItems: 'flex-end' }}><label className="field" style={{ width: 130 }}>Título<select className="select" value={dlg.title || ''} onChange={(e) => setDlg({ ...dlg, title: e.target.value })}>{TITLES.map((x) => <option key={x} value={x}>{x || '—'}</option>)}</select></label>
          <label className="field grow">Especialidade / área<input className="input" value={dlg.specialty || ''} onChange={(e) => setDlg({ ...dlg, specialty: e.target.value })} placeholder="Medicina Intensiva" /></label></div>
          <label className="field">Nome<input className="input" autoFocus value={dlg.name} onChange={(e) => setDlg({ ...dlg, name: e.target.value })} placeholder="Dra. Ana Ribeiro" /></label>
          <label className="field">E-mail (é o login)<input className="input" type="email" value={dlg.email} onChange={(e) => setDlg({ ...dlg, email: e.target.value })} /></label>
          <label className="field">Senha inicial<div className="row"><input className="input" value={dlg.password} onChange={(e) => setDlg({ ...dlg, password: e.target.value })} /><button className="btn" onClick={() => setDlg({ ...dlg, password: genPass() })}>Gerar</button></div></label>
          <p className="muted small" style={{ margin: 0 }}>Envie o e-mail e a senha à pessoa. Depois, escolha em quais livros e capítulos ela participa.</p>
          <div className="row"><span className="spacer" /><button className="btn" onClick={() => setDlg(null)}>Cancelar</button>
            <button className="btn primary" onClick={async () => { try { const n = await api.post('/api/users', dlg); toast('Participante criado'); setDlg(null); await load(); setSel(n.id); navigator.clipboard?.writeText(`Acesso à plataforma Livros\nEndereço: ${location.origin}\nE-mail: ${dlg.email}\nSenha: ${dlg.password}`).then(() => toast('Dados de acesso copiados para enviar')); } catch (e) { toast(e.message, 'bad'); } }}>Criar participante</button></div>
        </Modal>
      )}
    </div>
  );
}

function Identity({ u, onSaved }) {
  const [t, setT] = useState(u.title || ''); const [sp, setSp] = useState(u.specialty || ''); const [nm, setNm] = useState(u.name);
  const dirty = t !== (u.title || '') || sp !== (u.specialty || '') || nm !== u.name;
  return (
    <div className="card" style={{ padding: '16px 22px' }}>
      <div className="row wrap" style={{ gap: 10, alignItems: 'flex-end' }}>
        <label className="field" style={{ width: 130 }}>Título<select className="select" value={t} onChange={(e) => setT(e.target.value)}>{TITLES.map((x) => <option key={x} value={x}>{x || '—'}</option>)}</select></label>
        <label className="field grow" style={{ minWidth: 200 }}>Nome<input className="input" value={nm} onChange={(e) => setNm(e.target.value)} /></label>
        <label className="field grow" style={{ minWidth: 200 }}>Especialidade / área<input className="input" value={sp} onChange={(e) => setSp(e.target.value)} placeholder="Medicina Intensiva, Infectologia…" /></label>
        <button className="btn primary" disabled={!dirty || !nm.trim()} onClick={async () => { try { await api.patch(`/api/users/${u.id}`, { title: t, specialty: sp, name: nm }); toast('Identificação salva'); onSaved(); } catch (e) { toast(e.message, 'bad'); } }}>Salvar</button>
      </div>
      <div className="muted small" style={{ marginTop: 8 }}>Aparece assim no livro: <b>{fullName({ ...u, title: t, name: nm })}</b>{sp ? ` — ${sp}` : ''}</div>
    </div>
  );
}

const KIND = { auto: 'Editou', save: 'Salvou versão', import: 'Importou', restore: 'Restaurou versão', create: 'Criou' };
function Changes({ user }) {
  const [d, setD] = useState(null); const [open, setOpen] = useState(true);
  useEffect(() => { setD(null); api.get(`/api/users/${user.id}/changes`).then(setD).catch(() => setD({ versions: [], notes: [] })); }, [user.id]);
  return (
    <div className="card" style={{ padding: '18px 22px' }}>
      <div className="row" style={{ marginBottom: open ? 12 : 0 }}>
        <div className="grow"><div className="serif" style={{ fontSize: 18, fontWeight: 600 }}>Alterações feitas por {user.name.split(' ')[0]}</div>
          <div className="muted small">{d ? `${d.versions.length} alterações em capítulos · ${d.notes.length} notas` : 'carregando…'} · clique para ver exatamente o que mudou</div></div>
        <button className="btn sm ghost" onClick={() => setOpen(!open)}>{open ? 'Recolher' : 'Mostrar'}</button>
      </div>
      {open && d && (d.versions.length === 0 ? <div className="muted small">Nenhuma alteração ainda.</div> : (
        <div style={{ border: '1px solid var(--line)', borderRadius: 10, maxHeight: 380, overflow: 'auto' }}>
          <table className="tbl"><thead><tr><th style={{ width: 130 }}>Quando</th><th>Capítulo</th><th style={{ width: 150 }}>O quê</th><th style={{ width: 90, textAlign: 'right' }}>Palavras</th><th style={{ width: 120 }} /></tr></thead><tbody>
            {d.versions.map((v) => (
              <tr key={v.id}>
                <td className="muted">{when(v.updated_at || v.created_at)}</td>
                <td><div style={{ fontWeight: 500 }}>{v.chapter}</div><div className="muted small">{v.book}</div></td>
                <td>{v.label || KIND[v.kind] || 'Editou'}</td>
                <td style={{ textAlign: 'right', color: v.delta > 0 ? 'var(--ok)' : v.delta < 0 ? 'var(--bad)' : 'var(--ink-3)' }}>{v.delta == null ? '—' : v.delta > 0 ? `+${v.delta}` : v.delta}</td>
                <td><Link to={`/livro/${v.book_id}/capitulo/${v.node_id}/historico?v=${v.id}&cmp=prev`} className="btn sm">Ver o que mudou</Link></td>
              </tr>
            ))}
          </tbody></table>
        </div>
      ))}
    </div>
  );
}

function ClaudeAccess({ users, books, details, onChanged, setRole }) {
  const [tokens, setTokens] = useState(null); const [shown, setShown] = useState(null);
  const bot = users.find((u) => u.is_bot); const { me } = useMe();
  const load = () => api.get('/api/tokens').then(setTokens).catch(() => setTokens([]));
  useEffect(() => { load(); }, []);
  const createBot = async () => { try { await api.post('/api/users', { name: 'Claude (IA)', email: 'claude@ia.local', is_bot: true }); await onChanged(); } catch (e) { toast(e.message, 'bad'); } };
  const mk = async (scope, userId = bot.id) => { try { const r = await api.post('/api/tokens', { user_id: userId, scope }); setShown({ scope, token: r.token }); load(); } catch (e) { toast(e.message, 'bad'); } };
  const url = (scope) => `${location.origin}${scope === 'maintenance' ? '/mcp-admin' : '/mcp'}`;
  return (
    <div className="col" style={{ gap: 16, maxWidth: 900 }}>
      <div className="card" style={{ padding: '22px 26px' }}>
        <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
          <span className="avatar lg" style={{ background: 'var(--ink)' }}>✦</span>
          <div className="grow">
            <div className="serif" style={{ fontSize: 22, fontWeight: 700 }}>Acesso do Claude</div>
            <p className="muted" style={{ margin: '6px 0 0' }}>O Claude entra como um participante: só vê e edita os livros e capítulos que você liberar. Tudo o que ele altera vira versão no histórico e aparece no registro.</p>
          </div>
        </div>
        {!bot ? <button className="btn primary" style={{ marginTop: 16 }} onClick={createBot}><Icon name="plus" /> Criar o participante “Claude (IA)”</button> : (
          <div className="col" style={{ marginTop: 16, gap: 10 }}>
            {books.map((b) => { const r = details[b.id]?.members.find((m) => m.id === bot.id)?.role || 'none'; return (
              <div key={b.id} className="row wrap" style={{ gap: 10 }}><span className="grow">{b.title}</span><div className="seg">{ROLES.map(([k, l]) => <button key={k} className={r === k ? 'on' : ''} onClick={() => setRole(b.id, bot.id, k)}>{l}</button>)}</div></div>
            ); })}
          </div>
        )}
      </div>
      {bot && (
        <div className="card" style={{ padding: '22px 26px' }} >
          <div className="serif" style={{ fontSize: 19, fontWeight: 700, marginBottom: 6 }}>Chaves dos conectores</div>
          <p className="muted" style={{ margin: '0 0 14px' }}>No Claude: <b>Personalizar › Conectores › + Adicionar › Adicionar conector personalizado</b>. Cole o endereço, escolha <b>“Sem login”</b> e, em <b>Cabeçalhos da requisição</b>, escolha <code>x-api-key</code> com a chave como valor. Não tire print da chave.</p>
          <div className="row wrap" style={{ gap: 10 }}>
            <button className="btn" onClick={() => mk('books')}><Icon name="book" /> Gerar chave — Livros</button>
            <button className="btn" onClick={() => mk('maintenance')}><Icon name="settings" /> Gerar chave — Manutenção</button>
            <button className="btn" onClick={() => mk('books', me.id)} title="O Claude trabalha com a sua conta: as alterações aparecem com o seu nome e ele vê os mesmos livros que você"><Icon name="book" /> Gerar chave — Livros, em meu nome</button>
          </div>
          <p className="muted small" style={{ margin: '10px 0 0' }}>Com a chave <b>“em meu nome”</b>, o que o Claude alterar aparece no histórico e no registro como feito por você, e ele alcança todos os seus livros. Use-a no lugar da chave do participante “Claude (IA)” no conector Livros.</p>
          {tokens?.length > 0 && <table className="tbl" style={{ marginTop: 16 }}><thead><tr><th>Conector</th><th>Em nome de</th><th>Endereço</th><th>Criada</th><th>Último uso</th><th /></tr></thead><tbody>
            {tokens.map((t) => <tr key={t.id} style={t.revoked ? { opacity: 0.45 } : null}><td>{t.scope === 'maintenance' ? 'Manutenção' : 'Livros'}</td><td>{t.user_name}</td><td><code className="small">{url(t.scope)}</code></td><td className="muted">{when(t.created_at)}</td><td className="muted">{t.last_used ? when(t.last_used) : 'nunca'}</td><td>{t.revoked ? 'revogada' : <button className="btn sm danger" onClick={async () => { if (!window.confirm('Revogar esta chave? O conector deixa de funcionar na hora.')) return; await api.del(`/api/tokens/${t.id}`); load(); }}>Revogar</button>}</td></tr>)}
          </tbody></table>}
        </div>
      )}
      {shown && (
        <Modal onClose={() => setShown(null)} label="Nova chave">
          <h2>Chave criada</h2>
          <div className="banner warn"><Icon name="info" /> Copie agora: por segurança ela não será mostrada de novo.</div>
          <label className="field">Endereço do conector<input className="input" readOnly value={url(shown.scope)} onFocus={(e) => e.target.select()} /></label>
          <label className="field">Chave (cabeçalho x-api-key)<input className="input" readOnly value={shown.token} onFocus={(e) => e.target.select()} /></label>
          <div className="row"><span className="spacer" /><button className="btn" onClick={() => { navigator.clipboard?.writeText(shown.token); toast('Chave copiada'); }}>Copiar chave</button><button className="btn primary" onClick={() => setShown(null)}>Pronto</button></div>
        </Modal>
      )}
    </div>
  );
}
