import { useMemo } from 'react';
import { LogOut } from 'lucide-react';
import { useStore } from '@/lib/store';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { InstallButton } from '@/components/InstallButton';
import { useAuth, useSignOut } from '@/hooks/use-auth';
import { useVoices } from '@/hooks/use-tts';
import { cn } from '@/lib/utils';

export default function Settings() {
  const settings = useStore(s => s.settings);
  const set = useStore(s => s.setSettings);
  const { user } = useAuth();
  const { signOut } = useSignOut();
  const name = user?.name || user?.email?.split('@')[0] || 'Reader';

  return (
    <div className="max-w-[760px] mx-auto px-5 sm:px-8 md:px-12 pt-8 md:pt-14 pb-28 md:pb-16">
      <div className="mb-10 animate-fade-up">
        <div className="eyebrow mb-3">Preferences</div>
        <h1 className="font-display text-4xl md:text-[48px] font-normal m-0" style={{ letterSpacing: '-0.025em' }}>
          <em className="italic font-medium">Settings</em>
        </h1>
      </div>

      <Section title="Account">
        <div className="flex flex-wrap items-center gap-4 py-4">
          <span className="w-11 h-11 rounded-full grid place-items-center font-display text-lg shrink-0"
            style={{ background: 'hsl(var(--accent) / 0.16)', color: 'hsl(var(--accent))' }}>
            {name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-text-1 truncate">{name}</div>
            <div className="text-sm text-text-2 truncate">{user?.email}</div>
          </div>
          <button onClick={() => { void signOut(); }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-hairline-2 text-sm text-text-1 hover:bg-foreground/[0.04] transition-colors">
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </div>
      </Section>

      <Section title="Reading">
        <SliderRow label="Default speed" value={`${settings.wpm} wpm`}>
          <Slider value={[settings.wpm]} min={100} max={1200} step={10} onValueChange={([v]) => set({ wpm: v })} />
        </SliderRow>
        <Row label="Speed ramp" hint="Start at 70% and build up over 30 seconds">
          <Switch checked={settings.speedRamp} onCheckedChange={(v) => set({ speedRamp: v })} />
        </Row>
        <Row label="Words per flash">
          <Segmented value={settings.chunkSize} options={[1, 2, 3].map(n => ({ v: n as 1 | 2 | 3, label: String(n) }))} onChange={(v) => set({ chunkSize: v })} />
        </Row>
        <Row label="Text size">
          <Segmented value={settings.fontSize} options={(['S', 'M', 'L', 'XL'] as const).map(s => ({ v: s, label: s }))} onChange={(v) => set({ fontSize: v })} />
        </Row>
        <Row label="Font">
          <Segmented value={settings.fontFamily}
            options={[{ v: 'sans' as const, label: 'Sans' }, { v: 'serif' as const, label: 'Serif' }, { v: 'dyslexic' as const, label: 'Mono' }]}
            onChange={(v) => set({ fontFamily: v })} />
        </Row>
        <Row label="Low-stimulation mode" hint="Fewer animations">
          <Switch checked={settings.lowStim} onCheckedChange={(v) => set({ lowStim: v })} />
        </Row>
      </Section>

      <Section title="Import & cleaning">
        <Row label="Clean up imports with AI" hint="Removes headers, page numbers and boilerplate">
          <Switch checked={settings.autoClean} onCheckedChange={(v) => set({ autoClean: v })} />
        </Row>
        <Row label="Show what was cleaned"><Switch checked={settings.showCleanSummary} onCheckedChange={(v) => set({ showCleanSummary: v })} /></Row>
        <Row label="Remove bibliography and references"><Switch checked={settings.stripBibliography} onCheckedChange={(v) => set({ stripBibliography: v })} /></Row>
        <Row label="Remove footnote markers"><Switch checked={settings.stripFootnotes} onCheckedChange={(v) => set({ stripFootnotes: v })} /></Row>
      </Section>

      <VoiceoverSettings />
      <AmbientSettings />

      <Section title="After each session">
        <Row label="Show an AI summary"><Switch checked={settings.showSummary} onCheckedChange={(v) => set({ showSummary: v })} /></Row>
        <Row label="Offer a comprehension quiz"><Switch checked={settings.showQuiz} onCheckedChange={(v) => set({ showQuiz: v })} /></Row>
      </Section>

      <Section title="Install">
        <div className="flex flex-wrap items-center justify-between gap-4 py-4">
          <p className="text-sm text-text-2 max-w-sm">Add Fovea to your home screen for full-screen, distraction-free reading.</p>
          <InstallButton />
        </div>
      </Section>

      <Section title="Shortcuts">
        <div className="grid sm:grid-cols-2 gap-x-10">
          <div>
            <div className="text-xs text-text-3 uppercase tracking-wider pt-4 pb-1">Touch</div>
            <Shortcut k="Tap" desc="Play / pause" />
            <Shortcut k="Swipe ←" desc="Back 10 seconds" />
            <Shortcut k="Swipe →" desc="Next sentence" />
            <Shortcut k="Swipe ↑ / ↓" desc="Faster / slower" />
          </div>
          <div>
            <div className="text-xs text-text-3 uppercase tracking-wider pt-4 pb-1">Keyboard</div>
            <Shortcut k="Space" desc="Play / pause" />
            <Shortcut k="R" desc="Back 10 seconds" />
            <Shortcut k="↑ / ↓" desc="Faster / slower" />
            <Shortcut k="← / →" desc="Step a word (paused)" />
            <Shortcut k="[ / ]" desc="Previous / next sentence" />
            <Shortcut k="F" desc="Hyperfocus" />
            <Shortcut k="Esc" desc="Close panel, then exit" />
          </div>
        </div>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="eyebrow mb-1">{title}</h2>
      <div className="divide-y divide-[hsl(var(--foreground)/0.06)] border-y border-hairline">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-4">
      <div className="min-w-0">
        <div className="text-[15px] text-text-1">{label}</div>
        {hint && <div className="text-[13px] text-text-2 mt-0.5">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function SliderRow({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  return (
    <div className="py-4 space-y-3">
      <div className="flex justify-between items-baseline">
        <span className="text-[15px] text-text-1">{label}</span>
        <span className="font-mono text-sm text-text-2 tabular-nums">{value}</span>
      </div>
      {children}
    </div>
  );
}

function Segmented<T extends string | number>({ value, options, onChange }: {
  value: T; options: { v: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap justify-end gap-1 p-1 rounded-full border border-hairline bg-surface">
      {options.map(o => (
        <button key={String(o.v)} onClick={() => onChange(o.v)} aria-pressed={value === o.v}
          className={cn('px-3 min-w-[36px] h-8 rounded-full text-[13px] transition-colors',
            value === o.v ? 'bg-accent text-accent-foreground font-medium' : 'text-text-2 hover:text-text-1')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const Shortcut = ({ k, desc }: { k: string; desc: string }) => (
  <div className="flex items-center justify-between py-2 text-sm">
    <span className="text-text-2">{desc}</span>
    <kbd className="px-2 py-0.5 rounded-md border border-hairline-2 bg-surface font-mono text-xs text-text-1">{k}</kbd>
  </div>
);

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
    <Section title="Voiceover">
      <Row label="Read aloud" hint="Uses your device's text-to-speech voices">
        <Switch checked={settings.voiceover} onCheckedChange={(v) => set({ voiceover: v })} />
      </Row>
      <Row label="Mode">
        <Segmented value={settings.voiceMode}
          options={[{ v: 'sentence' as const, label: 'Sentence' }, { v: 'word' as const, label: 'Word' }]}
          onChange={(v) => set({ voiceMode: v })} />
      </Row>
      <div className="py-4 space-y-2">
        <label htmlFor="voice-select" className="text-[15px] text-text-1">Voice</label>
        <select id="voice-select"
          className="w-full h-11 rounded-xl border border-hairline-2 bg-surface px-3 text-sm text-text-1"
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
      <SliderRow label="Pitch" value={settings.voicePitch.toFixed(2)}>
        <Slider value={[settings.voicePitch]} min={0.5} max={2} step={0.05} onValueChange={([v]) => set({ voicePitch: v })} />
      </SliderRow>
      <SliderRow label="Volume" value={`${Math.round(settings.voiceVolume * 100)}%`}>
        <Slider value={[settings.voiceVolume]} min={0} max={1} step={0.05} onValueChange={([v]) => set({ voiceVolume: v })} />
      </SliderRow>
      <SliderRow label="Rate nudge" value={`${settings.voiceRateBoost >= 0 ? '+' : ''}${(settings.voiceRateBoost * 100).toFixed(0)}%`}>
        <Slider value={[settings.voiceRateBoost]} min={-0.2} max={0.2} step={0.01} onValueChange={([v]) => set({ voiceRateBoost: v })} />
      </SliderRow>
    </Section>
  );
}

function AmbientSettings() {
  const settings = useStore(s => s.settings);
  const set = useStore(s => s.setSettings);
  const opts: { v: typeof settings.ambient; label: string }[] = [
    { v: 'off', label: 'Off' },
    { v: 'brown', label: 'Brown' },
    { v: 'pink', label: 'Pink' },
    { v: 'rain', label: 'Rain' },
    { v: 'cafe', label: 'Café' },
  ];
  return (
    <Section title="Ambient sound">
      <div className="py-4 space-y-3">
        <div>
          <div className="text-[15px] text-text-1">Soundscape</div>
          <div className="text-[13px] text-text-2 mt-0.5">Quietens automatically while voiceover speaks</div>
        </div>
        <Segmented value={settings.ambient} options={opts} onChange={(v) => set({ ambient: v })} />
      </div>
      <SliderRow label="Volume" value={`${Math.round(settings.ambientVolume * 100)}%`}>
        <Slider value={[settings.ambientVolume]} min={0} max={1} step={0.05} onValueChange={([v]) => set({ ambientVolume: v })} />
      </SliderRow>
    </Section>
  );
}