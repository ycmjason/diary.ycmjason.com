import aceitIcon from '../assets/sponsors/aceit.webp?no-inline';
import codetinderIcon from '../assets/sponsors/codetinder.svg?no-inline';
import dynmlinkIcon from '../assets/sponsors/dynmlink.svg?no-inline';
import fishballIcon from '../assets/sponsors/fishball.webp?no-inline';
import socializedIcon from '../assets/sponsors/socialized.svg?no-inline';
import taskshuffleIcon from '../assets/sponsors/taskshuffle.webp?no-inline';
import yozzIcon from '../assets/sponsors/yozz.svg?no-inline';

export type SponsorId =
  | 'fishball'
  | 'ace-it-liuk'
  | 'taskshuffle'
  | 'dynm-link'
  | 'socialized-dev'
  | 'yozz'
  | 'codetinder';

export type Sponsor = {
  readonly id: SponsorId;
  readonly name: string;
  readonly icon: string;
  /** `'tile'` adds subtle rounded-square framing; `'free'` leaves transparent silhouettes unboxed. */
  readonly iconKind: 'tile' | 'free';
  /** Default destination URL (used on desktop and web-only projects). */
  readonly href: string;
  /** Optional direct mobile store destinations for iOS / Android visitors. */
  readonly iosHref?: string;
  readonly androidHref?: string;
};

export const SPONSOR_LIST: readonly Sponsor[] = [
  {
    id: 'fishball',
    name: 'Fishball',
    icon: fishballIcon,
    iconKind: 'free',
    href: 'https://fishball.app/',
  },
  {
    id: 'ace-it-liuk',
    name: 'Ace It: Life in the UK Test',
    icon: aceitIcon,
    iconKind: 'tile',
    href: 'https://fishball.app/#apps',
    iosHref: 'https://apps.apple.com/app/id6743565099',
    androidHref: 'https://play.google.com/store/apps/details?id=app.fishball.ace_it.liuk',
  },
  {
    id: 'taskshuffle',
    name: 'TaskShuffle',
    icon: taskshuffleIcon,
    iconKind: 'tile',
    href: 'https://fishball.app/#apps',
    iosHref: 'https://apps.apple.com/app/id6774900960',
    androidHref: 'https://play.google.com/store/apps/details?id=app.fishball.taskshuffle',
  },
  {
    id: 'dynm-link',
    name: 'dynm.link',
    icon: dynmlinkIcon,
    iconKind: 'tile',
    href: 'https://www.dynm.link/',
  },
  {
    id: 'socialized-dev',
    name: 'socialized.dev',
    icon: socializedIcon,
    iconKind: 'tile',
    href: 'https://socialized.dev/',
  },
  {
    id: 'yozz',
    name: 'YOZZ',
    icon: yozzIcon,
    iconKind: 'tile',
    href: 'https://yozz.app/',
  },
  {
    id: 'codetinder',
    name: 'CodeTinder',
    icon: codetinderIcon,
    iconKind: 'free',
    href: 'https://codetinder.dev/',
  },
] as const;

/** Maximum number of slots rotating in the banner (current entries + open spots). */
export const SPONSOR_MAX_SLOTS = 10;

/** Open spots remaining before the banner reaches capacity. */
export const SPONSOR_SPOTS_LEFT = Math.max(0, SPONSOR_MAX_SLOTS - SPONSOR_LIST.length);

export const SPONSOR_SOURCE_DIARY = 'diary.ycmjason.com';
const SPONSOR_UTM_MEDIUM = 'sponsor_banner';
const SPONSOR_UTM_CAMPAIGN = 'sponsors';

/** Returns a Fisher-Yates shuffled copy without mutating the input list. */
export const shuffleSponsors = <T>(
  items: readonly T[],
  random: () => number = Math.random,
): readonly T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const current = copy[i];
    const swap = copy[j];
    if (current !== undefined && swap !== undefined) {
      copy[i] = swap;
      copy[j] = current;
    }
  }
  return copy;
};

/** Appends outbound attribution parameters while preserving existing query strings and `#hash`. */
export const withSponsorAttribution = (rawUrl: string, source: string): string => {
  const url = new URL(rawUrl);
  url.searchParams.set('utm_source', source);
  url.searchParams.set('utm_medium', SPONSOR_UTM_MEDIUM);
  url.searchParams.set('utm_campaign', SPONSOR_UTM_CAMPAIGN);
  if (url.hostname === 'play.google.com') {
    const referrer = new URLSearchParams({
      utm_source: source,
      utm_medium: SPONSOR_UTM_MEDIUM,
      utm_campaign: SPONSOR_UTM_CAMPAIGN,
    }).toString();
    url.searchParams.set('referrer', referrer);
  }
  return url.toString();
};

/** One £200/month slot covers both sites; enquiries are handled by goblet.ycmjason.com. */
export const SPONSOR_ENQUIRY_URL = withSponsorAttribution(
  'https://goblet.ycmjason.com/?sponsor=1',
  SPONSOR_SOURCE_DIARY,
);

/** Transparent modal embed route rendered inside Diary's in-page overlay. */
export const SPONSOR_EMBED_ORIGIN = 'https://goblet.ycmjason.com';
export const SPONSOR_EMBED_URL = `${SPONSOR_EMBED_ORIGIN}/sponsor-embed`;

/** Picks the native store link for mobile apps and attaches click-source attribution parameters. */
export const resolveSponsorHref = (
  sponsor: Sponsor,
  userAgent: string,
  source: string = SPONSOR_SOURCE_DIARY,
): string => {
  let base = sponsor.href;
  if (sponsor.androidHref !== undefined && /Android/i.test(userAgent)) {
    base = sponsor.androidHref;
  } else if (sponsor.iosHref !== undefined && /iPhone|iPad|iPod/i.test(userAgent)) {
    base = sponsor.iosHref;
  }
  return withSponsorAttribution(base, source);
};
