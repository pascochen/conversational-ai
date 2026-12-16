import Image from 'next/image';
import office from '@/assets/office.jpg';

/** Native size of the photo, and the points the monitor is placed against. */
export const PHOTO = {
  w: 2720,
  h: 1530,
  /** Middle of the empty beige panels, between the two men in front. */
  centerX: 1364,
  /** Where the housing rests on the counter top, a little back from its front edge. */
  counterY: 1372,
  /** Up to this window shape the photo covers the full width and crops top
   * and bottom (every laptop with browser chrome lands around 1.8 to 1.95).
   * Only wider windows get the painted side strips. */
  maxCoverAspect: 2.2,
  /** When it crops top and bottom, this share of the crop comes off the top
   * (ceiling), so the counter keeps room under the monitor. */
  cropTop: 0.7,
};

/** The photo's on-screen box for a window size. Mirrors the CSS below. */
export function photoBox(vw: number, vh: number) {
  const w = Math.max((vh * PHOTO.w) / PHOTO.h, Math.min(vw, vh * PHOTO.maxCoverAspect));
  const k = w / PHOTO.w;
  return { k, left: (vw - w) / 2, top: (vh - PHOTO.h * k) * PHOTO.cropTop };
}

/**
 * The office, as one photograph, never stretched. Narrower than 16:9 the sides
 * crop; up to 2.2:1 it fills the width and crops top and bottom a little; only
 * on ultrawide windows are the strips either side painted in the photo's own
 * colours and faded into its edges.
 */
const W = 'max(177.78cqh, min(100cqw, 220cqh))';
const BOX = { width: W, top: `calc((100cqh - ${W} * 0.5625) * 0.7)` };

export function OfficePhoto() {
  return (
    <div aria-hidden="true" className="office-fill absolute inset-0" style={{ containerType: 'size' }}>
      <div className="office-photo absolute left-1/2 aspect-[16/9] -translate-x-1/2" style={BOX}>
        <Image
          src={office}
          alt=""
          fill
          preload
          loading="eager"
          fetchPriority="high"
          placeholder="blur"
          sizes="(min-aspect-ratio: 16/9) 100vw, 177.8vh"
          className="object-cover"
          style={{ objectPosition: '50% 50%' }}
        />
      </div>
    </div>
  );
}
