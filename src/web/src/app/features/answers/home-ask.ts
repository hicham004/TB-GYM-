import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Button } from '../../ui/button';
import { AnswersApi } from './answers-api';

let nextId = 0;

/**
 * "No home program yet. I want one" (the trainee fix plan's CX13c; the coachless plan's 3.5), on the reveal and on the
 * shelf: the tap keeps the ask through CX13a's one route (`POST …/me/home-program`, the first tap kept, a second
 * changing nothing), then the line thanks them. The answer is the server's to count (the House page's count); nothing
 * is kept on the phone, and a failed send says so with the button still there. `noted` tells the page once it is kept:
 * the ask moves the profile's version, which the first run's end sends.
 */
@Component({
  selector: 'app-home-ask',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="line" data-home-ask>
      <span [id]="leadId">{{ lead() }}</span
      >&ngsp;
      @if (state() === 'noted') {
        <span #thanks class="thanks" tabindex="-1" data-home-ask-thanks i18n
          >Thanks. TB Gym has noted it.</span
        >
      } @else {
        <button
          appButton
          type="button"
          variant="link"
          class="ask"
          [attr.aria-describedby]="leadId"
          [loading]="state() === 'sending'"
          (click)="ask()"
          data-home-ask-button
          i18n
        >
          I want one
        </button>
      }
    </p>
    @if (state() === 'failed') {
      <p class="problem" role="alert" data-home-ask-problem i18n>
        This couldn’t be saved. Try again.
      </p>
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .line {
      align-items: baseline;
      color: var(--tb-muted);
      column-gap: 0.375rem;
      display: flex;
      flex-wrap: wrap;
      margin: 0;
      overflow-wrap: anywhere;
    }

    .ask {
      font-weight: 700;
      min-block-size: 1.5rem;
      padding-inline: 0;
    }

    .thanks {
      color: var(--tb-ink);
      font-weight: 600;
    }

    .thanks:focus-visible {
      outline: 3px solid var(--tb-focus);
      outline-offset: 2px;
    }

    .problem {
      background: var(--tb-danger-soft);
      border-radius: var(--tb-radius-control);
      color: var(--tb-ink);
      margin: 0.5rem 0 0;
      padding: 0.5rem 0.75rem;
    }

    @media (forced-colors: active) {
      .problem {
        border: 1px solid CanvasText;
      }
    }
  `,
})
export class HomeAsk {
  private readonly api = inject(AnswersApi);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly thanks = viewChild<ElementRef<HTMLElement>>('thanks');

  /** The words before the button: "Written for a gym. No home program yet." or "No home program yet." */
  readonly lead = input.required<string>();
  /** The ask is kept on the profile. */
  readonly noted = output();

  protected readonly leadId = `home-ask-${nextId++}`;
  protected readonly state = signal<'idle' | 'sending' | 'noted' | 'failed'>('idle');

  protected async ask(): Promise<void> {
    if (this.state() === 'sending' || this.state() === 'noted') return;
    this.state.set('sending');
    try {
      await this.api.askForHomeProgram();
      if (this.destroyRef.destroyed) return;
      this.state.set('noted');
      this.noted.emit();
      // The button is gone: its thanks takes the focus, so it is heard and the place is kept.
      afterNextRender(() => this.thanks()?.nativeElement.focus(), { injector: this.injector });
    } catch {
      if (!this.destroyRef.destroyed) this.state.set('failed');
    }
  }
}
