import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';

/** What this phone keeps for the palms (CLI-019's phone rule): "{house day}|{count}", under the account. */
export const FOOD_PALMS = 'food-palms';
/** Four palms, a minimum (the coachless plan's 3.6, after Precision Nutrition's hand portions). */
export const PALMS = 4;

/** The count kept for this house day; a day before it, or anything unreadable, counts none. */
export function palmsKept(value: string | null, day: string): number {
  if (value === null) return 0;
  const [keptDay, kept] = value.split('|');
  const count = Number(kept);
  return keptDay === day && Number.isInteger(count) && count >= 0 && count <= PALMS ? count : 0;
}

/** A tap ticks up to that palm; a tap on the last palm ticked takes it back. */
export function palmsAfterTap(count: number, palm: number): number {
  return palm === count ? palm - 1 : palm;
}

/**
 * "Protein today" on Food's plate guide (the trainee fix plan's CX17c item 4): four drawn palms to tick, a minimum. The
 * ticks are kept on this phone alone through `KeptOnThisPhone`, under the account and the house's day from Food's read,
 * so a new house day starts at none and a sign-out wipes them; where the sign-in was not kept on this phone they last the
 * tab, and a browser that refuses storage keeps them for the visit. Never sent, logged or counted. Nothing turns red.
 */
@Component({
  selector: 'app-protein-palms',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h3 id="palms-heading" i18n>Protein today</h3>
    <div class="palms" role="group" aria-labelledby="palms-heading">
      @for (palm of palms; track palm) {
        <button
          type="button"
          class="palm"
          data-palm
          [class.ticked]="palm <= count()"
          [attr.aria-pressed]="palm <= count()"
          (click)="tap(palm)"
        >
          <svg class="hand" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path
              d="M9 21h5.5a4.5 4.5 0 0 0 4.5-4.5V8.25a1.25 1.25 0 0 0-2.5 0V12H16V5.25a1.25 1.25 0 0 0-2.5 0V12H13V4.25a1.25 1.25 0 0 0-2.5 0V12H10V6.25a1.25 1.25 0 0 0-2.5 0v8.25l-1.6-1.9a1.3 1.3 0 0 0-2 1.6l3.1 4.4A5 5 0 0 0 9 21z"
            /></svg
          ><span class="tb-visually-hidden" i18n>Palm {{ palm }}</span>
        </button>
      }
    </div>
    <p class="count" role="status" data-palms-count i18n>
      Protein today · {{ count() }} of {{ total }}
    </p>
    <p class="muted" i18n>Your palm ticks stay only on this phone. Signing out wipes them.</p>
  `,
  styles: `
    :host {
      container-type: inline-size;
      display: grid;
      gap: var(--space-12);
    }
    h3,
    p {
      margin: 0;
    }
    h3 {
      font-size: 1rem;
      font-weight: 600;
      line-height: 1.3;
    }
    .palms {
      display: grid;
      gap: 0.5rem;
      // Two by two once larger text makes four too wide, never three and one; four in a row from 320 px at 100%.
      grid-template-columns: repeat(2, 3.25rem);
    }
    @container (min-width: 14.5rem) {
      .palms {
        grid-template-columns: repeat(4, 3.25rem);
      }
    }
    .palm {
      align-items: center;
      background: var(--tb-surface);
      block-size: 3.25rem;
      border: 1px solid var(--tb-line-strong);
      border-radius: var(--tb-radius-control);
      color: var(--tb-muted);
      cursor: pointer;
      display: inline-flex;
      inline-size: 3.25rem;
      justify-content: center;
      padding: 0;
    }
    .palm.ticked {
      border: 2px solid var(--tb-accent-ink);
      color: var(--tb-accent-ink);
    }
    .palm:focus-visible {
      outline: 3px solid var(--tb-focus);
      outline-offset: 2px;
    }
    .hand {
      block-size: 2rem;
      fill: none;
      inline-size: 2rem;
      stroke: currentcolor;
      stroke-linejoin: round;
      stroke-width: 1.5;
    }
    .ticked .hand {
      fill: currentcolor;
    }
    .count {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }
    .muted {
      color: var(--tb-muted);
      font-size: 0.875rem;
    }
    @media (forced-colors: active) {
      .palm.ticked {
        border-color: Highlight;
        color: Highlight;
      }
    }
  `,
})
export class ProteinPalms {
  private readonly kept = inject(KeptOnThisPhone);
  private readonly auth = inject(AuthStore);

  /** The house's day from Food's read: the ticks belong to it. */
  readonly day = input.required<string>();

  protected readonly palms = Array.from({ length: PALMS }, (_, index) => index + 1);
  protected readonly total = PALMS;
  private readonly account = computed(() => this.auth.user()?.id ?? null);
  /** The ticks on this house day: what this phone keeps, read again when the day or the account changes. */
  protected readonly count = linkedSignal(() =>
    palmsKept(this.kept.read(this.account(), FOOD_PALMS), this.day()),
  );

  protected tap(palm: number): void {
    const count = palmsAfterTap(this.count(), palm);
    this.count.set(count);
    if (count === 0) this.kept.forget(this.account(), FOOD_PALMS);
    else this.kept.keep(this.account(), FOOD_PALMS, `${this.day()}|${count}`);
  }
}
