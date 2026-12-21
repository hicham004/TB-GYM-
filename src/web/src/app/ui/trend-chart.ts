import { DatePipe, formatDate } from '@angular/common';
import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  LOCALE_ID,
} from '@angular/core';
import { houseDay } from '../core/i18n/house-dates';
import { bodyweightShown, tenthsChange } from '../core/units/body-units';
import { toDate } from './calendar';
import { UiDisclosure, UiDisclosureContent } from './disclosure';

export interface TrendPoint {
  date: string;
  value: number | null;
  estimate: number | null;
}

export interface TrendWeek {
  from: string;
  toExclusive: string;
  mean: number | null;
  observedDays: number;
}

interface ChartMark {
  x: number;
  y: number;
}

/**
 * A day the chart can read (motion plan W13): a weigh-in, or in the full chart a day with the
 * trend's estimate alone, which reads as the trend's.
 */
export interface TrendReading {
  index: number;
  date: string;
  value: number;
  estimate: boolean;
}

/**
 * A trend line and weekly averages say nothing about one or two weigh-ins, so below this the chart
 * shows the readings themselves, compactly, and says how many more it needs.
 */
export const TREND_MINIMUM_OBSERVATIONS = 3;

// The SVG's own coordinate space. Dots are placed as a share of it (see `dotLeft`, `dotTop`).
const WIDTH = 720;
const HEIGHT = 240;
const DAY = 86_400_000;

@Component({
  selector: 'app-trend-chart',
  imports: [DatePipe, UiDisclosure, UiDisclosureContent],
  host: { '(document:pointerup)': 'outside($event)' },
  template: `
    <div class="trend-chart">
      @if (hasData()) {
        @if (readings(); as pair) {
          <!-- One change on the card (trainee fix plan CX42d): while the card shows the weekly means' change beside
               its figure, the readings show their two weigh-ins with no chip between them. -->
          <div class="readings" [class.no-change]="changeShownBeside()">
            <p>
              <span class="reading-date">{{ pair.first.date | date: 'd MMM' }}</span>
              <span class="reading-value">{{ pair.firstShown }} {{ unit() }}</span>
            </p>
            @if (!changeShownBeside()) {
              <span class="change"
                >{{ pair.delta > 0 ? '+' : pair.delta < 0 ? '−' : '' }}{{ pair.change }}
                {{ unit() }}</span
              >
            }
            <!-- The latest weigh-in at all times (review fix plan F2): the day read has its own label. -->
            <p class="end">
              <span class="reading-date">{{ pair.last.date | date: 'd MMM' }}</span>
              <span class="reading-value">{{ pair.lastShown }} {{ unit() }}</span>
            </p>
          </div>
        }
        <div class="plot" [class.compact]="sparse()">
          <svg
            [attr.viewBox]="'0 0 ' + width + ' ' + height"
            role="img"
            [attr.aria-label]="chartLabel()"
            preserveAspectRatio="none"
          >
            @if (cursorMark(); as mark) {
              <line [attr.x1]="mark.x" [attr.x2]="mark.x" y1="0" [attr.y2]="height" class="guide" />
            }
            @if (sparse()) {
              <path [attr.d]="connection()" class="trend-line" />
            } @else {
              <path [attr.d]="area()" class="trend-area" />
              @for (band of bands(); track band.from) {
                <line
                  [attr.x1]="band.x1"
                  [attr.x2]="band.x2"
                  [attr.y1]="band.y"
                  [attr.y2]="band.y"
                  class="week-band"
                />
              }
              <path [attr.d]="line()" class="trend-line" />
            }
          </svg>
          <!-- Plain elements, not circles: the SVG stretches to its box, and a stretched circle is
               an ellipse. -->
          @for (mark of observations(); track mark.x) {
            <i
              class="observation"
              aria-hidden="true"
              [style.left.%]="dotLeft(mark)"
              [style.top.%]="dotTop(mark)"
            ></i>
          }
          <!-- Reading a day (W13, review fix plan F2): the mouse reads the day it is over and a click
               keeps it; a finger's tap keeps the nearest day and a sideways drag moves it; the arrow
               keys keep the day they step to. The day read shows in a label beside its dot. The
               slider sits over the plot so the chart keeps its own name. -->
          @if (scrubbable()) {
            <div
              class="scrub"
              role="slider"
              tabindex="0"
              [attr.aria-label]="scrubLabel"
              aria-valuemin="0"
              [attr.aria-valuemax]="readable().length - 1"
              [attr.aria-valuenow]="valueNow()"
              [attr.aria-valuetext]="valueText()"
              (pointerdown)="pressStart($event)"
              (pointermove)="pointerMove($event)"
              (pointerup)="pressEnd($event)"
              (pointercancel)="pressCancel($event)"
              (lostpointercapture)="captureLost($event)"
              (pointerleave)="pointerLeave($event)"
              (keydown)="scrubKey($event)"
            >
              @if (cursorMark(); as mark) {
                <i
                  class="cursor"
                  aria-hidden="true"
                  [style.left.%]="dotLeft(mark)"
                  [style.top.%]="dotTop(mark)"
                ></i>
                <!-- Above the dot, or below it in the plot's upper half, and slid along by the dot's
                     share of the width, so it stays inside the plot at both edges. -->
                <span
                  class="day-label"
                  [class.below]="mark.y < height / 2"
                  aria-hidden="true"
                  [style.left.%]="dotLeft(mark)"
                  [style.top.%]="dotTop(mark)"
                  [style.--at]="dotLeft(mark)"
                  >{{ valueText() }}</span
                >
              }
            </div>
          }
        </div>
        @if (sparse()) {
          <p class="hint">
            @if (audience() === 'coach') {
              <ng-container i18n>A trend line needs at least 3 weigh-ins.</ng-container>
            } @else {
              <ng-container i18n
                >Log
                {missing(), plural, =1 {1 more weigh-in} other {{{ missing() }} more weigh-ins}} to
                see your trend line.</ng-container
              >
            }
          </p>
        }
        <div class="legend">
          @if (!sparse()) {
            <!-- The trend is named only while its line is drawn (CX42d). -->
            @if (lineDrawn()) {
              <span><i class="trend-key"></i><ng-container i18n>Trend estimate</ng-container></span>
            }
            <span><i class="week-key"></i><ng-container i18n>Weekly average</ng-container></span>
          }
          <span><i class="dot-key"></i><ng-container i18n>Weigh-in</ng-container></span>
        </div>
      } @else {
        <p class="empty" i18n>Log a few weights to see your trend.</p>
      }
      <app-disclosure class="values" label="Chart values" i18n-label>
        <ng-template appDisclosureContent>
          <table>
            <caption>
              <ng-container i18n>Bodyweight observations and trend estimates</ng-container>
              ({{
                unit()
              }})
            </caption>
            <thead>
              <tr>
                <th i18n>Date</th>
                <th i18n>Weight</th>
                <th i18n>Trend</th>
              </tr>
            </thead>
            <tbody>
              @for (row of valueRows(); track row.date) {
                <tr>
                  <th>{{ row.day }}</th>
                  <td>{{ row.value }}</td>
                  <td>{{ row.estimate }}</td>
                </tr>
              }
            </tbody>
          </table>
        </ng-template>
      </app-disclosure>
    </div>
  `,
  styles: [
    `
      :host {
        /* The weekly average's line is a mode token (darker than the accent on light, lighter on
           dark), and the trend and weigh-ins use the accent as ink: the brand on light, the bright
           accent on dark, so the chart reads on both. */
        --week-average: var(--tb-chart-band, #5f8b5c);
        display: block;
      }
      .trend-chart {
        border-radius: 1rem;
        container: trend / inline-size;
        padding: 1rem;
        background: var(--tb-surface, #fff);
        color: var(--tb-ink, #182d27);
      }
      .plot {
        block-size: 14rem;
        position: relative;
      }
      .plot.compact {
        block-size: 5.5rem;
      }
      svg {
        block-size: 100%;
        display: block;
        inline-size: 100%;
        overflow: visible;
      }
      .week-band {
        stroke: var(--week-average);
        stroke-dasharray: 7 5;
        stroke-width: 3;
        vector-effect: non-scaling-stroke;
      }
      .trend-line {
        fill: none;
        stroke: var(--tb-accent-ink, #153d33);
        stroke-width: 3;
        stroke-linecap: round;
        stroke-linejoin: round;
        vector-effect: non-scaling-stroke;
      }
      .trend-area {
        fill: var(--tb-accent-soft, #d9ed944d);
        stroke: none;
      }
      .guide {
        stroke: var(--tb-muted, #4f6057);
        stroke-dasharray: 4 4;
        stroke-width: 1;
        vector-effect: non-scaling-stroke;
      }
      .observation {
        background: var(--tb-accent-ink, #153d33);
        block-size: 0.6rem;
        border-radius: 50%;
        inline-size: 0.6rem;
        position: absolute;
        transform: translate(-50%, -50%);
      }
      /* The slider over the plot: a vertical move is the page's scroll, a sideways one the scrub. */
      .scrub {
        border-radius: 0.5rem;
        cursor: crosshair;
        inset: 0;
        position: absolute;
        touch-action: pan-y;
        user-select: none;
        -webkit-user-select: none;
      }
      .scrub:focus-visible {
        outline: 3px solid var(--tb-focus, #153d33);
        outline-offset: 3px;
      }
      .cursor {
        background: var(--tb-accent-ink, #153d33);
        block-size: 1rem;
        border-radius: 50%;
        box-shadow:
          0 0 0 3px var(--tb-surface, #fff),
          0 0 0 5px var(--tb-accent-ink, #153d33);
        inline-size: 1rem;
        pointer-events: none;
        position: absolute;
        transform: translate(-50%, -50%);
      }
      /* The dot's ring reaches about 0.8rem from its centre; the label is never wider than the plot
         and wraps only at large text. */
      .day-label {
        --gap: 1.1rem;
        background: var(--tb-surface, #fff);
        border: 1px solid var(--tb-line, #d9dfd1);
        border-radius: 0.4rem;
        color: var(--tb-ink, #182d27);
        font-size: 0.78rem;
        font-variant-numeric: tabular-nums;
        font-weight: 600;
        inline-size: max-content;
        max-inline-size: 100%;
        padding: 0.15rem 0.45rem;
        pointer-events: none;
        position: absolute;
        transform: translate(calc(var(--at) * -1%), calc(-100% - var(--gap)));
      }
      .day-label.below {
        transform: translate(calc(var(--at) * -1%), var(--gap));
      }
      .readings {
        align-items: end;
        display: grid;
        gap: 0.5rem;
        grid-template-columns: 1fr auto 1fr;
        margin-block-end: 0.75rem;
      }
      .readings p {
        display: grid;
        gap: 0.1rem;
        margin: 0;
      }
      .readings .end {
        text-align: end;
      }
      .readings.no-change {
        grid-template-columns: 1fr 1fr;
      }
      /* A phone at 200% text has no room for the three side by side: first, change and last stack. */
      @container trend (inline-size < 16rem) {
        .readings,
        .readings.no-change {
          grid-template-columns: 1fr;
          justify-items: start;
        }
        .readings .end {
          text-align: start;
        }
      }
      .reading-date {
        color: var(--tb-muted, #4f6057);
        font-size: 0.78rem;
      }
      .reading-value {
        font-size: 1.25rem;
        font-variant-numeric: tabular-nums;
        font-weight: 600;
      }
      .change {
        background: var(--tb-accent, #d9ed94);
        border-radius: 99px;
        color: var(--tb-on-accent, #11201b);
        font-size: 0.84rem;
        font-variant-numeric: tabular-nums;
        font-weight: 700;
        padding: 0.3rem 0.65rem;
      }
      .hint {
        background: var(--tb-surface-2, #f3f1e7);
        border-radius: 0.75rem;
        font-size: 0.875rem;
        margin: 0.75rem 0 0;
        padding: 0.6rem 0.8rem;
      }
      .legend {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem 1rem;
        font-size: 0.75rem;
        color: var(--tb-muted, #4f6057);
        margin-block-start: 0.75rem;
      }
      .legend span {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
      }
      .legend i {
        display: inline-block;
        flex: none;
      }
      .trend-key {
        background: var(--tb-accent-ink, #153d33);
        block-size: 0.25rem;
        border-radius: 1rem;
        inline-size: 1rem;
      }
      .week-key {
        block-size: 0;
        border-block-start: 3px dashed var(--week-average);
        inline-size: 1rem;
      }
      .dot-key {
        background: var(--tb-accent-ink, #153d33);
        block-size: 0.6rem;
        border-radius: 50%;
        inline-size: 0.6rem;
      }
      .values {
        margin-block-start: 0.6rem;
      }
      table {
        font-size: 0.8rem;
        display: block;
        max-inline-size: 100%;
        overflow-x: auto;
        border-collapse: collapse;
        text-align: start;
      }
      th,
      td {
        padding: 0.25rem;
        border-block-end: 1px solid var(--tb-line, #d9dfd1);
        text-align: start;
      }
      .empty {
        margin: 0;
        padding: 2rem;
        text-align: center;
      }
    `,
  ],
})
export class TrendChart {
  readonly points = input.required<readonly TrendPoint[]>();
  readonly weeks = input.required<readonly TrendWeek[]>();
  readonly unit = input('kg');
  /** Who is looking: the client is asked to log more, the coach is only told what is needed. */
  readonly audience = input<'self' | 'coach'>('self');
  /** Today in the page's own days, so Chart values writes a day as the app does ("Wed 2 Dec"). */
  readonly today = input.required<string>();
  /**
   * The trend's warm-up in days, as the view sends it (PRG-007): two estimates further apart than this start the line
   * again, since the later one is worked out from its own weigh-ins alone. The chart holds no number of its own.
   */
  readonly warmupDays = input.required<number>();
  /**
   * The card already shows a change beside its figure (the weekly means', PRG-005), so the readings show no chip of
   * their own (trainee fix plan CX42d). Without it, as in All or within one week, the chip stays.
   */
  readonly changeShownBeside = input(false);
  private readonly locale = inject(LOCALE_ID);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  protected readonly scrubLabel = $localize`Weigh-in to read`;

  readonly hasData = computed(() =>
    this.points().some((point) => point.value !== null || point.estimate !== null),
  );
  /**
   * The days the plot draws (review fix plan F2): from the first day with a weigh-in or an estimate, so a range that
   * opens before the client's first weigh-in has no empty start. The range and every number on the page stay as sent.
   */
  private readonly plotted = computed(() => {
    const points = this.points();
    const first = points.findIndex((point) => point.value !== null || point.estimate !== null);
    return first > 0 ? points.slice(first) : points;
  });
  private readonly observed = computed(() =>
    this.plotted().flatMap((point, index) =>
      point.value === null ? [] : [{ index, date: point.date, value: point.value }],
    ),
  );
  /** One or two weigh-ins: too few for a trend, so the chart shows only the readings. */
  readonly sparse = computed(
    () => this.observed().length > 0 && this.observed().length < TREND_MINIMUM_OBSERVATIONS,
  );
  protected readonly missing = computed(() => TREND_MINIMUM_OBSERVATIONS - this.observed().length);

  /**
   * The days the chart reads, in order: the weigh-ins, and in the full chart the days the trend
   * estimates alone (a compact chart of two readings has nothing between them).
   */
  readonly readable = computed<TrendReading[]>(() =>
    this.sparse()
      ? this.observed().map((entry): TrendReading => ({ ...entry, estimate: false }))
      : this.plotted().flatMap((point, index): TrendReading[] =>
          point.value !== null
            ? [{ index, date: point.date, value: point.value, estimate: false }]
            : point.estimate !== null
              ? [{ index, date: point.date, value: point.estimate, estimate: true }]
              : [],
        ),
  );
  /**
   * The day a click, a tap or a key keeps, as a place in `readable` (review fix plan F2); null when none is. New days
   * (a range tap, a weigh-in logged) let it go.
   */
  protected readonly kept = linkedSignal<readonly TrendReading[], number | null>({
    source: this.readable,
    computation: () => null,
  });
  /** The day the mouse is over, read while it moves across the plot; null once it leaves. */
  protected readonly hovered = linkedSignal<readonly TrendReading[], number | null>({
    source: this.readable,
    computation: () => null,
  });
  /** The day read, as a place in `readable`: the one the mouse is over, else the one kept. */
  protected readonly cursor = computed(() => this.hovered() ?? this.kept());
  /** A finger or a mouse button held on the plot, and the day kept before it landed. */
  private press: {
    pointerId: number;
    before: number | null;
    start: number;
    moved: boolean;
  } | null = null;
  /** After a click lets its day go, the mouse still over that day reads nothing until it moves on. */
  private quiet: number | null = null;
  protected readonly scrubbable = computed(() => this.readable().length >= 2);
  protected readonly scrubbed = computed(() => {
    const cursor = this.cursor();
    return cursor === null ? null : (this.readable()[cursor] ?? null);
  });
  protected readonly valueNow = computed(() => this.cursor() ?? this.readable().length - 1);
  /** "Tue 14 Oct · 71.2 kg", or the trend's estimate marked as such: what the slider says and the label shows. */
  protected readonly valueText = computed(() => {
    const reading = this.readable()[this.valueNow()];
    if (!reading) return '';
    const value = `${bodyweightShown(reading.value, this.locale)} ${this.unit()}`;
    return `${formatDate(reading.date, 'EEE d MMM', this.locale)} · ${
      reading.estimate ? `${$localize`trend`} ${value}` : value
    }`;
  });
  /**
   * The first weigh-in, the latest and the change between them, from two weigh-ins up; a single
   * weigh-in has nothing to compare. The latest stays whatever day is read (review fix plan F2).
   */
  protected readonly readings = computed(() => {
    const observed = this.observed();
    if (observed.length < 2) return null;
    const first = observed[0];
    const last = observed[observed.length - 1];
    // The change is worked out from the two weights as shown, a tenth each, so the three numbers
    // add up and no sign stands beside "0.0"; rounding the tenths' difference drops float noise.
    const delta = tenthsChange(first.value, last.value);
    return {
      first,
      last,
      firstShown: bodyweightShown(first.value, this.locale),
      lastShown: bodyweightShown(last.value, this.locale),
      delta,
      change: bodyweightShown(Math.abs(delta), this.locale),
    };
  });
  protected readonly chartLabel = computed(() =>
    this.sparse()
      ? $localize`Bodyweight readings`
      : $localize`Bodyweight trend with weekly averages`,
  );

  private readonly scale = computed(() => {
    const values = this.sparse()
      ? this.observed().map((entry) => entry.value)
      : [
          ...this.plotted().flatMap((point) => [point.value, point.estimate]),
          ...this.weeks().map((week) => week.mean),
        ].filter((value): value is number => value !== null);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = Math.max(1, (max - min) * 0.15);
    return { min: min - padding, max: max + padding };
  });
  private x(index: number): number {
    const days = this.plotted().length;
    // A plot of one day (a first weigh-in today) has no span: its dot sits in the middle.
    return days < 2 ? WIDTH / 2 : 16 + (688 * index) / (days - 1);
  }
  private y(value: number): number {
    const { min, max } = this.scale();
    return 220 - (200 * (value - min)) / (max - min);
  }
  protected dotLeft(mark: ChartMark): number {
    return (100 * mark.x) / WIDTH;
  }
  protected dotTop(mark: ChartMark): number {
    return (100 * mark.y) / HEIGHT;
  }
  readonly observations = computed<ChartMark[]>(() =>
    this.observed().map((entry) => ({ x: this.x(entry.index), y: this.y(entry.value) })),
  );
  /** The dot and the guide where the scrub rests. */
  protected readonly cursorMark = computed<ChartMark | null>(() => {
    const reading = this.scrubbed();
    return reading ? { x: this.x(reading.index), y: this.y(reading.value) } : null;
  });
  /** A plain line from one reading to the next. It claims no trend, so it is drawn only when sparse. */
  protected readonly connection = computed(() =>
    this.observations()
      .map((mark, index) => `${index === 0 ? 'M' : 'L'}${mark.x.toFixed(1)} ${mark.y.toFixed(1)}`)
      .join(' '),
  );
  /**
   * The trend's runs (trainee fix plan CX42d, PRG-007): its estimates joined in date order, whatever the days between
   * them, since an estimate exists only on a weigh-in's day and the line between two is how a trend reads. A run breaks
   * only where two estimates lie further apart than the warm-up, past which the later starts again from its own
   * weigh-ins. A day without an estimate gains no value.
   */
  private readonly runs = computed<ChartMark[][]>(() => {
    const runs: ChartMark[][] = [];
    let run: ChartMark[] = [];
    let previous: number | null = null;
    const warmup = this.warmupDays();
    this.plotted().forEach((point, index) => {
      if (point.estimate === null) return;
      const day = toDate(point.date).getTime();
      if (previous !== null && (day - previous) / DAY > warmup && run.length) {
        runs.push(run);
        run = [];
      }
      run.push({ x: this.x(index), y: this.y(point.estimate) });
      previous = day;
    });
    if (run.length) runs.push(run);
    return runs;
  });
  /** A line is drawn once a run joins two estimates; a lone estimate draws nothing. */
  readonly lineDrawn = computed(() => this.runs().some((run) => run.length > 1));
  readonly line = computed(() =>
    this.runs()
      .map((run) =>
        run
          .map(
            (mark, index) => `${index === 0 ? 'M' : 'L'}${mark.x.toFixed(1)} ${mark.y.toFixed(1)}`,
          )
          .join(' '),
      )
      .join(' '),
  );
  /** The soft area under the trend, down to the plot's floor, one shape per run. */
  readonly area = computed(() =>
    this.runs()
      .filter((run) => run.length > 1)
      .map(
        (run) =>
          `M${run[0].x.toFixed(1)} ${HEIGHT} ${run
            .map((mark) => `L${mark.x.toFixed(1)} ${mark.y.toFixed(1)}`)
            .join(' ')} L${run[run.length - 1].x.toFixed(1)} ${HEIGHT} Z`,
      )
      .join(' '),
  );
  readonly bands = computed(() => {
    return this.weeks().flatMap((week) => {
      if (week.mean === null) return [];
      const positions = this.plotted().flatMap((point, position) =>
        point.date >= week.from && point.date < week.toExclusive ? [position] : [],
      );
      if (!positions.length) return [];
      return [
        {
          from: week.from,
          x1: this.x(positions[0]),
          x2: this.x(positions.at(-1)!),
          y: this.y(week.mean),
        },
      ];
    });
  });
  /** Chart values: each day with a weigh-in or an estimate, written as the app writes a day and a weight. */
  protected readonly valueRows = computed(() =>
    this.points().flatMap((point) =>
      point.value === null && point.estimate === null
        ? []
        : [
            {
              date: point.date,
              day: houseDay(point.date, this.locale, this.today()),
              value: point.value === null ? '—' : bodyweightShown(point.value, this.locale),
              estimate:
                point.estimate === null ? '—' : bodyweightShown(point.estimate, this.locale),
            },
          ],
    ),
  );

  /** A finger or the mouse button lands on the plot: the nearest day is kept while it is held. */
  protected pressStart(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.currentTarget as HTMLElement;
    const day = this.nearest(event.clientX, target);
    if (day === null) return;
    // jsdom has no pointer capture; a browser keeps the moves coming once the finger leaves the plot.
    if (typeof target.setPointerCapture === 'function') target.setPointerCapture(event.pointerId);
    this.press = { pointerId: event.pointerId, before: this.kept(), start: day, moved: false };
    this.quiet = null;
    this.hovered.set(null);
    this.kept.set(day);
  }

  /** A held press moves the kept day sideways; a mouse with no button down reads the day it is over. */
  protected pointerMove(event: PointerEvent): void {
    const press = this.press;
    if (press) {
      if (event.pointerId !== press.pointerId) return;
      const day = this.nearest(event.clientX, event.currentTarget as HTMLElement);
      if (day === null) return;
      if (day !== press.start) press.moved = true;
      this.kept.set(day);
      return;
    }
    if (event.pointerType !== 'mouse') return;
    const day = this.nearest(event.clientX, event.currentTarget as HTMLElement);
    if (day === null || day === this.quiet) return;
    this.quiet = null;
    this.hovered.set(day);
  }

  /** The day stays kept on release; a click or a tap on the day already kept lets it go. */
  protected pressEnd(event: PointerEvent): void {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    this.press = null;
    if (!press.moved && press.start === press.before) {
      this.kept.set(null);
      if (event.pointerType === 'mouse') this.quiet = press.start;
    }
  }

  /** The page took the touch to scroll: the day kept before it is kept again. */
  protected pressCancel(event: PointerEvent): void {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    this.press = null;
    this.kept.set(press.before);
  }

  /** The press lost its pointer some other way: it ends where it is. */
  protected captureLost(event: PointerEvent): void {
    if (this.press?.pointerId === event.pointerId) this.press = null;
  }

  /** The mouse leaves the plot: the kept day, if any, is read again. */
  protected pointerLeave(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return;
    this.quiet = null;
    this.hovered.set(null);
  }

  /**
   * A click or a tap anywhere outside the plot lets the kept day go. It is read on release, not as a click: a phone
   * may send no click for a tap on plain text, and a touch that scrolls the page ends in a cancel, so a scroll keeps it.
   */
  protected outside(event: PointerEvent): void {
    if (this.kept() === null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const plot = this.element.nativeElement.querySelector('.scrub');
    if (plot && event.target instanceof Node && plot.contains(event.target)) return;
    this.kept.set(null);
  }

  /**
   * Arrow keys step a day and keep it, Home and End go to the first and the latest; Escape lets the
   * day read go.
   */
  protected scrubKey(event: KeyboardEvent): void {
    const last = this.readable().length - 1;
    const now = this.valueNow();
    if (event.key === 'Escape') {
      if (this.cursor() === null) return;
      event.preventDefault();
      this.quiet = this.hovered();
      this.hovered.set(null);
      this.kept.set(null);
      return;
    }
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        next = Math.min(last, now + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        next = Math.max(0, now - 1);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    // A mouse resting on the plot reads nothing until it moves on, so the key's day shows.
    this.quiet = this.hovered();
    this.hovered.set(null);
    this.kept.set(next);
  }

  /**
   * Maps the pointer onto the plot's drawn width (the SVG is drawn left to right whatever the
   * page's direction) and finds the nearest day, as a place in `readable`.
   */
  private nearest(clientX: number, target: HTMLElement): number | null {
    const rect = target.getBoundingClientRect();
    if (!(rect.width > 0)) return null;
    const x = ((clientX - rect.left) / rect.width) * WIDTH;
    let nearest = 0;
    let distance = Infinity;
    this.readable().forEach((reading, place) => {
      const gap = Math.abs(this.x(reading.index) - x);
      if (gap < distance) {
        distance = gap;
        nearest = place;
      }
    });
    return nearest;
  }
}
