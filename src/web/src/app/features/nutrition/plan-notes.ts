import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Button, type ButtonSize } from '../../ui/button';

/**
 * Past this many lines the notes are folded to the six lines plan-notes.scss shows, so a fold always
 * hides a few lines, never just one.
 */
const FOLD_AFTER_LINES = 8;

let nextId = 0;

/**
 * A meal plan's notes for the client (NUT-019, MP2b) as the coach typed them: line breaks kept, in the
 * writer's direction. Longer than eight lines at the width they are read at, they are folded to six,
 * with a button that shows them all and folds them again. The client reads them above their meals and
 * the coach the same text under the plan, so both fold the same way.
 */
@Component({
  selector: 'app-plan-notes',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p #body class="text" [id]="bodyId" dir="auto" [class.folded]="folded()">{{ text() }}</p>
    @if (foldable()) {
      <button
        appButton
        type="button"
        variant="link"
        [size]="size()"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="bodyId"
        (click)="open.set(!open())"
      >
        @if (open()) {
          <ng-container i18n>Show less</ng-container>
        } @else {
          <ng-container i18n>Show all</ng-container>
        }
      </button>
    }
  `,
  styleUrl: './plan-notes.scss',
})
export class PlanNotes {
  readonly text = input.required<string>();
  /** Touch on the client's screen; pointer on the coach's. */
  readonly size = input<ButtonSize>('pointer');

  protected readonly bodyId = `plan-notes-${++nextId}`;
  protected readonly open = signal(false);
  /** Whether the text runs past the fold where it wraps now: only then is it folded, with its button. */
  protected readonly foldable = signal(false);
  protected readonly folded = computed(() => this.foldable() && !this.open());
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');

  constructor() {
    afterRenderEffect({
      read: () => {
        this.text();
        this.measure();
      },
    });
    // Where the lines wrap changes with the width: a phone turned or a window resized measures again.
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(this.body().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /** Folded or not, the paragraph's scroll height is the whole text's; its line height is set in em. */
  private measure(): void {
    const element = this.body().nativeElement;
    const style = getComputedStyle(element);
    if (!style.lineHeight.endsWith('px')) return;
    const lineHeight = parseFloat(style.lineHeight);
    if (!(lineHeight > 0)) return;
    this.foldable.set(element.scrollHeight > lineHeight * FOLD_AFTER_LINES + 1);
  }
}
