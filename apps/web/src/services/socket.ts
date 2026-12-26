import type {
  AuthSessionResponse,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@code-battle-arena/shared';
import { io, type Socket } from 'socket.io-client';
import { apiRequest } from './api';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socketInstance: AppSocket | null = null;

function resolveSocketUrl(): string {
  const apiBase = import.meta.env.VITE_API_BASE_URL;
  if (typeof apiBase === 'string' && apiBase.startsWith('http')) {
    return new URL(apiBase).origin;
  }
  return window.location.origin;
}

export function getAppSocket(): AppSocket {
  if (!socketInstance) {
    socketInstance = io(resolveSocketUrl(), {
      withCredentials: true,
      autoConnect: false,
      transports: ['websocket', 'polling'],
    });
  }
  return socketInstance;
}

/**
 * Refreshes the HttpOnly access cookie via REST before reconnecting an
 * authenticated socket. Shared singleton sockets do not re-run the handshake
 * auth middleware until they reconnect.
 */
export async function refreshSocketAuthAndReconnect(
  socket: AppSocket,
): Promise<boolean> {
  try {
    await apiRequest<AuthSessionResponse>('/auth/refresh', {
      method: 'POST',
      skipAuthRefresh: true,
    });
    if (!socket.connected) {
      socket.connect();
    }
    return true;
  } catch {
    return false;
  }
}

export function disconnectAppSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
