import { useStore } from '@/lib/store';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Button } from '@/components/ui/button';
import { InstallButton } from '@/components/InstallButton';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useVoices } from '@/hooks/use-tts';
import { useMemo } from 'react';

export default function Settings() {
  const settings = useStore(s => s.settings);
  const set = useStore(s => s.setSettings);
  const { user } = useAuth();

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>

      <Card className="p-6 space-y-5">
        <h3 className="font-semibold">Reading</h3>
        <div className="space-y-2">
          <div className="flex justify-between"><Label>Default WPM</Label><span className="text-sm tabular-nums">{settings.wpm}</span></div>
          <Slider value={[settings.wpm]} min={100} max={1200} step={10} onValueChange={([v]) => set({ wpm: v })} />
        </div>
        <Row label="Speed ramp (start at 70%, ramp 30s)"><Switch checked={settings.speedRamp} onCheckedChange={(v) => set({ speedRamp: v })} /></Row>
        <Row label="Chunk size">
          <div className="flex gap-1">{[1, 2, 3].map(n => (
            <Button key={n} size="sm" variant={settings.chunkSize === n ? 'default' : 'outline'} onClick={() => set({ chunkSize: n as 1 | 2 | 3 })}>{n}</Button>
          ))}</div>
        </Row>
        <Row label="Font size">
          <div className="flex gap-1">{(['S', 'M', 'L', 'XL'] as const).map(s => (
            <Button key={s} size="sm" variant={settings.fontSize === s ? 'default' : 'outline'} onClick={() => set({ fontSize: s })}>{s}</Button>
          ))}</div>
        </Row>
        <Row label="Font family">
          <div className="flex gap-1">{(['sans', 'serif', 'dyslexic'] as const).map(f => (
            <Button key={f} size="sm" variant={settings.fontFamily === f ? 'default' : 'outline'} onClick={() => set({ fontFamily: f })}>{f}</Button>
          ))}</div>
        </Row>
      </Card>

      <Card className="p-6 space-y-5">
        <h3 className="font-semibold">Appearance</h3>
        <Row label="Dark mode"><Switch checked={settings.theme === 'dark'} onCheckedChange={(v) => set({ theme: v ? 'dark' : 'light' })} /></Row>
        <Row label="Low-stim mode (mute animations)"><Switch checked={settings.lowStim} onCheckedChange={(v) => set({ lowStim: v })} /></Row>
      </Card>

      <ImportSettings />
      <VoiceoverSettings />

      <Card className="p-6 space-y-3">
        <h3 className="font-semibold">Install</h3>
        <p className="text-sm text-muted-foreground">Add FocusFlow to your home screen for full-screen, distraction-free reading.</p>
        <InstallButton />
      </Card>

      <Card className="p-6 space-y-3">
        <h3 className="font-semibold">Account</h3>
        <p className="text-sm text-muted-foreground">{user?.email}</p>
        <Button variant="outline" onClick={() => supabase.auth.signOut()}>Sign out</Button>
      </Card>

      <Card className="p-6 space-y-2">
        <h3 className="font-semibold">Touch gestures (in reader)</h3>
        <Shortcut k="Tap" desc="Play / pause" />
        <Shortcut k="Swipe ←" desc="Rewind 10 seconds" />
        <Shortcut k="Swipe →" desc="Next sentence" />
        <Shortcut k="Swipe ↑/↓" desc="WPM ±25" />
        <Shortcut k="Double tap" desc="Exit session" />
      </Card>

      <Card className="p-6 space-y-2">
        <h3 className="font-semibold">Keyboard shortcuts</h3>
        <Shortcut k="Space" desc="Play / pause" />
        <Shortcut k="R" desc="Rewind 10 seconds" />
        <Shortcut k="F" desc="Toggle hyperfocus" />
        <Shortcut k="↑ / ↓" desc="WPM ±10%" />
        <Shortcut k="← / →" desc="Step (when paused)" />
        <Shortcut k="[ / ]" desc="Prev / next sentence" />
        <Shortcut k="Esc" desc="Exit session" />
      </Card>
    </div>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-center justify-between"><Label>{label}</Label>{children}</div>
);
const Shortcut = ({ k, desc }: { k: string; desc: string }) => (
  <div className="flex items-center justify-between text-sm">
    <span className="text-muted-foreground">{desc}</span>
    <kbd className="px-2 py-0.5 rounded bg-secondary text-xs">{k}</kbd>
  </div>
);
