import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { query, settle } from '../../../testing/dom';
import type { DemoVideo } from './external-video';
import { VideoPlayer } from './video-player';

const YOUTUBE: DemoVideo = {
  provider: 'YouTube',
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  player: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0',
  title: 'How to Bench Press | Starting Strength',
};

const VIMEO: DemoVideo = {
  provider: 'Vimeo',
  url: 'https://vimeo.com/76979871',
  player: 'https://player.vimeo.com/video/76979871?autoplay=1&dnt=1',
  title: null,
};

/** A page that shows the player while `shown`, as a sheet, a clip or an overlay does. */
@Component({
  imports: [VideoPlayer],
  template: `@if (shown()) {
    <app-video-player [video]="video" exerciseName="Bench press" />
  }`,
})
class PlayerPage {
  readonly shown = signal(true);
  readonly video = YOUTUBE;
}

async function render(video: DemoVideo, size?: 'touch' | 'pointer') {
  await TestBed.configureTestingModule({ imports: [VideoPlayer] }).compileComponents();
  const fixture = TestBed.createComponent(VideoPlayer);
  fixture.componentRef.setInput('video', video);
  fixture.componentRef.setInput('exerciseName', 'Bench press');
  if (size) fixture.componentRef.setInput('size', size);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement };
}

function words(element: Element | null): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

describe('VideoPlayer', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('draws our own tile first, with nothing of the provider’s on the page', async () => {
    const { host } = await render(YOUTUBE);

    const tile = query<HTMLButtonElement>(host, 'button[data-player-press]');
    expect(words(tile.querySelector('.name'))).toBe('How to Bench Press | Starting Strength');
    expect(words(tile.querySelector('.from'))).toBe('Plays from YouTube');
    expect(tile.getAttribute('aria-label')).toBe(
      'Play How to Bench Press | Starting Strength, plays from YouTube',
    );
    expect(tile.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    // No frame, and no address of the provider's anywhere but the fallback's page.
    expect(host.querySelector('iframe')).toBeNull();
    expect(host.innerHTML).not.toContain('youtube-nocookie');

    const watch = query<HTMLAnchorElement>(host, 'a[data-watch-external]');
    expect(watch.getAttribute('href')).toBe(YOUTUBE.url);
    expect(watch.getAttribute('target')).toBe('_blank');
    expect(watch.getAttribute('rel')).toBe('noopener noreferrer');
    expect(words(watch)).toBe('Watch on YouTube (opens in a new tab)');
    expect(watch.classList).toContain('tb-button--touch');
  });

  it('names the exercise where the video has no title of its own', async () => {
    const { host } = await render(VIMEO, 'pointer');

    expect(words(host.querySelector('.name'))).toBe('Bench press');
    expect(words(host.querySelector('.from'))).toBe('Plays from Vimeo');
    expect(query(host, 'a[data-watch-external]').classList).not.toContain('tb-button--touch');
  });

  it('puts the provider’s player in the tile’s place on the press, named, with its own referrer rule', async () => {
    const { fixture, host } = await render(YOUTUBE);
    const tile = query<HTMLButtonElement>(host, 'button[data-player-press]');
    tile.focus();

    tile.click();
    await settle(fixture);

    expect(host.querySelector('button[data-player-press]')).toBeNull();
    const frame = query<HTMLIFrameElement>(host, 'iframe[data-player-frame]');
    expect(frame.getAttribute('src')).toBe(YOUTUBE.player);
    // The page keeps no-referrer; the frame alone sends the origin, which YouTube's player needs.
    expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(frame.title).toBe('How to Bench Press | Starting Strength on YouTube');
    expect(frame.getAttribute('allow')).toBe(
      'autoplay; encrypted-media; fullscreen; picture-in-picture',
    );
    expect(frame.hasAttribute('allowfullscreen')).toBe(true);
    // The press's focus moves into the player, whose controls the keyboard then reaches.
    expect(document.activeElement).toBe(frame);
    // Watch on YouTube stays beside it.
    expect(host.querySelector('a[data-watch-external]')).not.toBeNull();
  });

  it('keeps the player at least 200 by 200 px, square and uncovered', async () => {
    const { fixture, host } = await render(YOUTUBE);
    const box = query<HTMLElement>(host, '.box');
    expect(getComputedStyle(box).minBlockSize).toBe('200px');
    expect(getComputedStyle(box).minInlineSize).toBe('200px');

    query<HTMLButtonElement>(host, 'button[data-player-press]').click();
    await settle(fixture);

    const frame = query<HTMLIFrameElement>(host, 'iframe');
    expect(getComputedStyle(frame).borderRadius).toBe('');
    expect(frame.parentElement).toBe(box);
    expect(box.children).toHaveLength(1);
  });

  it('waits again for another video, and takes the frame away with it', async () => {
    const { fixture, host } = await render(YOUTUBE);
    query<HTMLButtonElement>(host, 'button[data-player-press]').click();
    await settle(fixture);
    expect(host.querySelector('iframe')).not.toBeNull();

    // A demo picked or an exercise changed: the playing frame goes, the new one waits for a press.
    fixture.componentRef.setInput('video', VIMEO);
    await settle(fixture);
    expect(host.querySelector('iframe')).toBeNull();
    expect(words(host.querySelector('.from'))).toBe('Plays from Vimeo');

    // The same video given again (a fresh grant) keeps a frame that plays.
    query<HTMLButtonElement>(host, 'button[data-player-press]').click();
    await settle(fixture);
    fixture.componentRef.setInput('video', { ...VIMEO });
    await settle(fixture);
    expect(query<HTMLIFrameElement>(host, 'iframe').getAttribute('src')).toBe(VIMEO.player);
  });

  it('takes the frame off the page when it goes, which stops the sound', async () => {
    await TestBed.configureTestingModule({ imports: [PlayerPage] }).compileComponents();
    const fixture = TestBed.createComponent(PlayerPage);
    await settle(fixture);
    const host = fixture.nativeElement as HTMLElement;
    query<HTMLButtonElement>(host, 'button[data-player-press]').click();
    await settle(fixture);
    const frame = query<HTMLIFrameElement>(host, 'iframe');
    expect(frame.isConnected).toBe(true);

    // The sheet closed, the overlay shut or the page left.
    fixture.componentInstance.shown.set(false);
    await settle(fixture);

    expect(frame.isConnected).toBe(false);
    expect(host.querySelector('iframe')).toBeNull();
  });

  it('stays a link to the video’s page where the grant names no player', async () => {
    const { host } = await render({ ...YOUTUBE, player: null });

    expect(host.querySelector('button, iframe')).toBeNull();
    expect(words(host.querySelector('p'))).toBe(
      'This demo is a video on YouTube. It opens there, in a new tab.',
    );
    const watch = query<HTMLAnchorElement>(host, 'a[data-watch-external]');
    expect(watch.getAttribute('href')).toBe(YOUTUBE.url);
    expect(watch.classList).toContain('tb-button--outlined');
  });

  it('never trusts a player address it did not build', async () => {
    const { host } = await render({
      ...YOUTUBE,
      player: 'https://evil.example/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0',
    });

    expect(host.querySelector('button[data-player-press], iframe')).toBeNull();
    expect(query(host, 'a[data-watch-external]').getAttribute('href')).toBe(YOUTUBE.url);
  });
});
