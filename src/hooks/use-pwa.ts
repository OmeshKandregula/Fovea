import { useEffect, useRef, useState } from 'react';

/** Keep the screen awake during a reading session (iPad/Android supported, Safari iOS 16.4+). */
export function useWakeLock(active: boolean) {
  const lockRef = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } };
    const acquire = async () => {
      try {
        if (active && nav.wakeLock) {
          const lock = await nav.wakeLock.request('screen');
          if (cancelled) { lock.release(); return; }
          lockRef.current = lock;
        }
      } catch { /* ignored */ }
    };
    const releaseLock = () => { lockRef.current?.release().catch(() => {}); lockRef.current = null; };

    if (active) acquire();
    else releaseLock();

    const onVis = () => { if (active && document.visibilityState === 'visible') acquire(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { cancelled = true; releaseLock(); document.removeEventListener('visibilitychange', onVis); };
  }, [active]);
}

/** Detects if the app is running standalone (installed). */
export function useStandalone() {
  const [standalone, setStandalone] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia('(display-mode: standalone)');
    const update = () => setStandalone(mql.matches || (window.navigator as any).standalone === true);
    update();
    mql.addEventListener?.('change', update);
    return () => mql.removeEventListener?.('change', update);
  }, []);
  return standalone;
}

export function useIsIOS() {
  const [isIOS, setIsIOS] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent;
    setIsIOS(/iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document));
  }, []);
  return isIOS;
}
