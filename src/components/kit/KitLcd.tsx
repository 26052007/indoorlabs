'use client';

import type { KitScreen } from '@/emu/monitor';

/** The JHD 204A-style 20×4 character LCD, with the monitor's blinking block cursor. */
export function KitLcd({ screen, className = '' }: { screen: KitScreen | null; className?: string }) {
  const rows = screen?.rows ?? ['                    ', '                    ', '                    ', '                    '];
  const cursor = screen?.cursor ?? null;
  return (
    <div
      role="log"
      aria-live="polite"
      aria-label={`Kit display: ${rows.map((r) => r.trimEnd()).filter(Boolean).join('. ')}`}
      className={`lcd-glass relative overflow-hidden rounded-[5px] px-[0.6em] py-[0.45em] font-lcd leading-[1.2] ${screen?.running ? 'lcd-busy' : ''} ${className}`}
    >
      {rows.map((row, r) => (
        <div key={r} aria-hidden="true" className="whitespace-pre">
          {cursor && cursor.row === r ? (
            <>
              {row.slice(0, cursor.col)}
              <span className="lcd-cursor">{row[cursor.col] ?? ' '}</span>
              {row.slice(cursor.col + 1)}
            </>
          ) : (
            row
          )}
        </div>
      ))}
    </div>
  );
}
