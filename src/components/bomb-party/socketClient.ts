import { io, Socket } from 'socket.io-client';

export function getServerUrl(): string {
  if (process.env.REACT_APP_BOMB_SERVER_URL) {
    return process.env.REACT_APP_BOMB_SERVER_URL;
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname || 'localhost';
    const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
    // If running in development (localhost or LAN IP), connect to port 3001 on the same host
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      host.startsWith('172.')
    ) {
      return `${protocol}//${host}:3001`;
    }
  }
  return 'http://localhost:3001';
}

let socket: Socket | null = null;

export function getSocket(): Socket {
  const serverUrl = getServerUrl();
  if (!socket || !socket.connected) {
    socket = io(serverUrl, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 20,
      reconnectionDelay: 1000,
    });
  }
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
