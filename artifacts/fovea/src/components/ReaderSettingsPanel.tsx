import { useMemo, useState } from 'react';
import { useStore, fontSizePx, fontFamilyClass } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Sliders, X, Check } from 'lucide-react';
import { useVoices } from '@/hooks/use-tts';

const SIZES = ['S', 'M', 'L', 'XL'] as const;
const FAMILIES: { id: 'sans' | 'serif' | 'dyslexic'; label: string }[] = [
  { id: 'sans', label: 'Sans' },
  { id: 'serif', label: 'Serif' },
  { id: 'dyslexic', label: 'Mono' },
];

export function ReaderSettingsPanel({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  const settings = useStore(s => s.settings);
  const setSettings = useStore(s => s.setSettings);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'reading' | 'voice'>('reading');

  const setOpenAnd = (v: boolean) => { setOpen(v); onOpenChange?.(v); };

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

  return (
    <>
      <Button
        variant="ghost" size="icon"
        onClick={() => setOpenAnd(!open)}
        title="Reading preferences"
        className={open ? 'text-accent' : 'text-text-2 hover:text-text-1'}>
        <Sliders className="w-4 h-4" />
      </Button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpenAnd(false)} />
          <div
            role="dialog"
            aria-label="Reading preferences"
            className="fixed bottom-28 left-1/2 -translate-x-1/2 z-40 w-[min(440px,92vw)] rounded-2xl border border-hairline backdrop-blur-xl p-5 animate-fade-up"
            style={{ background: 'hsl(var(--surface) / 0.92)', boxShadow: 'var(--shadow-soft)' }}>

            <div className="flex items-center justify-between mb-3">
              <div className="flex gap-1 rounded-full border border-hairline overflow-hidden text-[10px] font-mono tracking-widest"
                style={{ background: 'hsl(var(--surface) / 0.5)' }}>
                {(['reading', 'voice'] as const).map(t => (
                  <button key={t} onClick={() => setTab(t)}
                    className="px-3.5 py-1.5 transition-colors capitalize"
                    style={tab === t ? { background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }
                      : { color: 'hsl(var(--text-2))' }}>
                    {t}
                  </button>
                ))}
              </div>
              <button onClick={() => setOpenAnd(false)} className="text-text-3 hover:text-text-1">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {tab === 'reading' && (
              <>
                <Row label="Size">
                  <div className="flex gap-1.5">
                    {SIZES.map(s => (
                      <button key={s} onClick={() => setSettings({ fontSize: s })}
                        className="px-3 py-1.5 rounded-full font-mono text-[11px] tracking-wider transition-colors border"
                        style={{
                          background: settings.fontSize === s ? 'hsl(var(--text-1))' : 'transparent',
                          color: settings.fontSize === s ? 'hsl(var(--background))' : 'hsl(var(--text-2))',
                          borderColor: 'hsl(var(--foreground) / 0.10)',
                        }}>{s}</button>
                    ))}
                  </div>
                </Row>

                <Row label="Font">
                  <div className="flex gap-1.5">
                    {FAMILIES.map(f => (
                      <button key={f.id} onClick={() => setSettings({ fontFamily: f.id })}
                        className="px-3 py-1.5 rounded-full text-[12px] transition-colors border"
                        style={{
                          background: settings.fontFamily === f.id ? 'hsl(var(--text-1))' : 'transparent',
                          color: settings.fontFamily === f.id ? 'hsl(var(--background))' : 'hsl(var(--text-2))',
                          borderColor: 'hsl(var(--foreground) / 0.10)',
                          fontFamily: f.id === 'serif' ? 'var(--font-display, serif)' : f.id === 'dyslexic' ? 'monospace' : 'inherit',
                        }}>{f.label}</button>
                    ))}
                  </div>
                </Row>

                <Row label="Spacing">
                  <div className="flex items-center gap-3 w-full">
                    <Slider value={[settings.letterSpacing]} min={-0.06} max={0.12} step={0.01}
                      onValueChange={([v]) => setSettings({ letterSpacing: v })} className="flex-1" />
                    <span className="font-mono text-[11px] text-text-2 w-10 text-right tabular-nums">{settings.letterSpacing.toFixed(2)}</span>
                  </div>
                </Row>

                <Row label="Dyslexia-friendly">
                  <button
                    onClick={() => {
                      const turningOn = settings.fontFamily !== 'dyslexic';
                      setSettings({
                        fontFamily: turningOn ? 'dyslexic' : 'sans',
                        letterSpacing: turningOn ? 0.05 : -0.03,
                      });
                    }}
                    className="px-3 py-1.5 rounded-full text-[12px] border transition-colors"
                    style={{
                      background: settings.fontFamily === 'dyslexic' ? 'hsl(var(--accent) / 0.14)' : 'transparent',
                      color: settings.fontFamily === 'dyslexic' ? 'hsl(var(--accent))' : 'hsl(var(--text-2))',
                      borderColor: settings.fontFamily === 'dyslexic' ? 'hsl(var(--accent) / 0.4)' : 'hsl(var(--foreground) / 0.10)',
                    }}>
                    {settings.fontFamily === 'dyslexic' ? 'On' : 'Off'}
                  </button>
                </Row>

                <div className="mt-3 pt-3 border-t border-hairline">
                  <Preview />
                </div>
              </>
            )}

            {tab === 'voice' && (
              <>
                {voiceOptions.length === 0 ? (
                  <p className="text-text-3 text-[12px] py-4 text-center">No voices found. Enable voiceover in the bottom bar first.</p>
                ) : (
                  <>
                    <div className="font-mono text-[9px] tracking-[0.25em] uppercase text-text-3 mb-2">Voice</div>
                    <div className="flex flex-col gap-1 max-h-52 overflow-y-auto pr-1 mb-3">
                      {voiceOptions.map(v => {
                        const isSelected = v.voiceURI === selectedVoiceURI;
                        const shortName = v.name.replace(/\s*\(.*\)/, '').trim();
                        return (
                          <button
                            key={v.voiceURI}
                            onClick={() => setSettings({ voiceURI: v.voiceURI })}
                            className="flex items-center justify-between px-3 py-2 rounded-xl text-left text-[12px] transition-colors border"
                            style={{
                              background: isSelected ? 'hsl(var(--accent) / 0.12)' : 'transparent',
                              color: isSelected ? 'hsl(var(--accent))' : 'hsl(var(--text-2))',
                              borderColor: isSelected ? 'hsl(var(--accent) / 0.35)' : 'hsl(var(--foreground) / 0.08)',
                            }}>
                            <div>
                              <div className="font-medium">{shortName}</div>
                              <div className="text-[10px] font-mono opacity-60">{v.lang}{v.localService ? ' · local' : ' · online'}</div>
                            </div>
                            {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>

                    <Row label="Pitch">
                      <div className="flex items-center gap-3 w-full">
                        <Slider value={[settings.voicePitch]} min={0.5} max={2} step={0.1}
                          onValueChange={([v]) => setSettings({ voicePitch: v })} className="flex-1" />
                        <span className="font-mono text-[11px] text-text-2 w-8 text-right tabular-nums">{settings.voicePitch.toFixed(1)}</span>
                      </div>
                    </Row>

                    <Row label="Speed offset">
                      <div className="flex items-center gap-3 w-full">
                        <Slider value={[settings.voiceRateBoost]} min={-0.3} max={0.3} step={0.05}
                          onValueChange={([v]) => setSettings({ voiceRateBoost: v })} className="flex-1" />
                        <span className="font-mono text-[11px] text-text-2 w-10 text-right tabular-nums">
                          {settings.voiceRateBoost >= 0 ? '+' : ''}{settings.voiceRateBoost.toFixed(2)}
                        </span>
                      </div>
                    </Row>
                  </>
                )}
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-text-3 shrink-0">{label}</div>
      <div className="flex-1 flex justify-end">{children}</div>
    </div>
  );
}

function Preview() {
  const s = useStore(st => st.settings);
  return (
    <div className="text-center py-2">
      <div className="font-mono text-[9px] tracking-[0.25em] uppercase text-text-3 mb-1">Preview</div>
      <div className={`${fontSizePx(s.fontSize)} ${fontFamilyClass(s.fontFamily)} font-display font-medium`}
        style={{ letterSpacing: `${s.letterSpacing}em`, lineHeight: 1 }}>
        f<span className="text-orp">o</span>cus
      </div>
    </div>
  );
}
