import type { TenantMembership } from '../api/api.models';

/**
 * The account's membership as a client of the house, TB Gym's own space (`isHouse`), when it trains with TB Gym. A
 * house Owner or Coach holds the house too, as staff: that membership is not this one.
 */
export function houseClientMembership(
  memberships: readonly TenantMembership[],
): TenantMembership | undefined {
  return memberships.find(
    (membership) => membership.isHouse === true && membership.role === 'Client',
  );
}
