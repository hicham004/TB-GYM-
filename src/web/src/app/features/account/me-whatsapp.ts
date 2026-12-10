import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  output,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { whatsAppChat } from '../../core/website/website-settings';
import { Icon } from '../../ui/icon';
import { HousePlansApi } from './house-plans-api';
import type { HouseContact } from './house-plans.models';
import { whatsAppMessages } from './house-whatsapp';

/**
 * Me's WhatsApp row (trainee fix plan CX30, the owner's Q2 (a)), for a trainee of TB Gym's own space, Max
 * included: "Questions about your plan or paying?" over "WhatsApp TB Gym at {number} · {hours}", one link
 * that opens a chat with the membership message outside the app, and "Please don't send health details on
 * WhatsApp." under the row, outside the link. Its own lazy part: it reads the trainee's plans read once Me is
 * drawn, and shows nothing while that is out, on a failure, or with no contact (a blocked trainee, an empty
 * number). `shown` tells Me whether its list item holds a row.
 */
@Component({
  selector: 'app-me-whatsapp',
  imports: [Icon],
  template: `
    @if (contact(); as line) {
      @if (chat(); as href) {
        <a class="row" [href]="href" target="_blank" rel="noopener noreferrer" data-whatsapp-row>
          <span class="row-icon"><app-icon name="messages" /></span>
          <span class="row-text">
            <strong i18n>Questions about your plan or paying?</strong
            ><span class="tb-visually-hidden">, </span>
            <small>
              @if (line.hours; as hours) {
                <ng-container i18n
                  >WhatsApp TB Gym at
                  <span class="number" dir="ltr" translate="no">{{ line.number }}</span> ·
                  <bdi dir="auto">{{ hours }}</bdi></ng-container
                >
              } @else {
                <ng-container i18n
                  >WhatsApp TB Gym at
                  <span class="number" dir="ltr" translate="no">{{
                    line.number
                  }}</span></ng-container
                >
              }
            </small>
          </span>
          <span class="tb-visually-hidden" i18n> (opens in a new tab)</span>
        </a>
        <p class="row-note" i18n>Please don’t send health details on WhatsApp.</p>
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .row {
      align-items: center;
      color: inherit;
      display: flex;
      gap: var(--space-12);
      min-block-size: 3.75rem;
      padding: var(--space-12) var(--space-16);
      text-decoration: none;
      touch-action: manipulation;
    }

    .row:hover {
      background: var(--tb-surface-2);
    }

    // Inside the row: the card clips what it holds, so an outer ring would be cut off.
    .row:focus-visible {
      outline: var(--focus-ring-width, 3px) solid var(--tb-focus);
      outline-offset: calc(-1 * var(--focus-ring-width, 3px));
    }

    .row-icon {
      background: var(--tb-surface-2);
      block-size: 2.25rem;
      border-radius: 12px;
      color: var(--tb-accent-ink);
      display: grid;
      flex: none;
      inline-size: 2.25rem;
      place-items: center;
    }

    .row-text {
      display: grid;
      flex: 1;
      gap: 1px;
      min-inline-size: 0;
    }

    .row-text strong {
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    .row-text small {
      color: var(--tb-muted);
      font-size: 0.8125rem;
      overflow-wrap: anywhere;
    }

    // The number is never broken; the hours wrap after it.
    .number {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .row-note {
      color: var(--tb-muted);
      font-size: 0.8125rem;
      margin: 0;
      overflow-wrap: anywhere;
      padding: 0 var(--space-16) var(--space-12);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeWhatsApp {
  private readonly housePlans = inject(HousePlansApi);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  /** Whether the row is drawn: Me hides its list item while it is not. */
  readonly shown = output<boolean>();

  /** TB Gym's WhatsApp, where the house's plans read sends it; none while it is out or when it fails. */
  protected readonly contact = signal<HouseContact | null>(null);
  protected readonly chat = computed(() => {
    const line = this.contact();
    return line ? whatsAppChat(line.number, whatsAppMessages.membership()) : null;
  });

  constructor() {
    effect(() => this.shown.emit(this.chat() !== null));
    void this.read();
  }

  private async read(): Promise<void> {
    await this.scope.run('contact', async (owner) => {
      try {
        const plans = await owner.wait(firstValueFrom(this.housePlans.plans()));
        this.contact.set(plans.contact);
      } catch {
        if (owner.current) this.contact.set(null);
      }
    });
  }
}
