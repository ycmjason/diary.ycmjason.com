import type { ReactNode } from 'react';
import { clsx } from '../utils/clsx';
import { CloseDiary } from './CloseDiary';

const LINKS = [
  { label: 'Github', href: 'https://github.com/ycmjason/diary.ycmjason.com' },
  { label: 'Homepage', href: 'https://ycmjason.com/' },
  { label: 'Hire him', href: 'https://goblet.ycmjason.com/' },
];

const TITLE = "YCMJason's Diary";
const SUBTITLE = 'It answers in his voice';
const DISCLAIMER =
  'Information is most probably wrong. Opinions are not my own. Do not trust the diary!';

export const pageDate = Temporal.Now.plainDateISO().toLocaleString('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/**
 * The inside of the front cover: a printed label pasted on in 1943, and at the foot of
 * the paste-down, three pencilled addresses.
 */
export const Endpaper = (): ReactNode => (
  <div className="flex h-full flex-col p-[8%]">
    <div className="bookplate -rotate-[0.55deg] px-7 py-6 text-ink">
      <h1 className="font-medium text-[length:var(--type-display)] leading-none">{TITLE}</h1>
      <p className="mt-2 text-[length:var(--type-label)] text-ink-faded uppercase tracking-[0.26em]">
        {SUBTITLE}
      </p>
      <hr className="my-4 border-ink/15" />
      <p className="text-pretty text-[length:var(--type-print)] text-ink-faded italic leading-relaxed">
        {DISCLAIMER}
      </p>
    </div>

    {/* the way out belongs to the book, so it sits on the board with the other things
        about the object — not at the foot of the page it would be closing */}
    <div className="mt-auto px-1 pt-9">
      <CloseDiary className="on-dark text-pencil [--knockout:var(--color-turnin)] [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] hover:text-page" />
    </div>

    {/* -my-2 keeps the printed position while py-2 grows the target past 24px */}
    <div className="-mb-2 flex gap-6 px-1 pt-4">
      {LINKS.map(({ label, href }) => (
        <a
          key={href}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          // on-dark: ink is the default focus ring, and ink on the pastedown is 1.05:1
          className="on-dark py-2 text-[length:var(--type-label)] text-pencil uppercase tracking-[0.2em] underline decoration-pencil/40 underline-offset-4 transition-colors [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] hover:decoration-pencil"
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
    {/* The phone's smallest targets, and touch is the only input here: py-3.5 takes them
        from roughly 12px to 43px without moving the printed baseline. The way out sits
        up here with the rest of the book's own matter — at the foot of the page it
        shared an edge with the mode toggle, and the soft keyboard covers that row. */}
    <div className="mt-0.5 -mb-3.5 flex flex-wrap items-center gap-x-3 min-[360px]:gap-x-5 sm:gap-x-6">
      {LINKS.map(({ label, href }) => (
        <a
          key={href}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="whitespace-nowrap py-3.5 text-[0.62rem] text-ink-faded uppercase tracking-[0.16em] underline decoration-ink/25 underline-offset-4"
        >
          {label}
        </a>
      ))}
      <CloseDiary className="ml-auto text-ink hover:text-ink-wet" />
    </div>
  </div>
);
