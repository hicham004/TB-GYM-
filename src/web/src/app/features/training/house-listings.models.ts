import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from '../../core/api/api-error';
import type {
  HouseProgramLevel,
  HouseProgramListingView,
  HouseProgramPlace,
  OfferHouseProgramRequest,
  ProgramTemplateSummary,
  TrainingLoadRoundingMode,
  TrainingLoadUnit,
} from '../../core/api/generated';
import type { StatusPillTone } from '../../ui/status-pill';
import { numeric, nullableNumeric } from './training-builder.models';
import { unitLabel } from './training-program.models';

/**
 * TB Gym's programs for its trainees, as its staff mark them (TRN-034, notes plans N9c3 and N9c4): a published
 * program offered with whom it suits, its place in a run of blocks and how its loads round, and since trainee
 * plan CX19 six facts the shelf and the first run's match read (a promise, minutes a session, a level, a place,
 * Start here and the order trainees read). The server checks every term again and answers 404 outside the
 * house; these mirror its rules so a refusal is rare.
 */

/** The server's limits on a listing's terms (`HouseProgramRules`). */
export const LISTING_LIMITS = {
  suits: 200,
  runName: 80,
  maxRunPosition: 52,
  maxIncrement: 50,
  defaultIncrement: 2.5,
  promise: 120,
  minMinutes: 10,
  maxMinutes: 180,
  maxShelfOrder: 99,
  /** What trainees read about it (TRN-042), each line break one character, as the server counts it. */
  about: 600,
} as const;

export const DEFAULT_ROUNDING: TrainingLoadRoundingMode = 'Nearest';

/** One program as the house offers it, or offered once and withdrawn. */
export interface HouseListing {
  readonly listingId: string;
  readonly templateId: string;
  readonly name: string;
  /** The latest published version, which a trainee's Start copies; null if none was ever published. */
  readonly templateVersionId: string | null;
  readonly weeks: number | null;
  /** Null when the program mixes kg and lb, or has no published version. */
  readonly loadUnit: TrainingLoadUnit | null;
  readonly mixesUnits: boolean;
  /** Its latest published version works a weight out from a max, which keeps it from under Start here. */
  readonly needsMax: boolean;
  readonly suits: string;
  readonly promise: string | null;
  readonly minutesPerSession: number | null;
  readonly level: HouseProgramLevel | null;
  readonly place: HouseProgramPlace | null;
  /** The mark as stored: the trainees' read leaves it out while `needsMax`. */
  readonly startsHere: boolean;
  readonly shelfOrder: number | null;
  readonly runName: string | null;
  readonly runPosition: number | null;
  readonly loadIncrement: number;
  readonly loadRoundingMode: TrainingLoadRoundingMode;
  readonly isOffered: boolean;
  readonly timesStarted: number;
  /** The follows of it as TB Gym's starter, free on any plan (TRN-038, CX11a1). */
  readonly timesFollowed: number;
  readonly version: number;
  /**
   * The days the shortest Pro option on sale leaves to start it (SUB-022, trainee plan CX20a1): 0 when the block is
   * longer than the plan; null with no option on sale, for Start here or a program never published.
   */
  readonly startDays: number | null;
  /** The server's word that those days are few (seven or fewer, `HouseProgramRules`): the staff are warned. */
  readonly startsTight: boolean;
  /** That option by its id, its plan's name and its own label, as the staff named them. */
  readonly shortestPassOfferId: string | null;
  readonly shortestPassPlanName: string | null;
  readonly shortestPassLabel: string | null;
  /** What trainees read about the program (TRN-042, trainee plan CX20a3), its line breaks kept; null for none. */
  readonly about: string | null;
}

export function toHouseListing(view: HouseProgramListingView): HouseListing {
  return {
    listingId: view.listingId,
    templateId: view.templateId,
    name: view.templateName,
    templateVersionId: view.templateVersionId,
    weeks: nullableNumeric(view.weeks),
    loadUnit: view.loadUnit,
    mixesUnits: view.mixesUnits,
    needsMax: view.needsMax,
    suits: view.suits,
    promise: view.promise?.trim() || null,
    minutesPerSession: nullableNumeric(view.minutesPerSession),
    level: view.level,
    place: view.place,
    startsHere: view.startsHere,
    shelfOrder: nullableNumeric(view.shelfOrder),
    runName: view.runName,
    runPosition: nullableNumeric(view.runPosition),
    loadIncrement: numeric(view.loadIncrement),
    loadRoundingMode: view.loadRoundingMode,
    isOffered: view.isOffered,
    timesStarted: numeric(view.timesStarted),
    timesFollowed: numeric(view.timesFollowed),
    version: numeric(view.version),
    startDays: nullableNumeric(view.startDays),
    startsTight: view.startsTight === true,
    shortestPassOfferId: view.shortestPassOfferId ?? null,
    shortestPassPlanName: view.shortestPassPlanName?.trim() || null,
    shortestPassLabel: view.shortestPassLabel?.trim() || null,
    about: view.about?.trim() || null,
  };
}

// ---------- the rows ----------

export interface ListingRow {
  readonly id: string;
  readonly templateId: string;
  readonly name: string;
  readonly link: readonly string[];
  readonly offered: boolean;
  readonly pill: { readonly label: string; readonly tone: StatusPillTone };
  /** "Start here" beside "Offered", while an offered program holds its place's Start here. */
  readonly startHerePill: { readonly label: string; readonly tone: StatusPillTone } | null;
  /** "Block 2 of Strength Base", or null for a program on its own. */
  readonly block: string | null;
  /** "Order 1", or null with no order. */
  readonly order: string | null;
  readonly promise: string | null;
  readonly suits: string;
  readonly weeks: string;
  /** "about 45 minutes", the level and the place, each null while not set. */
  readonly minutes: string | null;
  readonly level: string | null;
  readonly place: string | null;
  readonly rounding: string;
  readonly started: string;
  /** "Started free 3 times": the starter's follows, on a Start here row or one followed before (CX11b1). */
  readonly followed: string | null;
  readonly archived: boolean;
  readonly mixesUnits: boolean;
  /** Why an offered Start here program is not under Start here: its newest version needs a max. */
  readonly notStartingHere: string | null;
  /** The shortest Pro option leaves few days to start it (D2, trainee plan CX20b9); none on a withdrawn row. */
  readonly startWarning: string | null;
  /** The accessible names of the row's actions: each starts with the words on the button. */
  readonly editLabel: string;
  readonly withdrawLabel: string;
  readonly offerAgainLabel: string;
}

export function weeksWords(weeks: number): string {
  return weeks === 1 ? $localize`1 week` : $localize`${weeks}:count: weeks`;
}

export function blockWords(runName: string | null, runPosition: number | null): string | null {
  return runName && runPosition !== null
    ? $localize`Block ${runPosition}:place: of ${runName}:run:`
    : null;
}

/** Assign program's rounding words: Nearest, Down or Up. */
export function roundingModeWord(mode: TrainingLoadRoundingMode): string {
  switch (mode) {
    case 'Down':
      return $localize`down`;
    case 'Up':
      return $localize`up`;
    default:
      return $localize`nearest`;
  }
}

/** "Loads rounded to 2.5 kg, nearest": the unit is the program's own, left out when it has none. */
export function roundingLine(
  increment: number,
  mode: TrainingLoadRoundingMode,
  unit: TrainingLoadUnit | null,
): string {
  const step = unit ? `${increment} ${unitLabel(unit)}` : `${increment}`;
  return $localize`Loads rounded to ${step}:step:, ${roundingModeWord(mode)}:mode:`;
}

/** "kg · rounded to the nearest 2.5", the hint of the folded rounding, as Assign program writes it. */
export function roundingHint(
  increment: number | null,
  mode: TrainingLoadRoundingMode,
  unit: TrainingLoadUnit | null,
): string {
  const unitWord = unit ? unitLabel(unit) : null;
  if (increment === null) return unitWord ?? '';
  const direction =
    mode === 'Down' ? $localize`down` : mode === 'Up' ? $localize`up` : $localize`to the nearest`;
  const rounded = $localize`rounded ${direction}:mode: ${increment}:step:`;
  return unitWord ? `${unitWord} · ${rounded}` : rounded;
}

/** "about 45 minutes": how long a session takes, rests included, as the staff typed it. */
export function minutesWords(minutes: number): string {
  return $localize`about ${minutes}:minutes: minutes`;
}

/** A level as the staff's list names it. */
export function listingLevelWords(level: HouseProgramLevel): string {
  return level === 'UsedABarbell' ? $localize`Has used a barbell` : $localize`New to the gym`;
}

/** A place as the staff's list names it. */
export function listingPlaceWords(place: HouseProgramPlace): string {
  return place === 'Home' ? $localize`At home` : $localize`At a gym`;
}

export function startedWords(times: number): string {
  if (times === 0) return $localize`Not started yet`;
  return times === 1 ? $localize`Started once` : $localize`Started ${times}:count: times`;
}

/** How often trainees followed it as TB Gym's starter, free (TRN-038): "Started free 3 times". */
export function followedWords(times: number): string {
  if (times === 0) return $localize`Not started free yet`;
  return times === 1 ? $localize`Started free once` : $localize`Started free ${times}:count: times`;
}

function listingWeeks(listing: HouseListing): string {
  if (listing.weeks === null || listing.templateVersionId === null) {
    return $localize`Not published yet`;
  }
  const weeks = weeksWords(listing.weeks);
  return listing.loadUnit ? `${weeks} · ${unitLabel(listing.loadUnit)}` : weeks;
}

export function listingRow(
  listing: HouseListing,
  templates: readonly ProgramTemplateSummary[],
): ListingRow {
  const template = templates.find((item) => item.id === listing.templateId);
  return {
    id: listing.listingId,
    templateId: listing.templateId,
    name: listing.name,
    link: ['/training/programs', listing.templateId],
    offered: listing.isOffered,
    pill: listing.isOffered
      ? { label: $localize`Offered`, tone: 'success' }
      : { label: $localize`Withdrawn`, tone: 'neutral' },
    // The kit's pill has no accent tone: info sets Start here apart from Offered.
    startHerePill:
      listing.isOffered && listing.startsHere
        ? { label: $localize`Start here`, tone: 'info' }
        : null,
    block: blockWords(listing.runName, listing.runPosition),
    order: listing.shelfOrder === null ? null : $localize`Order ${listing.shelfOrder}:order:`,
    promise: listing.promise,
    suits: listing.suits,
    weeks: listingWeeks(listing),
    minutes: listing.minutesPerSession === null ? null : minutesWords(listing.minutesPerSession),
    level: listing.level === null ? null : listingLevelWords(listing.level),
    place: listing.place === null ? null : listingPlaceWords(listing.place),
    rounding: roundingLine(listing.loadIncrement, listing.loadRoundingMode, listing.loadUnit),
    started: startedWords(listing.timesStarted),
    followed:
      listing.startsHere || listing.timesFollowed > 0 ? followedWords(listing.timesFollowed) : null,
    archived: template?.isArchived === true,
    mixesUnits: listing.mixesUnits,
    notStartingHere:
      listing.isOffered && listing.startsHere && listing.needsMax
        ? $localize`Its latest version works weights out from a max, so nobody can start it now. Publish a version with typed weights, or make another program the starter.`
        : null,
    startWarning: listing.isOffered ? startWarning(listing) : null,
    editLabel: $localize`Edit for trainees, ${listing.name}:program:`,
    withdrawLabel: $localize`Withdraw, ${listing.name}:program:`,
    offerAgainLabel: $localize`Offer again, ${listing.name}:program:`,
  };
}

// ---------- the days a plan leaves to start a program ----------

/**
 * The staff's warning when the shortest Pro option on sale leaves few days to start a program (D2: a plan is sold at
 * least a week longer than its programs; T16b and the lead's calls L240 and L245), or null when the server does not
 * call it tight or a fact is missing. The days and what counts as few are the server's (`HouseProgramRules`): this
 * only words them. A program to start here needs no plan and never warns. Nothing is refused for it.
 */
export function startWarning(
  listing: Pick<
    HouseListing,
    | 'name'
    | 'startsHere'
    | 'startsTight'
    | 'startDays'
    | 'shortestPassPlanName'
    | 'shortestPassLabel'
  >,
): string | null {
  const days = listing.startDays;
  const plan = listing.shortestPassPlanName?.trim();
  const label = listing.shortestPassLabel?.trim();
  if (!listing.startsTight || listing.startsHere || days === null || !plan || !label) return null;
  // The plan and the option as an ask's line joins them ("Pro, 4 weeks"), written here and not imported.
  const option = $localize`${plan}:plan:, ${label}:option:`;
  const program = listing.name;
  if (days <= 0) {
    return $localize`With ${option}:option:, a trainee can never start ${program}:program:: the block is longer than the plan. Sell a plan at least a week longer than the block.`;
  }
  if (days === 1) {
    return $localize`With ${option}:option:, a trainee can start ${program}:program: only on the day the plan is booked. Sell a plan at least a week longer than the block.`;
  }
  return $localize`With ${option}:option:, a trainee can start ${program}:program: only in the plan’s first ${days}:days: days. Sell a plan at least a week longer than the block.`;
}

/** Plans you sell's one line: the option it counts against, by its id, and the warning's words. */
export interface TightestStart {
  readonly offerId: string;
  readonly words: string;
}

/**
 * The one line Plans you sell shows in the house (the lead's call L246): among the offered programs the server
 * calls tight, the one with the fewest days to start, the list's order breaking a tie, since a plan a week longer
 * than that block clears every shorter one too. Null with none.
 */
export function tightestStartWarning(listings: readonly HouseListing[]): TightestStart | null {
  let tightest: { days: number; line: TightestStart } | null = null;
  for (const listing of listings) {
    if (!listing.isOffered || listing.startDays === null || !listing.shortestPassOfferId) continue;
    const words = startWarning(listing);
    if (words === null || (tightest !== null && listing.startDays >= tightest.days)) continue;
    tightest = { days: listing.startDays, line: { offerId: listing.shortestPassOfferId, words } };
  }
  return tightest?.line ?? null;
}

// ---------- what can be offered ----------

function isPublished(template: ProgramTemplateSummary): boolean {
  return template.versions.some((version) => version.isPublished);
}

/** Published programs not archived and not listed yet, even withdrawn: a listed one changes from its row. */
export function offerableTemplates(
  templates: readonly ProgramTemplateSummary[],
  listings: readonly HouseListing[],
): ProgramTemplateSummary[] {
  const listed = new Set(listings.map((listing) => listing.templateId));
  return templates.filter(
    (template) => !template.isArchived && isPublished(template) && !listed.has(template.id),
  );
}

/** Why Offer a program has nothing to offer, or null when it has. */
export function nothingToOffer(
  templates: readonly ProgramTemplateSummary[],
  listings: readonly HouseListing[],
): string | null {
  if (offerableTemplates(templates, listings).length > 0) return null;
  return templates.some((template) => !template.isArchived && isPublished(template))
    ? $localize`Every published program is listed here already.`
    : $localize`Publish a program first.`;
}

// ---------- the terms, as typed ----------

/** What the sheet holds: the numbers are null while their box is empty or not a number. */
export interface ListingTerms {
  readonly suits: string;
  readonly runName: string;
  readonly runPosition: number | null;
  readonly loadIncrement: number | null;
  readonly loadRoundingMode: TrainingLoadRoundingMode;
  readonly promise: string;
  readonly minutesPerSession: number | null;
  readonly level: HouseProgramLevel | null;
  readonly place: HouseProgramPlace | null;
  readonly startsHere: boolean;
  readonly shelfOrder: number | null;
  /** What trainees read about it, as typed: line breaks kept. */
  readonly about: string;
}

export type ListingErrors = Readonly<Record<string, readonly string[]>>;

/** Trimmed, with each run of spaces made one, as the server matches a run's name. */
export function singleSpaced(value: string): string {
  return value.trim().replace(/ {2,}/g, ' ');
}

function hasTwoDecimalsAtMost(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

/** A control character, a tab or a line break, which the server refuses in a one-line fact. */
const CONTROL_CHARACTER = /\p{Cc}/u;

/**
 * A run's later block (its block 2 or more): it follows its first block, so it takes no order of its own and
 * the sheet hides the box.
 */
export function isLaterBlock(terms: Pick<ListingTerms, 'runName' | 'runPosition'>): boolean {
  return singleSpaced(terms.runName) !== '' && terms.runPosition !== null && terms.runPosition > 1;
}

/** The server's checks (`HouseProgramRules.Terms`), in its words, so a refusal is rare. */
export function termsErrors(terms: ListingTerms): ListingErrors {
  const errors: Record<string, string[]> = {};
  const suits = terms.suits.trim();
  if (suits === '') {
    errors['suits'] = [$localize`Say in one line whom this program suits.`];
  } else if (suits.length > LISTING_LIMITS.suits) {
    errors['suits'] = [
      $localize`Keep whom it suits to ${LISTING_LIMITS.suits}:limit: characters or fewer.`,
    ];
  }
  const run = singleSpaced(terms.runName);
  if (run.length > LISTING_LIMITS.runName) {
    errors['runName'] = [
      $localize`Keep the run’s name to ${LISTING_LIMITS.runName}:limit: characters or fewer.`,
    ];
  }
  // A place counts only beside a run, as the server says.
  if (run === '') {
    if (terms.runPosition !== null) {
      errors['runName'] = [
        $localize`Name the run this block belongs to, or leave its place empty.`,
      ];
    }
  } else {
    const place = terms.runPosition;
    if (place === null) {
      errors['runPosition'] = [$localize`Say which block of the run this is: 1 for the first.`];
    } else if (!Number.isInteger(place) || place < 1 || place > LISTING_LIMITS.maxRunPosition) {
      errors['runPosition'] = [
        $localize`A block’s place in its run is a whole number from 1 to ${LISTING_LIMITS.maxRunPosition}:max:.`,
      ];
    }
  }
  const step = terms.loadIncrement;
  if (
    step === null ||
    !Number.isFinite(step) ||
    step <= 0 ||
    step > LISTING_LIMITS.maxIncrement ||
    !hasTwoDecimalsAtMost(step)
  ) {
    errors['loadIncrement'] = [
      $localize`Round loads to a step above 0 and at most ${LISTING_LIMITS.maxIncrement}:max:, with two decimals at most.`,
    ];
  }
  // The six facts of trainee plan CX19, each optional.
  const promise = terms.promise.trim();
  if (CONTROL_CHARACTER.test(promise)) {
    errors['promise'] = [$localize`Keep the promise to one line.`];
  } else if (promise.length > LISTING_LIMITS.promise) {
    errors['promise'] = [
      $localize`Keep the promise to ${LISTING_LIMITS.promise}:limit: characters or fewer.`,
    ];
  }
  const minutes = terms.minutesPerSession;
  if (
    minutes !== null &&
    (!Number.isInteger(minutes) ||
      minutes < LISTING_LIMITS.minMinutes ||
      minutes > LISTING_LIMITS.maxMinutes)
  ) {
    errors['minutesPerSession'] = [
      $localize`A session’s minutes are a whole number from ${LISTING_LIMITS.minMinutes}:min: to ${LISTING_LIMITS.maxMinutes}:max:.`,
    ];
  }
  if (terms.startsHere) {
    if (terms.level !== 'NewToTheGym') {
      errors['startsHere'] = [
        $localize`A program to start here is for people new to the gym. Set its level first.`,
      ];
    } else if (terms.place === null) {
      errors['startsHere'] = [$localize`Say whether it is done at a gym or at home.`];
    } else if (run !== '') {
      errors['startsHere'] = [
        $localize`A program to start here stands on its own. Take it out of its run first.`,
      ];
    }
  }
  // A later block's box is hidden and sends nothing, so only a shown order is checked.
  const order = terms.shelfOrder;
  if (
    order !== null &&
    !isLaterBlock(terms) &&
    (!Number.isInteger(order) || order < 1 || order > LISTING_LIMITS.maxShelfOrder)
  ) {
    errors['shelfOrder'] = [
      $localize`The order is a whole number from 1 to ${LISTING_LIMITS.maxShelfOrder}:max:.`,
    ];
  }
  // TRN-042: optional, its ends trimmed, every line break kept and counted as one character.
  if (aboutText(terms.about).length > LISTING_LIMITS.about) {
    errors['about'] = [
      $localize`Keep what trainees read about it to ${LISTING_LIMITS.about}:limit: characters or fewer.`,
    ];
  }
  return errors;
}

/** What trainees read about it as it is sent: each line ending one line break, the ends trimmed (L242). */
function aboutText(value: string): string {
  return value.replace(/\r\n?/g, '\n').trim();
}

/**
 * The PUT's body: a run's place only beside a run, every fact (a change sends them all, so one left out is
 * cleared), no order on a run's later block, and the version of any listing there is (null for none).
 */
export function offerRequest(
  terms: ListingTerms,
  version: number | null,
): OfferHouseProgramRequest {
  const run = singleSpaced(terms.runName);
  const promise = terms.promise.trim();
  const about = aboutText(terms.about);
  return {
    suits: terms.suits.trim(),
    runName: run === '' ? null : run,
    runPosition: run === '' ? null : terms.runPosition,
    loadIncrement: terms.loadIncrement,
    loadRoundingMode: terms.loadRoundingMode,
    version,
    promise: promise === '' ? null : promise,
    minutesPerSession: terms.minutesPerSession,
    level: terms.level,
    place: terms.place,
    startsHere: terms.startsHere,
    shelfOrder: isLaterBlock(terms) ? null : terms.shelfOrder,
    about: about === '' ? null : about,
  };
}

/** The terms a listing has now, or the defaults for a new one. */
export function listingTerms(listing: HouseListing | null): ListingTerms {
  return listing
    ? {
        suits: listing.suits,
        runName: listing.runName ?? '',
        runPosition: listing.runPosition,
        loadIncrement: listing.loadIncrement,
        loadRoundingMode: listing.loadRoundingMode,
        promise: listing.promise ?? '',
        minutesPerSession: listing.minutesPerSession,
        level: listing.level,
        place: listing.place,
        startsHere: listing.startsHere,
        shelfOrder: listing.shelfOrder,
        about: listing.about ?? '',
      }
    : {
        suits: '',
        runName: '',
        runPosition: null,
        loadIncrement: LISTING_LIMITS.defaultIncrement,
        loadRoundingMode: DEFAULT_ROUNDING,
        promise: '',
        minutesPerSession: null,
        level: null,
        place: null,
        startsHere: false,
        shelfOrder: null,
        about: '',
      };
}

// ---------- refusals ----------

/** A refusal: under its field or in the summary, and whether the section's list is out of date. */
export interface ListingRefusal {
  readonly field: string | null;
  readonly message: string;
  readonly stale: boolean;
}

// The level and place are chosen, never typed, so the server's word on either goes to the summary.
const FIELDS = [
  'suits',
  'promise',
  'about',
  'minutesPerSession',
  'startsHere',
  'shelfOrder',
  'runName',
  'runPosition',
  'loadIncrement',
  'loadRoundingMode',
  'templateId',
];

function body(error: unknown): { code?: string; message?: string } | null {
  return error instanceof HttpErrorResponse
    ? ((error.error as { code?: string; message?: string } | null) ?? null)
    : null;
}

/** A 400 about one of the fields, in the server's words, which are written for the staff. */
function fieldRefusal(error: unknown): { field: string; message: string } | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 400) return null;
  const errors = (error.error as { errors?: Record<string, string[]> } | null)?.errors;
  for (const field of FIELDS) {
    const pascal = field.charAt(0).toUpperCase() + field.slice(1);
    const message = errors?.[field]?.[0] ?? errors?.[pascal]?.[0];
    if (message) return { field, message };
  }
  return null;
}

const CHANGED_MEANWHILE = () =>
  $localize`Someone changed this program’s terms meanwhile. Read them again.`;
const GONE = () =>
  $localize`This program isn’t listed here any more. The list has been read again.`;

/** Why a Save was refused, and where to say it. */
export function offerRefusal(error: unknown, offering: boolean): ListingRefusal {
  const field = fieldRefusal(error);
  if (field) return { ...field, stale: false };
  const refused = body(error);
  if (error instanceof HttpErrorResponse && error.status === 409) {
    if (refused?.code === 'house_program_run_position_taken' && refused.message) {
      return { field: 'runPosition', message: refused.message, stale: false };
    }
    // Another offered program is Start here at that place: said under the box, naming it.
    if (refused?.code === 'house_program_start_here_taken' && refused.message) {
      return { field: 'startsHere', message: refused.message, stale: false };
    }
    if (refused?.code === 'concurrency_conflict') {
      return { field: null, message: CHANGED_MEANWHILE(), stale: true };
    }
  }
  if (error instanceof HttpErrorResponse && error.status === 404) {
    return { field: null, message: GONE(), stale: true };
  }
  return {
    field: null,
    message: apiErrorMessage(
      error,
      offering
        ? $localize`The program couldn’t be offered. Try again.`
        : $localize`Your changes couldn’t be saved. Try again.`,
    ),
    stale: false,
  };
}

/** Why a Withdraw was refused; the list is read again when it was out of date. */
export function withdrawRefusal(error: unknown): { message: string; stale: boolean } {
  if (error instanceof HttpErrorResponse && error.status === 409) {
    if (body(error)?.code === 'concurrency_conflict') {
      return { message: CHANGED_MEANWHILE(), stale: true };
    }
  }
  if (error instanceof HttpErrorResponse && error.status === 404) {
    return { message: GONE(), stale: true };
  }
  return {
    message: apiErrorMessage(error, $localize`The program couldn’t be withdrawn. Try again.`),
    stale: false,
  };
}

/** Whether the list's read was answered "not the house", which hides the section for the session. */
export function notTheHouse(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}
