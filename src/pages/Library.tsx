import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Plus, Upload, Trash2, FileText } from 'lucide-react';
import { estimateMinutes } from '@/lib/rsvp';

export default function Library() {
  const documents = useStore(s => s.documents);
  const addDocument = useStore(s => s.addDocument);
  const deleteDocument = useStore(s => s.deleteDocument);
  const wpm = useStore(s => s.settings.wpm);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const navigate = useNavigate();

  const handleAdd = () => {
    if (!text.trim()) return;
    const id = addDocument({ title: title.trim() || 'Untitled', text });
    setOpen(false); setTitle(''); setText('');
    navigate(`/read/${id}`);
  };

  const onFile = async (file: File) => {
    const t = await file.text();
    const id = addDocument({ title: file.name.replace(/\.[^.]+$/, ''), text: t });
    navigate(`/read/${id}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Library</h1>
        <div className="flex gap-2">
          <label>
            <input type="file" accept=".txt,text/plain" hidden onChange={e => e.target.files && onFile(e.target.files[0])} />
            <Button variant="outline" asChild><span><Upload className="w-4 h-4 mr-1" /> Upload .txt</span></Button>
          </label>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-1" /> Paste text</Button></DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader><DialogTitle>Add reading</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <Input placeholder="Title (optional)" value={title} onChange={e => setTitle(e.target.value)} />
                <Textarea placeholder="Paste article or chapter text here…" rows={12} value={text} onChange={e => setText(e.target.value)} />
                <Button className="w-full" onClick={handleAdd} disabled={!text.trim()}>Add & start reading</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {documents.length === 0 ? (
        <Card className="p-12 text-center border-dashed">
          <FileText className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">Your library is empty. Paste an article to start.</p>
        </Card>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {documents.map(d => (
            <Card key={d.id} className="p-5 hover:shadow-elevated transition-shadow group">
              <Link to={`/read/${d.id}`} className="block">
                <div className="text-xs text-muted-foreground mb-1">
                  {d.wordCount.toLocaleString()} words · ~{estimateMinutes(d.wordCount - d.position, wpm)} min left
                </div>
                <div className="font-medium line-clamp-2 min-h-[3rem]">{d.title}</div>
                <div className="mt-3 h-1 bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-primary" style={{ width: `${(d.position / Math.max(1, d.wordCount)) * 100}%` }} />
                </div>
              </Link>
              <button
                onClick={() => deleteDocument(d.id)}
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
