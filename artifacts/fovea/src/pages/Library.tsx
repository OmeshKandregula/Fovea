import { useState, useMemo, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore, type Document } from '@/lib/store';
import { useAuth } from '@/hooks/use-auth';
import { cloud } from '@/lib/cloud';
import { extractPdf } from '@/lib/pdf';
import { extractEpub } from '@/lib/epub';
import { cleanBookTitle } from '@/lib/titleClean';
import { extractArticle } from '@/lib/article';
import { importDocument } from '@/lib/import';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Plus, Upload, Trash2, FileText, Loader2, Search, Link as LinkIcon, BookOpen, X, Pencil, Check } from 'lucide-react';
import { estimateMinutes } from '@/lib/rsvp';
import { toast } from 'sonner';
import { Cover } from '@/components/Cover';
import { usePendingImports, stageLabel, type PendingImport } from '@/lib/pendingImports';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/** Cover width that fits the current screen (covers are drawn at a fixed pixel size). */
function useCoverWidth() {
  const pick = () => (typeof window === 'undefined' ? 200 : window.innerWidth < 640 ? 148 : window.innerWidth < 1280 ? 168 : 200);
  const [w, setW] = useState(pick);
  useEffect(() => {
    const onResize = () => setW(pick());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return w;
}

const FILTERS = ['All', 'Books', 'Articles', 'In Progress'] as const;

export default function Library() {
  const documents = useStore(s => s.documents);
  const libraryLoaded = useStore(s => s.libraryLoaded);
  const wpm = useStore(s => s.settings.wpm);
  const coverW = useCoverWidth();
  const [confirmDelete, setConfirmDelete] = useState<Document | null>(null);
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<typeof FILTERS[number]>('All');
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState('');
  const navigate = useNavigate();

  const pendingMap = usePendingImports(s => s.items);
  const pendingList = useMemo(() => Object.values(pendingMap).sort((a, b) => b.startedAt - a.startedAt), [pendingMap]);
  const startPending = usePendingImports(s => s.start);
  const updatePending = usePendingImports(s => s.update);
  const finishPending = usePendingImports(s => s.finish);

  const guard = async <T,>(label: string, fn: () => Promise<T>) => {
    if (!user) return undefined;
    setBusy(label);
    try { return await fn(); }
    catch (e: any) { toast.error(e.message ?? 'Import failed'); return undefined; }
    finally { setBusy(null); }
  };

  const handlePaste = () =>
    guard('paste', async () => {
      if (!text.trim()) return;
      const pid = crypto.randomUUID();
      startPending({ id: pid, title: title.trim() || 'Untitled', kind: 'paste', stage: 'extracting', progress: 20 });
      try {
        const doc = await importDocument(user!.id, { title: title.trim() || 'Untitled', text, pendingId: pid });
        setOpen(false); setTitle(''); setText('');
        navigate(`/read/${doc.id}`);
      } catch (e) { updatePending(pid, { stage: 'failed' }); setTimeout(() => finishPending(pid), 2000); throw e; }
    });
  const onTxtFile = (file: File) => guard('txt', async () => {
    const pid = crypto.randomUUID();
    const baseTitle = file.name.replace(/\.[^.]+$/, '');
    startPending({ id: pid, title: baseTitle, kind: 'txt', stage: 'extracting', progress: 15 });
    try {
      const t = await file.text();
      const doc = await importDocument(user!.id, { title: baseTitle, text: t, pendingId: pid });
      navigate(`/read/${doc.id}`);
    } catch (e) { updatePending(pid, { stage: 'failed' }); setTimeout(() => finishPending(pid), 2000); throw e; }
  });
  const onPdfFile = (file: File) => guard('pdf', async () => {
    const pid = crypto.randomUUID();
    const baseTitle = file.name.replace(/\.pdf$/i, '');
    startPending({ id: pid, title: baseTitle, kind: 'pdf', stage: 'extracting', progress: 10, message: 'Extracting PDF text…' });
    try {
      const buf = await file.arrayBuffer();
      const { text, lines } = await extractPdf(buf);
      if (!text.trim()) throw new Error('No selectable text found in PDF.');
      updatePending(pid, { progress: 30 });
      const doc = await importDocument(user!.id, {
        title: baseTitle, text, format: 'pdf',
        detect: { kind: 'pdf', lines }, pendingId: pid,
      });
      navigate(`/read/${doc.id}`);
    } catch (e) { updatePending(pid, { stage: 'failed' }); setTimeout(() => finishPending(pid), 2500); throw e; }
  });
  const onEpubFile = (file: File) => guard('epub', async () => {
    const pid = crypto.randomUUID();
    const baseTitle = file.name.replace(/\.epub$/i, '');
    startPending({ id: pid, title: baseTitle, kind: 'epub', stage: 'extracting', progress: 12, message: 'Parsing EPUB…' });
    try {
      const ep = await extractEpub(file);
      updatePending(pid, { progress: 32, title: ep.title || baseTitle });
      const doc = await importDocument(user!.id, {
        title: ep.title, author: ep.author, text: ep.text, format: 'epub', coverUrl: ep.coverDataUrl,
        detect: { kind: 'epub', chapters: ep.chapters }, pendingId: pid,
      });
      navigate(`/read/${doc.id}`);
    } catch (e) { updatePending(pid, { stage: 'failed' }); setTimeout(() => finishPending(pid), 2500); throw e; }
  });
  // Single upload button: route the picked file to the right importer.
  const onAnyFile = (file: File) => {
    const name = file.name.toLowerCase();
    if (name.endsWith('.pdf') || file.type === 'application/pdf') { void onPdfFile(file); return; }
    if (name.endsWith('.epub') || file.type === 'application/epub+zip') { void onEpubFile(file); return; }
    if (name.endsWith('.txt') || file.type === 'text/plain') { void onTxtFile(file); return; }
    toast.error('Unsupported file type. Upload a PDF, EPUB, or .txt file.');
  };

  const onUrlImport = () => guard('url', async () => {
    if (!url.trim()) return;
    const pid = crypto.randomUUID();
    startPending({ id: pid, title: url.trim(), kind: 'article', stage: 'extracting', progress: 15, message: 'Fetching article…' });
    try {
      const art = await extractArticle(url.trim());
      updatePending(pid, { title: art.title, progress: 35 });
      const doc = await importDocument(user!.id, {
        title: art.title, author: art.author, text: art.text, format: 'article', sourceUrl: art.sourceUrl,
        detect: { kind: 'html', sections: art.sections }, pendingId: pid,
      });
      setUrl('');
      navigate(`/read/${doc.id}`);
    } catch (e) { updatePending(pid, { stage: 'failed' }); setTimeout(() => finishPending(pid), 2500); throw e; }
  });

  const handleDelete = async (id: string) => {
    try {
      await cloud.deleteDocument(id);
    } catch (e) {
      console.warn('Delete failed', e);
      toast.error('Could not delete');
      return;
    }
    useStore.setState(s => ({ documents: s.documents.filter(d => d.id !== id) }));
  };

  const handleRename = async (id: string, newTitle: string) => {
    const t = newTitle.trim();
    if (!t) return;
    useStore.setState(s => ({ documents: s.documents.map(d => d.id === id ? { ...d, title: t } : d) }));
    try {
      await cloud.updateDocument(id, { title: t });
      toast.success('Title updated');
    } catch (e) {
      console.warn('Rename failed', e);
      toast.error('Could not rename');
    }
  };

  const filtered = useMemo(() => documents.filter(d => {
    if (q && !(d.title.toLowerCase().includes(q.toLowerCase()) || (d.author ?? '').toLowerCase().includes(q.toLowerCase()))) return false;
    if (filter === 'Books') return d.format !== 'article';
    if (filter === 'Articles') return d.format === 'article';
    if (filter === 'In Progress') return d.position > 0 && d.position < d.wordCount;
    return true;
  }), [documents, filter, q]);

  const articles = filtered.filter(d => d.format === 'article');
  const books = filtered.filter(d => d.format !== 'article');

  return (
    <div className="max-w-[1240px] mx-auto px-5 sm:px-8 lg:px-14 pt-8 md:pt-14 pb-28 md:pb-16">
      {/* Header */}
      <div className="flex justify-between items-end mb-9">
        <div>
          <div className="eyebrow mb-3">Your shelf</div>
          <h1 className="font-display text-4xl md:text-[48px] font-normal m-0" style={{ letterSpacing: '-0.025em' }}>
            <em className="italic font-medium">Library</em>
          </h1>
        </div>
        <div className="flex items-center gap-3.5">
          <div className="flex items-center rounded-full overflow-hidden h-[38px] transition-all"
            style={{ background: searchOpen ? 'hsl(var(--surface))' : 'transparent', border: `1px solid ${searchOpen ? 'hsl(var(--foreground) / 0.10)' : 'transparent'}` }}>
            <button onClick={() => setSearchOpen(o => !o)} aria-label={searchOpen ? 'Close search' : 'Search your library'}
              className="w-[38px] h-[38px] grid place-items-center text-text-2 hover:text-text-1 transition-colors">
              <Search className="w-4 h-4" />
            </button>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a title…"
              tabIndex={searchOpen ? 0 : -1} aria-label="Find a title"
              className="bg-transparent border-0 outline-none text-text-1 text-[13px] transition-all"
              style={{ width: searchOpen ? 200 : 0, paddingRight: searchOpen ? 14 : 0 }} />
          </div>
        </div>
      </div>

      {/* Import row */}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <FileBtn
          label="Upload file"
          busy={busy === 'txt' || busy === 'pdf' || busy === 'epub'}
          accept=".txt,.pdf,.epub,text/plain,application/pdf,application/epub+zip"
          onFile={onAnyFile}
        />
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button disabled={!!busy} className="rounded-full" style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
              <Plus className="w-4 h-4 mr-1" /> Paste text
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader><DialogTitle className="font-display">Add reading</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <Input placeholder="Title (optional)" value={title} onChange={e => setTitle(e.target.value)} />
              <Textarea placeholder="Paste article or chapter text here…" rows={12} value={text} onChange={e => setText(e.target.value)} />
              <Button className="w-full" onClick={handlePaste} disabled={!text.trim() || busy === 'paste'}>
                {busy === 'paste' && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
                Add & start reading
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-surface border border-hairline mb-10">
        <LinkIcon className="w-4 h-4 text-text-3 ml-1" />
        <Input placeholder="Paste a Substack, Medium, or article URL…" value={url}
          onChange={e => setUrl(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && onUrlImport()}
          disabled={busy === 'url'}
          className="border-0 bg-transparent focus-visible:ring-0 text-text-1 placeholder:text-text-3" />
        <Button onClick={onUrlImport} disabled={!url.trim() || busy === 'url'} className="rounded-full"
          style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
          {busy === 'url' ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Import'}
        </Button>
      </div>

      {/* Filters */}
      <div className="flex gap-2 mb-10 flex-wrap">
        {FILTERS.map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className="px-3.5 py-2 rounded-full text-xs transition-all border"
            style={{
              background: filter === f ? 'hsl(var(--text-1))' : 'transparent',
              color: filter === f ? 'hsl(var(--background))' : 'hsl(var(--text-2))',
              borderColor: filter === f ? 'hsl(var(--text-1))' : 'hsl(var(--foreground) / 0.10)',
            }}>
            {f}
          </button>
        ))}
      </div>

      {!libraryLoaded && documents.length === 0 ? (
        <div className="grid gap-x-6 gap-y-10" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${coverW}px, 1fr))` }}>
          {[0, 1, 2].map(i => (
            <div key={i} className="rounded-md bg-surface animate-pulse" style={{ width: coverW, height: coverW * 1.5 }} />
          ))}
        </div>
      ) : documents.length === 0 && pendingList.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-hairline-2 p-12 text-center">
          <FileText className="w-10 h-10 text-text-3 mx-auto mb-3" />
          <p className="text-text-2">Your library is empty. Paste a URL, drop a PDF/EPUB, or paste text.</p>
        </div>
      ) : (
        <div className="space-y-16">
          {(books.length > 0 || pendingList.some(p => p.kind !== 'article')) && (
            <div>
              <div className="eyebrow mb-2">
                {books.length + pendingList.filter(p => p.kind !== 'article').length} {(books.length + pendingList.filter(p => p.kind !== 'article').length) === 1 ? 'volume' : 'volumes'}
              </div>
              <h3 className="font-display text-2xl font-normal italic mb-6" style={{ letterSpacing: '-0.01em' }}>Books</h3>
              <div className="grid gap-x-6 gap-y-10 items-start" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${coverW}px, 1fr))` }}>
                {pendingList.filter(p => p.kind !== 'article').map((p) => (
                  <div key={p.id}>
                    <PendingBookTile p={p} w={coverW} />
                  </div>
                ))}
                {books.map((d) => (
                  <div key={d.id}>
                    <BookTile doc={d} wpm={wpm} w={coverW} onOpen={() => navigate(`/read/${d.id}`)} onDelete={() => setConfirmDelete(d)} onRename={(t) => handleRename(d.id, t)} />
                  </div>
                ))}
              </div>
            </div>
          )}
          {(articles.length > 0 || pendingList.some(p => p.kind === 'article')) && (
            <div>
              <div className="eyebrow mb-2">{articles.length + pendingList.filter(p => p.kind === 'article').length} saved</div>
              <h3 className="font-display text-2xl font-normal italic mb-2" style={{ letterSpacing: '-0.01em' }}>Articles & Quick Reads</h3>
              <div className="border-t border-hairline">
                {pendingList.filter(p => p.kind === 'article').map(p => (
                  <PendingArticleRow key={p.id} p={p} />
                ))}
                {articles.map(d => (
                  <ArticleRow key={d.id} doc={d} wpm={wpm} onOpen={() => navigate(`/read/${d.id}`)} onDelete={() => setConfirmDelete(d)} onRename={(t) => handleRename(d.id, t)} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => { if (!o) setConfirmDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{confirmDelete ? cleanBookTitle(confirmDelete.title) : ''}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes it from your library on every device, along with its chapters and reading position. It can’t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { if (confirmDelete) void handleDelete(confirmDelete.id); setConfirmDelete(null); }}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function BookTile({ doc, wpm, w, onOpen, onDelete, onRename }: { doc: Document; wpm: number; w: number; onOpen: () => void; onDelete: () => void; onRename: (t: string) => void }) {
  const [hov, setHov] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const r = 16, c = 2 * Math.PI * r;
  const progress = doc.position / Math.max(1, doc.wordCount);
  const display = cleanBookTitle(doc.title);
  const startEdit = (e: React.MouseEvent) => { e.stopPropagation(); setDraft(display); setEditing(true); };
  const save = () => { if (draft.trim() && draft.trim() !== display) onRename(draft.trim()); setEditing(false); };
  return (
    <div className="relative group cursor-pointer" onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ width: w, transform: hov ? 'perspective(900px) rotateX(3deg) rotateY(-3deg) translateY(-6px)' : 'perspective(900px)', transition: 'transform .35s var(--ease)', transformStyle: 'preserve-3d' }}>
      <div onClick={onOpen} role="button" tabIndex={0} aria-label={`Open ${display}`}
        onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}
        style={{ transform: hov ? 'translateZ(20px)' : 'none', transition: 'transform .35s var(--ease)' }}>
        <Cover data={doc} w={w} h={Math.round(w * 1.5)} lift={hov} />
      </div>
      {/* Progress ring */}
      <div className="absolute -top-2.5 -right-2.5 w-11 h-11 rounded-full grid place-items-center bg-background border border-hairline-2">
        <svg width="40" height="40" viewBox="0 0 40 40" style={{ transform: 'rotate(-90deg)' }}>
          <circle cx="20" cy="20" r={r} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth="2" />
          <circle cx="20" cy="20" r={r} fill="none" stroke="hsl(var(--accent))" strokeWidth="2"
            strokeDasharray={c} strokeDashoffset={c * (1 - progress)} strokeLinecap="round"
            style={{ filter: 'drop-shadow(0 0 4px hsl(var(--accent) / 0.4))' }} />
        </svg>
        <div className="absolute font-mono text-[9px] text-text-1">{Math.round(progress * 100)}</div>
      </div>
      <div className="mt-3.5 pl-0.5">
        {editing ? (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus value={draft} onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false); }}
              onBlur={save}
              className="font-display text-[15px] font-medium text-text-1 bg-surface border border-hairline rounded px-1.5 py-0.5 w-full outline-none focus:border-accent"
              style={{ letterSpacing: '-0.01em' }}
            />
            <button onMouseDown={(e) => { e.preventDefault(); save(); }} className="text-text-3 hover:text-accent"><Check className="w-3.5 h-3.5" /></button>
          </div>
        ) : (
          <div className="flex items-start gap-1.5 group/title">
            <div className="font-display text-[15px] font-medium text-text-1 flex-1 min-w-0" style={{ letterSpacing: '-0.01em' }}>{display}</div>
            <button onClick={startEdit} title="Edit title"
              className="opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity text-text-3 hover:text-text-1 mt-0.5">
              <Pencil className="w-3 h-3" />
            </button>
          </div>
        )}
        {doc.author && <div className="font-display text-xs text-text-3 italic">{doc.author}</div>}
        <div className="text-[11px] text-text-3 mt-1 font-mono">~{estimateMinutes(doc.wordCount - doc.position, wpm)} min left</div>
      </div>
      <button onClick={(e) => { e.stopPropagation(); onDelete(); }}
        className="opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity mt-2 text-[11px] text-text-3 hover:text-destructive flex items-center gap-1">
        <Trash2 className="w-3 h-3" /> Delete
      </button>
    </div>
  );
}

function ArticleRow({ doc, wpm, onOpen, onDelete, onRename }: { doc: Document; wpm: number; onOpen: () => void; onDelete: () => void; onRename: (t: string) => void }) {
  const [hov, setHov] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  let source = doc.author ?? 'Saved';
  if (doc.sourceUrl) {
    try { source = new URL(doc.sourceUrl).hostname.replace(/^www\./, ''); } catch { /* invalid URL, fall back to author */ }
  }
  const unread = doc.position === 0;
  const display = cleanBookTitle(doc.title);
  const startEdit = (e: React.MouseEvent) => { e.stopPropagation(); setDraft(display); setEditing(true); };
  const save = () => { if (draft.trim() && draft.trim() !== display) onRename(draft.trim()); setEditing(false); };
  return (
    <div onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)} onClick={editing ? undefined : onOpen}
      className="grid items-center gap-6 py-5 px-4 cursor-pointer relative border-b border-hairline transition-colors group"
      style={{ gridTemplateColumns: 'auto 1fr auto auto auto', background: hov ? 'hsl(var(--surface))' : 'transparent' }}>
      {unread && <div className="absolute left-0 top-3.5 bottom-3.5 w-0.5 bg-accent shadow-[0_0_8px_hsl(var(--accent)/0.4)]" />}
      <div className="w-8 h-8 rounded-lg bg-surface-2 grid place-items-center font-display italic text-sm text-text-2">{source.charAt(0).toUpperCase()}</div>
      <div className="min-w-0">
        <div className="eyebrow !tracking-[0.2em] mb-1.5 truncate">{source}</div>
        {editing ? (
          <input
            autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false); }}
            onBlur={save}
            className="font-display text-lg font-medium text-text-1 leading-tight bg-surface border border-hairline rounded px-2 py-0.5 w-full outline-none focus:border-accent"
            style={{ letterSpacing: '-0.01em' }}
          />
        ) : (
          <div className="font-display text-lg font-medium text-text-1 leading-tight" style={{ letterSpacing: '-0.01em' }}>{display}</div>
        )}
      </div>
      <div className="font-mono text-xs text-text-2 text-right whitespace-nowrap">
        {estimateMinutes(doc.wordCount, wpm)} min<br />
        <span className="text-text-3 text-[10px] tracking-wider">at {wpm} wpm</span>
      </div>
      <button onClick={startEdit} title="Edit title"
        className="opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity text-text-3 hover:text-text-1">
        <Pencil className="w-4 h-4" />
      </button>
      <button onClick={(e) => { e.stopPropagation(); onDelete(); }}
        className="opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity text-text-3 hover:text-destructive">
        <Trash2 className="w-4 h-4" />
      </button>
    </div>
  );
}

function FileBtn({ label, accept, onFile, busy }: { label: string; accept: string; onFile: (f: File) => void; busy: boolean }) {
  return (
    <label>
      <input type="file" accept={accept} hidden disabled={busy}
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
      <Button variant="outline" asChild disabled={busy} className="rounded-full border-hairline-2">
        <span>{busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Upload className="w-4 h-4 mr-1" />}{label}</span>
      </Button>
    </label>
  );
}

function PendingBookTile({ p, w }: { p: PendingImport; w: number }) {
  const failed = p.stage === 'failed';
  const r = 16, c = 2 * Math.PI * r;
  return (
    <div className="relative">
      {/* Skeleton "book" cover */}
      <div className="relative rounded-md overflow-hidden border border-hairline"
        style={{ width: w, height: Math.round(w * 1.5), background: 'linear-gradient(135deg, hsl(var(--surface)) 0%, hsl(var(--surface-2)) 100%)' }}>
        {/* shimmer */}
        {!failed && (
          <div className="absolute inset-0 opacity-60"
            style={{
              background: 'linear-gradient(110deg, transparent 30%, hsl(var(--foreground) / 0.06) 50%, transparent 70%)',
              backgroundSize: '200% 100%',
              animation: 'shimmer 1.6s ease-in-out infinite',
            }} />
        )}
        <div className="absolute inset-0 flex flex-col justify-end p-5 gap-2">
          <BookOpen className="w-6 h-6 text-text-3 mb-2" />
          <div className="font-display text-[15px] font-medium text-text-1 line-clamp-2" style={{ letterSpacing: '-0.01em' }}>
            {p.title || 'Untitled'}
          </div>
          <div className="font-mono text-[9px] tracking-[0.25em] uppercase" style={{ color: failed ? 'hsl(var(--destructive))' : 'hsl(var(--accent))' }}>
            {failed ? 'Failed' : stageLabel[p.stage]}
          </div>
          {!failed && (
            <div className="h-[3px] rounded-full bg-foreground/[0.06] overflow-hidden mt-1">
              <div className="h-full transition-[width] duration-500"
                style={{ width: `${p.progress}%`, background: 'hsl(var(--accent))', boxShadow: '0 0 8px hsl(var(--accent) / 0.5)' }} />
            </div>
          )}
        </div>
      </div>
      {/* Progress ring badge */}
      <div className="absolute -top-2.5 -right-2.5 w-11 h-11 rounded-full grid place-items-center bg-background border border-hairline-2">
        <svg width="40" height="40" viewBox="0 0 40 40" style={{ transform: 'rotate(-90deg)' }}>
          <circle cx="20" cy="20" r={r} fill="none" stroke="hsl(var(--foreground) / 0.06)" strokeWidth="2" />
          <circle cx="20" cy="20" r={r} fill="none" stroke="hsl(var(--accent))" strokeWidth="2"
            strokeDasharray={c} strokeDashoffset={c * (1 - p.progress / 100)} strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset .5s var(--ease)', filter: 'drop-shadow(0 0 4px hsl(var(--accent) / 0.4))' }} />
        </svg>
        <div className="absolute font-mono text-[9px] text-text-1 tabular-nums">{Math.round(p.progress)}</div>
      </div>
      <div className="mt-3.5 pl-0.5">
        <div className="font-mono text-[10px] tracking-[0.22em] uppercase text-text-3">{p.message ?? stageLabel[p.stage]}</div>
      </div>
    </div>
  );
}

function PendingArticleRow({ p }: { p: PendingImport }) {
  const failed = p.stage === 'failed';
  return (
    <div className="grid items-center gap-6 py-5 px-4 relative border-b border-hairline"
      style={{ gridTemplateColumns: 'auto 1fr auto' }}>
      <div className="absolute left-0 top-3.5 bottom-3.5 w-0.5 bg-accent shadow-[0_0_8px_hsl(var(--accent)/0.4)]" />
      <div className="w-8 h-8 rounded-lg bg-surface-2 grid place-items-center">
        {failed ? <X className="w-4 h-4 text-destructive" /> : <Loader2 className="w-4 h-4 text-accent animate-spin" />}
      </div>
      <div className="min-w-0">
        <div className="eyebrow !tracking-[0.2em] mb-1.5 truncate" style={{ color: failed ? 'hsl(var(--destructive))' : undefined }}>
          {failed ? 'Failed' : stageLabel[p.stage]}
        </div>
        <div className="font-display text-lg font-medium text-text-1 leading-tight truncate" style={{ letterSpacing: '-0.01em' }}>
          {p.title || 'Importing…'}
        </div>
        {!failed && (
          <div className="mt-2 h-[2px] rounded bg-foreground/[0.06] overflow-hidden max-w-md">
            <div className="h-full transition-[width] duration-500"
              style={{ width: `${p.progress}%`, background: 'hsl(var(--accent))' }} />
          </div>
        )}
      </div>
      <div className="font-mono text-xs text-text-2 text-right whitespace-nowrap tabular-nums">
        {Math.round(p.progress)}%
      </div>
    </div>
  );
}
