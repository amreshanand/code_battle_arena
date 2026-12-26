import type { EndReason, MatchStatus } from '@code-battle-arena/shared';
import { getSocketServer, matchRoomName } from './presence.js';

export function emitRoomExpired(
  matchId: string,
  status: MatchStatus = 'EXPIRED',
  endReason: EndReason = 'ROOM_EXPIRED',
): void {
  getSocketServer()
    ?.to(matchRoomName(matchId))
    .emit('room:expired', { matchId, status, endReason });
}
