import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  OnInit,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ChooseOwnTargetRequest, OwnNumbersView } from '../../core/api/generated';
import { Control, Field } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { EntryActions } from '../../ui/sheet-parts';
import { BodyDataYes } from '../progress/body-data-yes';
import { FoodApi } from './food-api';
import { ownCaloriesProblems } from './food-numbers.models';
import { typedNumber } from './food-page.models';
import { FoodTargetSheet } from './food-target-sheet';

/**
 * "Your own number" (the trainee fix plan's CX17b2, item 9; CX39a's PersonChosenTarget 1.0), in a sheet: one box,
 * calories a day, in any script's digits, starting from an own number in force. "Use this number" sends it with one key,
 * so a double tap keeps one. The screen checks no floor: the server does, and its refusal reads the plan's sentence
 * with Get help, in the sheet's own tone, the number kept as typed.
 */
@Component({
  selector: 'app-food-own-number',
  imports: [BodyDataYes, Control, EntryActions, Field, FormSummary, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      <app-field
        [label]="caloriesLabel"
        [errors]="boxErrors('calories', issues(), 'calories')"
        density="touch"
      >
        <input
          appControl
          name="calories"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          [value]="text()"
          (input)="type($any($event.target).value)"
          (blur)="attempt.touch('calories')"
        />
      </app-field>
      @if (floor(); as sentence) {
        <p class="floor" role="status" data-own-floor>
          {{ sentence }}&ngsp;<a class="help" routerLink="/get-help" data-get-help i18n>Get help</a>
        </p>
      }
      <app-form-summary>
        @if (error(); as message) {
          {{ message }}
        } @else if (attempt.wasTried() && issues().length > 0) {
          <ng-container i18n>Check the fields marked above.</ng-container>
        }
      </app-form-summary>
      <app-entry-actions
        [form]="formId"
        [saveLabel]="saveLabel"
        [busyLabel]="busyLabel"
        [busy]="busy()"
        (notNow)="notNow.emit()"
      />
      <app-body-data-yes />
    </form>
  `,
  styles: `
    :host {
      display: block;
    }
    .body {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    p {
      margin: 0;
      overflow-wrap: anywhere;
    }
    // The plan's floor sentence in the sheet's own ink: a fact with a way to help, never a warning.
    .floor {
      color: var(--tb-ink);
      line-height: 1.5;
    }
    .help {
      color: var(--tb-ink);
      font-weight: 600;
      text-underline-offset: 3px;
    }
    .help:focus-visible {
      border-radius: 4px;
      outline: 3px solid var(--tb-focus);
      outline-offset: 2px;
    }
  `,
})
export class FoodOwnNumber extends FoodTargetSheet implements OnInit {
  private readonly api = inject(FoodApi);

  /** The number of one's own in force, the box's start; null for an empty box. */
  readonly start = input<number | null>(null);
  /** The numbers as they now read, once the number was kept. */
  readonly chosen = output<OwnNumbersView>();

  protected readonly caloriesLabel = $localize`Calories a day (kcal)`;
  protected readonly saveLabel = $localize`Use this number`;
  protected readonly busyLabel = $localize`Saving…`;

  protected readonly text = signal('');
  protected readonly issues = computed(() => ownCaloriesProblems(typedNumber(this.text())));

  private startedText = '';
  /** The idempotency key and the number it was made for: the same number sends the same key. */
  private keyed: { readonly calories: number; readonly key: string } | null = null;

  constructor() {
    super();
    effect(() => {
      const now = this.text().trim();
      untracked(() => this.dirtyChange.emit(now !== this.startedText));
    });
  }

  ngOnInit(): void {
    const start = this.start();
    this.startedText = start === null ? '' : String(start);
    this.text.set(this.startedText);
  }

  protected type(text: string): void {
    this.text.set(text);
    this.forget('calories');
    this.floor.set(null);
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    if (this.issues().length > 0) {
      this.refuse();
      return;
    }
    const request = this.request();
    const answer = await this.keepTarget(
      () => this.api.chooseOwn(request),
      ['calories'],
      $localize`Your number couldn’t be saved. Please try again.`,
    );
    if (answer !== null) {
      this.keyed = null;
      this.chosen.emit(answer);
    }
  }

  private request(): ChooseOwnTargetRequest {
    const calories = typedNumber(this.text()) ?? 0;
    if (this.keyed?.calories !== calories) {
      this.keyed = { calories, key: crypto.randomUUID() };
    }
    return { idempotencyKey: this.keyed.key, calories };
  }
}
