'use client';

import type { ReactNode } from 'react';
import type { KitScreen } from '@/emu/monitor';
import { KitLcd } from './KitLcd';

/**
 * Top view of the trainer board, drawn with HTML so the LCD and the two red
 * keys are real. Positions are percentages of the board, modelled on the
 * ET-8086-AD-LCD in the lab video, but with our own name on the silkscreen.
 */
export function KitBoard({ screen, onReset, onStep, focused }: { screen: KitScreen | null; onReset(): void; onStep(): void; focused: boolean }) {
  return (
    <div className="@container w-full">
     <div className="kit-wood relative aspect-[16/10] w-full rounded-[2.2cqw] p-[2.2cqw] shadow-[0_30px_60px_-30px_rgba(0,0,0,.55)]">
      <div className="kit-pcb relative h-full w-full overflow-hidden rounded-[0.9cqw]">
        {/* mounting holes */}
        {['left-[1.4%] top-[2.2%]', 'right-[1.4%] top-[2.2%]', 'left-[1.4%] bottom-[2.2%]', 'right-[1.4%] bottom-[2.2%]'].map((p) => (
          <span key={p} className={`absolute ${p} h-[2.2cqw] w-[2.2cqw] rounded-full bg-[#C9A06A] shadow-[inset_0_0_0_0.5cqw_#8C6A3E]`} />
        ))}

        {/* J1 header for 8255-I */}
        <Header className="left-[5%] top-[8%] w-[17%]" label="J1 · 8255-I" pins={26} />

        {/* LCD module */}
        <div className="absolute left-[26%] top-[5%] w-[49%] rounded-[0.8cqw] bg-[#0F3D20] p-[1.1cqw] shadow-[0_0.6cqw_1.4cqw_rgba(0,0,0,.35)]">
          <div className="mb-[0.5cqw] flex justify-between px-[0.3cqw] font-mono text-[0.95cqw] text-[#8FC7A0]">
            <span>JHD 204A</span>
            <span>20×4 LCD</span>
          </div>
          <div className="rounded-[0.5cqw] bg-[#0A2A15] p-[0.7cqw]">
            <KitLcd screen={screen} className="text-[2.7cqw]" />
          </div>
        </div>
        {/* contrast pot */}
        <div className="absolute left-[76.2%] top-[9%] grid h-[3cqw] w-[3cqw] place-items-center rounded-[0.4cqw] bg-[#F2C230] shadow-[inset_0_-0.3cqw_0_#B88E12]">
          <span className="block h-[1.4cqw] w-[0.35cqw] rotate-45 rounded bg-[#8C6A0A]" />
        </div>

        {/* RESET and STEP */}
        <div className="absolute left-[81%] top-[6%] flex gap-[2cqw]">
          <RedKey label="RESET" onClick={onReset} hint="F9" />
          <RedKey label="STEP" onClick={onStep} hint="F8" />
        </div>
        <div className="absolute left-[83%] top-[24%] flex items-center gap-[0.8cqw] font-mono text-[1cqw] text-[#CFE8D6]">
          <span className="kit-led block h-[1.1cqw] w-[1.1cqw] rounded-full" />
          POWER
          <span className={`ml-[1.2cqw] block h-[1.1cqw] w-[1.1cqw] rounded-full transition-colors ${focused ? 'bg-[#FFB000] shadow-[0_0_1cqw_#FFB000]' : 'bg-[#3B2A00]'}`} />
          KBD
        </div>

        {/* Chips */}
        <Chip className="left-[6%] top-[42%] h-[10%] w-[27%]" title="8086" sub="U1 · CPU · 5 MHz" pins={20} big />
        <Chip className="left-[6%] top-[57%] h-[9%] w-[27%]" title="8087" sub="U2 · SOCKET" pins={20} empty />
        <Chip className="left-[6%] top-[71%] h-[8%] w-[20%]" title="8088" sub="U3 · SOCKET" pins={20} empty />
        <Chip className="left-[38%] top-[42%] h-[9%] w-[18%]" title="8255-I" sub="PPI · 8801H" pins={20} />
        <Chip className="left-[38%] top-[56%] h-[9%] w-[18%]" title="8255-II" sub="PPI" pins={20} />
        <Chip className="left-[60%] top-[42%] h-[7.5%] w-[14%]" title="8253" sub="TIMER" pins={12} />
        <Chip className="left-[60%] top-[54%] h-[7.5%] w-[14%]" title="8259" sub="PIC" pins={14} />
        <Chip className="left-[60%] top-[66%] h-[7.5%] w-[14%]" title="8251" sub="USART" pins={14} />
        <Chip className="left-[30%] top-[73%] h-[16%] w-[9%]" title="EPROM" sub="EVEN" pins={14} vertical />
        <Chip className="left-[41%] top-[73%] h-[16%] w-[9%]" title="EPROM" sub="ODD" pins={14} vertical />
        {['I', 'II', 'III', 'IV'].map((n, i) => (
          <Chip key={n} className={`top-[73%] h-[16%] w-[5.2%]`} style={{ left: `${52 + i * 6.2}%` }} title="RAM" sub={n} pins={10} vertical />
        ))}

        {/* Serial connectors */}
        <Connector className="right-[1.5%] top-[40%] h-[13%]" label="J7" sub="DB9" />
        <Connector className="right-[1.5%] top-[58%] h-[22%]" label="J6" sub="DB25" />

        {/* Battery */}
        <div className="absolute left-[79%] top-[83%] grid h-[5.6cqw] w-[5.6cqw] place-items-center rounded-full bg-gradient-to-br from-[#E8E8E8] to-[#9A9A9A] font-mono text-[0.85cqw] font-semibold text-[#333] shadow-[0_0.3cqw_0.6cqw_rgba(0,0,0,.4)]">
          CR2032
        </div>
        <Header className="left-[6%] top-[86%] w-[18%]" label="J3 · J4 · J5" pins={20} />

        {/* Silkscreen */}
        <div className="absolute bottom-[3.5%] left-[30%] font-mono text-[1.6cqw] font-semibold tracking-[0.08em] text-[#E9F5EC]">IL-8086 · INDOORLABS</div>
        <div className="absolute bottom-[1.2%] left-[30%] font-mono text-[0.95cqw] text-[#9CCFAE]">MICROPROCESSOR TRAINER · DEVELOPED AT IIIT ALLAHABAD</div>
      </div>
     </div>
    </div>
  );
}

function RedKey({ label, onClick, hint }: { label: string; onClick(): void; hint: string }) {
  return (
    <div className="flex flex-col items-center gap-[0.6cqw]">
      <button
        type="button"
        onClick={onClick}
        aria-label={`${label} key (${hint})`}
        className="kit-redkey h-[5.4cqw] w-[5.4cqw] rounded-[0.8cqw] outline-offset-4"
      />
      <span className="font-mono text-[1.05cqw] font-semibold tracking-wide text-[#E9F5EC]">
        {label} <span className="font-normal text-[#8FC7A0]">{hint}</span>
      </span>
    </div>
  );
}

function Chip({ className, style, title, sub, pins, big, empty, vertical }: { className: string; style?: React.CSSProperties; title: string; sub: string; pins: number; big?: boolean; empty?: boolean; vertical?: boolean }) {
  const pinRow = (side: string) => (
    <span
      aria-hidden="true"
      className={`absolute ${side} kit-pins`}
      style={vertical ? { width: '0.7cqw', backgroundSize: `100% calc(100% / ${pins})` } : { height: '0.7cqw', backgroundSize: `calc(100% / ${pins}) 100%` }}
      data-vertical={vertical ? '' : undefined}
    />
  );
  return (
    <div className={`absolute ${className}`} style={style}>
      {vertical ? (
        <>
          {pinRow('-left-[0.6cqw] top-[4%] bottom-[4%]')}
          {pinRow('-right-[0.6cqw] top-[4%] bottom-[4%]')}
        </>
      ) : (
        <>
          {pinRow('left-[3%] right-[3%] -top-[0.6cqw]')}
          {pinRow('left-[3%] right-[3%] -bottom-[0.6cqw]')}
        </>
      )}
      <div
        className={`relative flex h-full w-full flex-col justify-center rounded-[0.35cqw] px-[1cqw] ${
          empty ? 'border-[0.25cqw] border-dashed border-[#5E8F6E] bg-[#174F2C]' : 'bg-[#161616] shadow-[inset_0_0.15cqw_0_rgba(255,255,255,.06),0_0.4cqw_0.8cqw_rgba(0,0,0,.35)]'
        } ${vertical ? 'items-center px-0 text-center' : ''}`}
      >
        {!empty && !vertical && <span aria-hidden="true" className="absolute left-[0.8cqw] top-1/2 h-[1cqw] w-[0.5cqw] -translate-y-1/2 rounded-r-full bg-[#2A2A2A]" />}
        <span className={`font-mono font-semibold leading-none ${empty ? 'text-[#8FC7A0]' : 'text-[#D8D8D0]'} ${big ? 'pl-[1.2cqw] text-[1.9cqw]' : vertical ? 'text-[0.95cqw]' : 'pl-[1cqw] text-[1.3cqw]'}`}>{title}</span>
        <span className={`mt-[0.35cqw] font-mono leading-none ${empty ? 'text-[#6FA582]' : 'text-[#8C8C84]'} ${big ? 'pl-[1.2cqw] text-[0.95cqw]' : vertical ? 'text-[0.85cqw]' : 'pl-[1cqw] text-[0.85cqw]'}`}>{sub}</span>
      </div>
    </div>
  );
}

function Header({ className, label, pins }: { className: string; label: string; pins: number }): ReactNode {
  return (
    <div className={`absolute ${className}`}>
      <div className="rounded-[0.3cqw] bg-[#1B1B1B] p-[0.5cqw] shadow-[0_0.3cqw_0.6cqw_rgba(0,0,0,.35)]">
        <div className="kit-header-pins h-[2.2cqw]" style={{ backgroundSize: `calc(100% / ${pins / 2}) 50%` }} />
      </div>
      <div className="mt-[0.5cqw] font-mono text-[0.95cqw] text-[#CFE8D6]">{label}</div>
    </div>
  );
}

function Connector({ className, label, sub }: { className: string; label: string; sub: string }) {
  return (
    <div className={`absolute flex w-[5%] flex-col items-center ${className}`}>
      <div className="flex h-full w-full items-center justify-center rounded-[0.6cqw] bg-gradient-to-b from-[#C9CCD1] to-[#8D9299] shadow-[0_0.3cqw_0.6cqw_rgba(0,0,0,.4)]">
        <div className="h-[80%] w-[45%] rounded-[0.5cqw] bg-[#2B2E33]" />
      </div>
      <div className="mt-[0.4cqw] text-center font-mono text-[0.9cqw] leading-tight text-[#CFE8D6]">
        {label}
        <br />
        {sub}
      </div>
    </div>
  );
}
