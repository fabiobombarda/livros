// Componentes visuais compartilhados: ícones, marca, avatares, modal, arte (órbitas e capas).
import { useEffect } from 'react';
import { initials } from '../lib/api.jsx';

const P = {
  plus: 'M12 5v14M5 12h14', check: 'M20 6 9 17l-5-5', x: 'M18 6 6 18M6 6l12 12', back: 'm15 18-6-6 6-6', down: 'm6 9 6 6 6-6', right: 'm9 18 6-6-6-6',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z|c12,12,3', pen: 'M12 20h9|M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z', lock: 'r4,11,16,10,2|M8 11V7a4 4 0 0 1 8 0v4',
  users: 'c9,8,4|M2 21a7 7 0 0 1 14 0|M19 8v6M16 11h6', upload: 'M12 15V3M7 8l5-5 5 5|M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4', download: 'M12 3v12M7 10l5 5 5-5|M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  note: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z', clock: 'c12,12,9|M12 7v5l3 2', list: 'M9 6h11M9 12h11M9 18h11|c4,6,1|c4,12,1|c4,18,1', olist: 'M10 6h10M10 12h10M10 18h10M4 4v4M3 8h2M3 14h2l-2 3h2',
  table: 'r3,4,18,16,2|M3 10h18M3 15h18M10 4v16', image: 'r3,4,18,16,2|c9,10,2|m21 16-5-5-9 9', quote: 'M7 7h4v6H5V9a2 2 0 0 1 2-2ZM17 7h4v6h-6V9a2 2 0 0 1 2-2ZM9 13c0 3-2 4-4 4M19 13c0 3-2 4-4 4',
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1|M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1', undo: 'M9 14 4 9l5-5|M4 9h11a5 5 0 0 1 0 10h-3', redo: 'm15 14 5-5-5-5|M20 9H9a5 5 0 0 0 0 10h3',
  trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14', restore: 'M3 12a9 9 0 1 0 3-6.7L3 8|M3 3v5h5', search: 'c11,11,7|m21 21-4.3-4.3', settings: 'c12,12,3|M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Z|M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5', toc: 'M4 6h16M4 12h10M4 18h13', file: 'M14 3v4a1 1 0 0 0 1 1h4|M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2Z',
  info: 'c12,12,9|M12 16v-4M12 8h.01', print: 'M6 9V3h12v6|r6,14,12,8,1|M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2', logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4|m16 17 5-5-5-5|M21 12H9',
  key: 'c7.5,15.5,4.5|m21 2-9.6 9.6|m15.5 7.5 3 3L22 7l-3-3', break: 'M3 12h4M10 12h4M17 12h4|M8 3v5h8V3|M8 21v-5h8v5', hash: 'M4 9h16M4 15h16M10 3 8 21M16 3l-2 18', drag: 'c9,6,1|c15,6,1|c9,12,1|c15,12,1|c9,18,1|c15,18,1', menu: 'M4 6h16M4 12h16M4 18h16', more: 'c5,12,1|c12,12,1|c19,12,1',
  palette: 'M12 22a10 10 0 1 1 10-10c0 2.8-2.2 4-4 4h-2a2 2 0 0 0-1 3.7A1.5 1.5 0 0 1 12 22Z|c7.5,10.5,1|c12,7.5,1|c16.5,10.5,1', align: 'M4 6h16M7 12h10M4 18h16', alignL: 'M4 6h16M4 12h10M4 18h14', alignR: 'M4 6h16M10 12h10M6 18h14', alignJ: 'M4 6h16M4 12h16M4 18h16',
  marker: 'm9 11-6 6v3h9l3-3|m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4', clear: 'M4 7V4h16v3|M9 20h6|M12 4v16|m3 3 18 18', star: 'm12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2-6.2 3.2L7 14.2 2 9.3l6.9-1Z', sparkle: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6',
};
export function Icon({ name, size = 18, stroke = 1.8, className, style, title }) {
  const d = P[name] || ''; const parts = d.split('|');
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} aria-label={title}>
      {parts.map((p, i) => {
        if (p.startsWith('c')) { const [cx, cy, r] = p.slice(1).split(',').map(Number); return <circle key={i} cx={cx} cy={cy} r={r} />; }
        if (p.startsWith('r')) { const [x, y, w, h, rx] = p.slice(1).split(',').map(Number); return <rect key={i} x={x} y={y} width={w} height={h} rx={rx} />; }
        return <path key={i} d={p} />;
      })}
    </svg>
  );
}

export function Brand({ sub = true, onDark = false }) {
  return (
    <div className="brand">
      <div className="brand-mark" style={onDark ? { background: 'var(--paper)', color: 'var(--ink)' } : null}>i</div>
      <div>
        <div className="brand-name" style={onDark ? { color: 'var(--paper)' } : null}>Livros</div>
        {sub && <div className="brand-sub" style={onDark ? { color: '#9AA3AF' } : null}>Improbabilis <b>Labs</b> · by Fabio Bombarda</div>}
      </div>
    </div>
  );
}

export function Avatar({ user, size, online, title }) {
  if (!user) return null;
  return <span className={`avatar ${size === 'lg' ? 'lg' : ''}`} style={{ background: user.color || '#5B6573' }} title={title || user.name}>{user.is_bot ? '✦' : initials(user.name)}{online && <span className="dot" />}</span>;
}

export function Modal({ children, onClose, wide, label }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose?.(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}><div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={label}>{children}</div></div>;
}

// Arte: órbitas (assinatura visual do Improbabilis Labs)
export function Orbits({ size = 560, style, tone = 'light' }) {
  const line = tone === 'dark' ? 'rgba(243,244,246,.14)' : '#DCD9D0'; const warm = tone === 'dark' ? 'rgba(231,195,174,.35)' : '#E7C3AE';
  return (
    <svg className="orbits" aria-hidden="true" width={size} height={size} viewBox="0 0 560 560" fill="none" style={style}>
      <circle cx="280" cy="280" r="270" stroke={line} /><circle cx="280" cy="280" r="200" stroke={line} strokeDasharray="2 8" /><circle cx="280" cy="280" r="130" stroke={warm} />
      <ellipse cx="280" cy="280" rx="270" ry="96" stroke={line} transform="rotate(-28 280 280)" />
      <circle cx="518" cy="160" r="9" fill="#C2410C" /><circle cx="150" cy="420" r="5" fill={tone === 'dark' ? '#F3F4F6' : '#1B2230'} /><circle cx="380" cy="420" r="4" fill="#C2410C" opacity=".5" />
    </svg>
  );
}

// Capa gerada a partir do título: cor, órbitas e tipografia — cada livro tem a sua.
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const COVERS = [['#1B2230', '#C2410C'], ['#1F3A5F', '#E7C3AE'], ['#3A2A22', '#E08A4F'], ['#22362E', '#D9B26A'], ['#2E2A4A', '#E9A07A'], ['#4A2426', '#F0C9A8']];
export function Cover({ title, subtitle, w = 110, h = 156 }) {
  const x = hash(title || ''); const [bg, acc] = COVERS[x % COVERS.length]; const rot = (x >> 3) % 60 - 30; const cy = 40 + ((x >> 7) % 40); const r = 30 + ((x >> 11) % 30);
  return (
    <svg width={w} height={h} viewBox="0 0 110 156" role="img" aria-label={`Capa de ${title}`} style={{ borderRadius: '3px 7px 7px 3px', flex: 'none', boxShadow: '0 1px 2px rgba(27,34,48,.2), 0 8px 18px -6px rgba(27,34,48,.35)' }}>
      <rect width="110" height="156" fill={bg} />
      <rect width="7" height="156" fill="rgba(0,0,0,.22)" />
      <g transform={`rotate(${rot} 64 ${cy})`} fill="none">
        <circle cx="64" cy={cy} r={r} stroke="rgba(255,255,255,.18)" /><circle cx="64" cy={cy} r={r * 0.62} stroke="rgba(255,255,255,.12)" strokeDasharray="1.5 4" />
        <ellipse cx="64" cy={cy} rx={r * 1.25} ry={r * 0.42} stroke="rgba(255,255,255,.16)" /><circle cx={64 + r} cy={cy} r="3.4" fill={acc} />
      </g>
      <foreignObject x="14" y="92" width="88" height="58"><div xmlns="http://www.w3.org/1999/xhtml" style={{ fontFamily: 'var(--serif)', color: '#fff', fontWeight: 700, fontSize: 11.5, lineHeight: 1.12, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{title}</div></foreignObject>
      <rect x="14" y="146" width="18" height="2" fill={acc} />
    </svg>
  );
}

export function Spinner({ label = 'Carregando…' }) { return <div className="row muted" style={{ padding: 24, justifyContent: 'center' }}><span className="spin" /> {label}</div>; }
