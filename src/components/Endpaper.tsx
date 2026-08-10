import type { ReactNode } from 'react';
import { useAppStore } from '../store/AppStore';
import { clsx } from '../utils/clsx';

const SOURCE_URL = 'https://github.com/ycmjason/diary.ycmjason.com';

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
 * The inside of the front cover: a printed label pasted on in 1943, and below it, in
 * pencil on the dark paste-down, whatever this diary has already been asked.
 */
export const Endpaper = (): ReactNode => {
  const echoes = useAppStore(({ echoes }) => echoes);

  return (
    <div className="flex h-full flex-col p-[8%]">
      <div className="bookplate -rotate-[0.55deg] px-7 py-6 text-ink">
        <h1 className="font-medium text-[clamp(1.55rem,2.5vw,2rem)] leading-none">{TITLE}</h1>
        <p className="mt-2 text-[0.72rem] text-ink-faded uppercase tracking-[0.26em]">{SUBTITLE}</p>
        <hr className="my-4 border-ink/15" />
        <p className="text-pretty text-[0.92rem] text-ink-faded italic leading-relaxed">
          {DISCLAIMER}
        </p>
      </div>

      <div className="mt-9 grow px-1">
        {echoes.length === 0 ? (
          <p className="font-yours text-[1.15rem] text-pencil [text-shadow:0_1px_2px_rgba(0,0,0,0.8)]">
            nothing asked of it yet
          </p>
        ) : (
          <ul className="space-y-2.5">
            {echoes.map((echo, index) => (
              <li
                key={`${echo}-${index}`}
                className="truncate font-yours text-[1.15rem] text-pencil leading-snug [text-shadow:0_1px_2px_rgba(0,0,0,0.8)]"
                // older notes have been rubbed, but never past reading
                style={{ opacity: Math.max(0.78, 1 - index * 0.06) }}
              >
                {echo}
              </li>
            ))}
          </ul>
        )}
      </div>

      <a
        href={SOURCE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-6 self-start px-1 text-[0.72rem] text-pencil uppercase tracking-[0.2em] underline decoration-pencil/40 underline-offset-4 transition-colors [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] hover:decoration-pencil"
      >
        Bound by hand — read the source
      </a>
    </div>
  );
};

/**
 * Phone: the cover is folded out of sight, so the same facts are printed at the head
 * of the page instead of pasted inside the board.
 */
export const PageHead = ({ className }: { className?: string }): ReactNode => {
  const [lastEcho] = useAppStore(({ echoes }) => echoes);

  return (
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
      <div className="mt-2.5 flex items-baseline justify-between gap-3">
        {lastEcho ? (
          <p className="min-w-0 truncate font-yours text-[1.02rem] text-ink-ghost">{lastEcho}</p>
        ) : (
          <span />
        )}
        <a
          href={SOURCE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 text-[0.62rem] text-ink-faded uppercase tracking-[0.16em] underline decoration-ink/25 underline-offset-4"
        >
          Source
        </a>
      </div>
    </div>
  );
};
