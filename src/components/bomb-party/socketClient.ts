import { io, Socket } from 'socket.io-client';

export function getServerUrl(): string {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const serverParam = params.get('server');
    if (serverParam) {
      try {
        sessionStorage.setItem('bombPartyServerUrl', serverParam);
      } catch (_) {}
      return serverParam;
    }
    try {
      const savedServer = sessionStorage.getItem('bombPartyServerUrl');
      if (savedServer) return savedServer;
    } catch (_) {}
  }

  if (process.env.REACT_APP_BOMB_SERVER_URL) {
    return process.env.REACT_APP_BOMB_SERVER_URL;
  }

  if (typeof window !== 'undefined') {
    const { origin, hostname, port, protocol } = window.location;
    // In React dev server (port 3000) or LAN dev server, connect to Bomb Party server on port 3001
    if (
      port === '3000' &&
      (hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname.startsWith('192.168.') ||
        hostname.startsWith('10.') ||
        hostname.startsWith('172.'))
    ) {
      return `${protocol}//${hostname}:3001`;
    }
    // Same origin when served from port 3001, a tunnel (ngrok/cloudflare/localtunnel), or a unified deployment
    if (port === '3001' || (hostname !== 'localhost' && hostname !== '127.0.0.1')) {
      return origin;
    }
    return `${protocol}//${hostname}:3001`;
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
