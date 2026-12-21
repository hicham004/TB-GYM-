import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  LOCALE_ID,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import { mealPlansWithMaxLine } from '../../core/client-self/closed-words';
import { houseTierName } from '../../core/i18n/house-tier-names';
import type {
  ClientPersonalRecordsResult,
  FeatureAccessReason,
  MeasurementType,
  MeasurementUnit,
} from '../../core/api/generated';
import { AccountWeightLine } from '../../core/auth/account-weight-line';
import { AuthStore } from '../../core/auth/auth.store';
import {
  ClientSelfStore,
  voiceOf,
  type ClientVoice,
} from '../../core/client-self/client-self.store';
import { Motion, type Stop } from '../../core/motion/motion';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { drawProgress, fadeProgress } from './progress-moment';
import {
  mapProgressDashboard,
  offeredRanges,
  previewAssetIds,
  startWords,
  type ChartRange,
  type DashboardChange,
  type ProgressDashboard,
  weightChangeWords,
} from './progress-dashboard.models';
import { mapProgress, type ProgressViewModel } from './progress.models';
import { Button, IconButton } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { addDays, deviceToday } from '../../ui/calendar';
import { TrendChart } from '../../ui/trend-chart';
import { BarChart } from '../../ui/bar-chart';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { PhotoCompare } from '../../ui/photo-compare';
import { BeforeAfterButton } from '../share-cards/before-after-button';
import { recordListExercises } from '../training/record-marks';
import { recordsStartingLines } from '../training/starting-lines.models';
import { EntrySheets } from './entry-sheets';
import { LiftHistoryApi } from './lift-history-api';
import { sectionClosedWords } from './section-closed-words';
import { dayWords, weighInRows, type Audience } from './progress-entries.models';
import { bodyweightShown, measurementShown, tenthsChange } from '../../core/units/body-units';

@Component({
  selector: 'app-progress-dashboard',
  imports: [
    BeforeAfterButton,
    Button,
    IconButton,
    Icon,
    DatePipe,
    EntrySheets,
    NgTemplateOutlet,
    RouterLink,
    TrendChart,
    BarChart,
    PhotoCompare,
    UiDisclosure,
    UiDisclosureContent,
  ],
  templateUrl: './progress-dashboard.html',
  styleUrls: ['./progress-dashboard.scss', './start-lines.scss', './progress-house.scss'],
})
export class ProgressDashboardView {
  readonly clientId = input<string | null>(null);
  /** The client's first name, for the coach's sentences ("Maya has no weigh-ins in this period"). */
  readonly clientName = input<string | null>(null);
  /** A former client's record (ADR 0027): read, never changed, so the start offers no correction. */
  readonly readOnly = input(false);
  private readonly api = inject(ApiClient);
  private readonly auth = inject(AuthStore);
  private readonly weightLine = inject(AccountWeightLine);
  private readonly csrf = inject(CsrfService);
  private readonly locale = inject(LOCALE_ID);
  private readonly tenants = inject(TenantStore);
  private readonly self = inject(ClientSelfStore);
  /** Every lift's records at once (CX37b), kept out of `ApiClient` and the first download. */
  private readonly lifts = inject(LiftHistoryApi);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly motion = inject(Motion);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private loadedKey: string | null = null;
  private loadGeneration = 0;
  /** The page has drawn itself once (W13); later reads fade the charts in instead. */
  private drawn = false;
  private stopDraw: Stop | null = null;
  private destroyed = false;

  /** Free's name in the reach line (Q3, trainee plan CX03a), from the one source. */
  protected readonly freeName = houseTierName('Free');
  protected readonly dashboard = signal<ProgressDashboard | null>(null);
  protected readonly progress = signal<ProgressViewModel | null>(null);
  protected readonly personalRecords = signal<ClientPersonalRecordsResult | null>(null);
  /** The records list as drawn (T12b): each exercise once, with its PR, heaviest weight and most reps. */
  protected readonly recordExercises = computed(() => {
    const result = this.personalRecords();
    return result?.isAllowed ? recordListExercises(result.items, this.today(), this.locale) : [];
  });
  /**
   * "Your starting line" in TB Gym's own space (CX42c): while every set behind the list is one workout's
   * (`startingLineOnly`, CX42a), its first sets are the numbers to beat, never records. Null otherwise.
   */
  protected readonly startingLine = computed(() => {
    const result = this.personalRecords();
    return this.house() && result?.isAllowed && result.startingLineOnly && result.items.length
      ? recordsStartingLines(result.items, this.today(), this.locale)
      : null;
  });
  /**
   * How many lifts the records list leaves out (`moreExercises`, L377), which the person's own Progress in TB Gym's own
   * space offers to show (CX37b, L382); none anywhere else. A list read before the count was sent says none.
   */
  protected readonly moreLifts = computed(() => {
    const result = this.personalRecords();
    return this.house() && result?.isAllowed ? Number(result.moreExercises ?? 0) || 0 : 0;
  });
  /** "Show all 13 lifts": the lifts listed and those left out. */
  protected readonly allLiftsCount = computed(
    () =>
      new Set((this.personalRecords()?.items ?? []).map((item) => item.exerciseId)).size +
      this.moreLifts(),
  );
  /** The person asked for every lift: the next reads of the page (a range tap, a weigh-in) keep every lift. */
  private readonly allLifts = signal(false);
  protected readonly allLiftsReading = signal(false);
  /** The last "Show all" could not be read: said under the button, which stays. */
  protected readonly allLiftsFailed = signal(false);
  /** The ⓘ beside "Personal records" is open: what a record is (T12b). */
  protected readonly aboutRecords = signal(false);
  protected readonly aboutRecordsLabel = $localize`What a personal record is`;
  protected readonly range = signal<ChartRange>('12w');
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The read has answered, so what sits below can be drawn without being pushed down (audit UIQ-5). */
  private readonly settled = computed(
    () => !this.loading() && (this.dashboard() !== null || this.error() !== null),
  );
  /** Says each time a read has answered, for a page that draws something below the charts. */
  readonly answered = output<void>();
  protected readonly coachMode = computed(() => this.clientId() !== null);
  /**
   * The person's own Progress in TB Gym's own space (the open membership's `isHouse`: a trainee on Free, Pro or Max,
   * or a client the house invited), which reads its lifts first (trainee fix plan CX42c, L100). Known before the page
   * draws, so the order never jumps. A coach's client's own Progress and every coach's read keep today's page.
   */
  protected readonly house = computed(
    () => !this.coachMode() && this.tenants.selectedMembership()?.isHouse === true,
  );
  /**
   * The ranges the switch offers: on Free, only those its reach covers, and no switch with fewer than two
   * (trainee fix plan T6, V9). A coach's read has no reach.
   */
  protected readonly ranges = computed(() =>
    offeredRanges(this.coachMode() ? null : (this.dashboard()?.reach ?? null)),
  );
  /** Who reads the client's own dashboard, asked on arrival (T3); a coach's never asks. */
  private readonly voice = signal<ClientVoice>('unknown');
  /** The client logging their own weight; a coach records through the entries page. */
  protected readonly audience = computed<Audience>(() => ({
    coach: this.coachMode(),
    firstName: this.clientName(),
    locale: this.locale,
    voice: this.voice(),
  }));
  protected readonly startUnit = this.auth.weightUnit;
  /** Today in the coaching space: the dashboard's window ends the day after it. */
  protected readonly today = computed(() => {
    const view = this.dashboard();
    return view ? addDays(view.toExclusive, -1) : deviceToday();
  });
  protected readonly weights = computed(() => weighInRows(this.progress(), this.audience()));
  /** "78.0": a body weight as every screen shows it, to one decimal (CX45b2); nothing for none. */
  protected shown(value: number | null): string {
    return value === null ? '' : bodyweightShown(value, this.locale);
  }
  /** "Wed 2 Dec", with the year for another year: a day as Your entries writes it. */
  protected day(date: string): string {
    return dayWords(date, this.today(), this.locale);
  }
  /** The change beside the weight, in weekly means as "Since start" is (critique B16). */
  protected readonly weightChange = computed(() => {
    const view = this.dashboard();
    return view
      ? weightChangeWords(view.bodyweight.weeklyChange, view.displayUnit, this.locale)
      : null;
  });
  /**
   * The card shows that change beside its figure (not in All, nor while the range's weigh-ins sit in one week), so
   * the chart's readings show none of their own: one change on the card, for every reader (CX42d, PRG-005, L102).
   */
  protected readonly changeBeside = computed(
    () => this.range() !== 'all' && this.weightChange() !== null,
  );
  /**
   * Hide my weight line (CX42d, PRG-016): the person's own Progress in TB Gym's own space alone, read from the account
   * in the session so a hidden line never flashes. A coach's client's own Progress and every coach's read show no switch.
   */
  protected readonly weightHidden = computed(() => this.house() && this.weightLine.hidden());
  protected readonly weightLineSaving = signal(false);
  /** The last Hide or Show did not save: the card is as it was, and says so under the button. */
  protected readonly weightLineFailed = signal(false);
  /** Where the client started and the change since, for their coach only (critique B6). */
  protected readonly start = computed(() => {
    const view = this.dashboard();
    return view && this.coachMode()
      ? startWords(view.bodyweight.start, view.displayUnit, this.locale)
      : null;
  });
  /** The start Correct start changes: the profile read's own, while it can still be changed. */
  protected readonly correctable = computed(() =>
    this.readOnly() ? null : (this.dashboard()?.bodyweight.start?.current ?? null),
  );
  protected readonly who = computed(() => this.clientName() ?? $localize`This client`);
  /** Only exact asset ids returned by the batch are eligible to bind protected image paths. */
  protected readonly grantedPreviewIds = signal<ReadonlySet<string>>(new Set());
  protected readonly chartPoints = computed(() =>
    (this.progress()?.days ?? []).map((day) => ({
      date: day.date,
      value: day.displayValue,
      estimate: day.trendEstimate,
    })),
  );
  protected readonly chartWeeks = computed(() =>
    (this.progress()?.weeks ?? []).map((week) => ({
      from: week.weekStart,
      toExclusive: week.weekEndExclusive,
      mean: week.displayMean,
      observedDays: week.observedDayCount,
    })),
  );
  protected readonly entries = computed(() =>
    (this.progress()?.days ?? []).filter((day) => day.observation !== null).reverse(),
  );
  protected readonly photoPair = computed(() => {
    const granted = this.grantedPreviewIds();
    for (const pose of this.dashboard()?.photos.poses ?? []) {
      const photos = pose.photos.filter(
        (photo) => photo.thumbnailUrl && granted.has(photo.mediaAssetId),
      );
      // The server sends a pose's previews oldest first: the first is the before.
      if (photos.length >= 2) return { before: photos[0], after: photos.at(-1)! };
    }
    return null;
  });
  /** A client with photos of one pose on two days can share a before-and-after of them (R6.1b). */
  protected readonly canMakeBeforeAfter = computed(
    () =>
      !this.coachMode() &&
      (this.dashboard()?.photos.poses ?? []).some((pose) => pose.photos.length >= 2),
  );
  /**
   * Your workouts is drawn only once it holds a count (CX42c): a workout finished in the period, or a program's
   * sessions. With Training closed it is not drawn; Your lifts says why.
   */
  protected readonly workoutsShown = computed(() => {
    const training = this.dashboard()?.training;
    const counts = training?.available ? training.context : null;
    if (!counts) return false;
    if (counts.ownWorkoutsCounted && counts.windowScheduledSessionCount === 0) {
      return counts.windowOwnCompletedWorkoutCount > 0;
    }
    return (
      counts.windowScheduledSessionCount > 0 ||
      counts.windowCompletedWorkoutCount > 0 ||
      counts.windowOwnCompletedWorkoutCount > 0
    );
  });
  protected readonly trainingBars = computed(() => {
    const training = this.dashboard()?.training.context;
    return training
      ? [
          {
            label: $localize`Last ${training.recentDayCount} days`,
            value: training.recentCompletedWorkoutCount,
            total: training.recentScheduledSessionCount,
          },
          {
            label: $localize`This period`,
            value: training.windowCompletedWorkoutCount,
            total: training.windowScheduledSessionCount,
          },
        ]
      : [];
  });

  protected measurementLabel(type: MeasurementType): string {
    return type === 'BodyFatPercentage' ? $localize`Body fat` : type;
  }

  /** "80.0": a girth or a body fat to one decimal, for every reader (CX42d, PRG-009). */
  protected girth(value: number): string {
    return measurementShown(value, this.locale);
  }

  /** "cm", "in" or "%": a measurement's unit as the list writes it. */
  protected girthUnit(unit: MeasurementUnit): string {
    return unit === 'Percent' ? '%' : unit === 'Inch' ? 'in' : 'cm';
  }

  /**
   * "+0.3 cm" or "−1.0 cm": the change between the two values as shown, so the numbers on the line add up, in the
   * measurement's unit and signed as the weight chart's change is (review fix plan F2).
   */
  protected girthChange(change: DashboardChange, unit: MeasurementUnit): string {
    const delta = tenthsChange(change.fromValue, change.toValue);
    const sign = delta > 0 ? '+' : delta < 0 ? '−' : '';
    return `${sign}${measurementShown(Math.abs(delta), this.locale)} ${this.girthUnit(unit)}`;
  }

  /**
   * Hides or shows the weight line (CX42d). It is saved on the account first, and the card changes once the account
   * answers; then its heading takes focus, since the button pressed is gone. A failed save leaves the card as it was.
   */
  protected async setWeightLine(hidden: boolean): Promise<void> {
    if (this.weightLineSaving()) return;
    this.weightLineSaving.set(true);
    this.weightLineFailed.set(false);
    let saved = false;
    try {
      await this.weightLine.save(hidden);
      saved = true;
    } catch {
      if (!this.destroyed) this.weightLineFailed.set(true);
    } finally {
      if (!this.destroyed) this.weightLineSaving.set(false);
    }
    if (!saved || this.destroyed) return;
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>('#weight-heading')?.focus(),
      { injector: this.injector },
    );
  }

  constructor() {
    effect(() => {
      if (this.settled()) untracked(() => this.answered.emit());
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stopDraw?.();
    });
    this.scope.onReset(() => this.resetTenantState());
    effect(() => {
      this.scope.epoch();
      const tenantId = this.tenants.selectedTenantId();
      const clientId = this.clientId();
      const key = tenantId ? `${tenantId}:${clientId ?? 'me'}` : null;
      if (key === this.loadedKey) {
        return;
      }

      this.loadedKey = key;
      ++this.loadGeneration;
      this.forgetDraw();
      this.dashboard.set(null);
      this.progress.set(null);
      this.personalRecords.set(null);
      this.range.set('12w');
      this.grantedPreviewIds.set(new Set());
      this.error.set(null);
      this.loading.set(false);
      this.voice.set('unknown');
      this.weightLineFailed.set(false);
      this.forgetAllLifts();
      if (key !== null) {
        // Asked here, not in load(), so a range tap or a logged weight never asks again.
        if (clientId === null) void this.readVoice();
        void this.load();
      }
    });
  }

  private readVoice(): Promise<void> {
    return this.scope.run('voice', async (owner) => {
      this.voice.set(voiceOf(await owner.wait(this.self.refresh())));
    });
  }

  protected changeRange(value: ChartRange): void {
    if (this.range() === value) return;
    this.range.set(value);
    void this.load();
  }

  /** A weight was logged, corrected or found stale: read the numbers again. */
  protected reload(): void {
    void this.load();
  }

  /**
   * Why a cross-domain section could not be shown. The dashboard says this out loud rather than
   * rendering an empty panel (`sectionClosedWords`, which a lift's page shares).
   */
  protected unavailableReason(reason: FeatureAccessReason): string {
    return sectionClosedWords(reason);
  }

  /**
   * The nutrition card for a trainee: their plan never holds meal plans, whatever ended, so the card is "Meal plans"
   * and says where they come from (CX03b, M5). Only a block of the whole platform keeps the plain card and sentence;
   * everyone else reads the shared ones.
   */
  protected mealPlansWithMax(nutrition: {
    available: boolean;
    reason: FeatureAccessReason;
  }): boolean {
    return (
      this.voice() === 'trainee' && !nutrition.available && nutrition.reason !== 'PlatformBlocked'
    );
  }

  protected readonly mealPlansLine = mealPlansWithMaxLine();

  protected retry(): void {
    void this.load();
  }

  /**
   * Every lift, read once (`?all=true`, CX37b, L382): the list draws them all and the button goes. The focus goes to the
   * first lift it adds, since the button pressed is gone.
   */
  protected async showAllLifts(): Promise<void> {
    if (this.allLiftsReading() || !this.house()) return;
    const shown = new Set((this.personalRecords()?.items ?? []).map((item) => item.exerciseId));
    return this.scope.run('allLifts', async (owner) => {
      this.allLiftsReading.set(true);
      this.allLiftsFailed.set(false);
      try {
        const all = await owner.wait(firstValueFrom(this.lifts.allRecords()));
        this.allLifts.set(true);
        this.personalRecords.set(all);
        const added = all.items.find((item) => !shown.has(item.exerciseId));
        if (added) {
          afterNextRender(
            () =>
              Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-lift]'))
                .find((lift) => lift.dataset['lift'] === added.exerciseId)
                ?.focus(),
            { injector: this.injector },
          );
        }
      } catch {
        if (owner.current) this.allLiftsFailed.set(true);
      } finally {
        if (owner.current) this.allLiftsReading.set(false);
      }
    });
  }

  private async load(): Promise<void> {
    return this.scope.run('load', async (owner) => {
      const key = this.loadedKey;
      const generation = ++this.loadGeneration;
      this.loading.set(true);
      this.error.set(null);
      this.grantedPreviewIds.set(new Set());
      try {
        const clientId = this.clientId();
        // A client reads their own numbers in the unit they saved in Me. A coach reading a client's
        // stays in kilograms, and the server converts from the canonical kilograms either way.
        const unit = this.auth.weightUnit();
        const to = this.dashboard()?.toExclusive ?? null;
        const from =
          to === null
            ? null
            : subtractDays(to, this.range() === '4w' ? 28 : this.range() === 'all' ? 366 : 84);
        const [dashboardView, progressView, personalRecords] = await owner.wait(
          Promise.all([
            clientId
              ? firstValueFrom(this.api.getClientProgressDashboard(clientId, from, to))
              : firstValueFrom(this.api.getMyProgressDashboard(from, to, unit)),
            clientId
              ? firstValueFrom(this.api.getClientProgress(clientId, 'Kilogram', from, to))
              : firstValueFrom(this.api.getMyProgress(unit, from, to)),
            // The same list by the same rule (TRN-019); a refused or failed read leaves it blank
            // rather than the whole dashboard. Every lift once the person asked for them (CX37b).
            (clientId
              ? firstValueFrom(this.api.getClientTrainingPersonalRecords(clientId))
              : this.allLifts() && this.house()
                ? firstValueFrom(this.lifts.allRecords())
                : firstValueFrom(this.api.getMyTrainingPersonalRecords())
            ).catch(() => null),
          ]),
        );
        if (!this.ownsLoad(key, generation)) {
          return;
        }

        const dashboard = mapProgressDashboard(dashboardView);
        // A reach that shrank under a pressed range (V9): when the range is no longer offered, or no
        // switch is left to change it, the page falls back to 12 w, which reads the whole of any reach
        // under 84 days. All's read already holds the whole reach; 4 w's held 28 days, so a longer
        // reach is read again.
        const offered = offeredRanges(clientId ? null : dashboard.reach);
        if (this.range() !== '12w' && (offered.length < 2 || !offered.includes(this.range()))) {
          const short = this.range() === '4w' && (dashboard.reach?.windowDays ?? 0) > 28;
          this.range.set('12w');
          if (short) {
            void this.load();
            return;
          }
        }
        let progress = mapProgress(progressView);
        if (this.range() === 'all' && to !== null && from !== null) {
          const span = clientId
            ? await owner.wait(firstValueFrom(this.api.getClientBodyweightSpan(clientId)))
            : await owner.wait(firstValueFrom(this.api.getMyBodyweightSpan()));
          let end = from;
          while (span.firstDate && end > span.firstDate && this.ownsLoad(key, generation)) {
            const start =
              subtractDays(end, 366) > span.firstDate ? subtractDays(end, 366) : span.firstDate;
            const older = mapProgress(
              clientId
                ? await owner.wait(
                    firstValueFrom(this.api.getClientProgress(clientId, 'Kilogram', start, end)),
                  )
                : await owner.wait(firstValueFrom(this.api.getMyProgress(unit, start, end))),
            );
            progress = {
              ...progress,
              from: start,
              days: [...older.days, ...progress.days],
              weeks: [...older.weeks, ...progress.weeks],
            };
            end = start;
          }
        }
        if (!this.ownsLoad(key, generation)) return;

        this.dashboard.set(dashboard);
        this.progress.set(progress);
        this.personalRecords.set(personalRecords);
        await owner.wait(this.grantPreviews(dashboard, key, generation));
      } catch (error) {
        if (!owner.current) return;
        if (!this.ownsLoad(key, generation)) {
          return;
        }

        this.dashboard.set(null);
        this.progress.set(null);
        this.error.set(
          apiErrorMessage(error, $localize`The progress dashboard could not be loaded.`),
        );
      } finally {
        if (owner.current) {
          if (this.ownsLoad(key, generation)) {
            this.loading.set(false);
            if (this.dashboard() !== null && this.error() === null) this.draw();
          }
        }
      }
    });
  }

  /**
   * The page draws itself once the read is on screen (W13): the first time it draws in, a later
   * read (a range tap) fades in. The figure counts to the page's own string in the page's locale.
   */
  private draw(): void {
    const first = !this.drawn;
    this.drawn = true;
    this.stopDraw?.();
    const weight = this.entries()[0]?.displayValue ?? null;
    // Values on the way keep the figure's one decimal, so the digits never grow past the end.
    const figure =
      weight === null
        ? null
        : { to: weight, format: (value: number) => bodyweightShown(value, this.locale) };
    afterNextRender(
      () => {
        this.stopDraw = first
          ? drawProgress(this.host.nativeElement, this.motion, figure)
          : fadeProgress(this.host.nativeElement, this.motion);
      },
      { injector: this.injector },
    );
  }

  /** Another client or workspace: the next read is a first draw again. */
  private forgetDraw(): void {
    this.stopDraw?.();
    this.stopDraw = null;
    this.drawn = false;
  }

  /**
   * Asks for one grant per previewed photo, in a single bounded request.
   *
   * A thumbnail path is not a public URL: the content route requires a short-lived, HTTP-only,
   * path-scoped grant cookie, and the dashboard previously bound the paths straight to `img.src`
   * without ever asking for one. That worked only if some other screen had already granted those
   * exact assets in the same session, so a coach opening a client for the first time saw nothing.
   * The server bounds the timeline it returns, so this set is bounded too and needs no paging.
   *
   * A failure here leaves the tiles unbound rather than failing the whole dashboard: the figures
   * are still worth showing when the images are not available.
   */
  private async grantPreviews(
    dashboard: ProgressDashboard,
    key: string | null,
    generation: number,
  ): Promise<void> {
    return this.scope.run('grantPreviews', async (owner) => {
      const assetIds = previewAssetIds(dashboard);
      if (assetIds.length === 0) {
        return;
      }

      try {
        await owner.wait(this.csrf.refresh());
        if (!this.ownsLoad(key, generation)) {
          return;
        }

        const batch = await owner.wait(firstValueFrom(this.api.createMediaAccessBatch(assetIds)));
        if (this.ownsLoad(key, generation)) {
          this.grantedPreviewIds.set(new Set(batch.items.map((item) => item.assetId)));
        }
      } catch {
        if (!owner.current) return;
        if (this.ownsLoad(key, generation)) {
          this.grantedPreviewIds.set(new Set());
        }
      }
    });
  }

  private ownsLoad(key: string | null, generation: number): boolean {
    return this.loadedKey === key && this.loadGeneration === generation;
  }

  private resetTenantState(): void {
    this.loadedKey = null;
    ++this.loadGeneration;
    this.forgetDraw();
    this.dashboard.set(null);
    this.progress.set(null);
    this.personalRecords.set(null);
    this.loading.set(false);
    this.error.set(null);
    this.grantedPreviewIds.set(new Set());
    this.voice.set('unknown');
    this.weightLineFailed.set(false);
    this.forgetAllLifts();
  }

  /** Another person or space lists twelve lifts again. */
  private forgetAllLifts(): void {
    this.allLifts.set(false);
    this.allLiftsReading.set(false);
    this.allLiftsFailed.set(false);
  }
}

function subtractDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() - days);
  return value.toISOString().slice(0, 10);
}
