import { useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';

/**
 * Button that opens the OS file chooser. Calls onSelect with the chosen File (never uploads by itself).
 * Pass `file` and `onClear` to show the current selection with a remove control.
 */
export function FilePicker({ accept, disabled, onSelect, file, onClear, icon, children }: {
  accept?: string; disabled?: boolean; onSelect: (file: File) => void; file?: File | null; onClear?: () => void; icon?: ReactNode; children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="flex flex-wrap items-center gap-3">
    <input ref={input} type="file" accept={accept} className="hidden" tabIndex={-1}
      onChange={e => { const f = e.target.files?.[0]; if (f) onSelect(f); e.target.value = ''; }} />
    <Button icon={icon} disabled={disabled} onClick={() => input.current?.click()}>{children}</Button>
    {file && <span className="inline-flex items-center gap-2 rounded-lg bg-gray-100 px-3 py-1.5 text-theme-sm text-gray-700 dark:bg-white/5 dark:text-gray-300">
      {file.name}
      {onClear && <button type="button" aria-label="Remove file" onClick={onClear} className="text-gray-400 hover:text-gray-700"><X className="size-4" /></button>}
    </span>}
  </div>;
}
