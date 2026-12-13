import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import type { MediaAccessView } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { Icon } from '../../ui/icon';
import type { DialogRef } from '@angular/cdk/dialog';
import type { ModalSurface } from '../../ui/modal-surface';
import { UiSheet } from '../../ui/sheet';
import { DemoClips } from './demo-clips';
import { externalVideo } from './external-video';
import { VideoPlayer } from './video-player';

/**
 * "Watch demo" for an exercise on a coach's screen (P4): the builder's grid, a client's session sheet
 * and the exercise library, whose tile is the button (critique B16). Each opening asks the server for a
 * short-lived grant (MED-003, MED-004), so the coach sees the media only while the server still allows
 * it. An uploaded video plays like a GIF there (notes plan N9b4): muted, looping and inline, by itself
 * unless the demo clips are paused (reduced motion, less data, or the person's own pause), with the
 * browser's controls kept so a coach can turn the sound on. A YouTube or Vimeo demo plays in the sheet
 * after a press, as in the client's workout player (R8.1); its site, in a new tab, stays the fallback.
 * The sheet closes with the button that opened it, so a video never plays on past its screen. In the
 * trainee's picker (`playOnOpen`, MED-021) the press that opens the sheet, or picks Demo 2 in it, is
 * that press: a link plays at once, and an upload's looping thumbnail is the button itself.
 */
@Component({
  selector: 'app-exercise-demo',
  imports: [Icon, VideoPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (assetIds().length > 0) {
      <button
        type="button"
        class="demo"
        [class.compact]="compact()"
        [class.touch]="touch()"
        [class.tile]="tile()"
        [class.inline]="inline()"
        [class.thumbnail]="thumbnail()"
        [attr.aria-label]="label()"
        [disabled]="opening()"
        (click)="open(startAt())"
      >
        <ng-content>
          <app-icon name="play" />
          @if (!compact()) {
            <span i18n>Watch demo</span>
          }
        </ng-content>
      </button>
    }

    <ng-template #demoSheet>
      <div class="viewer" [class.touch]="touch()">
        @if (assetIds().length > 1) {
          <div class="pick" role="group" [attr.aria-label]="pickLabel()">
            @for (id of assetIds(); track id; let index = $index) {
              <button
                type="button"
                class="pick-one"
                [attr.aria-pressed]="index === shown()"
                [disabled]="opening()"
                (click)="open(index)"
                i18n
              >
                Demo {{ index + 1 }}
              </button>
            }
          </div>
        }
        @if (failure(); as message) {
          <p class="failure" role="alert">{{ message }}</p>
        } @else if (media(); as current) {
          @if (current.source === 'ExternalEmbed') {
            <!-- R8.1: a YouTube or Vimeo demo plays here after a press; its site stays the fallback. -->
            @if (externalVideo(current); as video) {
              <app-video-player
                [video]="video"
                [exerciseName]="exerciseName()"
                [size]="touch() ? 'touch' : 'pointer'"
                [playing]="playOnOpen()"
              />
            } @else {
              <p class="failure" role="alert" i18n>This demo can’t be opened.</p>
            }
          } @else if (current.kind === 'Image') {
            <img class="media" [src]="current.url" [alt]="altText()" />
          } @else {
            <video
              class="media"
              muted
              loop
              playsinline
              [muted]="true"
              [autoplay]="!clips.paused()"
              [src]="current.url"
              controls
              [attr.controlsList]="current.downloadAllowed ? null : 'nodownload'"
              [attr.aria-label]="altText()"
            ></video>
          }
        } @else {
          <p class="loading" role="status" i18n>Opening the demo…</p>
        }
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: inline-flex;
    }

    .demo {
      align-items: center;
      background: none;
      border: 0;
      border-radius: 6px;
      color: var(--tb-accent-ink);
      cursor: pointer;
      display: inline-flex;
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 600;
      gap: 0.25rem;
      min-block-size: 2rem;
      padding: 0.25rem 0.375rem;
    }

    .demo.compact {
      justify-content: center;
      min-inline-size: 2rem;
      padding: 0.25rem;
    }

    /* A client's thumb (plan §2 rule 6): the trainee's picker over the pool (notes plan N9b3). After
       compact, which it widens. */
    .demo.touch {
      min-block-size: 2.75rem;
      min-inline-size: 2.75rem;
    }

    .demo:hover {
      background: var(--tb-surface-2);
    }

    // The whole of a tile the page draws around the button, so the outline stays inside the tile.
    .demo.tile {
      align-self: stretch;
      border-radius: 0;
      flex: 1;
      min-inline-size: 0;
      padding: 0;
    }

    // The page's own words as the button (the first run's moves): their size and ink, the play mark after them.
    .demo.inline {
      color: inherit;
      font-size: inherit;
      font-weight: inherit;
      gap: 0.5rem;
      text-align: start;
    }

    .demo.tile:focus-visible {
      outline-offset: -3px;
      outline-width: 3px;
    }

    // A picture the page draws as the button, edge to edge (the picker's looping thumbnail, MED-021): its
    // ring stays outside it, where nothing the picture draws covers it.
    .demo.thumbnail {
      border-radius: var(--tb-radius-card-small);
      flex: 1;
      padding: 0;
    }

    .demo:focus-visible,
    .pick-one:focus-visible {
      outline: 2px solid var(--tb-focus);
      outline-offset: 1px;
    }

    .demo:disabled {
      cursor: progress;
      opacity: 0.6;
    }

    .viewer {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .pick {
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
    }

    .pick-one {
      background: var(--tb-surface);
      border: 1px solid var(--tb-line-strong);
      border-radius: 999px;
      color: var(--tb-ink);
      cursor: pointer;
      font: inherit;
      font-size: 0.875rem;
      font-weight: 600;
      min-block-size: 2.25rem;
      padding: 0 0.875rem;
    }

    /* The sheet a trainee opens ("See all {n} demos" on a pool exercise's page, notes plan N9b4) at a
       client's thumb too (plan §2 rule 6); a coach's sheet keeps its own size. */
    .viewer.touch .pick-one {
      min-block-size: 2.75rem;
    }

    .pick-one[aria-pressed='true'] {
      background: var(--tb-brand);
      border-color: var(--tb-brand);
      color: var(--tb-on-brand);
    }

    .media {
      background: var(--tb-surface-2);
      border-radius: var(--tb-radius-card-small);
      display: block;
      inline-size: 100%;
      max-block-size: 60dvh;
      object-fit: contain;
    }

    .failure,
    .loading {
      color: var(--tb-ink);
      margin: 0;
    }

    .failure {
      background: var(--tb-danger-soft);
      border-radius: var(--tb-radius-card-small);
      padding: 0.625rem 0.875rem;
    }
  `,
})
export class ExerciseDemo {
  private readonly api = inject(ApiClient);
  private readonly csrf = inject(CsrfService);
  private readonly sheets = inject(UiSheet);
  /** The one pause every demo clip follows: the sheet's video starts by itself only while they play. */
  protected readonly clips = inject(DemoClips);
  private readonly demoSheet = viewChild.required<TemplateRef<unknown>>('demoSheet');
  /** The sheet while it is open: closed with this button, as when its page is left. */
  private sheet: DialogRef<unknown, ModalSurface> | null = null;

  /** The exercise's media, in the order its demos are shown. */
  readonly assetIds = input<readonly string[]>([]);
  readonly exerciseName = input.required<string>();
  /** An icon alone, named for assistive technology, where a row has little room. */
  readonly compact = input(false, { transform: booleanAttribute });
  /** A client's touch size, 44 px, where the button sits on a phone screen: its sheet's controls too. */
  readonly touch = input(false, { transform: booleanAttribute });
  /** The whole of a tile: the page draws what is inside the button, and the button is named for it. */
  readonly tile = input(false, { transform: booleanAttribute });
  /** The page's words inside the button, in their own size and ink, named as a tile is (CX13c). */
  readonly inline = input(false, { transform: booleanAttribute });
  /**
   * The sheet stays through the phone's Back, for a page that closes what is on top of it itself: the workout
   * player, whose picker shows this (CX05b). Elsewhere Back closes it as the page goes.
   */
  readonly stayOnBack = input(false, { transform: booleanAttribute });
  /**
   * The press that opens the sheet, or picks another demo in it, plays a link at once (MED-021): the
   * trainee's picker. Elsewhere the sheet shows TB Gym's tile first, and the tile's press plays it (MED-016).
   */
  readonly playOnOpen = input(false, { transform: booleanAttribute });
  /** A picture the page draws as the whole button, edge to edge, named as an icon alone is (`compact`). */
  readonly thumbnail = input(false, { transform: booleanAttribute });
  /** The demo the button opens, by its place in `assetIds`: the one its thumbnail shows. */
  readonly startAt = input(0);

  protected readonly opening = signal(false);
  protected readonly shown = signal(0);
  protected readonly media = signal<MediaAccessView | null>(null);
  protected readonly externalVideo = externalVideo;
  protected readonly failure = signal<string | null>(null);

  /**
   * Its name where its words are not enough: an icon or a picture alone says whose demo it opens, and a
   * tile's starts with the words it shows (WCAG 2.5.3).
   */
  protected readonly label = computed(() => {
    if (this.compact()) return $localize`Watch the ${this.exerciseName()}:exercise: demo`;
    if (this.tile() || this.inline())
      return $localize`Watch demo: ${this.exerciseName()}:exercise:`;
    return null;
  });
  protected readonly altText = computed(
    () => $localize`How to do ${this.exerciseName()}:exercise:`,
  );
  protected readonly pickLabel = computed(
    () => $localize`Demos of ${this.exerciseName()}:exercise:`,
  );

  constructor() {
    // A page left with its demo open (a session ending, another workspace) takes the sheet along,
    // and with it any video playing there.
    inject(DestroyRef).onDestroy(() => this.sheet?.close());
  }

  async open(index = 0): Promise<void> {
    const id = this.assetIds()[index];
    if (!id || this.opening()) return;
    this.shown.set(index);
    this.media.set(null);
    this.failure.set(null);
    this.opening.set(true);
    if (!this.sheet) {
      const sheet = this.sheets.open(this.demoSheet(), {
        title: this.exerciseName(),
        closeLabel: $localize`Close`,
        closeOnNavigation: !this.stayOnBack(),
      });
      this.sheet = sheet;
      sheet.closed.subscribe(() => {
        if (this.sheet === sheet) this.sheet = null;
        this.media.set(null);
      });
    }
    try {
      await this.csrf.refresh();
      this.media.set(await firstValueFrom(this.api.createMediaAccess(id)));
    } catch (error) {
      this.failure.set(apiErrorMessage(error, $localize`The demo could not be opened. Try again.`));
    } finally {
      this.opening.set(false);
    }
  }
}
