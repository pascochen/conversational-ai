'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Printer, SignOut, SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react';
import { Button, IconButton, TooltipProvider } from 'tabular-ui';
import { coworkerForTool } from './office/coworkers';
import { OfficeScene, type DeskActivity } from './office/OfficeScene';
import { BadgeScreen, type BadgeInfo } from './terminal/BadgeScreen';
import { ChatScreen } from './terminal/ChatScreen';
import { Printout } from './Printout';
import { keyTick, powerOn, setSound } from '@/lib/client/sound';
import { useTerminal } from '@/lib/client/useTerminal';
import type { StreamEvent } from '@/lib/ledger/types';

const SCENE_W = 1440;
const SCENE_H = 960;
const FRONT_RAIL = 736;

/** Where the CRT sits: on the back desks, its chin on the front partition's rail. */
function useMonitorBox() {
  const [box, setBox] = useState({ top: 64, height: 640, width: 600, mobile: false });
  useLayoutEffect(() => {
    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const mobile = vw < 720;
      const scale = Math.max(vw / SCENE_W, vh / SCENE_H);
      const rail = vh - (SCENE_H - FRONT_RAIL) * scale;
      const top = mobile ? 52 : 64;
      const bottom = mobile ? vh - 10 : Math.max(rail + 14, Math.min(vh - 24, top + 600));
      setBox({ top, height: bottom - top, width: mobile ? vw - 16 : Math.min(640, vw - 48), mobile });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return box;
}

/** `initialBadge` undefined: still checking the cookie, so the screen stays blank. */
export function Office({ initialBadge }: { initialBadge: BadgeInfo | null | undefined }) {
  const loading = initialBadge === undefined;
  const [badge, setBadge] = useState<BadgeInfo | null>(initialBadge ?? null);
  const [booting, setBooting] = useState(false);
  const [sound, setSoundOn] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [desks, setDesks] = useState<Record<string, DeskActivity | undefined>>({});
  const toolDesk = useRef(new Map<string, string>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const box = useMonitorBox();

  const onEvent = useCallback((e: StreamEvent) => {
    if (e.t === 'text') keyTick();
    if (e.t === 'tool') {
      const c = coworkerForTool(e.name);
      if (!c) return;
      toolDesk.current.set(e.id, c.id);
      clearTimeout(timers.current.get(c.id));
      setDesks((d) => ({ ...d, [c.id]: { label: e.label, status: 'running' } }));
    }
    if (e.t === 'tool_done') {
      const id = toolDesk.current.get(e.id);
      if (!id) return;
      setDesks((d) => ({ ...d, [id]: { label: e.label, status: e.ok ? 'done' : 'failed', summary: e.summary } }));
      timers.current.set(
        id,
        setTimeout(() => setDesks((d) => ({ ...d, [id]: undefined })), 3200),
      );
    }
  }, []);

  const terminal = useTerminal({ onEvent });
  const answered = terminal.turns.some((t) => t.role === 'assistant' && t.status === 'done' && t.text);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  function handleBadge(b: BadgeInfo) {
    setBadge(b);
    setBooting(true);
    powerOn();
    setTimeout(() => setBooting(false), 900);
  }

  async function badgeOut() {
    await fetch('/api/badge', { method: 'DELETE' });
    terminal.reset();
    setBadge(null);
  }

  function toggleSound() {
    setSound(!sound);
    setSoundOn(!sound);
  }

  return (
    <TooltipProvider>
      <main className="relative h-dvh w-full overflow-hidden">
        <OfficeScene activity={desks} />

        {/* top bar, on the wall */}
        <div className="absolute inset-x-0 top-0 z-20 flex h-14 items-center justify-between bg-[var(--office-ceiling)] px-4 sm:bg-transparent sm:px-6">
          <div className="flex items-baseline gap-3">
            <span className="font-heading text-[22px] leading-none text-text-primary">
              Tickmark<span className="text-text-agent">✓</span>
            </span>
            <span className="hidden text-[13px] text-text-secondary md:inline">An AI close assistant, on a 1998 ledger</span>
          </div>
          <div className="flex items-center gap-1">
            <IconButton aria-label={sound ? 'Turn office sound off' : 'Turn office sound on'} onClick={toggleSound}>
              {sound ? <SpeakerHigh /> : <SpeakerSlash />}
            </IconButton>
            {badge && (
              <>
                <Button variant="ghost" size="sm" disabled={!answered} onClick={() => setPrinting(true)}>
                  <Printer aria-hidden="true" />
                  Print findings
                </Button>
                <span className="mx-1 hidden h-5 w-px bg-border-strong sm:block" />
                <span className="hidden font-mono text-[12px] text-text-secondary sm:inline">
                  {badge.name} · #{badge.empId}
                </span>
                <IconButton aria-label="Badge out" onClick={badgeOut}>
                  <SignOut />
                </IconButton>
              </>
            )}
          </div>
        </div>

        {/* the terminal */}
        <div
          className="absolute left-1/2 z-10 -translate-x-1/2"
          style={{ top: box.top, height: box.height, width: box.width }}
        >
          <Monitor mobile={box.mobile} on={terminal.busy}>
            <AnimatePresence mode="wait">
              {loading ? null : !badge ? (
                <motion.div key="badge" className="h-full" exit={{ scaleY: 0.004, opacity: 0.6, transition: { duration: 0.22, ease: 'easeIn' } }}>
                  <BadgeScreen onBadge={handleBadge} />
                </motion.div>
              ) : (
                <motion.div
                  key="chat"
                  className="h-full origin-center"
                  initial={{ scaleY: 0.004, scaleX: 0.7, filter: 'brightness(2.4)' }}
                  animate={{ scaleY: 1, scaleX: 1, filter: 'brightness(1)' }}
                  transition={{ duration: 0.55, ease: [0.2, 0.9, 0.2, 1] }}
                >
                  {!booting && <ChatScreen terminal={terminal} badgeName={badge.name} />}
                </motion.div>
              )}
            </AnimatePresence>
          </Monitor>
        </div>

        <AnimatePresence>{printing && badge && <Printout turns={terminal.turns} badge={badge} onClose={() => setPrinting(false)} />}</AnimatePresence>
      </main>
    </TooltipProvider>
  );
}

/** A beige 1998 CRT. The screen inside is the live app, under faint glass. */
function Monitor({ children, mobile, on }: { children: React.ReactNode; mobile: boolean; on: boolean }) {
  return (
    <div
      className="relative flex h-full flex-col"
      style={{
        background: 'linear-gradient(180deg, var(--crt-beige-light), var(--crt-beige) 40%, var(--crt-beige-shade))',
        borderRadius: mobile ? 14 : 22,
        padding: mobile ? '10px 10px 34px' : '22px 24px 56px',
        boxShadow:
          'inset 0 2px 0 oklch(97% 0.015 90), inset 0 -3px 0 var(--crt-beige-deep), 0 30px 60px -20px oklch(20% 0.03 250 / 0.45), 0 8px 18px oklch(20% 0.03 250 / 0.2)',
      }}
    >
      <div
        className="relative min-h-0 flex-1 overflow-hidden"
        style={{
          borderRadius: mobile ? 8 : 14,
          boxShadow: 'inset 0 0 0 3px oklch(30% 0.01 250), inset 0 0 0 5px var(--crt-beige-deep), 0 0 0 1px var(--crt-beige-shade)',
          padding: 5,
          background: 'oklch(24% 0.01 250)',
        }}
      >
        <div className="relative h-full overflow-hidden bg-canvas" style={{ borderRadius: mobile ? 5 : 10 }}>
          {children}
          <div className="crt-glass" style={{ borderRadius: mobile ? 5 : 10 }} />
        </div>
      </div>
      {/* chin */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between" style={{ height: mobile ? 34 : 56, padding: mobile ? '0 16px' : '0 30px' }}>
        <span className="font-mono text-[11px] font-semibold tracking-[0.3em] text-[oklch(55%_0.03_80)]" style={{ textShadow: '0 1px 0 oklch(95% 0.02 90)' }}>
          DALTON
        </span>
        <div className="flex items-center gap-3">
          <span className="hidden gap-1.5 sm:flex" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-2 w-4 rounded-[2px] bg-[var(--crt-beige-shade)] shadow-[inset_0_1px_0_oklch(70%_0.03_80)]" />
            ))}
          </span>
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full transition-[background,box-shadow] duration-200"
            style={{
              background: on ? 'oklch(80% 0.2 145)' : 'oklch(68% 0.14 145)',
              boxShadow: on ? '0 0 8px oklch(80% 0.2 145)' : 'none',
            }}
          />
        </div>
      </div>
    </div>
  );
}
