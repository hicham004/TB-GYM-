import { TenantAsyncScope, type TenantOperation } from '../../core/tenancy/tenant-async-scope';
import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { ClientAccessStore } from '../../core/access/client-access.store';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage, featureAccessReason } from '../../core/api/api-error';
import type { FeatureAccessReason } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import {
  type ClientVoice,
  ClientSelfStore,
  voiceOf,
} from '../../core/client-self/client-self.store';
import {
  maxFeatureHeading,
  maxFeatureLine,
  ownMessagingDenialMessage,
  showsMaxCard,
} from '../../core/client-self/closed-words';
import { FormAttempt } from '../../core/forms/form-attempt';
import { clientMessagingDenialMessage } from '../../core/i18n/display-labels';
import { MessageUnreadStore } from '../../core/messaging/message-unread.store';
import {
  MessagingRealtimeService,
  type ConversationRealtimeSink,
} from '../../core/messaging/messaging-realtime.service';
import { Motion } from '../../core/motion/motion';
import { CommandKeys } from './command-keys';
import { landBubble, riseRow } from './message-moment';
import { ConversationLaunch } from './conversation-launch';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { initialsOf } from '../../shell/initials';
import { Avatar } from '../../ui/avatar';
import { Button, ButtonLink } from '../../ui/button';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { UiMenu, type UiMenuItem } from '../../ui/menu';
import { UiSheet } from '../../ui/sheet';
import { Skeleton } from '../../ui/skeleton';
import { ChatBubble } from './chat-bubble';
import { ChatReplyTo } from './chat-reply-to';
import { ChatClientPanel } from './chat-client-panel';
import { clientPanel, type ClientPanelState } from './chat-client-panel.models';
import { ChatComposer } from './chat-composer';
import { chatTimeline, firstUnreadSequence } from './chat-timeline';
import { ConversationList } from './conversation-list';
import { InboxToolbar } from './inbox-toolbar';
import { MessagesApi } from './messages-api';
import { NewMessage } from './new-message';
import { SavedRepliesSheet } from './saved-replies';
import { insertReply } from './saved-replies.models';
import {
  countsAsUnread,
  INBOX_FILTERS,
  isNewerProjection,
  mapConversationPage,
  mapMessage,
  mapMessagePage,
  mapReadState,
  mergeNewer,
  mergeOlder,
  reconcileOpenConversation,
  serverInboxQuery,
  type Conversation,
  type ConversationReadState,
  type InboxCounts,
  type InboxFilter,
  type InboxQuery,
  type Message,
  type MessagePage,
  type RealtimeEvent,
} from './messaging.models';

const conversationPageSize = 25;
const messagePageSize = 50;

/** The same limits the server enforces. Stated once, read by the counters and the guards alike. */
export const maximumMessageLength = 2000;
export const maximumReasonLength = 500;

/** How close to the newest message still counts as reading it, so a new one scrolls into view. */
const followLatestPx = 160;

/** How long typing pauses before the search is asked for. */
const searchDelayMs = 250;

const plainQuery: InboxQuery = { filter: 'all', search: '' };

/**
 * The signed-in member's own conversations, for one workspace.
 *
 * Everything on this screen belongs to one recipient, in one workspace, in one conversation. Every
 * piece of state is discarded the moment any of those three changes, and every asynchronous result
 * checks which of them it was asked for before it writes anything. Without that, a slow history for
 * the conversation the user has just left lands on top of the current one and somebody reads a
 * thread that is not theirs — which the API would never have returned, but the screen would have
 * shown.
 *
 * Message text is rendered by ordinary interpolation. Nothing here builds HTML from a body, and the
 * server stores plain text only, so a message that looks like markup is shown as the characters it
 * is.
 *
 * It reads as a chat (M7, and the coach's C6): an inbox, and a thread of bubbles grouped by day with
 * a composer at the bottom. A client with one coach lands straight in that thread. Live updates
 * arrive through `MessagingRealtimeService`, so nothing polls and there is no Refresh button; only
 * an offline channel offers to check by hand.
 */
@Component({
  selector: 'app-messages',
  host: {
    '(keydown.escape)': 'closeOptions()',
    '(document:visibilitychange)': 'readIfInView()',
    '(window:scroll)': 'readIfInView()',
  },
  imports: [
    Avatar,
    Button,
    ButtonLink,
    ChatBubble,
    ChatClientPanel,
    ChatComposer,
    ChatReplyTo,
    ConversationList,
    EmptyState,
    FormsModule,
    Icon,
    InboxToolbar,
    NewMessage,
    RouterLink,
    SavedRepliesSheet,
    Skeleton,
    UiMenu,
  ],
  templateUrl: './messages.html',
  styleUrl: './messages.scss',
})
export class Messages {
  private readonly api = inject(ApiClient);
  private readonly messagesApi = inject(MessagesApi);
  private readonly csrf = inject(CsrfService);
  private readonly auth = inject(AuthStore);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly self = inject(ClientSelfStore);
  private readonly access = inject(ClientAccessStore);
  private readonly unreadStore = inject(MessageUnreadStore);
  private readonly realtime = inject(MessagingRealtimeService);
  private readonly conversationLaunch = inject(ConversationLaunch);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly sheets = inject(UiSheet);
  /** Coach Today's "Reply" links here with `?conversation=<id>`; it is opened once, then forgotten. */
  private linkedConversationId = this.route?.snapshot.queryParamMap.get('conversation') ?? null;
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly motion = inject(Motion);
  /**
   * The messages that just landed live (sent from here, or merged from a frame after the thread's
   * first render) and move on their next render (motion plan W8): never the first page, an older
   * page or a catch-up. Dropped with the thread.
   */
  private landing: string[] = [];
  /** The last message each inbox row rose for, so a row rises once per message (W8). */
  private risen = new Map<string, string>();

  /** Bumped whenever the recipient or the workspace changes. */
  private contextGeneration = 0;
  /** Bumped whenever the context or the selected conversation changes. */
  private threadGeneration = 0;
  private listRequest = 0;
  private historyRequest = 0;
  private context: string | null = null;

  protected readonly conversations = signal<readonly Conversation[]>([]);
  protected readonly conversationsHasMore = signal(false);
  private readonly nextActivityCursor = signal<string | null>(null);
  private readonly nextIdCursor = signal<string | null>(null);
  protected readonly selectedId = signal<string | null>(null);
  /**
   * The open conversation as it was chosen. A filtered list can drop it (answering a client takes
   * them out of "Waiting for reply"), and the thread being read must not vanish with the row.
   */
  private readonly pinned = signal<Conversation | null>(null);

  /**
   * The coach's filter chip, kept in the address (`?show=unread`) so Back returns to it. An old
   * `?show=waiting` opens on All: Waiting for reply went in critique B3b.
   */
  protected readonly inboxFilter = signal<InboxFilter>(
    INBOX_FILTERS.find((filter) => filter === this.route?.snapshot.queryParamMap.get('show')) ??
      'all',
  );
  /** The open chat's menu (MSG-022, critique B3b). */
  protected readonly threadMenu: readonly UiMenuItem[] = [
    { label: $localize`Mark as unread`, action: 'unread' },
  ];
  /** The saved replies sheet opened from the inbox to manage them, rather than to pick one. */
  protected readonly managingReplies = signal(false);
  /** What the search box shows, and what the list was last asked for. */
  protected readonly searchDraft = signal('');
  private readonly searchApplied = signal('');
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  /** How many conversations each chip holds, from the newest first page. */
  protected readonly counts = signal<InboxCounts | null>(null);
  /** The client beside a coach's open thread. */
  protected readonly clientPanel = signal<ClientPanelState | null>(null);
  protected readonly panelState = computed<ClientPanelState>(
    () => this.clientPanel() ?? { status: 'loading' },
  );

  protected readonly messages = signal<readonly Message[]>([]);
  protected readonly hasOlder = signal(false);
  private readonly oldestSequence = signal<number | null>(null);
  protected readonly latestSequence = signal(0);
  protected readonly conversationUnread = signal(0);
  /** The open thread's read cursor as the server last confirmed it. */
  private confirmedRead = 0;
  /** The highest position already asked to be marked read, so scrolling sends it once. */
  private readTarget = 0;

  protected readonly draft = signal('');
  protected readonly editingId = signal<string | null>(null);
  protected readonly editDraft = signal('');
  protected readonly moderatingId = signal<string | null>(null);
  protected readonly moderationReason = signal('');

  protected readonly listLoading = signal(false);
  protected readonly listLoadingMore = signal(false);
  protected readonly threadLoading = signal(false);
  protected readonly threadLoadingOlder = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /**
   * Whether the error line is the list's own failure. Only that one may be cleared by a live
   * refresh of the list; a refused send, edit or removal stays until the person acts again
   * (audit VER3A-NEW-1).
   */
  private errorFromList = false;
  /**
   * The read the error line reports, so it offers Try again (audit UIQ-2). A refused send, edit or
   * removal has none: the composer or the message keeps what was typed and the person acts again.
   */
  private readonly failedRead = signal<(() => Promise<void>) | null>(null);
  protected readonly canRetryRead = computed(
    () => this.error() !== null && this.failedRead() !== null,
  );
  protected readonly deniedReason = signal<FeatureAccessReason | null>(null);

  /** The message whose options (edit, remove) are open. One at a time. */
  protected readonly optionsFor = signal<string | null>(null);
  /**
   * The first message that was unread when this thread was opened. Fixed for the visit, so the "New
   * messages" divider stays where it was after the read cursor moves past it.
   */
  private readonly unreadFrom = signal<number | null>(null);
  /** The reader's "now", for day labels; renewed on every read rather than ticking. */
  protected readonly now = signal(new Date());

  protected readonly maximumLength = maximumMessageLength;
  protected readonly maximumReason = maximumReasonLength;
  protected readonly skeletonRows = [0, 1, 2];
  protected readonly unread = this.unreadStore.unread;
  protected readonly initialsOf = initialsOf;

  /**
   * The channel's state, for the accessible status line.
   *
   * It says whether live updates are arriving, never that messages are missing: everything is
   * persisted, and a reconnect reconciles from the server. A reader who is offline is behind, not
   * short of anything.
   */
  protected readonly realtimeState = this.realtime.state;

  /** How many coalesced refreshes have been consumed, so an invalidation is acted on once. */
  private handledListRefresh = 0;

  // One FormAttempt per form, so leaving the composer never reveals the edit form's reason and a
  // refused edit never fills the composer's summary.
  protected readonly composerAttempt = new FormAttempt();
  protected readonly editAttempt = new FormAttempt();
  protected readonly moderationAttempt = new FormAttempt();

  /**
   * Retained idempotency keys. A key survives a failed attempt so that clicking again after a lost
   * response is recognised by the server as the same command rather than written a second time.
   */
  protected readonly commandKeys = new CommandKeys();

  private readonly composer = viewChild(ChatComposer);
  private readonly editSummary = viewChild<ElementRef<HTMLElement>>('editSummary');
  private readonly moderationSummary = viewChild<ElementRef<HTMLElement>>('moderationSummary');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly threadHeading = viewChild<ElementRef<HTMLElement>>('threadHeading');
  private readonly feed = viewChild<ElementRef<HTMLElement>>('feed');
  private readonly inbox = viewChild<ElementRef<HTMLElement>>('inbox');
  private readonly clientSheet = viewChild<TemplateRef<unknown>>('clientSheet');
  private readonly savedRepliesSheet = viewChild<TemplateRef<unknown>>('savedRepliesSheet');
  private savedRepliesRef: { close(): void } | null = null;
  private readonly newMessageSheet = viewChild<TemplateRef<unknown>>('newMessageSheet');
  private newMessageRef: { close(): void } | null = null;

  protected readonly selected = computed(() => {
    const id = this.selectedId();
    const pinned = this.pinned();
    return (
      this.conversations().find((conversation) => conversation.id === id) ??
      (pinned !== null && pinned.id === id ? pinned : undefined)
    );
  });

  protected readonly isCoachSide = computed(() => this.selected()?.callerRole === 'Coach');

  /** Presentation only: the words and the room the shell leaves. The API decides everything else. */
  protected readonly forClient = computed(
    () => this.tenants.selectedMembership()?.role === 'Client',
  );

  /**
   * A client with one coach has one conversation, so there is no inbox to choose from: the screen
   * is that thread. A second (a former coach's, read-only) brings the inbox back.
   */
  protected readonly singleThread = computed(() => {
    const conversations = this.conversations();
    return (
      conversations.length === 1 &&
      !this.conversationsHasMore() &&
      conversations[0].callerRole === 'Client'
    );
  });

  /** The conversation list has answered once in this workspace. */
  private readonly listAnswered = signal(false);
  /**
   * Who reads a client's Messages (T3b, CX03b), asked once in each space and role; staff are never asked. Until it
   * answers, closed words are held back, and so is a client's empty list.
   */
  private readonly voice = signal<ClientVoice>('unknown');
  private readonly voiceAnswered = signal(false);
  private voiceContext: string | null = null;
  /** A client's empty list waits for who reads it and their plan's answer, so its words never change under them. */
  private readonly emptyWordsKnown = computed(() => {
    if (!this.forClient()) return true;
    const access = this.access.status();
    return this.voiceAnswered() && (access === 'loaded' || access === 'failed');
  });
  /**
   * The screen's layout: a client's starts as that one thread while the list is read, as it is for
   * nearly every client, so the thread does not jump into place when the list answers (audit UIQ-5).
   */
  protected readonly singleLayout = computed(
    () =>
      this.singleThread() ||
      (this.forClient() &&
        this.conversations().length === 0 &&
        (!this.listAnswered() || !this.emptyWordsKnown())),
  );
  /** A trainee whose plan (Free or Pro) holds no Messages reads what Max holds on the empty list (CX03b). */
  private readonly messagesWithMax = computed(
    () =>
      this.forClient() &&
      showsMaxCard(this.voice(), this.access.decision('Messaging')?.reason ?? null),
  );

  protected readonly timeline = computed(() =>
    chatTimeline(this.messages(), this.unreadFrom(), this.now(), this.locale),
  );

  /** A connected channel says nothing; only a problem earns a line on screen. */
  protected readonly liveTrouble = computed(() => {
    const state = this.realtimeState();
    return state === 'reconnecting' || state === 'offline';
  });

  /**
   * A trainee has no coach to start a conversation (CX03b): Messages closed for another reason than their plan say
   * why on the empty list, and an open or unknown answer names no coach.
   */
  private readonly traineeClosedReason = computed(() => {
    if (!this.forClient() || this.voice() !== 'trainee' || this.messagesWithMax()) return null;
    const decision = this.access.decision('Messaging');
    return decision && !decision.isAllowed ? decision.reason : null;
  });

  protected readonly emptyHeading = computed(() => {
    if (this.messagesWithMax()) return maxFeatureHeading('Messaging');
    if (this.traineeClosedReason() !== null) return $localize`Messages are closed`;
    return this.forClient() ? $localize`No messages yet` : $localize`No conversations yet`;
  });

  protected readonly emptyDescription = computed(() => {
    if (this.messagesWithMax()) return maxFeatureLine();
    const closed = this.traineeClosedReason();
    if (closed !== null) return ownMessagingDenialMessage(closed, 'trainee');
    if (this.forClient() && this.voice() === 'trainee') {
      return $localize`:A trainee's empty Messages list; they have no coach:Your messages show here.`;
    }
    return this.forClient()
      ? $localize`Your coach starts the conversation. When they write, you can reply here.`
      : $localize`Choose New message to start a conversation with one of your clients.`;
  });

  /** What the list is asked for. A client has one or two threads and no filters. */
  private readonly query = computed<InboxQuery>(() =>
    this.forClient() ? plainQuery : { filter: this.inboxFilter(), search: this.searchApplied() },
  );

  private readonly isNarrowed = computed(() => {
    const query = this.query();
    return query.filter !== 'all' || query.search.trim() !== '';
  });

  /** No conversation at all, whatever the filter: the invitation to start one. */
  protected readonly listIsEmpty = computed(
    () =>
      !this.listLoading() &&
      this.error() === null &&
      this.conversations().length === 0 &&
      (!this.isNarrowed() || this.counts()?.all === 0),
  );

  /** Conversations exist, but none answers the filter or the search. */
  protected readonly nothingMatches = computed(
    () =>
      !this.listLoading() &&
      this.error() === null &&
      this.conversations().length === 0 &&
      !this.listIsEmpty(),
  );

  /** The coach's search and chips, once there is something to search. */
  protected readonly showToolbar = computed(
    () => !this.forClient() && (this.isNarrowed() || this.conversations().length > 0),
  );

  protected readonly nothingMatchesCopy = computed(() => {
    const search = this.searchApplied().trim();
    if (search !== '') {
      return {
        heading: $localize`No conversation matches “${search}:search:”`,
        description: $localize`The search looks at names. Try part of a first or last name.`,
        action: $localize`Clear search`,
      };
    }

    return {
      heading: $localize`Nothing unread`,
      description: $localize`You have read everything your clients sent.`,
      action: $localize`Show all conversations`,
    };
  });

  /** Derived reasons the composer works out for itself; never the channel a server error uses. */
  protected readonly composerIssues = computed(() => bodyIssues(this.draft()));

  protected readonly editIssues = computed(() => bodyIssues(this.editDraft()));

  protected readonly moderationIssues = computed(() => {
    const reason = this.moderationReason().trim();
    if (reason.length === 0) {
      return [$localize`Say why this message is being removed.`];
    }

    return reason.length > maximumReasonLength
      ? [$localize`A reason can be at most ${maximumReasonLength}:max: characters.`]
      : [];
  });

  private readonly contextKey = computed(() => {
    const userId = this.auth.user()?.id ?? null;
    const membership = this.tenants.selectedMembership();
    return userId === null || membership === undefined ? null : `${userId}|${membership.tenantId}`;
  });

  constructor() {
    this.scope.onReset(() => this.resetTenantState());
    inject(DestroyRef).onDestroy(() => this.cancelSearchTimer());
    // The page heading takes focus on arrival, so a screen reader starts at "Messages".
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
    effect(() => {
      this.scope.epoch();
      const key = this.contextKey();
      if (key === this.context) {
        return;
      }

      this.context = key;
      const generation = ++this.contextGeneration;
      // Cleared before anything is requested. A thread from the workspace the user has just left
      // must not stay on screen for the length of a request, and a draft written to one person must
      // never appear in a composer addressed to another.
      this.resetAll();
      if (key !== null) {
        void this.loadConversations(generation);
      }
    });
    // Who reads, for a client only: keyed on the role too, since a person can be staff in one space and a client in
    // another under the same key's shape.
    effect(() => {
      this.scope.epoch();
      const key = this.contextKey();
      const client = this.forClient();
      const voiceKey = key === null ? null : `${key}|${client ? 'client' : 'staff'}`;
      if (voiceKey === this.voiceContext) return;
      this.voiceContext = voiceKey;
      untracked(() => {
        this.voice.set('unknown');
        this.voiceAnswered.set(!client);
        if (client && key !== null) void this.readVoice();
      });
    });

    // A compact invalidation means something changed in a conversation this member is in. The
    // service has already coalesced the burst; this turns one coalesced signal into one bounded
    // list and unread refresh. There is no timer here and nothing polls.
    effect(() => {
      this.scope.epoch();
      const requests = this.realtime.listRefreshRequests();
      if (requests === this.handledListRefresh) {
        return;
      }

      this.handledListRefresh = requests;
      const generation = this.contextGeneration;
      if (this.contextKey() !== null) {
        void this.refreshList(generation);
      }
    });
  }

  /**
   * Merges one realtime event into the thread on screen.
   *
   * Returns whether the event was actually applied, which is what the service uses to decide whether
   * this application may honestly acknowledge it. Everything about the merge is defensive, because
   * delivery is at least once and out of order: a duplicate after a reclaimed publication, a
   * catch-up page overlapping a live frame, an edit whose event arrives after a later message.
   */
  private readonly threadSink: ConversationRealtimeSink = {
    apply: (event: RealtimeEvent, live: boolean) => this.applyRealtimeEvent(event, live),
  };

  private applyRealtimeEvent(event: RealtimeEvent, live = false): boolean {
    if (event.conversationId !== this.selectedId() || event.message === null) {
      // A conversation-created event carries no message and needs no thread merge; the list refresh
      // the compact signal triggers is what makes the new thread appear.
      return false;
    }

    const incoming = event.message;
    const current = this.messages().find((message) => message.id === incoming.id);
    // Removal is terminal for content and a stale revision loses. Without this, an edit event that
    // arrived late would put back a sentence a later edit replaced, or a body a removal took away.
    if (!isNewerProjection(current, incoming)) {
      return false;
    }

    const arrived = current === undefined && incoming.sequence > this.latestSequence();
    const following = arrived && this.isNearLatest();
    this.messages.update((loaded) => mergeNewer(loaded, [incoming]));
    this.latestSequence.set(Math.max(this.latestSequence(), incoming.sequence));
    this.applyToPreview(incoming);
    if (arrived && live && !this.threadLoading()) {
      this.land(incoming.id);
      this.riseRows([{ id: incoming.conversationId, messageId: incoming.id }]);
    }
    if (following) {
      // Someone reading the newest messages keeps seeing the newest; someone scrolled back through
      // history is left where they are.
      this.scrollToLatest();
    }

    if (arrived && !incoming.isFromCaller && !incoming.isDeleted && incoming.isUnreadByCaller) {
      if (following && this.isShown()) {
        // It lands in front of the reader, so it is read (audit NCM-4). Counting it unread made the
        // badge climb while the person read every word, and the thread said nothing was unread.
        void this.readThrough(incoming.sequence);
      } else {
        // Below where they are reading, or in a tab they are not looking at: it waits, the thread
        // says so, and it is read once they reach it (readIfInView).
        this.conversationUnread.update((count) => count + 1);
        if (this.unreadFrom() === null) {
          this.unreadFrom.set(incoming.sequence);
        }
      }
    }

    if (this.editingId() === incoming.id && incoming.isDeleted) {
      // The message being edited was removed underneath. Keeping the form open would offer to save
      // an edit the server has already made impossible.
      this.cancelEdit();
    }

    if (this.moderatingId() === incoming.id && incoming.isDeleted) {
      this.cancelModeration();
    }

    return true;
  }

  /**
   * Reads what is unread in the open thread once the reader can see it: the tab is shown and they
   * are at the newest message. Called when the tab comes back into view and as the thread scrolls.
   */
  protected readIfInView(): void {
    if (
      this.conversationUnread() === 0 ||
      this.selectedId() === null ||
      !this.isShown() ||
      !this.isNearLatest()
    ) {
      return;
    }

    const newest = this.messages().reduce(
      (highest, message) => Math.max(highest, message.sequence),
      0,
    );
    void this.readThrough(newest);
  }

  /** Why this conversation is closed, in the audience's own words; a client's wait for who reads them (CX03b). */
  protected denialMessage(): string {
    const reason = this.deniedReason() ?? this.selected()?.accessReason ?? null;
    if (reason === null) {
      return '';
    }

    if (this.isCoachSide()) return clientMessagingDenialMessage(reason);
    return this.voiceAnswered() ? ownMessagingDenialMessage(reason, this.voice()) : '';
  }

  private readVoice(): Promise<void> {
    return this.scope.run('voice', async (owner) => {
      const voice = voiceOf(await owner.wait(this.self.refresh()));
      this.voice.set(voice);
      this.voiceAnswered.set(true);
    });
  }

  /** Dynamic action labels, built from localizable templates rather than concatenated prose. */
  protected editLabel(message: Message): string {
    return $localize`Edit your message ${message.sequence}:seq:`;
  }

  protected deleteLabel(message: Message): string {
    return $localize`Remove your message ${message.sequence}:seq:`;
  }

  protected moderateLabel(message: Message): string {
    return $localize`Remove message ${message.sequence}:seq: as coach`;
  }

  protected optionsLabel(message: Message): string {
    return message.isFromCaller
      ? $localize`Options for your message ${message.sequence}:seq:`
      : $localize`Options for message ${message.sequence}:seq:`;
  }

  /** Who the other person is to the reader, under their name. */
  protected counterpartRole(conversation: Conversation): string {
    if (conversation.callerRole !== 'Client') {
      return $localize`Client`;
    }

    return conversation.isReadOnly ? $localize`Your former coach` : $localize`Your coach`;
  }

  protected placeholder(conversation: Conversation): string {
    return $localize`Message ${conversation.counterpart.displayName}:name:`;
  }

  /** Whether a message has anything to offer under its options button. */
  protected hasActions(message: Message): boolean {
    return (
      !message.isDeleted &&
      this.editingId() !== message.id &&
      this.selected()?.isReadOnly !== true &&
      (message.canEdit || message.canDelete || message.canModerate)
    );
  }

  protected toggleOptions(message: Message): void {
    this.optionsFor.set(this.optionsFor() === message.id ? null : message.id);
  }

  /** Escape closes open options and hands focus back to the button that opened them. */
  protected closeOptions(): void {
    const open = this.optionsFor();
    if (open === null) {
      return;
    }

    this.optionsFor.set(null);
    afterNextRender(
      () => this.host.querySelector<HTMLElement>(`[aria-controls="options-${open}"]`)?.focus(),
      { injector: this.injector },
    );
  }

  /** Back from a thread to the inbox, on a screen too narrow to show both. */
  protected closeThread(): void {
    const leaving = this.selectedId();
    ++this.threadGeneration;
    this.resetThread();
    afterNextRender(
      () =>
        this.host
          .querySelector<HTMLElement>(`.conversation[data-conversation-id="${leaving}"]`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  /**
   * Mark as unread (MSG-022, critique B3b), from a row's menu or the open chat's: the caller's own
   * mark, until they next read the chat. The open chat closes first, since reading it on screen would
   * take the mark straight away.
   */
  protected async markUnread(conversation: Conversation): Promise<void> {
    if (conversation.id === this.selectedId()) this.closeThread();
    return this.scope.run('markUnread', async (owner) => {
      const generation = this.contextGeneration;
      try {
        await owner.wait(this.csrf.refresh());
        const readState = await owner.wait(
          firstValueFrom(this.messagesApi.markUnread(conversation.id)),
        );
        const loaded = this.conversations().find((item) => item.id === conversation.id);
        // The open chat can have left the loaded list (a filter or a refresh); the copy it was
        // chosen from is kept current, so it says whether the chip counts it yet.
        const before = loaded ?? conversation;
        if (!countsAsUnread(before) && readState.isMarkedUnread) {
          // Marking is not an event the live channel carries, so the chip is told here.
          this.counts.update((counts) =>
            counts === null ? null : { ...counts, unread: counts.unread + 1 },
          );
        }
        // The row's menu goes once the row counts as unread: focus still on it moves to the row.
        const row = `.conversation[data-conversation-id="${conversation.id}"]`;
        const rowMenu = this.host.querySelector(`${row} ~ app-menu`);
        const menuHadFocus = rowMenu?.contains(this.document.activeElement) ?? false;
        this.conversations.update((items) =>
          items.map((item) =>
            item.id === conversation.id
              ? {
                  ...item,
                  unreadCount: readState.unreadCount,
                  isMarkedUnread: readState.isMarkedUnread,
                }
              : item,
          ),
        );
        if (menuHadFocus) {
          afterNextRender(() => this.host.querySelector<HTMLElement>(row)?.focus(), {
            injector: this.injector,
          });
        }
        // A chat not in the list is read again with the first page, so its row and the chip come
        // from the server, which replaces the count told above.
        if (loaded === undefined) {
          await owner.wait(this.loadConversations(generation, true));
        }
        await owner.wait(this.unreadStore.refresh());
      } catch (error) {
        if (!owner.current) return;
        this.showError(
          apiErrorMessage(error, $localize`This chat couldn’t be marked unread. Try again.`),
        );
      }
    });
  }

  /** A chip: the list is asked again for what it names, and the address keeps it. */
  protected setInboxFilter(filter: InboxFilter): void {
    if (filter === this.inboxFilter()) {
      return;
    }

    this.inboxFilter.set(filter);
    void this.router?.navigate([], {
      relativeTo: this.route,
      queryParams: { show: filter === 'all' ? null : filter },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    this.reloadList();
  }

  /** Typing asks once it pauses; clearing the box asks at once. */
  protected onSearch(value: string): void {
    this.searchDraft.set(value);
    this.cancelSearchTimer();
    const apply = (): void => {
      this.searchTimer = null;
      if (this.searchApplied() !== value) {
        this.searchApplied.set(value);
        this.reloadList();
      }
    };
    if (value.trim() === '') {
      apply();
    } else {
      this.searchTimer = setTimeout(apply, searchDelayMs);
    }
  }

  /** The way out of an empty filtered list: the search first, then the chip. */
  protected clearNarrowing(): void {
    if (this.searchApplied().trim() !== '') {
      this.onSearch('');
    } else {
      this.setInboxFilter('all');
    }
  }

  /** "About Maya Rahman": the client column's name, and the sheet's title. */
  protected aboutLabel(conversation: Conversation): string {
    return $localize`About ${conversation.counterpart.displayName}:name:`;
  }

  /** On a screen too narrow for the client column, the same panel opens as a sheet. */
  protected openClientDetails(conversation: Conversation): void {
    const template = this.clientSheet();
    if (template !== undefined) {
      this.sheets.open(template, {
        title: this.aboutLabel(conversation),
        closeLabel: $localize`Close`,
      });
    }
  }

  /**
   * The coach's own saved replies, in a sheet over the thread to pick one (R3.5c), or from the inbox
   * to manage them: list, search, change, add and delete (critique B3b).
   */
  protected openSavedReplies(manage = false): void {
    const template = this.savedRepliesSheet();
    if (template === undefined) return;
    this.managingReplies.set(manage);
    const ref = this.sheets.open(template, {
      title: $localize`Saved replies`,
      closeLabel: $localize`Close`,
    });
    this.savedRepliesRef = ref;
    ref.closed.subscribe(() => {
      if (this.savedRepliesRef === ref) {
        this.savedRepliesRef = null;
        this.managingReplies.set(false);
      }
    });
  }

  /** New message (F4): the clients the coach coaches, to open a chat with any of them. */
  protected openNewMessage(): void {
    const template = this.newMessageSheet();
    if (template === undefined) return;
    const ref = this.sheets.open(template, {
      title: $localize`New message`,
      closeLabel: $localize`Close`,
    });
    this.newMessageRef = ref;
    ref.closed.subscribe(() => {
      if (this.newMessageRef === ref) this.newMessageRef = null;
    });
  }

  /**
   * The chosen client's chat was started or found (`ConversationStarter`, which stays on this page): the sheet
   * goes and the chat opens here, first in the list when the list has not read it yet.
   */
  protected async newMessageOpened(): Promise<void> {
    this.newMessageRef?.close();
    this.newMessageRef = null;
    const requested = this.conversationLaunch.take(this.tenants.selectedTenantId());
    if (!requested) return;
    const listed = this.conversations().find((item) => item.id === requested.id);
    if (!listed) this.conversations.update((items) => [requested, ...items]);
    await this.select(listed ?? requested);
  }

  /**
   * A chosen reply joins the draft, after anything already written, and waits there: the coach
   * reads it, may change it, and sends it. Nothing is sent from the sheet.
   */
  protected useSavedReply(body: string): void {
    this.draft.set(insertReply(this.draft(), body));
    this.savedRepliesRef?.close();
    this.savedRepliesRef = null;
    afterNextRender(() => this.composer()?.focusField(), { injector: this.injector });
  }

  protected async refresh(): Promise<void> {
    return this.scope.run('refresh', async (owner) => {
      const generation = this.contextGeneration;
      if (this.contextKey() === null) {
        return;
      }

      await owner.wait(this.loadConversations(generation));
      if (this.contextGeneration !== generation) {
        return;
      }

      const selected = this.selectedId();
      if (selected !== null) {
        await owner.wait(this.loadThread(selected, generation, this.threadGeneration));
      }

      await owner.wait(this.unreadStore.refresh());
    });
  }

  protected async loadMoreConversations(): Promise<void> {
    return this.scope.run('conversations', async (owner) => {
      const generation = this.contextGeneration;
      if (!this.conversationsHasMore() || this.listLoadingMore() || this.listLoading()) {
        return;
      }

      const request = ++this.listRequest;
      this.listLoadingMore.set(true);
      this.error.set(null);
      try {
        const page = await owner.wait(
          firstValueFrom(
            this.api
              .listConversations(
                this.nextActivityCursor(),
                this.nextIdCursor(),
                conversationPageSize,
                serverInboxQuery(this.query()),
              )
              .pipe(map(mapConversationPage)),
          ),
        );
        if (!this.ownsList(generation, request)) {
          return;
        }

        // Appended by identifier: a conversation whose activity moved between the two requests can
        // appear in both pages, and a duplicated key is a rendering error rather than a cosmetic one.
        const seen = new Set(this.conversations().map((conversation) => conversation.id));
        this.conversations.update((loaded) => [
          ...loaded,
          ...page.items.filter((conversation) => !seen.has(conversation.id)),
        ]);
        this.applyCursor(page);
      } catch (error) {
        if (!owner.current) return;
        if (this.ownsList(generation, request)) {
          this.error.set(
            apiErrorMessage(error, $localize`More conversations could not be loaded.`),
          );
          this.errorFromList = true;
          this.failedRead.set(() => this.loadMoreConversations());
        }
      } finally {
        if (owner.current) {
          if (this.ownsList(generation, request)) {
            this.listLoadingMore.set(false);
          }
        }
      }
    });
  }

  /** The linked thread, when it is in the first page of the inbox; a link is never followed twice. */
  private takeLinkedConversation(items: readonly Conversation[]): Conversation | null {
    const id = this.linkedConversationId;
    this.linkedConversationId = null;
    return id === null ? null : (items.find((item) => item.id === id) ?? null);
  }

  protected async select(conversation: Conversation): Promise<void> {
    return this.scope.run('select', async (owner) => {
      if (this.selectedId() === conversation.id) {
        return;
      }

      const generation = this.contextGeneration;
      // The thread generation moves first, so anything already in flight for the previous conversation
      // is invalidated before the new one is asked for.
      const thread = ++this.threadGeneration;
      this.resetThread();
      this.selectedId.set(conversation.id);
      this.pinned.set(conversation);
      this.focusThreadWhenInboxHidden();
      if (conversation.callerRole === 'Coach') {
        // Read beside the thread, not before it: the chat is what the coach came for.
        void this.loadClientPanel(conversation.clientProfileId, generation, thread);
      }
      if (!conversation.isAvailable) {
        // The list already carries the decision, so a refused conversation explains itself without a
        // request that would only be refused again.
        this.deniedReason.set(conversation.accessReason);
        return;
      }

      await owner.wait(this.loadThread(conversation.id, generation, thread));
    });
  }

  protected async loadOlder(): Promise<void> {
    return this.scope.run('history', async (owner) => {
      const conversationId = this.selectedId();
      const cursor = this.oldestSequence();
      if (
        conversationId === null ||
        cursor === null ||
        !this.hasOlder() ||
        this.threadLoadingOlder()
      ) {
        return;
      }

      const generation = this.contextGeneration;
      const thread = this.threadGeneration;
      const request = ++this.historyRequest;
      this.threadLoadingOlder.set(true);
      this.error.set(null);
      try {
        const page = await owner.wait(
          firstValueFrom(
            this.api
              .listConversationMessages(conversationId, cursor, messagePageSize)
              .pipe(map(mapMessagePage)),
          ),
        );
        if (!this.ownsThread(generation, thread, request)) {
          return;
        }

        // Merged by identifier and re-sorted by sequence, so an overlapping page cannot duplicate a
        // row and a message that arrived at the tip cannot stall paging backwards.
        this.messages.update((loaded) => mergeOlder(loaded, page.items));
        this.hasOlder.set(page.items.length > 0 && page.hasOlder);
        // The cursor advances only when the page actually contained something older; otherwise Load
        // older would ask for the same position again for ever.
        this.oldestSequence.set(page.items.length > 0 ? page.oldestSequence : null);
        this.latestSequence.set(page.latestSequence);
      } catch (error) {
        if (!owner.current) return;
        if (this.ownsThread(generation, thread, request)) {
          this.error.set(apiErrorMessage(error, $localize`Older messages could not be loaded.`));
          this.errorFromList = false;
          this.failedRead.set(() => this.loadOlder());
        }
      } finally {
        if (owner.current) {
          if (this.ownsThread(generation, thread, request)) {
            this.threadLoadingOlder.set(false);
          }
        }
      }
    });
  }

  protected async send(): Promise<void> {
    return this.scope.run('send', async (owner) => {
      const conversationId = this.selectedId();
      if (conversationId === null || this.busy()) {
        return;
      }

      // The attempt is recorded first, so every outstanding reason becomes due whether or not the
      // attempt gets as far as the server. A refused send reaches no API and says so out loud.
      this.composerAttempt.attempt();
      if (this.composerIssues().length > 0) {
        this.composer()?.focusSummary();
        return;
      }

      const generation = this.contextGeneration;
      const thread = this.threadGeneration;
      const body = this.draft().trim();
      // Retained across failures. A lost response followed by a second click must reach the server as
      // the same command, or the message it already wrote is written twice.
      const idempotencyKey = this.commandKeys.for('send', conversationId, body);
      this.busy.set(true);
      this.error.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        if (!this.owns(generation, thread)) {
          return;
        }

        const sent = await owner.wait(
          firstValueFrom(
            this.api
              .sendConversationMessage(conversationId, body, idempotencyKey)
              .pipe(map(mapMessage)),
          ),
        );
        if (!this.owns(generation, thread)) {
          return;
        }

        this.messages.update((loaded) => mergeNewer(loaded, [sent]));
        this.latestSequence.set(Math.max(this.latestSequence(), sent.sequence));
        this.applyToPreview(sent);
        this.land(sent.id);
        this.riseRows([{ id: conversationId, messageId: sent.id }]);
        this.commandKeys.release('send', conversationId);
        this.draft.set('');
        this.composerAttempt.reset();
        this.scrollToLatest();
      } catch (error) {
        if (!owner.current) return;
        if (this.owns(generation, thread)) {
          this.reportFailure(error, $localize`This message could not be sent.`);
        }
      } finally {
        if (owner.current) {
          if (this.owns(generation, thread)) {
            this.busy.set(false);
          }
        }
      }
    });
  }

  protected startEdit(message: Message): void {
    this.optionsFor.set(null);
    this.cancelModeration();
    this.editAttempt.reset();
    this.editingId.set(message.id);
    this.editDraft.set(message.body ?? '');
  }

  protected cancelEdit(): void {
    const editing = this.editingId();
    if (editing !== null) {
      // Walking away ends the attempt, so its key is spent no further.
      this.commandKeys.release('edit', editing);
    }

    this.editingId.set(null);
    this.editDraft.set('');
    this.editAttempt.reset();
  }

  protected async saveEdit(message: Message): Promise<void> {
    return this.scope.run('saveEdit', async (owner) => {
      const conversationId = this.selectedId();
      if (conversationId === null || this.busy()) {
        return;
      }

      this.editAttempt.attempt();
      if (this.editIssues().length > 0) {
        this.editSummary()?.nativeElement.focus();
        return;
      }

      const generation = this.contextGeneration;
      const thread = this.threadGeneration;
      const body = this.editDraft().trim();
      const idempotencyKey = this.commandKeys.for('edit', message.id, body);
      this.busy.set(true);
      this.error.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        if (!this.owns(generation, thread)) {
          return;
        }

        const result = await this.sendFresh(
          owner,
          conversationId,
          message,
          () => this.owns(generation, thread),
          // Only the words the person was editing: a newer revision is not overwritten unseen.
          (current) => !current.isDeleted && current.revisionNumber === message.revisionNumber,
          (version) =>
            firstValueFrom(
              this.api
                .editConversationMessage(conversationId, message.id, body, version, idempotencyKey)
                .pipe(map(mapMessage)),
            ),
        );
        if (!this.owns(generation, thread)) {
          return;
        }

        if (result.sent === null) {
          if (result.current === null || result.current.isDeleted) {
            this.cancelEdit();
            this.showError(
              $localize`This message was removed on another phone or tab, so your edit wasn’t saved.`,
            );
          } else {
            // The form keeps the person's words; the message behind it now carries the newer
            // version, so saving again is a deliberate choice made knowing it changed.
            this.showError(
              $localize`This message was changed on another phone or tab while you were editing. Save again to use your words, or cancel to keep what it says now.`,
            );
          }
          return;
        }

        const edited = result.sent;
        this.messages.update((loaded) => mergeNewer(loaded, [edited]));
        this.applyToPreview(edited);
        this.commandKeys.release('edit', message.id);
        this.cancelEdit();
      } catch (error) {
        if (!owner.current) return;
        if (this.owns(generation, thread)) {
          // The row keeps what the server still holds. Pretending the edit landed would leave the
          // screen and the workspace disagreeing about what was said.
          this.reportFailure(error, $localize`This message could not be edited.`);
        }
      } finally {
        if (owner.current) {
          if (this.owns(generation, thread)) {
            this.busy.set(false);
          }
        }
      }
    });
  }

  protected async remove(message: Message): Promise<void> {
    return this.scope.run('remove', async (owner) => {
      const conversationId = this.selectedId();
      if (conversationId === null || this.busy()) {
        return;
      }

      const generation = this.contextGeneration;
      const thread = this.threadGeneration;
      // A removal has no payload of its own, so the retained key changes only when the target does.
      const idempotencyKey = this.commandKeys.for('delete', message.id, '');
      this.busy.set(true);
      this.error.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        if (!this.owns(generation, thread)) {
          return;
        }

        const result = await this.sendFresh(
          owner,
          conversationId,
          message,
          () => this.owns(generation, thread),
          // Taking back one's own message is about the message, whatever it says now: its words are
          // the person's own either way.
          (current) => !current.isDeleted,
          (version) =>
            firstValueFrom(
              this.api
                .deleteConversationMessage(conversationId, message.id, version, idempotencyKey)
                .pipe(map(mapMessage)),
            ),
        );
        if (!this.owns(generation, thread)) {
          return;
        }

        if (result.sent === null) {
          if (result.current?.isDeleted) {
            // Already taken back on another phone or tab: what the person asked for has happened.
            this.commandKeys.release('delete', message.id);
            this.optionsFor.set(null);
            if (this.editingId() === message.id) {
              this.cancelEdit();
            }
          } else {
            this.showError($localize`This message could not be removed.`);
          }
          return;
        }

        const removed = result.sent;
        this.messages.update((loaded) => mergeNewer(loaded, [removed]));
        this.applyToPreview(removed);
        this.commandKeys.release('delete', message.id);
        this.optionsFor.set(null);
        if (this.editingId() === message.id) {
          this.cancelEdit();
        }
      } catch (error) {
        if (!owner.current) return;
        if (this.owns(generation, thread)) {
          this.reportFailure(error, $localize`This message could not be removed.`);
        }
      } finally {
        if (owner.current) {
          if (this.owns(generation, thread)) {
            this.busy.set(false);
          }
        }
      }
    });
  }

  protected startModeration(message: Message): void {
    this.optionsFor.set(null);
    this.cancelEdit();
    this.moderationAttempt.reset();
    this.moderatingId.set(message.id);
    this.moderationReason.set('');
  }

  protected cancelModeration(): void {
    const moderating = this.moderatingId();
    if (moderating !== null) {
      this.commandKeys.release('moderate', moderating);
    }

    this.moderatingId.set(null);
    this.moderationReason.set('');
    this.moderationAttempt.reset();
  }

  protected async moderate(message: Message): Promise<void> {
    return this.scope.run('moderate', async (owner) => {
      const conversationId = this.selectedId();
      if (conversationId === null || this.busy()) {
        return;
      }

      this.moderationAttempt.attempt();
      if (this.moderationIssues().length > 0) {
        this.moderationSummary()?.nativeElement.focus();
        return;
      }

      const generation = this.contextGeneration;
      const thread = this.threadGeneration;
      const reason = this.moderationReason().trim();
      const idempotencyKey = this.commandKeys.for('moderate', message.id, reason);
      this.busy.set(true);
      this.error.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        if (!this.owns(generation, thread)) {
          return;
        }

        const result = await this.sendFresh(
          owner,
          conversationId,
          message,
          () => this.owns(generation, thread),
          // Somebody else's words: removed only as the coach read them.
          (current) => !current.isDeleted && current.revisionNumber === message.revisionNumber,
          (version) =>
            firstValueFrom(
              this.api
                .moderateConversationMessage(
                  conversationId,
                  message.id,
                  reason,
                  version,
                  idempotencyKey,
                )
                .pipe(map(mapMessage)),
            ),
        );
        if (!this.owns(generation, thread)) {
          return;
        }

        if (result.sent === null) {
          if (result.current?.isDeleted) {
            // Gone already, so what the coach asked for has happened.
            this.cancelModeration();
          } else {
            const name = this.selected()?.counterpart.displayName ?? '';
            this.showError(
              $localize`${name}:name: changed this message after you opened it. Read it again, then confirm the removal if you still want it gone.`,
            );
          }
          return;
        }

        const removed = result.sent;
        this.messages.update((loaded) => mergeNewer(loaded, [removed]));
        this.applyToPreview(removed);
        this.commandKeys.release('moderate', message.id);
        this.cancelModeration();
      } catch (error) {
        if (!owner.current) return;
        if (this.owns(generation, thread)) {
          this.reportFailure(error, $localize`This message could not be removed.`);
        }
      } finally {
        if (owner.current) {
          if (this.owns(generation, thread)) {
            this.busy.set(false);
          }
        }
      }
    });
  }

  /**
   * Sends one command against a message, and if the server says the message changed since this
   * screen read it (a stale version), reads that message again (audit NCM-12). When it still says
   * what the person acted on, the command goes once more, with the same key and the version the
   * server holds now; otherwise nothing is sent and the screen shows the message as it is. A changed
   * message is never overwritten or removed unseen, and a second refusal is not retried.
   *
   * @returns the command's answer, or null with the message as it is now (null when it is gone).
   */
  private async sendFresh(
    owner: TenantOperation,
    conversationId: string,
    message: Message,
    owns: () => boolean,
    unchanged: (current: Message) => boolean,
    send: (version: number) => Promise<Message>,
  ): Promise<{ sent: Message | null; current: Message | null }> {
    try {
      return { sent: await owner.wait(send(message.version)), current: null };
    } catch (error) {
      if (!isStaleVersion(error)) throw error;
    }

    const page = await owner.wait(
      firstValueFrom(
        this.api
          .listConversationMessages(conversationId, message.sequence + 1, 1)
          .pipe(map(mapMessagePage)),
      ),
    );
    const current = page.items.find((item) => item.id === message.id) ?? null;
    if (!owns()) {
      return { sent: null, current };
    }

    if (current !== null) {
      this.messages.update((loaded) => mergeNewer(loaded, [current]));
      this.applyToPreview(current);
    }

    if (current === null || !unchanged(current)) {
      return { sent: null, current };
    }

    try {
      return { sent: await owner.wait(send(current.version)), current };
    } catch (error) {
      if (!isStaleVersion(error)) throw error;
      return { sent: null, current };
    }
  }

  /**
   * Re-reads the bounded conversation list and the unread badge, and nothing else.
   *
   * This is what a coalesced invalidation and a reconnect both resolve to. It deliberately does not
   * reload the open thread: that thread has its own event cursor and catches up through it, and
   * refetching its history on every arriving message would be a polling loop with extra steps. The
   * badge is not refreshed here either — `MessageUnreadStore` owns that count and reacts to the same
   * coalesced signal, so refreshing it here would send the same request twice.
   */
  private async refreshList(generation: number): Promise<void> {
    return this.scope.run('refreshList', async (owner) => {
      await owner.wait(this.loadConversations(generation, true));
    });
  }

  /** A new filter or search: the list is read again from the top, the open thread stays. */
  private reloadList(): void {
    const generation = this.contextGeneration;
    if (this.contextKey() !== null) {
      void this.loadConversations(generation);
    }
  }

  private cancelSearchTimer(): void {
    if (this.searchTimer !== null) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
  }

  /**
   * The client beside the coach's thread, from the read their page uses. A failure leaves the chat
   * alone and says so in the panel; the thread never waits for it.
   */
  private async loadClientPanel(
    clientProfileId: string,
    generation: number,
    thread: number,
  ): Promise<void> {
    return this.scope.run('clientPanel', async (owner) => {
      this.clientPanel.set({ status: 'loading' });
      try {
        const view = await owner.wait(firstValueFrom(this.api.getClientOverview(clientProfileId)));
        if (this.owns(generation, thread)) {
          this.clientPanel.set({
            status: 'ready',
            panel: clientPanel(view, { locale: this.locale, now: new Date() }),
          });
        }
      } catch {
        if (!owner.current) return;
        if (this.owns(generation, thread)) {
          this.clientPanel.set({ status: 'failed' });
        }
      }
    });
  }

  /**
   * Reads the first page of the list. A quiet read is the live refresh: it leaves the error line to
   * whatever put it there and, if it fails, keeps the list on screen rather than emptying it, so a
   * refused send is not wiped by the other person's next message (audit VER3A-NEW-1).
   */
  private async loadConversations(generation: number, quiet = false): Promise<void> {
    return this.scope.run('conversations', async (owner) => {
      const request = ++this.listRequest;
      // This supersedes any Load-more already in flight. Its own `finally` is guarded on being the
      // newest request, so without clearing the flag here the control would stay disabled for ever.
      this.listLoadingMore.set(false);
      this.listLoading.set(true);
      if (!quiet) {
        this.error.set(null);
      }
      try {
        const page = await owner.wait(
          firstValueFrom(
            this.api
              .listConversations(null, null, conversationPageSize, serverInboxQuery(this.query()))
              .pipe(map(mapConversationPage)),
          ),
        );
        if (!this.ownsList(generation, request)) {
          return;
        }

        this.now.set(new Date());
        // The open thread's own reads may be newer than this page, which can have been read before a
        // cursor move landed: the row and the chip keep what the thread knows (audit NCM-4).
        const open = this.selectedId();
        const reconciled = page.items.map((item) =>
          item.id === open
            ? reconcileOpenConversation(item, this.confirmedRead, this.conversationUnread())
            : item,
        );
        const settled = page.items.filter(
          (item, index) => item.unreadCount > 0 && reconciled[index].unreadCount === 0,
        ).length;
        // A live refresh: the rows whose last message changed rise once they are drawn (W8).
        const moved = quiet ? changedRows(this.conversations(), reconciled) : [];
        this.conversations.set(reconciled);
        if (moved.length > 0) {
          this.riseRows(moved);
        }
        this.counts.set(
          page.counts === null || settled === 0
            ? page.counts
            : { ...page.counts, unread: Math.max(0, page.counts.unread - settled) },
        );
        this.applyCursor(page);
        if (quiet && this.errorFromList) {
          this.error.set(null);
          this.errorFromList = false;
        }
        const requested = this.conversationLaunch.take(this.tenants.selectedTenantId());
        const linked = requested ? null : this.takeLinkedConversation(page.items);
        if (requested) {
          const conversation = page.items.find((item) => item.id === requested.id) ?? requested;
          if (!page.items.some((item) => item.id === requested.id)) {
            this.conversations.update((items) => [conversation, ...items]);
          }
          await owner.wait(this.select(conversation));
        } else if (linked) {
          await owner.wait(this.select(linked));
        } else if (this.singleThread() && this.selectedId() === null) {
          // Opening a client's only conversation is what they came for. Reading it is still their
          // own act: the cursor moves only once the messages are on screen.
          await owner.wait(this.select(page.items[0]));
        }
      } catch (error) {
        if (!owner.current) return;
        if (this.ownsList(generation, request) && !quiet) {
          this.conversations.set([]);
          this.conversationsHasMore.set(false);
          this.error.set(apiErrorMessage(error, $localize`Conversations could not be loaded.`));
          this.errorFromList = true;
          this.failedRead.set(() => this.refresh());
        }
      } finally {
        if (owner.current) {
          if (this.ownsList(generation, request)) {
            this.listLoading.set(false);
            this.listAnswered.set(true);
          }
        }
      }
    });
  }

  private async loadThread(
    conversationId: string,
    generation: number,
    thread: number,
  ): Promise<void> {
    return this.scope.run('history', async (owner) => {
      const request = ++this.historyRequest;
      // Same reason as the conversation list: a superseded Load-older would otherwise leave its
      // control disabled with nothing left to clear it.
      this.threadLoadingOlder.set(false);
      this.threadLoading.set(true);
      this.error.set(null);
      this.deniedReason.set(null);
      try {
        const page = await owner.wait(
          firstValueFrom(
            this.api
              .listConversationMessages(conversationId, null, messagePageSize)
              .pipe(map(mapMessagePage)),
          ),
        );
        if (!this.ownsThread(generation, thread, request)) {
          return;
        }

        this.applyPage(page);
        // Subscribe, then catch up from the watermark this read just established. The overlap between
        // the two is deliberate and harmless; the other order leaves a window in which an event
        // committed after the read and before the join reaches nobody and is never asked for again.
        await owner.wait(
          this.realtime.openConversation(conversationId, page.latestEventSequence, this.threadSink),
        );
        if (!this.ownsThread(generation, thread, request)) {
          return;
        }

        // Read advancement is explicit and happens only after the messages have actually been
        // displayed. Sending, receiving and any future delivery acknowledgement are not reading, and
        // none of them writes this cursor.
        await owner.wait(this.advanceRead(conversationId, page, generation, thread));
      } catch (error) {
        if (!owner.current) return;
        if (this.ownsThread(generation, thread, request)) {
          this.messages.set([]);
          this.reportFailure(error, $localize`This conversation could not be loaded.`);
          if (this.error() !== null) this.failedRead.set(() => this.refresh());
        }
      } finally {
        if (owner.current) {
          if (this.ownsThread(generation, thread, request)) {
            this.threadLoading.set(false);
          }
        }
      }
    });
  }

  private async advanceRead(
    conversationId: string,
    page: MessagePage,
    generation: number,
    thread: number,
  ): Promise<void> {
    this.confirmedRead = Math.max(this.confirmedRead, page.readState.lastReadSequence);
    const displayed = page.items.reduce(
      (highest, message) => Math.max(highest, message.sequence),
      0,
    );
    // Opening a chat marked unread reads it, with nothing new on screen too (MSG-022, critique B3b).
    const marked =
      page.readState.isMarkedUnread ||
      this.conversations().some((item) => item.id === conversationId && item.isMarkedUnread);
    // Asked for once (audit UIQ-8): the thread scrolling to its newest message may have asked already,
    // and once this asks, that scroll does not ask again.
    if (displayed <= Math.max(this.confirmedRead, this.readTarget) && !marked) {
      return;
    }

    this.readTarget = Math.max(displayed, this.readTarget);
    await this.reportRead(
      conversationId,
      Math.max(displayed, this.confirmedRead),
      generation,
      thread,
    );
  }

  /**
   * Marks the open thread read up to a message the reader has in front of them, once: an arrival or
   * a scroll asks again only for something newer.
   */
  private async readThrough(through: number): Promise<void> {
    const conversationId = this.selectedId();
    if (conversationId === null || through <= Math.max(this.confirmedRead, this.readTarget)) {
      return;
    }

    this.readTarget = through;
    await this.reportRead(conversationId, through, this.contextGeneration, this.threadGeneration);
  }

  /**
   * Reports the reader's own cursor and brings the thread, its row, the chip and the badge into line
   * with the server's answer. One lane: a newer report supersedes an older one still in flight, and
   * an answer older than what is already known never moves anything back.
   */
  private async reportRead(
    conversationId: string,
    through: number,
    generation: number,
    thread: number,
  ): Promise<void> {
    return this.scope.run('advanceRead', async (owner) => {
      try {
        await owner.wait(this.csrf.refresh());
        if (!this.owns(generation, thread)) {
          return;
        }

        const readState = await owner.wait(
          firstValueFrom(
            this.api.advanceConversationReadCursor(conversationId, through).pipe(map(mapReadState)),
          ),
        );
        if (!this.owns(generation, thread)) {
          return;
        }

        this.applyReadState(conversationId, readState);
        await owner.wait(this.unreadStore.refresh());
      } catch {
        if (!owner.current) return;
        // A failed read report is not worth interrupting the reader for: the messages are on screen,
        // and the cursor is reported again on the next arrival, scroll or opening of the thread.
        if (this.owns(generation, thread)) {
          this.readTarget = this.confirmedRead;
        }
      }
    });
  }

  private applyReadState(conversationId: string, readState: ConversationReadState): void {
    if (readState.lastReadSequence < this.confirmedRead) {
      return;
    }

    this.confirmedRead = readState.lastReadSequence;
    // A chat marked unread counted too, and reading it takes the mark away (MSG-022).
    const selected = this.selected();
    const hadUnread = selected !== undefined && countsAsUnread(selected);
    if (hadUnread && readState.unreadCount === 0 && !readState.isMarkedUnread) {
      // Reading is not an event the live channel carries, so the chip is told here.
      this.counts.update((counts) =>
        counts === null ? null : { ...counts, unread: Math.max(0, counts.unread - 1) },
      );
    }
    this.pinned.update((pinned) =>
      pinned?.id === conversationId
        ? {
            ...pinned,
            unreadCount: readState.unreadCount,
            isMarkedUnread: readState.isMarkedUnread,
          }
        : pinned,
    );
    this.conversationUnread.set(readState.unreadCount);
    // The rows the cursor now covers stop being unread. Leaving the marks up would contradict the
    // count beside them, and the server has just said authoritatively where the cursor is.
    this.messages.update((loaded) =>
      loaded.map((message) =>
        message.isUnreadByCaller && message.sequence <= readState.lastReadSequence
          ? { ...message, isUnreadByCaller: false }
          : message,
      ),
    );
    this.conversations.update((loaded) =>
      loaded.map((conversation) =>
        conversation.id === conversationId
          ? {
              ...conversation,
              unreadCount: readState.unreadCount,
              isMarkedUnread: readState.isMarkedUnread,
              lastReadSequence: readState.lastReadSequence,
              lastReadAtUtc: readState.lastReadAtUtc,
            }
          : conversation,
      ),
    );
  }

  /**
   * Keeps the selected conversation's list row telling the truth about its newest message.
   *
   * The server owns the preview, but the screen has just been told authoritatively what happened to
   * one message. Waiting for a Refresh would leave a removed message's body sitting in the list
   * after the thread has stopped showing it, which is the one place the redaction would visibly
   * fail.
   */
  private applyToPreview(message: Message): void {
    const preview = (conversation: Conversation): Conversation => {
      if (conversation.id !== message.conversationId) {
        return conversation;
      }

      const isNewest =
        conversation.lastMessage === null ||
        conversation.lastMessage.messageId === message.id ||
        message.sequence >= conversation.lastMessage.sequence;
      if (!isNewest) {
        return conversation;
      }

      const latest = {
        messageId: message.id,
        sequence: message.sequence,
        senderUserId: message.senderUserId,
        isFromCaller: message.isFromCaller,
        sentAtUtc: message.sentAtUtc,
        body: message.body,
        isDeleted: message.isDeleted,
        deletionKind: message.deletionKind,
      };
      return {
        ...conversation,
        lastSequence: Math.max(conversation.lastSequence, message.sequence),
        lastActivityAtUtc:
          message.sentAtUtc > conversation.lastActivityAtUtc
            ? message.sentAtUtc
            : conversation.lastActivityAtUtc,
        lastMessage: latest,
        latestFromCounterpart:
          message.isFromCaller || message.isDeleted ? conversation.latestFromCounterpart : latest,
      };
    };

    this.conversations.update((loaded) => loaded.map(preview));
    // The open thread may have left a filtered list; its pinned copy tells the same truth.
    this.pinned.update((pinned) => (pinned === null ? null : preview(pinned)));
  }

  private applyPage(page: MessagePage): void {
    this.now.set(new Date());
    this.unreadFrom.set(firstUnreadSequence(page.items));
    this.scrollToLatest();
    this.messages.set(page.items);
    this.hasOlder.set(page.hasOlder);
    this.oldestSequence.set(page.oldestSequence);
    this.latestSequence.set(page.latestSequence);
    this.conversationUnread.set(page.readState.unreadCount);
  }

  private applyCursor(page: {
    hasMore: boolean;
    nextBeforeActivityAtUtc: string | null;
    nextBeforeConversationId: string | null;
  }): void {
    this.conversationsHasMore.set(page.hasMore);
    this.nextActivityCursor.set(page.nextBeforeActivityAtUtc);
    this.nextIdCursor.set(page.nextBeforeConversationId);
  }

  /**
   * A refusal is rendered from the reason the server sent, in the audience's own words, and replaces
   * the thread rather than sitting above an empty one. Only an unexplained failure falls back to a
   * generic error.
   */
  private reportFailure(error: unknown, fallback: string): void {
    const reason = featureAccessReason(error);
    if (reason !== null) {
      this.deniedReason.set(reason);
      this.messages.set([]);
      return;
    }

    this.showError(apiErrorMessage(error, fallback));
  }

  /** A thread or command failure: it stays until the person acts again, whatever refreshes. */
  private showError(message: string): void {
    this.error.set(message);
    this.errorFromList = false;
    this.failedRead.set(null);
  }

  /** Reads again what failed to load: the list and the open thread, or the next page that failed. */
  protected retryRead(): void {
    const read = this.failedRead();
    this.failedRead.set(null);
    if (read) void read();
  }

  private ownsList(generation: number, request: number): boolean {
    return this.contextGeneration === generation && this.listRequest === request;
  }

  private ownsThread(generation: number, thread: number, request: number): boolean {
    return this.owns(generation, thread) && this.historyRequest === request;
  }

  /** A reply may only write if it belongs to the current account, workspace and conversation. */
  private owns(generation: number, thread: number): boolean {
    return this.contextGeneration === generation && this.threadGeneration === thread;
  }

  private resetAll(): void {
    ++this.listRequest;
    this.conversations.set([]);
    this.conversationsHasMore.set(false);
    this.nextActivityCursor.set(null);
    this.nextIdCursor.set(null);
    this.listLoading.set(false);
    this.listLoadingMore.set(false);
    this.counts.set(null);
    // Another account or workspace has other clients: a name typed for these means nothing there.
    this.cancelSearchTimer();
    this.searchDraft.set('');
    this.searchApplied.set('');
    ++this.threadGeneration;
    this.resetThread();
  }

  private resetThread(): void {
    ++this.historyRequest;
    this.landing = [];
    // The socket subscription belongs to the thread, so it goes with it. A connection left in a
    // conversation group the reader has closed would keep receiving frames for a thread nothing is
    // showing, and the next thread's cursor would start behind them.
    void this.realtime.closeConversation();
    this.selectedId.set(null);
    this.pinned.set(null);
    this.clientPanel.set(null);
    this.messages.set([]);
    this.optionsFor.set(null);
    this.unreadFrom.set(null);
    this.hasOlder.set(false);
    this.oldestSequence.set(null);
    this.latestSequence.set(0);
    this.conversationUnread.set(0);
    this.confirmedRead = 0;
    this.readTarget = 0;
    // The draft is part of the thread, not of the screen. A sentence written to one person must
    // never be sitting in a composer addressed to another, and a key retained for a command against
    // that thread must never be spent against this one.
    this.draft.set('');
    this.commandKeys.clear();
    this.composerAttempt.reset();
    this.cancelEdit();
    this.cancelModeration();
    this.threadLoading.set(false);
    this.threadLoadingOlder.set(false);
    this.busy.set(false);
    this.error.set(null);
    this.deniedReason.set(null);
  }

  private resetTenantState(): void {
    ++this.contextGeneration;
    ++this.threadGeneration;
    ++this.listRequest;
    ++this.historyRequest;
    this.landing = [];
    this.risen.clear();
    this.context = null;
    this.voiceContext = null;
    this.voice.set('unknown');
    this.voiceAnswered.set(false);
    this.conversations.set([]);
    this.listAnswered.set(false);
    this.counts.set(null);
    this.pinned.set(null);
    this.clientPanel.set(null);
    this.cancelSearchTimer();
    this.searchDraft.set('');
    this.searchApplied.set('');
    this.conversationsHasMore.set(false);
    this.nextActivityCursor.set(null);
    this.nextIdCursor.set(null);
    this.selectedId.set(null);
    this.messages.set([]);
    this.optionsFor.set(null);
    this.unreadFrom.set(null);
    this.hasOlder.set(false);
    this.oldestSequence.set(null);
    this.latestSequence.set(0);
    this.conversationUnread.set(0);
    this.confirmedRead = 0;
    this.readTarget = 0;
    this.draft.set('');
    this.editingId.set(null);
    this.editDraft.set('');
    this.moderatingId.set(null);
    this.moderationReason.set('');
    this.listLoading.set(false);
    this.listLoadingMore.set(false);
    this.threadLoading.set(false);
    this.threadLoadingOlder.set(false);
    this.busy.set(false);
    this.error.set(null);
    this.deniedReason.set(null);
    this.composerAttempt.reset();
    this.editAttempt.reset();
    this.moderationAttempt.reset();
    this.commandKeys.clear();
    void this.realtime.closeConversation();
  }

  /**
   * Brings the newest message into view once it has rendered. A wide screen scrolls the thread
   * panel; a phone scrolls the page, where the newest message sits just above the composer.
   */
  private scrollToLatest(): void {
    afterNextRender(
      {
        write: () => {
          const feed = this.feed()?.nativeElement;
          if (feed === undefined) return;
          feed.scrollTop = feed.scrollHeight;
          const root = this.document.scrollingElement;
          if (root && feed.scrollHeight <= feed.clientHeight + 1) {
            root.scrollTop = root.scrollHeight;
          }
        },
      },
      { injector: this.injector },
    );
  }

  /**
   * A message that just landed moves on its next render: the caller's own rises from the composer,
   * the other person's slides in from its side (W8). One render serves every message that landed
   * before it; a message whose row the thread no longer holds moves nothing.
   */
  private land(id: string): void {
    const first = this.landing.length === 0;
    this.landing.push(id);
    if (!first) return;
    afterNextRender(
      () => {
        const ids = this.landing;
        this.landing = [];
        for (const landed of ids) {
          const row = this.host.querySelector(`li[data-message-id="${landed}"]`);
          landBubble(row ?? undefined, row?.classList.contains('mine') ?? false, this.motion);
        }
      },
      { injector: this.injector },
    );
  }

  /**
   * The inbox rows named rise once they are drawn with their new last message (W8): once per
   * message, whether the thread's own frame, a send or the list's refresh brought it first.
   */
  private riseRows(rows: readonly LandedRow[]): void {
    const due = rows.filter((row) => this.risen.get(row.id) !== row.messageId);
    if (due.length === 0) return;
    for (const row of due) this.risen.set(row.id, row.messageId);
    afterNextRender(
      () => {
        for (const { id } of due) {
          const row = this.host.querySelector(`[data-conversation-id="${id}"]`)?.closest('li');
          riseRow(row ?? undefined, this.motion);
        }
      },
      { injector: this.injector },
    );
  }

  /** Whether the page is in front of the reader: a hidden tab reads nothing. */
  private isShown(): boolean {
    return this.document.visibilityState !== 'hidden';
  }

  /** Whether the reader is at (or near) the newest message, in whichever of the two scrolls. */
  private isNearLatest(): boolean {
    const feed = this.feed()?.nativeElement;
    const root = this.document.scrollingElement;
    const scroller =
      feed !== undefined && feed.scrollHeight > feed.clientHeight + 1 ? feed : (root ?? feed);
    if (scroller === undefined) return true;
    return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < followLatestPx;
  }

  /**
   * On a phone the inbox disappears when a thread opens, taking the focused row with it, so focus
   * moves to the thread's heading. On a wide screen the inbox stays and focus stays in it. A
   * client's only thread has no inbox at all and opens by itself, so focus stays on the page
   * heading it was given on arrival.
   */
  private focusThreadWhenInboxHidden(): void {
    afterNextRender(
      () => {
        const inbox = this.inbox()?.nativeElement;
        if (inbox !== undefined && inbox.getClientRects().length === 0) {
          this.threadHeading()?.nativeElement.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }
}

/** An inbox row and the message that just became its last line (W8). */
export interface LandedRow {
  readonly id: string;
  readonly messageId: string;
}

/**
 * The conversations in `next` whose last message is not the one `previous` showed for them: a
 * message landed there (W8). A row seen for the first time counts too; a list that was empty
 * (the first read of a workspace) names nothing.
 */
export function changedRows(
  previous: readonly Conversation[],
  next: readonly Conversation[],
): LandedRow[] {
  if (previous.length === 0) return [];
  const shown = new Map(
    previous.map((conversation) => [conversation.id, conversation.lastMessage?.messageId ?? null]),
  );
  const landed: LandedRow[] = [];
  for (const conversation of next) {
    const last = conversation.lastMessage?.messageId ?? null;
    if (last !== null && (!shown.has(conversation.id) || shown.get(conversation.id) !== last)) {
      landed.push({ id: conversation.id, messageId: last });
    }
  }
  return landed;
}

/** The server's answer when a message changed since the version a command carried (MSG-007). */
function isStaleVersion(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 409 &&
    (error.error as { code?: unknown } | null)?.code === 'messaging_stale_message_version'
  );
}

/** The two things a body can be wrong about, in the same order the server reports them. */
function bodyIssues(value: string): string[] {
  const body = value.trim();
  if (body.length === 0) {
    return [$localize`Write something before sending.`];
  }

  return body.length > maximumMessageLength
    ? [$localize`A message can be at most ${maximumMessageLength}:max: characters.`]
    : [];
}
