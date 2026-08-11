import type { ReactNode } from 'react';
import { toggleInputMode, useAppStore } from '../store/AppStore';

/**
 * The same fountain pen the cursor is over the writing canvas, drawn once more at
 * icon size: barrel, clip, the band, and the nib with its breather hole and slit.
 */
const Pen = (): ReactNode => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
    <g transform="translate(3.2 20.8) rotate(45)">
      <path
        d="M0 0 L-2.09 -6.77 L-2.3 -21.6 C-2.3 -23.47 -1.22 -24.48 0 -24.48 C1.22 -24.48 2.3 -23.47 2.3 -21.6 L2.09 -6.77 Z"
        fill="currentColor"
      />
      <g fill="var(--color-page)">
        <rect x="-2.23" y="-10.51" width="4.46" height="1.3" />
        <rect x="1.22" y="-23.33" width="1.01" height="5.33" rx="0.5" />
        <circle cx="0" cy="-5.33" r="0.76" />
      </g>
      <path d="M0 -0.72 L0 -4.68" stroke="var(--color-page)" strokeWidth="0.65" />
    </g>
  </svg>
);

/** A keyboard: two rows of keys and a space bar, knocked out as the nib's hole is. */
const Keyboard = (): ReactNode => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
    <rect x="1.5" y="5.5" width="21" height="13" rx="2.2" fill="currentColor" />
    <g fill="var(--color-page)">
      <rect x="3.6" y="7.8" width="2.4" height="2.2" rx="0.6" />
      <rect x="7.2" y="7.8" width="2.4" height="2.2" rx="0.6" />
      <rect x="10.8" y="7.8" width="2.4" height="2.2" rx="0.6" />
      <rect x="14.4" y="7.8" width="2.4" height="2.2" rx="0.6" />
      <rect x="18" y="7.8" width="2.4" height="2.2" rx="0.6" />
      <rect x="5.4" y="11" width="2.4" height="2.2" rx="0.6" />
      <rect x="9" y="11" width="2.4" height="2.2" rx="0.6" />
      <rect x="12.6" y="11" width="2.4" height="2.2" rx="0.6" />
      <rect x="16.2" y="11" width="2.4" height="2.2" rx="0.6" />
      <rect x="7.5" y="14.2" width="9" height="2.2" rx="0.9" />
    </g>
  </svg>
);

export const PenToggle = (): ReactNode => {
  const inputMode = useAppStore(({ inputMode }) => inputMode);

  // the icon is where the button takes you, not where you are: a pen to write with,
  // keys to type on. A pen tips in the hand on hover; a keyboard sits still and lifts.
  const { icon, label, lift } = {
    handwriting: {
      icon: <Keyboard />,
      label: 'Use Keyboard',
      lift: 'group-hover:-translate-y-0.5',
    },
    keyboard: { icon: <Pen />, label: 'Use Pen', lift: 'group-hover:-rotate-12' },
  }[inputMode];

  return (
    <button
      onClick={toggleInputMode}
      type="button"
      className="group -m-3 flex items-center gap-2 p-3 text-ink-faded transition-colors hover:text-ink"
    >
      <span className={`text-ink transition-transform duration-300 ${lift}`}>{icon}</span>
      {/* md, not sm: 48rem is the only breakpoint in the system. 0.72rem is the top of
          the Label step, where 0.78rem was over it. */}
      <span className="whitespace-nowrap text-[0.66rem] uppercase tracking-[0.1em] md:text-[0.72rem] md:tracking-[0.13em]">
        {label}
      </span>
    </button>
  );
};
