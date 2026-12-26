import type {
  RoomPreviewResponse,
  RoomResponse,
} from '@code-battle-arena/shared';
import { apiRequest } from './api';

export const roomsApi = {
  create: () =>
    apiRequest<RoomResponse>('/matches', {
      method: 'POST',
    }),

  previewByCode: (roomCode: string) =>
    apiRequest<RoomPreviewResponse>(
      `/matches/code/${encodeURIComponent(roomCode.trim().toUpperCase())}`,
      { method: 'GET' },
    ),

  getById: (matchId: string) =>
    apiRequest<RoomResponse>(`/matches/${encodeURIComponent(matchId)}`, {
      method: 'GET',
    }),

  joinByCode: (roomCode: string) =>
    apiRequest<RoomResponse>('/matches/join', {
      method: 'POST',
      body: { roomCode: roomCode.trim().toUpperCase() },
    }),

  joinById: (matchId: string, roomCode: string) =>
    apiRequest<RoomResponse>(`/matches/${encodeURIComponent(matchId)}/join`, {
      method: 'POST',
      body: { roomCode: roomCode.trim().toUpperCase() },
    }),

  leave: (matchId: string) =>
    apiRequest<RoomResponse>(`/matches/${encodeURIComponent(matchId)}/leave`, {
      method: 'POST',
    }),

  setReady: (matchId: string, isReady?: boolean) =>
    apiRequest<RoomResponse>(`/matches/${encodeURIComponent(matchId)}/ready`, {
      method: 'POST',
      body: isReady === undefined ? {} : { isReady },
    }),
};
