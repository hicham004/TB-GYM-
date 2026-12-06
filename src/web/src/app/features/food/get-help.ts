import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { ButtonLink } from '../../ui/button';
import { HousePlansApi } from '../account/house-plans-api';
import type { HouseContact } from '../account/house-plans.models';

/**
 * Get help (`/get-help`; the trainee fix plan's CX17b1 item 7, the coachless plan's 3.6 and 3.10): where to turn when
 * food or training feels out of control. Any client may open it; Food's foot links it on every tier, and Me in TB
 * Gym's own space. It reassures, so it follows the person's light or dark and draws no serif word. In TB Gym's own
 * space alone it asks the house's plans read, and shows Membership's WhatsApp sentence where that read sends a contact
 * (D11): WhatsApp answers questions about joining and paying (Q2 (a)), so the page sends no health question there.
 * Nothing on it is kept, logged or counted.
 */
@Component({
  selector: 'app-get-help',
  imports: [ButtonLink],
  template: `
    <div class="help tb-theme">
      <header class="page-head">
        <h1 tabindex="-1" i18n>Get help</h1>
        <p class="lede" i18n>
          If food or training feels out of control, you don’t have to figure it out alone.
        </p>
      </header>

      <section class="panel pad" aria-labelledby="help-signs">
        <h2 id="help-signs" i18n>Signs to watch for</h2>
        <ul class="signs" data-signs>
          <li i18n>Eating much less than you need</li>
          <li i18n>Skipping meals to make up for food</li>
          <li i18n>Training to burn food off</li>
          <li i18n>Feeling out of control around food</li>
        </ul>
        <p i18n>If any of these sounds like you, talk to a doctor.</p>
      </section>

      <section class="panel pad" data-lifeline aria-labelledby="help-lifeline">
        <p id="help-lifeline" i18n>
          The National Lifeline, 1564, is Lebanon’s line for emotional support and suicide
          prevention: free, confidential, 24/7.
        </p>
        <a appButton size="touch" class="call" href="tel:1564" data-call i18n>Call 1564</a>
      </section>

      @if (contact(); as line) {
        <!-- TB Gym's WhatsApp (D11, Q2 (a)), Membership's sentence: the number is text and a wa.me link. -->
        <div class="contact" data-contact>
          <p>
            @if (line.hours; as hours) {
              <ng-container i18n
                >Questions about your plan? Message TB Gym on WhatsApp at
                <a
                  class="contact-number"
                  [href]="line.href"
                  target="_blank"
                  rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ line.number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >
                · <bdi dir="auto">{{ hours }}</bdi
                >.</ng-container
              >
            } @else {
              <ng-container i18n
                >Questions about your plan? Message TB Gym on WhatsApp at
                <a
                  class="contact-number"
                  [href]="line.href"
                  target="_blank"
                  rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ line.number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >.</ng-container
              >
            }
          </p>
          <p i18n>Please don’t send health details on WhatsApp.</p>
        </div>
      }
    </div>
  `,
  styles: `
    // Brand v2 tokens only, so it follows light or dark mode; logical properties only, so it reads right to left too.
    :host {
      color: var(--tb-ink);
      display: block;
    }
    * {
      box-sizing: border-box;
      min-inline-size: 0;
    }
    .help {
      display: grid;
      gap: var(--space-16);
      margin-inline: auto;
      max-inline-size: 44rem;
    }
    h1,
    h2,
    p,
    ul {
      margin: 0;
    }
    h1:focus {
      outline: none;
    }
    p,
    li {
      line-height: 1.5;
      overflow-wrap: anywhere;
    }
    .page-head {
      display: grid;
      gap: var(--space-8);
    }
    h1 {
      font-size: clamp(1.95rem, 7vw, 2.4rem);
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.05;
    }
    h2 {
      font-size: 1.125rem;
      font-weight: 600;
      line-height: 1.3;
    }
    .lede {
      color: var(--tb-muted);
      font-size: 1.0625rem;
    }
    .panel {
      background: var(--tb-surface);
      border: 1px solid var(--tb-line);
      border-radius: var(--tb-radius-card);
      box-shadow: var(--tb-shadow-card);
    }
    .pad {
      display: grid;
      gap: var(--space-12);
      justify-items: start;
      padding: 1.25rem;
    }
    .signs {
      display: grid;
      gap: var(--space-4);
      padding-inline-start: 1.25rem;
    }
    .call {
      inline-size: 100%;
    }
    .contact {
      color: var(--tb-muted);
      display: grid;
      font-size: 0.9375rem;
      gap: var(--space-4);
    }
    .contact-number {
      color: var(--tb-accent-ink);
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      // A 44 px target where the line allows it, without moving the words around it.
      padding-block: 0.6rem;
      text-underline-offset: 3px;
    }
    // Whole where it fits, broken anywhere rather than cut off at 200% text on a phone.
    .contact-number span[dir='ltr'] {
      display: inline-block;
      overflow-wrap: anywhere;
    }
    .contact-number:focus-visible {
      border-radius: 4px;
      outline: 3px solid var(--tb-focus);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GetHelpPage {
  private readonly tenants = inject(TenantStore);
  private readonly housePlans = inject(HousePlansApi);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  /** TB Gym's WhatsApp, where the house's plans read sends it; none elsewhere, or when the read fails. */
  protected readonly contact = signal<HouseContact | null>(null);

  constructor() {
    void this.readContact();
  }

  /** Asked only in TB Gym's own space: a coach's client has no house to write to, and its read answers 404 there. */
  private async readContact(): Promise<void> {
    if (this.tenants.selectedMembership()?.isHouse !== true) return;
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
