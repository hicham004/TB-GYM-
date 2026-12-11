import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, ChangeDetectionStrategy, Component, input } from '@angular/core';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { Icon } from '../../ui/icon';
import { ExerciseDemo } from './exercise-demo';
import type { HouseSessionMove } from './house-session.models';

/**
 * A session's moves as TB Gym's program writes them (TRN-038, trainee fix plan CX11b1, a part of its own since
 * CX13c): each with its sets, reps, rest and weight from its guide, "could lift about", its note, last time, its
 * demo and how it is done; a move no longer in the library says so. The page before a session draws them as cards
 * under headings of the second level; the first run's reveal and a program's page (CX20b7) as plain rows under a
 * day's heading, where a move's name itself opens its demo and a move with none is a plain name.
 */
@Component({
  selector: 'app-house-session-moves',
  imports: [ExerciseDemo, Icon, NgTemplateOutlet, UiDisclosure, UiDisclosureContent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="moves" [class.plain]="plain()" role="list">
      @for (move of moves(); track move.key) {
        <li class="move" [class.panel]="!plain()" [class.out]="!move.inUse" data-move>
          @if (level() === 2) {
            <h2 class="name" dir="auto">{{ move.name }}</h2>
          } @else if (plain() && move.inUse && move.mediaAssetIds.length > 0) {
            <!-- The name opens its demo in a sheet. -->
            @if (level() === 4) {
              <h4 class="name">
                <ng-container *ngTemplateOutlet="demoName; context: { $implicit: move }" />
              </h4>
            } @else {
              <h3 class="name">
                <ng-container *ngTemplateOutlet="demoName; context: { $implicit: move }" />
              </h3>
            }
          } @else if (level() === 4) {
            <h4 class="name" dir="auto">{{ move.name }}</h4>
          } @else {
            <h3 class="name" dir="auto">{{ move.name }}</h3>
          }
          @if (!move.inUse) {
            <p class="muted" data-move-out i18n>
              Not in TB Gym’s exercise library now, so the workout leaves it out.
            </p>
          } @else {
            <p class="sets" data-sets>{{ move.sets }}</p>
            @if (move.couldLift; as could) {
              <p data-could-lift>{{ could }}</p>
            }
            @if (move.note; as note) {
              <p class="move-note" dir="auto" data-move-note>{{ note }}</p>
            }
            @if (move.lastTime; as last) {
              <p class="previous" data-last-time>
                <span>{{ last.day }}</span
                ><strong>{{ last.line }}</strong>
              </p>
            }
            @if ((!plain() && move.mediaAssetIds.length > 0) || move.instructions) {
              <div class="tools">
                @if (!plain()) {
                  <app-exercise-demo
                    touch
                    [assetIds]="move.mediaAssetIds"
                    [exerciseName]="move.name"
                  />
                }
                @if (move.instructions; as how) {
                  <app-disclosure class="how" label="How to do it" i18n-label>
                    <ng-template appDisclosureContent>
                      <p class="how-text" dir="auto">{{ how }}</p>
                    </ng-template>
                  </app-disclosure>
                }
              </div>
            }
          }
        </li>
      }
    </ol>

    <ng-template #demoName let-move>
      <app-exercise-demo touch inline [assetIds]="move.mediaAssetIds" [exerciseName]="move.name">
        <span class="demo-name" dir="auto">{{ move.name }}</span>
        <app-icon name="play" class="demo-icon" />
      </app-exercise-demo>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }

    * {
      box-sizing: border-box;
      min-inline-size: 0;
    }

    ol,
    p,
    h2,
    h3,
    h4 {
      margin: 0;
    }

    ol {
      list-style: none;
      padding: 0;
    }

    p {
      overflow-wrap: anywhere;
    }

    .moves {
      display: grid;
      gap: var(--space-12);
    }

    .move {
      display: grid;
      gap: var(--space-8);
      padding: 1rem 1.25rem;
    }

    .panel {
      background: var(--tb-surface);
      border: 1px solid var(--tb-line);
      border-radius: var(--tb-radius-card);
      box-shadow: var(--tb-shadow-card);
    }

    // Rows under a day's heading: a line between them, no card each.
    .plain {
      gap: 0;
    }

    .plain .move {
      border-block-end: 1px solid var(--tb-line);
      gap: var(--space-4);
      padding: var(--space-12) 0;
    }

    .plain .move:last-child {
      border-block-end: 0;
    }

    .name {
      font-size: 1.125rem;
      font-weight: 600;
      line-height: 1.25;
      overflow-wrap: anywhere;
    }

    .plain .name {
      font-size: 1rem;
    }

    // The name as its demo's button, in the name's own size and ink, the play mark after it.
    .name app-exercise-demo {
      display: flex;
      margin-inline-start: -0.375rem;
    }

    .demo-name {
      overflow-wrap: anywhere;
      text-decoration: underline;
      text-decoration-thickness: 1px;
      text-underline-offset: 0.2em;
    }

    .demo-icon {
      color: var(--tb-accent-ink);
      flex: none;
    }

    .move.out .name {
      color: var(--tb-muted);
    }

    .muted,
    .previous span {
      color: var(--tb-muted);
    }

    .sets {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }

    .move-note,
    .how-text {
      line-height: 1.55;
      white-space: pre-line;
    }

    // Last time as the player says it: the day, then the weight and reps.
    .previous {
      display: flex;
      flex-wrap: wrap;
      font-size: 0.9375rem;
      font-variant-numeric: tabular-nums;
      gap: 0 var(--space-8);
    }

    .tools {
      align-items: start;
      display: grid;
      gap: var(--space-4);
      justify-items: start;
    }

    .how {
      inline-size: 100%;
    }

    @media (forced-colors: active) {
      .panel {
        border: 1px solid CanvasText;
      }
    }
  `,
})
export class HouseSessionMoves {
  readonly moves = input.required<readonly HouseSessionMove[]>();
  /**
   * The moves' heading level: the second on the page before a session, the third under a day's heading on the first
   * run's reveal, the fourth under a day of "Week 1, in full" on a program's page (CX20b7).
   */
  readonly level = input<2 | 3 | 4>(2);
  /** Plain rows rather than cards, each name opening its demo (the first run's reveal). */
  readonly plain = input(false, { transform: booleanAttribute });
}
