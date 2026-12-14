'use client';

import { memo } from 'react';
import { COWORKERS, type Coworker } from './coworkers';

export type DeskActivity = {
  label: string;
  status: 'running' | 'done' | 'failed';
  summary?: string;
};

type Props = {
  /** Keyed by coworker id. */
  activity: Record<string, DeskActivity | undefined>;
};

const W = 1440;
const H = 960;
const BACK_Y = 632;
const BACK_SCALE = 0.62;
const FRONT_Y = 846;
const FRONT_SCALE = 1.15;

/**
 * An open-plan accounting floor, drawn flat in the Riso palette: drop ceiling,
 * two rows of green partitions, beige CRTs seen from behind. Each coworker
 * picks up one tool; while it runs their face catches the screen glow and a
 * ticket rises over their desk.
 */
export const OfficeScene = memo(function OfficeScene({ activity }: Props) {
  const back = COWORKERS.filter((c) => c.row === 'back');
  const front = COWORKERS.filter((c) => c.row === 'front');
  const spareBack = [40, 300, 410, 500, 940, 1180, 1410].filter((x) => !back.some((c) => Math.abs(c.x - x) < 90));

  return (
    <svg
      className="absolute inset-0 h-full w-full"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <filter id="fabric" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.09 0" />
          <feComposite in2="SourceGraphic" operator="in" />
          <feBlend in="SourceGraphic" mode="multiply" />
        </filter>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="8" />
        </filter>
        <linearGradient id="wallLight" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--office-light)" />
          <stop offset="1" stopColor="var(--office-wall-shade)" />
        </linearGradient>
        <linearGradient id="frontPanel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--office-partition)" />
          <stop offset="1" stopColor="var(--office-partition-dark)" />
        </linearGradient>
        <pattern id="halftone" width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.1" fill="oklch(20% 0.02 250 / 0.12)" />
        </pattern>
      </defs>

      {/* wall */}
      <rect width={W} height={H} fill="url(#wallLight)" />

      {/* drop ceiling */}
      <rect width={W} height="112" fill="var(--office-ceiling)" />
      {Array.from({ length: 13 }, (_, i) => (
        <line key={i} x1={i * 120} x2={i * 120} y1="0" y2="112" stroke="var(--office-grid)" strokeWidth="2" />
      ))}
      <line x1="0" x2={W} y1="56" y2="56" stroke="var(--office-grid)" strokeWidth="2" />
      <line x1="0" x2={W} y1="112" y2="112" stroke="var(--office-grid)" strokeWidth="3" />
      {[0, 2, 4, 6, 8, 10].map((i) => (
        <g key={i} className={i === 8 ? 'tube-flicker' : undefined}>
          <rect x={i * 120 + 10} y="8" width="220" height="40" fill="oklch(90% 0.01 95)" stroke="var(--office-grid)" />
          <ellipse cx={i * 120 + 120} cy="70" rx="200" ry="40" fill="oklch(100% 0.02 100)" opacity="0.5" filter="url(#glow)" />
          {[0, 1, 2].map((t) => (
            <rect key={t} x={i * 120 + 22 + t * 70} y="16" width="56" height="24" fill="oklch(100% 0.03 105)" />
          ))}
        </g>
      ))}

      <WallCalendar x={96} y={330} />
      <WallClock x={1328} y={360} />
      <Sign x={1120} y={420} />

      {/* back partition */}
      <rect x="0" y="600" width={W} height="150" fill="var(--office-partition)" filter="url(#fabric)" />
      <rect x="0" y="594" width={W} height="9" fill="var(--office-partition-rail)" />

      {back.map((c) => (
        <Worker key={c.id} c={c} y={BACK_Y} s={BACK_SCALE} active={activity[c.id]?.status === 'running'} />
      ))}
      {spareBack.map((x) => (
        <MonitorBack key={x} x={x} y={656} s={BACK_SCALE} />
      ))}
      {back.map((c) => (
        <MonitorBack key={c.id} x={c.x + 14} y={662} s={BACK_SCALE} on={activity[c.id]?.status === 'running'} />
      ))}
      <PaperStack x={360} y={640} />
      <Folders x={1220} y={652} />

      {/* front partition */}
      <rect x="0" y="742" width={W} height={H - 742} fill="url(#frontPanel)" filter="url(#fabric)" />
      <rect x="0" y="736" width={W} height="10" fill="var(--office-partition-rail)" />
      {[440, 1000].map((x) => (
        <line key={x} x1={x} x2={x} y1="746" y2={H} stroke="var(--office-partition-rail)" strokeWidth="3" opacity="0.6" />
      ))}

      {front.map((c) => (
        <Worker key={c.id} c={c} y={FRONT_Y} s={FRONT_SCALE} active={activity[c.id]?.status === 'running'} />
      ))}
      {front.map((c, i) => (
        <MonitorBack key={c.id} x={c.x + (i % 2 ? -84 : 84)} y={896} s={1.0} on={activity[c.id]?.status === 'running'} />
      ))}
      <MonitorBack x={-40} y={900} s={1.12} />
      <MonitorBack x={1420} y={896} s={1.12} />
      <Folders x={40} y={880} big />

      {/* tickets go last so nothing covers them */}
      {COWORKERS.map((c) => (
        <Ticket key={c.id} c={c} a={activity[c.id]} />
      ))}
    </svg>
  );
});

function Worker({ c, y, s, active }: { c: Coworker; y: number; s: number; active: boolean }) {
  return (
    <g transform={`translate(${c.x} ${y}) scale(${s})`}>
      <g className="worker-idle" style={{ animationDelay: `${(c.x % 7) * -0.6}s`, animationDuration: active ? '0.5s' : undefined }}>
        {/* torso */}
        <path d="M-58 90 Q-56 26 -24 14 L24 14 Q56 26 58 90 Z" fill={c.shirt} />
        <path d="M-58 90 Q-56 26 -24 14 L-14 14 Q-40 40 -40 90 Z" fill="oklch(20% 0.02 250 / 0.07)" />
        <rect x="-10" y="-4" width="20" height="20" fill={c.skin} />
        <path d="M-12 12 L0 26 L12 12 L6 10 L0 18 L-6 10 Z" fill="oklch(98% 0.005 90)" />
        {c.tie && <path d="M0 20 L-6 28 L0 74 L6 28 Z" fill={c.tie} />}
        {/* head, tipped down toward the screen */}
        <ellipse cx="0" cy="-24" rx="21" ry="26" fill={c.skin} />
        <ellipse cx="-21" cy="-20" rx="4" ry="7" fill={c.skin} />
        <ellipse cx="21" cy="-20" rx="4" ry="7" fill={c.skin} />
        <Hair style={c.hairStyle} color={c.hair} />
        <path d="M-11 -18 q4 3 8 0 M3 -18 q4 3 8 0" stroke="oklch(25% 0.02 40)" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M-4 -4 q4 2 8 0" stroke="oklch(40% 0.06 30)" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        {c.glasses && (
          <g stroke="oklch(25% 0.01 250)" strokeWidth="1.6" fill="none">
            <rect x="-16" y="-24" width="13" height="10" rx="2" />
            <rect x="3" y="-24" width="13" height="10" rx="2" />
            <line x1="-3" y1="-20" x2="3" y2="-20" />
          </g>
        )}
        {c.headset && (
          <g stroke="oklch(22% 0.01 250)" strokeWidth="2.4" fill="none">
            <path d="M-22 -26 Q0 -62 22 -26" />
            <path d="M-22 -18 Q-20 -2 -8 -2" />
          </g>
        )}
        {/* screen glow on the face while this desk works */}
        <ellipse
          cx="0"
          cy="-12"
          rx="30"
          ry="34"
          fill="oklch(92% 0.06 200)"
          filter="url(#glow)"
          style={{ opacity: active ? 0.42 : 0, transition: 'opacity 400ms ease' }}
        />
      </g>
    </g>
  );
}

function Hair({ style, color }: { style: Coworker['hairStyle']; color: string }) {
  switch (style) {
    case 'part':
      return <path d="M-22 -26 Q-24 -54 2 -52 Q24 -52 22 -28 Q12 -42 -6 -38 Q-16 -36 -22 -26 Z" fill={color} />;
    case 'crop':
      return <path d="M-21 -30 Q-20 -52 0 -52 Q20 -52 21 -30 Q10 -40 0 -40 Q-10 -40 -21 -30 Z" fill={color} />;
    case 'bob':
      return <path d="M-26 -6 Q-30 -56 0 -54 Q30 -56 26 -6 L20 -8 Q22 -36 4 -40 Q-14 -36 -20 -8 Z" fill={color} />;
    case 'curly':
      return (
        <g fill={color}>
          {[-20, -10, 0, 10, 20, -24, 24, -16, 16].map((x, i) => (
            <circle key={i} cx={x} cy={i > 4 ? (i > 6 ? -48 : -30) : -46 + Math.abs(x) * 0.3} r="10" />
          ))}
        </g>
      );
    case 'bald':
      return <path d="M-22 -20 Q-24 -32 -18 -34 L-18 -22 Z M22 -20 Q24 -32 18 -34 L18 -22 Z" fill={color} />;
  }
}

function MonitorBack({ x, y, s, on }: { x: number; y: number; s: number; on?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-96 0 L96 0 L104 92 L-104 92 Z" fill="var(--crt-beige)" />
      <path d="M-70 -16 L70 -16 L96 0 L-96 0 Z" fill="var(--crt-beige-light)" />
      <path d="M-62 92 L62 92 L54 150 L-54 150 Z" fill="var(--crt-beige-shade)" />
      {Array.from({ length: 6 }, (_, i) => (
        <rect key={i} x={-48 + i * 17} y="104" width="8" height="34" fill="var(--crt-beige-deep)" opacity="0.65" />
      ))}
      <rect x="-104" y="88" width="208" height="5" fill="var(--crt-beige-shade)" />
      <circle cx="84" cy="80" r="3" fill={on ? 'oklch(78% 0.2 145)' : 'var(--crt-beige-deep)'} style={{ transition: 'fill 200ms' }} />
    </g>
  );
}

function Ticket({ c, a }: { c: Coworker; a?: DeskActivity }) {
  const front = c.row === 'front';
  const w = front ? 250 : 236;
  const h = front ? 30 : 52;
  const x = Math.min(W - w - 12, Math.max(12, c.x - w / 2));
  // Front tickets sit in the gap between the CRT's chin and the front row's heads.
  const y = front ? 752 : 520;
  const shown = Boolean(a);
  const body = a ? (a.status === 'running' ? a.label : (a.summary ?? a.label)) : '';
  const mark = a?.status === 'done' ? '✓ ' : a?.status === 'failed' ? '✕ ' : '';
  const max = front ? 30 : 34;
  const clip = (t: string) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);
  const ink = 'oklch(22% 0.02 250)';
  const rail = a?.status === 'failed' ? 'oklch(55% 0.17 28)' : 'oklch(50% 0.16 300)';
  return (
    <g
      style={{
        opacity: shown ? 1 : 0,
        transform: `translateY(${shown ? 0 : 8}px)`,
        transition: 'opacity 260ms ease, transform 320ms cubic-bezier(.2,.8,.2,1)',
      }}
    >
      <rect x={x + 3} y={y + 3} width={w} height={h} fill="oklch(20% 0.02 250 / 0.22)" />
      <rect x={x} y={y} width={w} height={h} fill="oklch(98.5% 0.01 95)" stroke="oklch(30% 0.02 250)" strokeWidth="1.2" />
      <rect x={x} y={y} width="4" height={h} fill={rail} />
      {front ? (
        <text x={x + 12} y={y + 20} fontFamily="var(--font-sans)" fontSize="13.5" fill={ink}>
          <tspan fontFamily="var(--font-mono)" fontSize="10.5" letterSpacing="0.08em" fill="oklch(40% 0.01 250)">
            {c.name.toUpperCase()}
          </tspan>
          {`  ${mark}${clip(body)}`}
        </text>
      ) : (
        <>
          <text x={x + 14} y={y + 20} fontFamily="var(--font-mono)" fontSize="11" letterSpacing="0.08em" fill="oklch(40% 0.01 250)">
            {`${c.name.toUpperCase()} · ${c.desk.toUpperCase()}`}
          </text>
          <text x={x + 14} y={y + 39} fontFamily="var(--font-sans)" fontSize="14" fill={ink}>
            {mark + clip(body)}
          </text>
        </>
      )}
      {a?.status === 'running' && (
        <circle cx={x + w - 14} cy={y + (front ? 15 : 16)} r="4" fill={rail}>
          <animate attributeName="opacity" values="1;0.2;1" dur="0.9s" repeatCount="indefinite" />
        </circle>
      )}
      <path d={`M${c.x - 7} ${y + h} L${c.x} ${y + h + 9} L${c.x + 7} ${y + h} Z`} fill="oklch(98.5% 0.01 95)" stroke="oklch(30% 0.02 250)" strokeWidth="1.2" />
    </g>
  );
}

function WallCalendar({ x, y }: { x: number; y: number }) {
  // November 1998 starts on a Sunday. The 30 days are crossed through to the 30th.
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width="132" height="164" fill="oklch(98% 0.008 95)" stroke="oklch(80% 0.01 90)" />
      <rect width="132" height="54" fill="oklch(55% 0.15 28)" />
      <text x="66" y="24" textAnchor="middle" fontFamily="var(--font-display)" fontSize="15" fill="oklch(98% 0.01 90)">
        November
      </text>
      <text x="66" y="44" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="12" fill="oklch(96% 0.01 90)">
        1998
      </text>
      {Array.from({ length: 30 }, (_, i) => {
        const col = i % 7;
        const row = Math.floor(i / 7);
        const cx = 12 + col * 18;
        const cy = 70 + row * 19;
        return (
          <g key={i}>
            <text x={cx} y={cy + 4} textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9" fill="oklch(35% 0.01 250)">
              {i + 1}
            </text>
            {i < 29 && <path d={`M${cx - 6} ${cy - 5} L${cx + 6} ${cy + 6}`} stroke="oklch(55% 0.15 28)" strokeWidth="1.3" />}
            {i === 29 && <circle cx={cx} cy={cy} r="8" fill="none" stroke="oklch(55% 0.15 28)" strokeWidth="1.5" />}
          </g>
        );
      })}
    </g>
  );
}

function WallClock({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r="40" fill="oklch(98% 0.005 95)" stroke="oklch(30% 0.01 250)" strokeWidth="5" />
      {Array.from({ length: 12 }, (_, i) => (
        <line key={i} x1="0" y1="-31" x2="0" y2="-35" stroke="oklch(30% 0.01 250)" strokeWidth="2" transform={`rotate(${i * 30})`} />
      ))}
      {/* 4:52, the close is always due at five */}
      <line x1="0" y1="0" x2="0" y2="-18" stroke="oklch(25% 0.01 250)" strokeWidth="3.4" strokeLinecap="round" transform="rotate(146)" />
      <line x1="0" y1="0" x2="0" y2="-29" stroke="oklch(25% 0.01 250)" strokeWidth="2.2" strokeLinecap="round" transform="rotate(312)" />
      <circle r="2.5" fill="oklch(55% 0.15 28)" />
    </g>
  );
}

function Sign({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width="150" height="44" fill="oklch(98% 0.008 95)" stroke="oklch(80% 0.01 90)" />
      <text x="75" y="19" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="10" letterSpacing="0.12em" fill="oklch(35% 0.01 250)">
        DAYS TO Y2K
      </text>
      <text x="75" y="36" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="14" fontWeight="600" fill="oklch(50% 0.15 28)">
        395
      </text>
    </g>
  );
}

function PaperStack({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={-34 + (i % 2) * 3} y={-i * 5} width="68" height="6" fill={i % 2 ? 'oklch(97% 0.01 95)' : 'oklch(92% 0.01 95)'} stroke="oklch(80% 0.01 90)" strokeWidth="0.6" />
      ))}
    </g>
  );
}

function Folders({ x, y, big }: { x: number; y: number; big?: boolean }) {
  const s = big ? 1.4 : 0.8;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-30" y="-6" width="60" height="8" fill="oklch(70% 0.16 50)" />
      <rect x="-28" y="-12" width="58" height="7" fill="oklch(64% 0.17 45)" />
      <rect x="-31" y="-17" width="60" height="6" fill="oklch(72% 0.15 55)" />
    </g>
  );
}
