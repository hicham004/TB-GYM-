import { Component, computed, input, LOCALE_ID, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonLink } from '../../ui/button';
import {
  endCoachSentence,
  endHeadline,
  endLineWords,
  runAgainName,
  runAgainWords,
  type ProgramEnd,
} from './program-end.models';

/**
 * A program's end, said (TRN-050, the trainee fix plan's CX22b): for TB Gym's starter, the one lift the server marks with
 * its first numbers against today's, {Coach}'s sentence to everyone who finishes it, and "See {program}", the program
 * after the starter. The player's finish and Today's card draw it alike. Since CX22c a house program's end has a second
 * face, on the finish that completes it: the marked lift's line, then "Run it again, heavier" and "Next: {program}" as
 * text links to those programs' pages. Nothing counts up and nothing is marked: no badge, colour or arrow (ADR 0043; UI
 * plan §2 rule 9). It imports from `core/`, `ui/` and the shared words files alone, never the player's or Today's own,
 * so the two lazy pages share it in one small chunk.
 */
@Component({
  selector: 'app-program-end',
  imports: [ButtonLink, RouterLink],
  templateUrl: './program-end.html',
  styleUrl: './program-end.scss',
})
export class ProgramEndPart {
  private readonly locale = inject(LOCALE_ID);
  readonly end = input.required<ProgramEnd>();
  /** {Coach}'s first name from the coach card's settings; null while they are empty or could not be read. */
  readonly coach = input<string | null>(null);
  /** The house's day, which "today" in the line names; the end's own day while none is given. */
  readonly today = input<string | null>(null);

  protected readonly starter = computed(() => this.end().kind === 'Starter');
  protected readonly program = computed(() => this.end().kind === 'Program');
  protected readonly headline = computed(() => {
    const end = this.end();
    const line = endHeadline(end);
    return line
      ? {
          lift: line.exerciseName,
          words: endLineWords(line, end, this.today() ?? end.today, this.locale),
        }
      : null;
  });
  protected readonly sentence = computed(() =>
    endCoachSentence(this.end().weeksTaken, this.locale),
  );
  protected readonly next = computed(() => this.end().next);
  /** The program to run again (CX22a's `again`): this one while it is on the shelf and no run of it is under way. */
  protected readonly again = computed(() => this.end().again);
  protected readonly againWords = runAgainWords();
  protected readonly againName = computed(() => {
    const again = this.again();
    return again ? runAgainName(again.name) : null;
  });
}
