import { HttpErrorResponse } from '@angular/common/http';
import { Directive, output, signal, viewChild } from '@angular/core';
import { apiErrorMessage } from '../../core/api/api-error';
import type { OwnNumbersView } from '../../core/api/generated';
import { SheetForm } from '../../core/forms/sheet-form';
import { BodyDataYes } from '../progress/body-data-yes';
import { BODY_DATA_CONSENT_REQUIRED } from '../progress/progress-entries.models';
import { asLowAsItGoes } from './food-numbers.models';

/** CX39a's refusal of a number of one's own under its target's guards. */
export const OWN_TARGET_UNDER_FLOOR = 'own_target_under_floor';

interface Refusal {
  readonly status: number;
  readonly code: string | null;
  readonly message: string | null;
  readonly errors: Readonly<Record<string, readonly string[]>>;
}

function refusalOf(error: unknown): Refusal | null {
  if (!(error instanceof HttpErrorResponse)) return null;
  const body = (error.error ?? {}) as {
    code?: unknown;
    message?: unknown;
    errors?: Record<string, string[]>;
  };
  return {
    status: error.status,
    code: typeof body.code === 'string' ? body.code : null,
    message: typeof body.message === 'string' ? body.message : null,
    errors: body.errors && typeof body.errors === 'object' ? body.errors : {},
  };
}

/**
 * What Food's two target sheets share (the trainee fix plan's CX17b2, items 3, 8 and 9): one write with a fresh
 * antiforgery token first (a first target may be asked for straight after the password page's sign-in); the server's
 * words beside the box they are about; on its 409 for want of the body-data yes, CX43b's dialog over the sheet and the
 * same request once more after a yes, nothing after Not now; the plan's floor sentence for a number under the floor,
 * shown with Get help and never in a warning tone; any other refusal in the summary, with the page read again.
 * The server decides everything: the sheet checks only what a box can say before it sends.
 */
@Directive()
export abstract class FoodTargetSheet extends SheetForm {
  private readonly yes = viewChild(BodyDataYes);

  /** The server refused for a reason the numbers explain: the page reads them again. */
  readonly stale = output<void>();
  readonly notNow = output<void>();

  /** The server's words beside a box, by the request's field, until that box changes. */
  protected readonly serverErrors = signal<Readonly<Record<string, readonly string[]>>>({});
  /** The plan's floor sentence from a refusal, said with Get help in the sheet's own tone. */
  protected readonly floor = signal<string | null>(null);

  /** The words a box shows: what it can check itself once tried, else the server's for its field. */
  protected boxErrors(
    field: string,
    issues: readonly string[],
    serverField: string,
  ): readonly string[] | null {
    if (this.shows(field, issues)) return issues;
    return this.serverErrors()[serverField] ?? null;
  }

  /** A box changed: the server's words about it go. */
  protected forget(serverField: string): void {
    const errors = this.serverErrors();
    if (!(serverField in errors)) return;
    const rest = { ...errors };
    delete rest[serverField];
    this.serverErrors.set(rest);
  }

  /**
   * Sends one target write, and once more after the body-data yes when the server asks for it. Answers the numbers as
   * they now read, or null when nothing was kept (the reason is on screen).
   */
  protected async keepTarget(
    call: () => Promise<OwnNumbersView>,
    fields: readonly string[],
    fallback: string,
  ): Promise<OwnNumbersView | null> {
    this.serverErrors.set({});
    this.floor.set(null);
    const first = await this.writeOnce(call);
    if (first === null) return null;
    if ('answer' in first) return first.answer;
    const refusal = refusalOf(first.error);
    if (refusal?.status === 409 && refusal.code === BODY_DATA_CONSENT_REQUIRED) {
      const heard = await this.askYes(refusal.message ?? fallback);
      if (!heard) return null;
      const again = await this.writeOnce(call);
      if (again === null) return null;
      if ('answer' in again) return again.answer;
      this.refused(again.error, fields, fallback);
      return null;
    }
    this.refused(first.error, fields, fallback);
    return null;
  }

  /** One write: a fresh token first, the answer dropped if the workspace changed. */
  private writeOnce(
    call: () => Promise<OwnNumbersView>,
  ): Promise<{ readonly answer: OwnNumbersView } | { readonly error: unknown } | null> {
    return this.scope.run(
      'send',
      async (owner) => {
        this.busy.set(true);
        this.error.set(null);
        try {
          await owner.wait(this.csrf.refresh());
          return { answer: await owner.wait(call()) };
        } catch (error) {
          if (!owner.current) return null;
          return { error };
        } finally {
          if (owner.current) this.busy.set(false);
        }
      },
      null,
    );
  }

  /** CX43b's yes over the sheet, reading the version first; true to send once more. */
  private async askYes(refusal: string): Promise<boolean> {
    const answer = (await this.yes()?.ask()) ?? 'unread';
    switch (answer) {
      case 'yes':
        return true;
      case 'notNow':
        this.error.set($localize`Nothing is kept until you say yes.`);
        return false;
      case 'failed':
        this.error.set($localize`Your answer couldn’t be saved, so nothing was kept. Try again.`);
        this.focusSummary();
        return false;
      case 'unread':
        this.error.set(refusal);
        this.focusSummary();
        return false;
    }
  }

  private refused(error: unknown, fields: readonly string[], fallback: string): void {
    const refusal = refusalOf(error);
    if (refusal?.status === 400) {
      const beside: Record<string, readonly string[]> = {};
      const elsewhere: string[] = [];
      for (const [field, messages] of Object.entries(refusal.errors)) {
        if (fields.includes(field)) beside[field] = messages;
        else elsewhere.push(...messages);
      }
      this.serverErrors.set(beside);
      if (elsewhere.length > 0) {
        this.error.set(elsewhere[0]);
        this.focusSummary();
      } else {
        this.refuse();
      }
      return;
    }
    if (refusal?.status === 409 && refusal.code === OWN_TARGET_UNDER_FLOOR) {
      this.floor.set(refusal.message ?? asLowAsItGoes());
      return;
    }
    this.error.set(apiErrorMessage(error, fallback));
    this.focusSummary();
    if (refusal?.status === 409) this.stale.emit();
  }
}
