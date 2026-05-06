import { useState } from 'react';
import { useStore, fontSizePx, fontFamilyClass } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Sliders, X } from 'lucide-react';

const SIZES = ['S', 'M', 'L', 'XL'] as const;
const FAMILIES: { id: 'sans' | 'serif' | 'dyslexic'; label: string }[] = [
  { id: 'sans', label: 'Sans' },
  { id: 'serif', label: 'Serif' },
  { id: 'dyslexic', label: 'Mono' },
];

/**
 * In-reader settings flyout — non-intrusive, persists via the global store.
 * Lets the reader tweak font, size, letter-spacing, and dyslexia-friendly mode
 * without leaving the session. Pauses gracefully via an `onOpenChange` hook.
 */
export function ReaderSettingsPanel({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  const settings = useStore(s => s.settings);
  const setSettings = useStore(s => s.setSettings);
  const [open, setOpen] = useState(false);

  const setOpenAnd = (v: boolean) => { setOpen(v); onOpenChange?.(v); };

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
          {/* dismiss layer */}
          <div className="fixed inset-0 z-30" onClick={() => setOpenAnd(false)} />
          <div
            role="dialog"
            aria-label="Reading preferences"
            className="fixed bottom-28 left-1/2 -translate-x-1/2 z-40 w-[min(420px,92vw)] rounded-2xl border border-hairline backdrop-blur-xl p-5 animate-fade-up"
            style={{ background: 'hsl(var(--surface) / 0.92)', boxShadow: 'var(--shadow-soft)' }}>
            <div className="flex items-center justify-between mb-4">
              <div className="font-mono text-[11px] tracking-[0.25em] uppercase text-text-3">Reading</div>
              <button onClick={() => setOpenAnd(false)} className="text-text-3 hover:text-text-1"><X className="w-3.5 h-3.5" /></button>
            </div>

            {/* font size */}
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

            {/* font family */}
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

            {/* letter spacing */}
            <Row label="Spacing">
              <div className="flex items-center gap-3 w-full">
                <Slider value={[settings.letterSpacing]} min={-0.06} max={0.12} step={0.01}
                  onValueChange={([v]) => setSettings({ letterSpacing: v })} className="flex-1" />
                <span className="font-mono text-[11px] text-text-2 w-10 text-right tabular-nums">{settings.letterSpacing.toFixed(2)}</span>
              </div>
            </Row>

            {/* dyslexia mode toggle */}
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
          </div>
        </>
      )}
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-text-3">{label}</div>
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
