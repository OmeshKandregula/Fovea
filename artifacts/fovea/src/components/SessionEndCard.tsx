// Post-session: TL;DR summary + 3-question comprehension quiz.
import { useEffect, useRef, useState } from 'react';
import { aiQuiz, aiSummarize } from '@/lib/ai';
import { cloud } from '@/lib/cloud';
import { Button } from '@/components/ui/button';
import { Loader2, Sparkles, CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from '@/lib/store';

interface QuizQ { question: string; options: string[]; answer: number }
type QuizData = { questions: QuizQ[] };

interface Props {
  documentId: string;
  text: string;
  cachedSummary?: string;
  cachedQuiz?: QuizData | null;
  /** False while the AI cache is still loading — prevents a duplicate summary request. */
  cacheReady?: boolean;
  /** Store a freshly generated summary back in the reader's cache. */
  onSummary?: (summary: string) => void;
  /** Store a freshly generated quiz back in the reader's cache. */
  onQuiz?: (quiz: QuizData) => void;
  onRestart: () => void;
  onExit: () => void;
}

export function SessionEndCard({ documentId, text, cachedSummary, cachedQuiz, cacheReady = true, onSummary, onQuiz, onRestart, onExit }: Props) {
  const settings = useStore(s => s.settings);
  const [summary, setSummary] = useState<string | undefined>(cachedSummary);
  const [quiz, setQuiz] = useState<QuizQ[] | null>(cachedQuiz?.questions ?? null);
  const [busy, setBusy] = useState<'summary' | 'quiz' | null>(null);
  const requestedRef = useRef(false);
  const hasText = text.trim().length > 0;

  // Adopt cached values that arrive after mount.
  useEffect(() => { if (cachedSummary && !summary) setSummary(cachedSummary); }, [cachedSummary, summary]);
  useEffect(() => { if (cachedQuiz?.questions?.length && !quiz) setQuiz(cachedQuiz.questions); }, [cachedQuiz, quiz]);

  // Auto-fetch the summary once, only when nothing is cached.
  useEffect(() => {
    if (!settings.showSummary || summary || cachedSummary || !cacheReady || !hasText || requestedRef.current) return;
    requestedRef.current = true;
    setBusy('summary');
    aiSummarize(text)
      .then(async (s) => {
        if (s) {
          setSummary(s);
          onSummary?.(s);
          await cloud.updateDocument(documentId, { summary: s }).catch(() => {});
        }
      })
      .catch((e) => { console.warn('Summary failed', e); toast.error('Summary failed'); })
      .finally(() => setBusy(b => (b === 'summary' ? null : b)));
  }, [settings.showSummary, summary, cachedSummary, cacheReady, hasText, text, documentId, onSummary]);

  const generateQuiz = async () => {
    if (!hasText) return;
    setBusy('quiz');
    try {
      const data = await aiQuiz(text);
      if (data?.questions?.length) {
        setQuiz(data.questions);
        onQuiz?.(data);
        await cloud.updateDocument(documentId, { quiz: data }).catch(() => {});
      }
    } catch (e) { console.warn('Quiz failed', e); toast.error('Quiz failed'); }
    finally { setBusy(null); }
  };

  return (
    <div className="max-w-2xl mx-auto w-full space-y-6">
      <div className="text-center space-y-3">
        <div className="font-mono text-[11px] tracking-[0.3em] uppercase text-accent">Session complete</div>
        <h2 className="font-display text-4xl sm:text-5xl font-medium text-text-1 m-0" style={{ letterSpacing: '-0.03em' }}>
          You reached the end.
        </h2>
        <p className="text-text-2">Stand up, stretch, drink some water.</p>
      </div>

      {settings.showSummary && hasText && (
        <section className="rounded-2xl border border-hairline-2 p-5 sm:p-6 space-y-3" style={{ background: 'hsl(var(--surface))' }}>
          <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.2em] uppercase text-text-2">
            <Sparkles className="w-3.5 h-3.5 text-accent" /> Quick recap
          </div>
          {busy === 'summary' && !summary && (
            <div className="text-sm text-text-2 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Writing a summary…</div>
          )}
          {!busy && !summary && !cacheReady && (
            <div className="text-sm text-text-2 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
          )}
          {summary && (
            <div className="text-[15px] text-text-1 whitespace-pre-wrap leading-relaxed">{summary}</div>
          )}
        </section>
      )}

      {settings.showQuiz && hasText && (
        quiz ? <QuizCard questions={quiz} /> : (
          <section className="rounded-2xl border border-hairline-2 p-5 sm:p-6 space-y-3" style={{ background: 'hsl(var(--surface))' }}>
            <div className="font-mono text-[11px] tracking-[0.2em] uppercase text-text-2">Test your comprehension</div>
            <p className="text-sm text-text-2">Three quick questions to see what stuck.</p>
            <Button onClick={generateQuiz} disabled={busy === 'quiz'} className="rounded-full">
              {busy === 'quiz' ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Sparkles className="w-4 h-4 mr-1.5" />}
              Generate quiz
            </Button>
          </section>
        )
      )}

      <div className="flex flex-wrap gap-3 justify-center pt-2">
        <Button variant="outline" onClick={onRestart} className="rounded-full h-11 px-6">
          <RotateCcw className="w-4 h-4 mr-1.5" /> Read again
        </Button>
        <Button onClick={onExit} className="rounded-full h-11 px-6">Back to library</Button>
      </div>
    </div>
  );
}

function QuizCard({ questions }: { questions: QuizQ[] }) {
  const [picks, setPicks] = useState<(number | null)[]>(Array(questions.length).fill(null));
  const [submitted, setSubmitted] = useState(false);
  const score = picks.filter((p, i) => p === questions[i].answer).length;
  return (
    <section className="rounded-2xl border border-hairline-2 p-5 sm:p-6 space-y-5" style={{ background: 'hsl(var(--surface))' }}>
      <div className="font-mono text-[11px] tracking-[0.2em] uppercase text-text-2">Comprehension quiz</div>
      {questions.map((q, qi) => (
        <div key={qi} className="space-y-2">
          <div className="font-medium text-[15px] text-text-1">{qi + 1}. {q.question}</div>
          <div className="grid gap-1.5">
            {q.options.map((opt, oi) => {
              const picked = picks[qi] === oi;
              const correct = q.answer === oi;
              const showState = submitted && (picked || correct);
              return (
                <button
                  key={oi}
                  disabled={submitted}
                  aria-pressed={picked}
                  onClick={() => setPicks(p => p.map((x, i) => i === qi ? oi : x))}
                  className={`text-left px-3.5 py-2.5 rounded-xl border text-sm transition-colors flex items-center gap-2 text-text-1
                    ${picked ? 'border-accent/60 bg-accent/10' : 'border-hairline-2 hover:bg-foreground/[0.03]'}
                    ${showState && correct ? '!border-green-500/60 !bg-green-500/10' : ''}
                    ${showState && picked && !correct ? '!border-destructive/60 !bg-destructive/10' : ''}`}>
                  {showState && correct && <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" />}
                  {showState && picked && !correct && <XCircle className="w-4 h-4 text-destructive shrink-0" />}
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {!submitted ? (
        <Button className="w-full rounded-full h-11" disabled={picks.some(p => p === null)} onClick={() => setSubmitted(true)}>Check answers</Button>
      ) : (
        <div className="text-center font-medium text-text-1">You got {score} / {questions.length}</div>
      )}
    </section>
  );
}
