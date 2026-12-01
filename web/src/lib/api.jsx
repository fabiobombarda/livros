// Cliente da API + roteador mínimo + utilidades.
import { useEffect, useState, useSyncExternalStore } from 'react';

export class ApiError extends Error { constructor(status, message, body) { super(message); this.status = status; this.body = body; } }
async function req(method, url, body, opts = {}) {
  const r = await fetch(url, { method, credentials: 'same-origin', headers: body instanceof Blob ? { 'content-type': body.type } : { 'content-type': 'application/json' }, body: body == null ? undefined : body instanceof Blob ? body : JSON.stringify(body), ...opts });
  let data = null; const t = await r.text(); try { data = t ? JSON.parse(t) : null; } catch { data = t; }
  if (!r.ok) { if (r.status === 401 && !url.includes('/login') && !url.includes('/setup') && !url.endsWith('/me')) navigate('/entrar'); throw new ApiError(r.status, data?.error || `Erro ${r.status}`, data); }
  return data;
}
export const api = { get: (u) => req('GET', u), post: (u, b) => req('POST', u, b ?? {}), put: (u, b) => req('PUT', u, b ?? {}), patch: (u, b) => req('PATCH', u, b ?? {}), del: (u) => req('DELETE', u), upload: (u, blob) => req('POST', u, blob) };

// ---------- roteador
const listeners = new Set();
export function navigate(to, { replace = false } = {}) { if (location.pathname + location.search === to) return; history[replace ? 'replaceState' : 'pushState']({}, '', to); listeners.forEach((l) => l()); }
window.addEventListener('popstate', () => listeners.forEach((l) => l()));
export function usePath() { return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => location.pathname + location.search); }
export function match(pattern, path) {
  const p = pattern.split('/'), a = path.split('?')[0].split('/'); if (p.length !== a.length) return null; const o = {};
  for (let i = 0; i < p.length; i++) { if (p[i].startsWith(':')) o[p[i].slice(1)] = decodeURIComponent(a[i]); else if (p[i] !== a[i]) return null; }
  return o;
}
export function Link({ to, children, ...rest }) { return <a href={to} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.button) return; e.preventDefault(); navigate(to); }} {...rest}>{children}</a>; }

// ---------- avisos rápidos
const toastSubs = new Set(); let toasts = [];
export function toast(msg, kind = 'ok') { const t = { id: Math.random(), msg, kind }; toasts = [...toasts, t]; toastSubs.forEach((f) => f(toasts)); setTimeout(() => { toasts = toasts.filter((x) => x !== t); toastSubs.forEach((f) => f(toasts)); }, kind === 'bad' ? 6000 : 3200); }
export function Toasts() { const [l, set] = useState(toasts); useEffect(() => { toastSubs.add(set); return () => toastSubs.delete(set); }, []); return <div className="toast-wrap">{l.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>)}</div>; }

// ---------- datas e nomes
export function when(s) {
  if (!s) return ''; const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z'); const now = new Date(); const diff = (now - d) / 1000;
  if (diff < 60) return 'agora'; if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `hoje, ${hm}`;
  const y = new Date(now); y.setDate(now.getDate() - 1); if (d.toDateString() === y.toDateString()) return `ontem, ${hm}`;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: d.getFullYear() === now.getFullYear() ? undefined : '2-digit' }) + `, ${hm}`;
}
export const initials = (n = '') => n.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter((w) => w.length > 2 || /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
export const ROLE = { owner: 'Organizador', admin: 'Administrador', editor_all: 'Edita o livro todo', editor_some: 'Edita capítulos escolhidos', viewer: 'Só visualiza' };
export function debounce(fn, ms) { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.flush = (...a) => { clearTimeout(t); return fn(...a); }; d.cancel = () => clearTimeout(t); return d; }
