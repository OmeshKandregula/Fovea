import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';

export default function Auth() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSignIn = async () => {
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) return toast.error(error.message);
    navigate('/');
  };

  const handleSignUp = async () => {
    setLoading(true);
    const { error } = await supabase.auth.signUp({
      email, password,
      options: { emailRedirectTo: `${window.location.origin}/` },
    });
    setLoading(false);
    if (error) return toast.error(error.message);
    toast.success('Check your email to confirm your account.');
  };

  const handleGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/` },
    });
    if (error) toast.error(error.message);
  };

  return (
    <div className="min-h-screen grid grid-cols-1 md:grid-cols-2 safe-x bg-background text-foreground">
      {/* Left: editorial art */}
      <div className="hidden md:block relative overflow-hidden bg-bg-2">
        <div className="absolute inset-0" style={{ background: 'linear-gradient(160deg, hsl(240 12% 11%) 0%, hsl(240 17% 4%) 100%)' }} />
        <div className="absolute" style={{
          width: '70%', height: '70%', top: '15%', left: '15%', borderRadius: '50%',
          background: 'radial-gradient(circle, hsl(var(--accent) / 0.18) 0%, hsl(var(--accent) / 0.02) 50%, transparent 70%)',
        }} />
        <svg viewBox="0 0 600 800" className="absolute inset-0 w-full h-full">
          <defs>
            <linearGradient id="line1" x1="0" x2="1">
              <stop offset="0%" stopColor="hsl(var(--foreground))" stopOpacity="0" />
              <stop offset="50%" stopColor="hsl(var(--foreground))" stopOpacity="0.4" />
              <stop offset="100%" stopColor="hsl(var(--foreground))" stopOpacity="0" />
            </linearGradient>
          </defs>
          {Array.from({ length: 24 }).map((_, i) => (
            <line key={i} x1={80} y1={150 + i * 22} x2={520 - (i % 5) * 30} y2={150 + i * 22}
              stroke={i === 11 ? 'hsl(var(--orp))' : 'url(#line1)'}
              strokeWidth={i === 11 ? 1.5 : 1}
              opacity={i === 11 ? 1 : 0.5}
              style={i === 11 ? { filter: 'drop-shadow(0 0 6px hsl(var(--orp) / 0.6))' } : undefined} />
          ))}
          <circle cx="300" cy="392" r="4" fill="hsl(var(--orp))" style={{ filter: 'drop-shadow(0 0 8px hsl(var(--orp) / 0.8))' }} />
        </svg>
        <div className="font-display absolute left-12 bottom-12 text-[120px] italic leading-[0.85] opacity-[0.08]" style={{ letterSpacing: '-0.05em' }}>
          read<br />well
        </div>
        <div className="font-mono absolute top-8 right-8 text-[11px] text-text-3 tracking-[0.3em]">EST. 2026 · NO. 001</div>
      </div>

      {/* Right: form */}
      <div className="grid place-items-center px-6 md:px-20 py-12">
        <div className="w-full max-w-md animate-fade-up">
          <div className="font-mono text-[11px] text-accent tracking-[0.3em] uppercase mb-10">FocusFlow</div>
          <h1 className="font-display text-4xl md:text-[56px] font-normal leading-[1.0] m-0" style={{ letterSpacing: '-0.03em' }}>
            Read more. <em className="italic font-medium text-accent">Actually</em> finish things.
          </h1>
          <p className="text-text-2 text-[15px] leading-relaxed mt-6 max-w-sm">
            Speed reading for brains that move fast. One word at a time, gently, until the book is done.
          </p>

          <div className="mt-10 space-y-4">
            <Button variant="outline" className="w-full rounded-full border-hairline-2 h-11 text-text-1 hover:bg-surface" onClick={handleGoogle}>
              Continue with Google
            </Button>
            <div className="flex items-center gap-3">
              <div className="h-px bg-hairline flex-1" />
              <span className="font-mono text-[10px] text-text-3 tracking-widest uppercase">or</span>
              <div className="h-px bg-hairline flex-1" />
            </div>
            <Tabs defaultValue="signin">
              <TabsList className="grid grid-cols-2 w-full bg-surface">
                <TabsTrigger value="signin">Sign in</TabsTrigger>
                <TabsTrigger value="signup">Sign up</TabsTrigger>
              </TabsList>
              <TabsContent value="signin" className="space-y-3 pt-4">
                <Field label="Email" value={email} onChange={setEmail} type="email" />
                <Field label="Password" value={password} onChange={setPassword} type="password" />
                <Button className="w-full rounded-full h-11" onClick={handleSignIn} disabled={loading}
                  style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>Sign in</Button>
              </TabsContent>
              <TabsContent value="signup" className="space-y-3 pt-4">
                <Field label="Email" value={email} onChange={setEmail} type="email" />
                <Field label="Password" value={password} onChange={setPassword} type="password" />
                <Button className="w-full rounded-full h-11" onClick={handleSignUp} disabled={loading}
                  style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>Create account</Button>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <div className="space-y-1.5">
      <Label className="font-mono text-[10px] tracking-[0.2em] uppercase text-text-3">{label}</Label>
      <Input type={type} value={value} onChange={e => onChange(e.target.value)}
        className="bg-surface border-hairline-2 h-11" />
    </div>
  );
}
