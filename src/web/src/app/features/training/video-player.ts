import {
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { ButtonLink, type ButtonSize } from '../../ui/button';
import { type DemoVideo, isPlayerAddress } from './external-video';

/**
 * A YouTube or Vimeo demo playing inside TB Gym after one press (R8.1, MED-016). Our own tile comes
 * first: a play mark, the demo's name and the site it plays from. The provider's frame is added only
 * on the press, since a frame on the page contacts the provider at once, and it goes with the tile's
 * video or with this player (a sheet closed, another exercise, a page left), which stops its sound.
 * The frame alone sends the page's origin as its referrer, which YouTube's player needs (else its
 * "Error 153"); the page itself keeps `no-referrer`. It is at least 200 by 200 px, as YouTube asks,
 * and nothing of ours covers it. "Watch on YouTube" stays beside it, and a link whose grant names no
 * player stays that link alone, as before R8.1.
 *
 * A video its provider called upright, as a YouTube Short (R8.1b, MED-016), is drawn 9:16, the tile
 * as the frame, so nothing moves on the press: as tall as its room allows and centred, its room the
 * height `--video-player-room` gives (60% of the screen, as a sheet's own clips; the workout
 * player's overlay gives what its title bar and link leave). Any other is wide, 16:9.
 *
 * `playing` is for a page whose own press opened the player (the trainee's picker, MED-021): that
 * press is the press, so the frame is there from the start, with no tile.
 */
@Component({
  selector: 'app-video-player',
  imports: [ButtonLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.upright]': 'video().upright && !!source()' },
  template: `
    @if (source()) {
      <div class="box" data-player-box [attr.data-shape]="video().upright ? 'upright' : 'wide'">
        @if (pressed()) {
          <iframe
            #frame
            class="frame"
            data-player-frame
            referrerpolicy="strict-origin-when-cross-origin"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowfullscreen
            [title]="frameTitle()"
          ></iframe>
        } @else {
          <button
            type="button"
            class="press"
            data-player-press
            [attr.aria-label]="pressLabel()"
            (click)="play()"
          >
            <span class="mark">
              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <path d="M7.5 5v10l8-5z" />
              </svg>
            </span>
            <span class="name" dir="auto">{{ name() }}</span>
            <span class="from" i18n>Plays from {{ video().provider }}</span>
          </button>
        }
      </div>
      <a
        appButton
        variant="link"
        class="watch"
        [size]="size()"
        [href]="video().url"
        target="_blank"
        rel="noopener noreferrer"
        data-watch-external
        ><ng-container i18n>Watch on {{ video().provider }}</ng-container
        ><span class="tb-visually-hidden" i18n> (opens in a new tab)</span></a
      >
    } @else {
      <p class="words" i18n>
        This demo is a video on {{ video().provider }}. It opens there, in a new tab.
      </p>
      <a
        appButton
        variant="outlined"
        [size]="size()"
        [href]="video().url"
        target="_blank"
        rel="noopener noreferrer"
        data-watch-external
        ><ng-container i18n>Watch on {{ video().provider }}</ng-container
        ><span class="tb-visually-hidden" i18n> (opens in a new tab)</span></a
      >
    }
  `,
  styles: `
    :host {
      align-items: flex-start;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      inline-size: 100%;
    }

    // An upright video's tile and frame, and the link under them, stand in the middle.
    :host(.upright) {
      align-items: center;
    }

    // Wide, at least YouTube's 200 by 200 px: a phone of 320 px gives it its whole width and 200 px.
    .box {
      aspect-ratio: 16 / 9;
      inline-size: 100%;
      min-block-size: 200px;
      min-inline-size: 200px;
      position: relative;
    }

    // Upright, 9:16: as wide as its room's height allows, so the whole frame shows at once, and never
    // narrower or shorter than 200 px. Where the room is shorter than a 200 px wide frame (a phone on
    // its side) it is 200 px wide and as tall as the room, and the provider's player fits the video in.
    .box[data-shape='upright'] {
      aspect-ratio: 9 / 16;
      inline-size: min(100%, calc(var(--video-player-room, 60dvh) * 9 / 16));
      max-block-size: max(200px, var(--video-player-room, 60dvh));
    }

    // The provider's own player, square and whole: nothing of ours is drawn over it or round it.
    .frame {
      block-size: 100%;
      border: 0;
      display: block;
      inline-size: 100%;
      inset: 0;
      position: absolute;
    }

    // The tile is the night in light mode and dark alike, as a video's place is.
    .press {
      align-items: center;
      background: var(--tb-night);
      block-size: 100%;
      border: 1px solid color-mix(in srgb, var(--tb-on-brand-muted) 28%, transparent);
      border-radius: var(--tb-radius-card-small);
      color: var(--tb-on-brand);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      font: inherit;
      gap: 0.375rem;
      inline-size: 100%;
      inset: 0;
      justify-content: center;
      padding: 0.75rem 1rem;
      position: absolute;
      text-align: center;
    }

    .press:focus-visible {
      outline: 3px solid var(--tb-focus);
      outline-offset: 2px;
    }

    .mark {
      align-items: center;
      background: var(--tb-accent);
      block-size: 3.5rem;
      border-radius: 50%;
      color: var(--tb-on-accent);
      display: inline-flex;
      flex: none;
      inline-size: 3.5rem;
      justify-content: center;
      margin-block-end: 0.25rem;
      transition: transform var(--tb-duration-fast) var(--tb-ease);
    }

    .press:active .mark {
      transform: scale(0.94);
    }

    @media (prefers-reduced-motion: reduce) {
      .mark {
        transition: none;
      }
    }

    svg {
      block-size: 1.5rem;
      fill: currentColor;
      inline-size: 1.5rem;
    }

    .name {
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      display: -webkit-box;
      font-weight: 600;
      line-clamp: 2;
      line-height: 1.3;
      max-inline-size: 32rem;
      overflow: hidden;
      overflow-wrap: anywhere;
    }

    .from {
      color: var(--tb-on-brand-soft);
      font-size: 0.875rem;
    }

    .watch {
      padding-inline: 0;
    }

    .words {
      color: var(--tb-ink);
      margin: 0;
    }

    @media (forced-colors: active) {
      .press {
        border-color: ButtonText;
      }

      .mark {
        border: 2px solid ButtonText;
      }
    }
  `,
})
export class VideoPlayer {
  private readonly injector = inject(Injector);
  private readonly frame = viewChild<ElementRef<HTMLIFrameElement>>('frame');

  /** The demo's link as its grant gave it (`externalVideo`). */
  readonly video = input.required<DemoVideo>();
  /** The exercise it shows, named where the video has no title of its own. */
  readonly exerciseName = input.required<string>();
  /** The fallback link's size: a client's thumb, or a coach's pointer. */
  readonly size = input<ButtonSize>('touch');
  /** The press that opened this player was the person's ask (MED-021): the frame is added at once, with no tile. */
  readonly playing = input(false, { transform: booleanAttribute });

  /** The player's address: a fresh grant for the same video changes nothing. */
  private readonly player = computed(() => this.video().player);
  /**
   * Pressed for this video only: another video (a demo picked, an exercise changed) waits again, unless
   * the player was opened playing.
   */
  protected readonly pressed = linkedSignal({
    source: () => ({ player: this.player(), playing: this.playing() }),
    computation: ({ playing }) => playing,
  });

  /** The demo's name: the video's own title, else the exercise's. */
  protected readonly name = computed(() => this.video().title ?? this.exerciseName());

  /** The player's address, trusted as a frame's source only when it is one TB Gym builds. */
  protected readonly source = computed(() => {
    const player = this.player();
    return player && isPlayerAddress(player) ? player : null;
  });

  protected readonly pressLabel = computed(
    () => $localize`Play ${this.name()}:demo:, plays from ${this.video().provider}:provider:`,
  );
  protected readonly frameTitle = computed(
    () => $localize`${this.name()}:demo: on ${this.video().provider}:provider:`,
  );

  constructor() {
    // The frame, once drawn, gets its address, and a new one when the video changes under a frame that
    // stays (a player opened playing). The address is given here, not bound: a bound frame address goes
    // through Angular's sanitizer, whose code would join the app's first download (1.6 kB, measured in
    // R8.1a), and the address is already one `isPlayerAddress` accepts. The frame's referrer rule is on
    // it from the start.
    afterRenderEffect({
      write: () => {
        const frame = this.frame()?.nativeElement;
        const address = this.source();
        if (frame && address && frame.getAttribute('src') !== address) frame.src = address;
      },
    });
  }

  /**
   * The person's press on the tile: the frame takes its place, with the focus the tile held. A player
   * opened playing moves no focus: the press was on the page's own button, and its sheet keeps the focus
   * it gave, where Escape still closes it (a key pressed inside the provider's frame never reaches us).
   */
  protected play(): void {
    this.pressed.set(true);
    afterNextRender(() => this.frame()?.nativeElement.focus(), { injector: this.injector });
  }
}
