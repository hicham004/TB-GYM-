import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { query, settle, toggleFold } from '../../testing/dom';
import { TrendChart, type TrendPoint, type TrendWeek } from './trend-chart';

function day(date: string, value: number | null, estimate: number | null): TrendPoint {
  return { date, value, estimate };
}

interface ChartOptions {
  weeks?: TrendWeek[];
  audience?: 'self' | 'coach';
  unit?: string;
  today?: string;
  warmupDays?: number;
  changeShownBeside?: boolean;
}

async function render(points: TrendPoint[], options: ChartOptions = {}): Promise<HTMLElement> {
  return (await mount(points, options)).host;
}

async function mount(points: TrendPoint[], options: ChartOptions = {}) {
  const fixture = TestBed.createComponent(TrendChart);
  fixture.componentRef.setInput('points', points);
  fixture.componentRef.setInput('weeks', options.weeks ?? []);
  fixture.componentRef.setInput('unit', options.unit ?? 'kg');
  fixture.componentRef.setInput('today', options.today ?? '2026-10-10');
  fixture.componentRef.setInput('warmupDays', options.warmupDays ?? 90);
  if (options.audience) fixture.componentRef.setInput('audience', options.audience);
  if (options.changeShownBeside !== undefined) {
    fixture.componentRef.setInput('changeShownBeside', options.changeShownBeside);
  }
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, flush: () => settle(fixture) };
}

const read = (host: HTMLElement) => (host.textContent ?? '').replace(/\s+/g, ' ');
const texts = (host: HTMLElement, selector: string) =>
  Array.from(host.querySelectorAll(selector)).map((item) => item.textContent?.trim());
const legend = (host: HTMLElement) => texts(host, '.legend span');
/** The trend line's path as drawn: how many pieces it starts and how many segments it joins. */
const linePath = (host: HTMLElement) => {
  const d = host.querySelector('.trend-line')?.getAttribute('d') ?? '';
  return { starts: (d.match(/M/g) ?? []).length, segments: (d.match(/L/g) ?? []).length };
};
/**
 * Every day from `from` to `to` as the server sends them (PRG-002): a weigh-in and its estimate on the days named,
 * nothing on the others, since the trend is worked out only for a day with a weigh-in.
 */
function daysWith(from: string, to: string, weighIns: Record<string, number>): TrendPoint[] {
  const points: TrendPoint[] = [];
  for (let date = new Date(`${from}T00:00:00Z`); ; date.setUTCDate(date.getUTCDate() + 1)) {
    const iso = date.toISOString().slice(0, 10);
    const value = weighIns[iso] ?? null;
    points.push(day(iso, value, value === null ? null : value + 0.1));
    if (iso === to) return points;
  }
}

describe('TrendChart', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('shows two weigh-ins as readings in a compact chart, and asks for one more', async () => {
    const host = await render([day('2026-09-21', 82, 82), day('2026-09-28', 81.5, 81.6)]);

    expect(host.querySelector('.plot')?.classList.contains('compact')).toBe(true);
    expect(texts(host, '.reading-date')).toEqual(['21 Sep', '28 Sep']);
    expect(texts(host, '.reading-value')).toEqual(['82.0 kg', '81.5 kg']);
    expect(host.querySelector('.change')?.textContent?.trim()).toBe('−0.5 kg');
    expect(host.querySelector('.hint')?.textContent?.trim()).toBe(
      'Log 1 more weigh-in to see your trend line.',
    );
    // A trend and weekly averages are not claimed for two points, so only the weigh-in is keyed.
    expect(legend(host)).toEqual(['Weigh-in']);
    expect(host.querySelectorAll('.week-band')).toHaveLength(0);
    expect(host.querySelector('svg')?.getAttribute('aria-label')).toBe('Bodyweight readings');
  });

  it('says how many more a single weigh-in needs, with no change to report', async () => {
    const host = await render([day('2026-09-28', 81.5, null)]);

    expect(host.querySelector('.hint')?.textContent?.trim()).toBe(
      'Log 2 more weigh-ins to see your trend line.',
    );
    expect(host.querySelector('.readings')).toBeNull();
    expect(host.querySelectorAll('.observation')).toHaveLength(1);
  });

  it('tells a coach what is needed instead of asking them to log', async () => {
    const host = await render([day('2026-09-28', 81.5, null)], { audience: 'coach' });

    expect(host.querySelector('.hint')?.textContent?.trim()).toBe(
      'A trend line needs at least 3 weigh-ins.',
    );
  });

  it('shows no sign beside an unchanged weight', async () => {
    const host = await render([day('2026-09-21', 82.3, null), day('2026-09-28', 82.3, null)]);

    expect(host.querySelector('.change')?.textContent?.trim()).toBe('0.0 kg');
  });

  it('shows each weight to one decimal and works the change out from the two weights shown', async () => {
    // 172 lb read in kg is 78.018: "78.0 kg". The change from 77.96 ("78.0") is no change at all,
    // and from 77.94 ("77.9") it is the 0.1 the two shown weights differ by.
    const same = await render([day('2026-09-21', 77.96, null), day('2026-09-28', 78.018, null)]);
    expect(texts(same, '.reading-value')).toEqual(['78.0 kg', '78.0 kg']);
    expect(same.querySelector('.change')?.textContent?.trim()).toBe('0.0 kg');

    const up = await render([day('2026-09-21', 77.94, null), day('2026-09-28', 78.018, null)]);
    expect(texts(up, '.reading-value')).toEqual(['77.9 kg', '78.0 kg']);
    expect(up.querySelector('.change')?.textContent?.trim()).toBe('+0.1 kg');

    // Half away from zero on the shown digits: 81.95 is 82.0, so 81.95 to 82.04 is no change.
    const half = await render([day('2026-09-21', 81.95, null), day('2026-09-28', 82.04, null)]);
    expect(texts(half, '.reading-value')).toEqual(['82.0 kg', '82.0 kg']);
    expect(half.querySelector('.change')?.textContent?.trim()).toBe('0.0 kg');

    const down = await render([day('2026-09-21', 82.3, null), day('2026-09-28', 81.9, null)]);
    expect(down.querySelector('.change')?.textContent?.trim()).toBe('−0.4 kg');
  });

  it('lists Chart values with each day as the app writes it and each weight to one decimal', async () => {
    const { fixture, host } = await mount(
      [
        day('2025-12-30', 78.018, 78.018),
        day('2025-12-31', null, null),
        day('2026-01-02', null, 77.95),
        day('2026-01-05', 172, 171.954),
      ],
      { today: '2026-01-05' },
    );
    await toggleFold(fixture, host, 'Chart values');

    const rows = Array.from(host.querySelectorAll('.values tbody tr')).map((row) =>
      Array.from(row.children).map((cell) => cell.textContent?.trim()),
    );
    // A day with neither a weigh-in nor an estimate is left out; another year keeps its year.
    expect(rows).toEqual([
      ['30 Dec 2025', '78.0', '78.0'],
      ['Fri 2 Jan', '—', '78.0'],
      ['Mon 5 Jan', '172.0', '172.0'],
    ]);
  });

  it('draws the full chart from three weigh-ins, with every series keyed', async () => {
    const host = await render(
      [day('2026-09-21', 82, 82), day('2026-09-24', 81.8, 81.9), day('2026-09-28', 81.5, 81.7)],
      { weeks: [{ from: '2026-09-21', toExclusive: '2026-09-28', mean: 81.9, observedDays: 2 }] },
    );

    expect(host.querySelector('.plot')?.classList.contains('compact')).toBe(false);
    expect(host.querySelector('.hint')).toBeNull();
    // The readings line (W13): the first weigh-in, the change and the latest, over the full chart too.
    expect(texts(host, '.reading-date')).toEqual(['21 Sep', '28 Sep']);
    expect(texts(host, '.reading-value')).toEqual(['82.0 kg', '81.5 kg']);
    expect(host.querySelector('.change')?.textContent?.trim()).toBe('−0.5 kg');
    expect(legend(host)).toEqual(['Trend estimate', 'Weekly average', 'Weigh-in']);
    expect(host.querySelectorAll('.week-band')).toHaveLength(1);
    expect(host.querySelectorAll('.observation')).toHaveLength(3);
    // The soft area under the trend runs down to the plot's floor at both ends.
    expect(host.querySelector('.trend-area')?.getAttribute('d')).toMatch(
      /^M16\.0 240 L16\.0 .* L704\.0 240 Z$/,
    );
  });

  /**
   * The trend line drawn (trainee fix plan CX42d, the coachless review's B21): an estimate exists only on a weigh-in's
   * day, so the line joins the estimates in date order and breaks only past the trend's warm-up (PRG-007).
   */
  describe('the trend line (CX42d)', () => {
    const tester = { '2026-11-28': 82.4, '2026-11-30': 82.1, '2026-12-02': 81.5 };

    it('joins weigh-ins two days apart into one line of two segments, with its area, and names it', async () => {
      const { fixture, host } = await mount(daysWith('2026-11-26', '2026-12-03', tester), {
        today: '2026-12-03',
      });

      expect(linePath(host)).toEqual({ starts: 1, segments: 2 });
      // One soft area under the joined line, down to the plot's floor.
      const area = host.querySelector('.trend-area')?.getAttribute('d') ?? '';
      expect((area.match(/M/g) ?? []).length).toBe(1);
      expect(area).toMatch(/Z$/);
      expect(legend(host)).toEqual(['Trend estimate', 'Weekly average', 'Weigh-in']);
      // A day with no weigh-in gains no value and no row in Chart values.
      await toggleFold(fixture, host, 'Chart values');
      expect(
        Array.from(host.querySelectorAll('.values tbody th')).map((cell) => cell.textContent),
      ).toEqual(['Sat 28 Nov', 'Mon 30 Nov', 'Wed 2 Dec']);
      expect(host.querySelectorAll('.observation')).toHaveLength(3);
    });

    it('joins a weigh-in a day as before', async () => {
      const host = await render(
        daysWith('2026-11-28', '2026-12-01', {
          '2026-11-28': 82,
          '2026-11-29': 81.9,
          '2026-11-30': 81.8,
          '2026-12-01': 81.6,
        }),
      );

      expect(linePath(host)).toEqual({ starts: 1, segments: 3 });
    });

    it('breaks the line only where two estimates lie further apart than the warm-up passed in', async () => {
      // 3 Jan to 3 Apr is 90 days, to 4 Apr 91.
      const within = await render(
        [day('2026-01-01', 82, 82), day('2026-01-03', 81.8, 81.9), day('2026-04-03', 80, 80.5)],
        { warmupDays: 90 },
      );
      expect(linePath(within)).toEqual({ starts: 1, segments: 2 });

      const past = await render(
        [day('2026-01-01', 82, 82), day('2026-01-03', 81.8, 81.9), day('2026-04-04', 80, 80.5)],
        { warmupDays: 90 },
      );
      expect(linePath(past)).toEqual({ starts: 2, segments: 1 });
      // The area keeps the run of two; the lone estimate after the gap has none.
      const area = past.querySelector('.trend-area')?.getAttribute('d') ?? '';
      expect((area.match(/M/g) ?? []).length).toBe(1);
      expect(legend(past)).toContain('Trend estimate');

      // The number is the view's: a shorter warm-up breaks the same days sooner.
      const short = await render(
        [day('2026-01-01', 82, 82), day('2026-01-03', 81.8, 81.9), day('2026-01-10', 80, 80.5)],
        { warmupDays: 6 },
      );
      expect(linePath(short)).toEqual({ starts: 2, segments: 1 });
    });

    it('names no trend while no line is drawn: every weigh-in past the warm-up from the last', async () => {
      const host = await render(
        [day('2026-01-01', 82, 82), day('2026-04-05', 81, 81.2), day('2026-07-10', 80, 80.4)],
        { warmupDays: 90 },
      );

      expect(linePath(host)).toEqual({ starts: 3, segments: 0 });
      expect(host.querySelector('.trend-area')?.getAttribute('d')).toBe('');
      expect(legend(host)).toEqual(['Weekly average', 'Weigh-in']);
      expect(host.querySelectorAll('.observation')).toHaveLength(3);
    });
  });

  /**
   * One change on the weight card (CX42d, PRG-005): while the card shows the weekly means' change beside its figure,
   * the readings show their two weigh-ins and no chip; without it, the chip stays.
   */
  describe('one change figure (CX42d)', () => {
    const points = [
      day('2026-09-21', 82, 82),
      day('2026-09-24', 81.8, 81.9),
      day('2026-09-28', 81.5, 81.7),
    ];
    const lastReading = (host: HTMLElement) =>
      texts(host, '.readings .end > span').join(' · ').replace(/\s+/g, ' ');

    it('shows the two weigh-ins with no chip while the card shows a change', async () => {
      const { host, flush } = await mount(points, { changeShownBeside: true });

      expect(texts(host, '.reading-value')).toEqual(['82.0 kg', '81.5 kg']);
      expect(host.querySelector('.change')).toBeNull();
      expect(host.querySelector('.readings')?.classList.contains('no-change')).toBe(true);

      // The day read shows in its own label; the latest reading stays (review fix plan F2).
      const slider = query<HTMLElement>(host, '.scrub');
      slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      await flush();
      expect(host.querySelector('.day-label')?.textContent?.trim()).toBe('Thu 24 Sep · 81.8 kg');
      expect(lastReading(host)).toBe('28 Sep · 81.5 kg');
      expect(host.querySelector('.change')).toBeNull();
    });

    it('keeps the chip when the card shows none, and by default', async () => {
      const told = await render(points, { changeShownBeside: false });
      expect(told.querySelector('.change')?.textContent?.trim()).toBe('−0.5 kg');
      expect(told.querySelector('.readings')?.classList.contains('no-change')).toBe(false);

      const untold = await render(points);
      expect(untold.querySelector('.change')?.textContent?.trim()).toBe('−0.5 kg');
    });

    it('drops the chip from two readings too', async () => {
      const host = await render([day('2026-09-21', 82, 82), day('2026-09-28', 81.5, 81.6)], {
        changeShownBeside: true,
      });

      expect(texts(host, '.reading-value')).toEqual(['82.0 kg', '81.5 kg']);
      expect(host.querySelector('.change')).toBeNull();
    });
  });

  /**
   * Reading a day (motion plan W13, review fix plan F2): the mouse reads the day it is over and a
   * click keeps it, a finger's tap keeps the nearest day, the arrow keys keep the day they step to;
   * the day read shows in a label beside its dot and the readings keep the latest.
   */
  describe('the scrub (W13)', () => {
    const points = [
      day('2026-09-21', 82, 82),
      day('2026-09-22', null, 81.95),
      day('2026-09-24', 81.8, 81.9),
      day('2026-09-28', 81.5, 81.7),
    ];
    const slider = (host: HTMLElement) => query<HTMLElement>(host, '.scrub');
    const lastReading = (host: HTMLElement) =>
      texts(host, '.readings .end > span').join(' · ').replace(/\s+/g, ' ');
    const label = (host: HTMLElement) =>
      host.querySelector('.day-label')?.textContent?.trim() ?? null;
    const key = (host: HTMLElement, name: string) => {
      const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
      slider(host).dispatchEvent(event);
      return event.defaultPrevented;
    };
    function pointer(
      host: HTMLElement,
      type: string,
      clientX: number,
      { pointerId = 1, pointerType = 'mouse' } = {},
    ) {
      slider(host).dispatchEvent(
        new PointerEvent(type, {
          clientX,
          pointerId,
          pointerType,
          button: 0,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
    /** The slider is 720 px wide from x = 100, so a client x maps onto the chart's own units. */
    function widen(host: HTMLElement) {
      vi.spyOn(slider(host), 'getBoundingClientRect').mockReturnValue({
        left: 100,
        width: 720,
        top: 0,
        height: 224,
        right: 820,
        bottom: 224,
        x: 100,
        y: 0,
        toJSON: () => ({}),
      });
    }

    it('is a slider over the plot that rests on the latest weigh-in, the chart keeping its name', async () => {
      const host = await render(points);

      const control = slider(host);
      expect(control.getAttribute('role')).toBe('slider');
      expect(control.getAttribute('aria-label')).toBe('Weigh-in to read');
      expect(control.getAttribute('aria-valuemin')).toBe('0');
      expect(control.getAttribute('aria-valuemax')).toBe('3');
      expect(control.getAttribute('aria-valuenow')).toBe('3');
      expect(control.getAttribute('aria-valuetext')).toBe('Mon 28 Sep · 81.5 kg');
      expect(host.querySelector('svg')?.getAttribute('role')).toBe('img');
      expect(host.querySelector('.cursor')).toBeNull();
      expect(host.querySelector('.guide')).toBeNull();
    });

    it('steps a day with the arrow keys, keeps it and reads the trend where no weigh-in was logged', async () => {
      const { host, flush } = await mount(points);

      expect(key(host, 'ArrowLeft')).toBe(true);
      await flush();
      expect(slider(host).getAttribute('aria-valuenow')).toBe('2');
      expect(slider(host).getAttribute('aria-valuetext')).toBe('Thu 24 Sep · 81.8 kg');
      expect(label(host)).toBe('Thu 24 Sep · 81.8 kg');
      // The readings keep the latest weigh-in and its change.
      expect(lastReading(host)).toBe('28 Sep · 81.5 kg');
      expect(host.querySelector('.change')?.textContent?.trim()).toBe('−0.5 kg');
      // The cursor and the guide sit on that day.
      const cursor = host.querySelector<HTMLElement>('.cursor')!;
      expect(parseFloat(cursor.style.left)).toBeCloseTo((100 * (16 + 688 * (2 / 3))) / 720, 1);
      expect(host.querySelector('.guide')?.getAttribute('x1')).toBe(String(16 + (688 * 2) / 3));

      key(host, 'ArrowLeft');
      await flush();
      expect(slider(host).getAttribute('aria-valuetext')).toBe('Tue 22 Sep · trend 82.0 kg');
      expect(label(host)).toBe('Tue 22 Sep · trend 82.0 kg');

      key(host, 'Home');
      await flush();
      expect(slider(host).getAttribute('aria-valuetext')).toBe('Mon 21 Sep · 82.0 kg');

      key(host, 'End');
      await flush();
      expect(slider(host).getAttribute('aria-valuenow')).toBe('3');
      expect(host.querySelector('.cursor')).not.toBeNull();
      // A key the slider does not take is left to the page.
      expect(key(host, 'Tab')).toBe(false);

      // The day stays kept when the slider loses focus; Escape lets it go.
      slider(host).dispatchEvent(new FocusEvent('blur'));
      await flush();
      expect(host.querySelector('.cursor')).not.toBeNull();
      expect(key(host, 'Escape')).toBe(true);
      await flush();
      expect(host.querySelector('.cursor')).toBeNull();
      expect(label(host)).toBeNull();
      expect(slider(host).getAttribute('aria-valuetext')).toBe('Mon 28 Sep · 81.5 kg');
      // With nothing read, Escape is left to the page.
      expect(key(host, 'Escape')).toBe(false);
    });

    it('reads the day under the mouse, keeps a day on a click or a tap, and lets it go', async () => {
      const { host, flush } = await mount(points);
      widen(host);

      // The mouse 300 units in reads the nearest day (245 of 720), the trend's estimate, and the
      // readings keep the latest; leaving the plot reads nothing.
      pointer(host, 'pointermove', 400);
      await flush();
      expect(slider(host).getAttribute('aria-valuenow')).toBe('1');
      expect(label(host)).toBe('Tue 22 Sep · trend 82.0 kg');
      expect(lastReading(host)).toBe('28 Sep · 81.5 kg');
      pointer(host, 'pointerleave', 400);
      await flush();
      expect(label(host)).toBeNull();

      // A click keeps the day; the mouse over another reads that one, and leaving reads the kept day.
      pointer(host, 'pointermove', 790);
      pointer(host, 'pointerdown', 790);
      pointer(host, 'pointerup', 790);
      pointer(host, 'pointermove', 100);
      await flush();
      expect(label(host)).toBe('Mon 21 Sep · 82.0 kg');
      pointer(host, 'pointerleave', 100);
      await flush();
      expect(label(host)).toBe('Mon 28 Sep · 81.5 kg');
      expect(slider(host).getAttribute('aria-valuenow')).toBe('3');

      // A click on the kept day lets it go, and the mouse resting there reads nothing until it moves on.
      pointer(host, 'pointermove', 790);
      pointer(host, 'pointerdown', 790);
      pointer(host, 'pointerup', 790);
      pointer(host, 'pointermove', 792);
      await flush();
      expect(label(host)).toBeNull();
      pointer(host, 'pointermove', 400);
      await flush();
      expect(label(host)).toBe('Tue 22 Sep · trend 82.0 kg');

      // A click outside the plot lets the kept day go; the press on the plot that kept it does not.
      pointer(host, 'pointerdown', 400);
      pointer(host, 'pointerup', 400);
      pointer(host, 'pointerleave', 400);
      await flush();
      expect(label(host)).toBe('Tue 22 Sep · trend 82.0 kg');
      document.body.dispatchEvent(
        new PointerEvent('pointerup', { pointerType: 'mouse', bubbles: true }),
      );
      await flush();
      expect(label(host)).toBeNull();

      // A finger's tap keeps the nearest day; a sideways drag moves it, and it stays on release.
      const touch = { pointerType: 'touch' };
      pointer(host, 'pointerdown', 100, touch);
      pointer(host, 'pointerup', 100, touch);
      await flush();
      expect(label(host)).toBe('Mon 21 Sep · 82.0 kg');
      pointer(host, 'pointerdown', 100, touch);
      pointer(host, 'pointermove', 600, touch);
      // Another pointer's move is not this press's.
      pointer(host, 'pointermove', 790, { ...touch, pointerId: 2 });
      pointer(host, 'pointerup', 600, touch);
      pointer(host, 'pointerleave', 600, touch);
      await flush();
      expect(label(host)).toBe('Thu 24 Sep · 81.8 kg');

      // The page taking the touch to scroll keeps the day kept before it.
      pointer(host, 'pointerdown', 790, touch);
      pointer(host, 'pointercancel', 790, touch);
      await flush();
      expect(label(host)).toBe('Thu 24 Sep · 81.8 kg');
    });

    it('scrubs between two readings in the compact chart, and offers no slider for one', async () => {
      const { host, flush } = await mount([
        day('2026-09-21', 82, 82),
        day('2026-09-28', 81.5, 81.6),
      ]);
      expect(slider(host).getAttribute('aria-valuemax')).toBe('1');
      key(host, 'Home');
      await flush();
      expect(label(host)).toBe('Mon 21 Sep · 82.0 kg');
      expect(lastReading(host)).toBe('28 Sep · 81.5 kg');
      expect(host.querySelector('.change')?.textContent?.trim()).toBe('−0.5 kg');

      const single = await render([day('2026-09-28', 81.5, null)]);
      expect(single.querySelector('.scrub')).toBeNull();
    });
  });

  it('places each weigh-in as a share of the chart, so a stretched chart never squashes a dot', async () => {
    const host = await render([day('2026-09-21', 82, null), day('2026-09-28', 81, null)]);

    const dots = Array.from(host.querySelectorAll<HTMLElement>('.observation'));
    expect(dots).toHaveLength(2);
    // The first and last day sit 16 and 704 of the 720-wide space in from the edge.
    expect(parseFloat(dots[0].style.left)).toBeCloseTo((100 * 16) / 720, 1);
    expect(parseFloat(dots[1].style.left)).toBeCloseTo((100 * 704) / 720, 1);
    // Plain elements: a stretched SVG circle would be an ellipse.
    expect(host.querySelectorAll('svg circle')).toHaveLength(0);
  });

  it('keeps the empty message when nothing was recorded', async () => {
    const host = await render([day('2026-09-28', null, null)]);

    expect(read(host)).toContain('Log a few weights to see your trend.');
    expect(host.querySelector('.plot')).toBeNull();
  });
});
