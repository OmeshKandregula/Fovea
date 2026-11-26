import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore, fontSizePx, fontFamilyClass } from '@/lib/store';
import { Slider } from '@/components/ui/slider';
import { SlidersHorizontal, X, Check } from 'lucide-react';
import { useVoices, ttsSupported } from '@/hooks/use-tts';

const SIZES = ['S', 'M', 'L', 'XL'] as const;
const FAMILIES: { id: 'sans' | 'serif' | 'dyslexic'; label: string }[] = [
  { id: 'sans', label: 'Sans' },
  { id: 'serif', label: 'Serif' },
  { id: 'dyslexic', label: 'Mono' },
];
const CHUNKS = [1, 2, 3] as const;

/** Shared look for the reader's round icon buttons (40px touch target). */
export const readerIconBtn =
  'inline-flex items-center justify-center shrink-0 w-10 h-10 rounded-full transition-colors outline-none ' +
  'focus-visible:ring-2 focus-visible:ring-[hsl(var(--accent)/0.5)] disabled:opacity-40 disabled:pointer-events-none';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Extra classes for the trigger button (e.g. to hide it on small screens). */
  triggerClassName?: string;
}

/**
 * Reader preferences popover. The panel is portalled to <body> so its
 * backdrop isn't trapped inside the blurred/transformed control bar
 * (backdrop-filter creates a containing block for fixed elements).
 */
export function ReaderSettingsPanel({ open, onOpenChange, triggerClassName = '' }: Props) {
  const settings = useStore(s => s.settings);
  const setSettings = useStore(s => s.setSettings);
  const [tab, setTab] = useState<'reading' | 'voice'>('reading');
  const panelRef = useRef<HTMLDivElement>(null);

  const allVoices = useVoices();

  // Pick the best English voices: prefer premium/enhanced/natural, then local
  const voiceOptions = useMemo(() => {
    const en = allVoices.filter(v => v.lang.startsWith('en'));
    const score = (v: SpeechSynthesisVoice) => {
      let s = 0;
      const n = v.name.toLowerCase();
      if (n.includes('premium') || n.includes('enhanced') || n.includes('natural')) s += 4;
      if (n.includes('neural') || n.includes('wavenet') || n.includes('studio')) s += 3;
      if (v.localService) s += 1;
      if (v.lang === 'en-US') s += 1;
      return s;
    };
    return en.sort((a, b) => score(b) - score(a)).slice(0, 10);
  }, [allVoices]);

  const selectedVoiceURI = settings.voiceURI ?? voiceOptions[0]?.voiceURI ?? '';

  // Esc closes; move focus into the panel when it opens.
  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onOpenChange(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  return (
    <>
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        title="Reading preferences"
        aria-label="Reading preferences"
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`${readerIconBtn} ${open ? 'text-accent bg-accent/10' : 'text-text-2 hover:text-text-1 hover:bg-foreground/[0.06]'} ${triggerClassName}`}>
        <SlidersHorizontal className="w-[18px] h-[18px]" />
      </button>

      {open && createPortal(
        <>
          <div className="fixed inset-0 z-[70] bg-background/40" onClick={() => onOpenChange(false)} aria-hidden />
          <div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Reading preferences"
            className="fixed left-1/2 -translate-x-1/2 z-[71] w-[min(440px,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl border border-hairline-2 p-4 sm:p-5 animate-fade-up outline-none"
            style={{
              bottom: 'calc(env(safe-area-inset-bottom) + 5.5rem)',
              maxHeight: 'calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 7rem)',
              background: 'hsl(var(--surface))',
              boxShadow: 'var(--shadow-elevated, var(--shadow-soft))',
            }}>

            <div className="flex items-center justify-between mb-2">
              <div role="tablist" className="flex rounded-full border border-hairline-2 overflow-hidden text-[11px] font-mono tracking-[0.14em] uppercase">
                {(['reading', 'voice'] as const).map(t => (
                  <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                    className="px-4 py-2 transition-colors"
                    style={tab === t ? { background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }
                      : { color: 'hsl(var(--text-2))' }}>
                    {t}
                  </button>
                ))}
              </div>
              <button onClick={() => onOpenChange(false)} aria-label="Close preferences" title="Close"
                className="w-9 h-9 grid place-items-center rounded-full text-text-2 hover:text-text-1 hover:bg-foreground/[0.06]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {tab === 'reading' && (
              <>
                <Row label="Size">
                  <Segmented
                    options={SIZES.map(s => ({ id: s, label: s }))}
                    value={settings.fontSize}
                    onChange={(v) => setSettings({ fontSize: v })} mono />
                </Row>

                <Row label="Font">
                  <Segmented
                    options={FAMILIES.map(f => ({ id: f.id, label: f.label }))}
                    value={settings.fontFamily}
                    onChange={(v) => setSettings({ fontFamily: v })} />
                </Row>

                <Row label="Words at a time">
                  <Segmented
                    options={CHUNKS.map(c => ({ id: c, label: String(c) }))}
                    value={settings.chunkSize}
                    onChange={(v) => setSettings({ chunkSize: v })} mono />
                </Row>

                <Row label="Spacing">
                  <div className="flex items-center gap-3 w-full max-w-[220px]">
                    <Slider value={[settings.letterSpacing]} min={-0.06} max={0.12} step={0.01}
                      aria-label="Letter spacing"
                      onValueChange={([v]) => setSettings({ letterSpacing: v })} className="flex-1" />
                    <span className="font-mono text-[11px] text-text-2 w-10 text-right tabular-nums">{settings.letterSpacing.toFixed(2)}</span>
                  </div>
                </Row>

                <Row label="Speed ramp">
                  <Toggle on={settings.speedRamp} onChange={(v) => setSettings({ speedRamp: v })} label="Ease into speed over 30 seconds" />
                </Row>

                <Row label="Dyslexia-friendly">
                  <Toggle
                    on={settings.fontFamily === 'dyslexic'}
                    label="Dyslexia-friendly spacing"
                    onChange={(turningOn) => setSettings({
                      fontFamily: turningOn ? 'dyslexic' : 'sans',
                      letterSpacing: turningOn ? 0.05 : -0.03,
                    })} />
                </Row>

                <div className="mt-2 pt-3 border-t border-hairline">
                  <Preview />
                </div>
              </>
            )}

            {tab === 'voice' && (
              <>
                {!ttsSupported ? (
                  <p className="text-text-2 text-[13px] py-4 text-center">Voiceover isn't supported in this browser.</p>
                ) : (
                  <>
                    <Row label="Voiceover">
                      <Toggle on={settings.voiceover} onChange={(v) => setSettings({ voiceover: v })} label="Voiceover" />
                    </Row>
                    <Row label="Mode">
                      <Segmented
                        options={[{ id: 'sentence' as const, label: 'Sentence' }, { id: 'word' as const, label: 'Word' }]}
                        value={settings.voiceMode}
                        onChange={(v) => setSettings({ voiceMode: v })} />
                    </Row>
                    <Row label="Volume">
                      <div className="flex items-center gap-3 w-full max-w-[220px]">
                        <Slider value={[settings.voiceVolume]} min={0} max={1} step={0.05}
                          aria-label="Voice volume"
                          onValueChange={([v]) => setSettings({ voiceVolume: v })} className="flex-1" />
                        <span className="font-mono text-[11px] text-text-2 w-10 text-right tabular-nums">{Math.round(settings.voiceVolume * 100)}</span>
                      </div>
                    </Row>
                    <Row label="Pitch">
                      <div className="flex items-center gap-3 w-full max-w-[220px]">
                        <Slider value={[settings.voicePitch]} min={0.5} max={2} step={0.1}
                          aria-label="Voice pitch"
                          onValueChange={([v]) => setSettings({ voicePitch: v })} className="flex-1" />
                        <span className="font-mono text-[11px] text-text-2 w-10 text-right tabular-nums">{settings.voicePitch.toFixed(1)}</span>
                      </div>
                    </Row>
                    <Row label="Speed offset">
                      <div className="flex items-center gap-3 w-full max-w-[220px]">
                        <Slider value={[settings.voiceRateBoost]} min={-0.3} max={0.3} step={0.05}
                          aria-label="Voice speed offset"
                          onValueChange={([v]) => setSettings({ voiceRateBoost: v })} className="flex-1" />
                        <span className="font-mono text-[11px] text-text-2 w-10 text-right tabular-nums">
                          {settings.voiceRateBoost >= 0 ? '+' : ''}{settings.voiceRateBoost.toFixed(2)}
                        </span>
                      </div>
                    </Row>

                    <div className="eyebrow !text-[10px] !tracking-[0.22em] mt-3 mb-2">Voice</div>
                    {voiceOptions.length === 0 ? (
                      <p className="text-text-2 text-[12px] py-3 text-center">No English voices found on this device.</p>
                    ) : (
                      <div className="flex flex-col gap-1 max-h-52 overflow-y-auto overscroll-contain pr-1">
                        {voiceOptions.map(v => {
                          const isSelected = v.voiceURI === selectedVoiceURI;
                          const shortName = v.name.replace(/\s*\(.*\)/, '').trim();
                          return (
                            <button
                              key={v.voiceURI}
                              onClick={() => setSettings({ voiceURI: v.voiceURI })}
                              aria-pressed={isSelected}
                              className="flex items-center justify-between px-3 py-2.5 rounded-xl text-left text-[13px] transition-colors border"
                              style={{
                                background: isSelected ? 'hsl(var(--accent) / 0.12)' : 'transparent',
                                color: isSelected ? 'hsl(var(--accent))' : 'hsl(var(--text-2))',
                                borderColor: isSelected ? 'hsl(var(--accent) / 0.35)' : 'hsl(var(--foreground) / 0.08)',
                              }}>
                              <div className="min-w-0">
                                <div className="font-medium truncate">{shortName}</div>
                                <div className="text-[10px] font-mono opacity-70">{v.lang}{v.localService ? ' · local' : ' · online'}</div>
                              </div>
                              {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </>,
        document.body,
      )}
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-text-2 shrink-0">{label}</div>
      <div className="flex-1 flex justify-end min-w-0">{children}</div>
    </div>
  );
}

function Segmented<T extends string | number>({ options, value, onChange, mono }: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  mono?: boolean;
}) {
  return (
    <div className="flex gap-1">
      {options.map(o => {
        const active = o.id === value;
        return (
          <button key={String(o.id)} onClick={() => onChange(o.id)} aria-pressed={active}
            className={`min-w-9 h-9 px-3 rounded-full text-[12px] transition-colors border ${mono ? 'font-mono tracking-wider' : ''}`}
            style={{
              background: active ? 'hsl(var(--text-1))' : 'transparent',
              color: active ? 'hsl(var(--background))' : 'hsl(var(--text-2))',
              borderColor: active ? 'transparent' : 'hsl(var(--foreground) / 0.10)',
            }}>{o.label}</button>
        );
      })}
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className="relative w-11 h-6 rounded-full border transition-colors"
      style={{
        background: on ? 'hsl(var(--accent) / 0.85)' : 'hsl(var(--foreground) / 0.08)',
        borderColor: on ? 'transparent' : 'hsl(var(--foreground) / 0.12)',
      }}>
      <span className="absolute top-0.5 w-5 h-5 rounded-full transition-[left]"
        style={{ left: on ? 'calc(100% - 1.375rem)' : '0.125rem', background: on ? 'hsl(var(--background))' : 'hsl(var(--text-2))' }} />
    </button>
  );
}

function Preview() {
  const s = useStore(st => st.settings);
  return (
    <div className="text-center py-2 overflow-hidden">
      <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-text-3 mb-2">Preview</div>
      <div className={`${fontSizePx(s.fontSize)} ${fontFamilyClass(s.fontFamily)} font-medium text-text-1`}
        style={{ letterSpacing: `${s.letterSpacing}em`, lineHeight: 1.1 }}>
        f<span style={{ color: 'hsl(var(--accent))' }}>o</span>cus
      </div>
    </div>
  );
}
