import { useStore } from '@/lib/store';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Button } from '@/components/ui/button';
import { InstallButton } from '@/components/InstallButton';
import { useClerk } from '@clerk/react';
import { useAuth } from '@/hooks/use-auth';
import { useVoices } from '@/hooks/use-tts';
import { useMemo } from 'react';

export default function Settings() {
  const settings = useStore(s => s.settings);
  const set = useStore(s => s.setSettings);
  const { user } = useAuth();
  const { signOut } = useClerk();

  return (
    <div className="space-y-6 max-w-2xl px-8 py-8">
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
      <AmbientSettings />
      <PostSessionSettings />

      <Card className="p-6 space-y-3">
        <h3 className="font-semibold">Install</h3>
        <p className="text-sm text-muted-foreground">Add Fovea to your home screen for full-screen, distraction-free reading.</p>
        <InstallButton />
      </Card>

      <Card className="p-6 space-y-3">
        <h3 className="font-semibold">Account</h3>
        <p className="text-sm text-muted-foreground">{user?.email}</p>
        <Button variant="outline" onClick={() => signOut()}>Sign out</Button>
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

function ImportSettings() {
  const settings = useStore(s => s.settings);
  const set = useStore(s => s.setSettings);
  return (
    <Card className="p-6 space-y-5">
      <h3 className="font-semibold">Import & cleaning</h3>
      <Row label="Auto-clean imports with AI"><Switch checked={settings.autoClean} onCheckedChange={(v) => set({ autoClean: v })} /></Row>
      <Row label="Show cleaning summary"><Switch checked={settings.showCleanSummary} onCheckedChange={(v) => set({ showCleanSummary: v })} /></Row>
      <Row label="Strip bibliography / references"><Switch checked={settings.stripBibliography} onCheckedChange={(v) => set({ stripBibliography: v })} /></Row>
      <Row label="Strip footnote markers"><Switch checked={settings.stripFootnotes} onCheckedChange={(v) => set({ stripFootnotes: v })} /></Row>
    </Card>
  );
}

function VoiceoverSettings() {
  const settings = useStore(s => s.settings);
  const set = useStore(s => s.setSettings);
  const voices = useVoices();
  const grouped = useMemo(() => {
    const m = new Map<string, SpeechSynthesisVoice[]>();
    for (const v of voices) {
      const lang = v.lang || 'other';
      if (!m.has(lang)) m.set(lang, []);
      m.get(lang)!.push(v);
    }
    return [...m.entries()].sort(([a], [b]) => (a.startsWith('en') ? -1 : b.startsWith('en') ? 1 : a.localeCompare(b)));
  }, [voices]);

  return (
    <Card className="p-6 space-y-5">
      <h3 className="font-semibold">Voiceover (text-to-speech)</h3>
      <Row label="Enable voiceover"><Switch checked={settings.voiceover} onCheckedChange={(v) => set({ voiceover: v })} /></Row>
      <Row label="Mode">
        <div className="flex gap-1">
          {(['sentence', 'word'] as const).map(m => (
            <Button key={m} size="sm" variant={settings.voiceMode === m ? 'default' : 'outline'} onClick={() => set({ voiceMode: m })}>
              {m === 'sentence' ? 'Sentence (recommended)' : 'Word'}
            </Button>
          ))}
        </div>
      </Row>
      <div className="space-y-2">
        <Label>Voice</Label>
        <select
          className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
          value={settings.voiceURI ?? ''}
          onChange={e => set({ voiceURI: e.target.value || undefined })}>
          <option value="">System default</option>
          {grouped.map(([lang, vs]) => (
            <optgroup key={lang} label={lang}>
              {vs.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      <div className="space-y-2">
        <div className="flex justify-between"><Label>Pitch</Label><span className="text-sm tabular-nums">{settings.voicePitch.toFixed(2)}</span></div>
        <Slider value={[settings.voicePitch]} min={0.5} max={2} step={0.05} onValueChange={([v]) => set({ voicePitch: v })} />
      </div>
      <div className="space-y-2">
        <div className="flex justify-between"><Label>Volume</Label><span className="text-sm tabular-nums">{settings.voiceVolume.toFixed(2)}</span></div>
        <Slider value={[settings.voiceVolume]} min={0} max={1} step={0.05} onValueChange={([v]) => set({ voiceVolume: v })} />
      </div>
      <div className="space-y-2">
        <div className="flex justify-between"><Label>Rate nudge</Label><span className="text-sm tabular-nums">{(settings.voiceRateBoost * 100).toFixed(0)}%</span></div>
        <Slider value={[settings.voiceRateBoost]} min={-0.2} max={0.2} step={0.01} onValueChange={([v]) => set({ voiceRateBoost: v })} />
      </div>
    </Card>
  );
}

function AmbientSettings() {
  const settings = useStore(s => s.settings);
  const set = useStore(s => s.setSettings);
  const opts: { v: typeof settings.ambient; label: string }[] = [
    { v: 'off', label: 'Off' },
    { v: 'brown', label: 'Brown noise' },
    { v: 'pink', label: 'Pink noise' },
    { v: 'rain', label: 'Rain' },
    { v: 'cafe', label: 'Café murmur' },
  ];
  return (
    <Card className="p-6 space-y-5">
      <h3 className="font-semibold">Ambient sound</h3>
      <p className="text-xs text-muted-foreground -mt-3">Auto-ducks to 20% when voiceover is on.</p>
      <Row label="Soundscape">
        <div className="flex flex-wrap gap-1 justify-end">
          {opts.map(o => (
            <Button key={o.v} size="sm" variant={settings.ambient === o.v ? 'default' : 'outline'} onClick={() => set({ ambient: o.v })}>
              {o.label}
            </Button>
          ))}
        </div>
      </Row>
      <div className="space-y-2">
        <div className="flex justify-between"><Label>Volume</Label><span className="text-sm tabular-nums">{settings.ambientVolume.toFixed(2)}</span></div>
        <Slider value={[settings.ambientVolume]} min={0} max={1} step={0.05} onValueChange={([v]) => set({ ambientVolume: v })} />
      </div>
    </Card>
  );
}

function PostSessionSettings() {
  const settings = useStore(s => s.settings);
  const set = useStore(s => s.setSettings);
  return (
    <Card className="p-6 space-y-5">
      <h3 className="font-semibold">After each session</h3>
      <Row label="Show AI summary"><Switch checked={settings.showSummary} onCheckedChange={(v) => set({ showSummary: v })} /></Row>
      <Row label="Offer comprehension quiz"><Switch checked={settings.showQuiz} onCheckedChange={(v) => set({ showQuiz: v })} /></Row>
    </Card>
  );
}
