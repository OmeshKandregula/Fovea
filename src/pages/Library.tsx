import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '@/lib/store';
import { useAuth } from '@/hooks/use-auth';
import { cloud } from '@/lib/cloud';
import { extractPdfText } from '@/lib/pdf';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Plus, Upload, Trash2, FileText, Loader2 } from 'lucide-react';
import { estimateMinutes } from '@/lib/rsvp';
import { toast } from 'sonner';

export default function Library() {
  const documents = useStore(s => s.documents);
  const wpm = useStore(s => s.settings.wpm);
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const refreshLocal = (doc: any) => {
    useStore.setState(s => ({
      documents: [{
        id: doc.id, title: doc.title, author: doc.author ?? undefined,
        text: doc.content ?? '', wordCount: doc.word_count, position: doc.position,
        createdAt: new Date(doc.created_at).getTime(),
        storagePath: doc.storage_path ?? undefined, format: doc.format,
      }, ...s.documents],
    }));
  };

  const handleAdd = async () => {
    if (!user || !text.trim()) return;
    setBusy(true);
    try {
      const doc = await cloud.addDocument(user.id, { title: title.trim() || 'Untitled', text });
      refreshLocal(doc);
      setOpen(false); setTitle(''); setText('');
      navigate(`/read/${doc.id}`);
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };

  const onTxtFile = async (file: File) => {
    if (!user) return;
    setBusy(true);
    try {
      const t = await file.text();
      const doc = await cloud.addDocument(user.id, { title: file.name.replace(/\.[^.]+$/, ''), text: t });
      refreshLocal(doc);
      navigate(`/read/${doc.id}`);
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };

  const onPdfFile = async (file: File) => {
    if (!user) return;
    setBusy(true);
    toast.info('Extracting PDF text…');
    try {
      const buf = await file.arrayBuffer();
      const text = await extractPdfText(buf);
      if (!text.trim()) throw new Error('No selectable text found in PDF.');
      // Upload original to storage
      const path = `${user.id}/${crypto.randomUUID()}-${file.name}`;
      const up = await supabase.storage.from('documents').upload(path, file, { contentType: 'application/pdf' });
      if (up.error) throw up.error;
      const doc = await cloud.addDocument(user.id, {
        title: file.name.replace(/\.pdf$/i, ''),
        text, format: 'pdf', storagePath: path,
      });
      refreshLocal(doc);
      navigate(`/read/${doc.id}`);
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };

  const handleDelete = async (id: string, storagePath?: string) => {
    await cloud.deleteDocument(id);
    if (storagePath) await supabase.storage.from('documents').remove([storagePath]);
    useStore.setState(s => ({ documents: s.documents.filter(d => d.id !== id) }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Library</h1>
        <div className="flex flex-wrap gap-2">
          <label>
            <input type="file" accept=".txt,text/plain" hidden disabled={busy}
              onChange={e => e.target.files && onTxtFile(e.target.files[0])} />
            <Button variant="outline" asChild disabled={busy}><span><Upload className="w-4 h-4 mr-1" /> .txt</span></Button>
          </label>
          <label>
            <input type="file" accept="application/pdf,.pdf" hidden disabled={busy}
              onChange={e => e.target.files && onPdfFile(e.target.files[0])} />
            <Button variant="outline" asChild disabled={busy}>
              <span>{busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Upload className="w-4 h-4 mr-1" />} PDF</span>
            </Button>
          </label>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button disabled={busy}><Plus className="w-4 h-4 mr-1" /> Paste text</Button></DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader><DialogTitle>Add reading</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <Input placeholder="Title (optional)" value={title} onChange={e => setTitle(e.target.value)} />
                <Textarea placeholder="Paste article or chapter text here…" rows={12} value={text} onChange={e => setText(e.target.value)} />
                <Button className="w-full" onClick={handleAdd} disabled={!text.trim() || busy}>Add & start reading</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {documents.length === 0 ? (
        <Card className="p-12 text-center border-dashed">
          <FileText className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">Your library is empty. Paste an article or upload a PDF to start.</p>
        </Card>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {documents.map(d => (
            <Card key={d.id} className="p-5 hover:shadow-elevated transition-shadow group">
              <Link to={`/read/${d.id}`} className="block">
                <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                  <span>{d.wordCount.toLocaleString()} words · ~{estimateMinutes(d.wordCount - d.position, wpm)} min left</span>
                  {d.format === 'pdf' && <span className="px-1.5 py-0.5 rounded bg-secondary text-[10px] uppercase font-semibold">PDF</span>}
                </div>
                <div className="font-medium line-clamp-2 min-h-[3rem]">{d.title}</div>
                <div className="mt-3 h-1 bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-primary" style={{ width: `${(d.position / Math.max(1, d.wordCount)) * 100}%` }} />
                </div>
              </Link>
              <button
                onClick={() => handleDelete(d.id, d.storagePath)}
                className="opacity-0 group-hover:opacity-100 transition-opacity mt-3 text-xs text-muted-foreground hover:text-destructive flex items-center gap-1">
                <Trash2 className="w-3 h-3" /> Delete
              </button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
