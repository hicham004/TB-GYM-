import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { SetsWaiting, type WaitingEvent } from '../training/sets-waiting';
import { dropWords, savedLateWords, waitingLineWords } from '../training/waiting-sets.words';

/**
 * Today names the sets waiting for a signal (the trainee fix plan's CX34b2 item 4, TRN-059): one quiet line above the
 * training card while sets of the chosen space wait, "{n} sets are waiting for a signal. They're sent by themselves.",
 * heard once on its status line, never a live region of its own. Saved, the line goes and "{n} sets saved." is heard
 * once; a refusal for good that comes off the player is said on the line, once (CX34b1 item 6). It starts the queue as
 * Today loads. A file of its own, drawn in a deferred block, so Today's own download carries neither it nor the queue.
 */
@Component({
  selector: 'app-today-sets-waiting',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (line(); as words) {
      <p class="today-sets-waiting" [class.today-sets-refused]="refused()" data-sets-waiting>
        {{ words }}
      </p>
    }
    <p class="tb-visually-hidden" role="status">
      @for (said of heard(); track said.version) {
        <span>{{ said.text }}</span>
      }
    </p>
  `,
  styles: `
    /* No box of its own in Today's grid, so the page's gaps stay as they were while nothing waits. */
    :host {
      display: contents;
    }

    .today-sets-waiting {
      color: var(--tb-muted);
      font-size: var(--text-compact-size);
      line-height: var(--text-compact-line-height);
      margin: 0;
      overflow-wrap: anywhere;
    }

    .today-sets-refused {
      color: var(--tb-ink);
    }
  `,
})
export class TodaySetsWaiting {
  private readonly sets = inject(SetsWaiting);
  private readonly tenants = inject(TenantStore);

  /** The chosen space's sets waiting: a set with two writes counts once; another space's are not named. */
  private readonly waiting = computed(
    () =>
      new Set(
        this.sets.waitingIn(this.tenants.selectedTenantId()).map((write) => write.setPerformanceId),
      ).size,
  );
  /** The words of the last refusal for good, kept on the line while Today shows this space. */
  private readonly refusal = signal<string | null>(null);
  protected readonly refused = computed(() => this.refusal() !== null);
  /** The refusal first, then what still waits: one line. */
  protected readonly line = computed(() => {
    const words = [
      this.refusal(),
      this.waiting() > 0 ? waitingLineWords(this.waiting()) : null,
    ].filter((part) => part !== null);
    return words.length > 0 ? words.join(' ') : null;
  });
  /**
   * What the status line says, a new span each time so the same words are heard again (W3); the one before stays, so a
   * refusal and the sets saved in one run are both heard.
   */
  protected readonly heard = signal<readonly { version: number; text: string }[]>([]);
  private version = 0;
  /** The waiting line was heard: it is not heard again while sets still wait (read once, not at every change). */
  private waitingHeard = false;
  /** Sets saved in the run under way, said once at its end (L395). */
  private saved = 0;
  /** The status line is on the page: a live region drawn with its words is not read, so nothing is said before. */
  private drawn = false;

  constructor() {
    const unlisten = this.sets.listen((event) => this.onWaiting(event));
    inject(DestroyRef).onDestroy(unlisten);
    // A space chosen again starts afresh: its refusals not yet said are said now, once (CX34b1 item 6).
    effect(() => {
      this.tenants.selectedTenantId();
      untracked(() => {
        this.refusal.set(null);
        this.waitingHeard = false;
        this.saved = 0;
        if (this.drawn) this.sayDrops();
      });
    });
    effect(() => {
      const count = this.waiting();
      untracked(() => {
        if (this.drawn) this.hearWaiting(count);
      });
    });
    afterNextRender(() => {
      this.drawn = true;
      this.hearWaiting(untracked(this.waiting));
      this.sayDrops();
    });
    this.sets.start();
  }

  private onWaiting(event: WaitingEvent): void {
    const tenant = this.tenants.selectedTenantId();
    switch (event.kind) {
      case 'saved':
        if (event.write.tenantId === tenant) this.saved++;
        return;
      case 'dropped':
        // Before the status line is drawn, they wait to be said with the rest.
        if (event.drop.tenantId === tenant && this.drawn) this.sayDrops();
        return;
      case 'ended':
        if (this.saved > 0) this.say(savedLateWords(this.saved));
        this.saved = 0;
        return;
      // A set added or removed in a workout of one's own, answered (CX34b3): no set logged, so nothing is said.
      case 'read':
      case 'changed':
        return;
    }
  }

  /** The waiting line is heard once while sets wait, never at every change of the count. */
  private hearWaiting(count: number): void {
    if (count > 0 && !this.waitingHeard) this.say(waitingLineWords(count));
    this.waitingHeard = count > 0;
  }

  /** The chosen space's refusals for good not yet said, taken once: the last one is said, on the line. */
  private sayDrops(): void {
    const last = this.sets.takeDrops(this.tenants.selectedTenantId()).at(-1);
    if (!last) return;
    const words = dropWords(last);
    this.refusal.set(words);
    this.say(words);
  }

  private say(text: string): void {
    this.heard.update((said) => [...said.slice(-1), { version: ++this.version, text }]);
  }
}
