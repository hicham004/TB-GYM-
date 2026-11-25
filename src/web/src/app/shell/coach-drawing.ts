import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { CoachDestinationKey } from './coach-navigation';

/** A place the phone dock draws: a destination of the coach's navigation, or the notifications' inbox. */
export type CoachDrawingKey = Exclude<CoachDestinationKey, 'overview'> | 'notifications';

/**
 * A place of the coach's phone dock and its More sheet, drawn in the client dock's hand (UI plan R9.3a,
 * §5 C0 "The places, drawn"; the frame docs/design/r9-coach-phone-dock.dc.html): the laptop dock's eight
 * drawings and the frame's bell. Pictures, not live data: plain parts take the label's colour and the
 * accent part reads --tb-accent, a mark on the night that is never text.
 */
@Component({
  selector: 'app-coach-drawing',
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" [attr.data-drawing]="drawing()">
      @switch (drawing()) {
        @case ('clients') {
          <circle cx="9" cy="7.6" r="3.4" fill="none" stroke="currentColor" stroke-width="2" />
          <path
            d="M2.8 19.6c.6-3.6 3.1-5.7 6.2-5.7s5.6 2.1 6.2 5.7"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
          <circle class="acc-fill" cx="17.3" cy="8.8" r="2.6" />
          <path
            class="acc-line"
            d="M17 13.9c2.4.3 3.9 2 4.4 4.7"
            fill="none"
            stroke-width="2"
            stroke-linecap="round"
          />
        }
        @case ('training') {
          <rect x="2.5" y="13" width="4" height="8" rx="1" fill="currentColor" />
          <rect x="7.75" y="9.5" width="4" height="11.5" rx="1" fill="currentColor" />
          <rect class="acc-fill" x="13" y="6" width="4" height="15" rx="1" />
          <rect
            x="18.9"
            y="12.2"
            width="2.9"
            height="8.1"
            rx="0.8"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
          />
        }
        @case ('nutrition') {
          <path
            d="M2.4 3.6v4.4a2 2 0 0 0 4 0V3.6M4.4 3.6v16.8"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <g fill="none" stroke-width="2.4" stroke-linecap="round" transform="rotate(-90 16 12)">
            <circle
              class="acc-line"
              cx="16"
              cy="12"
              r="6"
              stroke-dasharray="10.05 27.65"
              stroke-dashoffset="-1.89"
            />
            <circle
              cx="16"
              cy="12"
              r="6"
              stroke="currentColor"
              stroke-dasharray="11.1 26.6"
              stroke-dashoffset="-15.71"
            />
            <circle
              cx="16"
              cy="12"
              r="6"
              stroke="currentColor"
              stroke-opacity="0.45"
              stroke-dasharray="5.86 31.84"
              stroke-dashoffset="-30.58"
            />
          </g>
          <circle
            cx="16"
            cy="12"
            r="2.3"
            fill="none"
            stroke="currentColor"
            stroke-opacity="0.55"
            stroke-width="1.2"
          />
        }
        @case ('check-ins') {
          <rect
            x="4.5"
            y="4.2"
            width="15"
            height="16.8"
            rx="2.6"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          />
          <rect x="8.6" y="2.4" width="6.8" height="3.8" rx="1.3" fill="currentColor" />
          <path
            class="acc-line"
            d="M8.6 13.3l2.4 2.4 4.6-5.1"
            fill="none"
            stroke-width="2.3"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        }
        @case ('messages') {
          <path
            d="M6.6 4.4h10.8a3.4 3.4 0 0 1 3.4 3.4v5.4a3.4 3.4 0 0 1-3.4 3.4h-6.1l-4.5 3.6v-3.6h-.2a3.4 3.4 0 0 1-3.4-3.4V7.8a3.4 3.4 0 0 1 3.4-3.4z"
            fill="none"
            stroke="currentColor"
            stroke-width="2.1"
            stroke-linejoin="round"
          />
          <path
            class="acc-line"
            d="M8.2 10.5h5.6"
            fill="none"
            stroke-width="2.3"
            stroke-linecap="round"
          />
        }
        @case ('products') {
          <path
            d="M3.5 12.2V4.6a1.1 1.1 0 0 1 1.1-1.1h7.6l8.2 8.2a1.5 1.5 0 0 1 0 2.1l-6.6 6.6a1.5 1.5 0 0 1-2.1 0z"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linejoin="round"
          />
          <circle class="acc-fill" cx="8.3" cy="8.3" r="2" />
        }
        @case ('team') {
          <circle cx="5.6" cy="9.4" r="2.3" fill="none" stroke="currentColor" stroke-width="1.8" />
          <circle cx="18.4" cy="9.4" r="2.3" fill="none" stroke="currentColor" stroke-width="1.8" />
          <circle class="acc-fill" cx="12" cy="7.2" r="2.8" />
          <path
            d="M7.6 19.8c.6-3.1 2.3-4.8 4.4-4.8s3.8 1.7 4.4 4.8M2.4 18c.4-2.2 1.6-3.5 3.2-3.5M21.6 18c-.4-2.2-1.6-3.5-3.2-3.5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          />
        }
        @case ('settings') {
          <path
            d="M3.5 7h9M17.5 7h3M3.5 17h3M11.5 17h9"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
          <circle cx="15" cy="7" r="2.5" fill="none" stroke="currentColor" stroke-width="2" />
          <circle class="acc-fill" cx="9" cy="17" r="2.7" />
        }
        @case ('notifications') {
          <path
            d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.9"
            stroke-linejoin="round"
          />
          <path
            class="acc-line"
            d="M10 20.6a2.2 2.2 0 0 0 4 0"
            fill="none"
            stroke-width="2"
            stroke-linecap="round"
          />
        }
      }
    </svg>
  `,
  styles: `
    :host,
    svg {
      block-size: 24px;
      display: block;
      flex: none;
      inline-size: 24px;
    }

    .acc-fill {
      fill: var(--tb-accent);
    }

    .acc-line {
      stroke: var(--tb-accent);
    }

    @media (forced-colors: active) {
      .acc-fill {
        fill: currentColor;
      }

      .acc-line {
        stroke: currentColor;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachDrawing {
  readonly drawing = input.required<CoachDrawingKey>();
}
