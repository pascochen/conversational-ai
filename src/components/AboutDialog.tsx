'use client';

import { Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from 'tabular-ui';

const FACTS: [string, string][] = [
  ['Company', 'Rochester Life Insurance Co., Rochester, NY. Fictional.'],
  ['Date', 'Monday, 12/07/98, a week after the ice storm'],
  ['Book', '40 insureds, 53 auto and home policies, 60 claims'],
  ['Agent', 'Claude Haiku 5.5 with 8 claims tools'],
  ['Built with', 'Tabular UI, Next.js'],
];

/**
 * "About this": a Windows 95 window. A black title bar with a close box, a
 * grey body behind the 95 bevel, and one OK button. Focus, Escape and the
 * backdrop come from Tabular UI's Dialog; only the skin is 95.
 */
export function AboutDialog() {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="ghost" size="sm" className="win95-btn win95-logo-btn" aria-label="About Rochester Life" />}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/win95/rochester-life.svg" alt="" width={114} height={15} className="h-[15px] w-auto" />
      </DialogTrigger>
      <DialogContent showCloseButton={false} className="win95-window">
        <div className="win95-titlebar">
          <DialogTitle className="win95-title">About Rochester Life</DialogTitle>
          <DialogClose render={<button type="button" className="win95-close" aria-label="Close" />}>×</DialogClose>
        </div>
        <div className="win95-body">
          <div>
            <div className="space-y-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/win95/rochester-life.svg" alt="Rochester Life" width={180} height={24} className="h-[24px] w-auto" />
              <p className="win95-mono text-[12px]">Claims Desk 1.0 · Build 1998</p>
              <DialogDescription className="text-[14px] leading-snug text-[#0a0a0a]">
                A conversational AI agent on a 1998 claims desk. It takes first notice of loss with a caller on the line, checks coverage, and works the storm queue. It can read everything and change nothing: every action is a proposal a manager approves, and every fact links to the file behind it.
              </DialogDescription>
            </div>
          </div>
          <dl className="win95-sunken-well mt-4 grid grid-cols-[96px_1fr] gap-x-3 gap-y-1 px-3 py-2 text-[13px]">
            {FACTS.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="win95-mono text-[12px] text-[#404040]">{k}</dt>
                <dd className="text-[#0a0a0a]">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[12px] text-[#404040]">The company, people and claims are invented. Answers are written by an AI and can be wrong.</p>
          <div className="mt-4 flex justify-end">
            <DialogClose render={<Button variant="ghost" size="sm" className="win95-btn w-[88px] justify-center" />}>OK</DialogClose>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
