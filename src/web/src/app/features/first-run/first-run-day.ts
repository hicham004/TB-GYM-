import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  LOCALE_ID,
  signal,
  type OnInit,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Button } from '../../ui/button';
import { Skeleton } from '../../ui/skeleton';
import { HouseSessionMoves } from '../training/house-session-moves';
import { toHouseSession, type HouseSessionMove } from '../training/house-session.models';
import { StarterApi } from '../training/starter-api';

/**
 * One day of the reveal's week (the trainee fix plan's CX13c): its session's moves as the page before a session
 * lists them (CX11a3's session read, CX11b1's list), each name opening its demo. Read when it is drawn, so a folded
 * day is read only once it is opened. Nothing is started here.
 */
@Component({
  selector: 'app-first-run-day',
  imports: [Button, HouseSessionMoves, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (state()) {
      @case ('loading') {
        <div aria-busy="true">
          <app-skeleton [label]="loadingLabel" [lines]="3" />
        </div>
      }
      @case ('failed') {
        <div class="failed">
          <p role="alert" i18n>This day couldn’t load.</p>
          <button appButton type="button" variant="outlined" size="touch" (click)="load()" i18n>
            Try again
          </button>
        </div>
      }
      @default {
        <app-house-session-moves plain [level]="3" [moves]="moves()" />
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .failed {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-8) var(--space-16);
    }

    p {
      margin: 0;
    }
  `,
})
export class FirstRunDay implements OnInit {
  private readonly starters = inject(StarterApi);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  /** The session of the program's week 1. */
  readonly sessionId = input.required<string>();
  /** The house's day, which decides whether a last time's year is said. */
  readonly today = input<string | null>(null);

  protected readonly loadingLabel = $localize`Loading the day’s moves…`;
  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly moves = signal<readonly HouseSessionMove[]>([]);

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const view = await firstValueFrom(this.starters.session(this.sessionId()));
      if (this.destroyRef.destroyed) return;
      this.moves.set(toHouseSession(view, this.today(), this.locale).moves);
      this.state.set('ready');
    } catch {
      if (!this.destroyRef.destroyed) this.state.set('failed');
    }
  }
}
