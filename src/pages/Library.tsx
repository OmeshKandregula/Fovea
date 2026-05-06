import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '@/lib/store';
import { useAuth } from '@/hooks/use-auth';
import { cloud } from '@/lib/cloud';
import { extractPdfText } from '@/lib/pdf';
import { extractEpub } from '@/lib/epub';
import { extractArticle } from '@/lib/article';
import { importDocument } from '@/lib/import';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Plus, Upload, Trash2, FileText, Loader2, Link as LinkIcon, BookOpen } from 'lucide-react';
import { estimateMinutes } from '@/lib/rsvp';
import { toast } from 'sonner';

export default function Library() {
  const documents = useStore(s => s.documents);
  const wpm = useStore(s => s.settings.wpm);
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const navigate = useNavigate();

  const guard = async <T,>(label: string, fn: () => Promise<T>) => {
    if (!user) return;
    setBusy(label);
    try { return await fn(); }
    catch (e: any) { toast.error(e.message ?? 'Import failed'); }
    finally { setBusy(null); }
  };

  const handlePaste = () =>
    guard('paste', async () => {
      if (!text.trim()) return;
      const doc = await importDocument(user!.id, { title: title.trim() || 'Untitled', text });
      setOpen(false); setTitle(''); setText('');
      navigate(`/read/${doc.id}`);
    });

  const onTxtFile = (file: File) =>
    guard('txt', async () => {
      const t = await file.text();
      const doc = await importDocument(user!.id, {
        title: file.name.replace(/\.[^.]+$/, ''), text: t,
      });
      navigate(`/read/${doc.id}`);
    });

  const onPdfFile = (file: File) =>
    guard('pdf', async () => {
      toast.info('Extracting PDF text…');
      const buf = await file.arrayBuffer();
      const text = await extractPdfText(buf);
      if (!text.trim()) throw new Error('No selectable text found in PDF.');
      const path = `${user!.id}/${crypto.randomUUID()}-${file.name}`;
      const up = await supabase.storage.from('documents').upload(path, file, { contentType: 'application/pdf' });
      if (up.error) throw up.error;
      const doc = await importDocument(user!.id, {
        title: file.name.replace(/\.pdf$/i, ''),
        text, format: 'pdf', storagePath: path,
      });
      navigate(`/read/${doc.id}`);
    });

  const onEpubFile = (file: File) =>
    guard('epub', async () => {
      toast.info('Parsing EPUB…');
      const ep = await extractEpub(file);
      const path = `${user!.id}/${crypto.randomUUID()}-${file.name}`;
      const up = await supabase.storage.from('documents').upload(path, file, { contentType: 'application/epub+zip' });
      if (up.error) throw up.error;
      const doc = await importDocument(user!.id, {
        title: ep.title, author: ep.author, text: ep.text,
        format: 'epub', storagePath: path, coverUrl: ep.coverDataUrl,
      });
      navigate(`/read/${doc.id}`);
    });

  const onUrlImport = () =>
    guard('url', async () => {
      if (!url.trim()) return;
      toast.info('Fetching article…');
      const art = await extractArticle(url.trim());
      const doc = await importDocument(user!.id, {
        title: art.title, author: art.author, text: art.text,
        format: 'article', sourceUrl: art.sourceUrl,
      });
      setUrl('');
      navigate(`/read/${doc.id}`);
    });

  const handleDelete = async (id: string, storagePath?: string) => {
    await cloud.deleteDocument(id);
    if (storagePath) await supabase.storage.from('documents').remove([storagePath]);
    useStore.setState(s => ({ documents: s.documents.filter(d => d.id !== id) }));
  };

  const articles = documents.filter(d => d.format === 'article');
  const books = documents.filter(d => d.format !== 'article');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Library</h1>
        <div className="flex flex-wrap gap-2">
          <FileBtn label=".txt" busy={busy==='txt'} accept=".txt,text/plain" onFile={onTxtFile} />
          <FileBtn label="PDF" busy={busy==='pdf'} accept="application/pdf,.pdf" onFile={onPdfFile} />
          <FileBtn label="EPUB" busy={busy==='epub'} accept=".epub,application/epub+zip" onFile={onEpubFile} />
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button disabled={!!busy}><Plus className="w-4 h-4 mr-1" /> Paste text</Button></DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader><DialogTitle>Add reading</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <Input placeholder="Title (optional)" value={title} onChange={e => setTitle(e.target.value)} />
                <Textarea placeholder="Paste article or chapter text here…" rows={12} value={text} onChange={e => setText(e.target.value)} />
                <Button className="w-full" onClick={handlePaste} disabled={!text.trim() || busy==='paste'}>
                  {busy==='paste' ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
                  Add & start reading
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Card className="p-4 flex items-center gap-2">
        <LinkIcon className="w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Paste a Substack, Medium, or article URL…"
          value={url}
          onChange={e => setUrl(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && onUrlImport()}
          disabled={busy==='url'}
          className="border-0 focus-visible:ring-0"
        />
        <Button onClick={onUrlImport} disabled={!url.trim() || busy==='url'}>
          {busy==='url' ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Import'}
        </Button>
      </Card>

      {documents.length === 0 ? (
        <Card className="p-12 text-center border-dashed">
          <FileText className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">Your library is empty. Paste a URL, drop a PDF/EPUB, or paste text to start.</p>
        </Card>
      ) : (
        <div className="space-y-8">
          {articles.length > 0 && (
            <Section title="Quick reads">
              <Grid>{articles.map(d => <DocCard key={d.id} d={d} wpm={wpm} onDelete={handleDelete} />)}</Grid>
            </Section>
          )}
          {books.length > 0 && (
            <Section title="Library">
              <Grid>{books.map(d => <DocCard key={d.id} d={d} wpm={wpm} onDelete={handleDelete} />)}</Grid>
            </Section>
          )}
        </div>
      )}
    </div>
  );
}

function FileBtn({ label, accept, onFile, busy }: { label: string; accept: string; onFile: (f: File) => void; busy: boolean }) {
  return (
    <label>
      <input type="file" accept={accept} hidden disabled={busy} onChange={e => e.target.files && onFile(e.target.files[0])} />
      <Button variant="outline" asChild disabled={busy}>
        <span>{busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Upload className="w-4 h-4 mr-1" />}{label}</span>
      </Button>
    </label>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (<div><h2 className="text-lg font-semibold mb-3">{title}</h2>{children}</div>);
}
function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">{children}</div>;
}
function DocCard({ d, wpm, onDelete }: { d: any; wpm: number; onDelete: (id: string, p?: string) => void }) {
  return (
    <Card className="p-5 hover:shadow-elevated transition-shadow group">
      <Link to={`/read/${d.id}`} className="block">
        <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
          <span>{d.wordCount.toLocaleString()} words · ~{estimateMinutes(d.wordCount - d.position, wpm)} min left</span>
          {d.format && d.format !== 'text' && (
            <span className="px-1.5 py-0.5 rounded bg-secondary text-[10px] uppercase font-semibold">{d.format}</span>
          )}
        </div>
        <div className="flex gap-3">
          {d.coverUrl && <img src={d.coverUrl} alt="" className="w-12 h-16 rounded object-cover" />}
          <div className="flex-1 min-w-0">
            <div className="font-medium line-clamp-2 min-h-[2.5rem]">{d.title}</div>
            {d.author && <div className="text-xs text-muted-foreground truncate">{d.author}</div>}
            {d.sourceUrl && (
              <div className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1">
                <BookOpen className="w-3 h-3" /> Saved from {new URL(d.sourceUrl).hostname.replace(/^www\./, '')}
              </div>
            )}
          </div>
        </div>
        <div className="mt-3 h-1 bg-secondary rounded-full overflow-hidden">
          <div className="h-full bg-primary" style={{ width: `${(d.position / Math.max(1, d.wordCount)) * 100}%` }} />
        </div>
      </Link>
      <button
        onClick={() => onDelete(d.id, d.storagePath)}
        className="opacity-0 group-hover:opacity-100 transition-opacity mt-3 text-xs text-muted-foreground hover:text-destructive flex items-center gap-1">
        <Trash2 className="w-3 h-3" /> Delete
      </button>
    </Card>
  );
}
