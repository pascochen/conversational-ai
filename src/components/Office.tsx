'use client';

import { useCallback, useLayoutEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Button, TooltipProvider } from 'tabular-ui';
import { BEZELS, Monitor, PROPORTIONS, type BezelName, type MonitorGeometry } from './office/Monitor';
import { OfficePhoto, PHOTO } from './office/OfficePhoto';
import { ChatScreen } from './terminal/ChatScreen';
import { Printout } from './Printout';
import { keyTick, setSound } from '@/lib/client/sound';
import { useTerminal } from '@/lib/client/useTerminal';
import type { StreamEvent } from '@/lib/claims/types';

const TOP_BAR = 46;
const MIN_SCREEN = 460;

type Placement = MonitorGeometry & { left: number; top: number };

function bezelFromUrl(): BezelName {
  if (typeof window === 'undefined') return 'slim';
  return new URLSearchParams(window.location.search).get('bezel') === 'render' ? 'render' : 'slim';
}

/**
 * Where the CRT sits in the photo: centred on the empty panels, its base on
 * the counter, with about 8% headroom. The screen is 3:4 when the window is
 * tall enough; on shorter windows it keeps a readable width and gets squarer
 * rather than lifting off the counter.
 */
function useMonitorPlacement(bezelName: BezelName) {
  const [p, setP] = useState<Placement | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 720) {
        const bezel = 10;
        const top = TOP_BAR - 4;
        const S = vw - 16 - bezel * 2;
        const chin = Math.max(30, S * 0.09);
        setP({ mobile: true, bezel, screenW: S, screenH: vh - top - 10 - bezel - chin - 10, left: 8, top });
        return;
      }
      const br = BEZELS[bezelName];
      const k = vh / PHOTO.h;
      const imgLeft = (vw - PHOTO.w * k) / 2;
      const base = PHOTO.counterY * k;
      const top = Math.max(TOP_BAR + 8, vh * 0.08);
      const avail = base - top;
      const below = br * PROPORTIONS.top + PROPORTIONS.chin + PROPORTIONS.stand;
      const widthCap = (vw - 48) / (1 + 2 * br);
      let S = Math.min(avail / (4 / 3 + below), widthCap);
      let screenH = (S * 4) / 3;
      if (S < MIN_SCREEN) {
        S = Math.min(MIN_SCREEN, widthCap);
        screenH = avail - S * below;
      }
      const housingW = S * (1 + 2 * br);
      const centre = imgLeft + PHOTO.centerX * k;
      const left = Math.min(Math.max(16, centre - housingW / 2), vw - 16 - housingW);
      setP({ mobile: false, bezel: S * br, screenW: S, screenH, left, top: base - (screenH + S * below) });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [bezelName]);
  return p;
}

export function Office() {
  const [sound, setSoundOn] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [bezelName] = useState<BezelName>(bezelFromUrl);
  const place = useMonitorPlacement(bezelName);

  const onEvent = useCallback((e: StreamEvent) => {
    if (e.t === 'text') keyTick();
  }, []);

  const terminal = useTerminal({ onEvent });
  const answered = terminal.turns.some((t) => t.role === 'assistant' && t.status === 'done' && t.text);

  function toggleSound() {
    setSound(!sound);
    setSoundOn(!sound);
  }

  return (
    <TooltipProvider>
      <main className="relative h-dvh w-full overflow-hidden">
        <OfficePhoto />

        {/* top bar, on the wall */}
        <header className="win95-bar absolute inset-x-0 top-0 z-20 flex h-[46px] items-center justify-between gap-3 px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/win95/rochester-life.svg" alt="Rochester Life" width={122} height={16} className="h-[16px] w-auto shrink-0" />
            <span className="win95-sunken hidden truncate px-2 py-[1px] text-[13px] text-text-primary md:inline">
              A conversational AI agent on a 1998 claim desk
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button variant="ghost" size="sm" className="win95-btn" aria-pressed={sound} onClick={toggleSound}>
              <span className="win95-speaker" data-muted={!sound} aria-hidden="true">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/win95/loudspeaker.png" alt="" width={20} height={20} />
              </span>
              <span className="w-[62px] text-left">{sound ? 'Sound on' : 'Sound off'}</span>
            </Button>
            <Button variant="ghost" size="sm" className="win95-btn" disabled={!answered} onClick={() => setPrinting(true)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/win95/printer.png" alt="" width={20} height={20} aria-hidden="true" />
              Print notes
            </Button>
          </div>
        </header>

        {/* the terminal, on the counter */}
        {place && (
          <div className="absolute z-10" style={{ left: place.left, top: place.top }}>
            <Monitor geometry={place} on={terminal.busy}>
              {/* The tube warms up once, on arrival. */}
              <motion.div
                className="h-full origin-center"
                initial={{ scaleY: 0.004, scaleX: 0.7, filter: 'brightness(2.4)' }}
                animate={{ scaleY: 1, scaleX: 1, filter: 'brightness(1)' }}
                transition={{ delay: 0.25, duration: 0.6, ease: [0.2, 0.9, 0.2, 1] }}
              >
                <ChatScreen terminal={terminal} />
              </motion.div>
            </Monitor>
          </div>
        )}

        <AnimatePresence>{printing && <Printout turns={terminal.turns} onClose={() => setPrinting(false)} />}</AnimatePresence>
      </main>
    </TooltipProvider>
  );
}
