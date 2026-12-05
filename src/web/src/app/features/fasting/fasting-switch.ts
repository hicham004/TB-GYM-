import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Checkbox } from '../../ui/checkbox';
import { Control } from '../../ui/field';
import { Fasting } from './fasting';

/** Aspetar's Ramadan guidelines (CC BY-NC-ND: linked, never adapted). */
export const ASPETAR_RAMADAN = 'https://pubmed.ncbi.nlm.nih.gov/37682254/';
/** The British Dietetic Association on sport and exercise during Ramadan. */
export const BDA_RAMADAN = 'https://www.bda.uk.com/resource/sport-and-exercise-during-ramadan.html';

let nextId = 0;

/**
 * Me's "I'm fasting" (the trainee fix plan's CX38a item 2, UI plan M8), a preference after Weights for a trainee of TB
 * Gym's own space: the kit's checkbox with its hint, saved at once on this phone (never on the account, so nothing can
 * fail), and while it is on the two safety lines and the sources, linked, never adapted. A lazy file of its own, its
 * own styles, so Me's stylesheets gain no rule.
 */
@Component({
  selector: 'app-fasting-switch',
  imports: [Checkbox, Control],
  templateUrl: './fasting-switch.html',
  styleUrl: './fasting-switch.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-fasting-switch': '' },
})
export class FastingSwitch {
  protected readonly fasting = inject(Fasting);
  protected readonly hintId = `fasting-hint-${++nextId}`;
  protected readonly aspetar = ASPETAR_RAMADAN;
  protected readonly bda = BDA_RAMADAN;

  protected choose(box: HTMLInputElement): void {
    if (box.checked) void this.fasting.turnOn();
    else this.fasting.turnOff();
  }
}
