import { inject, Injectable, type DestroyRef } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import { CsrfService } from '../../core/security/csrf.service';
import { HealthCheck } from './health-check';
import { HouseProgramsApi } from './house-programs-api';
import {
  startRefusal,
  type HouseProgram,
  type HouseProgramStarted,
  type RefusalContext,
  type StartRefusal,
} from './house-programs.models';
import { IntentIdempotencyKey } from './training-assignment-state';

/** How a start ended: started, closed at the health self-check (nothing sent), or refused in the house's words. */
export type HouseProgramStartOutcome =
  | { readonly kind: 'started'; readonly started: HouseProgramStarted }
  | { readonly kind: 'closed' }
  | { readonly kind: 'refused'; readonly refusal: StartRefusal };

/**
 * What follows the start sheet, in one place (the trainee fix plan's CX20b1): the health self-check (CX15), a fresh
 * antiforgery token, then the Start of the version read under one key per program and version, so a retry of the same
 * press starts one program (TRN-034), and the day's store told. It answers started, closed, or the refusal as
 * `startRefusal` words it; the page says the rest (its toast, its way to Training, its problem lines). The shelf calls
 * it, and the program's page will (CX20b8). Provided in root, it loads with the lazy pages that inject it, never the
 * first download.
 */
@Injectable({ providedIn: 'root' })
export class HouseProgramStart {
  private readonly api = inject(HouseProgramsApi);
  private readonly csrf = inject(CsrfService);
  private readonly healthCheck = inject(HealthCheck);
  /** The client's day in one place, which the dock's plate reads (UI plan R7.2a). */
  private readonly days = inject(ClientDayStore);
  /** One key per Start payload: a retry of the same press sends it again, so one program starts. */
  private readonly intent = new IntentIdempotencyKey();

  /**
   * Starts `program` from the house's day. `context` gives the page's read when a refusal is worded; `until` is the
   * asking page, whose going closes the self-check.
   */
  async start(
    program: HouseProgram,
    context: () => RefusalContext,
    until?: DestroyRef,
  ): Promise<HouseProgramStartOutcome> {
    // Closed, the self-check sends nothing and Start works again.
    if (!(await this.healthCheck.ask(until ? { until } : {}))) return { kind: 'closed' };
    const idempotencyKey = this.intent.forPayload({
      listingId: program.listingId,
      templateVersionId: program.templateVersionId,
    });
    try {
      // A start straight after sign-in needs the token read after it.
      await this.csrf.refresh();
      const started = await firstValueFrom(
        this.api.start(program.listingId, {
          templateVersionId: program.templateVersionId,
          idempotencyKey,
        }),
      );
      this.intent.complete();
      this.days.changed();
      return { kind: 'started', started };
    } catch (error) {
      const refusal = startRefusal(error, program, context());
      if (refusal.newKey) this.intent.complete();
      return { kind: 'refused', refusal };
    }
  }
}
