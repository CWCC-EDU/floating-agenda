import { Pipette } from 'lucide-react';
import { useEffect, useRef } from 'react';

type ScreenDropper = new () => { open(options?: { signal: AbortSignal }): Promise<{ sRGBHex: string }> };

export function ScreenColorButton({ onPick, disabled = false }: { onPick(color: string): void; disabled?: boolean }) {
  const picker = (window as Window & { EyeDropper?: ScreenDropper }).EyeDropper;
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const desktop = window.desktop;
  if (!desktop && !picker) return null;
  return <button type="button" className="screen-color-button" title="从屏幕取色（Esc 取消）" aria-label="从屏幕取色" disabled={disabled}
    onClick={async () => {
      if (active.current) return;
      const request = new AbortController();
      active.current = request;
      try {
        const color = desktop ? await desktop.pickScreenColor() : (await new picker!().open({ signal: request.signal })).sRGBHex;
        if (!request.signal.aborted && color) onPick(color);
      } catch {
        // Escape, losing focus, or opening a second picker aborts sampling.
      } finally {
        active.current = null;
      }
    }}><Pipette size={14} /></button>;
}
