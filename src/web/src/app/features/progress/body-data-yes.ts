import type { DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  OnInit,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TB_GYM_COACH_SEES } from '../../core/client-self/trainee-words';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { UiDialog } from '../../ui/dialog';
import { ModalFooter } from '../../ui/modal-footer';
import type { ModalSurface } from '../../ui/modal-surface';
import { legalKindName } from '../legal/legal.models';
import { BodyDataConsentApi, type BodyDataDocument } from './body-data-consent-api';

/**
 * What the yes tells its caller. `yes`: the yes is recorded, or nothing is asked any more, so the caller sends.
 * `notNow`: Not now, × or Escape, so nothing is sent. `failed`: the yes could not be recorded, so nothing is sent.
 * `unread`: opened on a refusal, the version could not be read, so nothing was asked.
 */
export type BodyDataAnswer = 'yes' | 'notNow' | 'failed' | 'unread';

/** One showing of the question: `replaced` when the version went out of force under it. */
type Round = 'yes' | 'notNow' | 'failed' | 'replaced';

/**
 * The yes before a trainee's first weigh-in, measurement or photo is kept (the owner's Q9 (a); the trainee fix plan's
 * CX43b; PRG-017). A dialog over the sheet, in the person's mode: the published version's own sentence, its page in a
 * new tab, who at TB Gym sees body data (D6's one sentence, `TB_GYM_COACH_SEES`, whatever it reads then), and "Yes,
 * keep them" beside "Not now". It records the yes and tells its caller the answer; the caller sends. TB Gym writes
 * none of the document's words: the lawyer's list holds the title, the link, D6's sentence and the two buttons (L107).
 *
 * A sheet that `asks` reads once as it opens, and `beforeSave()` asks while that read said due. Any caller may
 * `ask()` on the server's 409 `body_data_consent_required`, which reads first (Food's target will, CX17b2). The
 * server decides in the end: every write asks its gate again.
 */
@Component({
  selector: 'app-body-data-yes',
  imports: [Button, ModalFooter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: none' },
  template: `
    <ng-template #question>
      @if (shown(); as document) {
        <div class="yes" data-body-data-yes>
          <p class="statement" dir="auto">{{ document.statement }}</p>
          <a class="read" [href]="document.link" target="_blank" rel="noopener"
            ><ng-container i18n>Read the {{ name }} (version {{ document.version }})</ng-container
            ><span class="tb-visually-hidden" i18n>, opens in a new tab</span></a
          >
          <p class="sees">{{ coachSees }}</p>
        </div>
        <ng-template appModalFooter>
          <div class="actions">
            <button
              appButton
              type="button"
              variant="text"
              size="touch"
              [disabled]="recording()"
              (click)="close('notNow')"
              i18n
            >
              Not now
            </button>
            <button
              appButton
              type="button"
              size="touch"
              data-body-data-accept
              [loading]="recording()"
              (click)="sayYes(document)"
              i18n
            >
              Yes, keep them
            </button>
          </div>
        </ng-template>
      }
    </ng-template>
  `,
  styles: `
    .yes {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    p {
      color: var(--tb-ink);
      margin: 0;
      overflow-wrap: anywhere;
    }

    .sees {
      color: var(--tb-muted);
      font-size: 0.875rem;
    }

    .read {
      align-self: flex-start;
      color: var(--tb-accent-ink);
      font-weight: 600;
      overflow-wrap: anywhere;
      // A target of its own, at least 24 px tall, without moving the words around it.
      padding-block: 0.25rem;
      text-underline-offset: 3px;
    }

    .read:focus-visible {
      border-radius: 4px;
      outline: 3px solid var(--tb-focus);
    }

    // The kit's question's foot: the safe answer as text, the one that acts filled; they wrap at 200% text.
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      justify-content: flex-end;
    }
  `,
})
export class BodyDataYes implements OnInit {
  private readonly api = inject(BodyDataConsentApi);
  private readonly dialogs = inject(UiDialog);
  private readonly tenants = inject(TenantStore);

  /** Whether this place asks: the person's own sheet in TB Gym's own space. It reads once, as it opens. */
  readonly asks = input(false);

  private readonly question = viewChild.required<TemplateRef<unknown>>('question');
  protected readonly name = legalKindName('BodyDataConsent');
  protected readonly coachSees = TB_GYM_COACH_SEES;
  protected readonly shown = signal<BodyDataDocument | null>(null);
  protected readonly recording = signal(false);

  /** The version the opening read found due; null when nothing is asked (or the read failed, so Save sends). */
  private due: Promise<BodyDataDocument | null> = Promise.resolve(null);
  private dialog: DialogRef<Round, ModalSurface> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.dialog?.close('notNow'));
  }

  ngOnInit(): void {
    if (this.asks()) this.due = this.readDue();
  }

  /** Before the first entry: asks while the opening read said the yes is due. A failed read asks nothing. */
  async beforeSave(): Promise<BodyDataAnswer> {
    const document = await this.due;
    return document === null ? 'yes' : this.ask(document);
  }

  /**
   * Asks with this version, or reads first when given none (opened on the server's 409). A version replaced while it
   * was open is read again and asked again, once.
   */
  async ask(known: BodyDataDocument | null = null): Promise<BodyDataAnswer> {
    let document = known;
    for (let round = 0; round < 2; round++) {
      if (document === null) {
        let read;
        try {
          read = await this.api.read();
        } catch {
          return round === 0 ? 'unread' : 'failed';
        }
        if (read.document === null) return this.said('yes');
        document = read.document;
      }
      const answer = await this.show(document);
      if (answer !== 'replaced') return this.said(answer);
      document = null;
    }
    return 'failed';
  }

  protected close(answer: Round): void {
    this.dialog?.close(answer);
  }

  protected async sayYes(document: BodyDataDocument): Promise<void> {
    if (this.recording()) return;
    this.recording.set(true);
    try {
      await this.api.accept(document, this.tenants.selectedTenantId());
      this.close('yes');
    } catch (error) {
      // The server answers 404 for a version no longer in force: read it again and ask again.
      this.close(
        error instanceof HttpErrorResponse && error.status === 404 ? 'replaced' : 'failed',
      );
    } finally {
      this.recording.set(false);
    }
  }

  private async readDue(): Promise<BodyDataDocument | null> {
    try {
      return (await this.api.read()).document;
    } catch {
      return null;
    }
  }

  /** Once the person said yes, or nothing is asked any more, this sheet never asks again. */
  private said<A extends BodyDataAnswer>(answer: A): A {
    if (answer === 'yes') this.due = Promise.resolve(null);
    return answer;
  }

  private show(document: BodyDataDocument): Promise<Round> {
    this.shown.set(document);
    this.recording.set(false);
    const dialog = this.dialogs.open<Round>(this.question(), {
      title: this.name,
      closeLabel: $localize`Close`,
      closeOnNavigation: false,
      // While the yes is being recorded, × and Escape wait for its answer.
      canClose: () => !this.recording(),
    });
    this.dialog = dialog;
    return firstValueFrom(dialog.closed).then((answer) => {
      if (this.dialog === dialog) this.dialog = null;
      return answer ?? 'notNow';
    });
  }
}
