import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useStandalone, useIsIOS } from '@/hooks/use-pwa';
import { Share, Plus, Download } from 'lucide-react';

interface BIPEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Settings-row install button. Handles Android prompt + iOS instructional modal. */
export function InstallButton() {
  const [bip, setBip] = useState<BIPEvent | null>(null);
  const [showIos, setShowIos] = useState(false);
  const standalone = useStandalone();
  const isIOS = useIsIOS();

  useEffect(() => {
    const onBip = (e: Event) => { e.preventDefault(); setBip(e as BIPEvent); };
    window.addEventListener('beforeinstallprompt', onBip);
    return () => window.removeEventListener('beforeinstallprompt', onBip);
  }, []);

  if (standalone) {
    return <span className="text-sm text-success">✓ Installed</span>;
  }

  const handleClick = async () => {
    if (bip) {
      await bip.prompt();
      await bip.userChoice;
      setBip(null);
    } else if (isIOS) {
      setShowIos(true);
    } else {
      setShowIos(true);
    }
  };

  return (
    <>
      <Button onClick={handleClick} variant="outline" className="gap-2">
        <Download className="w-4 h-4" /> Install FocusFlow
      </Button>
      <Dialog open={showIos} onOpenChange={setShowIos}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add to Home Screen</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">
              {isIOS ? 'iOS Safari needs you to install manually:' : 'Use your browser menu to install:'}
            </p>
            <ol className="space-y-3">
              <li className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-full bg-secondary grid place-items-center text-xs font-semibold">1</span>
                <span className="flex items-center gap-2">Tap the <Share className="w-4 h-4" /> <strong>Share</strong> button.</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-full bg-secondary grid place-items-center text-xs font-semibold">2</span>
                <span className="flex items-center gap-2">Choose <Plus className="w-4 h-4" /> <strong>Add to Home Screen</strong>.</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-full bg-secondary grid place-items-center text-xs font-semibold">3</span>
                <span>Tap <strong>Add</strong> in the top right.</span>
              </li>
            </ol>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
