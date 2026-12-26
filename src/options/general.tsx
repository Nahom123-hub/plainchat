import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Confirm, type Question } from './confirm';
import { MAX_FILE_BYTES, readSettingsFile, type Settings, writeSettingsFile } from './data';
import { Section } from './section';

const BAD_FILE = "That isn't a Plainchat settings file. Nothing was changed.";

interface GeneralProps {
  settings: Settings;
  onAuto(auto: boolean): void;
  onImport(settings: Settings): void;
}

export function General({ settings, onAuto, onImport }: GeneralProps) {
  const [status, setStatus] = useState('');
  const [question, setQuestion] = useState<Question | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const importButton = useRef<HTMLButtonElement>(null);

  function exportFile() {
    const url = URL.createObjectURL(new Blob([writeSettingsFile(settings)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'plainchat-settings.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Saved plainchat-settings.json to your downloads.');
  }

  async function importFile(file: File) {
    setStatus('');
    let next: Settings | null = null;
    try {
      if (file.size <= MAX_FILE_BYTES) next = readSettingsFile(await file.text());
    } catch {
      next = null;
    }
    if (!next) return setStatus(BAD_FILE);
    const found = next;
    importButton.current?.focus();
    setQuestion({
      title: 'Import these settings?',
      body: 'Your spacing, prompts and auto mode will be replaced by the ones in the file.',
      action: 'Import',
      run: () => {
        onImport(found);
        setStatus('Settings imported.');
      },
    });
  }

  return (
    <Section id="general-title" title="General">
      <div className="flex items-center justify-between gap-3">
        <div className="grid gap-1">
          <Label htmlFor="auto">Auto mode</Label>
          <p id="auto-help" className="text-sm text-muted-foreground">
            Turn Plainchat on by itself when you open a supported site.
          </p>
        </div>
        <Switch
          id="auto"
          className="data-[state=checked]:bg-brand [&>span]:bg-white!"
          aria-describedby="auto-help"
          checked={settings.auto}
          onCheckedChange={onAuto}
        />
      </div>
      <div className="flex flex-wrap gap-2 border-t pt-4">
        <Button id="export" variant="outline" onClick={exportFile}>
          Export settings
        </Button>
        <Button id="import" ref={importButton} variant="outline" onClick={() => picker.current?.click()}>
          Import settings
        </Button>
        <Input
          id="import-file"
          ref={picker}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void importFile(file);
          }}
        />
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {status}
      </p>
      <Confirm question={question} fallback={importButton} onClose={() => setQuestion(null)} />
    </Section>
  );
}
