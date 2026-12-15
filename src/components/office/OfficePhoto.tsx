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
};

/**
 * The office, as one photograph. It always fills the window's height and is
 * never stretched: on windows narrower than 16:9 the sides crop, on ultrawide
 * windows the strips either side are painted in the photo's own colours and
 * faded into its edges.
 */
export function OfficePhoto() {
  return (
    <div aria-hidden="true" className="office-fill absolute inset-0">
      <div className="office-photo absolute inset-y-0 left-1/2 aspect-[16/9] h-full -translate-x-1/2">
        <Image
          src={office}
          alt=""
          fill
          preload
          loading="eager"
          fetchPriority="high"
          placeholder="blur"
          sizes="177.8vh"
          className="object-cover"
          style={{ objectPosition: '50% 50%' }}
        />
      </div>
    </div>
  );
}
