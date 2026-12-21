import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../ui/icon';
import type { Conversation, MessageReplyTo } from './messaging.models';

/**
 * The line above a reply written on a check-in's review (MSG-024, CHK-016): which check-in it answers, by
 * its due day, as a link to that check-in as the reader opens it. The client opens their own check-in and
 * the coach its review; one the reader can no longer open lands on that page's own not-found words. The
 * styles live here rather than in messages.scss, which is at its budget.
 */
@Component({
  selector: 'app-chat-reply-to',
  imports: [Icon, RouterLink],
  template: `
    <a [routerLink]="link()">
      <app-icon name="check-ins" />
      <span>{{ words() }}</span>
    </a>
  `,
  styles: `
    :host {
      display: block;
    }

    a {
      align-items: center;
      border-radius: var(--tb-radius-control);
      display: inline-flex;
      font-size: 0.75rem;
      font-weight: 600;
      gap: var(--space-4);
      min-block-size: 1.5rem;
      text-underline-offset: 2px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatReplyTo {
  readonly replyTo = input.required<MessageReplyTo>();
  readonly conversation = input.required<Conversation>();

  private readonly locale = inject(LOCALE_ID);

  /** "Reply to your check-in · Sat 12 Dec" for the client, "Reply to Sara’s check-in · …" for the coach. */
  protected readonly words = computed(() => {
    const date = this.replyTo().date;
    const sameYear = date.slice(0, 4) === String(new Date().getFullYear());
    const day = formatDate(date, sameYear ? 'EEE d MMM' : 'EEE d MMM y', this.locale);
    const conversation = this.conversation();
    if (conversation.callerRole === 'Client') {
      return $localize`Reply to your check-in · ${day}:date:`;
    }
    const name = conversation.counterpart.displayName.trim().split(/\s+/)[0];
    return $localize`Reply to ${name}:name:’s check-in · ${day}:date:`;
  });

  protected readonly link = computed(() => {
    const conversation = this.conversation();
    const id = this.replyTo().id;
    return conversation.callerRole === 'Client'
      ? ['/checkins/me', id]
      : ['/clients', conversation.clientProfileId, 'checkins', id];
  });
}
