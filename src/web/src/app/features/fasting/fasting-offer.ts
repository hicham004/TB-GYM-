import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import type { IsoDate } from '../../ui/calendar';
import { Button } from '../../ui/button';
import { Fasting, type FastingAsk } from './fasting';

let nextId = 0;

/**
 * Today's fasting ask (the trainee fix plan's CX38a item 5, L94), in CX14d's one ask slot under the day's card, after
 * the Pro card and before the install banner (UI plan M1). Three forms, which Today picks:
 * - `offer`, on a house day the Umm al-Qura calendar names Ramadan, while the switch is off and the offer was not put
 *   away this Ramadan: "I'm fasting" turns the switch on from that day; "Not now" puts it away until the next Ramadan.
 * - `on`, once it was turned on here, until Today is left: the switch is on, where to turn it off, and the diabetes line.
 * - `end`, once the Ramadan that holds `since` has ended: "Turn it off", or "Keep it on", which puts it away for that
 *   `since`.
 * Every put-away is kept on this phone through the store; nothing is sent. Its buttons go with it, so `closed` asks
 * Today to place the focus.
 */
@Component({
  selector: 'app-fasting-offer',
  imports: [Button],
  templateUrl: './fasting-offer.html',
  styleUrl: './fasting-offer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FastingOffer {
  private readonly fasting = inject(Fasting);
  readonly ask = input.required<FastingAsk>();
  /** The house day Today shows, which `since` and the put-away's Ramadan are read from. */
  readonly today = input<IsoDate | null>(null);
  /** The switch was turned on here: Today shows the `on` form until it is left. */
  readonly turnedOn = output<void>();
  /** The ask was answered and leaves the page. */
  readonly closed = output<void>();

  protected readonly headingId = `fasting-ask-${++nextId}`;
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  /** "I'm fasting" was pressed: its button has gone, so the line saying it is on takes the focus. */
  private focusOn = false;

  constructor() {
    effect(() => {
      const heading = this.heading()?.nativeElement;
      if (heading && this.focusOn && this.ask() === 'on') {
        this.focusOn = false;
        heading.focus();
      }
    });
  }

  protected turnOn(): void {
    this.focusOn = true;
    // Today is told first: the switch turning on ends the offer, and with it this component unless Today keeps the
    // `on` form in its place.
    this.turnedOn.emit();
    void this.fasting.turnOn(this.today());
  }

  protected notNow(): void {
    this.fasting.putOfferAway(this.today());
    this.closed.emit();
  }

  protected turnOff(): void {
    this.fasting.turnOff();
    this.closed.emit();
  }

  protected keepOn(): void {
    this.fasting.keepOn();
    this.closed.emit();
  }
}
