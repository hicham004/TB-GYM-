import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { HOUSE_COACH_PHOTO_SOURCE } from '../../core/house/house-coach-photo';
import type { HouseCoach } from '../../core/house/house-coach';

/** "by Rami", under a program's name: the coach's first name alone, no photo needed (CX19c). */
export function byCoach(name: string): string {
  return $localize`by ${name}:name:`;
}

/**
 * TB Gym's coach card (trainee fix plan CX19c, Q2 (a)): the photo, round, when the build has one (never
 * initials in its place), "{name}, TB Gym's coach" and the admin's two lines, each in its own direction.
 * Shown on `/train` and in Max's group on Membership. One person only. Its colours are the page's: the
 * website's on `/train`, which stays light whatever the phone shows, and the app's elsewhere. The photo
 * sits above the words when both don't fit side by side.
 */
@Component({
  selector: 'app-house-coach-card',
  template: `
    @if (photo; as face) {
      <img
        class="face"
        [src]="face.src"
        [attr.width]="face.width"
        [attr.height]="face.height"
        alt=""
        loading="lazy"
        decoding="async"
        data-coach-photo
      />
    }
    <div class="words">
      <p class="name" data-coach-name i18n>
        <bdi dir="auto">{{ coach().firstName }}</bdi
        >, TB Gym’s coach
      </p>
      @if (coach().lineOne; as line) {
        <p class="line" data-coach-line>
          <bdi dir="auto">{{ line }}</bdi>
        </p>
      }
      @if (coach().lineTwo; as line) {
        <p class="line" data-coach-line>
          <bdi dir="auto">{{ line }}</bdi>
        </p>
      }
    </div>
  `,
  styles: `
    :host {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-12, 12px) var(--space-16, 16px);
    }

    .face {
      block-size: 72px;
      border-radius: 50%;
      flex: none;
      inline-size: 72px;
      object-fit: cover;
    }

    .words {
      display: grid;
      flex: 1 1 12rem;
      gap: var(--space-4, 4px);
      min-inline-size: 0;
    }

    p {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .name {
      color: var(--home-ink, var(--tb-ink));
      font-weight: var(--font-weight-strong, 600);
    }

    .line {
      color: var(--home-muted, var(--tb-muted));
      font-size: var(--text-compact-size);
      line-height: var(--text-compact-line-height);
    }
  `,
  host: { 'data-coach-card': '' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HouseCoachCard {
  readonly coach = input.required<HouseCoach>();

  protected readonly photo = inject(HOUSE_COACH_PHOTO_SOURCE);
}
