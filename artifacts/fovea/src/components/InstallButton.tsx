import { useState, useSyncExternalStore } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useStandalone, useIsIOS } from '@/hooks/use-pwa';
import { clearInstallPrompt, getInstallPrompt, subscribeInstallPrompt } from '@/lib/install';
import { Share, Plus, Download, MoreVertical } from 'lucide-react';

/** Install button: uses the browser's install prompt when available, otherwise shows instructions. */
export function InstallButton() {
  const prompt = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt);
  const [showHelp, setShowHelp] = useState(false);
  const standalone = useStandalone();
  const isIOS = useIsIOS();

  if (standalone) {
    return <span className="text-sm text-success">✓ Installed</span>;
  }

  const handleClick = async () => {
    if (prompt) {
      await prompt.prompt();
      await prompt.userChoice;
      clearInstallPrompt();
    } else {
      setShowHelp(true);
    }
  };

  const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
    <li className="flex items-center gap-3">
      <span className="w-7 h-7 rounded-full bg-secondary grid place-items-center text-xs font-semibold shrink-0">{n}</span>
      <span className="flex items-center gap-2 flex-wrap">{children}</span>
    </li>
  );

  return (
    <>
      <Button onClick={handleClick} variant="outline" className="gap-2 rounded-full">
        <Download className="w-4 h-4" /> Install Fovea
      </Button>
      <Dialog open={showHelp} onOpenChange={setShowHelp}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{isIOS ? 'Add to Home Screen' : 'Install Fovea'}</DialogTitle>
          </DialogHeader>
          {isIOS ? (
            <ol className="space-y-3 text-sm">
              <Step n={1}>In Safari, tap the <Share className="w-4 h-4" /> <strong>Share</strong> button.</Step>
              <Step n={2}>Choose <Plus className="w-4 h-4" /> <strong>Add to Home Screen</strong>.</Step>
              <Step n={3}>Tap <strong>Add</strong>.</Step>
            </ol>
          ) : (
            <ol className="space-y-3 text-sm">
              <Step n={1}>Open your browser menu (<MoreVertical className="w-4 h-4" /> in Chrome or Edge).</Step>
              <Step n={2}>Choose <strong>Install Fovea</strong> or <strong>Add to Home screen</strong>.</Step>
              <Step n={3}>If it isn't listed, your browser doesn't support installing apps; bookmarks work too.</Step>
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
