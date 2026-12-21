import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { toCoachClient, toInvitation, toNumber } from '../../core/api/api-client';
import {
  ClientInvitation,
  CoachClientDetails,
  CoachRemoval,
  CreateCoachInvitationRequest,
  TeamMember,
} from '../../core/api/api.models';
import type {
  ClientCoachAssignmentView,
  CoachClientDetails as ContractCoachClientDetails,
  CoachRemovalResponse,
  InvitationSummary,
  RemoveCoachRequest,
  TeamMemberSummary,
  TeamRosterMember,
} from '../../core/api/generated';
import type { RosterMember } from './team.models';

/**
 * The team's endpoints (ADR 0026): the owner's, and the roster every coach reads. Kept out of
 * `ApiClient` so they load only with the screens that use them — the Team pages and the client
 * page's reassign action.
 */
@Injectable({ providedIn: 'root' })
export class TeamApi {
  private readonly http = inject(HttpClient);

  /** The team as every member of staff reads it (critique B3a): names, roles and since when. */
  getRoster(): Observable<RosterMember[]> {
    return this.http.get<TeamRosterMember[]>('/api/team/roster').pipe(
      map((items) =>
        items.map((item) => ({
          displayName: item.displayName,
          role: item.role === 'Owner' ? 'Owner' : 'Coach',
          joinedAtUtc: item.joinedAtUtc,
          isYou: item.isYou,
        })),
      ),
    );
  }

  getTeamMembers(): Observable<TeamMember[]> {
    return this.http.get<TeamMemberSummary[]>('/api/team/members').pipe(
      map((items) =>
        items.map((item) => ({
          ...item,
          assignedClientCount: toNumber(item.assignedClientCount),
          version: toNumber(item.version),
        })),
      ),
    );
  }

  /**
   * Removes a coach; their clients and pending client invitations wait for a coach (N9d1b), or go to
   * the owner when the owner ticked `takeClients` (F5), and the counts name how many went each way.
   */
  removeTeamCoach(
    coachUserId: string,
    version: number,
    takeClients: boolean,
  ): Observable<CoachRemoval> {
    const request: RemoveCoachRequest = { version, takeClients };
    return this.http
      .post<CoachRemovalResponse>(`/api/team/members/${coachUserId}/remove`, request)
      .pipe(
        map((value) => ({
          reassignedClientCount: toNumber(value.reassignedClientCount),
          reassignedInvitationCount: toNumber(value.reassignedInvitationCount),
          takenClientCount: toNumber(value.takenClientCount),
          takenInvitationCount: toNumber(value.takenInvitationCount),
        })),
      );
  }

  getCoachInvitations(): Observable<ClientInvitation[]> {
    return this.http
      .get<InvitationSummary[]>('/api/team/invitations')
      .pipe(map((items) => items.map(toInvitation)));
  }

  createCoachInvitation(request: CreateCoachInvitationRequest): Observable<ClientInvitation> {
    return this.http
      .post<InvitationSummary>('/api/team/invitations', request)
      .pipe(map(toInvitation));
  }

  /** A deliberate resend: it kills every earlier link, exactly like a client invitation's. */
  resendCoachInvitation(
    invitationId: string,
    idempotencyKey: string,
    version: number,
  ): Observable<ClientInvitation> {
    return this.http
      .post<InvitationSummary>(`/api/team/invitations/${invitationId}/resend`, {
        idempotencyKey,
        version,
      })
      .pipe(map(toInvitation));
  }

  revokeCoachInvitation(invitationId: string, version: number): Observable<ClientInvitation> {
    return this.http
      .post<InvitationSummary>(`/api/team/invitations/${invitationId}/revoke`, { version })
      .pipe(map(toInvitation));
  }

  /** Every coach the client has had here, with why each change was made and the owner's note (ADR 0026). */
  getCoachAssignments(clientId: string): Observable<ClientCoachAssignmentView[]> {
    return this.http.get<ClientCoachAssignmentView[]>(`/api/clients/${clientId}/coach-assignments`);
  }

  /** The owner moves a client to another coach. The version is the client profile the owner saw. */
  reassignClientCoach(
    clientId: string,
    coachUserId: string,
    note: string | null,
    version: number,
  ): Observable<CoachClientDetails> {
    return this.http
      .post<ContractCoachClientDetails>(`/api/clients/${clientId}/coach`, {
        coachUserId,
        note,
        version,
      })
      .pipe(map(toCoachClient));
  }
}
