import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { MediaAccessView } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { query, settle } from '../../../testing/dom';
import { fakeMotion, type FakeMotion, provideFakeMotion } from '../../../testing/motion-fake';
import { DemoClips } from './demo-clips';
import { ExerciseDemo } from './exercise-demo';

function access(assetId: string, overrides: Partial<MediaAccessView> = {}): MediaAccessView {
  return {
    assetId,
    kind: 'Video',
    source: 'Upload',
    contentType: 'video/mp4',
    url: `/api/media/${assetId}/content`,
    expiresAtUtc: '2026-10-07T12:00:00Z',
    downloadAllowed: false,
    ...overrides,
  };
}

/**
 * The demo button for `assetIds`. Motion is the fake's when given; without one jsdom reads as reduced
 * motion, so the demo clips start paused (notes plan N9b4).
 */
async function render(
  assetIds: string[],
  compact = false,
  grant = vi.fn((id: string) => of(access(id))),
  motion?: FakeMotion,
) {
  const refresh = vi.fn().mockResolvedValue(undefined);
  await TestBed.configureTestingModule({
    imports: [ExerciseDemo],
    providers: [
      { provide: ApiClient, useValue: { createMediaAccess: grant } },
      { provide: CsrfService, useValue: { refresh } },
      provideLocationMocks(),
      ...(motion ? [provideFakeMotion(motion)] : []),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ExerciseDemo);
  fixture.componentRef.setInput('assetIds', assetIds);
  fixture.componentRef.setInput('exerciseName', 'Back squat');
  fixture.componentRef.setInput('compact', compact);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, grant, refresh };
}

function sheet(): HTMLElement {
  const found = document.querySelector<HTMLElement>('[role="dialog"]');
  if (!found) throw new Error('No sheet is open.');
  return found;
}

describe('ExerciseDemo', () => {
  afterEach(() => {
    document.body
      .querySelectorAll('.cdk-overlay-container')
      .forEach((node) => node.replaceChildren());
    TestBed.resetTestingModule();
  });

  it('is a whole tile when asked, what the page drew in it named by the exercise', async () => {
    const { fixture, host, grant } = await render(['media-1']);
    fixture.componentRef.setInput('tile', true);
    await settle(fixture);
    const button = host.querySelector<HTMLButtonElement>('.demo.tile')!;
    expect(button.getAttribute('aria-label')).toBe('Watch demo: Back squat');

    await fixture.componentInstance.open();
    await settle(fixture);
    expect(grant).toHaveBeenCalledExactlyOnceWith('media-1');
    expect(sheet().querySelector('video')).not.toBeNull();
  });

  it('closes on the phone’s Back, unless its page closes what is on top itself (the player’s picker, CX05b)', async () => {
    const { fixture } = await render(['media-1']);
    const location = TestBed.inject(Location);
    const opened = () => document.querySelector('[role="dialog"]');

    location.go('/training/exercises');
    await fixture.componentInstance.open();
    await settle(fixture);
    location.back();
    await settle(fixture);
    expect(opened()).toBeNull();

    fixture.componentRef.setInput('stayOnBack', true);
    location.go('/training/today');
    await fixture.componentInstance.open();
    await settle(fixture);
    location.back();
    await settle(fixture);
    expect(opened()).not.toBeNull();

    fixture.destroy();
    expect(opened()).toBeNull();
  });

  it('shows nothing for an exercise without a demo', async () => {
    const { host } = await render([]);
    expect(host.querySelector('button')).toBeNull();
  });

  it('names an icon-only button, then plays the demo the server grants', async () => {
    const { fixture, host, grant, refresh } = await render(['squat-video'], true);
    const button = host.querySelector('button')!;
    expect(button.getAttribute('aria-label')).toBe('Watch the Back squat demo');
    expect(button.textContent?.trim()).toBe('');

    button.click();
    await settle(fixture);

    expect(refresh).toHaveBeenCalled();
    expect(grant).toHaveBeenCalledWith('squat-video');
    expect(sheet().querySelector('h2')?.textContent?.trim()).toBe('Back squat');
    const video = sheet().querySelector('video')!;
    expect(video.getAttribute('src')).toBe('/api/media/squat-video/content');
    expect(video.getAttribute('controlsList')).toBe('nodownload');
    expect(video.getAttribute('aria-label')).toBe('How to do Back squat');
  });

  it('plays an uploaded video like a GIF while the clips play: muted, looping, inline, its controls kept (notes plan N9b4)', async () => {
    const { fixture, host } = await render(
      ['squat-video'],
      true,
      undefined,
      fakeMotion({ allowed: true }),
    );

    host.querySelector('button')!.click();
    await settle(fixture);

    const video = query<HTMLVideoElement>(sheet(), 'video');
    // The property, which mutes it; the attribute alone, written after the element is made, does not.
    expect(video.muted).toBe(true);
    expect(video.hasAttribute('muted')).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.playsInline).toBe(true);
    expect(video.autoplay).toBe(true);
    // A coach may still turn the sound on, pause or go full screen.
    expect(video.controls).toBe(true);
    expect(video.getAttribute('controlsList')).toBe('nodownload');
    expect(video.getAttribute('aria-label')).toBe('How to do Back squat');

    // The clips paused elsewhere (a list's Pause demos): the sheet's video waits for its play control.
    TestBed.inject(DemoClips).pause();
    await settle(fixture);
    expect(video.autoplay).toBe(false);
    expect(video.muted).toBe(true);
    expect(video.controls).toBe(true);
  });

  it('waits for its play control under reduced motion, still muted and looping', async () => {
    const { fixture, host } = await render(['squat-video'], true);

    host.querySelector('button')!.click();
    await settle(fixture);

    const video = query<HTMLVideoElement>(sheet(), 'video');
    expect(video.autoplay).toBe(false);
    expect(video.hasAttribute('autoplay')).toBe(false);
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.playsInline).toBe(true);
    expect(video.controls).toBe(true);
  });

  it('takes a thumb’s size when asked, as on the trainee’s picker (notes plan N9b3)', async () => {
    const { fixture, host } = await render(['squat-video'], true);
    const button = host.querySelector<HTMLButtonElement>('button.demo')!;
    expect(button.classList.contains('touch')).toBe(false);

    // Written as a bare attribute, as the picker writes it: `compact touch`.
    fixture.componentRef.setInput('touch', '');
    await settle(fixture);
    expect(button.classList.contains('touch')).toBe(true);
    expect(button.classList.contains('compact')).toBe(true);
    expect(button.getAttribute('aria-label')).toBe('Watch the Back squat demo');
  });

  /** "See all {n} demos" on a pool exercise's page opens this sheet on a phone (notes plan N9b4). */
  it('gives its sheet’s controls a thumb’s size when asked, and keeps a coach’s sheet as it was', async () => {
    const grant = vi.fn((id: string) =>
      of(
        id === 'squat-link'
          ? access(id, {
              source: 'ExternalEmbed',
              contentType: null,
              url: 'https://www.youtube-nocookie.com/embed/aclHkVaku9U',
              externalProvider: 'YouTube',
              watchUrl: 'https://www.youtube.com/watch?v=aclHkVaku9U',
            })
          : access(id),
      ),
    );
    const sizes = async (touch: boolean) => {
      const { fixture, host } = await render(['squat-video', 'squat-link'], false, grant);
      fixture.componentRef.setInput('touch', touch ? '' : false);
      await settle(fixture);
      host.querySelector<HTMLButtonElement>('button.demo')!.click();
      await settle(fixture);
      const picks = Array.from(sheet().querySelectorAll<HTMLButtonElement>('.pick-one'));
      const heights = picks.map((pick) => getComputedStyle(pick).minBlockSize);
      picks[1].click();
      await settle(fixture);
      const link = query<HTMLAnchorElement>(sheet(), 'a[data-watch-external]');
      const touchLink = link.classList.contains('tb-button--touch');
      document.body
        .querySelectorAll('.cdk-overlay-container')
        .forEach((node) => node.replaceChildren());
      TestBed.resetTestingModule();
      return { heights, touchLink };
    };

    // Demo 1 and Demo 2 at 44 px, and Watch on YouTube at the kit's touch size.
    expect(await sizes(true)).toEqual({ heights: ['2.75rem', '2.75rem'], touchLink: true });
    // A coach's screens leave touch unset: the sheet keeps its pointer sizes.
    expect(await sizes(false)).toEqual({ heights: ['2.25rem', '2.25rem'], touchLink: false });
  });

  it('switches between several demos, a picture among them', async () => {
    const grant = vi.fn((id: string) =>
      of(access(id, id === 'squat-photo' ? { kind: 'Image', contentType: 'image/jpeg' } : {})),
    );
    const { fixture, host } = await render(['squat-video', 'squat-photo'], false, grant);
    expect(host.querySelector('button')?.textContent?.trim()).toBe('Watch demo');

    host.querySelector('button')!.click();
    await settle(fixture);
    const picks = Array.from(sheet().querySelectorAll<HTMLButtonElement>('.pick-one'));
    expect(picks.map((item) => item.textContent?.trim())).toEqual(['Demo 1', 'Demo 2']);
    expect(picks[0].getAttribute('aria-pressed')).toBe('true');

    picks[1].click();
    await settle(fixture);
    expect(grant).toHaveBeenLastCalledWith('squat-photo');
    expect(sheet().querySelector('img')?.getAttribute('alt')).toBe('How to do Back squat');
    expect(sheet().querySelectorAll('[role="dialog"]')).toHaveLength(0);
  });

  it('plays a YouTube or Vimeo demo in the sheet after a press, its site the fallback (R8.1)', async () => {
    const grant = vi.fn((id: string) =>
      of(
        access(id, {
          source: 'ExternalEmbed',
          contentType: null,
          url: 'https://player.vimeo.com/video/76979871',
          externalProvider: 'Vimeo',
          watchUrl: 'https://vimeo.com/76979871',
        }),
      ),
    );
    const { fixture, host } = await render(['vimeo'], false, grant);

    host.querySelector('button')!.click();
    await settle(fixture);

    // Our own tile first: nothing of Vimeo's on the page before the press.
    const tile = query<HTMLButtonElement>(sheet(), 'button[data-player-press]');
    expect(tile.getAttribute('aria-label')).toBe('Play Back squat, plays from Vimeo');
    expect(sheet().querySelector('video, iframe, img')).toBeNull();
    const link = sheet().querySelector<HTMLAnchorElement>('[data-watch-external]')!;
    expect(link.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Watch on Vimeo (opens in a new tab)',
    );
    expect(link.getAttribute('href')).toBe('https://vimeo.com/76979871');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');

    tile.click();
    await settle(fixture);
    const frame = query<HTMLIFrameElement>(sheet(), 'iframe[data-player-frame]');
    expect(frame.getAttribute('src')).toBe(
      'https://player.vimeo.com/video/76979871?autoplay=1&dnt=1',
    );
    expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(frame.title).toBe('Back squat on Vimeo');
    expect(sheet().querySelector('[role="alert"]')).toBeNull();

    // Closing the sheet takes the frame away, which stops the sound.
    query<HTMLButtonElement>(sheet(), 'button[aria-label="Close"]').click();
    await settle(fixture);
    expect(frame.isConnected).toBe(false);
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('takes a playing frame away when another demo is picked or its page goes', async () => {
    const grant = vi.fn((id: string) =>
      of(
        id === 'squat-link'
          ? access(id, {
              source: 'ExternalEmbed',
              contentType: null,
              url: 'https://www.youtube-nocookie.com/embed/aclHkVaku9U',
              externalProvider: 'YouTube',
              watchUrl: 'https://www.youtube.com/watch?v=aclHkVaku9U',
              externalTitle: 'How to Squat',
            })
          : access(id),
      ),
    );
    const { fixture, host } = await render(['squat-link', 'squat-video'], false, grant);
    host.querySelector<HTMLButtonElement>('button.demo')!.click();
    await settle(fixture);
    query<HTMLButtonElement>(sheet(), 'button[data-player-press]').click();
    await settle(fixture);
    let frame = query<HTMLIFrameElement>(sheet(), 'iframe');
    expect(frame.title).toBe('How to Squat on YouTube');

    // Demo 2: the frame goes with the demo it played.
    sheet().querySelectorAll<HTMLButtonElement>('.pick-one')[1].click();
    await settle(fixture);
    expect(frame.isConnected).toBe(false);
    expect(sheet().querySelector('video')).not.toBeNull();

    // Back to Demo 1: it waits for a press again.
    sheet().querySelectorAll<HTMLButtonElement>('.pick-one')[0].click();
    await settle(fixture);
    expect(sheet().querySelector('iframe')).toBeNull();
    query<HTMLButtonElement>(sheet(), 'button[data-player-press]').click();
    await settle(fixture);
    frame = query<HTMLIFrameElement>(sheet(), 'iframe');

    // The page that drew the button goes (a session ending, another workspace): its sheet goes too.
    fixture.destroy();
    await new Promise((resolve) => setTimeout(resolve));
    expect(frame.isConnected).toBe(false);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  describe('playing on the press that opens it (the trainee’s picker, MED-021)', () => {
    /** A YouTube link, a clip and a Vimeo link, as the server grants each one asked for alone. */
    const grants = () =>
      vi.fn((id: string) =>
        of(
          id === 'squat-link'
            ? access(id, {
                source: 'ExternalEmbed',
                contentType: null,
                url: 'https://www.youtube-nocookie.com/embed/aclHkVaku9U',
                externalProvider: 'YouTube',
                watchUrl: 'https://www.youtube.com/watch?v=aclHkVaku9U',
                externalTitle: 'How to Squat',
              })
            : id === 'squat-vimeo'
              ? access(id, {
                  source: 'ExternalEmbed',
                  contentType: null,
                  url: 'https://player.vimeo.com/video/76979871',
                  externalProvider: 'Vimeo',
                  watchUrl: 'https://vimeo.com/76979871',
                })
              : access(id),
        ),
      );

    it('opens a link playing: its player at once, no tile, its site beside it, and gone with the sheet', async () => {
      const { fixture, host, grant } = await render(['squat-link'], true, grants());
      // Bare attributes, as the picker writes them: `compact touch stayOnBack playOnOpen`.
      fixture.componentRef.setInput('playOnOpen', '');
      fixture.componentRef.setInput('touch', '');
      await settle(fixture);
      const button = query<HTMLButtonElement>(host, 'button.demo');
      expect(button.getAttribute('aria-label')).toBe('Watch the Back squat demo');

      button.focus();
      button.click();
      await settle(fixture);

      expect(grant).toHaveBeenCalledExactlyOnceWith('squat-link');
      expect(sheet().querySelector('button[data-player-press]')).toBeNull();
      const frame = query<HTMLIFrameElement>(sheet(), 'iframe[data-player-frame]');
      expect(frame.getAttribute('src')).toBe(
        'https://www.youtube-nocookie.com/embed/aclHkVaku9U?autoplay=1&playsinline=1&rel=0',
      );
      expect(frame.title).toBe('How to Squat on YouTube');
      expect(query(sheet(), 'a[data-watch-external]').getAttribute('href')).toBe(
        'https://www.youtube.com/watch?v=aclHkVaku9U',
      );
      // The focus stays in the sheet, never inside the provider's frame, so Escape still closes it.
      expect(document.activeElement).not.toBe(frame);

      query<HTMLButtonElement>(sheet(), 'button[aria-label="Close"]').click();
      await settle(fixture);
      expect(frame.isConnected).toBe(false);
      expect(document.querySelector('iframe')).toBeNull();
    });

    it('plays the next link at once on Demo 2, and an upload there as the sheet always shows it', async () => {
      const { fixture, host, grant } = await render(
        ['squat-video', 'squat-link', 'squat-vimeo'],
        false,
        grants(),
        fakeMotion({ allowed: true }),
      );
      fixture.componentRef.setInput('playOnOpen', true);
      await settle(fixture);

      host.querySelector<HTMLButtonElement>('button.demo')!.click();
      await settle(fixture);
      // An upload: muted, looping and inline with the browser's controls, as built (MED-018).
      const video = query<HTMLVideoElement>(sheet(), 'video');
      expect(video.controls).toBe(true);
      expect(video.muted).toBe(true);
      expect(video.loop).toBe(true);
      expect(video.autoplay).toBe(true);
      expect(sheet().querySelector('iframe')).toBeNull();

      const picks = () => Array.from(sheet().querySelectorAll<HTMLButtonElement>('.pick-one'));
      picks()[1].click();
      await settle(fixture);
      expect(grant).toHaveBeenLastCalledWith('squat-link');
      expect(sheet().querySelector('button[data-player-press]')).toBeNull();
      expect(query<HTMLIFrameElement>(sheet(), 'iframe').getAttribute('src')).toBe(
        'https://www.youtube-nocookie.com/embed/aclHkVaku9U?autoplay=1&playsinline=1&rel=0',
      );
      expect(picks()[1].getAttribute('aria-pressed')).toBe('true');

      // Demo 3: the YouTube frame goes with its demo, and Vimeo's plays at once in its place.
      const youtube = query<HTMLIFrameElement>(sheet(), 'iframe');
      picks()[2].click();
      await settle(fixture);
      expect(youtube.isConnected).toBe(false);
      expect(query<HTMLIFrameElement>(sheet(), 'iframe').getAttribute('src')).toBe(
        'https://player.vimeo.com/video/76979871?autoplay=1&dnt=1',
      );
      expect(sheet().querySelectorAll('iframe')).toHaveLength(1);
    });

    it('keeps TB Gym’s tile first where it is not asked, as on every other demo sheet (MED-016)', async () => {
      const { fixture, host } = await render(['squat-link'], true, grants());
      fixture.componentRef.setInput('touch', '');
      await settle(fixture);

      host.querySelector<HTMLButtonElement>('button.demo')!.click();
      await settle(fixture);

      expect(query(sheet(), 'button[data-player-press]').getAttribute('aria-label')).toBe(
        'Play How to Squat, plays from YouTube',
      );
      expect(sheet().querySelector('iframe')).toBeNull();
    });

    it('opens the demo its thumbnail shows, the page’s picture filling the button, named as an icon alone', async () => {
      const { fixture, host, grant } = await render(['squat-link', 'squat-video'], true, grants());
      fixture.componentRef.setInput('thumbnail', '');
      fixture.componentRef.setInput('playOnOpen', '');
      fixture.componentRef.setInput('startAt', 1);
      await settle(fixture);
      const button = query<HTMLButtonElement>(host, 'button.demo');
      expect(button.classList).toContain('thumbnail');
      expect(button.getAttribute('aria-label')).toBe('Watch the Back squat demo');
      expect(getComputedStyle(button).paddingTop).toBe('0px');

      button.click();
      await settle(fixture);

      expect(grant).toHaveBeenCalledExactlyOnceWith('squat-video');
      const picks = Array.from(sheet().querySelectorAll<HTMLButtonElement>('.pick-one'));
      expect(picks.map((pick) => pick.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
      expect(query<HTMLVideoElement>(sheet(), 'video').controls).toBe(true);
    });
  });

  it('opens nothing when a demo link is not a YouTube or Vimeo page', async () => {
    const grant = vi.fn((id: string) =>
      of(access(id, { source: 'ExternalEmbed', watchUrl: 'https://example.test/watch' })),
    );
    const { fixture, host } = await render(['odd'], false, grant);

    host.querySelector('button')!.click();
    await settle(fixture);

    expect(sheet().querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'This demo can’t be opened.',
    );
    expect(sheet().querySelector('a')).toBeNull();
  });
});
