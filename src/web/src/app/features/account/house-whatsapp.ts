import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { houseTierName, type HouseTierKey } from '../../core/i18n/house-tier-names';
import { whatsAppChat } from '../../core/website/website-settings';

/** TB Gym's WhatsApp as a line shows it: the number in international form and when TB Gym answers there. */
export interface WhatsAppContact {
  /** "+96170123456", as the house's setting holds it. */
  readonly number: string;
  /** When TB Gym answers there, as typed; null shows the number alone. */
  readonly hours: string | null;
}

/** A plan sheet's line: the contact Membership holds, and the message its chat opens with. */
export interface SheetWhatsApp {
  readonly contact: WhatsAppContact;
  readonly message: string;
}

/**
 * Which sentence a place says (trainee fix plan CX30, item 6): `/train` ('join'), Check your email ('no-email'),
 * the open ask once the money was said sent ('trouble'), a plan or an ask ('plan'), the plans and paying
 * ('plans', on Membership and Get help), the ask sheet ('ask') and the "I've paid" sheet ('paid').
 */
export type HouseWhatsAppKind = 'join' | 'no-email' | 'trouble' | 'plan' | 'plans' | 'ask' | 'paid';

/**
 * The plan a ready message names: the tier's name from the one source (CX03a), else the plan's own name. It
 * never holds a price, a day or a person.
 */
export function messagePlan(tier: HouseTierKey | null | undefined, name: string): string {
  return tier ? houseTierName(tier) : name;
}

/**
 * The ready messages a chat opens with (CX30 item 4). Each ends, after a blank line, with the health line
 * (L142), and none holds a name, an email, an amount or a day: what the person writes is their own.
 */
export const whatsAppMessages = {
  joining: (): string =>
    $localize`:@@houseWhatsApp.joining:Hi TB Gym, I have a question about joining.\n\nPlease don’t send health details on WhatsApp.`,
  noEmail: (): string =>
    $localize`:@@houseWhatsApp.noEmail:Hi TB Gym, I signed up, but the email with my link hasn’t come.\n\nPlease don’t send health details on WhatsApp.`,
  plans: (): string =>
    $localize`:@@houseWhatsApp.plans:Hi TB Gym, I have a question about TB Gym’s plans.\n\nPlease don’t send health details on WhatsApp.`,
  paying: (plan: string): string =>
    $localize`:@@houseWhatsApp.paying:Hi TB Gym, I have a question about paying for ${plan}:plan:.\n\nPlease don’t send health details on WhatsApp.`,
  sent: (plan: string): string =>
    $localize`:@@houseWhatsApp.sent:Hi TB Gym, I sent the money for ${plan}:plan:, and I have a question.\n\nPlease don’t send health details on WhatsApp.`,
  membership: (): string =>
    $localize`:@@houseWhatsApp.membership:Hi TB Gym, I have a question about my membership.\n\nPlease don’t send health details on WhatsApp.`,
};

/**
 * TB Gym's WhatsApp, one line drawn alike everywhere (trainee fix plan CX30, the owner's Q2 (a)): the place's
 * sentence with the number as a link that opens a chat with a ready message, the hours after it when set,
 * then "Please don't send health details on WhatsApp." under it. Quiet text, never a button. Each sentence is
 * one message with the link inside, with and without the hours. The number never breaks; the hours wrap after
 * it. Its colours are the page's: the website's on `/train` and its form, the app's elsewhere, and the brand
 * card's with `onBrand`.
 */
@Component({
  selector: 'app-house-whatsapp',
  template: `
    @if (chat(); as href) {
      @let hours = contact().hours;
      <p>
        @switch (kind()) {
          @case ('join') {
            @if (hours) {
              <ng-container i18n
                >Questions first? WhatsApp us at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >
                · <bdi dir="auto">{{ hours }}</bdi
                >.</ng-container
              >
            } @else {
              <ng-container i18n
                >Questions first? WhatsApp us at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >.</ng-container
              >
            }
          }
          @case ('no-email') {
            @if (hours) {
              <ng-container i18n
                >Still nothing after 5 minutes? WhatsApp us at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >
                · <bdi dir="auto">{{ hours }}</bdi
                >.</ng-container
              >
            } @else {
              <ng-container i18n
                >Still nothing after 5 minutes? WhatsApp us at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >.</ng-container
              >
            }
          }
          @case ('trouble') {
            @if (hours) {
              <ng-container i18n
                >Something wrong, or it’s taking long? Message TB Gym on WhatsApp at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >
                · <bdi dir="auto">{{ hours }}</bdi
                >.</ng-container
              >
            } @else {
              <ng-container i18n
                >Something wrong, or it’s taking long? Message TB Gym on WhatsApp at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >.</ng-container
              >
            }
          }
          @case ('plan') {
            @if (hours) {
              <ng-container i18n
                >Questions about your plan? Message TB Gym on WhatsApp at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >
                · <bdi dir="auto">{{ hours }}</bdi
                >.</ng-container
              >
            } @else {
              <ng-container i18n
                >Questions about your plan? Message TB Gym on WhatsApp at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >.</ng-container
              >
            }
          }
          @case ('plans') {
            @if (hours) {
              <ng-container i18n
                >Questions about TB Gym’s plans or paying? Message TB Gym on WhatsApp at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >
                · <bdi dir="auto">{{ hours }}</bdi
                >.</ng-container
              >
            } @else {
              <ng-container i18n
                >Questions about TB Gym’s plans or paying? Message TB Gym on WhatsApp at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >.</ng-container
              >
            }
          }
          @case ('ask') {
            @if (hours) {
              <ng-container i18n
                >Questions first? Ask us on WhatsApp at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >
                · <bdi dir="auto">{{ hours }}</bdi
                >.</ng-container
              >
            } @else {
              <ng-container i18n
                >Questions first? Ask us on WhatsApp at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >.</ng-container
              >
            }
          }
          @case ('paid') {
            @if (hours) {
              <ng-container i18n
                >Questions? Ask us on WhatsApp at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >
                · <bdi dir="auto">{{ hours }}</bdi
                >.</ng-container
              >
            } @else {
              <ng-container i18n
                >Questions? Ask us on WhatsApp at
                <a class="contact-number" [href]="href" target="_blank" rel="noopener noreferrer"
                  ><span dir="ltr" translate="no">{{ contact().number }}</span
                  ><span class="tb-visually-hidden"> (opens in a new tab)</span></a
                >.</ng-container
              >
            }
          }
        }
      </p>
      <p i18n>Please don’t send health details on WhatsApp.</p>
    }
  `,
  styles: `
    :host {
      color: var(--home-muted, var(--tb-muted));
      display: grid;
      font-size: 0.9375rem;
      // As much as the number's padding below, so its target never covers the health line.
      gap: 0.6rem;
      max-inline-size: 34rem;
    }

    :host(.on-brand) {
      color: var(--tb-on-brand);
      margin-block-start: var(--space-4, 4px);
    }

    p {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .contact-number {
      border-radius: 4px;
      color: var(--home-forest, var(--tb-accent-ink));
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      text-underline-offset: 3px;
      // A 44 px target where the line allows it, without moving the words around it.
      padding-block: 0.6rem;
    }

    :host(.on-brand) .contact-number {
      color: var(--tb-on-brand);
    }

    // The number is never broken: the sentence wraps around it, and the hours wrap after it.
    .contact-number span[dir='ltr'] {
      white-space: nowrap;
    }

    .contact-number:focus-visible {
      outline: 3px solid var(--tb-focus);
    }

    :host(.on-brand) .contact-number:focus-visible {
      outline-color: var(--tb-accent);
    }
  `,
  host: { 'data-contact': '', '[class.on-brand]': 'onBrand()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HouseWhatsApp {
  readonly kind = input.required<HouseWhatsAppKind>();
  readonly contact = input.required<WhatsAppContact>();
  /** The ready message the chat opens with, one of `whatsAppMessages`. */
  readonly message = input.required<string>();
  /** On the open ask's brand card, in its colours. */
  readonly onBrand = input(false);

  protected readonly chat = computed(() => whatsAppChat(this.contact().number, this.message()));
}
