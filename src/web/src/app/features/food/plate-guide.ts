import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
} from '@angular/core';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { ASPETAR_RAMADAN, BDA_RAMADAN, Fasting } from '../fasting/fasting';
import { dishCards } from './plate-dishes';
import { CEDAR_GUIDE_URL, cedarLead, HOTEIT_URL, plateGoalLines } from './plate-guide.models';
import { ProteinPalms } from './protein-palms';

/**
 * The plate guide on Food (the trainee fix plan's CX17c; NUT-016), for a reader whose food log holds protein, carbs and
 * fat (Pro and Max; never Free): the plate with its hand ranges, the goal's lines, the protein palms, ten Lebanese dishes
 * from Hoteit et al. 2021, Lebanon's Cedar Food Guide and the two lines for pregnancy and diabetes. General guidance from
 * public sources, credited and linked, with no person's data, no coach's name or face (the coachless plan's 3.6), and no
 * number while Food's numbers are off or the check stands. The server decides who sees it (the read's `macrosShown`);
 * Food draws it only then, deferred, so no other reader downloads it. While "I'm fasting" is on (CX38b, Q14 (a)) a part
 * above the plate says the same plate serves iftar and suhoor, with no number, Aspetar and the BDA linked.
 */
@Component({
  selector: 'app-plate-guide',
  imports: [ProteinPalms],
  templateUrl: './plate-guide.html',
  styleUrl: './plate-guide.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlateGuide {
  private readonly selves = inject(ClientSelfStore);
  /** "I'm fasting" on this phone (CX38a): the iftar and suhoor part shows while it is on. */
  protected readonly fasting = inject(Fasting);
  private readonly locale = inject(LOCALE_ID);

  /** The house's day from Food's read, which the palms' ticks belong to. */
  readonly today = input.required<string>();
  /** Food's numbers show: the dishes' numbers and the Cedar guide's calorie lead with them. */
  readonly numbers = input(false);

  protected readonly cedarUrl = CEDAR_GUIDE_URL;
  protected readonly hoteitUrl = HOTEIT_URL;
  protected readonly aspetarUrl = ASPETAR_RAMADAN;
  protected readonly bdaUrl = BDA_RAMADAN;
  /** The goal's lines, the reader's own first; one "Keep your strength this month" while fasting (CX38a). */
  protected readonly goalLines = computed(() =>
    plateGoalLines(this.selves.profile()?.answers?.goal ?? null, this.fasting.on()),
  );
  protected readonly dishes = computed(() => dishCards(this.numbers(), this.locale));
  protected readonly cedarLead = computed(() => cedarLead(this.numbers()));
}
