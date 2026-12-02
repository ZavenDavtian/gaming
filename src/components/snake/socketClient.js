// Snake Arena - Multi-Transport Real-Time Multiplayer Client
// Supports WebRTC P2P DataChannels (PeerJS), WebSocket servers, and zero-config BroadcastChannel cross-tab fallback.

let peerJsPromise = null;
function loadPeerJS() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.Peer) return Promise.resolve(window.Peer);
  if (peerJsPromise) return peerJsPromise;

  peerJsPromise = new Promise((resolve) => {
    if (document.getElementById('peerjs-script')) {
      const check = setInterval(() => {
        if (window.Peer) {
          clearInterval(check);
          resolve(window.Peer);
        }
      }, 100);
      setTimeout(() => {
        clearInterval(check);
        resolve(window.Peer || null);
      }, 4000);
      return;
    }

    const script = document.createElement('script');
    script.id = 'peerjs-script';
    script.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
    script.async = true;
    script.onload = () => resolve(window.Peer);
    script.onerror = () => {
      console.warn('[SnakeSocketClient] PeerJS CDN unavailable. Cross-tab/WebSocket will be used.');
      resolve(null);
    };
    document.head.appendChild(script);
    setTimeout(() => resolve(window.Peer || null), 4000);
  });

  return peerJsPromise;
}

class SnakeSocketClient {
  constructor() {
    this.ws = null;
    this.peer = null;
    this.peerConnections = new Map();
    this.broadcastChannel = null;
    this.status = 'disconnected'; // 'connected' | 'connecting' | 'cross_tab' | 'disconnected'
    this.transport = 'none'; // 'webrtc' | 'websocket' | 'broadcast' | 'none'
    this.serverUrl = 'ws://localhost:8080';
    this.roomId = 'GLOBAL';
    this.clientId = `p_${Math.random().toString(36).substring(2, 8)}`;
    this.ping = 0;
    this.pingTimer = null;
    this.heartbeatTimer = null;
    this.listeners = new Map();
    this.lastSentUpdate = 0;
    this.isUsingBroadcast = false;
    this.isHost = false;

    this.playerName = 'Gamer';
    this.playerSkinId = 'cyber-matrix';
    this.myPlayerInfo = null;
  }

  on(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(callback);
    return () => this.listeners.get(event)?.delete(callback);
  }

  emit(event, data) {
    const callbacks = this.listeners.get(event);
    if (callbacks) {
      callbacks.forEach((cb) => {
        try {
          cb(data);
        } catch (e) {
          console.error(`[SnakeSocketClient] Error in listener for ${event}:`, e);
        }
      });
    }
  }

  setStatus(newStatus, transport = this.transport) {
    this.status = newStatus;
    this.transport = transport;
    this.isUsingBroadcast = transport === 'broadcast';
    this.emit('status', {
      status: newStatus,
      transport: this.transport,
      ping: this.ping,
      isUsingBroadcast: this.isUsingBroadcast,
    });
  }

  connect(url = 'ws://localhost:8080', roomId = 'GLOBAL', playerInfo = {}) {
    this.serverUrl = url || this.serverUrl;
    this.roomId = (roomId || 'GLOBAL').trim().toUpperCase();
    this.playerName = playerInfo.name || 'Gamer';
    this.playerSkinId = playerInfo.skinId || 'cyber-matrix';

    this.myPlayerInfo = {
      id: this.clientId,
      name: this.playerName,
      skinId: this.playerSkinId,
      x: typeof playerInfo.x === 'number' ? playerInfo.x : 0,
      y: typeof playerInfo.y === 'number' ? playerInfo.y : 0,
      angle: 0,
      mass: 35,
      radius: 13,
      segments: [],
      alive: true,
    };

    this.setStatus('connecting', 'none');
    this.disconnectTransports();

    const cleanRoom = this.roomId.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'default';

    // 1. Initialize Room-Specific BroadcastChannel (Cross-tab)
    this.initBroadcastChannel(cleanRoom);

    // 2. Attempt WebSocket Connection
    this.initWebSocket(playerInfo);

    // 3. Attempt WebRTC P2P DataChannel via PeerJS
    this.initWebRTC(cleanRoom);

    // 4. Presence Heartbeat Timer
    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      this.sendPresence();
    }, 2500);

    setTimeout(() => {
      this.sendPresence();
      this.emit('room_joined', {
        roomId: this.roomId,
        clientId: this.clientId,
        orbs: [],
        players: [],
      });
    }, 150);
  }

  initBroadcastChannel(cleanRoom) {
    try {
      if (typeof window !== 'undefined' && window.BroadcastChannel) {
        this.broadcastChannel = new BroadcastChannel(`nexus_snake_v2_${cleanRoom}`);
        this.broadcastChannel.onmessage = (event) => {
          this.handleIncomingMessage(event.data);
        };
        setTimeout(() => {
          if (this.status === 'connecting') {
            this.ping = 1;
            this.setStatus('cross_tab', 'broadcast');
          }
        }, 800);
      }
    } catch (e) {
      console.warn('[SnakeSocketClient] BroadcastChannel unavailable:', e);
    }
  }

  initWebSocket(playerInfo) {
    if (!this.serverUrl || typeof WebSocket === 'undefined') return;

    try {
      const ws = new WebSocket(this.serverUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.setStatus('connected', 'websocket');
        console.log(`[SnakeSocketClient] Connected to Snake WebSocket Server at ${this.serverUrl}`);

        this.send({
          type: 'join_room',
          roomId: this.roomId,
          clientId: this.clientId,
          ...playerInfo,
        });

        clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.send({ type: 'ping', timestamp: Date.now() });
          }
        }, 3000);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleIncomingMessage(data);
        } catch (err) {
          console.error('[SnakeSocketClient] WebSocket message error:', err);
        }
      };

      ws.onerror = () => {};

      ws.onclose = () => {
        if (this.transport === 'websocket') {
          this.setStatus(this.peerConnections.size > 0 ? 'connected' : 'cross_tab', this.peerConnections.size > 0 ? 'webrtc' : 'broadcast');
        }
      };
    } catch (_) {}
  }

  async initWebRTC(cleanRoom) {
    try {
      const PeerClass = await loadPeerJS();
      if (!PeerClass) return;

      const hostPeerId = `nxsnake-${cleanRoom}-host`;
      const peerConfig = {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:global.stun.twilio.com:3478' },
          ],
        },
      };

      let peerInstance = null;
      try {
        peerInstance = new PeerClass(hostPeerId, peerConfig);
      } catch (err) {
        console.warn('[SnakeSocketClient] Peer creation error:', err);
        return;
      }

      this.peer = peerInstance;

      peerInstance.on('open', (id) => {
        this.isHost = true;
        console.log(`[SnakeSocketClient] WebRTC Host opened in room ${this.roomId} (ID: ${id})`);
        if (this.transport !== 'websocket') {
          this.setStatus('connected', 'webrtc');
        }

        peerInstance.on('connection', (conn) => {
          this.setupPeerConnection(conn);
        });
      });

      peerInstance.on('error', (err) => {
        if (err.type === 'unavailable-id') {
          try {
            peerInstance.destroy();
          } catch (_) {}

          const guestPeerId = `nxsnake-${cleanRoom}-${Math.random().toString(36).substring(2, 7)}`;
          const guestPeer = new PeerClass(guestPeerId, peerConfig);
          this.peer = guestPeer;

          guestPeer.on('open', (id) => {
            this.isHost = false;
            console.log(`[SnakeSocketClient] WebRTC Guest joined room ${this.roomId} (ID: ${id})`);

            const connectToHost = () => {
              if (this.peerConnections.size > 0 || !this.peer) return;
              try {
                const conn = guestPeer.connect(hostPeerId, { reliable: true });
                this.setupPeerConnection(conn);
              } catch (_) {}
            };

            connectToHost();

            guestPeer.on('connection', (conn) => {
              this.setupPeerConnection(conn);
            });
          });

          guestPeer.on('error', (gErr) => {
            console.warn('[SnakeSocketClient] Guest WebRTC event:', gErr.type);
            if (gErr.type === 'peer-unavailable') {
              setTimeout(() => {
                if (this.peerConnections.size === 0 && this.peer === guestPeer) {
                  try {
                    const retryConn = guestPeer.connect(hostPeerId, { reliable: true });
                    this.setupPeerConnection(retryConn);
                  } catch (_) {}
                }
              }, 2000);
            }
          });
        }
      });
    } catch (e) {
      console.warn('[SnakeSocketClient] WebRTC init error:', e);
    }
  }

  setupPeerConnection(conn) {
    if (!conn) return;

    const handleOpen = () => {
      const peerId = conn.peer || conn.connectionId;
      this.peerConnections.set(peerId, conn);
      if (this.transport !== 'websocket') {
        this.setStatus('connected', 'webrtc');
      }

      try {
        conn.send({
          type: 'peer_join',
          roomId: this.roomId,
          senderId: this.clientId,
          senderName: this.playerName,
          senderSkinId: this.playerSkinId,
          player: this.myPlayerInfo,
        });
      } catch (_) {}
    };

    if (conn.open) {
      handleOpen();
    } else {
      conn.on('open', handleOpen);
    }

    conn.on('data', (data) => {
      this.handleIncomingMessage(data);

      if (this.isHost && this.peerConnections.size > 1) {
        this.peerConnections.forEach((otherConn, pid) => {
          if (pid !== (conn.peer || conn.connectionId) && otherConn && otherConn.open) {
            try {
              otherConn.send(data);
            } catch (_) {}
          }
        });
      }
    });

    conn.on('close', () => {
      this.peerConnections.delete(conn.peer || conn.connectionId);
      this.emit('player_left', conn.peer || conn.connectionId);
    });

    conn.on('error', (err) => {
      console.warn('[SnakeSocketClient] Peer connection warning:', err);
    });
  }

  sendPresence() {
    this.send({
      type: 'peer_join',
      roomId: this.roomId,
      senderId: this.clientId,
      senderName: this.playerName,
      senderSkinId: this.playerSkinId,
      player: this.myPlayerInfo,
    });
  }

  handleIncomingMessage(data) {
    if (!data || !data.type) return;

    if (data.senderId === this.clientId || (data.player && data.player.id === this.clientId)) {
      return;
    }

    if (data.roomId && this.roomId && data.roomId.toUpperCase() !== this.roomId.toUpperCase()) {
      return;
    }

    switch (data.type) {
      case 'ping':
        this.send({ type: 'pong', timestamp: data.timestamp });
        break;

      case 'pong':
        if (data.timestamp) {
          this.ping = Math.max(1, Date.now() - data.timestamp);
          this.emit('status', {
            status: this.status,
            transport: this.transport,
            ping: this.ping,
            isUsingBroadcast: this.isUsingBroadcast,
          });
        }
        break;

      case 'peer_join':
      case 'join_room': {
        const p = data.player || {
          id: data.senderId || data.clientId,
          name: data.name || data.senderName || 'Rival Snake',
          skinId: data.skinId || data.senderSkinId || 'cyber-matrix',
          x: typeof data.x === 'number' ? data.x : 0,
          y: typeof data.y === 'number' ? data.y : 0,
          angle: 0,
          mass: 35,
          radius: 13,
          segments: [],
          alive: true,
        };

        if (p.id && p.id !== this.clientId) {
          this.emit('player_joined', p);

          if (data.type === 'peer_join' || this.isUsingBroadcast || this.peerConnections.size > 0) {
            this.send({
              type: 'peer_welcome',
              targetId: p.id,
              roomId: this.roomId,
              player: this.myPlayerInfo,
            });
          }
        }
        break;
      }

      case 'peer_welcome': {
        if (!data.targetId || data.targetId === this.clientId) {
          if (data.player && data.player.id !== this.clientId) {
            this.emit('player_joined', data.player);
          }
        }
        break;
      }

      case 'room_joined':
        this.emit('room_joined', data);
        break;

      case 'player_joined':
        if (data.player && data.player.id !== this.clientId) {
          this.emit('player_joined', data.player);
        }
        break;

      case 'player_update': {
        const playerObj = {
          id: data.senderId,
          name: data.name || data.senderName || 'Rival Snake',
          skinId: data.skinId || data.senderSkinId || 'cyber-matrix',
          x: data.x,
          y: data.y,
          angle: data.angle,
          speed: data.speed,
          isBoosting: data.isBoosting,
          mass: data.mass,
          radius: data.radius,
          segments: data.segments || [],
          kills: data.kills || 0,
          alive: data.alive !== false,
        };
        this.emit('player_moved', playerObj);
        break;
      }

      case 'player_moved':
        if (data.player && data.player.id !== this.clientId) {
          this.emit('player_moved', data.player);
        }
        break;

      case 'orb_eaten':
      case 'orb_removed':
        this.emit('orb_removed', data.orbId);
        break;

      case 'orbs_spawned':
        this.emit('orbs_spawned', data.orbs);
        break;

      case 'snake_killed':
      case 'snake_eliminated':
        this.emit('snake_eliminated', {
          victimId: data.victimId,
          victimName: data.victimName,
          killerId: data.killerId || data.senderId,
          killerName: data.killerName || data.senderName,
        });
        break;

      case 'player_left':
        this.emit('player_left', data.clientId || data.senderId);
        break;

      default:
        this.emit(data.type, data);
        break;
    }
  }

  send(payload) {
    const data = {
      ...payload,
      senderId: this.clientId,
      senderName: this.playerName,
      senderSkinId: this.playerSkinId,
      roomId: this.roomId,
    };

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(data));
      } catch (e) {
        console.error('[SnakeSocketClient] WebSocket send error:', e);
      }
    }

    if (this.peerConnections.size > 0) {
      this.peerConnections.forEach((conn) => {
        if (conn && conn.open) {
          try {
            conn.send(data);
          } catch (_) {}
        }
      });
    }

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(data);
      } catch (_) {}
    }
  }

  sendPlayerUpdate(snakeData) {
    const now = performance.now();
    if (now - this.lastSentUpdate < 33) return;
    this.lastSentUpdate = now;

    if (this.myPlayerInfo) {
      this.myPlayerInfo.x = Math.round(snakeData.x);
      this.myPlayerInfo.y = Math.round(snakeData.y);
      this.myPlayerInfo.angle = Number(snakeData.angle.toFixed(3));
      this.myPlayerInfo.mass = Math.round(snakeData.mass);
      this.myPlayerInfo.radius = Math.round(snakeData.radius);
      this.myPlayerInfo.alive = snakeData.alive;
    }

    this.send({
      type: 'player_update',
      name: this.playerName,
      skinId: this.playerSkinId,
      x: Math.round(snakeData.x),
      y: Math.round(snakeData.y),
      angle: Number(snakeData.angle.toFixed(3)),
      speed: Number(snakeData.speed.toFixed(2)),
      isBoosting: Boolean(snakeData.isBoosting),
      mass: Math.round(snakeData.mass),
      radius: Math.round(snakeData.radius),
      segments: snakeData.segments.map((s) => ({ x: Math.round(s.x), y: Math.round(s.y), r: Math.round(s.r) })),
      kills: snakeData.kills || 0,
      alive: snakeData.alive,
    });
  }

  sendOrbEaten(orbId) {
    this.send({
      type: 'orb_eaten',
      orbId,
    });
  }

  sendSnakeKilled(victimId, victimName, killerId, killerName) {
    this.send({
      type: 'snake_killed',
      victimId,
      victimName,
      killerId,
      killerName,
    });
  }

  disconnectTransports() {
    clearInterval(this.pingTimer);
    clearInterval(this.heartbeatTimer);

    if (this.ws) {
      try {
        this.ws.close();
      } catch (_) {}
      this.ws = null;
    }

    if (this.peerConnections.size > 0) {
      this.peerConnections.forEach((conn) => {
        try {
          conn.close();
        } catch (_) {}
      });
      this.peerConnections.clear();
    }

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch (_) {}
      this.peer = null;
    }

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.close();
      } catch (_) {}
      this.broadcastChannel = null;
    }
  }

  disconnect() {
    this.disconnectTransports();
    this.setStatus('disconnected', 'none');
  }
}

export const socketClient = new SnakeSocketClient();
