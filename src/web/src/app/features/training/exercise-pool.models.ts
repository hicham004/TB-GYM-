import { formatNumber } from '@angular/common';
import type { Params } from '@angular/router';
import type {
  BodyPart,
  ExerciseEquipment,
  MuscleGroup,
  PoolExerciseView,
} from '../../core/api/generated';
import {
  exerciseClassificationLabel,
  exerciseEquipmentLabel,
  movementPatternLabel,
} from '../../core/i18n/display-labels';
import type { UiMenuItem } from '../../ui/menu';
import type { ClipDemo } from './demo-clips';
import { EQUIPMENT, initialsOf, MUSCLES } from './exercise-library.models';
import { poolExerciseDetail, poolMuscleLabel } from './own-workout.models';

/**
 * TB Gym's exercise pool as its trainee browses it (notes plan N9b4, LIB-006): the filters the page
 * keeps in the address (a search, a part of the body or a muscle, and the equipment), an exercise's card
 * and the facts its page lists, in the trainee's words.
 */

/** The longest search kept from the address, as the coach's library keeps it. */
const QUERY_LENGTH = 200;

/** The parts of the body the Muscle chip offers before the muscles, as the server names them (LIB-010). */
export const BODY_PARTS: readonly BodyPart[] = ['Legs', 'Arms'];

export interface PoolFilters {
  readonly query: string;
  /**
   * Legs or Arms: the exercises whose main muscle is in it (LIB-010). A part and a muscle are one choice
   * of the Muscle chip, so one of them at most is set (the trainee fix plan's CX35b1, L342).
   */
  readonly part: BodyPart | null;
  readonly muscle: MuscleGroup | null;
  readonly equipment: ExerciseEquipment | null;
}

export type PoolFilterKey = 'muscle' | 'equipment';

export const NO_POOL_FILTERS: PoolFilters = {
  query: '',
  part: null,
  muscle: null,
  equipment: null,
};

const pick = <T extends string>(
  value: string | null | undefined,
  allowed: readonly T[],
): T | null => (value && (allowed as readonly string[]).includes(value) ? (value as T) : null);

/**
 * The filters an address asks for (`?q=&part=&muscle=&equipment=`). A part, muscle or equipment the pool
 * does not know is left out, never sent: the server answers an unknown value with a 400. An address
 * naming a part and a muscle keeps the part, the chip's one choice.
 */
export function poolFiltersFrom(
  params: Readonly<Record<string, string | null | undefined>>,
): PoolFilters {
  const part = pick(params['part'], BODY_PARTS);
  return {
    query: (params['q'] ?? '').trim().slice(0, QUERY_LENGTH),
    part,
    muscle: part ? null : pick(params['muscle'], MUSCLES),
    equipment: pick(params['equipment'], EQUIPMENT),
  };
}

/** The address's query parameters for these filters; one not set is left out, so the address stays short. */
export function poolFilterParams(filters: PoolFilters): Params {
  return {
    q: filters.query.trim().slice(0, QUERY_LENGTH) || null,
    part: filters.part,
    muscle: filters.muscle,
    equipment: filters.equipment,
  };
}

export function isPoolFiltered(filters: PoolFilters): boolean {
  return (
    filters.query.trim() !== '' ||
    filters.part !== null ||
    filters.muscle !== null ||
    filters.equipment !== null
  );
}

/** A chip's choice: on the Muscle chip a part clears a muscle and a muscle a part; Any clears both. */
export function withPoolFilter(
  filters: PoolFilters,
  key: PoolFilterKey,
  value: string,
): PoolFilters {
  if (key === 'equipment') return { ...filters, equipment: pick(value, EQUIPMENT) };
  const part = pick(value, BODY_PARTS);
  return { ...filters, part, muscle: part ? null : pick(value, MUSCLES) };
}

/** "Legs", "Arms": a part of the body in the trainee's words. */
export function poolPartLabel(part: BodyPart): string {
  return part === 'Legs' ? $localize`Legs` : $localize`Arms`;
}

/** Equipment in the trainee's words: an exercise that needs none says so ("No equipment"). */
export function poolEquipmentLabel(value: ExerciseEquipment): string {
  return value === 'None' ? $localize`No equipment` : exerciseEquipmentLabel(value);
}

export interface PoolChip {
  readonly key: PoolFilterKey;
  /** What the chip reads and is named: "Muscle", or what it filters by once set ("Muscle: Front of thighs"). */
  readonly name: string;
  readonly active: boolean;
  /** The action of the choice in effect, marked in the chip's list. */
  readonly current: string;
  readonly items: readonly UiMenuItem[];
}

/** A chip's choices as menu items, each read in the trainee's words and sent by its value. */
const choices = <T extends string>(all: readonly T[], label: (item: T) => string): UiMenuItem[] =>
  all.map((item) => ({ label: label(item), action: item }));

function chip(
  key: PoolFilterKey,
  title: string,
  value: string | null,
  chosen: string | null,
  items: readonly UiMenuItem[],
): PoolChip {
  return {
    key,
    name: chosen ? $localize`${title}:filter:: ${chosen}:value:` : title,
    active: value !== null,
    current: value ?? '',
    items: [{ label: $localize`Any`, action: '' }, ...items],
  };
}

/**
 * The pool's two filters: "Any", then every value, as the coach's library offers them; the Muscle chip
 * offers "Legs" and "Arms" before the muscles (the trainee fix plan's CX35b1, L342).
 */
export function poolChips(filters: PoolFilters): PoolChip[] {
  const { part, muscle, equipment } = filters;
  return [
    chip(
      'muscle',
      $localize`Muscle`,
      part ?? muscle,
      part ? poolPartLabel(part) : muscle ? poolMuscleLabel(muscle) : null,
      [...choices(BODY_PARTS, poolPartLabel), ...choices(MUSCLES, poolMuscleLabel)],
    ),
    chip(
      'equipment',
      $localize`Equipment`,
      equipment,
      equipment ? poolEquipmentLabel(equipment) : null,
      choices(EQUIPMENT, poolEquipmentLabel),
    ),
  ];
}

/**
 * "42 exercises", "3 exercises match", "48 of 120 shown": the server's count, never the rows read
 * alone, in the coach's library's words. A search or filter that finds nothing says so in the empty
 * state's own words, so the page's status line is heard then too (WCAG 4.1.3); an empty pool has no
 * line, since nothing there can be searched.
 */
export function poolSummaryLine(
  total: number,
  shown: number,
  filtered: boolean,
  locale: string,
): string {
  if (shown === 0) return filtered ? $localize`No exercise matches` : '';
  const count = formatNumber(total, locale, '1.0-0');
  if (shown < total) {
    return $localize`${formatNumber(shown, locale, '1.0-0')}:shown: of ${count}:total: shown`;
  }
  if (filtered) {
    return total === 1 ? $localize`1 exercise matches` : $localize`${count}:count: exercises match`;
  }
  return total === 1 ? $localize`1 exercise` : $localize`${count}:count: exercises`;
}

/** An exercise's demos as a clip plays them: each with what the pool says it is. */
export function clipDemos(exercise: PoolExerciseView): readonly ClipDemo[] {
  return exercise.demos.map((demo) => ({ id: demo.mediaAssetId, kind: demo.kind }));
}

/** One exercise's card in the pool's list. */
export interface PoolCard {
  readonly id: string;
  readonly name: string;
  /** "Kettlebell · Front of thighs", as the picker reads it. */
  readonly detail: string;
  readonly demos: readonly ClipDemo[];
  /** Its letters on a quiet tile where it has no demo, as the coach's library draws one. */
  readonly initials: string;
}

export function poolCard(exercise: PoolExerciseView): PoolCard {
  return {
    id: exercise.id,
    name: exercise.name,
    detail: poolExerciseDetail(exercise),
    demos: clipDemos(exercise),
    initials: initialsOf(exercise.name),
  };
}

/**
 * The exercise an address names, or null when it cannot name one (a dot, a slash or a space): such an
 * address is the page's "not in the pool" at once, and nothing is asked for it.
 */
export function poolExerciseIdFrom(value: string | null | undefined): string | null {
  return value && /^[\w-]+$/.test(value) ? value : null;
}

/** Other's own name where the house gave one ("Rehab"), else the type's (LIB-005). */
export function poolTypeLabel(exercise: PoolExerciseView): string {
  return exercise.typeName?.trim() || exerciseClassificationLabel(exercise.classification);
}

export interface PoolFact {
  readonly key: 'equipment' | 'movement' | 'type' | 'logged' | 'main' | 'also';
  readonly term: string;
  readonly value: string;
}

/**
 * What an exercise's page lists about it: "Logged in" only for a hold or cardio (CX36b2, L372), since reps and a
 * weight are how every other exercise is logged; the muscles it also works only when there are some.
 */
export function poolExerciseFacts(exercise: PoolExerciseView): PoolFact[] {
  const named = (role: 'Primary' | 'Secondary') =>
    exercise.muscles
      .filter((muscle) => muscle.role === role)
      .map((muscle) => poolMuscleLabel(muscle.muscle));
  const main = named('Primary');
  const also = named('Secondary');
  const facts: PoolFact[] = [
    { key: 'equipment', term: $localize`Equipment`, value: poolEquipmentLabel(exercise.equipment) },
    {
      key: 'movement',
      term: $localize`Movement`,
      value: movementPatternLabel(exercise.movementPattern),
    },
    { key: 'type', term: $localize`Type`, value: poolTypeLabel(exercise) },
  ];
  if (exercise.logging === 'Seconds') {
    facts.push({ key: 'logged', term: $localize`Logged in`, value: $localize`Seconds` });
  } else if (exercise.logging === 'Minutes') {
    facts.push({ key: 'logged', term: $localize`Logged in`, value: $localize`Minutes` });
  }
  if (main.length > 0) {
    facts.push({
      key: 'main',
      term: main.length === 1 ? $localize`Main muscle` : $localize`Main muscles`,
      value: main.join(', '),
    });
  }
  if (also.length > 0)
    facts.push({ key: 'also', term: $localize`Also works`, value: also.join(', ') });
  return facts;
}
