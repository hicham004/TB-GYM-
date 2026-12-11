import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  HouseProgramLevel,
  HouseProgramPlace,
  ProgramTemplateSummary,
  TrainingLoadRoundingMode,
} from '../../core/api/generated';
import { SheetForm } from '../../core/forms/sheet-form';
import { Button } from '../../ui/button';
import { Checkbox } from '../../ui/checkbox';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { Control, Field } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { ModalFooter } from '../../ui/modal-footer';
import { SegmentedControl, type SegmentOption } from '../../ui/segmented-control';
import { UiSelect, type SelectOption } from '../../ui/select';
import { HouseListingsApi } from './house-listings-api';
import {
  isLaterBlock,
  LISTING_LIMITS,
  listingTerms,
  offerableTemplates,
  offerRefusal,
  offerRequest,
  roundingHint,
  startWarning,
  termsErrors,
  weeksWords,
  type HouseListing,
  type ListingErrors,
  type ListingTerms,
} from './house-listings.models';
import { unitLabel } from './training-program.models';

/** A box's value from its stored term, kept as typed until that stored term itself changes. */
function kept<T>(stored: () => T) {
  return linkedSignal<T, T>({
    source: stored,
    computation: (value, previous) =>
      previous && Object.is(previous.source, value) ? previous.value : value,
  });
}

/** A segmented choice's value for "Not set", which the request sends as null. */
const NOT_SET = '';

/**
 * Offering a published program to TB Gym's trainees, or changing its terms (TRN-034, notes plan N9c4): whom
 * it suits, the six facts of trainee plan CX19 (a promise, the level and place the first run's match reads,
 * minutes a session, Start here and the order trainees read), what trainees read about it (trainee plan CX20b9,
 * TRN-042), its run and block, and how its loads round. A listing that exists, withdrawn too, sends its version;
 * a new one sends none, and an existing one says under its name when the shortest Pro option leaves few days to
 * start it, without holding Save back. The server checks every term again and its words go under their field.
 */
@Component({
  selector: 'app-house-listing-sheet',
  imports: [
    Button,
    Checkbox,
    Control,
    Field,
    FormSummary,
    ModalFooter,
    SegmentedControl,
    UiDisclosure,
    UiDisclosureContent,
    UiSelect,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      <p class="copy-note" i18n>
        A trainee’s copy shows every week, even weeks not shared with clients.
      </p>

      @if (fixedTemplate(); as program) {
        <p class="program-line">
          <bdi dir="auto">{{ program.name }}</bdi>
          @if (programFacts(); as facts) {
            &ngsp;<span class="facts">{{ facts }}</span>
          }
        </p>
        @if (daysWarning(); as warning) {
          <p class="warning" data-start-warning>{{ warning }}</p>
        }
      } @else {
        <app-select
          [label]="programLabel"
          [placeholder]="programPlaceholder"
          [options]="programOptions()"
          [value]="chosen()"
          [errors]="shows('templateId') ? errors()['templateId'] : null"
          (valueChange)="choose($event)"
          (touched)="attempt.touch('templateId')"
        />
      }

      <app-field
        [label]="suitsLabel"
        [help]="suitsHelp"
        [errors]="shows('suits') ? errors()['suits'] : null"
      >
        <input
          appControl
          name="suits"
          type="text"
          autocomplete="off"
          dir="auto"
          [attr.maxlength]="limits.suits"
          [value]="prefill().suits"
          (input)="setSuits($any($event.target).value)"
          (blur)="attempt.touch('suits')"
        />
      </app-field>

      <app-field
        [label]="promiseLabel"
        [help]="promiseHelp"
        [errors]="shows('promise') ? errors()['promise'] : null"
      >
        <input
          appControl
          name="promise"
          type="text"
          autocomplete="off"
          dir="auto"
          [attr.maxlength]="limits.promise"
          [value]="prefill().promise"
          (input)="setPromise($any($event.target).value)"
          (blur)="attempt.touch('promise')"
        />
      </app-field>

      <app-field [label]="aboutLabel" [errors]="shows('about') ? errors()['about'] : null">
        <textarea
          appControl
          class="about"
          name="about"
          rows="4"
          autocomplete="off"
          dir="auto"
          [attr.maxlength]="limits.about"
          [value]="prefill().about"
          (input)="setAbout($any($event.target).value)"
          (blur)="attempt.touch('about')"
        ></textarea>
      </app-field>

      <div class="choice">
        <app-segmented-control
          [label]="levelLabel"
          [options]="levelOptions"
          [selected]="level() ?? notSet"
          (selectedChange)="setLevel($any($event))"
        />
        <p class="help" i18n>
          The first questions match people to a program by its level and where it is done. With
          either not set, it is left out of the match.
        </p>
      </div>

      <app-segmented-control
        [label]="placeLabel"
        [options]="placeOptions"
        [selected]="place() ?? notSet"
        (selectedChange)="setWhere($any($event))"
      />

      <app-field
        [label]="minutesLabel"
        [help]="minutesHelp"
        [errors]="shows('minutesPerSession') ? errors()['minutesPerSession'] : null"
      >
        <input
          appControl
          name="minutesPerSession"
          type="number"
          inputmode="numeric"
          [attr.min]="limits.minMinutes"
          [attr.max]="limits.maxMinutes"
          step="1"
          [value]="prefill().minutesPerSession ?? ''"
          (input)="setMinutes($any($event.target).valueAsNumber)"
          (blur)="attempt.touch('minutesPerSession')"
        />
      </app-field>

      <div class="choice">
        <app-checkbox [label]="startHereLabel">
          <input
            type="checkbox"
            appControl
            name="startsHere"
            [checked]="startsHere()"
            [markInvalid]="shows('startsHere')"
            [aria-describedby]="shows('startsHere') ? startHereReasonId : startHereHelpId"
            (change)="setStartsHere($any($event.target).checked)"
          />
        </app-checkbox>
        @if (shows('startsHere')) {
          <p class="refused" [id]="startHereReasonId">{{ errors()['startsHere']?.[0] }}</p>
        } @else {
          <p class="help" [id]="startHereHelpId" i18n>
            One a place, for people new to the gym, with weights picked by feel. Trainees start it
            free on any plan and do each session as a workout of their own, with its sets and reps
            shown as a guide.
          </p>
        }
      </div>

      @if (!laterBlock()) {
        <app-field
          [label]="orderLabel"
          [help]="orderHelp"
          [errors]="shows('shelfOrder') ? errors()['shelfOrder'] : null"
        >
          <input
            appControl
            name="shelfOrder"
            type="number"
            inputmode="numeric"
            min="1"
            [attr.max]="limits.maxShelfOrder"
            step="1"
            [value]="prefill().shelfOrder ?? ''"
            (input)="setOrder($any($event.target).valueAsNumber)"
            (blur)="attempt.touch('shelfOrder')"
          />
        </app-field>
      }

      <app-field
        [label]="runLabel"
        [help]="runHelp"
        [errors]="shows('runName') ? errors()['runName'] : null"
      >
        <input
          appControl
          name="runName"
          type="text"
          autocomplete="off"
          dir="auto"
          [attr.maxlength]="limits.runName"
          [value]="prefill().runName"
          (input)="setRun($any($event.target).value)"
          (blur)="attempt.touch('runName')"
        />
      </app-field>

      <app-field
        [label]="blockLabel"
        [help]="blockHelp"
        [errors]="shows('runPosition') ? errors()['runPosition'] : null"
      >
        <input
          appControl
          name="runPosition"
          type="number"
          inputmode="numeric"
          min="1"
          [attr.max]="limits.maxRunPosition"
          step="1"
          [value]="prefill().runPosition ?? ''"
          (input)="setPlace($any($event.target).valueAsNumber)"
          (blur)="attempt.touch('runPosition')"
        />
      </app-field>

      <app-disclosure
        [label]="roundingLabel"
        [hint]="roundingSummary()"
        [open]="roundingOpen()"
        (openChange)="roundingOpen.set($event)"
      >
        <ng-template appDisclosureContent>
          <div class="rounding">
            <app-field
              [label]="incrementLabel"
              [help]="incrementHelp()"
              [errors]="shows('loadIncrement') ? errors()['loadIncrement'] : null"
            >
              <div class="value-unit">
                <input
                  appControl
                  name="loadIncrement"
                  type="number"
                  inputmode="decimal"
                  min="0.01"
                  [attr.max]="limits.maxIncrement"
                  step="0.25"
                  [value]="prefill().loadIncrement ?? ''"
                  (input)="setIncrement($any($event.target).valueAsNumber)"
                  (blur)="attempt.touch('loadIncrement')"
                />
                @if (unitWord(); as unit) {
                  <span class="unit">{{ unit }}</span>
                }
              </div>
            </app-field>
            <app-segmented-control
              [label]="directionLabel"
              [options]="roundingOptions"
              [selected]="rounding()"
              (selectedChange)="setRounding($any($event))"
            />
            @if (shows('loadRoundingMode')) {
              <p class="refused">{{ errors()['loadRoundingMode']?.[0] }}</p>
            }
          </div>
        </ng-template>
      </app-disclosure>

      <app-form-summary>
        @if (error(); as message) {
          {{ message }}
        } @else if (attempt.wasTried() && problemCount() > 0) {
          <ng-container i18n>Check the fields marked above.</ng-container>
        }
      </app-form-summary>
    </form>
    <ng-template appModalFooter>
      <button appButton type="button" variant="text" [disabled]="busy()" (click)="notNow()" i18n>
        Not now
      </button>
      <button appButton type="submit" [attr.form]="formId" [loading]="busy()">
        @if (busy()) {
          @if (offering()) {
            <ng-container i18n>Offering…</ng-container>
          } @else {
            <ng-container i18n>Saving…</ng-container>
          }
        } @else if (offering()) {
          <ng-container i18n>Offer to trainees</ng-container>
        } @else {
          <ng-container i18n>Save</ng-container>
        }
      </button>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }

    .body {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    p {
      color: var(--tb-ink);
      margin: 0;
      overflow-wrap: anywhere;
    }

    .copy-note {
      background: var(--tb-surface-2);
      border-radius: var(--tb-radius-control);
      padding: 0.75rem 0.875rem;
    }

    /* A note, never an error: the shortest Pro option leaves few days to start it (D2). */
    .warning {
      background: var(--tb-warning-soft);
      border-radius: var(--tb-radius-control);
      color: var(--tb-warning);
      font-size: 0.875rem;
      font-weight: 600;
      padding: 0.5rem 0.75rem;
    }

    /* Grows with its words where the browser can. */
    .about {
      field-sizing: content;
    }

    .choice {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
    }

    .help {
      color: var(--tb-muted);
      font-size: 0.875rem;
    }

    .program-line {
      display: flex;
      flex-wrap: wrap;
      font-weight: 600;
      gap: 0.25rem 0.75rem;
    }

    .facts {
      color: var(--tb-muted);
      font-weight: 400;
    }

    .rounding {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      padding-block-start: 0.5rem;
    }

    .value-unit {
      align-items: center;
      display: grid;
      gap: 0.5rem;
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .unit {
      color: var(--tb-muted);
      font-weight: 600;
    }

    .refused {
      color: var(--tb-danger);
      font-size: 0.875rem;
    }
  `,
})
export class HouseListingSheet extends SheetForm {
  private readonly api = inject(HouseListingsApi);

  /** The page's programs: the choice for a new offer, and the fixed one's name. */
  readonly templates = input.required<readonly ProgramTemplateSummary[]>();
  /** The house's listings as last read, so an existing one sends its version. */
  readonly listings = input.required<readonly HouseListing[]>();
  /** The program whose terms are changed or offered again; null to choose one. */
  readonly fixed = input<string | null>(null);
  /** The listing as saved, or null when the sheet was closed without saving. */
  readonly closed = output<HouseListing | null>();
  /** Whether the save is on its way, so the sheet is not closed under it and its answer is kept. */
  readonly busyChange = output<boolean>();
  /** The listing changed or went meanwhile: the section reads the list again. */
  readonly stale = output<void>();

  protected readonly limits = LISTING_LIMITS;
  protected readonly programLabel = $localize`Program`;
  protected readonly programPlaceholder = $localize`Choose a program…`;
  protected readonly suitsLabel = $localize`Whom it suits`;
  protected readonly suitsHelp = $localize`For example: Beginners who can train three days a week.`;
  protected readonly runLabel = $localize`Run (optional)`;
  protected readonly runHelp = $localize`Programs that follow each other share a run’s name.`;
  protected readonly blockLabel = $localize`Block number`;
  protected readonly blockHelp = $localize`Its place in the run: 1 for the first block. Empty for a program on its own.`;
  protected readonly promiseLabel = $localize`What it promises (optional)`;
  protected readonly promiseHelp = $localize`One line trainees read under the name, such as “Your first 3 weeks in a gym, two days a week.”`;
  protected readonly aboutLabel = $localize`What trainees read about it (optional)`;
  protected readonly levelLabel = $localize`Level`;
  protected readonly placeLabel = $localize`Where`;
  protected readonly notSet = NOT_SET;
  protected readonly levelOptions: SegmentOption[] = [
    { value: NOT_SET, label: $localize`Not set` },
    { value: 'NewToTheGym', label: $localize`New to the gym` },
    { value: 'UsedABarbell', label: $localize`Has used a barbell` },
  ];
  protected readonly placeOptions: SegmentOption[] = [
    { value: NOT_SET, label: $localize`Not set` },
    { value: 'Gym', label: $localize`A gym` },
    { value: 'Home', label: $localize`At home` },
  ];
  protected readonly minutesLabel = $localize`Minutes a session (optional)`;
  protected readonly minutesHelp = $localize`About how long one session takes, rests included, from 10 to 180.`;
  protected readonly startHereLabel = $localize`Start here: the first program someone new sees at this place`;
  protected readonly orderLabel = $localize`Order (optional)`;
  protected readonly orderHelp = $localize`Trainees see the Start here programs first, then 1, 2 and on; programs with no number come after.`;
  private static nextId = 0;
  private readonly ids = ++HouseListingSheet.nextId;
  protected readonly startHereHelpId = `house-listing-start-here-help-${this.ids}`;
  protected readonly startHereReasonId = `house-listing-start-here-reason-${this.ids}`;
  protected readonly roundingLabel = $localize`Rounding`;
  protected readonly incrementLabel = $localize`Round loads to`;
  protected readonly directionLabel = $localize`Round`;
  protected readonly roundingOptions: SegmentOption[] = [
    { value: 'Nearest', label: $localize`Nearest` },
    { value: 'Down', label: $localize`Down` },
    { value: 'Up', label: $localize`Up` },
  ];

  /** The program the terms are for: the fixed one, or the one chosen. */
  protected readonly chosen = linkedSignal(() => this.fixed() ?? '');
  protected readonly fixedTemplate = computed(() => {
    const fixed = this.fixed();
    if (!fixed) return null;
    return (
      this.templates().find((template) => template.id === fixed) ?? {
        id: fixed,
        name: this.listing()?.name ?? '',
      }
    );
  });
  /** Its listing, offered or withdrawn, as last read; null for a program never listed. */
  protected readonly listing = computed(
    () => this.listings().find((listing) => listing.templateId === this.chosen()) ?? null,
  );
  /** Offering it now (new, or withdrawn): the PUT offers it either way. */
  protected readonly offering = computed(() => !this.listing()?.isOffered);
  protected readonly programOptions = computed<SelectOption[]>(() => {
    const choices = offerableTemplates(this.templates(), this.listings());
    // The one chosen stays a choice when a read meanwhile finds it listed.
    const chosen = this.templates().find((template) => template.id === this.chosen());
    const all = chosen && !choices.includes(chosen) ? [chosen, ...choices] : choices;
    return all.map((template) => ({ value: template.id, label: template.name }));
  });
  protected readonly programFacts = computed(() => {
    const listing = this.listing();
    if (!listing || listing.weeks === null) return null;
    const weeks = weeksWords(listing.weeks);
    return listing.loadUnit ? `${weeks} · ${unitLabel(listing.loadUnit)}` : weeks;
  });
  /**
   * The row's warning when the shortest Pro option leaves few days to start it (D2, the lead's call L241), for a
   * program listed already, withdrawn too; a new offer is warned on its row once saved. Save goes through anyway.
   */
  protected readonly daysWarning = computed(() => {
    const listing = this.listing();
    return listing ? startWarning(listing) : null;
  });
  protected readonly unitWord = computed(() => {
    const unit = this.listing()?.loadUnit;
    return unit ? unitLabel(unit) : null;
  });
  protected readonly incrementHelp = computed(() =>
    this.unitWord()
      ? $localize`Every weight is rounded to a multiple of this.`
      : $localize`Every weight is rounded to a multiple of this, in the program’s own unit.`,
  );

  /** What the boxes start from: the listing's stored terms, or the defaults. */
  protected readonly prefill = computed(() => listingTerms(this.listing()));
  // Each keeps what was typed unless its stored term changed (a read after a conflict brings the new one).
  protected readonly suits = kept(() => this.prefill().suits);
  protected readonly runName = kept(() => this.prefill().runName);
  protected readonly runPosition = kept(() => this.prefill().runPosition);
  protected readonly increment = kept(() => this.prefill().loadIncrement);
  protected readonly rounding = kept<TrainingLoadRoundingMode>(
    () => this.prefill().loadRoundingMode,
  );
  protected readonly promise = kept(() => this.prefill().promise);
  protected readonly about = kept(() => this.prefill().about);
  protected readonly minutes = kept(() => this.prefill().minutesPerSession);
  protected readonly level = kept<HouseProgramLevel | null>(() => this.prefill().level);
  protected readonly place = kept<HouseProgramPlace | null>(() => this.prefill().place);
  protected readonly startsHere = kept(() => this.prefill().startsHere);
  protected readonly order = kept(() => this.prefill().shelfOrder);
  protected readonly roundingOpen = signal(false);
  /** The server's word on a field, shown under it until that field is changed. */
  private readonly refused = signal<Record<string, string[]>>({});

  private readonly terms = computed<ListingTerms>(() => ({
    suits: this.suits(),
    runName: this.runName(),
    runPosition: this.runPosition(),
    loadIncrement: this.increment(),
    loadRoundingMode: this.rounding(),
    promise: this.promise(),
    minutesPerSession: this.minutes(),
    level: this.level(),
    place: this.place(),
    startsHere: this.startsHere(),
    shelfOrder: this.order(),
    about: this.about(),
  }));
  /** A run's block 2 or more follows its first block: no order box. */
  protected readonly laterBlock = computed(() => isLaterBlock(this.terms()));
  protected readonly errors = computed<ListingErrors>(() => {
    const errors: Record<string, readonly string[]> = {
      ...this.refused(),
      ...termsErrors(this.terms()),
    };
    if (!this.fixed() && this.chosen() === '') {
      errors['templateId'] = [$localize`Choose the program to offer.`];
    }
    return errors;
  });
  protected readonly problemCount = computed(() => Object.keys(this.errors()).length);
  protected readonly roundingSummary = computed(() =>
    roundingHint(this.increment(), this.rounding(), this.listing()?.loadUnit ?? null),
  );

  constructor() {
    super();
    effect(() => this.busyChange.emit(this.busy()));
    effect(() => {
      const stored = this.prefill();
      const terms = this.terms();
      this.dirtyChange.emit(
        (!this.fixed() && this.chosen() !== '') ||
          terms.suits !== stored.suits ||
          terms.runName !== stored.runName ||
          terms.runPosition !== stored.runPosition ||
          terms.loadIncrement !== stored.loadIncrement ||
          terms.loadRoundingMode !== stored.loadRoundingMode ||
          terms.promise !== stored.promise ||
          terms.minutesPerSession !== stored.minutesPerSession ||
          terms.level !== stored.level ||
          terms.place !== stored.place ||
          terms.startsHere !== stored.startsHere ||
          terms.shelfOrder !== stored.shelfOrder ||
          terms.about !== stored.about,
      );
    });
  }

  protected override shows(field: string): boolean {
    return super.shows(field, this.errors()[field] ?? []);
  }

  protected choose(templateId: string): void {
    this.chosen.set(templateId);
    this.forget('templateId');
  }

  protected setSuits(value: string): void {
    this.suits.set(value);
    this.forget('suits');
  }

  protected setPromise(value: string): void {
    this.promise.set(value);
    this.forget('promise');
  }

  protected setAbout(value: string): void {
    this.about.set(value);
    this.forget('about');
  }

  protected setLevel(value: string): void {
    this.level.set(value === NOT_SET ? null : (value as HouseProgramLevel));
    this.forget('level');
    this.forget('startsHere');
  }

  protected setWhere(value: string): void {
    this.place.set(value === NOT_SET ? null : (value as HouseProgramPlace));
    this.forget('place');
    // Start here is taken a place at a time.
    this.forget('startsHere');
  }

  protected setMinutes(value: number): void {
    this.minutes.set(Number.isFinite(value) ? value : null);
    this.forget('minutesPerSession');
  }

  protected setStartsHere(checked: boolean): void {
    this.startsHere.set(checked);
    this.attempt.touch('startsHere');
    this.forget('startsHere');
  }

  protected setOrder(value: number): void {
    this.order.set(Number.isFinite(value) ? value : null);
    this.forget('shelfOrder');
  }

  protected setRun(value: string): void {
    this.runName.set(value);
    this.forget('runName');
    // A place taken in one run is free in another; a program in no run may start here.
    this.forget('runPosition');
    this.forget('startsHere');
    this.forget('shelfOrder');
  }

  protected setPlace(value: number): void {
    this.runPosition.set(Number.isFinite(value) ? value : null);
    this.forget('runPosition');
    this.forget('shelfOrder');
  }

  protected setIncrement(value: number): void {
    this.increment.set(Number.isFinite(value) ? value : null);
    this.forget('loadIncrement');
  }

  protected setRounding(mode: TrainingLoadRoundingMode): void {
    this.rounding.set(mode);
    this.forget('loadRoundingMode');
  }

  protected notNow(): void {
    if (!this.busy()) this.closed.emit(null);
  }

  private forget(field: string): void {
    if (!(field in this.refused())) return;
    this.refused.update((current) => {
      const rest = { ...current };
      delete rest[field];
      return rest;
    });
  }

  /** A box inside the folded rounding must be on screen to show its words and take focus. */
  private revealRounding(): void {
    const errors = this.errors();
    if (errors['loadIncrement'] || errors['loadRoundingMode']) this.roundingOpen.set(true);
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.attempt.attempt();
    if (this.problemCount() > 0) {
      this.revealRounding();
      this.refuse();
      return;
    }
    const templateId = this.chosen();
    const offering = this.offering();
    const request = offerRequest(this.terms(), this.listing()?.version ?? null);
    let saved: HouseListing | null = null;
    const sent = await this.send(
      async (owner) => {
        saved = await owner.wait(firstValueFrom(this.api.offer(templateId, request)));
      },
      (error) => {
        const refusal = offerRefusal(error, offering);
        if (refusal.stale) this.stale.emit();
        // A refused program goes under its select; with the program fixed there is none, so the summary says it,
        // as it does an order refused on a later block, whose box is hidden.
        if (
          refusal.field &&
          (refusal.field !== 'templateId' || !this.fixed()) &&
          (refusal.field !== 'shelfOrder' || !this.laterBlock())
        ) {
          this.refused.set({ [refusal.field]: [refusal.message] });
          this.revealRounding();
          return '';
        }
        return refusal.message;
      },
    );
    if (sent && saved) this.closed.emit(saved);
  }
}
