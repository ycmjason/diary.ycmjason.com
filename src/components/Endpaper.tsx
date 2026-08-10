import type { ReactNode } from 'react';
import { clsx } from '../utils/clsx';

const LINKS = [
  { label: 'Github', href: 'https://github.com/ycmjason/diary.ycmjason.com' },
  { label: 'Homepage', href: 'https://ycmjason.com/' },
];

const TITLE = "YCMJason's Diary";
const SUBTITLE = 'It answers in his voice';
const DISCLAIMER =
  'Information is most probably wrong. Opinions are not my own. Do not trust the diary!';

export const pageDate = new Date().toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/**
 * The inside of the front cover: a printed label pasted on in 1943, and at the foot of
 * the paste-down, two pencilled addresses.
 */
export const Endpaper = (): ReactNode => (
  <div className="flex h-full flex-col p-[8%]">
    <div className="bookplate -rotate-[0.55deg] px-7 py-6 text-ink">
      <h1 className="font-medium text-[clamp(1.55rem,2.5vw,2rem)] leading-none">{TITLE}</h1>
      <p className="mt-2 text-[0.72rem] text-ink-faded uppercase tracking-[0.26em]">{SUBTITLE}</p>
      <hr className="my-4 border-ink/15" />
      <p className="text-pretty text-[0.92rem] text-ink-faded italic leading-relaxed">
        {DISCLAIMER}
      </p>
    </div>

    {/* -my-2 keeps the printed position while py-2 grows the target past 24px */}
    <div className="mt-auto -mb-2 flex gap-6 px-1 pt-9">
      {LINKS.map(({ label, href }) => (
        <a
          key={href}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          // on-dark: ink is the default focus ring, and ink on the pastedown is 1.05:1
          className="on-dark py-2 text-[0.72rem] text-pencil uppercase tracking-[0.2em] underline decoration-pencil/40 underline-offset-4 transition-colors [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] hover:decoration-pencil"
        >
          {label}
        </a>
      ))}
    </div>
  </div>
);

/**
 * Phone: the cover is folded out of sight, so the same facts are printed at the head
 * of the page instead of pasted inside the board.
 */
export const PageHead = ({ className }: { className?: string }): ReactNode => (
  <div className={clsx('px-5 pt-5 text-ink', className)}>
    <h1 className="font-medium text-[1.4rem] leading-none">{TITLE}</h1>
    <div className="mt-2 flex items-baseline justify-between gap-3">
      <p className="text-[0.66rem] text-ink-faded uppercase tracking-[0.2em]">{SUBTITLE}</p>
      <p className="shrink-0 text-[0.66rem] text-ink-faded uppercase tracking-[0.14em]">
        {pageDate}
      </p>
    </div>
    <hr className="mt-2.5 border-ink/15" />
    <p className="mt-2.5 text-pretty text-[0.8rem] text-ink-faded italic leading-snug">
      {DISCLAIMER}
    </p>
    {/* the phone's smallest targets, and touch is the only input here: py-2 takes them
        from roughly 12px to over 24px without moving the printed baseline */}
    <div className="mt-0.5 -mb-2 flex items-baseline gap-6">
      {LINKS.map(({ label, href }) => (
        <a
          key={href}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="py-2 text-[0.62rem] text-ink-faded uppercase tracking-[0.16em] underline decoration-ink/25 underline-offset-4"
        >
          {label}
        </a>
      ))}
    </div>
  </div>
);
