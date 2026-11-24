import type { MediaAccessView } from '../../core/api/generated';

/** A YouTube or Vimeo demo, and the page where it plays on the provider's own site. */
export interface ExternalVideo {
  readonly provider: 'YouTube' | 'Vimeo';
  readonly url: string;
}

/** A demo's link as a grant gives it: its page, and the player that plays it inside TB Gym (R8.1). */
export interface DemoVideo extends ExternalVideo {
  /** The provider's player for a frame of ours, or null where the grant names no address it accepts. */
  readonly player: string | null;
  /** The video's own title, as its provider gave it when the link was added (MED-015). */
  readonly title: string | null;
  /**
   * Whether its provider said it is taller than wide, as a YouTube Short (R8.1b): its frame is drawn
   * upright. False for a wide video and for one whose shape the provider never gave, drawn wide.
   */
  readonly upright: boolean;
}

/** The only places a demo link may open: the providers' own video pages, as the server builds them. */
const WATCH_PAGES = ['https://www.youtube.com/watch?v=', 'https://vimeo.com/'];

/**
 * The two players a frame may load, exactly as the server builds them from the id it parsed
 * (`MediaApplicationService.BuildExternalEmbedUrl`): a YouTube id is eleven letters, digits, - or _,
 * a Vimeo id is digits. Nothing may follow the id, so no address a person typed can reach a frame.
 */
const PLAYERS = {
  YouTube: /^https:\/\/www\.youtube-nocookie\.com\/embed\/([A-Za-z0-9_-]{11})$/,
  Vimeo: /^https:\/\/player\.vimeo\.com\/video\/(\d{1,12})$/,
} as const;

/**
 * What the frame adds to the server's address, all of it fixed here: the person's press is their
 * ask, so the video starts at once; inline on a phone; YouTube's suggestions kept to the same
 * channel; Vimeo's do-not-track (ADR 0007's privacy-oriented players).
 */
const SETTINGS = {
  YouTube: '?autoplay=1&playsinline=1&rel=0',
  Vimeo: '?autoplay=1&dnt=1',
} as const;

/**
 * A demo hosted on YouTube or Vimeo: its page on that site, and the player that plays it inside TB
 * Gym after a press (R8.1, MED-016). Null for an upload, which plays here as a file, or for a link
 * whose page is not one of the two providers' video pages. Its player is null where the grant's
 * address is not one of the two players: such a demo stays a link to its page.
 */
export function externalVideo(media: MediaAccessView): DemoVideo | null {
  if (media.source !== 'ExternalEmbed') return null;
  const page = watchPage(media.watchUrl);
  if (!page) return null;
  return {
    ...page,
    player: playerAddress(page.provider, media.url),
    title: media.externalTitle?.trim() || null,
    upright: media.externalShape === 'Upright',
  };
}

/** The video page the server built for a link (the grant's or the media list's), or null for any other address. */
export function watchPage(url: string | null | undefined): ExternalVideo | null {
  if (!url || !WATCH_PAGES.some((page) => url.startsWith(page))) return null;
  return { provider: url.startsWith('https://vimeo.com/') ? 'Vimeo' : 'YouTube', url };
}

/**
 * The frame's address for the provider's player the server named, or null when the address is not
 * that provider's player exactly: another host, another path, anything after the id.
 */
export function playerAddress(
  provider: ExternalVideo['provider'],
  address: string | null | undefined,
): string | null {
  if (!address) return null;
  const id = PLAYERS[provider].exec(address)?.[1];
  return id ? `${address}${SETTINGS[provider]}` : null;
}

/** Whether an address is one `playerAddress` builds, and so may be trusted as a frame's source. */
export function isPlayerAddress(address: string): boolean {
  return (['YouTube', 'Vimeo'] as const).some((provider) => {
    const settings = SETTINGS[provider];
    return (
      address.endsWith(settings) &&
      PLAYERS[provider].test(address.slice(0, address.length - settings.length))
    );
  });
}
