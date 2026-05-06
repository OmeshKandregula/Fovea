// Generated editorial book covers — 4 styles, deterministic from a seed.
// No clipart. Pure CSS/SVG. Uses real cover image when available.
import { useState } from 'react';

type Kind = 'editorial' | 'duotone' | 'photo' | 'type';

export interface CoverData {
  id?: string;
  title: string;
  author?: string;
  hue?: number;
  kind?: Kind;
  accent?: boolean;
  coverUrl?: string;
}

function seedFrom(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function pick<T>(arr: T[], seed: number) { return arr[seed % arr.length]; }

export function deriveCover(d: { id?: string; title: string; author?: string }): Required<Pick<CoverData,'hue'|'kind'|'accent'|'title'|'author'>> {
  const seed = seedFrom((d.id ?? '') + d.title + (d.author ?? ''));
  const kinds: Kind[] = ['editorial', 'duotone', 'photo', 'type'];
  return {
    title: d.title || 'Untitled',
    author: d.author || '',
    hue: seed % 360,
    kind: pick(kinds, seed >> 4),
    accent: ((seed >> 8) % 7) === 0,
  };
}

interface Props {
  data: { id?: string; title: string; author?: string; hue?: number; kind?: Kind; accent?: boolean; coverUrl?: string };
  w?: number;
  h?: number;
  lift?: boolean;
  className?: string;
}

export function Cover({ data, w = 200, h = 300, lift = false, className }: Props) {
  const d = { ...deriveCover(data), ...data };
  const { kind, hue, title, author, accent, coverUrl } = d as any;

  const bg1 = `oklch(0.18 0.04 ${hue})`;
  const bg2 = `oklch(0.10 0.03 ${hue})`;
  const ink = `oklch(0.92 0.02 ${hue})`;
  const tone = `oklch(0.55 0.12 ${hue})`;

  const common: React.CSSProperties = {
    width: w, height: h, borderRadius: 3, overflow: 'hidden',
    position: 'relative', flexShrink: 0,
    boxShadow: lift
      ? '0 30px 60px -20px rgba(0,0,0,.7), 0 0 0 1px rgba(255,255,255,.04), inset 0 0 0 1px rgba(255,255,255,.03)'
      : '0 12px 24px -10px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.04)',
    transition: 'transform .25s var(--ease), box-shadow .25s var(--ease)',
  };

  const [imgFailed, setImgFailed] = useStateSafe(false);
  if (coverUrl && !imgFailed) {
    return (
      <div className={className} style={{ ...common, background: bg2 }}>
        <img
          src={coverUrl}
          alt={title}
          onError={() => setImgFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      </div>
    );
  }

  if (kind === 'editorial') {
    return (
      <div className={className} style={{ ...common, background: `linear-gradient(160deg, ${bg1} 0%, ${bg2} 100%)` }}>
        <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(120% 60% at 30% 0%, ${tone}33, transparent 60%)` }} />
        <div style={{ position: 'absolute', left: '8%', top: '10%', right: '8%', borderTop: `1px solid ${ink}55` }} />
        <div className="font-mono" style={{ position: 'absolute', left: '8%', top: '14%', right: '8%', color: ink, opacity: .6, fontSize: Math.max(8, w * 0.045), letterSpacing: '.2em', textTransform: 'uppercase' }}>NO. {(d.id ?? '001').slice(-3).padStart(3,'0')}</div>
        <div className="font-display" style={{ position: 'absolute', left: '8%', right: '8%', top: '34%', fontWeight: 600, color: ink, fontSize: w * 0.13, lineHeight: 1.0, letterSpacing: '-0.02em' }}>{title}</div>
        <div className="font-display" style={{ position: 'absolute', left: '8%', right: '8%', bottom: '10%', fontStyle: 'italic', color: ink, opacity: .7, fontSize: w * 0.06 }}>{author}</div>
        <div style={{ position: 'absolute', left: '8%', right: '8%', bottom: '7%', borderBottom: `1px solid ${ink}55` }} />
        {accent && <div style={{ position: 'absolute', top: '8%', right: '8%', width: w * 0.05, height: w * 0.05, borderRadius: '50%', background: 'hsl(var(--accent))' }} />}
      </div>
    );
  }
  if (kind === 'duotone') {
    return (
      <div className={className} style={{ ...common, background: bg2 }}>
        <div style={{ position: 'absolute', inset: 0, background: `repeating-linear-gradient(115deg, ${tone}, ${tone} ${w * 0.05}px, ${bg1} ${w * 0.05}px, ${bg1} ${w * 0.10}px)`, opacity: .55 }} />
        <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, transparent 40%, ${bg2} 100%)` }} />
        <div className="font-display" style={{ position: 'absolute', left: '8%', right: '8%', bottom: '14%', fontWeight: 700, fontStyle: 'italic', color: ink, fontSize: w * 0.12, lineHeight: .95 }}>{title}</div>
        <div className="font-body" style={{ position: 'absolute', left: '8%', right: '8%', bottom: '8%', fontSize: w * 0.05, color: ink, opacity: .6, letterSpacing: '.05em', textTransform: 'uppercase' }}>{author}</div>
      </div>
    );
  }
  if (kind === 'photo') {
    return (
      <div className={className} style={{ ...common }}>
        <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(80% 50% at 70% 30%, ${tone} 0%, ${bg1} 50%, ${bg2} 100%)` }} />
        <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, transparent 50%, rgba(0,0,0,.6) 100%)` }} />
        <div className="font-mono" style={{ position: 'absolute', left: '8%', right: '8%', top: '10%', color: ink, opacity: .7, fontSize: Math.max(8, w * 0.045), letterSpacing: '.2em', textTransform: 'uppercase' }}>A reading</div>
        <div className="font-display" style={{ position: 'absolute', left: '8%', right: '8%', bottom: '14%', fontWeight: 600, color: ink, fontSize: w * 0.115, lineHeight: 1.0, letterSpacing: '-.01em' }}>{title}</div>
        <div className="font-body" style={{ position: 'absolute', left: '8%', right: '8%', bottom: '8%', fontSize: w * 0.05, color: ink, opacity: .7 }}>{author}</div>
      </div>
    );
  }
  return (
    <div className={className} style={{ ...common, background: bg2 }}>
      <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(160deg, ${bg1} 0%, ${bg2} 100%)` }} />
      <div className="font-display" style={{ position: 'absolute', left: '-10%', top: '-5%', fontWeight: 900, fontStyle: 'italic', color: tone, fontSize: w * 1.15, lineHeight: .85, opacity: .85, letterSpacing: '-.05em' }}>{title.charAt(0)}</div>
      <div className="font-display" style={{ position: 'absolute', left: '8%', right: '8%', bottom: '14%', fontWeight: 500, color: ink, fontSize: w * 0.10, lineHeight: 1.0 }}>{title}</div>
      <div className="font-body" style={{ position: 'absolute', left: '8%', right: '8%', bottom: '8%', fontSize: w * 0.05, color: ink, opacity: .6, letterSpacing: '.06em', textTransform: 'uppercase' }}>{author}</div>
      {accent && <div style={{ position: 'absolute', top: '8%', right: '8%', width: w * 0.06, height: w * 0.06, borderRadius: '50%', background: 'hsl(var(--accent))' }} />}
    </div>
  );
}
