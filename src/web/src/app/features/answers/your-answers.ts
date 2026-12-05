import type { DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  LOCALE_ID,
  output,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import type { ClientSelfProfile } from '../../core/api/api.models';
import { AccountWeightUnit } from '../../core/auth/account-weight-unit';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import type { ModalSurface } from '../../ui/modal-surface';
import { UiSheet } from '../../ui/sheet';
import { UiToast } from '../../ui/toast';
import { AnswerSheet, answersOf, type AnswerSheetResult } from './answer-sheet';
import { AnswersApi } from './answers-api';
import {
  notAnsweredYet,
  programKeepsRunning,
  questionWords,
  toPreviewRequest,
  yourAnswerRows,
  type FirstRun,
  type YourAnswerKey,
} from './answers.models';

/**
 * Your answers (the trainee fix plan's CX13b2, UI plan M8; the coachless plan's R12): what a trainee of TB Gym's
 * own space whom Max does not coach told TB Gym, one row an answer with what it is used for and a Change that opens
 * its question in a sheet. Their answers are their profile: no set-up waits for them. After a change, while they
 * follow a starter, the reveal is read with the new answers, and a different pick is named for after it. Nothing is
 * kept on the phone, and no answer reaches analytics or a log line.
 */
@Component({
  selector: 'app-your-answers',
  imports: [AnswerSheet, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel" data-your-answers>
      <ul class="rows" role="list">
        @for (row of rows(); track row.key) {
          <li class="row" [attr.data-answer]="row.key">
            <p class="text">
              <span class="label">{{ row.label }}</span>
              <span class="tb-visually-hidden">: </span>
              <span class="value" [class.empty]="row.value === null" dir="auto">{{
                row.value ?? notAnswered
              }}</span>
              <span class="tb-visually-hidden">. </span>
              <span class="use">{{ row.use }}</span>
            </p>
            <button
              appButton
              type="button"
              variant="outlined"
              [attr.data-change]="row.key"
              (click)="change(row.key)"
            >
              <ng-container i18n>Change</ng-container>
              <span class="tb-visually-hidden"> {{ row.changeName }}</span>
            </button>
          </li>
        }
      </ul>
      <!-- Present from the first render, so the line is heard when a change brings it. -->
      <p class="moved" role="status" data-program-keeps-running>{{ moved() }}</p>
    </div>

    <ng-template #sheet>
      <app-answer-sheet
        [key]="editing()"
        [profile]="profile()"
        [weekStartsOn]="weekStartsOn()"
        (reread)="profileChange.emit($event)"
        (busyChange)="sheetBusy.set($event)"
        (closed)="closeSheet($event)"
      />
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }

    .panel {
      background: var(--tb-surface);
      border: 1px solid var(--tb-line);
      border-radius: var(--tb-radius-card);
      box-shadow: var(--tb-shadow-card);
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      min-inline-size: 0;
      padding: 0.25rem 1.25rem;
    }

    .rows {
      display: flex;
      flex-direction: column;
      list-style: none;
      margin: 0;
      padding: 0;
    }

    // The words take the room and Change sits at the row's end; at 200% text or on a narrow phone Change wraps
    // under them rather than squeezing them.
    .row {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1rem;
      justify-content: space-between;
      padding: 1rem 0;
    }

    .row + .row {
      border-block-start: 1px solid var(--tb-line);
    }

    .text {
      display: flex;
      flex: 1 1 12rem;
      flex-direction: column;
      gap: 0.125rem;
      margin: 0;
      min-inline-size: 0;
    }

    .label,
    .use {
      color: var(--tb-muted);
      font-size: 0.875rem;
    }

    .value {
      color: var(--tb-ink);
      font-weight: 600;
    }

    .value.empty {
      color: var(--tb-muted);
      font-weight: 400;
    }

    .label,
    .value,
    .use {
      overflow-wrap: anywhere;
    }

    .moved {
      color: var(--tb-ink);
      margin: 0 0 1rem;
      overflow-wrap: anywhere;
    }

    .moved:empty {
      display: none;
    }
  `,
})
export class YourAnswers {
  private readonly api = inject(AnswersApi);
  private readonly units = inject(AccountWeightUnit);
  private readonly sheets = inject(UiSheet);
  private readonly toast = inject(UiToast);
  private readonly locale = inject(LOCALE_ID);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly sheetTemplate = viewChild.required<TemplateRef<unknown>>('sheet');
  private openSheet: DialogRef<unknown, ModalSurface> | null = null;

  /** The own profile as the page holds it. */
  readonly profile = input.required<ClientSelfProfile>();
  /** The first run's read: whether where they train is asked, and the starter they follow; null when unread. */
  readonly firstRun = input<FirstRun | null>(null);
  /** The house week's first day, which orders the days. */
  readonly weekStartsOn = input<string | null>(null);
  /** The profile the server answered, after a change or a read again, for the page to hold. */
  readonly profileChange = output<ClientSelfProfile>();

  protected readonly notAnswered = notAnsweredYet();
  protected readonly editing = signal<YourAnswerKey>('experience');
  protected readonly sheetBusy = signal(false);
  /** "Your program keeps running…" after a change that would pick another program. */
  protected readonly moved = signal('');

  protected readonly rows = computed(() =>
    yourAnswerRows(answersOf(this.profile()), {
      placeAsked: this.firstRun()?.askPlace === true,
      unit: this.units.chosen(),
      weekStartsOn: this.weekStartsOn(),
      locale: this.locale,
    }),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.openSheet?.close());
  }

  protected change(key: YourAnswerKey): void {
    this.openSheet?.close();
    this.editing.set(key);
    this.sheetBusy.set(false);
    const sheet = this.sheets.open(this.sheetTemplate(), {
      title: questionWords(key),
      closeLabel: $localize`Close`,
      // A save on its way answers into the open sheet; every sheet holds only taps, so otherwise it closes at once.
      canClose: () => !this.sheetBusy(),
    });
    this.openSheet = sheet;
    sheet.closed.subscribe(() => {
      if (this.openSheet === sheet) this.openSheet = null;
      this.sheetBusy.set(false);
    });
  }

  protected closeSheet(result: AnswerSheetResult): void {
    this.openSheet?.close();
    if (!result.saved) return;
    this.toast.show($localize`Your answer was saved.`, { tone: 'success' });
    if (result.profile === null) return;
    this.profileChange.emit(result.profile);
    void this.readReveal(result.profile);
  }

  /**
   * While a starter is followed, the reveal is read with the new answers (it writes nothing): another pick keeps the
   * starter running and is named on Programs for after it. Answers not whole yet, or a failed read, say nothing.
   */
  private async readReveal(profile: ClientSelfProfile): Promise<void> {
    const firstRun = this.firstRun();
    const following = firstRun?.following ?? null;
    if (following === null) return;
    const answers = answersOf(profile);
    const request = toPreviewRequest(answers, firstRun!.askPlace || answers.place !== null);
    if (request === null) return;
    await this.scope.run('reveal', async (owner) => {
      try {
        const preview = await owner.wait(this.api.preview(request));
        const pick = preview.pick;
        this.moved.set(
          pick !== null && pick.listingId !== following.listingId
            ? programKeepsRunning(pick.name)
            : '',
        );
      } catch {
        // The line is a courtesy: a failed read leaves the page as it is.
      }
    });
  }
}
