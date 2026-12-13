import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../api/api-client';
import type { CurrentUser } from '../api/api.models';
import { TenantStore } from '../tenancy/tenant.store';
import { PersonalModeStore } from '../theme/personal-mode.store';
import { AuthStore, PRERENDERED_FOR_VISITORS_ONLY, RENDERED_SIGNED_OUT } from './auth.store';

const maya: CurrentUser = {
  id: 'user-maya',
  email: 'maya@example.test',
  displayName: 'Maya Rahman',
  preferredCulture: 'en-LB',
  preferredThemeMode: 'system',
  preferredWeightUnit: 'Kilogram',
  weightUnitChosen: false,
  hidesWeightLine: false,
  emailConfirmed: true,
  roles: [],
};

/** The API, with a server behind it: each save changes the account and answers with all of it. */
function configure(account: CurrentUser = maya) {
  const server: CurrentUser = { ...account };
  const api = {
    getCsrfToken: vi.fn(() => of({ token: 'csrf' })),
    getCurrentUser: vi.fn((): Observable<CurrentUser | null> => of({ ...server })),
    getTenants: vi.fn(() => of([])),
    logout: vi.fn(() => of(undefined)),
    updateOwnThemeMode: vi.fn((mode: CurrentUser['preferredThemeMode']) => {
      server.preferredThemeMode = mode;
      return of({ ...server });
    }),
    updateOwnWeightUnit: vi.fn((unit: CurrentUser['preferredWeightUnit']) => {
      server.preferredWeightUnit = unit;
      return of({ ...server });
    }),
    updateOwnWeightLine: vi.fn((hidden: boolean) => {
      server.hidesWeightLine = hidden;
      return of({ ...server });
    }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: api }] });
  return { api, server };
}

/** Lets the queued save reach the call it is waiting to make. */
async function drain(): Promise<void> {
  for (let turn = 0; turn < 4; turn++) await Promise.resolve();
}

describe('AuthStore personal settings', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('shows kilograms until the account says otherwise', async () => {
    configure({ ...maya, preferredWeightUnit: 'Pound' });
    const auth = TestBed.inject(AuthStore);
    expect(auth.weightUnit()).toBe('Kilogram');

    await auth.initialize();

    expect(auth.weightUnit()).toBe('Pound');
  });

  it('keeps the unit on the account: the reply to saving it is the account as it now is', async () => {
    const { api } = configure();
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    await auth.updateWeightUnit('Pound');

    expect(api.updateOwnWeightUnit).toHaveBeenCalledWith('Pound');
    expect(auth.weightUnit()).toBe('Pound');
    expect(auth.user()?.preferredWeightUnit).toBe('Pound');
    // The other personal setting rides along in the same reply and is not disturbed.
    expect(auth.user()?.preferredThemeMode).toBe('system');
  });

  it('applies a saved light or dark mode to the page', async () => {
    configure();
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    await auth.updateThemeMode('dark');

    expect(auth.user()?.preferredThemeMode).toBe('dark');
    expect(TestBed.inject(PersonalModeStore).mode()).toBe('dark');
  });

  // Sign-in fetches the security token before anyone is signed in, and the server binds a token to
  // the signed-in person: the first save after signing in is refused (400) without a fresh one.
  it('fetches a fresh security token before every save, so the first write after sign-in is accepted', async () => {
    const { api } = configure();
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();
    api.getCsrfToken.mockClear();

    await auth.updateWeightUnit('Pound');
    await auth.updateThemeMode('dark');

    expect(api.getCsrfToken).toHaveBeenCalledTimes(2);
    const [firstToken, secondToken] = api.getCsrfToken.mock.invocationCallOrder;
    expect(firstToken).toBeLessThan(api.updateOwnWeightUnit.mock.invocationCallOrder[0]);
    expect(secondToken).toBeGreaterThan(api.updateOwnWeightUnit.mock.invocationCallOrder[0]);
    expect(secondToken).toBeLessThan(api.updateOwnThemeMode.mock.invocationCallOrder[0]);
  });

  it('sends nothing when the token cannot be fetched, and tells the caller', async () => {
    const { api } = configure();
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();
    api.getCsrfToken.mockImplementation(() => throwError(() => new Error('offline')));

    await expect(auth.updateWeightUnit('Pound')).rejects.toThrow('offline');

    expect(api.updateOwnWeightUnit).not.toHaveBeenCalled();
    expect(auth.weightUnit()).toBe('Kilogram');
  });

  it('sends nothing when the session ends while the token is being fetched', async () => {
    const { api } = configure();
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();
    const token = new Subject<{ token: string }>();
    api.getCsrfToken.mockImplementation(() => token);

    const saving = auth.updateWeightUnit('Pound');
    await drain();
    api.getCsrfToken.mockImplementation(() => of({ token: 'csrf' }));
    await auth.logout();
    token.next({ token: 'late' });
    token.complete();
    await saving;

    expect(api.updateOwnWeightUnit).not.toHaveBeenCalled();
    expect(auth.user()).toBeNull();
  });

  it('saves one setting at a time, in the order they were chosen', async () => {
    const theme = new Subject<CurrentUser>();
    const { api, server } = configure();
    api.updateOwnThemeMode.mockImplementation((mode) => {
      server.preferredThemeMode = mode;
      return theme;
    });
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    const first = auth.updateThemeMode('dark');
    const second = auth.updateWeightUnit('Pound');
    await drain();

    expect(api.updateOwnThemeMode).toHaveBeenCalledTimes(1);
    expect(api.updateOwnWeightUnit).not.toHaveBeenCalled();

    theme.next({ ...server });
    theme.complete();
    await first;
    await second;

    expect(api.updateOwnWeightUnit).toHaveBeenCalledWith('Pound');
    expect(auth.user()).toMatchObject({ preferredThemeMode: 'dark', preferredWeightUnit: 'Pound' });
  });

  it('tells the caller of a refused save, and the next save still goes', async () => {
    const { api } = configure();
    api.updateOwnThemeMode.mockImplementation(() => throwError(() => new Error('refused')));
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    const refused = auth.updateThemeMode('dark');
    const next = auth.updateWeightUnit('Pound');

    await expect(refused).rejects.toThrow('refused');
    await expect(next).resolves.toBeUndefined();
    expect(api.updateOwnWeightUnit).toHaveBeenCalledWith('Pound');
    expect(auth.weightUnit()).toBe('Pound');
    expect(auth.user()?.preferredThemeMode).toBe('system');
  });

  it('ignores a reply that arrives after sign-out, so the next session is not touched', async () => {
    const reply = new Subject<CurrentUser>();
    const { api, server } = configure();
    api.updateOwnWeightUnit.mockImplementation(() => reply);
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    const saving = auth.updateWeightUnit('Pound');
    await drain();
    await auth.logout();
    reply.next({ ...server, preferredWeightUnit: 'Pound' });
    reply.complete();
    await saving;

    expect(auth.user()).toBeNull();
    expect(auth.weightUnit()).toBe('Kilogram');
  });

  it('does not send a save that was waiting its turn when the session ended', async () => {
    const theme = new Subject<CurrentUser>();
    const { api, server } = configure();
    api.updateOwnThemeMode.mockImplementation(() => theme);
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    const first = auth.updateThemeMode('dark');
    const queued = auth.updateWeightUnit('Pound');
    await drain();
    await auth.logout();
    theme.next({ ...server, preferredThemeMode: 'dark' });
    theme.complete();
    await first;
    await queued;

    expect(api.updateOwnWeightUnit).not.toHaveBeenCalled();
    expect(auth.user()).toBeNull();
  });

  // Hide my weight line (trainee fix plan CX42d, PRG-016): the account's own wish, through the same one queue.
  it('keeps Hide my weight line on the account, saved in turn after the setting before it', async () => {
    const theme = new Subject<CurrentUser>();
    const { api, server } = configure();
    api.updateOwnThemeMode.mockImplementation((mode) => {
      server.preferredThemeMode = mode;
      return theme;
    });
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    const first = auth.updateThemeMode('dark');
    const hide = auth.updateWeightLine(true);
    await drain();
    expect(api.updateOwnWeightLine).not.toHaveBeenCalled();

    theme.next({ ...server });
    theme.complete();
    await first;
    await hide;

    expect(api.updateOwnWeightLine).toHaveBeenCalledWith(true);
    expect(auth.user()).toMatchObject({ preferredThemeMode: 'dark', hidesWeightLine: true });
    await auth.updateWeightLine(false);
    expect(auth.user()?.hidesWeightLine).toBe(false);
  });

  it('applies Hide my weight line only to the session that asked for it', async () => {
    const reply = new Subject<CurrentUser>();
    const { api, server } = configure();
    api.updateOwnWeightLine.mockImplementation(() => reply);
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    const saving = auth.updateWeightLine(true);
    await drain();
    await auth.logout();
    reply.next({ ...server, hidesWeightLine: true });
    reply.complete();
    await saving;
    expect(auth.user()).toBeNull();

    // Another account's reply is never applied to the one on screen.
    TestBed.resetTestingModule();
    const other = configure();
    other.api.updateOwnWeightLine.mockImplementation(() =>
      of({ ...other.server, id: 'user-someone-else', hidesWeightLine: true }),
    );
    const next = TestBed.inject(AuthStore);
    await next.initialize();
    await next.updateWeightLine(true);
    expect(next.user()).toMatchObject({ id: 'user-maya', hidesWeightLine: false });
  });

  it('tells the caller of a refused Hide my weight line and leaves the account as it was', async () => {
    const { api } = configure();
    api.updateOwnWeightLine.mockImplementation(() => throwError(() => new Error('refused')));
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    await expect(auth.updateWeightLine(true)).rejects.toThrow('refused');
    expect(auth.user()?.hidesWeightLine).toBe(false);
  });

  it('ignores a reply that describes another account', async () => {
    const { api, server } = configure();
    api.updateOwnWeightUnit.mockImplementation(() =>
      of({ ...server, id: 'user-someone-else', preferredWeightUnit: 'Pound' }),
    );
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    await auth.updateWeightUnit('Pound');

    expect(auth.user()?.id).toBe('user-maya');
    expect(auth.weightUnit()).toBe('Kilogram');
  });
});

/**
 * The homepage, what changed and sign-in are built as finished HTML (R6.2a, audit UIQ-13). The
 * build-time render has no session and no API; a browser that starts from such a page keeps it on
 * screen, and asks about the session only where the page could reach someone signed in (AUTH-12).
 */
describe('AuthStore and the pre-rendered pages', () => {
  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('renders at build time as signed out, asks the API nothing, and marks the page', async () => {
    const { api } = configure();
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
    const transferState = TestBed.inject(TransferState);

    const auth = TestBed.inject(AuthStore);
    expect(auth.loading()).toBe(false);
    await auth.initialize();

    expect(api.getCsrfToken).not.toHaveBeenCalled();
    expect(api.getCurrentUser).not.toHaveBeenCalled();
    expect(auth.user()).toBeNull();
    expect(transferState.get(RENDERED_SIGNED_OUT, false)).toBe(true);
  });

  it('a browser starting from the marked page shows no launch screen while it asks, and stays signed out on a 401', async () => {
    const { api } = configure();
    api.getCurrentUser.mockImplementation(() => throwError(() => new Error('401')));
    TestBed.inject(TransferState).set(RENDERED_SIGNED_OUT, true);

    const auth = TestBed.inject(AuthStore);
    expect(auth.loading()).toBe(false);
    const pending = auth.initialize();
    expect(auth.loading()).toBe(false);
    await pending;

    expect(api.getCurrentUser).toHaveBeenCalledTimes(1);
    expect(auth.user()).toBeNull();
    expect(auth.loading()).toBe(false);
  });

  it('still finds a session behind the marked page, and a later check shows the launch screen as before', async () => {
    configure();
    TestBed.inject(TransferState).set(RENDERED_SIGNED_OUT, true);

    const auth = TestBed.inject(AuthStore);
    const pending = auth.initialize();
    expect(auth.loading()).toBe(false);
    await pending;
    expect(auth.user()?.id).toBe('user-maya');

    const again = auth.initialize(true);
    expect(auth.loading()).toBe(true);
    await again;
    expect(auth.loading()).toBe(false);
  });

  it('a page without the mark starts with the launch screen, as before', () => {
    configure();

    const auth = TestBed.inject(AuthStore);

    expect(auth.loading()).toBe(true);
  });

  it('on a page that reaches only a visitor, asks the API nothing, and a check asked for later does (AUTH-12)', async () => {
    const { api } = configure();
    TestBed.configureTestingModule({
      providers: [{ provide: PRERENDERED_FOR_VISITORS_ONLY, useValue: true }],
    });
    TestBed.inject(TransferState).set(RENDERED_SIGNED_OUT, true);
    localStorage.setItem('tb-gym.active-tenant', 'tenant-kept');

    const auth = TestBed.inject(AuthStore);
    expect(auth.loading()).toBe(false);
    await auth.initialize();

    expect(api.getCsrfToken).not.toHaveBeenCalled();
    expect(api.getCurrentUser).not.toHaveBeenCalled();
    expect(auth.user()).toBeNull();
    expect(auth.loading()).toBe(false);
    // As after any signed-out check: no workspace is selected, and the chosen one is kept for later.
    expect(TestBed.inject(TenantStore).selectedTenantId()).toBeNull();
    expect(localStorage.getItem('tb-gym.active-tenant')).toBe('tenant-kept');

    await auth.initialize(true);
    expect(api.getCurrentUser).toHaveBeenCalledTimes(1);
    expect(auth.user()?.id).toBe('user-maya');
  });

  it('the shell, with no mark, still asks where pre-rendered pages reach only visitors', async () => {
    const { api } = configure();
    TestBed.configureTestingModule({
      providers: [{ provide: PRERENDERED_FOR_VISITORS_ONLY, useValue: true }],
    });

    const auth = TestBed.inject(AuthStore);
    expect(auth.loading()).toBe(true);
    await auth.initialize();

    expect(api.getCurrentUser).toHaveBeenCalledTimes(1);
    expect(auth.user()?.id).toBe('user-maya');
  });

  it('a development build asks behind the mark too, quietly: its server renders for everyone', async () => {
    const { api } = configure();
    TestBed.inject(TransferState).set(RENDERED_SIGNED_OUT, true);

    expect(TestBed.inject(PRERENDERED_FOR_VISITORS_ONLY)).toBe(false);
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    expect(api.getCurrentUser).toHaveBeenCalledTimes(1);
    expect(auth.user()?.id).toBe('user-maya');
  });
});

/** The API answers "nobody is signed in" with a 200 and null, not a 401 (audit AUTH-12). */
describe('AuthStore and the answer "nobody"', () => {
  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('reads nobody as signed out, and asks for no workspaces', async () => {
    const { api } = configure();
    api.getCurrentUser.mockImplementation(() => of(null));

    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    expect(auth.user()).toBeNull();
    expect(auth.loading()).toBe(false);
    expect(api.getTenants).not.toHaveBeenCalled();
  });

  it('tells a tab back from a long absence that nobody is signed in any more', async () => {
    const { api } = configure();
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();
    expect(auth.user()?.id).toBe('user-maya');

    api.getCurrentUser.mockImplementation(() => of(null));

    expect(await auth.stillSignedIn()).toBe(false);
  });
});

/**
 * A session that ends by itself (WEB-1) keeps the chosen workspace, so signing in again lands where
 * the person was (WEB-8); since the trainee fix plan's X10 signing out keeps it too.
 */
describe('AuthStore when a session ends', () => {
  const workspaces = [
    { tenantId: 'workspace-a', tenantName: 'Atlas', tenantSlug: 'atlas', role: 'Owner' },
    { tenantId: 'workspace-b', tenantName: 'Cedar', tenantSlug: 'cedar', role: 'Coach' },
  ] as const;

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  function configureWithWorkspaces() {
    const api = {
      getCsrfToken: vi.fn(() => of({ token: 'csrf' })),
      getCurrentUser: vi.fn((): Observable<CurrentUser> => of({ ...maya })),
      getTenants: vi.fn(() => of([...workspaces])),
      login: vi.fn(() => of({ ...maya })),
      logout: vi.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: api }] });
    return { api, login: api.login };
  }

  it('keeps the chosen workspace through an ended session and lands there on signing in again', async () => {
    const { login } = configureWithWorkspaces();
    localStorage.setItem('tb-gym.active-tenant', 'workspace-b');
    const auth = TestBed.inject(AuthStore);
    const tenants = TestBed.inject(TenantStore);
    await auth.initialize();
    expect(tenants.selectedTenantId()).toBe('workspace-b');

    auth.markEnded();
    expect(auth.ended()).toBe(true);
    auth.expire();

    expect(auth.user()).toBeNull();
    expect(auth.ended()).toBe(false);
    expect(tenants.selectedTenantId()).toBeNull();
    expect(localStorage.getItem('tb-gym.active-tenant')).toBe('workspace-b');

    await auth.login('maya@example.test', 'correct-horse-battery', false);

    expect(login).toHaveBeenCalledTimes(1);
    expect(tenants.selectedTenantId()).toBe('workspace-b');
  });

  it('keeps it when a cold start finds the session gone', async () => {
    const { api } = configureWithWorkspaces();
    api.getCurrentUser.mockImplementation(() =>
      throwError(() => new HttpErrorResponse({ status: 401 })),
    );
    localStorage.setItem('tb-gym.active-tenant', 'workspace-b');
    const auth = TestBed.inject(AuthStore);

    await auth.initialize();

    expect(auth.user()).toBeNull();
    expect(localStorage.getItem('tb-gym.active-tenant')).toBe('workspace-b');
  });

  it('keeps it when the person signs out, and lands there on signing in again (X10)', async () => {
    const { api } = configureWithWorkspaces();
    localStorage.setItem('tb-gym.active-tenant', 'workspace-b');
    const auth = TestBed.inject(AuthStore);
    const tenants = TestBed.inject(TenantStore);
    await auth.initialize();

    await auth.logout();

    expect(api.logout).toHaveBeenCalledTimes(1);
    expect(auth.user()).toBeNull();
    expect(tenants.memberships()).toEqual([]);
    expect(tenants.selectedTenantId()).toBeNull();
    expect(localStorage.getItem('tb-gym.active-tenant')).toBe('workspace-b');

    // Not the first space by name: the one the person was in.
    await auth.login('maya@example.test', 'correct-horse-battery', false);
    expect(tenants.selectedTenantId()).toBe('workspace-b');
  });

  it('lets an account that is no member of the kept space land on its own first one', async () => {
    const { api } = configureWithWorkspaces();
    localStorage.setItem('tb-gym.active-tenant', 'workspace-b');
    const auth = TestBed.inject(AuthStore);
    const tenants = TestBed.inject(TenantStore);
    await auth.initialize();
    await auth.logout();

    api.getTenants.mockImplementation(() => of([workspaces[0]]));
    await auth.login('maya@example.test', 'correct-horse-battery', false);

    expect(tenants.selectedTenantId()).toBe('workspace-a');
    expect(localStorage.getItem('tb-gym.active-tenant')).toBe('workspace-a');
  });

  it('marks only a session that is shown as signed in', () => {
    configure();
    const auth = TestBed.inject(AuthStore);

    auth.markEnded();

    expect(auth.ended()).toBe(false);
  });

  it('asks quietly whether the browser is still signed in as the person on screen', async () => {
    const { api } = configure();
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();

    expect(await auth.stillSignedIn()).toBe(true);
    expect(auth.loading()).toBe(false);

    api.getCurrentUser.mockImplementation(() => of({ ...maya, id: 'user-someone-else' }));
    expect(await auth.stillSignedIn()).toBe(false);

    api.getCurrentUser.mockImplementation(() =>
      throwError(() => new HttpErrorResponse({ status: 401 })),
    );
    expect(await auth.stillSignedIn()).toBe(false);

    // No answer is not an ended session: offline, or a server fault.
    api.getCurrentUser.mockImplementation(() =>
      throwError(() => new HttpErrorResponse({ status: 0 })),
    );
    expect(await auth.stillSignedIn()).toBeNull();
    expect(auth.user()?.id).toBe('user-maya');
  });
});

/** What this phone keeps about a person, and the mark, follow the session (trainee fix plan CX08b, the phone rule). */
describe('AuthStore and what stays on this phone', () => {
  const MARK = 'tb.kept-signed-in';
  const MAYA_KEPT = 'tb.me:user-maya:first-run.not-now';
  const OMAR_KEPT = 'tb.me:user-omar:first-run.not-now';
  const HOUSE = {
    tenantId: 'house',
    tenantName: 'TB Gym',
    tenantSlug: 'tb-gym',
    role: 'Client',
    isHouse: true,
  } as const;
  const ATLAS = {
    tenantId: 'atlas',
    tenantName: 'Atlas',
    tenantSlug: 'atlas',
    role: 'Client',
  } as const;
  const HOUSE_COACH = { ...HOUSE, role: 'Coach' } as const;

  function holdsMayasThings(): void {
    localStorage.setItem(MARK, '1');
    localStorage.setItem(MAYA_KEPT, 'closed');
    sessionStorage.setItem(MAYA_KEPT, 'closed');
  }

  function configureSignIn(memberships: readonly object[]) {
    const { api } = configure();
    const login = vi.fn(() => of({ ...maya }));
    Object.assign(api, { login });
    api.getTenants.mockImplementation(() => of([...memberships]) as never);
    return { api, login };
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('wipes it at sign-out, before anything is sent, and keeps the chosen workspace', async () => {
    const { api } = configure();
    let heldWhenSent: string | null = 'not sent';
    api.logout.mockImplementation(() => {
      heldWhenSent = localStorage.getItem(MARK);
      return of(undefined);
    });
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();
    holdsMayasThings();
    localStorage.setItem('tb-gym.active-tenant', 'house');

    await auth.logout();

    expect(heldWhenSent).toBeNull();
    expect(localStorage.getItem(MARK)).toBeNull();
    expect(localStorage.getItem(MAYA_KEPT)).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.getItem('tb-gym.active-tenant')).toBe('house');
  });

  it('wipes it when a session that ended is cleared', async () => {
    configure();
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();
    holdsMayasThings();

    auth.markEnded();
    expect(localStorage.getItem(MARK)).toBe('1');
    auth.expire();

    expect(localStorage.getItem(MARK)).toBeNull();
    expect(localStorage.getItem(MAYA_KEPT)).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('keeps the things and the mark of an account signed in from another tab when this tab’s session is cleared', async () => {
    const { api } = configure();
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();
    // Omar signed in, kept, from another tab; this tab still shows Maya.
    localStorage.setItem(MARK, '1');
    localStorage.setItem(OMAR_KEPT, 'closed');
    sessionStorage.setItem(MAYA_KEPT, 'closed');
    api.getCurrentUser.mockImplementation(() => of({ ...maya, id: 'user-omar' }));

    expect(await auth.stillSignedIn()).toBe(false);
    auth.markEnded();
    auth.expire();

    expect(localStorage.getItem(MARK)).toBe('1');
    expect(localStorage.getItem(OMAR_KEPT)).toBe('closed');
    expect(sessionStorage.getItem(MAYA_KEPT)).toBeNull();
  });

  it('wipes everything when the check that ended the session found nobody signed in', async () => {
    const { api } = configure();
    const auth = TestBed.inject(AuthStore);
    await auth.initialize();
    holdsMayasThings();
    localStorage.setItem(OMAR_KEPT, 'closed');
    api.getCurrentUser.mockImplementation(() => of(null));

    expect(await auth.stillSignedIn()).toBe(false);
    auth.markEnded();
    auth.expire();

    expect(localStorage.getItem(MARK)).toBeNull();
    expect(localStorage.getItem(OMAR_KEPT)).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('wipes it when the session check answers nobody while the browser holds the mark', async () => {
    const { api } = configure();
    api.getCurrentUser.mockImplementation(() => of(null));
    holdsMayasThings();

    await TestBed.inject(AuthStore).initialize();

    expect(localStorage.getItem(MARK)).toBeNull();
    expect(localStorage.getItem(MAYA_KEPT)).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('wipes nothing on a page served pre-rendered, which asked nothing', async () => {
    const { api } = configure();
    TestBed.configureTestingModule({
      providers: [{ provide: PRERENDERED_FOR_VISITORS_ONLY, useValue: true }],
    });
    TestBed.inject(TransferState).set(RENDERED_SIGNED_OUT, true);
    holdsMayasThings();

    await TestBed.inject(AuthStore).initialize();

    expect(api.getCurrentUser).not.toHaveBeenCalled();
    expect(localStorage.getItem(MARK)).toBe('1');
    expect(localStorage.getItem(MAYA_KEPT)).toBe('closed');
  });

  it('wipes nothing when the check fails: offline is not a session that ended', async () => {
    const { api } = configure();
    api.getCurrentUser.mockImplementation(() =>
      throwError(() => new HttpErrorResponse({ status: 0 })),
    );
    holdsMayasThings();

    await TestBed.inject(AuthStore).initialize();

    expect(localStorage.getItem(MARK)).toBe('1');
    expect(localStorage.getItem(MAYA_KEPT)).toBe('closed');
  });

  it('drops another account’s things when the session found is someone else’s, and keeps the mark', async () => {
    configure();
    localStorage.setItem(MARK, '1');
    localStorage.setItem(MAYA_KEPT, 'closed');
    localStorage.setItem(OMAR_KEPT, 'closed');

    await TestBed.inject(AuthStore).initialize();

    expect(localStorage.getItem(OMAR_KEPT)).toBeNull();
    expect(localStorage.getItem(MAYA_KEPT)).toBe('closed');
    expect(localStorage.getItem(MARK)).toBe('1');
  });

  it('sets the mark after a sign-in kept on this phone by someone who trains with TB Gym', async () => {
    configureSignIn([ATLAS, HOUSE]);
    sessionStorage.setItem(MAYA_KEPT, 'closed');
    localStorage.setItem(OMAR_KEPT, 'closed');

    await TestBed.inject(AuthStore).login('maya@example.test', 'correct-horse-battery', true);

    expect(localStorage.getItem(MARK)).toBe('1');
    expect(localStorage.getItem(MAYA_KEPT)).toBe('closed');
    expect(localStorage.getItem(OMAR_KEPT)).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('removes the mark after any other sign-in: unticked, a coach’s client, or the house’s staff', async () => {
    const cases: [readonly object[], boolean][] = [
      [[HOUSE], false],
      [[ATLAS], true],
      [[HOUSE_COACH], true],
    ];
    for (const [memberships, rememberMe] of cases) {
      TestBed.resetTestingModule();
      configureSignIn(memberships);
      localStorage.setItem(MARK, '1');
      localStorage.setItem(MAYA_KEPT, 'closed');

      await TestBed.inject(AuthStore).login('maya@example.test', 'correct', rememberMe);

      expect(localStorage.getItem(MARK)).toBeNull();
      expect(localStorage.getItem(MAYA_KEPT)).toBeNull();
      expect(sessionStorage.getItem(MAYA_KEPT)).toBe('closed');
      // Sets waiting for a signal outlive the browser at any kept sign-in alone (CX34b1, L392).
      expect(localStorage.getItem('tb.kept-sets')).toBe(rememberMe ? '1' : null);
      localStorage.clear();
      sessionStorage.clear();
    }
  });

  it('removes the mark when the workspaces cannot be read after signing in', async () => {
    const { api } = configureSignIn([HOUSE]);
    api.getTenants.mockImplementation(() =>
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    localStorage.setItem(MARK, '1');
    localStorage.setItem(OMAR_KEPT, 'closed');

    await expect(
      TestBed.inject(AuthStore).login('maya@example.test', 'correct', true),
    ).rejects.toBeDefined();

    expect(localStorage.getItem(MARK)).toBeNull();
    expect(localStorage.getItem(OMAR_KEPT)).toBeNull();
  });
});
