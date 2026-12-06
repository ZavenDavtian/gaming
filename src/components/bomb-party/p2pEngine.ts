import { BOMB_MAPS, MapDef } from './maps';
import { BombState, PlayerState, PowerUpState } from './types';

type PowerUpType = PowerUpState['type'];
const PLAYER_COLORS = ['#FF4444', '#44FF44', '#4444FF', '#FFFF44', '#FF44FF', '#44FFFF', '#FF8844', '#8844FF'];

const TILE_EMPTY = 0;
const TILE_WALL = 1;
const TILE_DESTRUCTIBLE = 2;

const GAME_DURATION = 120;
const BOMB_TIMER = 2000;
const POWERUP_SPAWN_CHANCE = 0.2;
const MAX_PLAYERS_PER_ROOM = 8;

const POWERUP_WEIGHTS: Array<{ type: PowerUpType; weight: number }> = [
  { type: 'extra_bomb', weight: 30 },
  { type: 'bigger_explosion', weight: 30 },
  { type: 'speed_boost', weight: 20 },
  { type: 'shield', weight: 10 },
  { type: 'remote_bomb', weight: 10 },
];

function makeId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).substring(2, 10)}_${Date.now().toString(36)}`;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function pickRandomPowerUpType(): PowerUpType {
  const total = POWERUP_WEIGHTS.reduce((sum, w) => sum + w.weight, 0);
  let r = Math.random() * total;
  for (const { type, weight } of POWERUP_WEIGHTS) {
    r -= weight;
    if (r <= 0) return type;
  }
  return 'extra_bomb';
}

declare global {
  interface Window {
    Peer?: any;
  }
}

let peerJsPromise: Promise<any> | null = null;
function loadPeerJS(): Promise<any> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(null);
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
      }, 4500);
      return;
    }

    const loadScript = (src: string, fallbackSrc?: string) => {
      const script = document.createElement('script');
      script.id = 'peerjs-script';
      script.src = src;
      script.async = true;
      script.onload = () => resolve(window.Peer || null);
      script.onerror = () => {
        if (fallbackSrc) {
          script.remove();
          loadScript(fallbackSrc);
        } else {
          resolve(null);
        }
      };
      document.head.appendChild(script);
    };

    loadScript(
      'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
      'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'
    );
    setTimeout(() => resolve(window.Peer || null), 6000);
  });

  return peerJsPromise;
}

type Listener = (data?: any) => void;

interface InternalPlayer extends PlayerState {
  connected: boolean;
}

/**
 * Authoritative Bomb Party room simulation that runs inside the room host's browser
 * when playing serverless over WebRTC P2P / BroadcastChannel.
 */
class P2PGameRoom {
  roomId: string;
  isPrivate: boolean;
  players = new Map<string, InternalPlayer>();
  bombs = new Map<string, BombState>();
  powerUps = new Map<string, PowerUpState>();
  tiles: number[][] = [];
  phase: 'lobby' | 'countdown' | 'playing' | 'gameover' = 'lobby';
  gameTimer = GAME_DURATION;
  hostId: string | null = null;
  selectedMap: MapDef = BOMB_MAPS[0];

  private _gameInterval: ReturnType<typeof setInterval> | null = null;
  private _countdownTimeout: ReturnType<typeof setTimeout> | null = null;
  private _bombTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
  private _disconnectTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
  private _emit: (event: string, data: any, targetId?: string) => void;

  constructor(
    roomId: string,
    isPrivate: boolean,
    emit: (event: string, data: any, targetId?: string) => void
  ) {
    this.roomId = roomId;
    this.isPrivate = isPrivate;
    this._emit = emit;
  }

  private _copyTiles(map: MapDef): number[][] {
    return map.tiles.map(row => [...row]);
  }

  private _getSpawnPoint(index: number) {
    const pts = this.selectedMap.spawnPoints;
    return pts[index % pts.length];
  }

  private _isWalkable(x: number, y: number): boolean {
    if (y < 0 || y >= this.selectedMap.height) return false;
    if (x < 0 || x >= this.selectedMap.width) return false;
    const tile = this.tiles[y][x];
    if (tile === TILE_WALL || tile === TILE_DESTRUCTIBLE) return false;
    for (const p of Array.from(this.players.values())) {
      if (p.alive && p.x === x && p.y === y) return false;
    }
    return true;
  }

  private _alivePlayers(): InternalPlayer[] {
    return Array.from(this.players.values()).filter(p => p.alive);
  }

  private _clearAllTimers() {
    if (this._gameInterval) { clearInterval(this._gameInterval); this._gameInterval = null; }
    if (this._countdownTimeout) { clearTimeout(this._countdownTimeout); this._countdownTimeout = null; }
    this._bombTimeouts.forEach(h => clearTimeout(h));
    this._bombTimeouts.clear();
    this._disconnectTimeouts.forEach(h => clearTimeout(h));
    this._disconnectTimeouts.clear();
  }

  addOrReconnectPlayer(playerId: string, name: string): { player?: InternalPlayer; error?: string } {
    for (const [oldId, existing] of Array.from(this.players.entries())) {
      if (existing.name === name) {
        if (this._disconnectTimeouts.has(oldId)) {
          clearTimeout(this._disconnectTimeouts.get(oldId)!);
          this._disconnectTimeouts.delete(oldId);
        }
        if (oldId !== playerId) {
          this.players.delete(oldId);
          existing.id = playerId;
          this.players.set(playerId, existing);
          this.bombs.forEach(bomb => {
            if (bomb.ownerId === oldId) bomb.ownerId = playerId;
          });
          if (this.hostId === oldId) this.hostId = playerId;
        }
        existing.connected = true;
        if (this.phase === 'playing') {
          this._emit('game_started', { gameState: this.getGameState() }, playerId);
        }
        const roomState = this.getRoomState();
        this._emit('room_updated', { ...roomState, roomState });
        return { player: existing };
      }
    }

    if (this.phase !== 'lobby') {
      return { error: 'Game already in progress.' };
    }
    if (this.players.size >= MAX_PLAYERS_PER_ROOM) {
      return { error: 'Room is full.' };
    }

    const index = this.players.size;
    const spawn = this._getSpawnPoint(index);
    const player: InternalPlayer = {
      id: playerId,
      name,
      x: spawn.x,
      y: spawn.y,
      alive: true,
      connected: true,
      bombCount: 0,
      maxBombs: 1,
      explosionRange: 2,
      speed: 1,
      shield: false,
      remoteBomb: false,
      kills: 0,
      color: PLAYER_COLORS[index % PLAYER_COLORS.length],
    };
    if (!this.hostId) this.hostId = playerId;
    this.players.set(playerId, player);
    const roomState = this.getRoomState();
    this._emit('room_updated', { ...roomState, roomState });
    return { player };
  }

  removePlayer(playerId: string, immediate = false) {
    const player = this.players.get(playerId);
    if (!player) return;

    if (this._disconnectTimeouts.has(playerId)) {
      clearTimeout(this._disconnectTimeouts.get(playerId)!);
      this._disconnectTimeouts.delete(playerId);
    }

    if (immediate || this.phase === 'lobby' || this.phase === 'gameover') {
      this.players.delete(playerId);
      if (this.hostId === playerId) {
        this.hostId = this.players.keys().next().value || null;
      }
      if (this.phase === 'playing' || this.phase === 'countdown') {
        this._emit('player_eliminated', { playerId, killerId: null, reason: 'left_room' });
        this._checkWinCondition();
      } else {
        const roomState = this.getRoomState();
        this._emit('room_updated', { ...roomState, roomState });
      }
      if (this.players.size === 0) {
        this._clearAllTimers();
      }
    } else if (this.phase === 'playing' || this.phase === 'countdown') {
      player.connected = false;
      const timer = setTimeout(() => {
        this._disconnectTimeouts.delete(playerId);
        const p = this.players.get(playerId);
        if (p && !p.connected) {
          p.alive = false;
          this.players.delete(playerId);
          if (this.hostId === playerId) {
            this.hostId = this.players.keys().next().value || null;
          }
          this._emit('player_eliminated', { playerId, killerId: null, reason: 'disconnect_timeout' });
          this._checkWinCondition();
          if (this.players.size === 0) {
            this._clearAllTimers();
          }
        }
      }, 20000);
      this._disconnectTimeouts.set(playerId, timer);
      const roomState = this.getRoomState();
      this._emit('room_updated', { ...roomState, roomState });
    }
  }

  changeMap(mapId: string) {
    if (this.phase !== 'lobby') return;
    const found = BOMB_MAPS.find(m => m.id === mapId);
    if (found) {
      this.selectedMap = found;
      const roomState = this.getRoomState();
      this._emit('room_updated', { ...roomState, roomState });
    }
  }

  startCountdown() {
    if (this.phase !== 'lobby') return;
    this.phase = 'countdown';
    const roomState = this.getRoomState();
    this._emit('room_updated', { ...roomState, roomState });

    let count = 3;
    const tick = () => {
      this._emit('countdown', { count });
      count--;
      if (count >= 0) {
        this._countdownTimeout = setTimeout(tick, 1000);
      } else {
        this.startGame();
      }
    };
    tick();
  }

  startGame() {
    this.phase = 'playing';
    this.gameTimer = GAME_DURATION;
    this.tiles = this._copyTiles(this.selectedMap);

    let i = 0;
    this.players.forEach(player => {
      const spawn = this._getSpawnPoint(i++);
      player.x = spawn.x;
      player.y = spawn.y;
      player.alive = true;
      player.bombCount = 0;
      player.maxBombs = 1;
      player.explosionRange = 2;
      player.speed = 1;
      player.shield = false;
      player.remoteBomb = false;
      player.kills = 0;
    });

    this.bombs.clear();
    this.powerUps.clear();
    this._emit('game_started', { gameState: this.getGameState() });

    this._gameInterval = setInterval(() => {
      this.gameTimer--;
      this._emit('game_tick', { timeRemaining: this.gameTimer });
      if (this.gameTimer <= 0) {
        this._handleTimeout();
      }
    }, 1000);
  }

  private _handleTimeout() {
    const alive = this._alivePlayers();
    if (alive.length === 1) {
      this.endGame(alive[0].id);
    } else if (alive.length === 0) {
      this.endGame(null);
    } else {
      alive.sort((a, b) => b.kills - a.kills);
      this.endGame(alive[0].id);
    }
  }

  endGame(winnerId: string | null) {
    if (this.phase === 'gameover') return;
    this.phase = 'gameover';
    this._clearAllTimers();

    const winner = winnerId ? this.players.get(winnerId) : null;
    const stats = Array.from(this.players.values()).map(p => ({
      id: p.id,
      name: p.name,
      kills: p.kills,
      alive: p.alive,
    }));

    this._emit('game_over', {
      winnerId,
      winnerName: winner ? winner.name : null,
      stats,
    });
  }

  private _checkWinCondition() {
    if (this.phase !== 'playing') return;
    const alive = this._alivePlayers();
    if (alive.length <= 1) {
      const winner = alive[0] || null;
      this.endGame(winner ? winner.id : null);
    }
  }

  returnToLobby() {
    if (this.phase !== 'gameover') return this.getRoomState();
    this._clearAllTimers();
    this.phase = 'lobby';
    this.gameTimer = GAME_DURATION;
    this.bombs.clear();
    this.powerUps.clear();
    this.tiles = [];

    // Remove any players who disconnected during the match and reset remaining players
    Array.from(this.players.entries()).forEach(([id, player]) => {
      if (!player.connected) {
        this.players.delete(id);
      } else {
        player.alive = true;
        player.bombCount = 0;
        player.maxBombs = 1;
        player.explosionRange = 2;
        player.speed = 1;
        player.shield = false;
        player.remoteBomb = false;
        player.kills = 0;
      }
    });

    if (!this.hostId || !this.players.has(this.hostId)) {
      this.hostId = this.players.keys().next().value || null;
    }

    const roomState = this.getRoomState();
    this._emit('room_updated', { ...roomState, roomState });
    return roomState;
  }

  movePlayer(playerId: string, direction: 'up' | 'down' | 'left' | 'right') {
    if (this.phase !== 'playing') return;
    const player = this.players.get(playerId);
    if (!player || !player.alive) return;

    let nx = player.x;
    let ny = player.y;
    switch (direction) {
      case 'up': ny--; break;
      case 'down': ny++; break;
      case 'left': nx--; break;
      case 'right': nx++; break;
      default: return;
    }

    if (!this._isWalkable(nx, ny)) return;

    for (const [puId, pu] of Array.from(this.powerUps.entries())) {
      if (pu.x === nx && pu.y === ny) {
        this.collectPowerUp(playerId, puId);
        break;
      }
    }

    player.x = nx;
    player.y = ny;
    this._emit('player_moved', { playerId, x: nx, y: ny });
  }

  placeBomb(playerId: string) {
    if (this.phase !== 'playing') return;
    const player = this.players.get(playerId);
    if (!player || !player.alive) return;
    if (player.bombCount >= player.maxBombs) return;

    for (const b of Array.from(this.bombs.values())) {
      if (b.x === player.x && b.y === player.y) return;
    }

    const bombId = makeId('bomb');
    const bomb: BombState = {
      id: bombId,
      ownerId: playerId,
      x: player.x,
      y: player.y,
      range: player.explosionRange,
      remote: player.remoteBomb,
      placedAt: Date.now(),
    };

    player.bombCount++;
    this.bombs.set(bombId, bomb);
    this._emit('bomb_placed', { bomb: { ...bomb } });

    if (!bomb.remote) {
      const handle = setTimeout(() => this.explodeBomb(bombId), BOMB_TIMER);
      this._bombTimeouts.set(bombId, handle);
    }
  }

  detonateRemoteBombs(playerId: string) {
    if (this.phase !== 'playing') return;
    Array.from(this.bombs.entries()).forEach(([bombId, bomb]) => {
      if (bomb.ownerId === playerId && bomb.remote) {
        const handle = this._bombTimeouts.get(bombId);
        if (handle) { clearTimeout(handle); this._bombTimeouts.delete(bombId); }
        this.explodeBomb(bombId);
      }
    });
  }

  explodeBomb(bombId: string, visited = new Set<string>()) {
    if (visited.has(bombId)) return;
    visited.add(bombId);

    const bomb = this.bombs.get(bombId);
    if (!bomb) return;

    const handle = this._bombTimeouts.get(bombId);
    if (handle) { clearTimeout(handle); this._bombTimeouts.delete(bombId); }
    this.bombs.delete(bombId);

    const owner = this.players.get(bomb.ownerId);
    if (owner) owner.bombCount = Math.max(0, owner.bombCount - 1);

    const explosionTiles: Array<{ x: number; y: number }> = [{ x: bomb.x, y: bomb.y }];
    const destroyedTiles: Array<{ x: number; y: number }> = [];
    const powerUpsSpawned: PowerUpState[] = [];
    const eliminatedPlayers: string[] = [];
    const chainBombs: string[] = [];

    const directions = [
      { dx: 0, dy: -1 },
      { dx: 0, dy: 1 },
      { dx: -1, dy: 0 },
      { dx: 1, dy: 0 },
    ];

    for (const { dx, dy } of directions) {
      for (let step = 1; step <= bomb.range; step++) {
        const tx = bomb.x + dx * step;
        const ty = bomb.y + dy * step;

        if (ty < 0 || ty >= this.selectedMap.height || tx < 0 || tx >= this.selectedMap.width) break;

        const tile = this.tiles[ty][tx];
        if (tile === TILE_WALL) break;

        explosionTiles.push({ x: tx, y: ty });

        if (tile === TILE_DESTRUCTIBLE) {
          this.tiles[ty][tx] = TILE_EMPTY;
          destroyedTiles.push({ x: tx, y: ty });
          if (Math.random() < POWERUP_SPAWN_CHANCE) {
            const pu: PowerUpState = { id: makeId('pu'), x: tx, y: ty, type: pickRandomPowerUpType() };
            this.powerUps.set(pu.id, pu);
            powerUpsSpawned.push({ ...pu });
          }
          break;
        }

        this.bombs.forEach((b, bid) => {
          if (b.x === tx && b.y === ty && !visited.has(bid)) {
            chainBombs.push(bid);
          }
        });
      }
    }

    for (const tile of explosionTiles) {
      this.players.forEach((player, sid) => {
        if (player.alive && player.x === tile.x && player.y === tile.y) {
          if (player.shield) {
            player.shield = false;
          } else {
            player.alive = false;
            const killerId = bomb.ownerId !== sid ? bomb.ownerId : null;
            if (killerId) {
              const killer = this.players.get(killerId);
              if (killer) killer.kills++;
            }
            eliminatedPlayers.push(sid);
            this._emit('player_eliminated', { playerId: sid, killerId });
          }
        }
      });
    }

    this._emit('bomb_exploded', {
      bombId,
      explosionTiles,
      destroyedTiles,
      eliminatedPlayers,
      powerUpsSpawned,
    });

    for (const bid of chainBombs) {
      this.explodeBomb(bid, visited);
    }

    this._checkWinCondition();
  }

  collectPowerUp(playerId: string, powerUpId: string) {
    const player = this.players.get(playerId);
    const pu = this.powerUps.get(powerUpId);
    if (!player || !pu || !player.alive) return;

    this.powerUps.delete(powerUpId);

    switch (pu.type) {
      case 'extra_bomb':
        player.maxBombs = Math.min(player.maxBombs + 1, 8);
        break;
      case 'bigger_explosion':
        player.explosionRange = Math.min(player.explosionRange + 1, 8);
        break;
      case 'speed_boost':
        player.speed = Math.min(player.speed * 1.3, 3);
        break;
      case 'shield':
        player.shield = true;
        break;
      case 'remote_bomb':
        player.remoteBomb = true;
        break;
    }

    this._emit('powerup_collected', { playerId, powerUpId, type: pu.type });
  }

  getRoomState() {
    return {
      roomCode: this.roomId,
      phase: this.phase,
      players: Array.from(this.players.values()).map(p => ({
        id: p.id,
        name: p.name,
        alive: p.alive,
      })),
      hostId: this.hostId,
      mapId: this.selectedMap.id,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      isPrivate: this.isPrivate,
    };
  }

  getGameState() {
    return {
      roomCode: this.roomId,
      phase: this.phase,
      map: {
        id: this.selectedMap.id,
        name: this.selectedMap.name,
        width: this.selectedMap.width,
        height: this.selectedMap.height,
        tiles: this.tiles,
        spawnPoints: this.selectedMap.spawnPoints,
      },
      players: Array.from(this.players.values()).map(p => ({ ...p })),
      bombs: Array.from(this.bombs.values()).map(b => ({ ...b })),
      powerUps: Array.from(this.powerUps.values()).map(pu => ({ ...pu })),
      timeRemaining: this.gameTimer,
      hostId: this.hostId,
    };
  }

  destroy() {
    this._clearAllTimers();
    this.players.clear();
  }
}

const PEER_CONFIG = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
    ],
  },
};

/**
 * Serverless WebRTC PeerJS + BroadcastChannel client/host engine for Bomb Party.
 * Works on published static sites (Netlify, GitHub Pages) as well as cross-tab localhost.
 */
export class BombPartyP2PClient {
  clientId: string = makeId('bp');
  isHost = false;
  roomCode: string | null = null;
  playerName: string | null = null;
  ready = false;

  private listeners = new Map<string, Set<Listener>>();
  private peer: any = null;
  private peerConnections = new Map<string, any>(); // peerId -> DataConnection
  private peerToPlayer = new Map<string, string>(); // peerId -> playerId
  private channel: BroadcastChannel | null = null;
  private room: P2PGameRoom | null = null;
  private joinTimeout: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  constructor() {
    // Prepare BroadcastChannel / PeerJS readiness signal
    loadPeerJS().then(() => {
      if (!this.destroyed) {
        this.ready = true;
        this.emit('p2p_ready', { clientId: this.clientId });
      }
    });
    // BroadcastChannel is synchronously ready right away
    this.ready = true;
  }

  on(event: string, cb: Listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(cb);
    return () => this.listeners.get(event)?.delete(cb);
  }

  private emit(event: string, data?: any) {
    const cbs = this.listeners.get(event);
    if (!cbs) return;
    cbs.forEach(cb => {
      try { cb(data); } catch (err) { console.error('[BombPartyP2P] listener error:', err); }
    });
  }

  private cleanupRoomTransport() {
    if (this.joinTimeout) {
      clearTimeout(this.joinTimeout);
      this.joinTimeout = null;
    }
    if (this.channel) {
      try { this.channel.close(); } catch (_) {}
      this.channel = null;
    }
    this.peerConnections.forEach(conn => {
      try { conn.close(); } catch (_) {}
    });
    this.peerConnections.clear();
    this.peerToPlayer.clear();
    if (this.peer) {
      try { this.peer.destroy(); } catch (_) {}
      this.peer = null;
    }
    if (this.room) {
      this.room.destroy();
      this.room = null;
    }
    this.isHost = false;
  }

  private openBroadcastChannel(code: string) {
    const BC = typeof BroadcastChannel !== 'undefined'
      ? BroadcastChannel
      : (typeof window !== 'undefined' ? window.BroadcastChannel : undefined);
    if (!BC) return;
    try {
      this.channel = new BC(`nexus_bomb_party_v1_${code}`);
      this.channel.onmessage = (ev) => {
        this.handleTransportMessage(ev.data, '__broadcast__');
      };
    } catch (_) {}
  }

  private sendOverTransport(msg: any, targetPlayerId?: string) {
    // 1. BroadcastChannel (cross-tab)
    if (this.channel) {
      try { this.channel.postMessage(msg); } catch (_) {}
    }
    // 2. PeerJS DataChannels
    this.peerConnections.forEach((conn, peerId) => {
      if (!conn || !conn.open) return;
      if (targetPlayerId && this.peerToPlayer.get(peerId) !== targetPlayerId) return;
      try { conn.send(msg); } catch (_) {}
    });
  }

  private hostBroadcast = (event: string, data: any, targetId?: string) => {
    if (!targetId || targetId === this.clientId) {
      this.emit(event, data);
    }
    if (!targetId || targetId !== this.clientId) {
      this.sendOverTransport({ __bp: true, kind: 'server_event', event, data, targetId }, targetId);
    }
  };

  private handleTransportMessage(msg: any, sourcePeerId: string) {
    if (!msg || !msg.__bp) return;

    if (msg.kind === 'server_event') {
      if (this.isHost) return;
      if (msg.targetId && msg.targetId !== this.clientId) return;
      this.emit(msg.event, msg.data);
      return;
    }

    if (msg.kind === 'client_action' && this.isHost && this.room) {
      const senderId = msg.senderId;
      if (sourcePeerId !== '__broadcast__' && senderId) {
        this.peerToPlayer.set(sourcePeerId, senderId);
      }

      switch (msg.action) {
        case 'join_room': {
          const cleanName = String(msg.playerName || 'Bomber').trim().slice(0, 20);
          const res = this.room.addOrReconnectPlayer(senderId, cleanName);
          if (res.error) {
            this.hostBroadcast('error', { message: res.error }, senderId);
          } else {
            this.hostBroadcast('room_joined', { roomState: this.room.getRoomState() }, senderId);
          }
          break;
        }
        case 'start_game': {
          if (this.room.hostId !== senderId) {
            this.hostBroadcast('error', { message: 'Only the host can start the game.' }, senderId);
            return;
          }
          if (this.room.phase !== 'lobby') return;
          this.room.startCountdown();
          break;
        }
        case 'player_move':
          this.room.movePlayer(senderId, msg.direction);
          break;
        case 'place_bomb':
          this.room.placeBomb(senderId);
          break;
        case 'detonate_bombs':
          this.room.detonateRemoteBombs(senderId);
          break;
        case 'collect_powerup':
          this.room.collectPowerUp(senderId, msg.powerUpId);
          break;
        case 'change_map':
          if (this.room.hostId === senderId) this.room.changeMap(msg.mapId);
          break;
        case 'chat_message': {
          const p = this.room.players.get(senderId);
          if (!p) return;
          const text = String(msg.message || '').trim().slice(0, 200);
          if (!text) return;
          this.hostBroadcast('chat_message', {
            playerName: p.name,
            playerId: senderId,
            message: text,
            timestamp: Date.now(),
          });
          break;
        }
        case 'play_again': {
          const roomState = this.room.returnToLobby();
          this.hostBroadcast('returned_to_lobby', { roomState }, senderId);
          break;
        }
        case 'leave_room':
          this.room.removePlayer(senderId, true);
          break;
      }
    }
  }

  private setupPeerConn(conn: any, onOpenExtra?: () => void) {
    if (!conn) return;
    const peerId = conn.peer || conn.connectionId || makeId('peer');

    const onOpen = () => {
      this.peerConnections.set(peerId, conn);
      if (onOpenExtra) onOpenExtra();
    };

    if (conn.open) onOpen();
    else conn.on('open', onOpen);

    conn.on('data', (data: any) => {
      this.handleTransportMessage(data, peerId);
    });

    conn.on('close', () => {
      this.peerConnections.delete(peerId);
      const pid = this.peerToPlayer.get(peerId);
      this.peerToPlayer.delete(peerId);
      if (this.isHost && this.room && pid) {
        this.room.removePlayer(pid, false);
      }
    });

    conn.on('error', () => {
      this.peerConnections.delete(peerId);
    });
  }

  async createRoom(playerName: string, isPrivate = true, customCode?: string) {
    this.cleanupRoomTransport();
    const code = (customCode || generateRoomCode()).toUpperCase();
    const cleanName = playerName.trim().slice(0, 20) || 'Bomber';
    this.isHost = true;
    this.roomCode = code;
    this.playerName = cleanName;

    this.room = new P2PGameRoom(code, isPrivate, this.hostBroadcast);
    this.room.addOrReconnectPlayer(this.clientId, cleanName);

    this.openBroadcastChannel(code);
    this.emit('room_created', { roomCode: code, roomState: this.room.getRoomState() });

    const PeerClass = await loadPeerJS();
    if (!PeerClass || this.destroyed || this.roomCode !== code) return;

    const hostPeerId = `nxbomb-${code.toLowerCase()}-host`;
    const openHostPeer = (attempt = 0) => {
      if (this.destroyed || this.roomCode !== code) return;
      try {
        const peer = new PeerClass(hostPeerId, PEER_CONFIG);
        this.peer = peer;

        peer.on('connection', (conn: any) => {
          this.setupPeerConn(conn);
        });

        peer.on('error', (err: any) => {
          if (err?.type === 'unavailable-id' && attempt < 2) {
            try { peer.destroy(); } catch (_) {}
            setTimeout(() => openHostPeer(attempt + 1), 1200);
          } else {
            console.warn('[BombPartyP2P] Host peer notice:', err?.type);
          }
        });
      } catch (err) {
        console.warn('[BombPartyP2P] Failed to open host peer:', err);
      }
    };
    openHostPeer();
  }

  async joinRoom(playerName: string, roomCode: string) {
    const code = roomCode.trim().toUpperCase();
    if (!code) {
      this.emit('error', { message: 'Please enter a valid room code.' });
      return;
    }
    const cleanName = playerName.trim().slice(0, 20) || 'Bomber';

    // Reconnecting/re-asserting inside existing room where we are already host or connected guest
    if (this.roomCode === code && this.isHost && this.room) {
      this.room.addOrReconnectPlayer(this.clientId, cleanName);
      this.emit('room_joined', { roomState: this.room.getRoomState() });
      return;
    }

    const alreadyInThisRoom = this.roomCode === code && !this.isHost && this.peer;
    if (alreadyInThisRoom) {
      this.playerName = cleanName;
      this.sendAction('join_room', { playerName: cleanName, roomCode: code });
      return;
    }

    this.cleanupRoomTransport();
    this.isHost = false;
    this.roomCode = code;
    this.playerName = cleanName;

    let joined = false;
    const clearJoinGuards = () => {
      joined = true;
      if (this.joinTimeout) {
        clearTimeout(this.joinTimeout);
        this.joinTimeout = null;
      }
    };
    const unsubJoined = this.on('room_joined', () => {
      clearJoinGuards();
      unsubJoined();
    });

    this.openBroadcastChannel(code);

    // Immediately send join attempt over BroadcastChannel (for same-browser cross-tab)
    this.sendAction('join_room', { playerName: cleanName, roomCode: code });
    if (joined) return;

    // Guard against silent WebRTC/signaling hangs so the UI always gets feedback
    this.joinTimeout = setTimeout(() => {
      if (!joined && !this.destroyed && this.roomCode === code) {
        unsubJoined();
        this.emit('error', {
          message: `Could not reach room ${code}. Make sure the host's browser tab is open in the lobby.`,
        });
      }
    }, 10000);

    const PeerClass = await loadPeerJS();
    if (joined || this.destroyed || this.roomCode !== code) return;
    if (!PeerClass) {
      clearJoinGuards();
      this.emit('error', {
        message: 'Could not initialize P2P connection (PeerJS failed to load). Check your internet connection.',
      });
      return;
    }

    const hostPeerId = `nxbomb-${code.toLowerCase()}-host`;

    try {
      const guestId = `nxbomb-${code.toLowerCase()}-${Math.random().toString(36).substring(2, 7)}`;
      const peer = new PeerClass(guestId, PEER_CONFIG);
      this.peer = peer;

      let retries = 0;
      const attemptConnect = () => {
        if (joined || this.destroyed || this.roomCode !== code || this.peer !== peer) return;
        const conn = peer.connect(hostPeerId, { reliable: true });
        this.setupPeerConn(conn, () => {
          this.sendAction('join_room', { playerName: cleanName, roomCode: code });
          setTimeout(() => {
            if (!joined && !this.destroyed && this.roomCode === code) {
              this.sendAction('join_room', { playerName: cleanName, roomCode: code });
            }
          }, 500);
        });
      };

      peer.on('open', () => {
        attemptConnect();
      });

      peer.on('error', (err: any) => {
        if (err?.type === 'peer-unavailable' && !joined) {
          if (retries < 4) {
            retries++;
            setTimeout(attemptConnect, 1200);
          } else {
            clearJoinGuards();
            this.emit('error', { message: `Room ${code} not found or host is offline.` });
          }
        } else if (!joined && err?.type && err.type !== 'peer-unavailable') {
          clearJoinGuards();
          this.emit('error', { message: `Connection failed (${err.type}). Please try again.` });
        }
      });
    } catch (err) {
      clearJoinGuards();
      this.emit('error', { message: 'Failed to connect to room.' });
      console.warn('[BombPartyP2P] Join peer error:', err);
    }
  }

  async joinPublic(playerName: string) {
    const cleanName = playerName.trim().slice(0, 20) || 'Bomber';
    const publicLobbyCode = 'PUB001';

    // Try joining PUB001 over BroadcastChannel first; if no response in 350ms, try PeerJS host/guest election
    this.cleanupRoomTransport();
    this.isHost = false;
    this.roomCode = publicLobbyCode;
    this.playerName = cleanName;

    let joinedViaBroadcast = false;
    const unsub = this.on('room_joined', () => {
      joinedViaBroadcast = true;
      unsub();
    });

    this.openBroadcastChannel(publicLobbyCode);
    this.sendAction('join_room', { playerName: cleanName, roomCode: publicLobbyCode });

    await new Promise(r => setTimeout(r, 350));
    if (joinedViaBroadcast || this.destroyed) return;

    const PeerClass = await loadPeerJS();
    if (!PeerClass) {
      // Offline / no PeerJS CDN -> host PUB001 locally
      await this.createRoom(cleanName, false, publicLobbyCode);
      return;
    }

    const hostPeerId = `nxbomb-${publicLobbyCode.toLowerCase()}-host`;
    try {
      const peer = new PeerClass(hostPeerId, PEER_CONFIG);
      this.peer = peer;

      peer.on('open', () => {
        // Claimed public host!
        this.isHost = true;
        this.room = new P2PGameRoom(publicLobbyCode, false, this.hostBroadcast);
        this.room.addOrReconnectPlayer(this.clientId, cleanName);
        this.emit('room_joined', { roomState: this.room.getRoomState() });
      });

      peer.on('connection', (conn: any) => {
        this.setupPeerConn(conn);
      });

      peer.on('error', (err: any) => {
        if (err?.type === 'unavailable-id') {
          try { peer.destroy(); } catch (_) {}
          this.peer = null;
          this.joinRoom(cleanName, publicLobbyCode);
        }
      });
    } catch (_) {
      await this.createRoom(cleanName, false, publicLobbyCode);
    }
  }

  sendAction(action: string, payload: Record<string, any> = {}) {
    const msg = {
      __bp: true,
      kind: 'client_action',
      action,
      senderId: this.clientId,
      ...payload,
    };

    if (this.isHost) {
      this.handleTransportMessage(msg, '__local__');
    } else {
      this.sendOverTransport(msg);
    }
  }

  destroy() {
    this.destroyed = true;
    this.cleanupRoomTransport();
    this.listeners.clear();
  }
}
