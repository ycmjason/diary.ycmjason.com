import type { ReactNode } from 'react';
import { toggleInputMode, useAppStore } from '../store/AppStore';

/** A dip-pen nib: shoulders, breather hole, slit. */
const Nib = (): ReactNode => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
    <path
      d="M12 1.6c3.4 2.3 5.2 5.6 5.2 9.1 0 3.6-1.8 7-5.2 11.7C8.6 17.7 6.8 14.3 6.8 10.7c0-3.5 1.8-6.8 5.2-9.1Z"
      fill="currentColor"
    />
    <circle cx="12" cy="9.4" r="1.7" fill="var(--color-page)" />
    <path d="M12 11.1v9.6" stroke="var(--color-page)" strokeWidth="1.1" strokeLinecap="round" />
  </svg>
);

/** Three typewriter keys — solid, with the ring knocked out, as the nib is. */
const Keys = (): ReactNode => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
    <g fill="currentColor">
      <circle cx="6" cy="8.4" r="4" />
      <circle cx="18" cy="8.4" r="4" />
      <circle cx="12" cy="16.6" r="4" />
    </g>
    <g fill="var(--color-page)">
      <circle cx="6" cy="8.4" r="2.4" />
      <circle cx="18" cy="8.4" r="2.4" />
      <circle cx="12" cy="16.6" r="2.4" />
    </g>
  </svg>
);

export const PenToggle = (): ReactNode => {
  const inputMode = useAppStore(({ inputMode }) => inputMode);

  const { icon, label } = {
    handwriting: { icon: <Nib />, label: 'Use the keys instead' },
    keyboard: { icon: <Keys />, label: 'Take up the pen' },
  }[inputMode];

  return (
    <button
      onClick={toggleInputMode}
      type="button"
      className="group -m-2 flex items-center gap-2 p-2 text-ink-faded transition-colors hover:text-ink"
    >
      <span className="text-ink transition-transform duration-300 group-hover:-rotate-12">
        {icon}
      </span>
      {/* md, not sm: 48rem is the only breakpoint in the system. 0.72rem is the top of
          the Label step, where 0.78rem was over it. */}
      <span className="whitespace-nowrap text-[0.66rem] uppercase tracking-[0.1em] md:text-[0.72rem] md:tracking-[0.13em]">
        {label}
      </span>
    </button>
  );
};
