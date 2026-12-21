import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { ClientSummary } from '../../core/api/api.models';
import { apiErrorMessage, featureAccessReason } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { clientMessagingDenialMessage } from '../../core/i18n/display-labels';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { initialsOf } from '../../shell/initials';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';
import { ConversationStarter } from './conversation-starter';

/** Past this many clients the list has a search box. */
const SEARCH_FROM = 8;

interface ClientRow {
  readonly id: string;
  readonly name: string;
  readonly initials: string;
  readonly searchText: string;
}

/**
 * New message on the staff's Messages (F4, point 8): the clients the caller coaches, by name, the owner's own
 * included and no other coach's, since a thread is live only between a client and their coach (CLI-013). Choosing
 * one opens their chat, started first when there is none; a refusal is said here and the sheet stays open. The
 * list is the client list's own read; the server decides who may write (ADR 0026).
 */
@Component({
  selector: 'app-new-message',
  imports: [Avatar, Button, Control, Field, FormSummary, Icon, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="body">
      @switch (state()) {
        @case ('loading') {
          <app-skeleton [label]="loadingLabel" [lines]="4" />
        }
        @case ('error') {
          <div class="failed">
            <p role="alert" i18n>Your clients could not be loaded.</p>
            <button appButton type="button" variant="outlined" (click)="load()" i18n>
              Try again
            </button>
          </div>
        }
        @default {
          @if (rows().length === 0) {
            <p class="empty" i18n>You don’t coach any clients yet. Clients you coach show here.</p>
          } @else {
            @if (rows().length > searchFrom) {
              <div class="find" role="search" aria-label="Find a client" i18n-aria-label>
                <app-field [label]="searchLabel" hideLabel>
                  <input
                    appControl
                    type="search"
                    name="new-message-search"
                    autocomplete="off"
                    enterkeyhint="search"
                    [placeholder]="searchPlaceholder"
                    [value]="search()"
                    (input)="search.set($any($event.target).value)"
                  />
                </app-field>
              </div>
            }
            <app-form-summary>{{ refusal() }}</app-form-summary>
            @if (shown().length > 0) {
              <ul class="rows" role="list">
                @for (row of shown(); track row.id) {
                  <li>
                    <button
                      type="button"
                      class="row"
                      [attr.aria-busy]="opening() === row.id ? 'true' : null"
                      (click)="choose(row)"
                    >
                      <app-avatar [initials]="row.initials" presentation="client" />
                      <span class="name" dir="auto">{{ row.name }}</span>
                      <app-icon class="chevron" name="chevron-right" />
                    </button>
                  </li>
                }
              </ul>
            } @else {
              <p class="empty" role="status" i18n>No client called “{{ search().trim() }}”.</p>
            }
          }
        }
      }
    </div>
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
    }

    .empty {
      color: var(--tb-muted);
      font-size: 0.875rem;
    }

    .failed {
      align-items: flex-start;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .rows {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      list-style: none;
      margin: 0;
      padding: 0;
    }

    .row {
      align-items: center;
      background: var(--tb-surface);
      border: 1px solid var(--tb-line-strong);
      border-radius: var(--tb-radius-control);
      color: var(--tb-ink);
      cursor: pointer;
      display: flex;
      font: inherit;
      gap: 0.75rem;
      inline-size: 100%;
      min-block-size: 2.75rem;
      padding: 0.625rem 0.75rem;
      text-align: start;
      touch-action: manipulation;
    }

    .row:hover {
      border-color: var(--tb-ink);
    }

    .row:focus-visible {
      outline: 3px solid var(--tb-focus);
      outline-offset: 2px;
    }

    .row[aria-busy='true'] {
      cursor: progress;
    }

    .name {
      flex: 1 1 auto;
      font-weight: 600;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }

    .chevron {
      color: var(--tb-muted);
      flex: none;
    }

    :host-context([dir='rtl']) .chevron {
      transform: scaleX(-1);
    }
  `,
})
export class NewMessage {
  private readonly api = inject(ApiClient);
  private readonly auth = inject(AuthStore);
  private readonly starter = inject(ConversationStarter);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly summary = viewChild(FormSummary);

  /** The chosen client's chat is ready for Messages to open. */
  readonly opened = output<void>();

  protected readonly loadingLabel = $localize`Loading your clients…`;
  protected readonly searchLabel = $localize`Find a client`;
  protected readonly searchPlaceholder = $localize`Find a client by name`;
  protected readonly searchFrom = SEARCH_FROM;

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly rows = signal<readonly ClientRow[]>([]);
  protected readonly search = signal('');
  /** The client whose chat is being opened; another choice waits for it. */
  protected readonly opening = signal<string | null>(null);
  protected readonly refusal = signal<string | null>(null);
  protected readonly shown = computed(() => {
    const words = searchable(this.search()).split(/\s+/).filter(Boolean);
    return words.length === 0
      ? this.rows()
      : this.rows().filter((row) => words.every((word) => row.searchText.includes(word)));
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    await this.scope.run('load', async (owner) => {
      this.state.set('loading');
      try {
        const clients = await owner.wait(firstValueFrom(this.api.getClients()));
        const me = this.auth.user()?.id ?? null;
        // A coach's list holds only their own clients already; the owner's holds every coach's.
        this.rows.set(
          clients
            .filter((client) => me !== null && client.assignedCoachUserId === me)
            .map(clientRow),
        );
        this.state.set('ready');
      } catch {
        if (owner.current) this.state.set('error');
      }
    });
  }

  protected async choose(row: ClientRow): Promise<void> {
    if (this.opening() !== null) return;
    await this.scope.run('open', async (owner) => {
      this.opening.set(row.id);
      this.refusal.set(null);
      try {
        if (await owner.wait(this.starter.open(row.id))) this.opened.emit();
      } catch (error) {
        if (!owner.current) return;
        const reason = featureAccessReason(error);
        this.refusal.set(
          reason
            ? clientMessagingDenialMessage(reason)
            : apiErrorMessage(
                error,
                $localize`Couldn’t open this conversation. Check messaging access and retry.`,
              ),
        );
        this.summary()?.focus();
      } finally {
        if (owner.current) this.opening.set(null);
      }
    });
  }
}

function clientRow(client: ClientSummary): ClientRow {
  const name = `${client.firstName} ${client.lastName}`.trim();
  return { id: client.id, name, initials: initialsOf(name), searchText: searchable(name) };
}

function searchable(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}
