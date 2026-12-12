import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { ClientCoachStore } from '../../core/client-self/client-coach.store';
import { ClientSelfStore, voiceOf } from '../../core/client-self/client-self.store';
import { GuardedSheets, type Closable } from '../../core/forms/guarded-sheets';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { TenantAsyncScope, type TenantOperation } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { UiConfirm } from '../../ui/confirm';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';
import { weekDays, WeekBar } from '../../ui/week-bar';
import { HousePlansApi } from '../account/house-plans-api';
import type { HousePlans } from '../account/house-plans.models';
import { byCoach } from '../house/house-coach-card';
import { poolExerciseIdFrom } from './exercise-pool.models';
import {
  fromCoachHeading,
  laterWeeksLine,
  pageFoot,
  pageQuestions,
  pageWeekBar,
  planBlock,
  ranBeforeLine,
  toHouseProgramPage,
  weekSetsLine,
  type HouseProgramPage as PageRead,
  type MaxReader,
} from './house-program-page.models';
import { HouseProgramStart } from './house-program-start';
import { HouseProgramStartSheet } from './house-program-start-sheet';
import { HouseProgramsApi } from './house-programs-api';
import {
  equipmentLine,
  factsLine,
  startSheetTitle,
  type HouseProgram,
  type RefusalContext,
} from './house-programs.models';
import { runAgainName, runAgainWords } from './program-end.models';
import { HouseSessionMoves } from './house-session-moves';
import { ownTrainingClosedWords } from './own-workout.models';

/** What the page reads beside its own read with no Pro plan: the house's plans, and whether Max coaches them. */
interface Standing {
  readonly plans: HousePlans | null;
  readonly max: MaxReader | null;
}

const NO_STANDING: Standing = { plans: null, max: null };

/** The window height the foot holds above the dock from, in root ems (the lead's call L238). */
const FOOT_HELD_FROM_REM = 40;

/**
 * `ready`: the page. `closed`: Training is closed, said alone. `not-offered`: the page's read answered 404 while the
 * shelf answered, so TB Gym does not offer this program now. `gone`: both answered 404, so the reader is no trainee of
 * the house. `error`: the read failed, or a 404 came with the shelf unreadable: the page does not guess who reads it.
 */
type PageState = 'loading' | 'ready' | 'error' | 'closed' | 'not-offered' | 'gone';

/** The shelf's read beside the page's: its programs, `failed` when it could not be read, `gone` on a 404. */
type ShelfRead = readonly HouseProgram[] | 'failed' | 'gone';

/**
 * A program's page (TRN-046, trainee fix plan CX20b7; the coachless plan's 3.5 and 5.8; the coachless review's L14 and
 * L20): read before starting or paying, from CX20a5's read by listing. On the green hero its name, "by {Coach}" while
 * the house names one, its promise and "Free" on a start-here program; then "Who it's for" (always, L46), the fact
 * line and what it needs; week 1 on the kit's bar where a start today would place it (L225); "Week 1, in full" with
 * the sets explained once (L224) and every session open, each move with its demo and "How to do it"; the later weeks
 * in one sentence the server's rule decides (L223); the words the house wrote for trainees under "From {Coach}"
 * (L222, SR3); and six closed questions (L221, L228, L229). Since CX20b8 (the coachless plan's 3.5 and 5.8, Q7 (a)) the
 * price block after them and the foot by state: on Free what Pro costs, with "Get Pro to start" to Membership while
 * asks are open, and "Try {session} free" to the page before that session; under Pro "Start this program", which opens
 * the shelf's start sheet here and runs `HouseProgramStart`; the program running, a workout left open, the card's own
 * refusal; on Max nothing to press. It asks for nothing and takes no money: whether a program can start or be tried
 * stays the server's verdict.
 */
@Component({
  selector: 'app-house-program-page',
  imports: [
    Button,
    ButtonLink,
    EmptyState,
    HouseProgramStartSheet,
    HouseSessionMoves,
    Icon,
    RouterLink,
    Skeleton,
    UiConfirm,
    UiDisclosure,
    UiDisclosureContent,
    WeekBar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './house-program-page.html',
  styleUrl: './house-program-page.scss',
})
export class HouseProgramPage extends GuardedSheets {
  private readonly api = inject(HouseProgramsApi);
  private readonly housePlans = inject(HousePlansApi);
  private readonly self = inject(ClientSelfStore);
  /** The coach, read once for every client page that names them and the dock (UI plan R7.1c). */
  private readonly coaches = inject(ClientCoachStore);
  /** TB Gym's coach card, read once per space and session (CX19c): the hero and "From {Coach}" name them. */
  private readonly houseCoach = inject(HouseCoachStore);
  /** What follows the start sheet: the health self-check (CX15), the token and Start under its key (CX20b1). */
  private readonly programStart = inject(HouseProgramStart);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly startSheet = viewChild.required<TemplateRef<unknown>>('startSheet');
  private readonly confirmTemplate = viewChild.required<TemplateRef<unknown>>('confirmTemplate');
  private destroyed = false;
  /** The page's heading took focus once, as the page opened. */
  private focused = false;
  /** The start sheet or the self-check after it is open: a second press opens no second one. */
  private confirming = false;
  /** A lift was saved, or the sheet said the page is out of date: the page reads again once it closes. */
  private rereadOnClose = false;

  private readonly listingId = toSignal(
    this.route.paramMap.pipe(map((params) => poolExerciseIdFrom(params.get('listingId')))),
    { initialValue: poolExerciseIdFrom(this.route.snapshot.paramMap.get('listingId')) },
  );

  protected readonly loadingLabel = $localize`Loading the program…`;
  protected readonly byCoach = byCoach;
  protected readonly state = signal<PageState>('loading');
  protected readonly page = signal<PageRead | null>(null);
  private readonly closedReason = signal('');
  protected readonly closedWords = computed(() => ownTrainingClosedWords(this.closedReason()));
  /** The shelf's programs, read beside the page's and never holding it back; null until read or when unread. */
  private readonly shelf = signal<readonly HouseProgram[] | null>(null);
  /** With no Pro plan, what the house sells and whether Max coaches them (CX20b8); read before the page is drawn. */
  private readonly standing = signal<Standing>(NO_STANDING);
  /**
   * Whether the page's days are the newest the server gave: a quiet read again that failed keeps the page but leaves
   * out the bar and the start sheet's days line, which would say days that may have changed.
   */
  private readonly daysKnown = signal(true);
  /** The foot holds above the dock: the window is at least 40 root ems high (L238), so not at 200% text on a phone. */
  protected readonly footHeld = signal(false);
  /** Start's sheet, self-check or call is on its way. */
  protected readonly starting = signal(false);
  /** A Start refused after the sheet, said in the foot (CX20b8). */
  protected readonly startProblem = signal<string | null>(null);
  /** The program the start sheet opened with, and the house's day it was read on (CX20b1). */
  protected readonly startSheetFor = signal<{ program: HouseProgram; today: string } | null>(null);
  protected readonly sheetBusy = signal(false);
  /** The tiers as the page names them (Q3), from the one source. */
  protected readonly proName = houseTierName('ProPlus');
  protected readonly maxName = houseTierName('Max');

  /** The coach's first name while the house names one (CX19c, Q2 (a)). */
  protected readonly coachName = computed(() => this.houseCoach.card()?.firstName ?? null);
  protected readonly program = computed(() => this.page()?.program ?? null);
  protected readonly facts = computed(() => {
    const program = this.program();
    return program ? factsLine(program) : '';
  });
  protected readonly needs = computed(() => {
    const program = this.program();
    return program ? equipmentLine(program) : null;
  });
  /** The house week's seven days in its order, which the bar draws. */
  protected readonly week = computed(() => weekDays(this.page()?.weekStartsOn ?? null));
  protected readonly bar = computed(() => {
    const page = this.page();
    if (!page || !this.daysKnown()) return null;
    return pageWeekBar(page.program, page.days, page.running, this.locale);
  });
  protected readonly setsLine = computed(() => weekSetsLine(this.page()?.days ?? []));
  protected readonly later = computed(() => {
    const page = this.page();
    return page ? laterWeeksLine(page.program.weeks, page.laterWeeks) : null;
  });
  protected readonly fromHeading = computed(() => fromCoachHeading(this.coachName()));
  protected readonly questions = computed(() => {
    const program = this.program();
    return program ? pageQuestions({ program, shelf: this.shelf() }) : [];
  });
  /** The price block after the questions: Free's price, Pro's end and day to start by, or Max's line. */
  protected readonly block = computed(() => {
    const page = this.page();
    const { plans, max } = this.standing();
    return page ? planBlock(page, plans, max, this.locale) : null;
  });
  /** The foot by state, at most one filled control. */
  protected readonly foot = computed(() => {
    const page = this.page();
    if (!page) return null;
    const { plans, max } = this.standing();
    return pageFoot({ page, plans, max, programs: this.shelf() ?? [page.program] }, this.locale);
  });
  /** "You finished it on {day}." over the foot of a program run before (CX22c, L294); on Max no foot holds it. */
  protected readonly ranBefore = computed(() => {
    const page = this.page();
    return page ? ranBeforeLine(page, this.locale) : null;
  });
  /** Start on a program run before reads "Run it again, heavier", heard with the program named (CX22c, L289). */
  protected readonly runAgainWords = runAgainWords();
  protected readonly runAgainName = computed(() => {
    const program = this.program();
    return program?.lastRun ? runAgainName(program.name) : null;
  });
  protected readonly getProName = computed(() => {
    const program = this.program();
    return program ? $localize`Get ${this.proName}:tier: to start ${program.name}:program:` : '';
  });
  /** The page's newest days for the program the start sheet holds; null after a read again that failed. */
  protected readonly sheetDays = computed(() => {
    const opened = this.startSheetFor();
    const program = this.program();
    if (!opened || !program || !this.daysKnown()) return null;
    return program.listingId === opened.program.listingId ? program : null;
  });
  /** The house week's first day, CX20a5's `weekStartsOn`, which orders the days question's letters. */
  protected readonly weekStartsOn = computed(() => this.page()?.weekStartsOn ?? null);

  constructor() {
    super();
    this.scope.onReset(() => {
      this.closeSheets();
      this.state.set('loading');
      this.page.set(null);
      this.shelf.set(null);
      this.standing.set(NO_STANDING);
      this.daysKnown.set(true);
      this.closedReason.set('');
      this.starting.set(false);
      this.startProblem.set(null);
      this.focused = false;
    });
    effect(() => {
      this.scope.epoch();
      this.listingId();
      if (this.tenants.selectedTenantId()) untracked(() => void this.load());
    });
    afterNextRender(() => this.watchFootRoom());
    this.destroyRef.onDestroy(() => (this.destroyed = true));
  }

  protected confirmDialog(): TemplateRef<unknown> {
    return this.confirmTemplate();
  }

  /** A save on its way keeps the sheet open until it answers; typed work asks before it goes. */
  protected override canClose(): boolean | Promise<boolean> {
    return this.sheetBusy() ? false : super.canClose();
  }

  /**
   * The page's read, and the shelf's beside it: the page is drawn once its own read lands and, with no Pro plan, once
   * the house's plans and whether Max coaches them are read too, so the block and the foot never change under the
   * reader. The shelf's programs, which name the starter and a run's next block, follow when they come. A 404 waits
   * for the shelf to tell a program not offered from a reader the programs are not open to. Quiet, after the start
   * sheet changed the days or a Start was refused, the page keeps what it shows until the new read lands, and a read
   * that fails leaves it as it was, without its days.
   */
  protected async load(quiet = false): Promise<void> {
    const id = this.listingId();
    return this.scope.run('load', async (owner) => {
      const keep = quiet && this.page() !== null;
      if (!keep) {
        this.state.set('loading');
        this.page.set(null);
        this.shelf.set(null);
        this.standing.set(NO_STANDING);
      }
      const shelf = keep ? null : this.readShelf();
      void shelf?.then((read) => {
        if (owner.current && typeof read !== 'string') this.shelf.set(read);
      });
      try {
        if (id === null) throw new HttpErrorResponse({ status: 404 });
        const view = await owner.wait(firstValueFrom(this.api.page(id)));
        const page = toHouseProgramPage(view, this.locale);
        if (page === null) {
          this.closeSheets();
          this.closedReason.set(view.accessReason);
          this.page.set(null);
          this.state.set('closed');
          return;
        }
        // Only a trainee of the house reads the coach's name (CX19c); it comes when it comes.
        void this.houseCoach.read().catch(() => null);
        const standing = page.pass === null ? await this.readStanding(owner) : NO_STANDING;
        this.standing.set(standing);
        this.page.set(page);
        this.daysKnown.set(true);
        this.state.set('ready');
        this.focusHeading();
      } catch (error) {
        if (!owner.current) return;
        if (keep) {
          this.daysKnown.set(false);
          return;
        }
        if (!(error instanceof HttpErrorResponse && error.status === 404)) {
          this.state.set('error');
          return;
        }
        const read = await owner.wait(shelf ?? Promise.resolve<ShelfRead>('failed'));
        this.state.set(read === 'gone' ? 'gone' : read === 'failed' ? 'error' : 'not-offered');
      }
    });
  }

  /**
   * "Start this program" (CX20b8): CX20b1's start sheet on this page, titled "Start {program}", with the read's week for
   * its days question; then `HouseProgramStart` asks the health self-check, starts the version read under its key and
   * tells the day's store. Started, the shelf's toast and Training; refused, its words in the foot. A second press opens
   * nothing until the sheet and the self-check have answered.
   */
  protected async start(): Promise<void> {
    const page = this.page();
    if (!page || this.confirming || this.starting()) return;
    const program = page.program;
    this.confirming = true;
    let go = false;
    try {
      this.startSheetFor.set({ program, today: page.today });
      this.rereadOnClose = false;
      this.sheetBusy.set(false);
      const sheet = this.show<boolean>(this.startSheet(), startSheetTitle(program));
      go = (await firstValueFrom(sheet.closed)) === true;
    } finally {
      this.sheetBusy.set(false);
      if (!go) this.confirming = false;
    }
    if (!go) {
      this.readAfterSheet();
      return;
    }
    try {
      await this.startNow(program, page);
    } finally {
      this.confirming = false;
    }
  }

  /** The start once the sheet said "Start today": the self-check, then Start, in the page's lane. */
  private startNow(program: HouseProgram, page: PageRead): Promise<void> {
    return this.scope.run('start', async (owner) => {
      this.starting.set(true);
      this.startProblem.set(null);
      try {
        const outcome = await owner.wait(
          this.programStart.start(
            program,
            () => this.contextOf(this.page() ?? page),
            this.destroyRef,
          ),
        );
        if (outcome.kind === 'started') {
          this.toast.show(
            $localize`${outcome.started.name || program.name}:program: started. Its sessions are on Today and Training.`,
            { tone: 'success' },
          );
          await this.router.navigate(['/training/program']);
          return;
        }
        if (outcome.kind === 'closed') {
          this.readAfterSheet();
          return;
        }
        const refused = outcome.refusal;
        this.starting.set(false);
        if (refused.stale) {
          // What the server holds now: the page reads again, and the foot says why this Start did not go.
          this.rereadOnClose = false;
          await this.load(true);
        } else {
          this.readAfterSheet();
        }
        if (!owner.current) return;
        this.startProblem.set(refused.message);
        this.keepFocus();
      } finally {
        if (owner.current) this.starting.set(false);
      }
    });
  }

  /** The start sheet closed: "Start today" goes on to the start; Not now with numbers typed asks first. */
  protected startSheetClosed(go: true | null, sheet: Closable): void {
    if (go) {
      this.dirty = false;
      sheet.close(true);
      return;
    }
    void this.closeAsking(sheet);
  }

  /** The trainee's days changed in the start sheet: the page reads again quietly, and its bar and the sheet follow. */
  protected daysChanged(): void {
    void this.load(true);
  }

  protected markStale(): void {
    this.rereadOnClose = true;
  }

  /** A max was saved, or the sheet said the page is out of date, and nothing started: the page reads again. */
  private readAfterSheet(): void {
    if (!this.rereadOnClose || this.destroyed) return;
    this.rereadOnClose = false;
    void this.load(true).then(() => this.keepFocus());
  }

  /** What the house sells and whether Max coaches them, read at once; a failure of either keeps Free's words. */
  private async readStanding(owner: TenantOperation): Promise<Standing> {
    const [plans, max] = await Promise.all([this.readPlans(owner), this.readMax(owner)]);
    return { plans: max === null ? plans : null, max };
  }

  /** What the house sells; a 404 or a failure leaves the block's price line at "With Pro" and the try alone. */
  private async readPlans(owner: TenantOperation): Promise<HousePlans | null> {
    try {
      return await owner.wait(firstValueFrom(this.housePlans.plans()));
    } catch {
      owner.check();
      return null;
    }
  }

  /**
   * Max coaching them, from the space's shared read of their profile asked again, as the shelf asks it (N9c5b); and on
   * Max whether TB Gym has yet to give them a coach (`/me/coach` answered 404). Null off Max or unread.
   */
  private async readMax(owner: TenantOperation): Promise<MaxReader | null> {
    const self = await owner.wait(this.self.refresh());
    if (voiceOf(self) !== 'max') return null;
    try {
      await owner.wait(this.coaches.read());
      return { waiting: false };
    } catch (error) {
      owner.check();
      return { waiting: error instanceof HttpErrorResponse && error.status === 404 };
    }
  }

  private contextOf(page: PageRead): RefusalContext {
    return {
      today: page.today,
      locale: this.locale,
      pass: page.pass,
      running: page.running,
      finished: page.finished,
      programs: this.shelf() ?? [page.program],
    };
  }

  /**
   * The foot holds above the dock while the window is at least 40 root ems high (the lead's call L238), measured
   * against the root's font size as it is, which a media query cannot read: at 200% text on a phone it flows at the
   * page's end and covers nothing. Measured again when the window or the page's text changes size.
   */
  private watchFootRoom(): void {
    const view = this.host.nativeElement.ownerDocument.defaultView;
    if (!view) return;
    const root = view.document.documentElement;
    const measure = () => {
      const rem = Number.parseFloat(view.getComputedStyle(root).fontSize) || 16;
      this.footHeld.set(view.innerHeight >= FOOT_HELD_FROM_REM * rem);
    };
    // The browser stops a control reached by keyboard clear of the dock (styles.scss) but not of the held foot: one above
    // it is brought clear of it too, not left under it (WCAG 2.4.11). The foot's own controls stand where they are.
    const host = this.host.nativeElement;
    const clearOfFoot = (event: FocusEvent) => {
      const target = event.target;
      const foot = host.querySelector<HTMLElement>('[data-program-foot]');
      if (!this.footHeld() || !foot || !(target instanceof HTMLElement) || foot.contains(target)) {
        return;
      }
      if (!target.matches(':focus-visible')) return;
      view.requestAnimationFrame(() => {
        const under = target.getBoundingClientRect().bottom - foot.getBoundingClientRect().top;
        if (under > 0) view.scrollBy({ top: Math.ceil(under) + 8 });
      });
    };
    measure();
    view.addEventListener('resize', measure);
    host.addEventListener('focusin', clearOfFoot);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(host);
    this.destroyRef.onDestroy(() => {
      view.removeEventListener('resize', measure);
      host.removeEventListener('focusin', clearOfFoot);
      observer?.disconnect();
    });
  }

  /** The shelf's programs; `gone` on a 404, `failed` on any other failure. */
  private async readShelf(): Promise<ShelfRead> {
    try {
      return (await firstValueFrom(this.api.programs())).programs;
    } catch (error) {
      return error instanceof HttpErrorResponse && error.status === 404 ? 'gone' : 'failed';
    }
  }

  /** The page's heading takes focus once, when the page opens, as the shelf's does. */
  private focusHeading(): void {
    if (this.focused || this.destroyed) return;
    this.focused = true;
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  /** A read again can take away the button that had focus: the foot's sentence takes it, else the heading. */
  private keepFocus(): void {
    if (this.destroyed) return;
    afterNextRender(
      () => {
        const active = this.host.nativeElement.ownerDocument.activeElement;
        if (active && active !== this.host.nativeElement.ownerDocument.body && active.isConnected) {
          return;
        }
        const problem = this.host.nativeElement.querySelector<HTMLElement>('[data-foot-problem]');
        (problem ?? this.heading()?.nativeElement)?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
}
