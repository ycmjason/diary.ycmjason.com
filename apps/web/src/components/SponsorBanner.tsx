import posthog from 'posthog-js';
import { Fragment, type ReactNode, useState } from 'react';
import {
  resolveSponsorHref,
  SPONSOR_ENQUIRY_URL,
  SPONSOR_LIST,
  SPONSOR_MAX_SLOTS,
  SPONSOR_SPOTS_LEFT,
  type Sponsor,
  type SponsorId,
  shuffleSponsors,
} from '../lib/sponsors';

/** Shuffled once per visit so every visitor sees a fresh order across the banner. */
const VISIT_SPONSORS: readonly Sponsor[] = shuffleSponsors(SPONSOR_LIST);

const trackEvent = (name: string, props: Record<string, string> = {}): void => {
  if (!import.meta.env.PROD || !import.meta.env.VITE_POSTHOG_KEY) {
    return;
  }
  try {
    posthog.capture(name, props);
  } catch {
    // Analytics must never interrupt outbound clicks.
  }
};

const PauseGlyph = (): ReactNode => (
  <svg viewBox="0 0 12 12" width="11" height="11" fill="currentColor" aria-hidden="true">
    <rect x="2.2" y="2" width="2.5" height="8" rx="0.6" />
    <rect x="7.3" y="2" width="2.5" height="8" rx="0.6" />
  </svg>
);

const PlayGlyph = (): ReactNode => (
  <svg viewBox="0 0 12 12" width="11" height="11" fill="currentColor" aria-hidden="true">
    <path d="M3 2.1v7.8a.5.5 0 0 0 .76.43l6.4-3.9a.5.5 0 0 0 0-.86l-6.4-3.9A.5.5 0 0 0 3 2.1Z" />
  </svg>
);

const MegaphoneGlyph = (): ReactNode => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true">
    <path d="M12.75 2.5a.6.6 0 0 0-.35.11L7.3 5.5H3.6A1.6 1.6 0 0 0 2 7.1v1.8a1.6 1.6 0 0 0 1.6 1.6h.5l.65 2.4a.65.65 0 0 0 .63.48h.92a.55.55 0 0 0 .53-.7L6.2 10.5h1.1l5.1 2.89a.6.6 0 0 0 .9-.52V3.13a.6.6 0 0 0-.55-.63Z" />
    <rect x="14" y="6.1" width="1.15" height="3.8" rx="0.55" />
  </svg>
);

const CTA_SPOTS_LABEL =
  SPONSOR_SPOTS_LEFT > 0 ? `${SPONSOR_SPOTS_LEFT}/${SPONSOR_MAX_SLOTS} spots left` : 'Waitlist';

const CTA_ARIA_LABEL =
  SPONSOR_SPOTS_LEFT > 0
    ? `Advertise on both the Diary and the Goblet — ${SPONSOR_SPOTS_LEFT} of ${SPONSOR_MAX_SLOTS} spots left`
    : 'Join the sponsor waitlist for the Diary and the Goblet';

const SponsorRun = ({
  duplicate,
  userAgent,
  onSelect,
  onEnquire,
}: {
  readonly duplicate: boolean;
  readonly userAgent: string;
  readonly onSelect: (id: SponsorId) => void;
  readonly onEnquire: () => void;
}): ReactNode => (
  <ul
    className={`sponsor-run${duplicate ? ' sponsor-dup' : ''}`}
    aria-hidden={duplicate ? true : undefined}
  >
    {VISIT_SPONSORS.map(sponsor => (
      <Fragment key={sponsor.id}>
        <li>
          <a
            href={resolveSponsorHref(sponsor, userAgent)}
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={duplicate ? -1 : undefined}
            className="sponsor-link"
            onClick={() => onSelect(sponsor.id)}
          >
            <img
              src={sponsor.icon}
              alt=""
              width={18}
              height={18}
              decoding="async"
              className={`sponsor-icon sponsor-icon--${sponsor.iconKind}`}
            />
            <span className="sponsor-name">{sponsor.name}</span>
          </a>
        </li>
        <li aria-hidden="true" className="sponsor-sep">
          ·
        </li>
      </Fragment>
    ))}
    <li>
      <a
        href={SPONSOR_ENQUIRY_URL}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={duplicate ? -1 : undefined}
        aria-label={CTA_ARIA_LABEL}
        data-sponsor-cta={duplicate ? undefined : 'primary'}
        className="sponsor-cta"
        onClick={onEnquire}
      >
        <span className="sponsor-cta-icon" aria-hidden="true">
          <MegaphoneGlyph />
        </span>
        <span className="sponsor-cta-label">Advertise</span>
        <span className="sponsor-cta-spots">{CTA_SPOTS_LABEL}</span>
      </a>
    </li>
    <li aria-hidden="true" className="sponsor-sep">
      ·
    </li>
  </ul>
);

/**
 * Slim continuous `Sponsors:` strip pinned above the diary desk. One £200/month slot covers both
 * `diary.ycmjason.com` and `goblet.ycmjason.com`; the CTA opens the enquiry modal on the Goblet.
 */
export const SponsorBanner = (): ReactNode => {
  const [paused, setPaused] = useState(false);
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;

  const handleSelect = (sponsor: SponsorId): void => {
    trackEvent('sponsor_clicked', { sponsor });
  };

  const handleEnquire = (): void => {
    trackEvent('sponsor_enquiry_opened');
  };

  return (
    <aside
      aria-label="Sponsors"
      data-sponsor-banner=""
      data-paused={paused ? 'true' : 'false'}
      className="sponsor-bar"
      onPointerMove={event => event.stopPropagation()}
    >
      <div className="sponsor-bar-inner">
        <span className="sponsor-label">Sponsors:</span>
        <div className="sponsor-viewport">
          <div className="sponsor-track">
            <div className="sponsor-half">
              <SponsorRun
                duplicate={false}
                userAgent={userAgent}
                onSelect={handleSelect}
                onEnquire={handleEnquire}
              />
              <SponsorRun
                duplicate
                userAgent={userAgent}
                onSelect={handleSelect}
                onEnquire={handleEnquire}
              />
            </div>
            <div className="sponsor-half sponsor-dup" aria-hidden="true">
              <SponsorRun
                duplicate
                userAgent={userAgent}
                onSelect={handleSelect}
                onEnquire={handleEnquire}
              />
              <SponsorRun
                duplicate
                userAgent={userAgent}
                onSelect={handleSelect}
                onEnquire={handleEnquire}
              />
            </div>
          </div>
        </div>
        <button
          type="button"
          className="sponsor-toggle"
          aria-label={paused ? 'Play sponsors banner' : 'Pause sponsors banner'}
          title={paused ? 'Play sponsors banner' : 'Pause sponsors banner'}
          onClick={() => setPaused(current => !current)}
        >
          {paused ? <PlayGlyph /> : <PauseGlyph />}
        </button>
      </div>
    </aside>
  );
};
