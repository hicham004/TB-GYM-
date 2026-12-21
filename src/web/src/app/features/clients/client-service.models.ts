import { formatDate, formatNumber } from '@angular/common';
import type {
  ClientEnrollment,
  CoachingFeature,
  FeatureAccessDecision,
  FeatureAccessReason,
  ManualPaymentMethod,
  PaymentRecord,
  ProductCatalog,
  SessionEntry,
  SessionPack,
} from '../../core/api/api.models';
import type { HouseTier } from '../../core/api/generated';
import { houseTierName } from '../../core/i18n/house-tier-names';
import type { UiMenuItem } from '../../ui/menu';
import type { SelectOption } from '../../ui/select';
import type { StatusPillTone } from '../../ui/status-pill';
import type { ClientAction } from './client-actions';
import {
  addDays,
  currentEnrollment,
  daysBetween,
  renewalPrompt,
  type PlanEnding,
} from './client-overview.models';

/**
 * A client's Service & access (C3, R3.4b): their plans, what each includes, what has been paid, and
 * what the coach can do about it. Pure functions of the server's answers and the workspace's own
 * date, so every rule here has a fixed test. The server decides every change again (SUB-006 to
 * SUB-008); this only spares the coach a trip to a refusal and says why something is not possible.
 */

export interface ServiceContext {
  readonly locale: string;
  /** The workspace's today, `YYYY-MM-DD`; never the browser's. */
  readonly today: string;
  readonly firstName: string;
  /** The server's flag for the plan ending soon (CLI-018), from the client's overview; none without it. */
  readonly ending?: PlanEnding | null;
}

export interface PlanFact {
  readonly text: string;
  readonly warm: boolean;
}

export interface PlanPill {
  readonly label: string;
  readonly tone: StatusPillTone;
}

export interface PaymentLine {
  readonly id: string;
  /** "Mon 28 Sep" */
  readonly date: string;
  /** "USD 150" */
  readonly amount: string;
  /** "Cash · ref 2231" */
  readonly detail: string;
  readonly note: string | null;
}

/** The plan in front of the coach, as the page's header and its payments. */
export interface PlanCard {
  readonly id: string;
  readonly productId: string;
  readonly offerId: string;
  /** "Online Coaching" */
  readonly name: string;
  /** "Current plan", "Starts Mon 12 Oct", "Ended Fri 23 Oct" or "Cancelled Sun 18 Oct". */
  readonly eyebrow: string;
  readonly pill: PlanPill;
  /** Dates, length and price, the payment state and any reason it was paused or cancelled. */
  readonly facts: readonly PlanFact[];
  /** "Training", "Nutrition"…: what the plan includes. */
  readonly includes: readonly string[];
  /** "USD 150 of 330 paid", "Paid in full" or "Free". */
  readonly paidText: string;
  /** Identifies the dated purchase these receipts belong to, even after renewal. */
  readonly paymentContext: string;
  /** How much of the price is paid, 0 to 100, for the bar. */
  readonly paidPercent: number;
  readonly payments: readonly PaymentLine[];
  readonly startDate: string;
  readonly endDateExclusive: string;
  readonly lastActiveDate: string;
  readonly currency: string;
  readonly price: number;
  readonly balance: number;
  readonly version: number;
  /** Waiting for a payment it can still take: not over, not cancelled. */
  readonly canPay: boolean;
  readonly canPause: boolean;
  readonly canResume: boolean;
  readonly canCancel: boolean;
  /** Past its last day, or cancelled: nothing about it can change any more (SUB-006). */
  readonly over: boolean;
  readonly cancelled: boolean;
  readonly free: boolean;
  /** A session pack, which runs beside a coaching plan rather than following it (ADR 0038). */
  readonly isPack: boolean;
  /** The house's tier of the plan (SUB-019); null outside the house's own plans. */
  readonly tier: HouseTier | null;
}

const FEATURE_ORDER: readonly CoachingFeature[] = [
  'Training',
  'Nutrition',
  'CheckIns',
  'Messaging',
  'ResourceLibrary',
  'Sessions',
];

export function featureLabel(feature: CoachingFeature): string {
  switch (feature) {
    case 'Training':
      return $localize`Training`;
    case 'Nutrition':
      return $localize`Nutrition`;
    case 'CheckIns':
      return $localize`Check-ins`;
    case 'Messaging':
      return $localize`Messaging`;
    case 'ResourceLibrary':
      return $localize`Resources`;
    case 'Sessions':
      return $localize`1-on-1 sessions`;
  }
}

/** The plan's features in one fixed order, so two plans read alike. */
export function featureLabels(features: readonly CoachingFeature[]): string[] {
  return FEATURE_ORDER.filter((feature) => features.includes(feature)).map(featureLabel);
}

export function paymentMethodLabel(method: ManualPaymentMethod): string {
  switch (method) {
    case 'Cash':
      return $localize`Cash`;
    case 'BankTransfer':
      return $localize`Bank transfer`;
    case 'Card':
      return $localize`Card`;
    case 'MobileWallet':
      return $localize`Mobile wallet`;
    case 'Other':
      return $localize`Other`;
  }
}

/** "USD 330", "USD 82.50": the currency code first, as Lebanon reads both USD and LBP. */
export function money(amount: number, currency: string, locale: string): string {
  return `${currency} ${formatNumber(amount, locale, Number.isInteger(amount) ? '1.0-0' : '1.2-2')}`;
}

export function shortDate(date: string, locale: string): string {
  return formatDate(date, 'EEE d MMM', locale);
}

export function dateRange(
  start: string,
  lastDay: string,
  context: Pick<ServiceContext, 'locale' | 'today'>,
): string {
  const thisYear = context.today.slice(0, 4);
  const sameYear = start.slice(0, 4) === thisYear && lastDay.slice(0, 4) === thisYear;
  const pattern = sameYear ? 'EEE d MMM' : 'd MMM y';
  return $localize`${formatDate(start, pattern, context.locale)}:from: – ${formatDate(lastDay, pattern, context.locale)}:to:`;
}

function isOver(plan: ClientEnrollment, today: string): boolean {
  return plan.storedStatus === 'Cancelled' || today >= plan.endDateExclusive;
}

/** The days left, warm while the server flags this plan ending soon: the page counts none of its own. */
function daysLeftPill(plan: ClientEnrollment, today: string, ending: PlanEnding | null): PlanPill {
  const left = daysBetween(today, plan.lastActiveDate);
  const tone = ending?.lastDay === plan.lastActiveDate ? 'warm' : 'success';
  if (left <= 0) return { label: $localize`Ends today`, tone };
  if (left === 1) return { label: $localize`Ends tomorrow`, tone };
  if (tone === 'warm') return { label: $localize`Ends in ${left}:count: days`, tone };
  return { label: $localize`Active · ${left}:count: days left`, tone };
}

function startsPill(plan: ClientEnrollment, today: string): PlanPill {
  const until = daysBetween(today, plan.startDate);
  return until === 1
    ? { label: $localize`Starts tomorrow`, tone: 'info' }
    : { label: $localize`Starts in ${until}:count: days`, tone: 'info' };
}

/** The words for where a plan stands, from its stored and effective state (SUB-006). */
function planState(
  plan: ClientEnrollment,
  context: ServiceContext,
): { eyebrow: string; pill: PlanPill } {
  const { today, locale } = context;
  const starts = $localize`Starts ${shortDate(plan.startDate, locale)}:date:`;
  if (plan.storedStatus === 'Cancelled') {
    return {
      // The day it was cancelled, never its last day, which may still be to come (COACH-20).
      eyebrow: plan.cancelledOn
        ? $localize`Cancelled ${shortDate(plan.cancelledOn, locale)}:date:`
        : $localize`Cancelled`,
      pill: { label: $localize`Cancelled`, tone: 'neutral' },
    };
  }
  if (today >= plan.endDateExclusive) {
    return {
      eyebrow: $localize`Ended ${shortDate(plan.lastActiveDate, locale)}:date:`,
      pill: { label: $localize`Ended`, tone: 'neutral' },
    };
  }
  const eyebrow = today < plan.startDate ? starts : $localize`Current plan`;
  if (plan.effectiveStatus === 'Blocked') {
    return { eyebrow, pill: { label: $localize`Access blocked`, tone: 'danger' } };
  }
  if (plan.storedStatus === 'PendingPayment') {
    return { eyebrow, pill: { label: $localize`Waiting for payment`, tone: 'warm' } };
  }
  if (plan.storedStatus === 'Paused') {
    return { eyebrow, pill: { label: $localize`Paused`, tone: 'warning' } };
  }
  // The house's Free names no end, so its card counts no days: the pill the header shows (T15).
  if (plan.houseTier === 'Free' && today >= plan.startDate) {
    return { eyebrow, pill: { label: houseTierName('Free'), tone: 'success' } };
  }
  return {
    eyebrow,
    pill:
      today < plan.startDate
        ? startsPill(plan, today)
        : daysLeftPill(plan, today, context.ending ?? null),
  };
}

function paymentLine(payment: PaymentRecord, locale: string): PaymentLine {
  const parts = [paymentMethodLabel(payment.method)];
  if (payment.reference) parts.push($localize`ref ${payment.reference}:reference:`);
  return {
    id: payment.id,
    // The workspace's day from the server, so every reader sees the same one (WEA-6).
    date: formatDate(payment.receivedOn, 'EEE d MMM y', locale),
    amount: money(payment.amount, payment.currencyCode, locale),
    detail: parts.join(' · '),
    note: payment.note,
  };
}

/** "Free time until Sat 3 Jan" (SUB-023). */
function freeTimeLine(lastDay: string, locale: string): string {
  return $localize`Free time until ${shortDate(lastDay, locale)}:date:`;
}

/**
 * The last day of the free time this plan is, or that follows it through any free time after it (SUB-023, ADR 0051);
 * null when there is none. Free time that was cancelled opens nothing, so it ends no chain.
 */
export function freeTimeUntil(
  plan: ClientEnrollment,
  plans: readonly ClientEnrollment[],
): string | null {
  const live = (item: ClientEnrollment) => item.storedStatus !== 'Cancelled';
  let last = plan.freeTime && live(plan) ? plan : null;
  const seen = new Set([plan.id]);
  for (let at = plan.id; ;) {
    const next = plans.find((item) => item.freeTime?.followsEnrollmentId === at && live(item));
    if (!next || seen.has(next.id)) break;
    seen.add(next.id);
    last = next;
    at = next.id;
  }
  return last?.lastActiveDate ?? null;
}

/** `freeUntil`: the last day of the free time this plan is or that follows it ({@link freeTimeUntil}), said on it. */
export function planCard(
  plan: ClientEnrollment,
  context: ServiceContext,
  freeUntil: string | null = null,
): PlanCard {
  const { locale, today } = context;
  const state = planState(plan, context);
  const free = plan.priceAmount === 0;
  const over = isOver(plan, today);
  const price = money(plan.priceAmount, plan.priceCurrency, locale);
  const paidText = free
    ? $localize`Free`
    : plan.balanceAmount <= 0
      ? $localize`Paid in full`
      : plan.paidAmount <= 0
        ? $localize`Not paid yet`
        : $localize`${money(plan.paidAmount, plan.priceCurrency, locale)}:paid: of ${formatNumber(plan.priceAmount, locale, '1.0-2')}:price: paid`;
  // The house's running Free names no end (T15, SUB-019): its yearly row is bookkeeping, so the card says when it
  // began. A Free row to come or gone keeps its dates.
  const houseFree = plan.houseTier === 'Free' && !over && today >= plan.startDate;
  const start = formatDate(
    plan.startDate,
    plan.startDate.slice(0, 4) === today.slice(0, 4) ? 'EEE d MMM' : 'd MMM y',
    locale,
  );
  const facts: PlanFact[] = houseFree
    ? [{ text: $localize`Since ${start}:date: · no end date`, warm: false }]
    : [
        { text: dateRange(plan.startDate, plan.lastActiveDate, context), warm: false },
        // Free time has no price option of its own to name: it says until when it, or more after it, runs (SUB-023).
        plan.freeTime
          ? { text: freeTimeLine(freeUntil ?? plan.lastActiveDate, locale), warm: false }
          : {
              text: $localize`${plan.offerLabel}:option: · ${free ? $localize`Free` : price}:price:`,
              warm: false,
            },
      ];
  if (!free) {
    facts.push({
      text: paidText,
      warm: plan.balanceAmount > 0 && plan.storedStatus !== 'Cancelled',
    });
  }
  // The plan free time follows says until when it runs on (F11).
  if (freeUntil && !plan.freeTime)
    facts.push({ text: freeTimeLine(freeUntil, locale), warm: false });
  if (plan.statusReason && (plan.storedStatus === 'Paused' || plan.storedStatus === 'Cancelled')) {
    facts.push({ text: $localize`Reason: ${plan.statusReason}:reason:`, warm: false });
  }
  const payments = [...plan.payments]
    .filter((payment) => payment.operation === 'Receipt')
    .sort(
      (a, b) =>
        b.receivedOn.localeCompare(a.receivedOn) || b.createdAtUtc.localeCompare(a.createdAtUtc),
    )
    .map((payment) => paymentLine(payment, locale));
  return {
    id: plan.id,
    productId: plan.productId,
    offerId: plan.offerId,
    name: plan.productName,
    eyebrow: state.eyebrow,
    pill: state.pill,
    facts,
    includes: featureLabels(plan.features),
    paidText,
    paymentContext: `${plan.productName} · ${dateRange(plan.startDate, plan.lastActiveDate, context)}`,
    paidPercent: free
      ? 100
      : Math.max(0, Math.min(100, Math.round((plan.paidAmount / plan.priceAmount) * 100))),
    payments,
    startDate: plan.startDate,
    endDateExclusive: plan.endDateExclusive,
    lastActiveDate: plan.lastActiveDate,
    currency: plan.priceCurrency,
    price: plan.priceAmount,
    balance: Math.max(0, plan.balanceAmount),
    version: plan.version,
    canPay: !over && plan.storedStatus === 'PendingPayment' && plan.balanceAmount > 0,
    canPause: !over && plan.storedStatus === 'Active',
    canResume: !over && plan.storedStatus === 'Paused',
    canCancel: !over,
    over,
    cancelled: plan.storedStatus === 'Cancelled',
    free,
    isPack: Boolean(plan.sessions),
    tier: plan.houseTier ?? null,
  };
}

// ------------------------------------------------------------------------------------------------
// Which plan, and the others
// ------------------------------------------------------------------------------------------------

/** The plan the page opens on: the one the header describes (current, next, else the latest). */
export function focusPlanId(plans: readonly ClientEnrollment[], today: string): string | null {
  return currentEnrollment(plans, today)?.id ?? null;
}

export interface PlanRow {
  readonly id: string;
  readonly name: string;
  readonly range: string;
  readonly summary: string;
  readonly pill: PlanPill;
}

function planRow(plan: ClientEnrollment, context: ServiceContext): PlanRow {
  const card = planCard(plan, context);
  return {
    id: plan.id,
    name: plan.productName,
    range: dateRange(plan.startDate, plan.lastActiveDate, context),
    summary: plan.freeTime
      ? $localize`Free time`
      : card.free
        ? $localize`${plan.offerLabel}:option: · Free`
        : `${plan.offerLabel} · ${card.paidText}`,
    pill: card.pill,
  };
}

/**
 * Every plan but the one in front: those running or still to come, soonest first, then the earlier
 * ones, newest first. Cancelled plans are history however their dates fall. Packs have a section of
 * their own, so a coach selling singles does not read each of them here too (ADR 0038).
 */
export function otherPlans(
  plans: readonly ClientEnrollment[],
  focusId: string | null,
  context: ServiceContext,
): { coming: PlanRow[]; earlier: PlanRow[] } {
  const rest = plans.filter((plan) => plan.id !== focusId && !plan.sessions);
  const live = (plan: ClientEnrollment) => !isOver(plan, context.today);
  return {
    coming: rest
      .filter(live)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map((plan) => planRow(plan, context)),
    earlier: rest
      .filter((plan) => !live(plan))
      .sort((a, b) => b.endDateExclusive.localeCompare(a.endDateExclusive))
      .map((plan) => planRow(plan, context)),
  };
}

// ------------------------------------------------------------------------------------------------
// What the coach can do
// ------------------------------------------------------------------------------------------------

/** The price options a coach can sell now: active plans and options only (SUB-002). */
export interface OfferChoice {
  readonly offerId: string;
  readonly productId: string;
  /** "Online Coaching · 12 weeks" */
  readonly label: string;
  /** "USD 330 · Training, Nutrition, Check-ins, Messaging" */
  readonly detail: string;
  readonly days: number;
  readonly price: number;
  readonly currency: string;
  readonly features: readonly CoachingFeature[];
  /** Features this option may cover alongside another plan for the same feature (SUB-004). */
  readonly concurrent: readonly CoachingFeature[];
  /** The sessions a pack's option sells (SES-001); null on a coaching plan's. */
  readonly sessions: number | null;
}

export function offerChoices(
  catalog: ProductCatalog | null,
  locale: string,
  productId: string | null = null,
): OfferChoice[] {
  if (!catalog) return [];
  return catalog.products
    .filter((product) => product.isActive && (productId === null || product.id === productId))
    .flatMap((product) =>
      product.offers
        .filter((offer) => offer.isActive)
        .map((offer) => {
          const features = offer.features.map((item) => item.feature);
          const price =
            offer.priceAmount === 0
              ? $localize`Free`
              : money(offer.priceAmount, offer.priceCurrency, locale);
          const days =
            offer.durationUnit === 'Week' ? offer.durationCount * 7 : offer.durationCount;
          const sessions = offer.sessionCount ?? null;
          return {
            offerId: offer.id,
            productId: product.id,
            label: `${product.name} · ${offer.label}`,
            detail:
              sessions === null
                ? [price, featureLabels(features).join(', ')].join(' · ')
                : [
                    price,
                    sessionsCount(sessions),
                    $localize`to use within ${days}:days: days`,
                  ].join(' · '),
            days,
            price: offer.priceAmount,
            currency: offer.priceCurrency,
            features,
            concurrent: offer.features
              .filter((item) => item.allowsConcurrentCoverage)
              .map((item) => item.feature),
            sessions,
          };
        }),
    );
}

/**
 * The option a renewal of a plan sold at `offerId` uses: that option while it is on sale, else the one
 * Change price put in its place, however many times the price changed since (COACH-3, ADR 0034); null when
 * neither is on sale.
 */
export function renewalOfferId(
  catalog: ProductCatalog | null,
  productId: string,
  offerId: string,
): string | null {
  const product = catalog?.products.find((item) => item.id === productId);
  if (!product?.isActive) return null;
  const seen = new Set<string>();
  let offer = product.offers.find((item) => item.id === offerId);
  while (offer && !seen.has(offer.id)) {
    if (offer.isActive) return offer.id;
    seen.add(offer.id);
    const next: string | null = offer.replacedByOfferId;
    offer = product.offers.find((item) => item.id === next);
  }
  return null;
}

// ------------------------------------------------------------------------------------------------
// 1-on-1 sessions (critique B10b, ADR 0038)
// ------------------------------------------------------------------------------------------------

/** "1 session", "10 sessions". */
export function sessionsCount(count: number): string {
  return count === 1 ? $localize`1 session` : $localize`${count}:count: sessions`;
}

/** "2 sessions left", "1 session left", "No sessions left": a client's balance, for the coach. */
export function sessionsLeft(left: number): string {
  if (left <= 0) return $localize`No sessions left`;
  return left === 1 ? $localize`1 session left` : $localize`${left}:count: sessions left`;
}

export interface SessionLine {
  readonly id: string;
  /** "Tue 20 Oct" */
  readonly day: string;
  /** "Held", "Charged · No-show", "10 sessions added", "Undone" */
  readonly what: string;
  /** "Karim Haddad · Legs", or "Held by Lea Khoury · recorded by Karim Haddad": who, and the note. */
  readonly detail: string | null;
  /** A row a later one undid: it stays, struck through. */
  readonly undone: boolean;
  readonly canUndo: boolean;
}

export interface SessionPackRow {
  readonly id: string;
  /** "Personal training · 10 sessions" */
  readonly name: string;
  /** "7 of 10 left · until 9 Jan · last held Tue 20 Oct" */
  readonly line: string;
  readonly pill: PlanPill;
  /** Past its last day, or cancelled. */
  readonly over: boolean;
  /** What Manage plan offers for it: its payment, its renewal, its pause, its end. */
  readonly menu: readonly UiMenuItem[];
  /** The ledger with what lapsed on top, newest day first. */
  readonly history: readonly SessionLine[];
}

function packLine(plan: ClientEnrollment, pack: SessionPack, context: ServiceContext): string {
  const { locale, today } = context;
  const until = formatDate(plan.lastActiveDate, 'd MMM', locale);
  if (isOver(plan, today)) {
    const parts = [$localize`${pack.held}:held: held`];
    if (pack.charged > 0) parts.push($localize`${pack.charged}:charged: charged`);
    if (pack.lapsed > 0) parts.push($localize`${pack.lapsed}:lapsed: lapsed`);
    return parts.join(' · ');
  }
  if (plan.storedStatus === 'PendingPayment') {
    return $localize`${sessionsCount(pack.count)}:sessions: · until ${until}:date:`;
  }
  const parts = [
    $localize`${pack.left}:left: of ${pack.count}:count: left`,
    today < plan.startDate
      ? $localize`from ${formatDate(plan.startDate, 'd MMM', locale)}:start: until ${until}:end:`
      : $localize`until ${until}:date:`,
  ];
  if (pack.lastHeldOn) {
    parts.push($localize`last held ${shortDate(pack.lastHeldOn, locale)}:date:`);
  }
  return parts.join(' · ');
}

function sessionLine(
  entry: SessionEntry,
  pack: SessionPack,
  locale: string,
  canChange: boolean,
): SessionLine {
  const base = { id: entry.id, day: shortDate(entry.day, locale), undone: entry.isVoided };
  switch (entry.kind) {
    case 'Issued':
      return {
        ...base,
        what: $localize`${sessionsCount(entry.count)}:sessions: added`,
        detail: null,
        canUndo: false,
      };
    case 'Voided': {
      const undone = pack.entries.find((item) => item.id === entry.voidsEntryId);
      return {
        ...base,
        what: undone
          ? $localize`Undid the session of ${shortDate(undone.day, locale)}:date:`
          : $localize`Undid a session`,
        detail: null,
        canUndo: false,
      };
    }
    default: {
      const who = entry.recordedByName
        ? $localize`Held by ${entry.coachName}:coach: · recorded by ${entry.recordedByName}:recorder:`
        : entry.coachName;
      return {
        ...base,
        what:
          entry.kind === 'Held' ? $localize`Held` : $localize`Charged · ${entry.reason}:reason:`,
        detail: [who, entry.note].filter(Boolean).join(' · ') || null,
        canUndo: canChange && !entry.isVoided,
      };
    }
  }
}

/**
 * The client's packs, those running or still to come first, in the order a session uses them (the one
 * ending first, SES-004), then the earlier ones, newest first. Nothing can change on a former client's.
 */
export function sessionPackRows(
  plans: readonly ClientEnrollment[],
  context: ServiceContext,
  canChange: boolean,
  renewable: (plan: ClientEnrollment) => boolean = () => true,
): SessionPackRow[] {
  const { locale, today } = context;
  const packs = plans.filter((plan) => plan.sessions);
  const live = (plan: ClientEnrollment) => !isOver(plan, today);
  return [
    ...packs.filter(live).sort((a, b) => a.endDateExclusive.localeCompare(b.endDateExclusive)),
    ...packs
      .filter((plan) => !live(plan))
      .sort((a, b) => b.endDateExclusive.localeCompare(a.endDateExclusive)),
  ].map((plan) => {
    const pack = plan.sessions!;
    const lapsed: SessionLine[] =
      pack.lapsed > 0 && pack.lapsedOn
        ? [
            {
              id: `${plan.id}-lapsed`,
              day: shortDate(pack.lapsedOn, locale),
              what: $localize`${sessionsCount(pack.lapsed)}:sessions: lapsed`,
              detail: null,
              undone: false,
              canUndo: false,
            },
          ]
        : [];
    return {
      id: plan.id,
      name: `${plan.productName} · ${plan.offerLabel}`,
      line: packLine(plan, pack, context),
      pill: planCard(plan, context).pill,
      over: isOver(plan, today),
      menu: canChange ? packMenu(plan, context, renewable(plan)) : [],
      history: [
        ...lapsed,
        ...pack.entries.map((entry) => sessionLine(entry, pack, locale, canChange)),
      ],
    };
  });
}

/** Manage plan for one pack, whichever plan is in front; starting another is Sell sessions here. */
function packMenu(
  plan: ClientEnrollment,
  context: ServiceContext,
  renewable: boolean,
): UiMenuItem[] {
  return planMenu(planCard(plan, context), null, renewable)
    .filter((item) => item.action !== 'start')
    .map(({ label, hint, action, disabled }) => ({ label, hint, action: action ?? '', disabled }));
}

/** Someone who can hold a session. */
export interface SessionStaff {
  readonly userId: string;
  readonly displayName: string;
}

/**
 * Who the owner can say held a session (critique B12): the client's coach first, then the rest of the
 * team, each once, the signed-in person as You. A client waiting for a coach (N9d1b) has nobody to put
 * first, so You lead. With nobody else to name there is no choice to offer.
 */
export function sessionHolders(
  coach: SessionStaff | null,
  team: readonly SessionStaff[],
  me: string,
): SelectOption[] {
  const people = coach
    ? [coach, ...team.filter((member) => member.userId !== coach.userId)]
    : [
        ...team.filter((member) => member.userId === me),
        ...team.filter((member) => member.userId !== me),
      ];
  if (people.length < 2) return [];
  return people.map((person) => ({
    value: person.userId,
    label: person.userId === me ? $localize`You` : person.displayName,
  }));
}

/** Where a session on `day` goes, as the sheet says it; the server chooses again when it is saved. */
export interface SessionTarget {
  /** "Goes on Personal training: 7 of 10 left, until Fri 9 Jan."; empty when the sheet asks about the money. */
  readonly line: string;
  /**
   * The money that pays the pack waiting for it, taken with the session once the coach says it is paid
   * (F4, decision D): `price` and `pack` are what the sheet's question names.
   */
  readonly receipt: {
    readonly amount: number;
    readonly currency: string;
    readonly price: string;
    readonly pack: string;
  } | null;
}

/**
 * The pack ending first with a session left on that day (SES-004), else the one waiting for payment.
 * Null when none covers the day or can take it: the server's refusal then says why in full.
 */
export function sessionTarget(
  plans: readonly ClientEnrollment[],
  day: string,
  locale: string,
): SessionTarget | null {
  const covering = plans
    .filter(
      (plan) =>
        plan.sessions &&
        plan.storedStatus !== 'Cancelled' &&
        plan.startDate <= day &&
        day < plan.endDateExclusive,
    )
    .sort((a, b) => a.endDateExclusive.localeCompare(b.endDateExclusive));
  const usable = covering.find(
    (plan) => plan.storedStatus === 'Active' && (plan.sessions?.left ?? 0) > 0,
  );
  if (usable?.sessions) {
    const left = usable.sessions.left;
    const count = usable.sessions.count;
    return {
      line: $localize`Goes on ${usable.productName}:plan:: ${left}:left: of ${count}:count: left, until ${shortDate(usable.lastActiveDate, locale)}:date:.`,
      receipt: null,
    };
  }
  const waiting = covering.find((plan) => plan.storedStatus === 'PendingPayment');
  if (!waiting) return null;
  const amount = waiting.balanceAmount;
  return {
    line: '',
    receipt: {
      amount,
      currency: waiting.priceCurrency,
      price: money(amount, waiting.priceCurrency, locale),
      pack: waiting.productName,
    },
  };
}

export type ServiceActionId = 'start' | 'renew' | 'pay' | 'pause' | 'resume' | 'cancel' | 'free';

/**
 * Where Give free time is offered for a plan (SUB-023, ADR 0051): beside Renew once it has ended, in Manage plan while
 * it runs, closed there while it is paused, else nowhere. Only after a coaching plan, never a pack or one of the
 * house's, paid in full or free, started and not cancelled, with no coaching plan booked after it (free time
 * included); the server's refusals say the rest in its own words, such as another plan in the way.
 */
export type FreeTimeOffer = 'beside' | 'menu' | 'paused' | null;

export function freeTimeOffer(
  plan: ClientEnrollment | null,
  plans: readonly ClientEnrollment[],
  today: string,
  house: boolean,
): FreeTimeOffer {
  if (!plan || plan.sessions || house || plan.houseTier) return null;
  if (plan.storedStatus === 'Cancelled' || today < plan.startDate) return null;
  // Paid in full, or free from the start (SUB-008): a plan still owed money, running or ended, takes none.
  if (plan.priceAmount > 0 && plan.balanceAmount > 0) return null;
  const later = plans.some(
    (other) =>
      other.id !== plan.id &&
      !other.sessions &&
      other.storedStatus !== 'Cancelled' &&
      other.startDate >= plan.endDateExclusive,
  );
  if (later) return null;
  if (isOver(plan, today)) return 'beside';
  return plan.storedStatus === 'Paused' ? 'paused' : 'menu';
}

/** The one filled button for the plan in front, or null when nothing needs the coach. */
export interface PrimaryAction {
  readonly id: ServiceActionId;
  readonly label: string;
}

/**
 * What needs the coach first, in that order: money owed on a plan that can still take it, a paused
 * plan, then a plan to renew (ending within the prompt window, over with nothing after it, or the
 * plan the client asked to renew while nothing follows it yet).
 */
export function primaryAction(
  card: PlanCard | null,
  plans: readonly ClientEnrollment[],
  context: ServiceContext,
  renewalAsked: boolean,
): PrimaryAction | null {
  if (!card) return { id: 'start', label: $localize`Start a plan` };
  if (card.canPay) return { id: 'pay', label: $localize`Record payment` };
  if (card.canResume) return { id: 'resume', label: $localize`Resume plan` };
  const prompt = renewalPrompt(plans, context.today, context.ending ?? null);
  // A pack sold today does not follow a coaching plan, nor a coaching plan a pack.
  const nothingAfter = !plans.some(
    (plan) =>
      plan.id !== card.id &&
      Boolean(plan.sessions) === card.isPack &&
      !isOver(plan, context.today) &&
      plan.startDate >= context.today,
  );
  const renew =
    prompt?.enrollment.id === card.id ||
    (renewalAsked && nothingAfter) ||
    (card.over && !card.cancelled && nothingAfter);
  // Max is booked from the trainee's ask alone, so its places are kept (N9c5a): never a filled Renew.
  return renew && card.tier !== 'Max' ? { id: 'renew', label: $localize`Renew plan` } : null;
}

/** Why a Max plan is never renewed here: the server's own sentence (house_max_by_ask, N9c5a). */
export function maxByAskHint(): string {
  return $localize`${houseTierName('Max')}:tier: is booked from the trainee’s ask, so its places are kept.`;
}

/**
 * Manage plan: everything else a coach can do about the plan in front, and starting another. What
 * cannot be done stays in the list with its reason, so the coach is never left guessing. Free time is
 * listed while the plan runs (`freeTime`, {@link freeTimeOffer}); once it has ended it sits beside Renew.
 */
export function planMenu(
  card: PlanCard | null,
  primary: PrimaryAction | null,
  renewable: boolean,
  freeTime: FreeTimeOffer = null,
): ClientAction[] {
  const items: ClientAction[] = [];
  const add = (item: ClientAction & { action: ServiceActionId }) => {
    if (primary?.id !== item.action) items.push(item);
  };
  if (card) {
    if (!card.free && card.balance > 0 && !card.over) {
      add(
        card.canPay
          ? {
              label: $localize`Record payment`,
              hint: $localize`Cash, transfer or wallet`,
              action: 'pay',
            }
          : {
              label: $localize`Record payment`,
              hint: $localize`Possible while the plan is waiting for payment`,
              action: 'pay',
              disabled: true,
            },
      );
    }
    add(
      card.tier === 'Max'
        ? { label: $localize`Renew plan`, hint: maxByAskHint(), action: 'renew', disabled: true }
        : renewable
          ? {
              label: $localize`Renew plan`,
              hint: $localize`A new plan that follows this one`,
              action: 'renew',
            }
          : {
              label: $localize`Renew plan`,
              hint: $localize`None of this plan’s price options is offered now`,
              action: 'renew',
              disabled: true,
            },
    );
    if (freeTime === 'menu' || freeTime === 'paused') {
      add(
        freeTime === 'menu'
          ? {
              label: $localize`Give free time`,
              hint: $localize`Up to 4 weeks after this plan, at no charge`,
              action: 'free',
            }
          : {
              label: $localize`Give free time`,
              hint: $localize`Possible once it is resumed`,
              action: 'free',
              disabled: true,
            },
      );
    }
    if (card.canResume) {
      add({
        label: $localize`Resume plan`,
        hint: $localize`Open everything it includes again`,
        action: 'resume',
      });
    } else if (!card.over) {
      add(
        card.canPause
          ? {
              label: $localize`Pause plan`,
              hint: $localize`It still ends on its last day`,
              action: 'pause',
            }
          : {
              label: $localize`Pause plan`,
              hint: $localize`Possible once it is paid`,
              action: 'pause',
              disabled: true,
            },
      );
    }
    if (card.canCancel) {
      add({
        label: $localize`Cancel plan`,
        hint: $localize`Closes it from today`,
        action: 'cancel',
      });
    }
  }
  add({
    label: $localize`Start another plan`,
    hint: $localize`Another plan or an add-on`,
    action: 'start',
  });
  return items;
}

// ------------------------------------------------------------------------------------------------
// The client's renewal request (ADR 0029)
// ------------------------------------------------------------------------------------------------

/**
 * The client asks to renew only once their whole plan has run out (SUB-014), a pack beside it aside
 * (SES-010), so a request is about the plan that ended (`subjectId`) and stands until a plan follows it.
 */
export interface RenewalRequest {
  readonly since: string;
  readonly subjectId: string | null;
}

/** Whether the request is about this plan: the one it names, else any plan that is over. */
export function renewalAskedFor(request: RenewalRequest | null, card: PlanCard | null): boolean {
  if (!request || !card) return false;
  return request.subjectId ? request.subjectId === card.id : card.over;
}

/** "Maya asked to renew on Mon 5 Oct", from the attention read the Overview already uses. */
export function renewalAskedLine(
  since: string | null,
  firstName: string,
  locale: string,
): string | null {
  return since
    ? $localize`${firstName}:name: asked to renew on ${formatDate(since, 'EEE d MMM', locale)}:date:`
    : null;
}

/** Where a new plan or a renewal starts by default: after the plan it follows, never before today. */
export function defaultPlanStart(today: string, follows: ClientEnrollment | null): string {
  return follows && follows.endDateExclusive > today ? follows.endDateExclusive : today;
}

// ------------------------------------------------------------------------------------------------
// What the client can use (SUB-009), from the server's per-feature decisions
// ------------------------------------------------------------------------------------------------

export interface AccessRow {
  readonly feature: CoachingFeature;
  /** "Training" */
  readonly label: string;
  /** "Open until Sat 24 Oct", "Waiting for payment", "Not in the plan"… */
  readonly state: string;
  readonly open: boolean;
}

export interface AccessSummary {
  /** One sentence on what the client can use now, true for every plan state (BILL-5). */
  readonly line: string;
  /** Each feature and why it is open or closed (LOST-13); empty for a blocked client. */
  readonly rows: readonly AccessRow[];
}

/** When nothing is open, the reason the sentence names: the one the coach can act on first. */
const CLOSED_ORDER: readonly FeatureAccessReason[] = [
  'PlatformBlocked',
  'MembershipInactive',
  'Paused',
  'PaymentRequired',
  'NotStarted',
  'Expired',
  'Cancelled',
];

function lastDayOf(endExclusive: string | null, locale: string): string {
  return endExclusive ? shortDate(addDays(endExclusive, -1), locale) : '';
}

function accessState(decision: FeatureAccessDecision, locale: string): string {
  switch (decision.reason) {
    case 'Granted':
      return decision.accessibleUntilExclusive
        ? $localize`Open until ${lastDayOf(decision.accessibleUntilExclusive, locale)}:date:`
        : $localize`Open`;
    case 'PaymentRequired':
      return $localize`Waiting for payment`;
    case 'NotStarted':
      return decision.accessibleFrom
        ? $localize`Opens ${shortDate(decision.accessibleFrom, locale)}:date:`
        : $localize`Not started yet`;
    case 'Paused':
      return $localize`Paused`;
    case 'Expired':
      return decision.accessibleUntilExclusive
        ? $localize`Plan ended ${lastDayOf(decision.accessibleUntilExclusive, locale)}:date:`
        : $localize`Plan ended`;
    case 'Cancelled':
      return $localize`Plan cancelled`;
    case 'NoEntitlement':
      return $localize`Not in the plan`;
    case 'RelationshipBlocked':
      return $localize`Blocked`;
    case 'MembershipInactive':
      return $localize`No longer coached here`;
    case 'PlatformBlocked':
      return $localize`Blocked by TB Gym`;
  }
}

function featureList(features: readonly CoachingFeature[], locale: string): string {
  return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(
    FEATURE_ORDER.filter((feature) => features.includes(feature)).map(featureLabel),
  );
}

/**
 * Service & access's Access line and its per-feature reasons, from the decisions the shared access
 * service made (SUB-009): never "can use everything" while a plan is unpaid, ended, cancelled or absent.
 */
export function accessSummary(
  decisions: readonly FeatureAccessDecision[],
  firstName: string,
  blocked: boolean,
  locale: string,
): AccessSummary {
  if (blocked) {
    return {
      line: $localize`${firstName}:name: is blocked in your coaching space. They can’t use anything their plans include until you unblock them.`,
      rows: [],
    };
  }
  // Sessions are listed for a client with a pack: the other five are what any plan chooses between.
  const ordered = FEATURE_ORDER.map((feature) =>
    decisions.find((item) => item.feature === feature),
  ).filter(
    (item): item is FeatureAccessDecision =>
      item !== undefined && !(item.feature === 'Sessions' && item.reason === 'NoEntitlement'),
  );
  const rows = ordered.map((decision) => ({
    feature: decision.feature,
    label: featureLabel(decision.feature),
    state: accessState(decision, locale),
    open: decision.isAllowed,
  }));
  const open = ordered.filter((item) => item.isAllowed).map((item) => item.feature);
  const closed = ordered.filter((item) => !item.isAllowed && item.reason !== 'NoEntitlement');
  if (open.length > 0) {
    return {
      line:
        closed.length === 0
          ? $localize`${firstName}:name: can use everything their plan includes.`
          : $localize`${firstName}:name: can use ${featureList(open, locale)}:features: now. The rest of their plans is closed for now; why is below.`,
      rows,
    };
  }
  const reason = CLOSED_ORDER.find((item) => closed.some((decision) => decision.reason === item));
  const from = closed.find((item) => item.reason === 'NotStarted')?.accessibleFrom ?? null;
  return { line: closedLine(reason ?? null, firstName, from, locale), rows };
}

function closedLine(
  reason: FeatureAccessReason | null,
  firstName: string,
  from: string | null,
  locale: string,
): string {
  switch (reason) {
    case 'PlatformBlocked':
      return $localize`${firstName}:name:’s account is blocked by TB Gym, so they can’t use anything here.`;
    case 'MembershipInactive':
      return $localize`${firstName}:name: is no longer coached here, so they can’t use anything.`;
    case 'Paused':
      return $localize`${firstName}:name:’s plan is paused, so they can’t use anything until you resume it.`;
    case 'PaymentRequired':
      return $localize`${firstName}:name: can’t use anything until their plan is paid.`;
    case 'NotStarted':
      return from
        ? $localize`${firstName}:name: can use their plan from ${shortDate(from, locale)}:date:.`
        : $localize`${firstName}:name:’s plan hasn’t started yet.`;
    case 'Expired':
      return $localize`${firstName}:name:’s plan has ended, so they can’t use anything until it is renewed.`;
    case 'Cancelled':
      return $localize`${firstName}:name:’s plan was cancelled, so they can’t use anything until you start a new one.`;
    default:
      return $localize`${firstName}:name: has no plan yet, so they can’t use anything until you start one.`;
  }
}
