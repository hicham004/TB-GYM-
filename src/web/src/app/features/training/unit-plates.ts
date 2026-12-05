import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { TrainingLoadUnit } from '../../core/api/generated/types.gen';

interface Plate {
  readonly unit: TrainingLoadUnit;
  readonly stamp: string;
}

/**
 * "kg or lb?" at the first weighted set (TRN-016, the coachless plan's CX01 and its default 11): two plates
 * seen face on, each a button named by its stamp, so the question reads as the gym's own plates rather than
 * a setting. A plate drawn here is an inline disc (rim, inner ring, hub) in the dialog's dark tokens with
 * the stamp as real text over it, so the stamp grows with the text; W11's coloured plates are drawn from
 * the side and share nothing with these. Closing the dialog (×, Escape) is the safe answer: nothing logged.
 */
@Component({
  selector: 'app-unit-plates',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="lead">{{ lead }}</p>
    <div class="plates">
      @for (plate of plates; track plate.unit) {
        <button
          type="button"
          class="plate"
          [attr.data-unit]="plate.unit"
          [attr.aria-pressed]="selected() === undefined ? null : selected() === plate.unit"
          (click)="answer.emit(plate.unit)"
        >
          <svg class="disc" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
            <circle class="rim" cx="50" cy="50" r="48" />
            <circle class="ring" cx="50" cy="50" r="39" />
            <circle class="hub" cx="50" cy="50" r="7" />
          </svg>
          <span class="stamp">{{ plate.stamp }}</span>
        </button>
      }
    </div>
    <p class="note">{{ note() }}</p>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
    }

    .lead,
    .note {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .lead {
      color: var(--tb-ink);
    }

    .note {
      color: var(--tb-muted);
      font-size: var(--text-compact-size);
      line-height: var(--text-compact-line-height);
    }

    // Side by side wherever two fit (a 320 px phone does); one under the other at 200% text. In rem, so a
    // plate and its stamp grow together.
    .plates {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      justify-content: center;
    }

    .plate {
      aspect-ratio: 1;
      background: none;
      border: 0;
      border-radius: 50%;
      color: var(--tb-ink);
      cursor: pointer;
      display: grid;
      font: inherit;
      inline-size: 7rem;
      padding: 0;
      place-items: center;
      position: relative;
    }

    .disc {
      block-size: 100%;
      inline-size: 100%;
      inset: 0;
      position: absolute;
    }

    .rim {
      fill: var(--tb-surface-2);
      stroke: var(--tb-line-strong);
      stroke-width: 3;
    }

    .ring {
      fill: none;
      stroke: var(--tb-line-strong);
      stroke-width: 1.5;
    }

    .hub {
      fill: var(--tb-surface);
      stroke: var(--tb-line-strong);
      stroke-width: 2;
    }

    // The stamp sits on the band above the hub, where a plate carries its weight.
    .stamp {
      font-size: 1.125rem;
      font-weight: 700;
      line-height: 1.2;
      position: relative;
      transform: translateY(-1.25rem);
      white-space: nowrap;
    }

    .plate:hover .rim,
    .plate:focus-visible .rim {
      stroke: var(--tb-accent-ink);
    }

    .plate:active .rim {
      fill: var(--tb-accent-soft);
    }

    // A sheet that marks the unit kept (Your answers, CX13b2): the plate picked has the accent's rim.
    .plate[aria-pressed='true'] .rim {
      fill: var(--tb-accent-soft);
      stroke: var(--tb-accent-ink);
      stroke-width: 5;
    }

    .plate[aria-pressed='true'] .stamp {
      color: var(--tb-accent-ink);
    }

    @media (forced-colors: active) {
      .plate[aria-pressed='true'] .rim {
        stroke: Highlight;
      }
    }
  `,
})
export class UnitPlates {
  /**
   * The unit marked as picked (`aria-pressed`) where a sheet holds the choice until its Save (Your answers, CX13b2);
   * left unset in the player, whose dialog closes on the tap.
   */
  readonly selected = input<TrainingLoadUnit | null | undefined>(undefined);
  /** The line under the plates. */
  readonly note = input($localize`Change it any time on Me.`);
  /** The unit picked; the player's dialog closes on it. */
  readonly answer = output<TrainingLoadUnit>();

  protected readonly lead = $localize`Pick what your gym’s plates say.`;
  protected readonly plates: readonly Plate[] = [
    { unit: 'Kilogram', stamp: $localize`20 kg` },
    { unit: 'Pound', stamp: $localize`45 lb` },
  ];
}
