import { type ReactNode, useEffect, useRef, useState } from 'react';
import { SPONSOR_EMBED_ORIGIN, SPONSOR_EMBED_URL, SPONSOR_ENQUIRY_URL } from '../lib/sponsors';

const FALLBACK_DELAY_MS = 3_500;

const CloseIcon = (): ReactNode => (
  <svg width="16" height="16" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <path
      d="M2.5 2.5L11.5 11.5M11.5 2.5L2.5 11.5"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * In-page modal overlay hosting `goblet.ycmjason.com/sponsor-embed` transparently over the diary
 * desk so visitors can review pricing and submit an enquiry without leaving `diary.ycmjason.com`.
 */
export const SponsorModalHost = ({ onClose }: { readonly onClose: () => void }): ReactNode => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    closeButtonRef.current?.focus();
    const timer = window.setTimeout(() => setSlow(true), FALLBACK_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        onClose();
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== SPONSOR_EMBED_ORIGIN ||
        event.source !== iframeRef.current?.contentWindow
      ) {
        return;
      }
      const data = event.data as { readonly type?: unknown } | null;
      if (data?.type === 'goblet-sponsor:ready') {
        setReady(true);
        requestAnimationFrame(() => {
          iframeRef.current?.focus();
        });
      } else if (data?.type === 'goblet-sponsor:close') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('message', onMessage);
    };
  }, [onClose]);

  return (
    <div
      data-sponsor-modal-host=""
      className="fixed inset-0 z-40 flex items-center justify-center bg-[rgba(4,5,9,0.62)] backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-label="Advertise on both sites"
      onPointerMove={event => event.stopPropagation()}
    >
      {ready ? null : (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-6 text-center">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Close sponsor modal"
            className="absolute inset-0 cursor-default"
            onClick={onClose}
          />
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Close sponsor modal"
            className="absolute top-4 right-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded border border-[rgb(200_165_90/0.35)] bg-[rgb(11_10_9/0.75)] text-[#efe7d5] transition-colors hover:border-[rgb(224_190_116/0.8)]"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
          <p className="pointer-events-none relative z-10 m-0 text-[13px] uppercase tracking-[0.26em] text-[#e8cc8c]">
            Loading sponsorship…
          </p>
          {slow ? (
            <a
              href={SPONSOR_ENQUIRY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="relative z-10 text-[14px] text-[#efe7d5] underline decoration-[rgb(232_204_140/0.6)] underline-offset-4 hover:decoration-[#efe7d5]"
              onClick={onClose}
            >
              Open on goblet.ycmjason.com instead
            </a>
          ) : null}
        </div>
      )}
      <iframe
        ref={iframeRef}
        src={SPONSOR_EMBED_URL}
        title="Advertise on both sites"
        tabIndex={ready ? 0 : -1}
        aria-hidden={ready ? undefined : true}
        className={`relative h-full w-full border-0 bg-transparent transition-opacity duration-200 ${ready ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        style={{ colorScheme: 'normal' }}
      />
    </div>
  );
};
