import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  ClientTargetsList,
  CreateMealPlanDraftRequest,
  HouseMealPlanListingView,
  MacroSplitView,
  MealPlanDraftSaveView,
  MealPlanDraftSummary,
  MealPlanDraftView,
  MealPlanTemplateDetail,
  MealPlanTemplatePage,
  MealPlanTemplateSummary,
  MealPlanVersionView,
  OfferHouseMealPlanRequest,
  PublishMealPlanDraftRequest,
  RecipePage,
  SaveMealPlanDraftRequest,
  WithdrawHouseMealPlanRequest,
} from '../../core/api/generated';

/**
 * The meal-plan list and builder's reads and writes (C7, R4.4a): plans, versions, published recipes
 * and the coach's own drafts (NUT-013). Kept out of `ApiClient`, like `ProgramBuilderApi`, so they
 * load only with these pages rather than in every page's initial bundle.
 */
@Injectable({ providedIn: 'root' })
export class MealPlanApi {
  private readonly http = inject(HttpClient);

  listPlans(skip: number, take: number): Observable<MealPlanTemplatePage> {
    return this.http.get<MealPlanTemplatePage>('/api/nutrition/meal-plans', {
      params: new HttpParams().set('skip', skip).set('take', take),
    });
  }

  /** One plan with every version, newest first, and the caller's own draft of it, if any. */
  getPlan(planId: string): Observable<MealPlanTemplateDetail> {
    return this.http.get<MealPlanTemplateDetail>(`/api/nutrition/meal-plans/${planId}`);
  }

  getVersion(versionId: string): Observable<MealPlanVersionView> {
    return this.http.get<MealPlanVersionView>(`/api/nutrition/meal-plan-versions/${versionId}`);
  }

  /**
   * Recipes a plan may hold, each at its newest published version, a page at a time by name; every word of
   * `query` is found in each (WEA-14).
   */
  listPublishedRecipes(query: string, skip: number, take: number): Observable<RecipePage> {
    let params = new HttpParams().set('published', true).set('skip', skip).set('take', take);
    const text = query.trim();
    if (text) params = params.set('query', text);
    return this.http.get<RecipePage>('/api/nutrition/recipes', { params });
  }

  /** The caller's own drafts, newest change first: new plans and changes to saved ones. */
  listDrafts(): Observable<MealPlanDraftSummary[]> {
    return this.http.get<MealPlanDraftSummary[]>('/api/nutrition/meal-plan-drafts');
  }

  getDraft(draftId: string): Observable<MealPlanDraftView> {
    return this.http.get<MealPlanDraftView>(`/api/nutrition/meal-plan-drafts/${draftId}`);
  }

  createDraft(request: CreateMealPlanDraftRequest): Observable<MealPlanDraftSaveView> {
    return this.http.post<MealPlanDraftSaveView>('/api/nutrition/meal-plan-drafts', request);
  }

  saveDraft(draftId: string, request: SaveMealPlanDraftRequest): Observable<MealPlanDraftSaveView> {
    return this.http.put<MealPlanDraftSaveView>(
      `/api/nutrition/meal-plan-drafts/${draftId}`,
      request,
    );
  }

  discardDraft(draftId: string, version: number): Observable<void> {
    return this.http.post<void>(`/api/nutrition/meal-plan-drafts/${draftId}/discard`, { version });
  }

  /** The draft becomes the plan's next version, published, and is removed. */
  publishDraft(
    draftId: string,
    request: PublishMealPlanDraftRequest,
  ): Observable<MealPlanTemplateSummary> {
    return this.http.post<MealPlanTemplateSummary>(
      `/api/nutrition/meal-plan-drafts/${draftId}/publish`,
      request,
    );
  }

  /**
   * "Fill in fat and carbs" (critique B5c2): the server's macro split (NUT-008) for the daily target,
   * worked out and recorded nowhere. A client's weight, when the coach started from their targets,
   * adds the warnings that need it.
   */
  macroSplit(request: MacroSplitRequest): Observable<MacroSplitView> {
    let params = new HttpParams()
      .set('calorieTarget', request.calorieTarget)
      .set('proteinGrams', request.proteinGrams)
      .set('fatPercentage', request.fatPercentage);
    if (request.bodyweightKilograms !== null) {
      params = params.set('bodyweightKilograms', request.bodyweightKilograms);
    }
    if (request.isEnergyDeficit) params = params.set('isEnergyDeficit', true);
    return this.http.get<MacroSplitView>('/api/nutrition/macro-split', { params });
  }

  /** "Start from a client's targets": the caller's current clients with Nutrition, each with their latest targets. */
  listClientTargets(): Observable<ClientTargetsList> {
    return this.http.get<ClientTargetsList>('/api/nutrition/client-targets');
  }

  /**
   * The meal plans TB Gym's own space offers its trainees (MP4a, NUT-020), offered first, then withdrawn ones. Asked
   * only in TB Gym's own space: every route answers 404 anywhere else, and the server lets its staff alone write.
   */
  listHouseOffers(): Observable<HouseMealPlanListingView[]> {
    return this.http.get<HouseMealPlanListingView[]>('/api/nutrition/house-meal-plans');
  }

  /** Offers a plan to the trainees, changes its offer, or offers it again. */
  offerToTrainees(
    planId: string,
    request: OfferHouseMealPlanRequest,
  ): Observable<HouseMealPlanListingView> {
    return this.http.put<HouseMealPlanListingView>(
      `/api/nutrition/meal-plans/${encodeURIComponent(planId)}/house-listing`,
      request,
    );
  }

  /** Stops offering it; trainees who started it keep their copy. */
  stopOffering(
    planId: string,
    request: WithdrawHouseMealPlanRequest,
  ): Observable<HouseMealPlanListingView> {
    return this.http.post<HouseMealPlanListingView>(
      `/api/nutrition/meal-plans/${encodeURIComponent(planId)}/house-listing/withdraw`,
      request,
    );
  }
}

/** What "Fill in fat and carbs" asks the server; the weight is a client's, when one was started from. */
export interface MacroSplitRequest {
  calorieTarget: number;
  proteinGrams: number;
  fatPercentage: number;
  bodyweightKilograms: number | null;
  isEnergyDeficit: boolean;
}
