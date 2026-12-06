import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  AddFoodLogEntryRequest,
  ChooseOwnTargetRequest,
  FoodLogDayView,
  FoodLogFoodPage,
  OwnNumbersPreferenceView,
  OwnNumbersView,
  RemoveFoodLogEntryRequest,
  SetOwnNumbersRequest,
  WorkOutOwnTargetRequest,
} from '../../core/api/generated';

/**
 * Food's calls (the trainee fix plan's CX17b1 and CX17b2, on CX17a's calorie log, CX39a's numbers and CX39b's weekly
 * moves), kept out of
 * `ApiClient`, which is in every page's first download, so they load with Food. The server decides who may: its food
 * routes answer 404 outside TB Gym's own space and to anyone who is not its self-directed trainee, 403 with no tier.
 * The callers take a fresh antiforgery token before each write (`CsrfService.refresh()`).
 */
@Injectable({ providedIn: 'root' })
export class FoodApi {
  private readonly http = inject(HttpClient);

  /** The house's today, the week holding it, and what the plan holds of Food. */
  day(): Promise<FoodLogDayView> {
    return firstValueFrom(this.http.get<FoodLogDayView>('/api/nutrition/me/food-log'));
  }

  /** TB Gym's foods by name, a page at a time. */
  foods(query: string, take = 25): Promise<FoodLogFoodPage> {
    let params = new HttpParams().set('take', take);
    if (query.trim() !== '') params = params.set('query', query.trim());
    return firstValueFrom(this.http.get<FoodLogFoodPage>('/api/nutrition/me/foods', { params }));
  }

  /** Adds an item; the answer is its day as it now reads. */
  add(request: AddFoodLogEntryRequest): Promise<FoodLogDayView> {
    return firstValueFrom(
      this.http.post<FoodLogDayView>('/api/nutrition/me/food-log/entries', request),
    );
  }

  /** Takes an item back; the answer is its day as it now reads. */
  remove(entryId: string, idempotencyKey: string): Promise<FoodLogDayView> {
    const request: RemoveFoodLogEntryRequest = { idempotencyKey };
    return firstValueFrom(
      this.http.post<FoodLogDayView>(
        `/api/nutrition/me/food-log/entries/${encodeURIComponent(entryId)}/remove`,
        request,
      ),
    );
  }

  /** Numbers off or on, with the version the read gave (null before the first change). */
  numbers(numbersOff: boolean, version: number | null): Promise<OwnNumbersPreferenceView> {
    const request: SetOwnNumbersRequest = { numbersOff, version };
    return firstValueFrom(
      this.http.put<OwnNumbersPreferenceView>('/api/nutrition/me/numbers', request),
    );
  }

  /** Pro's and Max's numbers (CX39a): the target in force, the set-up's starting values, what is missing, the week. */
  target(): Promise<OwnNumbersView> {
    return firstValueFrom(this.http.get<OwnNumbersView>('/api/nutrition/me/target'));
  }

  /** Works a target out from the set-up's answers and keeps it; the answer is the numbers as they now read. */
  workOut(request: WorkOutOwnTargetRequest): Promise<OwnNumbersView> {
    return firstValueFrom(this.http.post<OwnNumbersView>('/api/nutrition/me/target', request));
  }

  /** Keeps a number of the person's own over the worked-out target in force. */
  chooseOwn(request: ChooseOwnTargetRequest): Promise<OwnNumbersView> {
    return firstValueFrom(this.http.post<OwnNumbersView>('/api/nutrition/me/target/own', request));
  }

  /** Weighs this house week of the worked-out target once (CX39b, L122), when the read says it is due. */
  weeklyCheck(): Promise<OwnNumbersView> {
    return firstValueFrom(
      this.http.post<OwnNumbersView>('/api/nutrition/me/target/weekly-check', {}),
    );
  }
}
