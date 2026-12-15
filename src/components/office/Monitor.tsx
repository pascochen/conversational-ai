/**
 * Bezel thickness, as a share of the screen's width. One number drives the
 * sides and the top; the chin stays deeper either way.
 *   slim   — about a third thinner than the reference render
 *   render — the reference render's proportions
 */
export const BEZELS = { slim: 0.085, render: 0.13 } as const;
export type BezelName = keyof typeof BEZELS;

/** Everything below the glass, in screen widths. */
export const PROPORTIONS = {
  top: 0.82, // top bezel, as a share of the side bezel
  chin: 0.09,
  stand: 0.014, // a short recessed plinth; the housing rests on the counter
};

export type MonitorGeometry = {
  screenW: number;
  screenH: number;
  bezel: number;
  mobile: boolean;
};

/**
 * A portrait 1998 CRT, reduced to what matters: warm beige housing, slim
 * bezel, a chin with one power LED, resting on the counter on a short
 * recessed plinth. The screen is the live app under curved glass.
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
  const chin = mobile ? Math.max(24, S * 0.07) : S * PROPORTIONS.chin;
  const housingW = S + bezel * 2;
  const radius = Math.max(6, S * 0.02);
  const glassR = Math.max(5, S * 0.03);
  const led = Math.max(5, S * 0.011);
  const lip = Math.max(1.5, S * 0.004);
  const plinth = S * PROPORTIONS.stand;

  return (
    <div className="relative" style={{ width: housingW, ['--bezel' as string]: `${bezel}px` }}>
      <div className="crt-housing relative" style={{ borderRadius: radius, padding: `${top}px var(--bezel) ${chin}px` }}>
        {/* the recess the tube sits in */}
        <div className="crt-recess" style={{ borderRadius: glassR + 2, padding: lip }}>
          <div className="relative overflow-hidden bg-canvas" style={{ width: S - 2 * lip, height: screenH, borderRadius: glassR }}>
            {children}
            <div className="crt-glass" style={{ borderRadius: glassR }} />
            <div className="crt-glare" style={{ borderRadius: glassR }} />
          </div>
        </div>

        {/* power LED, under the right edge of the glass */}
        <span
          aria-hidden="true"
          className="absolute rounded-full transition-[background,box-shadow] duration-200"
          style={{
            width: led,
            height: led,
            right: `calc(var(--bezel) + ${S * 0.03}px)`,
            bottom: (chin - led) / 2,
            background: on ? 'oklch(82% 0.21 145)' : 'oklch(64% 0.14 145)',
            boxShadow: on
              ? `0 0 ${led * 1.6}px oklch(82% 0.21 145), inset 0 -1px 0 oklch(50% 0.12 145)`
              : 'inset 0 -1px 0 oklch(46% 0.1 145), 0 1px 0 oklch(95% 0.02 90)',
          }}
        />
      </div>

      {!mobile && (
        <div aria-hidden="true" className="relative mx-auto" style={{ width: housingW * 0.72, height: plinth }}>
          <div className="crt-plinth absolute inset-0" />
          {/* contact shadow on the counter */}
          <div
            className="absolute left-1/2 -translate-x-1/2 rounded-[50%]"
            style={{
              bottom: -plinth * 0.9,
              width: housingW * 1.02,
              height: plinth * 2.6,
              background: 'radial-gradient(closest-side, oklch(25% 0.02 70 / 0.45), oklch(25% 0.02 70 / 0.12) 65%, transparent)',
              filter: 'blur(2px)',
            }}
          />
        </div>
      )}
    </div>
  );
}
