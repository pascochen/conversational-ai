import { KASANE_ASPECT, KASANE_PATH, KASANE_VIEWBOX } from './kasane';

/**
 * Bezel thickness, as a share of the screen's width. One number drives the
 * sides and the top; the chin stays deep either way.
 *   slim   — about a third thinner than the reference render
 *   render — the reference render's proportions
 */
export const BEZELS = { slim: 0.085, render: 0.13 } as const;
export type BezelName = keyof typeof BEZELS;

/** Everything below the glass, in screen widths. */
export const PROPORTIONS = {
  top: 0.82, // top bezel, as a share of the side bezel
  chin: 0.15,
  stand: 0.2,
};

export type MonitorGeometry = {
  screenW: number;
  screenH: number;
  bezel: number;
  mobile: boolean;
};

/**
 * A portrait 1998 CRT in warm beige: slim bezel, deep chin with an engraved
 * wordmark, a power LED and two plain buttons, on a short ribbed swivel stand.
 * The screen is the live app under curved glass.
 */
export function Monitor({
  geometry,
  on,
  children,
}: {
  geometry: MonitorGeometry;
  on: boolean;
  children: React.ReactNode;
}) {
  const { screenW: S, screenH, bezel, mobile } = geometry;
  const top = mobile ? bezel : bezel * PROPORTIONS.top;
  const chin = mobile ? Math.max(30, S * 0.09) : S * PROPORTIONS.chin;
  const housingW = S + bezel * 2;
  const radius = Math.max(6, S * 0.022);
  const glassR = Math.max(5, S * 0.03);
  const mark = Math.max(7, S * 0.0145); // cap height, about the LED's size
  const led = Math.max(5, S * 0.012);

  return (
    <div className="relative" style={{ width: housingW, ['--bezel' as string]: `${bezel}px` }}>
      {/* housing */}
      <div
        className="crt-housing relative"
        style={{ borderRadius: radius, padding: `${top}px var(--bezel) ${chin}px` }}
      >
        {/* the recess the tube sits in */}
        <div className="crt-recess" style={{ borderRadius: glassR + 2, padding: Math.max(1.5, S * 0.004) }}>
          <div className="relative overflow-hidden bg-canvas" style={{ width: S - 2 * Math.max(1.5, S * 0.004), height: screenH, borderRadius: glassR }}>
            {children}
            <div className="crt-glass" style={{ borderRadius: glassR }} />
            <div className="crt-glare" style={{ borderRadius: glassR }} />
          </div>
        </div>

        {/* chin */}
        <div
          className="absolute inset-x-0 bottom-0 flex items-center justify-between"
          style={{ height: chin, paddingInline: `calc(var(--bezel) + ${S * 0.02}px)` }}
        >
          <Wordmark height={mark} />
          <div className="flex items-center" style={{ gap: S * 0.022 }} aria-hidden="true">
            <span
              className="rounded-full transition-[background,box-shadow] duration-200"
              style={{
                width: led,
                height: led,
                background: on ? 'oklch(82% 0.21 145)' : 'oklch(66% 0.15 145)',
                boxShadow: on
                  ? `0 0 ${led * 1.4}px oklch(82% 0.21 145), inset 0 -1px 0 oklch(50% 0.12 145)`
                  : 'inset 0 -1px 0 oklch(48% 0.1 145), 0 1px 0 oklch(96% 0.02 90)',
              }}
            />
            {!mobile && (
              <span className="flex" style={{ gap: S * 0.008 }}>
                {[0, 1].map((i) => (
                  <span key={i} className="crt-button" style={{ width: S * 0.042, height: Math.max(6, S * 0.015) }} />
                ))}
              </span>
            )}
          </div>
        </div>
      </div>

      {!mobile && <Stand width={S} />}
    </div>
  );
}

/** Engraved: cut into the plastic, so the top inner edge is in shadow and the bottom edge catches the light. */
function Wordmark({ height }: { height: number }) {
  const width = height * KASANE_ASPECT;
  return (
    <svg role="img" aria-label="Kasane" viewBox={KASANE_VIEWBOX} width={width} height={height} className="overflow-visible">
      <path d={KASANE_PATH} fill="oklch(97% 0.016 90)" transform={`translate(0 ${68 / height})`} />
      <path d={KASANE_PATH} fill="oklch(66% 0.035 80)" />
      <path d={KASANE_PATH} fill="oklch(58% 0.035 78)" transform={`translate(0 ${-34 / height})`} opacity="0.55" />
    </svg>
  );
}

/** Short swivel neck on a ribbed base. The camera looks slightly down, so the base shows a sliver of its top. */
function Stand({ width }: { width: number }) {
  const h = width * PROPORTIONS.stand;
  const w = width * 0.74;
  const ribs = Array.from({ length: 9 }, (_, i) => i);
  return (
    <div className="relative mx-auto" style={{ width: w, height: h }} aria-hidden="true">
      {/* contact shadow on the counter */}
      <div
        className="absolute left-1/2 -translate-x-1/2 rounded-[50%]"
        style={{
          bottom: -h * 0.06,
          width: w * 1.08,
          height: h * 0.22,
          background: 'radial-gradient(closest-side, oklch(25% 0.02 70 / 0.5), oklch(25% 0.02 70 / 0.18) 60%, transparent)',
          filter: 'blur(3px)',
        }}
      />
      <svg viewBox="0 0 400 100" preserveAspectRatio="none" width={w} height={h} className="relative block">
        <defs>
          <linearGradient id="neck" x1="0" x2="1">
            <stop offset="0" stopColor="oklch(74% 0.034 82)" />
            <stop offset="0.35" stopColor="oklch(90% 0.024 90)" />
            <stop offset="0.7" stopColor="oklch(84% 0.03 86)" />
            <stop offset="1" stopColor="oklch(70% 0.036 80)" />
          </linearGradient>
          <linearGradient id="baseTop" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="oklch(84% 0.028 86)" />
            <stop offset="1" stopColor="oklch(93% 0.02 90)" />
          </linearGradient>
          <linearGradient id="baseFront" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="oklch(88% 0.026 88)" />
            <stop offset="1" stopColor="oklch(76% 0.034 82)" />
          </linearGradient>
        </defs>
        {/* base: top surface, then the front face */}
        <path d="M58 52 H342 Q358 52 370 62 L392 76 H8 L30 62 Q42 52 58 52 Z" fill="url(#baseTop)" />
        <path d="M8 76 H392 V90 Q392 98 382 98 H18 Q8 98 8 90 Z" fill="url(#baseFront)" />
        <path d="M8 76 H392" stroke="oklch(97% 0.015 90)" strokeWidth="1.2" />
        {ribs.map((i) => (
          <g key={i} stroke="oklch(68% 0.036 80)" strokeWidth="1.4">
            <path d={`M${26 + i * 9} 80 V95`} />
            <path d={`M${374 - i * 9} 80 V95`} />
          </g>
        ))}
        {/* swivel neck, with its foot on the base */}
        <ellipse cx="200" cy="64" rx="66" ry="6" fill="oklch(62% 0.035 78 / 0.55)" />
        <path d="M146 0 H254 L262 62 Q200 70 138 62 Z" fill="url(#neck)" />
        {[18, 26, 34, 42].map((y) => (
          <path key={y} d={`M${146 - y * 0.12} ${y} H${254 + y * 0.12}`} stroke="oklch(66% 0.035 80 / 0.7)" strokeWidth="1.3" />
        ))}
        <path d="M146 0 H254 V5 H146 Z" fill="oklch(45% 0.03 75 / 0.45)" />
      </svg>
    </div>
  );
}
