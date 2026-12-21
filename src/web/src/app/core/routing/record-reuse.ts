import { Injectable } from '@angular/core';
import { type ActivatedRouteSnapshot, BaseRouteReuseStrategy } from '@angular/router';

/**
 * The router's own reuse, except that a route whose own data sets `newForEachParams` is built again
 * when its parameters change. A client's record reads its client once, so a link from one record to
 * another of the same person (a returning client's earlier record, a former one's current, F10)
 * opens a new record rather than the old one under a new address.
 */
@Injectable()
export class RecordReuseStrategy extends BaseRouteReuseStrategy {
  override shouldReuseRoute(
    future: ActivatedRouteSnapshot,
    current: ActivatedRouteSnapshot,
  ): boolean {
    if (!super.shouldReuseRoute(future, current)) return false;
    if (future.routeConfig?.data?.['newForEachParams'] !== true) return true;
    const keys = new Set([...Object.keys(future.params), ...Object.keys(current.params)]);
    return [...keys].every((key) => future.params[key] === current.params[key]);
  }
}
