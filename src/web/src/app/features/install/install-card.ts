import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { InstallPrompt } from '../../core/pwa/install-prompt';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';

let nextId = 0;

/**
 * The offer to put TB Gym on the home screen (R2.5c), drawn only where the browser can do it: an
 * Install button where it installs on request, and the Share-menu steps of iOS 26 and 27 on an
 * iPhone or iPad (CX29b2). Nothing is drawn in an installed app or a browser that cannot install.
 *
 * `card` (the Me page) is always open to the offer. `banner` (a coach's client's Today) can be
 * dismissed with "Not now" and then stays away for a month, so it never nags. `finish` (a trainee's
 * first finish in TB Gym's own space, CX29b2) shows once, says "It opens straight to your week.",
 * and its "Not now" sets the banner's month too.
 */
@Component({
  selector: 'app-install-card',
  imports: [Button, Icon],
  templateUrl: './install-card.html',
  styleUrl: './install-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-finish]': "variant() === 'finish'" },
})
export class InstallCard {
  readonly variant = input<'card' | 'banner' | 'finish'>('card');
  /** "Not now", or an install the browser answered: the card is gone, so focus can move on. */
  readonly closed = output<void>();

  private readonly prompt = inject(InstallPrompt);
  protected readonly titleId = `install-title-${++nextId}`;
  protected readonly installing = signal(false);
  /** The finish's "Not now" in this visit: its card goes, though Me's offer stays. */
  private readonly putAway = signal(false);
  protected readonly offer = computed(() => {
    switch (this.variant()) {
      case 'banner':
        return this.prompt.bannerOffer();
      case 'finish':
        return this.putAway() ? null : this.prompt.offer();
      default:
        return this.prompt.offer();
    }
  });

  protected async install(): Promise<void> {
    this.installing.set(true);
    try {
      await this.prompt.install();
    } finally {
      this.installing.set(false);
    }
    if (this.offer() === null) this.closed.emit();
  }

  protected dismiss(): void {
    this.prompt.dismissBanner();
    this.putAway.set(true);
    this.closed.emit();
  }
}
