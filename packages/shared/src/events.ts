import type { ConnectionStatus, EndReason, MatchStatus } from './enums.js';
import type { SubmissionSummaryDTO } from './types.js';

export type RoomRole = 'HOST' | 'GUEST';

export interface RoomPlayerDTO {
  userId: string;
  username: string;
  role: RoomRole;
  isReady: boolean;
  bestPassed: number;
  bestTotal: number;
  connectionStatus: ConnectionStatus;
  disconnectedAt: string | null;
  joinedAt: string;
}

export interface RoomStateDTO {
  id: string;
  roomCode: string;
  status: MatchStatus;
  endReason: EndReason | null;
  hostId: string;
  problemId: string | null;
  waitingExpiresAt: string;
  countdownEndsAt: string | null;
  startedAt: string | null;
  endsAt: string | null;
  finishedAt: string | null;
  winnerId: string | null;
  createdAt: string;
  serverNow: string;
  maxPlayers: 2;
  bothReady: boolean;
  players: RoomPlayerDTO[];
}

export interface RoomPreviewDTO {
  id: string;
  roomCode: string;
  status: MatchStatus;
  endReason: EndReason | null;
  hostUsername: string;
  playerCount: number;
  maxPlayers: 2;
  isMember: boolean;
  waitingExpiresAt: string;
}

export interface RoomResponse {
  room: RoomStateDTO;
}

export interface RoomPreviewResponse {
  preview: RoomPreviewDTO;
}

export interface SocketErrorPayload {
  code: string;
  message: string;
}

export type SocketAck<T> =
  | { ok: true; data: T }
  | { ok: false; error: SocketErrorPayload };

export interface ClientToServerEvents {
  'room:subscribe': (
    payload: { matchId: string },
    ack?: (res: SocketAck<RoomStateDTO>) => void,
  ) => void;
  'room:unsubscribe': (payload: { matchId: string }) => void;
  'match:reconnect': (
    payload: { matchId: string },
    ack?: (res: SocketAck<RoomStateDTO>) => void,
  ) => void;
}

export interface ServerToClientEvents {
  'room:state': (state: RoomStateDTO) => void;
  'room:player-joined': (payload: {
    matchId: string;
    player: RoomPlayerDTO;
    state: RoomStateDTO;
  }) => void;
  'room:player-left': (payload: {
    matchId: string;
    userId: string;
    newHostId: string | null;
    state: RoomStateDTO;
  }) => void;
  'room:ready-state': (payload: {
    matchId: string;
    userId: string;
    isReady: boolean;
    bothReady: boolean;
    state: RoomStateDTO;
  }) => void;
  'room:presence': (payload: {
    matchId: string;
    userId: string;
    connectionStatus: ConnectionStatus;
    disconnectedAt: string | null;
    state: RoomStateDTO;
  }) => void;
  'room:expired': (payload: {
    matchId: string;
    status: MatchStatus;
    endReason: EndReason;
  }) => void;
  'match:countdown': (payload: {
    matchId: string;
    countdownEndsAt: string;
    serverNow: string;
    state: RoomStateDTO;
  }) => void;
  'match:start': (payload: {
    matchId: string;
    startedAt: string;
    endsAt: string;
    problemId: string;
    serverNow: string;
    state: RoomStateDTO;
  }) => void;
  'match:timer': (payload: {
    matchId: string;
    startedAt: string;
    endsAt: string;
    remainingMs: number;
    serverNow: string;
  }) => void;
  'match:progress': (payload: {
    matchId: string;
    userId: string;
    bestPassed: number;
    bestTotal: number;
  }) => void;
  'match:end': (payload: {
    matchId: string;
    status: MatchStatus;
    endReason: EndReason;
    winnerId: string | null;
    finishedAt: string;
    players: RoomPlayerDTO[];
    state: RoomStateDTO;
  }) => void;
  'submission:queued': (payload: {
    matchId: string;
    submission: SubmissionSummaryDTO;
  }) => void;
  'submission:result': (payload: {
    matchId: string;
    submission: SubmissionSummaryDTO;
  }) => void;
  'match:error': (payload: SocketErrorPayload) => void;
}
