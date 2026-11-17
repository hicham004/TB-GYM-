import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  LOCALE_ID,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { dayInZone, houseDay } from '../../core/i18n/house-dates';
import { CsrfService } from '../../core/security/csrf.service';
import { Button } from '../../ui/button';
import { EmptyState } from '../../ui/empty-state';
import { TrainApi } from '../train/train-api';
import {
  houseClock,
  refusalSentence,
  trainRefusal,
  type TrainSignUp,
  weekdayOf,
} from '../train/train.models';

/** The server refuses a sign-up sent within three seconds of the read that stamped it (CLI-024). */
const MINIMUM_FORM_MS = 3000;

/**
 * Today for someone whose email is confirmed and whose sign-up waits for a place at TB Gym (trainee fix
 * plan T1b, decision D13): what is happening, the day sign-up opens again or the one tap that finishes it,
 * and the last day the sign-up is kept. TB Gym lets the person in by itself when a place opens; the tap is
 * for someone who comes back first. The server decides each answer (CLI-024).
 */
@Component({
  selector: 'app-trainee-waiting',
  imports: [Button, EmptyState, RouterLink],
  templateUrl: './trainee-waiting.html',
  styleUrl: './trainee-waiting.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TraineeWaiting {
  private readonly api = inject(TrainApi);
  private readonly auth = inject(AuthStore);
  private readonly csrf = inject(CsrfService);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly answerLine = viewChild<ElementRef<HTMLElement>>('answerLine');

  /** The status read, whose caller is `Waiting`. */
  readonly signUp = input.required<TrainSignUp>();
  /** When that read came back: its form stamp is refused for three seconds after (`Date.now()`). */
  readonly readAt = input.required<number>();
  /** The person is in: the place was given by this tap, an earlier one or TB Gym meanwhile. */
  readonly joined = output<void>();
  /** Sign-up changed under the tap (closed, full, or the sign-up gone): the status is read again. */
  readonly changed = output<void>();

  protected readonly finishing = signal(false);
  protected readonly answer = signal<string | null>(null);
  /** A document was published after the form was sent: it is accepted on the sign-up page. */
  protected readonly legal = signal(false);

  protected readonly heading = computed(() => {
    switch (this.signUp().status) {
      case 'Open':
        return $localize`A place is open`;
      case 'Full':
        return $localize`Your place is waiting`;
      case 'Closed':
        return $localize`Sign-up is closed right now`;
    }
  });

  protected readonly description = computed(() => {
    const view = this.signUp();
    const keep = this.keepLine(view);
    switch (view.status) {
      case 'Open':
        return join($localize`Your email is confirmed and a place is open now.`, keep);
      case 'Full': {
        const day = weekdayOf(view.opensAgainOn, this.locale);
        const opens = day ? $localize`Sign-up opens again on ${day}:weekday:.` : null;
        return join(
          $localize`Your email is confirmed, but this week’s places are taken. TB Gym lets you in as soon as a place opens, and emails you.`,
          opens,
          keep,
        );
      }
      case 'Closed':
        return join(
          $localize`Your email is confirmed, but TB Gym isn’t taking new sign-ups at the moment. You’ll get an email when a place opens.`,
          keep,
        );
    }
  });

  /** For a device on another clock than the house's: when its "Monday" starts there. Full only. */
  protected readonly clock = computed(() => {
    const view = this.signUp();
    if (view.status !== 'Full' || !view.opensAgainOn) return null;
    const clock = houseClock(view.timeZoneId, this.locale);
    return clock?.abroad ? clock : null;
  });

  /**
   * One tap: the server takes the name and date of birth the sign-up already holds (T1a). A stamp it no
   * longer takes (a page left open for a day) is read again and sent once more, as the form does.
   */
  protected async finish(): Promise<void> {
    const email = this.auth.user()?.email;
    if (this.finishing() || this.signUp().status !== 'Open' || !email) return;
    this.finishing.set(true);
    this.answer.set(null);
    this.legal.set(false);
    try {
      let stamp = { formStamp: this.signUp().formStamp, readAt: this.readAt() };
      for (let attempt = 0; ; attempt++) {
        await this.waitOutTheMinimum(stamp.readAt);
        if (this.destroyRef.destroyed) return;
        await this.csrf.refresh();
        try {
          const result = await firstValueFrom(
            this.api.register({
              email,
              formStamp: stamp.formStamp,
              firstName: null,
              lastName: null,
              birthDate: null,
              password: null,
            }),
          );
          if (this.destroyRef.destroyed) return;
          if (result.joined) this.joined.emit();
          else this.changed.emit();
          return;
        } catch (error) {
          const kind = trainRefusal(error).kind;
          if (attempt > 0 || (kind !== 'stamp' && kind !== 'too-fast')) throw error;
          const fresh = await firstValueFrom(this.api.status());
          if (fresh.status !== 'Open' || fresh.caller !== 'Waiting') throw error;
          stamp = { formStamp: fresh.formStamp, readAt: Date.now() };
        }
      }
    } catch (error) {
      if (!this.destroyRef.destroyed) this.explain(error);
    } finally {
      this.finishing.set(false);
    }
  }

  private explain(error: unknown): void {
    const refusal = trainRefusal(error);
    switch (refusal.kind) {
      case 'already-joined':
        // A second tap, or TB Gym let the person in first: either way Today opens.
        this.joined.emit();
        return;
      case 'closed':
        // The button goes with the open state: the line, which stays, says why and takes the focus.
        this.say($localize`Sign-up closed a moment ago. Your sign-up keeps waiting.`);
        this.changed.emit();
        return;
      case 'full':
        this.say(
          $localize`This week’s last place was taken a moment ago. Your sign-up keeps waiting.`,
        );
        this.changed.emit();
        return;
      case 'stamp':
      case 'too-fast':
        this.say($localize`You couldn’t be signed up. Try again.`);
        this.changed.emit();
        return;
      case 'fields':
        // The sign-up itself is gone (kept its days, or removed): the read shows what stands now.
        this.changed.emit();
        return;
      case 'legal':
        this.legal.set(true);
        this.say(
          $localize`TB Gym’s documents changed since you signed up. Accept them on the sign-up page to finish.`,
        );
        return;
      case 'other':
        this.say(apiErrorMessage(error, $localize`You couldn’t be signed up. Try again.`));
        return;
      default:
        this.say(
          refusalSentence(refusal, this.locale) ?? $localize`You couldn’t be signed up. Try again.`,
        );
    }
  }

  private say(sentence: string): void {
    this.answer.set(sentence);
    afterNextRender(() => this.answerLine()?.nativeElement.focus(), { injector: this.injector });
  }

  /** "We keep your sign-up until Mon 15 Feb.": the house's day, with the year when it is another. */
  private keepLine(view: TrainSignUp): string | null {
    if (!view.waitingUntil) return null;
    const today = dayInZone(new Date(), view.timeZoneId);
    const day = houseDay(view.waitingUntil, this.locale, today);
    return $localize`We keep your sign-up until ${day}:day:.`;
  }

  private async waitOutTheMinimum(readAt: number): Promise<void> {
    const remaining = MINIMUM_FORM_MS + 200 - (Date.now() - readAt);
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
  }
}

function join(...sentences: (string | null)[]): string {
  return sentences.filter((sentence): sentence is string => !!sentence).join(' ');
}
