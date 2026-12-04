import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Button } from '../../ui/button';
import { ModalFooter } from '../../ui/modal-footer';

type QuestionKey = 'supervision' | 'symptoms' | 'condition';
type Answer = 'yes' | 'no';
/** What the answers say once Continue is pressed: stop for a doctor's check, or check with one first. */
type Shown = 'stop' | 'check';

let nextSheet = 0;

/**
 * The health self-check's sheet (CLI-031; the coachless plan's default 16 and R21, plan-final 3.10 and 5.12): three
 * questions, Yes or No, before a session TB Gym hands over. Pressed with all three No, Continue goes on. Yes to the
 * second, whatever the others say, stops: only "My doctor has cleared me" goes on. Yes to the first or third alone
 * asks for a doctor's word first: "My doctor said yes". Each question is a group of two native radios, so the
 * keyboard and a screen reader work as anywhere, with its answers 48 px tall, as the player's sheets' are. The
 * answers live in this component alone and go with it: nothing is sent or kept but the date, by the gate. The words
 * are the owner's to change once the lawyer reads them (2 Dec 2026), and never the PAR-Q's.
 */
@Component({
  selector: 'app-health-check-sheet',
  imports: [Button, ModalFooter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './health-check-sheet.html',
  styleUrl: './health-check-sheet.scss',
})
export class HealthCheckSheet {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly stateLine = viewChild<ElementRef<HTMLElement>>('stateLine');
  /** Answered so the start goes on: three No, or a doctor's word. */
  readonly done = output<void>();

  protected readonly id = `health-check-${++nextSheet}`;
  protected readonly questions: readonly { key: QuestionKey; text: string }[] = [
    {
      key: 'supervision',
      text: $localize`:@@healthCheck.supervision:Has a doctor told you to exercise only with medical supervision, or to be careful because of your heart, blood pressure, diabetes or kidneys?`,
    },
    {
      key: 'symptoms',
      text: $localize`:@@healthCheck.symptoms:Do you get chest pain, dizziness, fainting or unusual breathlessness when you’re active?`,
    },
    {
      key: 'condition',
      text: $localize`:@@healthCheck.condition:Are you pregnant, or recovering from an illness, injury or operation?`,
    },
  ];
  protected readonly answers = signal<Record<QuestionKey, Answer | null>>({
    supervision: null,
    symptoms: null,
    condition: null,
  });
  /** The first question left when Continue was pressed. */
  protected readonly missing = signal<QuestionKey | null>(null);
  protected readonly shown = signal<Shown | null>(null);

  protected pick(key: QuestionKey, answer: Answer): void {
    this.answers.update((answers) => ({ ...answers, [key]: answer }));
    // A changed answer takes the state away and brings Continue back.
    this.shown.set(null);
    if (this.missing() === key) this.missing.set(null);
  }

  protected proceed(): void {
    const answers = this.answers();
    const left = this.questions.find((question) => answers[question.key] === null);
    if (left) {
      this.missing.set(left.key);
      this.host.nativeElement
        .querySelector<HTMLInputElement>(`input[name="${this.id}-${left.key}"]`)
        ?.focus();
      return;
    }
    const shown: Shown | null =
      answers.symptoms === 'yes'
        ? 'stop'
        : answers.supervision === 'yes' || answers.condition === 'yes'
          ? 'check'
          : null;
    if (shown === null) {
      this.done.emit();
      return;
    }
    this.shown.set(shown);
    // The state's sentence is read first: it takes focus once drawn.
    afterNextRender(() => this.stateLine()?.nativeElement.focus(), { injector: this.injector });
  }

  /** A doctor's word, after Continue showed what the answers say. */
  protected cleared(): void {
    this.done.emit();
  }
}
