// Post-session: TL;DR summary + 3-question comprehension quiz.
// Caches results in Supabase so re-runs are free.
import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Sparkles, CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from '@/lib/store';

interface QuizQ { question: string; options: string[]; answer: number }

interface Props {
  documentId: string;
  text: string;
  cachedSummary?: string;
  cachedQuiz?: { questions: QuizQ[] } | null;
  onRestart: () => void;
  onExit: () => void;
}

export function SessionEndCard({ documentId, text, cachedSummary, cachedQuiz, onRestart, onExit }: Props) {
  const settings = useStore(s => s.settings);
  const [summary, setSummary] = useState<string | undefined>(cachedSummary);
  const [quiz, setQuiz] = useState<QuizQ[] | null>(cachedQuiz?.questions ?? null);
  const [busy, setBusy] = useState<'summary' | 'quiz' | null>(null);

  // Auto-fetch summary
  useEffect(() => {
    if (!settings.showSummary || summary) return;
    setBusy('summary');
    supabase.functions.invoke('summarize', { body: { text } })
      .then(async ({ data, error }) => {
        if (error) throw error;
        if (data?.summary) {
          setSummary(data.summary);
          await supabase.from('documents').update({ summary: data.summary } as any).eq('id', documentId);
        }
      })
      .catch((e) => toast.error(e.message ?? 'Summary failed'))
      .finally(() => setBusy(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const generateQuiz = async () => {
    setBusy('quiz');
    try {
      const { data, error } = await supabase.functions.invoke('quiz', { body: { text } });
      if (error) throw error;
      if (data?.questions?.length) {
        setQuiz(data.questions);
        await supabase.from('documents').update({ quiz: data } as any).eq('id', documentId);
      }
    } catch (e: any) { toast.error(e.message ?? 'Quiz failed'); }
    finally { setBusy(null); }
  };

  return (
    <div className="max-w-2xl mx-auto w-full space-y-6 px-4">
      <div className="text-center space-y-2">
        <div className="text-3xl font-semibold">🎉 Session complete</div>
        <p className="text-muted-foreground">Stand up, drink water — you finished it.</p>
      </div>

      {settings.showSummary && (
        <Card className="p-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="w-4 h-4 text-primary" /> Quick recap
          </div>
          {busy === 'summary' && <div className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Generating…</div>}
          {summary && (
            <div className="text-sm whitespace-pre-wrap leading-relaxed">{summary}</div>
          )}
        </Card>
      )}

      {settings.showQuiz && (
        quiz ? <QuizCard questions={quiz} /> : (
          <Card className="p-6 space-y-3">
            <div className="text-sm font-semibold">Test your comprehension</div>
            <p className="text-sm text-muted-foreground">3 quick questions to see what stuck.</p>
            <Button onClick={generateQuiz} disabled={busy === 'quiz'}>
              {busy === 'quiz' ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Sparkles className="w-4 h-4 mr-1" />}
              Generate quiz
            </Button>
          </Card>
        )
      )}

      <div className="flex gap-2 justify-center">
        <Button variant="outline" onClick={onRestart}><RotateCcw className="w-4 h-4 mr-1" /> Read again</Button>
        <Button onClick={onExit}>Back home</Button>
      </div>
    </div>
  );
}

function QuizCard({ questions }: { questions: QuizQ[] }) {
  const [picks, setPicks] = useState<(number | null)[]>(Array(questions.length).fill(null));
  const [submitted, setSubmitted] = useState(false);
  const score = picks.filter((p, i) => p === questions[i].answer).length;
  return (
    <Card className="p-6 space-y-5">
      <div className="text-sm font-semibold">Comprehension quiz</div>
      {questions.map((q, qi) => (
        <div key={qi} className="space-y-2">
          <div className="font-medium text-sm">{qi + 1}. {q.question}</div>
          <div className="grid gap-1.5">
            {q.options.map((opt, oi) => {
              const picked = picks[qi] === oi;
              const correct = q.answer === oi;
              const showState = submitted && (picked || correct);
              return (
                <button
                  key={oi}
                  disabled={submitted}
                  onClick={() => setPicks(p => p.map((x, i) => i === qi ? oi : x))}
                  className={`text-left px-3 py-2 rounded-md border text-sm transition-colors flex items-center gap-2
                    ${picked ? 'border-primary bg-primary/10' : 'border-border'}
                    ${showState && correct ? '!border-green-500/60 !bg-green-500/10' : ''}
                    ${showState && picked && !correct ? '!border-destructive/60 !bg-destructive/10' : ''}`}>
                  {showState && correct && <CheckCircle2 className="w-4 h-4 text-green-500" />}
                  {showState && picked && !correct && <XCircle className="w-4 h-4 text-destructive" />}
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {!submitted ? (
        <Button className="w-full" disabled={picks.some(p => p === null)} onClick={() => setSubmitted(true)}>Check answers</Button>
      ) : (
        <div className="text-center font-medium">You got {score} / {questions.length}</div>
      )}
    </Card>
  );
}
