import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, map } from 'rxjs';
import { toSelfProfile } from '../../core/api/api-client';
import type { ClientSelfProfile } from '../../core/api/api.models';
import type {
  ChangeTraineeAnswersRequest,
  ClientSelfProfile as ContractClientSelfProfile,
  EndFirstRunRequest,
  FirstRunPreviewRequest,
  FirstRunPreviewView,
  FirstRunView,
} from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import {
  toFirstRun,
  toFirstRunPreview,
  type FirstRun,
  type FirstRunPreview,
} from './answers.models';

const ME = '/api/client-profile/me';

/**
 * A trainee's answers and the first run (CLI-032, on CX13a's routes): the first run's read, a change of the answers,
 * the home ask, the reveal's read and the end. Kept out of `ApiClient`, which is in every page's first download, so it
 * loads with Your answers and the first run. The server answers 404 to anyone but a current trainee of the house whom
 * Max does not coach. Every write first awaits a fresh antiforgery token (`CsrfService.refresh()`): the first run's
 * writes come straight after the password page's sign-in, whose token the new session refuses.
 */
@Injectable({ providedIn: 'root' })
export class AnswersApi {
  private readonly http = inject(HttpClient);
  private readonly csrf = inject(CsrfService);

  /** The first run's read: whether it is due, what it asks, the starter followed and the matches. */
  firstRun(): Promise<FirstRun> {
    return firstValueFrom(this.http.get<FirstRunView>(`${ME}/first-run`).pipe(map(toFirstRun)));
  }

  /** The answers as they now stand, under the profile's version read; answers the own profile. */
  async change(request: ChangeTraineeAnswersRequest): Promise<ClientSelfProfile> {
    await this.csrf.refresh();
    return firstValueFrom(
      this.http.put<ContractClientSelfProfile>(`${ME}/answers`, request).pipe(map(toSelfProfile)),
    );
  }

  /** "I want one", a program at home: the first tap is kept, a second changes nothing. */
  async askForHomeProgram(): Promise<void> {
    await this.csrf.refresh();
    await firstValueFrom(this.http.post<void>(`${ME}/home-program`, null));
  }

  /** The reveal with a set of answers. A POST that writes nothing, so the answers stay out of addresses and logs. */
  async preview(request: FirstRunPreviewRequest): Promise<FirstRunPreview> {
    await this.csrf.refresh();
    return firstValueFrom(
      this.http
        .post<FirstRunPreviewView>(`${ME}/first-run/preview`, request)
        .pipe(map(toFirstRunPreview)),
    );
  }

  /** The first run's end, with its key; answers the own profile. */
  async end(request: EndFirstRunRequest): Promise<ClientSelfProfile> {
    await this.csrf.refresh();
    return firstValueFrom(
      this.http
        .post<ContractClientSelfProfile>(`${ME}/first-run`, request)
        .pipe(map(toSelfProfile)),
    );
  }
}
