import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  LOCALE_ID,
  output,
  signal,
  untracked,
} from '@angular/core';
import { apiErrorMessage } from '../../core/api/api-error';
import type { AddFoodLogEntryRequest, FoodLogDayView } from '../../core/api/generated';
import { SheetForm } from '../../core/forms/sheet-form';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { EntryActions } from '../../ui/sheet-parts';
import { UiSelect } from '../../ui/select';
import { FoodApi } from './food-api';
import {
  amountLabel,
  amountProblems,
  caloriesProblems,
  type FoodDayChoice,
  type FoodPick,
  macroProblems,
  nameProblems,
  toFoodPick,
  typedNumber,
} from './food-page.models';

/** The add sheet's two ways: a food of TB Gym's list, or one typed. */
type AddWay = 'list' | 'typed';
/** The list's read: not asked yet, on its way, answered, or failed. */
type SearchState = 'idle' | 'searching' | 'done' | 'failed';

/** Search waits for the typing to rest, and starts at two letters (CX17b1 item 10). */
const SEARCH_AFTER_MS = 250;
const SEARCH_FROM = 2;

/**
 * Add food, in a sheet (the trainee fix plan's CX17b1, item 10): a food of TB Gym's list by name, with its amount in
 * the food's own unit, or a food typed with its calories (and on Pro and Max its protein, carbs and fat), on today or
 * an earlier day of the house's week. The entry's numbers come back from the server: nothing is worked out here. Add is
 * busy while it sends, and the same request sends the same idempotency key, so a double tap or a retry adds once.
 */
@Component({
  selector: 'app-food-add-sheet',
  imports: [Button, Control, EntryActions, Field, FormSummary, UiSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      @if (way() === 'list') {
        @if (picked(); as food) {
          <div class="picked" data-picked>
            <p class="picked-name">
              <bdi dir="auto">{{ food.name }}</bdi>
            </p>
            <p class="muted" data-picked-line>{{ food.line }}</p>
            <button appButton type="button" variant="link" (click)="unpick()" i18n>
              Choose another food
            </button>
          </div>
          <app-field
            [label]="amountLabelOf(food)"
            [errors]="shows('amount', amountIssues()) ? amountIssues() : null"
            density="touch"
          >
            <input
              appControl
              name="amount"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              [value]="amountText()"
              (input)="amountText.set($any($event.target).value)"
              (blur)="attempt.touch('amount')"
            />
          </app-field>
        } @else {
          <app-field [label]="searchLabel" density="touch">
            <input
              appControl
              name="query"
              type="search"
              autocomplete="off"
              enterkeyhint="search"
              dir="auto"
              [value]="query()"
              (input)="query.set($any($event.target).value)"
            />
          </app-field>
          <div class="results" aria-live="polite">
            @switch (searchState()) {
              @case ('searching') {
                <p class="muted" i18n>Searching…</p>
              }
              @case ('failed') {
                <p class="muted" data-search-failed i18n>
                  TB Gym’s foods couldn’t load. Type it yourself, or try again.
                </p>
              }
              @case ('done') {
                @if (results().length === 0) {
                  <p class="muted" data-no-match i18n>
                    No food of TB Gym’s matches that. Type it yourself.
                  </p>
                } @else {
                  <ul class="picks" data-results>
                    @for (food of results(); track food.versionId) {
                      <li>
                        <button type="button" class="pick" (click)="pick(food)">
                          <span class="pick-name"
                            ><bdi dir="auto">{{ food.name }}</bdi></span
                          >&ngsp;<span class="muted">{{ food.line }}</span>
                        </button>
                      </li>
                    }
                  </ul>
                }
              }
              @default {
                <p class="muted" data-search-hint i18n>Type two letters or more.</p>
              }
            }
          </div>
          <button
            appButton
            type="button"
            variant="outlined"
            size="touch"
            data-type-it
            (click)="typeIt()"
            i18n
          >
            Type it yourself
          </button>
        }
      } @else {
        @if (listOffered()) {
          <button
            appButton
            type="button"
            variant="link"
            class="back-to-list"
            data-back-to-list
            (click)="useList()"
            i18n
          >
            Search TB Gym’s foods
          </button>
        }
        <app-field
          [label]="nameLabel"
          [errors]="shows('name', nameIssues()) ? nameIssues() : null"
          density="touch"
        >
          <input
            appControl
            name="name"
            type="text"
            autocomplete="off"
            dir="auto"
            maxlength="200"
            [value]="name()"
            (input)="name.set($any($event.target).value)"
            (blur)="attempt.touch('name')"
          />
        </app-field>
        <app-field
          [label]="caloriesLabel"
          [errors]="shows('calories', caloriesIssues()) ? caloriesIssues() : null"
          density="touch"
        >
          <input
            appControl
            name="calories"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            [value]="caloriesText()"
            (input)="caloriesText.set($any($event.target).value)"
            (blur)="attempt.touch('calories')"
          />
        </app-field>
        @if (macrosShown()) {
          <fieldset class="macros" data-macros>
            <legend class="muted" i18n>
              Protein, carbs and fat are optional. Give all three, or leave them empty.
            </legend>
            <app-field
              [label]="proteinLabel"
              [errors]="shows('macros', macroIssues()) ? macroIssues() : null"
              density="touch"
            >
              <input
                appControl
                name="protein"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                [value]="proteinText()"
                (input)="proteinText.set($any($event.target).value)"
                (blur)="attempt.touch('macros')"
              />
            </app-field>
            <app-field [label]="carbsLabel" density="touch">
              <input
                appControl
                name="carbs"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                [value]="carbsText()"
                (input)="carbsText.set($any($event.target).value)"
                (blur)="attempt.touch('macros')"
              />
            </app-field>
            <app-field [label]="fatLabel" density="touch">
              <input
                appControl
                name="fat"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                [value]="fatText()"
                (input)="fatText.set($any($event.target).value)"
                (blur)="attempt.touch('macros')"
              />
            </app-field>
          </fieldset>
        }
      }

      @if (days().length > 1) {
        <app-select
          [label]="dayLabel"
          size="touch"
          [options]="days()"
          [value]="day()"
          (valueChange)="day.set($event)"
        />
      }

      <app-form-summary>
        @if (error(); as message) {
          {{ message }}
        } @else if (attempt.wasTried() && problems() > 0) {
          <ng-container i18n>Check the fields marked above.</ng-container>
        }
      </app-form-summary>
      <app-entry-actions
        [form]="formId"
        [saveLabel]="addLabel"
        [busyLabel]="addingLabel"
        [busy]="busy()"
        (notNow)="notNow.emit()"
      />
    </form>
  `,
  styles: `
    :host {
      display: block;
    }
    * {
      box-sizing: border-box;
      min-inline-size: 0;
    }
    .body {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    p {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .muted {
      color: var(--tb-muted);
      font-size: 0.875rem;
    }
    .picks {
      display: grid;
      gap: 0.25rem;
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .pick {
      background: var(--tb-surface-2);
      border: 1px solid var(--tb-line);
      border-radius: var(--tb-radius-control);
      color: var(--tb-ink);
      cursor: pointer;
      display: grid;
      font: inherit;
      gap: 0.125rem;
      inline-size: 100%;
      min-block-size: 3rem;
      padding: 0.625rem 0.875rem;
      text-align: start;
    }
    .pick:hover {
      border-color: var(--tb-ink);
    }
    .pick:focus-visible {
      outline: 2px solid var(--tb-focus, var(--tb-accent));
      outline-offset: 2px;
    }
    .pick-name,
    .picked-name {
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .picked {
      background: var(--tb-surface-2);
      border-radius: var(--tb-radius-control);
      display: grid;
      gap: 0.25rem;
      justify-items: start;
      padding: 0.75rem 0.875rem;
    }
    .back-to-list {
      align-self: flex-start;
    }
    .macros {
      border: 0;
      display: grid;
      gap: 0.75rem;
      margin: 0;
      padding: 0;
    }
    .macros legend {
      margin-block-end: 0.5rem;
      padding: 0;
    }
    .results:empty {
      display: none;
    }
  `,
})
export class FoodAddSheet extends SheetForm {
  private readonly api = inject(FoodApi);
  private readonly locale = inject(LOCALE_ID);

  /** The house's today, and the days of its week the sheet may log on (today first). */
  readonly days = input.required<readonly FoodDayChoice[]>();
  /** The reader's plan holds protein, carbs and fat (Pro and Max). */
  readonly macrosShown = input(false);
  /** The day as it now reads, once an item was added. */
  readonly added = output<{ readonly view: FoodLogDayView; readonly date: string }>();
  /** The server refused for a reason the day explains: the page reads it again. */
  readonly stale = output<void>();
  readonly notNow = output<void>();

  protected readonly searchLabel = $localize`Search TB Gym’s foods`;
  protected readonly nameLabel = $localize`What you ate`;
  protected readonly caloriesLabel = $localize`Calories (kcal)`;
  protected readonly proteinLabel = $localize`Protein (g), optional`;
  protected readonly carbsLabel = $localize`Carbs (g), optional`;
  protected readonly fatLabel = $localize`Fat (g), optional`;
  protected readonly dayLabel = $localize`Day`;
  protected readonly addLabel = $localize`Add`;
  protected readonly addingLabel = $localize`Adding…`;

  protected readonly way = signal<AddWay>('list');
  /** TB Gym's list holds foods: unknown until its first read, and offered unless it answered none. */
  protected readonly listOffered = signal(true);
  protected readonly query = signal('');
  protected readonly searchState = signal<SearchState>('idle');
  protected readonly results = signal<readonly FoodPick[]>([]);
  protected readonly picked = signal<FoodPick | null>(null);
  protected readonly amountText = signal('');
  protected readonly name = signal('');
  protected readonly caloriesText = signal('');
  protected readonly proteinText = signal('');
  protected readonly carbsText = signal('');
  protected readonly fatText = signal('');
  protected readonly day = linkedSignal(() => this.days()[0]?.value ?? '');

  protected readonly amountIssues = computed(() => amountProblems(typedNumber(this.amountText())));
  protected readonly nameIssues = computed(() => nameProblems(this.name()));
  protected readonly caloriesIssues = computed(() =>
    caloriesProblems(typedNumber(this.caloriesText())),
  );
  protected readonly macroIssues = computed(() =>
    this.macrosShown()
      ? macroProblems([
          typedNumber(this.proteinText()),
          typedNumber(this.carbsText()),
          typedNumber(this.fatText()),
        ])
      : [],
  );
  protected readonly problems = computed(() =>
    this.way() === 'list'
      ? this.picked() === null
        ? 1
        : this.amountIssues().length
      : this.nameIssues().length + this.caloriesIssues().length + this.macroIssues().length,
  );

  /** The idempotency key and the request it was made for: the same request sends the same key. */
  private keyed: { readonly body: string; readonly key: string } | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private searchAsked = 0;

  constructor() {
    super();
    // Whether TB Gym's list holds any food: none, and the sheet offers a typed food alone (item 1).
    void this.api
      .foods('', 1)
      .then((page) => {
        if (Number(page.total) === 0) {
          this.listOffered.set(false);
          if (this.untouchedList()) this.way.set('typed');
        }
      })
      .catch(() => undefined);
    effect(() => {
      const query = this.query().trim();
      untracked(() => this.search(query));
    });
    effect(() => {
      const dirty =
        this.query().trim() !== '' ||
        this.picked() !== null ||
        this.amountText().trim() !== '' ||
        this.name().trim() !== '' ||
        this.caloriesText().trim() !== '' ||
        this.proteinText().trim() !== '' ||
        this.carbsText().trim() !== '' ||
        this.fatText().trim() !== '';
      untracked(() => this.dirtyChange.emit(dirty));
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    });
  }

  protected amountLabelOf(food: FoodPick): string {
    return amountLabel(food.unit);
  }

  protected pick(food: FoodPick): void {
    this.picked.set(food);
    this.error.set(null);
    this.reveal('input[name="amount"]');
  }

  protected unpick(): void {
    this.picked.set(null);
    this.amountText.set('');
    this.error.set(null);
  }

  protected typeIt(): void {
    this.way.set('typed');
    this.error.set(null);
    if (this.name().trim() === '' && this.query().trim() !== '') this.name.set(this.query().trim());
  }

  protected useList(): void {
    this.way.set('list');
    this.error.set(null);
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    if (this.way() === 'list' && this.picked() === null) {
      // Nothing to mark: the summary says what is missing, and takes focus.
      this.error.set($localize`Choose a food from the list, or type it yourself.`);
      this.focusSummary();
      return;
    }
    if (this.problems() > 0) {
      this.refuse();
      return;
    }
    const request = this.request();
    const date = this.day();
    let answer: FoodLogDayView | null = null;
    const sent = await this.send(
      async (owner) => {
        answer = await owner.wait(this.api.add(request));
      },
      (error) => this.refusal(error),
    );
    if (sent && answer !== null) {
      this.keyed = null;
      this.added.emit({ view: answer, date });
    }
  }

  /** The request as typed, with the key made for it: a new key only when the request changes. */
  private request(): AddFoodLogEntryRequest {
    const date = this.day();
    const food = this.picked();
    const body =
      this.way() === 'list' && food !== null
        ? { date, foodItemVersionId: food.versionId, amount: typedNumber(this.amountText()) }
        : this.typedBody(date);
    const signature = JSON.stringify(body);
    if (this.keyed?.body !== signature) {
      this.keyed = { body: signature, key: crypto.randomUUID() };
    }
    return { idempotencyKey: this.keyed.key, ...body };
  }

  private typedBody(date: string): Omit<AddFoodLogEntryRequest, 'idempotencyKey'> {
    const macros = this.macrosShown()
      ? [
          typedNumber(this.proteinText()),
          typedNumber(this.carbsText()),
          typedNumber(this.fatText()),
        ]
      : [null, null, null];
    const given = macros.every((value) => value !== null);
    return {
      date,
      name: this.name().trim(),
      calories: typedNumber(this.caloriesText()),
      ...(given
        ? { proteinGrams: macros[0], carbohydrateGrams: macros[1], fatGrams: macros[2] }
        : {}),
    };
  }

  /** CX17a's words; a conflict also has the page read the day again, and a changed food is searched again. */
  private refusal(error: unknown): string {
    if (error instanceof HttpErrorResponse && error.status === 409) {
      this.stale.emit();
      if ((error.error as { code?: string } | null)?.code === 'food_changed') {
        this.unpick();
        this.search(this.query().trim(), true);
      }
    }
    return apiErrorMessage(error, $localize`The food couldn’t be added. Please try again.`);
  }

  private untouchedList(): boolean {
    return this.query().trim() === '' && this.picked() === null;
  }

  private search(query: string, now = false): void {
    if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    this.searchTimer = null;
    const asked = ++this.searchAsked;
    if (query.length < SEARCH_FROM) {
      this.searchState.set('idle');
      this.results.set([]);
      return;
    }
    this.searchTimer = setTimeout(
      () => {
        this.searchTimer = null;
        this.searchState.set('searching');
        this.api
          .foods(query)
          .then((page) => {
            if (asked !== this.searchAsked) return;
            this.results.set(page.items.map((item) => toFoodPick(item, this.locale)));
            this.searchState.set('done');
          })
          .catch(() => {
            if (asked === this.searchAsked) this.searchState.set('failed');
          });
      },
      now ? 0 : SEARCH_AFTER_MS,
    );
  }
}
