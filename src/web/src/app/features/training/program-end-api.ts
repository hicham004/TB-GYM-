import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type { ProgramEndResult } from '../../core/api/generated';
import { mapProgramEnd, type ProgramEnd } from './program-end.models';

/**
 * A program's end as its read answers it (TRN-050, the trainee fix plan's CX22a, on screen since CX22b): the starter's,
 * which Today's card says on the day it was finished, and a finished house program's, which Training says (CX22c). Kept
 * out of `ApiClient`, which is in every page's first download, so it loads with the page that asks. The server answers
 * 404 to anyone who is not the house's self-directed trainee whom nobody coaches, for a follow with a session not done
 * and for a program not finished. Nothing is written.
 */
@Injectable({ providedIn: 'root' })
export class ProgramEndApi {
  private readonly http = inject(HttpClient);

  /** The end of a follow of TB Gym's starter whose every session is done; null while Training is closed. */
  starterEnd(followId: string): Observable<ProgramEnd | null> {
    return this.http
      .get<ProgramEndResult>(`/api/training/me/starter/${encodeURIComponent(followId)}/end`)
      .pipe(map((result) => (result.isAllowed ? mapProgramEnd(result.end) : null)));
  }

  /** The end of a house program the trainee started and finished (TRN-030); null while Training is closed. */
  programEnd(programId: string): Observable<ProgramEnd | null> {
    return this.http
      .get<ProgramEndResult>(`/api/training/me/programs/${encodeURIComponent(programId)}/end`)
      .pipe(map((result) => (result.isAllowed ? mapProgramEnd(result.end) : null)));
  }
}
