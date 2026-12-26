import { getSocketServer } from './presence.js';

/**
 * Single-instance registry of live Socket.IO connections per authenticated user.
 * Allows REST logout/refresh-revocation to terminate active sockets immediately.
 * Multi-instance deployments require a shared pub/sub adapter (deferred; V1 is single-instance).
 */
const socketsByUser = new Map<string, Set<string>>();

export function registerUserSocket(userId: string, socketId: string): void {
  let set = socketsByUser.get(userId);
  if (!set) {
    set = new Set<string>();
    socketsByUser.set(userId, set);
  }
  set.add(socketId);
}

export function unregisterUserSocket(userId: string, socketId: string): void {
  const set = socketsByUser.get(userId);
  if (!set) return;
  set.delete(socketId);
  if (set.size === 0) {
    socketsByUser.delete(userId);
  }
}

export function disconnectUserSockets(
  userId: string | null,
  reason = 'SESSION_REVOKED',
): number {
  if (!userId) return 0;
  const socketIds = socketsByUser.get(userId);
  const io = getSocketServer();
  if (!socketIds || !io) return 0;

  let disconnected = 0;
  for (const socketId of [...socketIds]) {
    const socket = io.sockets.sockets.get(socketId);
    if (socket) {
      socket.emit('match:error', {
        code: reason,
        message: 'Your session was revoked. Please sign in again.',
      });
      socket.disconnect(true);
      disconnected++;
    }
  }
  socketsByUser.delete(userId);
  return disconnected;
}

export function getUserSocketIds(userId: string): string[] {
  const set = socketsByUser.get(userId);
  return set ? [...set] : [];
}

export function clearUserSockets(): void {
  socketsByUser.clear();
}
