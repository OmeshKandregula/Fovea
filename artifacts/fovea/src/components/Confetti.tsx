import { useEffect, useState } from 'react';

const COLORS = [
  '#FF6B6B', '#FFD93D', '#6BCB77', '#4D96FF',
  '#C77DFF', '#FF9F45', '#4ECDC4', '#FF6FC8',
];

interface Particle {
  id: number; x: number; color: string;
  delay: number; duration: number; size: number;
  drift: number; shape: 'rect' | 'circle';
}

function makeParticles(count: number): Particle[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i,
    x: Math.random() * 100,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    delay: Math.random() * 0.8,
    duration: 1.8 + Math.random() * 1.4,
    size: 7 + Math.random() * 7,
    drift: (Math.random() - 0.5) * 120,
    shape: Math.random() > 0.4 ? 'rect' : 'circle',
  }));
}

interface Props {
  /** Toggle to true to trigger a burst. Confetti clears itself after ~4s. */
  active: boolean;
  count?: number;
}

export function Confetti({ active, count = 90 }: Props) {
  const [particles, setParticles] = useState<Particle[]>([]);

  useEffect(() => {
    if (!active) return;
    setParticles(makeParticles(count));
    const t = setTimeout(() => setParticles([]), 4500);
    return () => clearTimeout(t);
  }, [active, count]);

  if (!particles.length) return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-[9999] overflow-hidden">
      {particles.map(p => (
        <div
          key={p.id}
          style={{
            position: 'absolute',
            top: '-12px',
            left: `${p.x}%`,
            width: p.size,
            height: p.shape === 'rect' ? p.size * 0.55 : p.size,
            backgroundColor: p.color,
            borderRadius: p.shape === 'circle' ? '50%' : '2px',
            animation: `confettiFall ${p.duration}s ${p.delay}s ease-in forwards`,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ['--drift' as any]: `${p.drift}px`,
          }}
        />
      ))}
      <style>{`
        @keyframes confettiFall {
          0%   { transform: translateY(0) translateX(0) rotate(0deg);   opacity: 1; }
          60%  { opacity: 1; }
          100% { transform: translateY(105vh) translateX(var(--drift)) rotate(600deg); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
