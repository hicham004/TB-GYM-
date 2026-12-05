import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, map } from 'rxjs';
import type {
  AcceptLegalDocumentRequest,
  BodyDataConsentDocumentView,
  BodyDataConsentView,
} from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';

/** The published body-data consent a trainee says yes to (PRG-017): the version's own sentence and its page. */
export interface BodyDataDocument {
  readonly id: string;
  readonly version: string;
  /** The sentence beside the yes, the published version's own words. */
  readonly statement: string;
  /** The app's own page for the version, opened in a new tab so the sheet stays as it was. */
  readonly link: string;
  /** Asked in each space: the acceptance names TB Gym's own space. */
  readonly inTheHouse: boolean;
}

/** Whether the next weigh-in, measurement or photo waits for the yes, and the version to accept when it does. */
export interface BodyDataConsent {
  readonly due: boolean;
  readonly document: BodyDataDocument | null;
}

export function toBodyDataDocument(view: BodyDataConsentDocumentView): BodyDataDocument {
  return {
    id: view.documentVersionId,
    version: view.version,
    statement: view.acceptanceStatement,
    link: `/legal/${encodeURIComponent(view.documentVersionId)}`,
    inTheHouse: view.inTheHouse,
  };
}

/** Due only with a document to show: a yes cannot be asked without the words it says yes to. */
export function toBodyDataConsent(view: BodyDataConsentView): BodyDataConsent {
  const document = view.due && view.document ? toBodyDataDocument(view.document) : null;
  return { due: document !== null, document };
}

/**
 * The body-data yes's two calls (the trainee fix plan's CX43b, on CX43a's routes): whether the yes is due, and the
 * acceptance. Kept out of `ApiClient`, which is in every page's first download, so they load with the sheets that ask.
 * The server decides: its read answers not due outside TB Gym's own space, and every write asks the gate again.
 */
@Injectable({ providedIn: 'root' })
export class BodyDataConsentApi {
  private readonly http = inject(HttpClient);
  private readonly csrf = inject(CsrfService);

  read(): Promise<BodyDataConsent> {
    return firstValueFrom(
      this.http
        .get<BodyDataConsentView>('/api/progress/me/body-data-consent')
        .pipe(map(toBodyDataConsent)),
    );
  }

  /**
   * Records the yes to this version: once per person, or in TB Gym's own space (`houseId`) for a version asked in
   * each space. A fresh antiforgery token first, as the sheets' writes take one. The server answers 404 for a version
   * no longer in force.
   */
  async accept(document: BodyDataDocument, houseId: string | null): Promise<void> {
    await this.csrf.refresh();
    const request: AcceptLegalDocumentRequest = {
      documentVersionId: document.id,
      tenantId: document.inTheHouse ? houseId : null,
    };
    await firstValueFrom(this.http.post<unknown>('/api/legal/consents', request));
  }
}
