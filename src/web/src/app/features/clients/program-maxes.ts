import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  LOCALE_ID,
  output,
  signal,
  untracked,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { TrainingMaxesView } from '../../core/api/generated';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { Skeleton } from '../../ui/skeleton';
import { ClientProgramApi } from './client-program-api';
import type { BlockCard } from './client-program.models';
import { maxCards } from './program-maxes.models';

/** A program's maxes read with the page's first drawing, for the version of the program they were read for. */
export interface FirstMaxes {
  readonly key: string;
  readonly view: TrainingMaxesView;
}

/** The key a program's maxes are read under: its id and its version. */
export function maxesKey(id: string, version: number): string {
  return `${id}:${version}`;
}

/**
 * The program's training maxes, at the top right of a client's Training (P2): each lift's number, where
 * it came from and when, and the way to change them for the coming weeks. A program keeps its own
 * maxes; changing one adds a new max beside the old, so the history stays (STR-002). The server says
 * which max is in use; this draws it. A program that works no weight out from a max shows nothing.
 */
@Component({
  selector: 'app-program-maxes',
  imports: [Button, Skeleton, UiDisclosure, UiDisclosureContent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The page lays itself out around this panel only while it has something to show.
  host: { '[attr.data-filled]': 'cards().length > 0 ? "" : null' },
  template: `
    @switch (state()) {
      @case ('loading') {
        <section class="panel" aria-busy="true">
          <app-skeleton [label]="loadingLabel" [lines]="3" />
        </section>
      }
      @case ('error') {
        <section class="panel">
          <div class="problem-row">
            <p role="alert" i18n>The training maxes could not be loaded.</p>
            <button appButton type="button" variant="outlined" (click)="load()" i18n>
              Try again
            </button>
          </div>
        </section>
      }
      @default {
        @if (cards().length > 0) {
          <section class="panel" aria-labelledby="maxes-title">
            <header class="head">
              <h2 id="maxes-title" i18n>Training maxes</h2>
              <!-- Training maxes on purpose (ADR 0036): a coach may type a true 1RM in them all the same (F3). -->
              <p class="span" dir="auto" i18n>
                What {{ block().name }} works its % sets out from. Type a true 1RM or a lighter
                training max, often about 90% of it.
              </p>
            </header>
            <ul class="lifts">
              @for (card of cards(); track card.exerciseId) {
                <li class="lift">
                  <div class="top">
                    <span class="name" dir="auto">{{ card.name }}</span>
                    <span class="value">{{ card.value }}</span>
                  </div>
                  <p class="source" dir="auto">{{ card.source }}</p>
                  @if (card.basis; as basis) {
                    <p class="detail" dir="auto">{{ basis }}</p>
                  }
                  @if (card.change; as change) {
                    <p class="detail" dir="auto">{{ change }}</p>
                  }
                  @if (card.appliesFrom; as applies) {
                    <p class="detail" dir="auto">{{ applies }}</p>
                  }
                  @if (card.earlier.length > 0) {
                    <app-disclosure
                      class="history"
                      label="Earlier maxes"
                      i18n-label
                      [count]="card.earlier.length"
                    >
                      <ng-template appDisclosureContent>
                        <ul>
                          @for (row of card.earlier; track row.id) {
                            <li>
                              <span class="past-value">{{ row.value }}</span>
                              <span class="past-words" dir="auto">{{ row.words }}</span>
                              <span class="past-reason" dir="auto">{{ row.reason }}</span>
                            </li>
                          }
                        </ul>
                      </ng-template>
                    </app-disclosure>
                  }
                </li>
              }
            </ul>
            <div class="foot">
              @if (block().terminal) {
                <p class="note" i18n>This program is over, so its maxes stay as they were.</p>
              } @else if (block().planClosed) {
                <!-- A closed plan (TRN-053, the lead's call L324): nothing more to work out for this block. -->
                <p class="note" i18n>Its plan isn’t running now, so its maxes stay as they were.</p>
              } @else if (!readOnly()) {
                <button appButton type="button" (click)="update.emit()" i18n>
                  Update maxes for the coming weeks
                </button>
              }
            </div>
          </section>
        }
      }
    }
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }

    .panel {
      background: var(--tb-surface);
      border: 1px solid var(--tb-line);
      border-radius: var(--tb-radius-card);
      box-shadow: var(--tb-shadow-card);
      min-inline-size: 0;
      padding: 1rem 1.25rem 1.25rem;
    }

    .head {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      margin-block-end: 0.5rem;
    }

    h2 {
      color: var(--tb-ink);
      font-size: 1rem;
      font-weight: 600;
      margin: 0;
    }

    p {
      color: var(--tb-ink);
      margin: 0;
      overflow-wrap: anywhere;
    }

    .span {
      color: var(--tb-muted);
      font-size: 0.8125rem;
    }

    .problem-row {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1rem;
    }

    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }

    .lift {
      border-block-start: 1px solid var(--tb-line);
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      padding-block: 0.75rem;
    }

    .top {
      align-items: baseline;
      display: flex;
      gap: 0.75rem;
      justify-content: space-between;
    }

    .name {
      color: var(--tb-ink);
      font-weight: 600;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }

    .value {
      color: var(--tb-ink);
      font-size: 1.25rem;
      font-variant-numeric: tabular-nums;
      font-weight: 700;
      white-space: nowrap;
    }

    .source,
    .detail {
      color: var(--tb-muted);
      font-size: 0.8125rem;
    }

    .history {
      margin-block-start: 0.25rem;
    }

    .history li {
      display: grid;
      gap: 0 0.75rem;
      grid-template-columns: auto minmax(0, 1fr);
      padding-block: 0.375rem;
    }

    .past-value {
      color: var(--tb-ink);
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }

    .past-words {
      color: var(--tb-muted);
      font-size: 0.8125rem;
    }

    .past-reason {
      color: var(--tb-muted);
      font-size: 0.8125rem;
      grid-column: 2;
    }

    .foot {
      border-block-start: 1px solid var(--tb-line);
      display: flex;
      padding-block-start: 0.875rem;
    }

    .foot button {
      flex: 1 1 auto;
    }

    .note {
      color: var(--tb-muted);
      font-size: 0.875rem;
    }
  `,
})
export class ProgramMaxes {
  private readonly programApi = inject(ClientProgramApi);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  /** The program in front of the coach; its id and version say when to read the maxes again. */
  readonly block = input.required<BlockCard>();
  readonly firstName = input.required<string>();
  /**
   * The maxes the page read before drawing itself, so it is laid out once, beside them or without them,
   * rather than moving when they arrive (audit UIQ-5). Used for the program version they were read for.
   */
  readonly firstRead = input<FirstMaxes | null>(null);
  /** A former client's record (ADR 0027, F10): the maxes read, with no way to change them. */
  readonly readOnly = input(false);
  /** The coach asked to change the maxes: the page opens the sheet, which shares its data. */
  readonly update = output<void>();

  protected readonly loadingLabel = $localize`Loading the training maxes…`;
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  private readonly view = signal<TrainingMaxesView | null>(null);

  protected readonly cards = computed(() => {
    const view = this.view();
    return view ? maxCards(view, this.firstName(), this.locale) : [];
  });

  private readonly key = computed(() => maxesKey(this.block().id, this.block().version));

  constructor() {
    effect(() => {
      this.scope.epoch();
      const id = this.block().id;
      const key = this.key();
      // Untracked: reading and setting the view here must not make this effect run again.
      untracked(() => {
        // Another program's maxes are not shown while this one's load.
        if (this.view()?.mesocycleId !== id) this.view.set(null);
        const first = this.firstRead();
        if (first !== null && first.key === key && this.view() === null) {
          this.view.set(first.view);
          this.state.set('ready');
          return;
        }
        void this.load();
      });
    });
  }

  protected load(): Promise<void> {
    const id = this.block().id;
    return this.scope.run('load', async (owner) => {
      if (this.view() === null) this.state.set('loading');
      try {
        this.view.set(await owner.wait(firstValueFrom(this.programApi.getTrainingMaxes(id))));
        this.state.set('ready');
      } catch {
        // A failed reread keeps what is on screen; a first read has nothing to show.
        if (owner.current) this.state.set(this.view() === null ? 'error' : 'ready');
      }
    });
  }
}
