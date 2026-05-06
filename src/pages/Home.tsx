import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '@/lib/store';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ArrowRight, Plus, Flame, Zap, Clock, Link as LinkIcon, Loader2 } from 'lucide-react';
import { estimateMinutes } from '@/lib/rsvp';
import { extractArticle } from '@/lib/article';
import { importDocument } from '@/lib/import';
import { toast } from 'sonner';

export default function Home() {
  const documents = useStore(s => s.documents);
  const sessions = useStore(s => s.sessions);
  const streak = useStore(s => s.streak);
  const wpm = useStore(s => s.settings.wpm);
  const { user } = useAuth();
  const navigate = useNavigate();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const importUrl = async () => {
    if (!user || !url.trim()) return;
    setBusy(true);
    try {
      toast.info('Fetching article…');
      const art = await extractArticle(url.trim());
      const doc = await importDocument(user.id, {
        title: art.title, author: art.author, text: art.text,
        format: 'article', sourceUrl: art.sourceUrl,
      });
      setUrl('');
      navigate(`/read/${doc.id}`);
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };

  const resume = [...documents].sort((a, b) => (b.lastReadAt ?? b.createdAt) - (a.lastReadAt ?? a.createdAt))[0];
  const todayWords = streak.history[new Date().toISOString().slice(0, 10)] ?? 0;
  const avgWpm = sessions.length ? Math.round(sessions.reduce((s, x) => s + x.wpm, 0) / sessions.length) : wpm;

  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <p className="text-sm text-muted-foreground">Welcome back</p>
        <h1 className="text-4xl md:text-5xl font-semibold tracking-tight">Let's read something good.</h1>
      </section>

      <Card className="p-3 flex items-center gap-2">
        <LinkIcon className="w-4 h-4 text-muted-foreground ml-2" />
        <Input
          placeholder="Paste any article URL — Substack, Medium, news…"
          value={url}
          onChange={e => setUrl(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && importUrl()}
          disabled={busy}
          className="border-0 focus-visible:ring-0"
        />
        <Button onClick={importUrl} disabled={!url.trim() || busy}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Read'}
        </Button>
      </Card>

      {resume ? (
        <Card className="p-8 bg-gradient-primary text-primary-foreground border-0 shadow-elevated overflow-hidden relative">
          <div className="absolute -right-12 -top-12 w-48 h-48 rounded-full bg-white/10 blur-2xl" />
          <div className="relative space-y-4">
            <p className="text-sm opacity-80">Continue reading</p>
            <h2 className="text-3xl font-semibold">{resume.title}</h2>
            <div className="flex items-center gap-4 text-sm opacity-90">
              <span>{Math.round((resume.position / Math.max(1, resume.wordCount)) * 100)}% complete</span>
              <span>·</span>
              <span>~{estimateMinutes(resume.wordCount - resume.position, wpm)} min left</span>
            </div>
            <Link to={`/read/${resume.id}`}>
              <Button size="lg" variant="secondary" className="mt-2 rounded-full">
                Resume <ArrowRight className="ml-1 w-4 h-4" />
              </Button>
            </Link>
          </div>
        </Card>
      ) : (
        <Card className="p-8 border-dashed bg-secondary/30">
          <h2 className="text-2xl font-semibold mb-2">Add your first read</h2>
          <p className="text-muted-foreground mb-4">Paste an article, a chapter, or upload a .txt file.</p>
          <Link to="/library"><Button><Plus className="w-4 h-4 mr-1" /> Add content</Button></Link>
        </Card>
      )}

      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat icon={<Flame className="w-4 h-4" />} label="Day streak" value={streak.count.toString()} hint={`${streak.freezes} freezes`} />
        <Stat icon={<Zap className="w-4 h-4" />} label="Today" value={todayWords.toLocaleString()} hint="words read" />
        <Stat icon={<Clock className="w-4 h-4" />} label="Avg WPM" value={avgWpm.toString()} hint="last sessions" />
        <Stat icon={<Plus className="w-4 h-4" />} label="Library" value={documents.length.toString()} hint="items" />
      </section>

      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-lg font-semibold">Quick reads</h3>
          <Link to="/library" className="text-sm text-primary hover:underline">All →</Link>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {documents.slice(0, 6).map(d => (
            <Link key={d.id} to={`/read/${d.id}`}>
              <Card className="p-5 hover:shadow-elevated transition-shadow h-full">
                <div className="text-xs text-muted-foreground mb-1">{estimateMinutes(d.wordCount - d.position, wpm)} min</div>
                <div className="font-medium line-clamp-2">{d.title}</div>
                <div className="mt-3 h-1 bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-primary" style={{ width: `${(d.position / Math.max(1, d.wordCount)) * 100}%` }} />
                </div>
              </Card>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function Stat({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-muted-foreground text-xs">{icon}{label}</div>
      <div className="text-2xl font-semibold mt-1">{value}</div>
      <div className="text-xs text-muted-foreground">{hint}</div>
    </Card>
  );
}
