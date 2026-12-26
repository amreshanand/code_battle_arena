import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '@code-battle-arena/shared';
import type { Server as SocketIOServer } from 'socket.io';

export type TypedSocketServer = SocketIOServer<
  ClientToServerEvents,
  ServerToClientEvents
>;

let ioInstance: TypedSocketServer | null = null;

export function setSocketServer(io: TypedSocketServer | null): void {
  ioInstance = io;
}

export function getSocketServer(): TypedSocketServer | null {
  return ioInstance;
}

export function matchRoomName(matchId: string): string {
  return `match:${matchId}`;
}

interface MemberEntry {
  matchId: string;
  userId: string;
  sockets: Set<string>;
}

/**
 * Tracks active Socket.IO connections per (matchId, userId) so closing one
 * browser tab does not falsely mark a player as disconnected.
 * Process-local by design for single-instance V1; multi-instance deployments
 * need a shared adapter (deferred).
 */
class PresenceRegistry {
  private readonly members = new Map<string, MemberEntry>();
  private readonly keysBySocket = new Map<string, Set<string>>();

  private memberKey(matchId: string, userId: string): string {
    return JSON.stringify([matchId, userId]);
  }

  addSocket(matchId: string, userId: string, socketId: string): number {
    const key = this.memberKey(matchId, userId);
    let entry = this.members.get(key);
    if (!entry) {
      entry = { matchId, userId, sockets: new Set<string>() };
      this.members.set(key, entry);
    }
    entry.sockets.add(socketId);

    let keys = this.keysBySocket.get(socketId);
    if (!keys) {
      keys = new Set<string>();
      this.keysBySocket.set(socketId, keys);
    }
    keys.add(key);

    return entry.sockets.size;
  }

  removeSocketFromMatch(
    matchId: string,
    userId: string,
    socketId: string,
  ): number {
    const key = this.memberKey(matchId, userId);
    const entry = this.members.get(key);
    if (entry) {
      entry.sockets.delete(socketId);
      if (entry.sockets.size === 0) {
        this.members.delete(key);
      }
    }
    const keys = this.keysBySocket.get(socketId);
    keys?.delete(key);
    if (keys && keys.size === 0) {
      this.keysBySocket.delete(socketId);
    }
    return entry?.sockets.size ?? 0;
  }

  removeAllForSocket(
    socketId: string,
  ): Array<{ matchId: string; userId: string; remainingCount: number }> {
    const keys = this.keysBySocket.get(socketId);
    if (!keys) return [];

    const results: Array<{
      matchId: string;
      userId: string;
      remainingCount: number;
    }> = [];

    for (const key of keys) {
      const entry = this.members.get(key);
      if (!entry) continue;
      entry.sockets.delete(socketId);
      if (entry.sockets.size === 0) {
        this.members.delete(key);
      }
      results.push({
        matchId: entry.matchId,
        userId: entry.userId,
        remainingCount: entry.sockets.size,
      });
    }

    this.keysBySocket.delete(socketId);
    return results;
  }

  clear(): void {
    this.members.clear();
    this.keysBySocket.clear();
  }
}

export const presenceRegistry = new PresenceRegistry();
