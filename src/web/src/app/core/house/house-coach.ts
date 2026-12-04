import type { HouseCoachCardView } from '../api/generated';

/** TB Gym's coach as the card names them (CX19c): the first name and up to two lines, as the admin typed them. */
export interface HouseCoach {
  readonly firstName: string;
  readonly lineOne: string | null;
  readonly lineTwo: string | null;
}

/** The card from the server's words, or null when it names nobody. */
export function toHouseCoach(view: HouseCoachCardView | null | undefined): HouseCoach | null {
  const firstName = view?.firstName?.trim();
  if (!view || !firstName) return null;
  return {
    firstName,
    lineOne: view.lineOne?.trim() || null,
    lineTwo: view.lineTwo?.trim() || null,
  };
}
