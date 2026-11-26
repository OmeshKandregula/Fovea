import { useStore } from '@/lib/store';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { localDayKey, parseDayKey } from '@/lib/dates';
import { currentStreak } from '@/lib/streak';
function BigMetric({ label, value, sub, mid }: { label: string; value: string; sub: string; mid?: boolean }) {
  return (
    <div className={`py-7 md:py-8 ${mid ? 'border-y md:border-y-0 md:border-x border-hairline md:px-8' : 'md:first:pr-8 md:last:pl-8'}`}>
      <div className="font-mono text-[10px] tracking-[0.25em] text-text-3 uppercase mb-3.5">{label}</div>
      <div className="font-display text-[42px] lg:text-[54px] font-normal text-text-1 leading-none mb-2" style={{ letterSpacing: '-0.03em' }}>
        {value}
      </div>
      <div className="text-[13px] text-text-2 italic font-display">{sub}</div>
    </div>
  );
}

function SectionTitle({ small, title }: { small: string; title: string }) {
  return (
    <div className="mb-6">
      <div className="eyebrow mb-2">{small}</div>
      <h3 className="font-display text-2xl m-0 italic font-normal" style={{ letterSpacing: '-0.01em' }}>{title}</h3>
    </div>
  );
}

export default function Stats() {
  const sessions = useStore(s => s.sessions);
  const documents = useStore(s => s.documents);
  const streak = useStore(s => s.streak);
  const sessionsRef = useRef<HTMLDivElement>(null);
  const [filterDate, setFilterDate] = useState<string | null>(null);
  const [hoverPt, setHoverPt] = useState<{ i: number; x: number; y: number } | null>(null);

  const docTitle = (id: string) => documents.find(d => d.id === id)?.title ?? 'Deleted document';
  const docExists = (id: string) => documents.some(d => d.id === id);
  const jumpToDate = (date: string) => {
    setFilterDate(date);
    requestAnimationFrame(() => sessionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const totalWords = useMemo(() => Object.values(streak.history).reduce((a, b) => a + b, 0), [streak.history]);
  const totalMinutes = useMemo(() => sessions.reduce((s, x) => s + (x.endedAt - x.startedAt) / 60000, 0), [sessions]);
  const avgWpm = sessions.length ? Math.round(sessions.reduce((s, x) => s + x.wpm, 0) / sessions.length) : 0;

  // 19 weeks heatmap
  const weeks = 19;
  const heatmap = useMemo(() => {
    const today = new Date();
    const out: ({ date: string; v: number; count: number } | null)[] = [];
    const max = Math.max(1, ...Object.values(streak.history));
    // Align columns to Mon–Sun weeks so the M/W/F row labels are accurate;
    // the last column is the current week, padded with empty cells.
    const start = new Date(today);
    start.setDate(today.getDate() - ((today.getDay() + 6) % 7) - (weeks - 1) * 7);
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      if (d > today) { out.push(null); continue; }
      const key = localDayKey(d);
      const count = streak.history[key] ?? 0;
      const v = count === 0 ? 0 : Math.min(4, Math.ceil((count / max) * 4));
      out.push({ date: key, v, count });
    }
    return out;
  }, [streak.history]);
  const tones = [
    'hsl(var(--foreground) / 0.03)',
    'hsl(var(--accent) / 0.18)',
    'hsl(var(--accent) / 0.40)',
    'hsl(var(--accent) / 0.65)',
    'hsl(var(--accent) / 0.95)',
  ];

  // WPM line — last 20 sessions (with full session data for tooltips)
  const wpmPoints = useMemo(() => [...sessions].reverse().slice(-20), [sessions]);
  const wpmSeries = wpmPoints.map(p => p.wpm);
  const W = 560, H = 200, P = 24;
  const min = wpmSeries.length ? Math.min(...wpmSeries) - 20 : 0;
  const max = wpmSeries.length ? Math.max(...wpmSeries) + 20 : 1;
  const x = (i: number) => P + (i / Math.max(1, wpmSeries.length - 1)) * (W - 2 * P);
  const y = (v: number) => H - P - ((v - min) / Math.max(1, max - min)) * (H - 2 * P);
  const path = wpmSeries.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = wpmSeries.length ? `${path} L${x(wpmSeries.length - 1)},${H - P} L${x(0)},${H - P} Z` : '';

  const filteredSessions = useMemo(() => {
    if (!filterDate) return [...sessions].sort((a, b) => b.startedAt - a.startedAt).slice(0, 30);
    return sessions.filter(s => localDayKey(s.startedAt) === filterDate)
      .sort((a, b) => b.startedAt - a.startedAt);
  }, [sessions, filterDate]);

  // Week bars
  const weekBars = useMemo(() => {
    const today = new Date();
    const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const out: { d: string; v: number; date: string }[] = [];
    const day = (today.getDay() + 6) % 7;
    const monday = new Date(today); monday.setDate(today.getDate() - day);
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday); d.setDate(monday.getDate() + i);
      const key = localDayKey(d);
      out.push({ d: labels[i], v: streak.history[key] ?? 0, date: key });
    }
    return out;
  }, [streak.history]);
  const barMax = Math.max(1, ...weekBars.map(b => b.v));
  const weekTotal = weekBars.reduce((s, b) => s + b.v, 0);

  return (
    <div className="max-w-[1240px] mx-auto px-5 sm:px-8 lg:px-14 pt-8 md:pt-14 pb-28 md:pb-16">
      {/* Header */}
      <div className="mb-12">
        <div className="eyebrow mb-3">The work, in numbers</div>
        <h1 className="font-display text-4xl md:text-[48px] font-normal m-0" style={{ letterSpacing: '-0.025em' }}>
          <em className="italic font-medium">How you've been reading</em>
        </h1>
      </div>

      {/* Big metric row */}
      <div className="grid grid-cols-1 md:grid-cols-3 border-y border-hairline mb-14">
        <BigMetric label="Total words read" value={totalWords.toLocaleString()} sub={`across ${sessions.length} sessions`} />
        <BigMetric mid label="Hours focused" value={(totalMinutes / 60).toFixed(1)} sub="and counting" />
        <BigMetric label="Average WPM" value={String(avgWpm || '—')} sub={`${currentStreak(streak)}-day streak`} />
      </div>

      {/* Heatmap */}
      <div className="mb-16">
        <SectionTitle small={`The last ${weeks} weeks`} title="Reading rhythm" />
        <div className="overflow-x-auto">
          <div className="flex gap-1.5 min-w-max">
            <div className="flex flex-col gap-1.5 pr-2">
              {['M', '', 'W', '', 'F', '', ''].map((dl, i) => (
                <div key={i} className="h-[18px] w-3.5 grid place-items-center font-mono text-[10px] text-text-3">{dl}</div>
              ))}
            </div>
            {Array.from({ length: weeks }).map((_, wi) => (
              <div key={wi} className="flex flex-col gap-1.5">
                {Array.from({ length: 7 }).map((_, di) => {
                  const cell = heatmap[wi * 7 + di];
                  if (!cell) return <div key={di} className="w-[18px] h-[18px]" />;
                  return (
                    <button key={di}
                      onClick={() => cell.count > 0 && jumpToDate(cell.date)}
                      disabled={cell.count === 0}
                      title={`${cell.date}: ${cell.count.toLocaleString()} words${cell.count > 0 ? ' — click for sessions' : ''}`}
                      className={`w-[18px] h-[18px] rounded transition-all ${cell.count > 0 ? 'hover:scale-125 hover:ring-2 hover:ring-accent/40 cursor-pointer' : 'cursor-default'}`}
                      style={{
                        background: tones[cell.v],
                        border: cell.v === 4 ? '1px solid hsl(var(--accent) / 0.4)' : 'none',
                        boxShadow: cell.v === 4 ? '0 0 8px hsl(var(--accent) / 0.3)' : 'none',
                      }} />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 mt-4 pl-7 font-mono text-[10px] text-text-3 tracking-wider">
          <span>QUIET</span>
          {tones.map((t, i) => <div key={i} className="w-3.5 h-3.5 rounded-sm" style={{ background: t }} />)}
          <span>DEEP</span>
        </div>
      </div>

      {/* Two col */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-12 mb-14">
        <div>
          <SectionTitle small="Pace over time" title="Getting faster" />
          {wpmSeries.length > 1 ? (
            <div className="relative">
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" style={{ maxWidth: W }}
                onMouseLeave={() => setHoverPt(null)}>
                <defs>
                  <linearGradient id="wpmGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="hsl(var(--accent))" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="hsl(var(--accent))" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[0.25, 0.5, 0.75].map(p => (
                  <line key={p} x1={P} x2={W - P} y1={H - P - p * (H - 2 * P)} y2={H - P - p * (H - 2 * P)}
                    stroke="hsl(var(--foreground) / 0.04)" strokeDasharray="2 4" />
                ))}
                <path d={area} fill="url(#wpmGrad)" />
                <path d={path} fill="none" stroke="hsl(var(--accent))" strokeWidth="1.5"
                  style={{ filter: 'drop-shadow(0 0 6px hsl(var(--accent) / 0.4))' }} />
                {wpmSeries.map((v, i) => (
                  <circle key={i} cx={x(i)} cy={y(v)} r={hoverPt?.i === i ? 5 : (i === wpmSeries.length - 1 ? 4 : 1.5)}
                    fill={i === wpmSeries.length - 1 || hoverPt?.i === i ? 'hsl(var(--accent))' : 'hsl(var(--foreground))'}
                    opacity={i === wpmSeries.length - 1 || hoverPt?.i === i ? 1 : 0.6} />
                ))}
                {hoverPt && (
                  <line x1={hoverPt.x} x2={hoverPt.x} y1={P} y2={H - P} stroke="hsl(var(--accent) / 0.3)" strokeDasharray="2 3" />
                )}
                {/* invisible hit zones */}
                {wpmSeries.map((v, i) => (
                  <rect key={`h${i}`} x={x(i) - 14} y={0} width={28} height={H} fill="transparent"
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoverPt({ i, x: x(i), y: y(v) })}
                    onClick={() => {
                      const date = localDayKey(wpmPoints[i].startedAt);
                      jumpToDate(date);
                    }} />
                ))}
                <text x={x(wpmSeries.length - 1) - 6} y={y(wpmSeries[wpmSeries.length - 1]) - 12}
                  fontFamily="JetBrains Mono" fontSize="11" fill="hsl(var(--accent))" textAnchor="end">
                  {wpmSeries[wpmSeries.length - 1]} wpm
                </text>
                <text x={P} y={H - 6} fontFamily="JetBrains Mono" fontSize="9" fill="hsl(var(--text-3))" letterSpacing="2">EARLIER</text>
                <text x={W - P} y={H - 6} fontFamily="JetBrains Mono" fontSize="9" fill="hsl(var(--text-3))" letterSpacing="2" textAnchor="end">TODAY</text>
              </svg>
              {hoverPt && wpmPoints[hoverPt.i] && (
                <div
                  className="absolute pointer-events-none rounded-lg border border-hairline backdrop-blur-md px-3 py-2 text-xs animate-fade-in"
                  style={{
                    left: `${(hoverPt.x / W) * 100}%`,
                    top: `${(hoverPt.y / H) * 100}%`,
                    transform: 'translate(-50%, -120%)',
                    background: 'hsl(var(--surface) / 0.94)',
                    boxShadow: 'var(--shadow-soft)',
                    minWidth: 160,
                  }}>
                  <div className="font-mono text-[9px] tracking-[0.2em] uppercase text-accent">
                    {new Date(wpmPoints[hoverPt.i].startedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </div>
                  <div className="font-display text-base text-text-1 mt-0.5">{wpmPoints[hoverPt.i].wpm} wpm</div>
                  <div className="text-[11px] text-text-2 truncate max-w-[200px]">{docTitle(wpmPoints[hoverPt.i].documentId)}</div>
                  <div className="font-mono text-[10px] text-text-3 mt-0.5">{wpmPoints[hoverPt.i].wordsRead.toLocaleString()} words</div>
                </div>
              )}
            </div>
          ) : (
            <div className="h-48 grid place-items-center text-text-2 text-sm border border-dashed border-hairline-2 rounded-2xl">Read a few sessions to see your trend.</div>
          )}
        </div>

        <div>
          <SectionTitle small="This week" title="Words by day" />
          <div className="flex gap-3.5 items-end h-[200px] py-3">
            {weekBars.map((d, i) => {
              const h = (d.v / barMax) * 100;
              const isPeak = d.v === barMax && d.v > 0;
              return (
                <button key={i} onClick={() => d.v > 0 && jumpToDate(d.date)} disabled={d.v === 0}
                  className={`flex-1 flex flex-col items-center gap-2 h-full ${d.v > 0 ? 'cursor-pointer group' : ''}`}>
                  <div className="flex-1 w-full flex flex-col justify-end">
                    <div className={`font-mono text-[10px] text-center mb-1.5 ${isPeak ? 'text-accent' : 'text-text-3'}`}>{d.v.toLocaleString()}</div>
                    <div className="w-full transition-all rounded-t-sm group-hover:brightness-125"
                      style={{
                        height: `${h}%`,
                        background: isPeak ? 'linear-gradient(180deg, hsl(var(--accent)), hsl(var(--accent) / 0.3))' : 'hsl(var(--foreground) / 0.08)',
                        boxShadow: isPeak ? '0 0 12px hsl(var(--accent) / 0.18)' : 'none',
                      }} />
                  </div>
                  <div className={`font-mono text-[11px] tracking-wide ${isPeak ? 'text-text-1' : 'text-text-3'}`}>{d.d}</div>
                </button>
              );
            })}
          </div>
          <div className="mt-5 pt-5 border-t border-hairline">
            <div className="font-mono text-[10px] tracking-[0.25em] uppercase text-text-3 mb-1.5">Total this week</div>
            <div className="flex items-baseline gap-2.5">
              <span className="font-display text-3xl text-text-1" style={{ letterSpacing: '-0.02em' }}>{weekTotal.toLocaleString()}</span>
              <span className="text-[13px] text-text-2 italic font-display">words</span>
            </div>
          </div>
        </div>
      </div>

      {/* Sessions list — anchor target for heatmap / chart jumps */}
      <div ref={sessionsRef} className="scroll-mt-10">
        <div className="flex items-end justify-between mb-6">
          <SectionTitle small={filterDate ? `Sessions on ${filterDate}` : 'Recent sessions'} title={filterDate ? parseDayKey(filterDate).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) : 'Latest reads'} />
          {filterDate && (
            <button onClick={() => setFilterDate(null)}
              className="font-mono text-[10px] tracking-[0.25em] uppercase text-text-3 hover:text-text-1 transition-colors">
              Clear filter ×
            </button>
          )}
        </div>
        {filteredSessions.length === 0 ? (
          <div className="py-10 text-center text-text-2 text-sm border border-dashed border-hairline-2 rounded-2xl">No sessions to show.</div>
        ) : (
          <div className="border-t border-hairline">
            {filteredSessions.map(s => {
              const mins = Math.max(1, Math.round((s.endedAt - s.startedAt) / 60000));
              const exists = docExists(s.documentId);
              return (
                <Link key={s.id} to={exists ? `/read/${s.documentId}` : '/library'}
                  className="grid grid-cols-[1fr_auto_auto] sm:grid-cols-[1fr_auto_auto_auto] gap-3 sm:gap-6 items-center py-4 border-b border-hairline hover:bg-surface/40 px-2 -mx-2 rounded transition-colors group">
                  <div className="min-w-0">
                    <div className="text-text-1 text-[14px] truncate group-hover:text-accent transition-colors">{docTitle(s.documentId)}</div>
                    <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-text-3 mt-0.5">
                      {new Date(s.startedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    </div>
                  </div>
                  <div className="font-mono text-xs text-text-2 tabular-nums">{s.wordsRead.toLocaleString()} <span className="text-text-3">w</span></div>
                  <div className="hidden sm:block font-mono text-xs text-text-2 tabular-nums">{mins} <span className="text-text-3">min</span></div>
                  <div className="font-mono text-xs text-accent tabular-nums">{s.wpm} <span className="text-text-3">wpm</span></div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
