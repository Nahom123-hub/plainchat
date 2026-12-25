import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { getEnabled, onEnabledChanged, setEnabled } from '../core/storage';
import { ANSWER_STYLE_PRESET } from '../preset';

export function App() {
  /** `null` until the stored setting has been read; the switch stays disabled. */
  const [enabled, setChecked] = useState<boolean | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    onEnabledChanged(setChecked);
    getEnabled().then(setChecked, () => setStatus("Couldn't read the setting."));
  }, []);

  async function toggle(next: boolean) {
    setChecked(next);
    try {
      await setEnabled(next);
      setStatus('');
    } catch {
      setChecked(!next);
      setStatus("Couldn't save the setting.");
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(ANSWER_STYLE_PRESET);
      setStatus("Copied. Paste it into Claude's custom instructions.");
    } catch {
      setStatus("Couldn't copy to the clipboard. Try again.");
    }
  }

  return (
    <main className="grid gap-3 p-4">
      <h1 className="text-base font-semibold">Plainchat</h1>
      <div className="flex items-center justify-between gap-3">
        <Label id="enabled-label" htmlFor="enabled">
          Restyle claude.ai
        </Label>
        <Switch
          id="enabled"
          aria-labelledby="enabled-label"
          checked={enabled ?? false}
          disabled={enabled === null}
          onCheckedChange={toggle}
        />
      </div>
      <Button id="copy" className="rounded-full" onClick={copy}>
        Copy answer style
      </Button>
      <p id="status" role="status" aria-live="polite" className="text-xs text-muted-foreground empty:hidden">
        {status}
      </p>
    </main>
  );
}
