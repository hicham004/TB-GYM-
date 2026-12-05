import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  output,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';

/**
 * The room the bar takes at the foot of the window, its gap below it included: the finale gains it at the page's end,
 * and the window's scroll padding keeps a link reached by keyboard clear of the bar.
 */
export const WAY_BACK_BLOCK_SIZE = '--home-way-back-block-size';
/** The bar's gap above the window's edge, and above a phone's home indicator (`viewport-fit=cover`). */
const GAP = '12px + env(safe-area-inset-bottom, 0px)';

/**
 * The way back (trainee fix plan CX08b, Q8): at `/`, on a phone where someone who trains with TB Gym stayed signed in
 * and nobody is signed in now, "Welcome back." with "Open my week →" (CX14b), which opens sign-in, where the box starts ticked
 * from the same mark. Hide removes the mark. The homepage decides when it shows (once live, never at `/about`); the
 * bar floats over the foot of the window, so nothing on the pre-rendered page moves when it arrives, and takes no
 * focus by itself.
 */
@Component({
  selector: 'app-home-way-back',
  imports: [RouterLink],
  templateUrl: './home-way-back.html',
  styleUrl: './home-way-back.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeWayBack {
  private readonly kept = inject(KeptOnThisPhone);
  private readonly document = inject(DOCUMENT);
  private readonly bar = viewChild.required<ElementRef<HTMLElement>>('bar');

  /** The bar was hidden; true when the focus was on it, so the page can take the focus on. */
  readonly hid = output<boolean>();

  constructor() {
    const root = this.document.documentElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const bar = this.bar().nativeElement;
      const publish = () =>
        root.style.setProperty(
          WAY_BACK_BLOCK_SIZE,
          `calc(${bar.getBoundingClientRect().height}px + ${GAP})`,
        );
      publish();
      // Larger or translated words wrap the bar onto more lines.
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(publish);
      observer.observe(bar);
      destroyRef.onDestroy(() => observer.disconnect());
    });
    destroyRef.onDestroy(() => root.style.removeProperty(WAY_BACK_BLOCK_SIZE));
  }

  protected hide(): void {
    const focused = this.bar().nativeElement.contains(this.document.activeElement);
    this.kept.unmark();
    this.hid.emit(focused);
  }
}
