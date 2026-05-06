import { useStore } from '@/lib/store';
import { Card } from '@/components/ui/card';
import { LineChart, Line, ResponsiveContainer, XAxis, YAxis, Tooltip } from 'recharts';
import { useMemo } from 'react';

export default function Stats() {
  const sessions = useStore(s => s.sessions);
  const streak = useStore(s => s.streak);

  const totalWords = useMemo(() => Object.values(streak.history).reduce((a, b) => a + b, 0), [streak.history]);
  const totalMinutes = useMemo(() => sessions.reduce((s, x) => s + (x.endedAt - x.startedAt) / 60000, 0), [sessions]);
  const avgWpm = sessions.length ? Math.round(sessions.reduce((s, x) => s + x.wpm, 0) / sessions.length) : 0;

  const trend = useMemo(() => [...sessions].reverse().slice(-30).map((s, i) => ({ i, wpm: s.wpm })), [sessions]);

  // Calendar heatmap (last 91 days)
  const days = useMemo(() => {
    const out: { date: string; count: number }[] = [];
    const today = new Date();
    for (let i = 90; i >= 0; i--) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      out.push({ date: key, count: streak.history[key] ?? 0 });
    }
    return out;
  }, [streak.history]);
  const max = Math.max(1, ...days.map(d => d.count));

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-semibold tracking-tight">Your reading</h1>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-5"><div className="text-xs text-muted-foreground">Total words</div><div className="text-3xl font-semibold mt-1">{totalWords.toLocaleString()}</div></Card>
        <Card className="p-5"><div className="text-xs text-muted-foreground">Reading time</div><div className="text-3xl font-semibold mt-1">{Math.round(totalMinutes)}<span className="text-base text-muted-foreground"> min</span></div></Card>
        <Card className="p-5"><div className="text-xs text-muted-foreground">Avg WPM</div><div className="text-3xl font-semibold mt-1">{avgWpm}</div></Card>
        <Card className="p-5"><div className="text-xs text-muted-foreground">Day streak</div><div className="text-3xl font-semibold mt-1 text-accent">{streak.count}</div></Card>
      </div>

      <Card className="p-6">
        <h3 className="font-semibold mb-4">WPM trend</h3>
        <div className="h-48">
          {trend.length > 1 ? (
            <ResponsiveContainer>
              <LineChart data={trend}>
                <XAxis dataKey="i" hide />
                <YAxis hide domain={['dataMin - 20', 'dataMax + 20']} />
                <Tooltip contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 8 }} />
                <Line type="monotone" dataKey="wpm" stroke="hsl(var(--primary))" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : <div className="h-full grid place-items-center text-muted-foreground text-sm">Read a few sessions to see your trend.</div>}
        </div>
      </Card>

      <Card className="p-6">
        <h3 className="font-semibold mb-4">Last 90 days</h3>
        <div className="grid grid-flow-col grid-rows-7 gap-1">
          {days.map(d => {
            const intensity = d.count === 0 ? 0 : Math.min(1, d.count / max);
            return (
              <div key={d.date} title={`${d.date}: ${d.count} words`}
                className="w-3.5 h-3.5 rounded-sm"
                style={{ backgroundColor: d.count === 0 ? 'hsl(var(--secondary))' : `hsl(var(--primary) / ${0.3 + intensity * 0.7})` }} />
            );
          })}
        </div>
      </Card>
    </div>
  );
}
