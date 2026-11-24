import { describe, expect, it } from 'vitest';
import type { MediaAccessView } from '../../core/api/generated';
import { externalVideo, isPlayerAddress, playerAddress } from './external-video';

const YOUTUBE_PLAYER = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ';
const VIMEO_PLAYER = 'https://player.vimeo.com/video/76979871';

function grant(overrides: Partial<MediaAccessView>): MediaAccessView {
  return {
    assetId: 'asset-1',
    kind: 'Video',
    source: 'ExternalEmbed',
    contentType: null,
    url: YOUTUBE_PLAYER,
    expiresAtUtc: '2026-10-20T12:00:00Z',
    downloadAllowed: false,
    ...overrides,
  };
}

describe('externalVideo', () => {
  it('names a YouTube or Vimeo demo’s own page, and the player that plays it here (R8.1)', () => {
    expect(
      externalVideo(
        grant({
          watchUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          externalTitle: '  How to Bench Press  ',
        }),
      ),
    ).toEqual({
      provider: 'YouTube',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      player: `${YOUTUBE_PLAYER}?autoplay=1&playsinline=1&rel=0`,
      title: 'How to Bench Press',
      upright: false,
    });
    expect(
      externalVideo(grant({ url: VIMEO_PLAYER, watchUrl: 'https://vimeo.com/76979871' })),
    ).toEqual({
      provider: 'Vimeo',
      url: 'https://vimeo.com/76979871',
      player: `${VIMEO_PLAYER}?autoplay=1&dnt=1`,
      title: null,
      upright: false,
    });
  });

  it('draws upright only the video its provider called upright, as a Short (R8.1b)', () => {
    const page = 'https://www.youtube.com/watch?v=lkqw5Ysf3zA';
    expect(externalVideo(grant({ watchUrl: page, externalShape: 'Upright' }))?.upright).toBe(true);
    expect(externalVideo(grant({ watchUrl: page, externalShape: 'Wide' }))?.upright).toBe(false);
    // A provider that never said is drawn wide.
    expect(externalVideo(grant({ watchUrl: page, externalShape: null }))?.upright).toBe(false);
    expect(externalVideo(grant({ watchUrl: page }))?.upright).toBe(false);
    // Vimeo's video filmed held up too.
    expect(
      externalVideo(
        grant({
          url: VIMEO_PLAYER,
          watchUrl: 'https://vimeo.com/76979871',
          externalShape: 'Upright',
        }),
      )?.upright,
    ).toBe(true);
  });

  it('opens nothing for an upload, a missing page or any other address', () => {
    expect(
      externalVideo(grant({ source: 'Upload', watchUrl: 'https://vimeo.com/76979871' })),
    ).toBeNull();
    expect(externalVideo(grant({ watchUrl: null }))).toBeNull();
    // The embed address is not a page to open, and no other site may be.
    expect(
      externalVideo(grant({ watchUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ' })),
    ).toBeNull();
    expect(externalVideo(grant({ watchUrl: 'https://vimeo.com.example.test/1' }))).toBeNull();
    expect(externalVideo(grant({ watchUrl: 'javascript:alert(1)' }))).toBeNull();
  });

  it('keeps a link with no player address it accepts a link to its page', () => {
    const page = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    expect(externalVideo(grant({ url: '', watchUrl: page }))?.player).toBeNull();
    // The other provider's player, for a YouTube page.
    expect(externalVideo(grant({ url: VIMEO_PLAYER, watchUrl: page }))?.player).toBeNull();
    expect(externalVideo(grant({ url: 'https://example.test/embed/x', watchUrl: page }))).toEqual({
      provider: 'YouTube',
      url: page,
      player: null,
      title: null,
      upright: false,
    });
  });
});

describe('playerAddress', () => {
  it('accepts exactly the two players the server builds, and refuses any other host', () => {
    expect(playerAddress('YouTube', YOUTUBE_PLAYER)).toBe(
      `${YOUTUBE_PLAYER}?autoplay=1&playsinline=1&rel=0`,
    );
    expect(playerAddress('Vimeo', VIMEO_PLAYER)).toBe(`${VIMEO_PLAYER}?autoplay=1&dnt=1`);

    for (const address of [
      null,
      undefined,
      '',
      // The cookie-setting player, the watch page and look-alike hosts.
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'https://youtube-nocookie.com/embed/dQw4w9WgXcQ',
      'https://www.youtube-nocookie.com.example.test/embed/dQw4w9WgXcQ',
      'http://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      // Anything after the id, or an id of another shape.
      `${YOUTUBE_PLAYER}?autoplay=1`,
      `${YOUTUBE_PLAYER}/x`,
      `${YOUTUBE_PLAYER}#t=1`,
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXc',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQQ',
      'https://www.youtube-nocookie.com/embed/dQw4w9W%20XcQ',
      'https://www.youtube-nocookie.com/embed/../../evil.example/x',
      'javascript:alert(1)',
      'https://example.test/embed/dQw4w9WgXcQ',
    ]) {
      expect(playerAddress('YouTube', address), String(address)).toBeNull();
    }
    for (const address of [
      'https://vimeo.com/76979871',
      'https://player.vimeo.com/video/76979871?h=abc',
      'https://player.vimeo.com/video/abc',
      'https://player.vimeo.com.example.test/video/76979871',
      'https://player.vimeo.com/video/1234567890123',
      YOUTUBE_PLAYER,
    ]) {
      expect(playerAddress('Vimeo', address), address).toBeNull();
    }
  });
});

describe('isPlayerAddress', () => {
  it('trusts only an address playerAddress builds', () => {
    expect(isPlayerAddress(playerAddress('YouTube', YOUTUBE_PLAYER)!)).toBe(true);
    expect(isPlayerAddress(playerAddress('Vimeo', VIMEO_PLAYER)!)).toBe(true);
    expect(isPlayerAddress(YOUTUBE_PLAYER)).toBe(false);
    expect(isPlayerAddress(`${YOUTUBE_PLAYER}?autoplay=1&dnt=1`)).toBe(false);
    expect(isPlayerAddress('https://example.test/x?autoplay=1&playsinline=1&rel=0')).toBe(false);
    expect(isPlayerAddress('javascript:alert(1)?autoplay=1&dnt=1')).toBe(false);
  });
});
