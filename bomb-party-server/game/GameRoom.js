'use strict';

const { v4: uuidv4 } = require('uuid');
const { MAPS } = require('./Maps');
const { POWERUP_TYPES, spawnPowerUp } = require('./PowerUps');

const TILE_EMPTY = 0;
const TILE_WALL = 1;
const TILE_DESTRUCTIBLE = 2;

const GAME_DURATION = 120; // seconds
const BOMB_TIMER = 2000;   // ms
const POWERUP_SPAWN_CHANCE = 0.2;

class GameRoom {
  /**
   * @param {string} roomId - room code
   * @param {boolean} isPrivate
   * @param {import('socket.io').Server} io
   */
  constructor(roomId, isPrivate, io) {
    this.roomId = roomId;
    this.isPrivate = isPrivate;
    this.io = io;

    this.players = new Map();   // socketId → PlayerState
    this.bombs = new Map();     // bombId → BombState
    this.powerUps = new Map();  // powerUpId → PowerUpState
    this.tiles = [];            // mutable 2D copy of map tiles
    this.phase = 'lobby';       // lobby | countdown | playing | gameover
    this.gameTimer = GAME_DURATION;
    this.hostId = null;
    this.selectedMap = MAPS[0];

    this._gameInterval = null;  // 1-second game tick
    this._countdownTimeout = null;
    this._bombTimeouts = new Map(); // bombId → timeout handle
    this._disconnectTimeouts = new Map(); // socketId → grace timeout handle
    this._publicAutoStart = null;   // timeout for public room auto-start
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  _copyTiles(map) {
    return map.tiles.map(row => [...row]);
  }

  _broadcast(event, data) {
    this.io.to(this.roomId).emit(event, data);
  }

  _getSpawnPoint(index) {
    const pts = this.selectedMap.spawnPoints;
    return pts[index % pts.length];
  }

  _isWalkable(x, y) {
    if (y < 0 || y >= this.selectedMap.height) return false;
    if (x < 0 || x >= this.selectedMap.width) return false;
    const tile = this.tiles[y][x];
    if (tile === TILE_WALL || tile === TILE_DESTRUCTIBLE) return false;
    // Also block if another player occupies tile (soft check; can be relaxed)
    for (const [, p] of this.players) {
      if (p.alive && p.x === x && p.y === y) return false;
    }
    return true;
  }

  _alivePlayers() {
    return [...this.players.values()].filter(p => p.alive);
  }

  _clearAllTimers() {
    if (this._gameInterval) { clearInterval(this._gameInterval); this._gameInterval = null; }
    if (this._countdownTimeout) { clearTimeout(this._countdownTimeout); this._countdownTimeout = null; }
    if (this._publicAutoStart) { clearTimeout(this._publicAutoStart); this._publicAutoStart = null; }
    for (const handle of this._bombTimeouts.values()) clearTimeout(handle);
    this._bombTimeouts.clear();
    for (const handle of this._disconnectTimeouts.values()) clearTimeout(handle);
    this._disconnectTimeouts.clear();
  }

  findPlayerByName(name) {
    for (const player of this.players.values()) {
      if (player.name === name) return player;
    }
    return null;
  }

  // ─── Player management ────────────────────────────────────────────────────

  /**
   * @param {string} socketId
   * @param {string} name
   * @returns {PlayerState}
   */
  addPlayer(socketId, name) {
    const index = this.players.size;
    const spawn = this._getSpawnPoint(index);
    const player = {
      id: socketId,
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
    };
    if (!this.hostId) this.hostId = socketId;
    this.players.set(socketId, player);
    this.io.sockets?.sockets?.get(socketId)?.join(this.roomId);
    const roomState = this.getRoomState();
    this._broadcast('room_updated', { ...roomState, roomState });
    return player;
  }

  /**
   * Handle reconnect: same name, new socket.
   * Returns the old player or null.
   */
  reconnectPlayer(newSocketId, name) {
    for (const [oldId, player] of this.players) {
      if (player.name === name) {
        if (this._disconnectTimeouts.has(oldId)) {
          clearTimeout(this._disconnectTimeouts.get(oldId));
          this._disconnectTimeouts.delete(oldId);
        }
        if (oldId !== newSocketId) {
          this.players.delete(oldId);
          player.id = newSocketId;
          this.players.set(newSocketId, player);
          // Transfer bomb ownership
          for (const bomb of this.bombs.values()) {
            if (bomb.ownerId === oldId) bomb.ownerId = newSocketId;
          }
          if (this.hostId === oldId) this.hostId = newSocketId;
        }
        player.connected = true;
        this.io.sockets?.sockets?.get(newSocketId)?.join(this.roomId);

        // If game is in progress, sync state immediately with the reconnected player
        if (this.phase === 'playing') {
          this.io.to(newSocketId).emit('game_started', { gameState: this.getGameState() });
        }
        const roomState = this.getRoomState();
        this._broadcast('room_updated', { ...roomState, roomState });
        return player;
      }
    }
    return null;
  }

  removePlayer(socketId, immediate = false) {
    const player = this.players.get(socketId);
    if (!player) return;

    if (this._disconnectTimeouts.has(socketId)) {
      clearTimeout(this._disconnectTimeouts.get(socketId));
      this._disconnectTimeouts.delete(socketId);
    }

    if (immediate || this.phase === 'lobby' || this.phase === 'gameover') {
      this.players.delete(socketId);
      // Reassign host if needed
      if (this.hostId === socketId) {
        const next = this.players.keys().next().value;
        this.hostId = next || null;
      }
      if (this.phase === 'playing' || this.phase === 'countdown') {
        this._broadcast('player_eliminated', {
          playerId: socketId,
          killerId: null,
          reason: 'left_room',
        });
        this._checkWinCondition();
      } else {
        const roomState = this.getRoomState();
        this._broadcast('room_updated', { ...roomState, roomState });
      }
      if (this.players.size === 0) {
        this._clearAllTimers();
      }
    } else if (this.phase === 'playing' || this.phase === 'countdown') {
      // Grace period: do not immediately eliminate the player or end the game
      player.connected = false;

      const timer = setTimeout(() => {
        this._disconnectTimeouts.delete(socketId);
        const p = this.players.get(socketId);
        if (p && !p.connected) {
          p.alive = false;
          this.players.delete(socketId);
          if (this.hostId === socketId) {
            const next = this.players.keys().next().value;
            this.hostId = next || null;
          }
          this._broadcast('player_eliminated', {
            playerId: socketId,
            killerId: null,
            reason: 'disconnect_timeout',
          });
          this._checkWinCondition();
          if (this.players.size === 0) {
            this._clearAllTimers();
          }
        }
      }, 20000); // 20s grace period for tab switches and network hiccups

      this._disconnectTimeouts.set(socketId, timer);
      const roomState = this.getRoomState();
      this._broadcast('room_updated', { ...roomState, roomState });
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
    for (const [id, player] of this.players) {
      if (player.connected === false) {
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
    }

    if (!this.players.has(this.hostId)) {
      this.hostId = this.players.keys().next().value || null;
    }

    const roomState = this.getRoomState();
    this._broadcast('room_updated', { ...roomState, roomState });
    return roomState;
  }

  // ─── Game lifecycle ────────────────────────────────────────────────────────

  startCountdown() {
    if (this.phase !== 'lobby') return;
    this.phase = 'countdown';
    const roomState = this.getRoomState();
    this._broadcast('room_updated', { ...roomState, roomState });

    let count = 3;
    const tick = () => {
      this._broadcast('countdown', { count });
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

    // Pick a random map
    this.selectedMap = MAPS[Math.floor(Math.random() * MAPS.length)];
    this.tiles = this._copyTiles(this.selectedMap);

    // Place players at spawn points
    let i = 0;
    for (const [, player] of this.players) {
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
    }

    this.bombs.clear();
    this.powerUps.clear();

    this._broadcast('game_started', { gameState: this.getGameState() });

    // 1-second tick
    this._gameInterval = setInterval(() => {
      this.gameTimer--;
      this._broadcast('game_tick', { timeRemaining: this.gameTimer });
      if (this.gameTimer <= 0) {
        this._handleTimeout();
      }
    }, 1000);
  }

  _handleTimeout() {
    // End game — find player with most kills, then fewest deaths
    const alive = this._alivePlayers();
    if (alive.length === 1) {
      this.endGame(alive[0].id);
    } else if (alive.length === 0) {
      this.endGame(null);
    } else {
      // Most kills wins
      alive.sort((a, b) => b.kills - a.kills);
      this.endGame(alive[0].id);
    }
  }

  endGame(winnerId) {
    if (this.phase === 'gameover') return;
    this.phase = 'gameover';
    this._clearAllTimers();

    const winner = winnerId ? this.players.get(winnerId) : null;
    const stats = [...this.players.values()].map(p => ({
      id: p.id,
      name: p.name,
      kills: p.kills,
      alive: p.alive,
    }));

    this._broadcast('game_over', {
      winnerId,
      winnerName: winner ? winner.name : null,
      stats,
    });
  }

  _checkWinCondition() {
    if (this.phase !== 'playing') return;
    const alive = this._alivePlayers();
    if (alive.length <= 1) {
      const winner = alive[0] || null;
      this.endGame(winner ? winner.id : null);
    }
  }

  // ─── Player actions ────────────────────────────────────────────────────────

  movePlayer(socketId, direction) {
    if (this.phase !== 'playing') return;
    const player = this.players.get(socketId);
    if (!player || !player.alive) return;

    let nx = player.x;
    let ny = player.y;
    switch (direction) {
      case 'up':    ny--; break;
      case 'down':  ny++; break;
      case 'left':  nx--; break;
      case 'right': nx++; break;
      default: return;
    }

    if (!this._isWalkable(nx, ny)) return;

    // Check for power-up collection
    for (const [puId, pu] of this.powerUps) {
      if (pu.x === nx && pu.y === ny) {
        this.collectPowerUp(socketId, puId);
        break;
      }
    }

    player.x = nx;
    player.y = ny;
    this._broadcast('player_moved', { playerId: socketId, x: nx, y: ny });
  }

  placeBomb(socketId) {
    if (this.phase !== 'playing') return;
    const player = this.players.get(socketId);
    if (!player || !player.alive) return;
    if (player.bombCount >= player.maxBombs) return;

    // Don't place if bomb already at this tile
    for (const b of this.bombs.values()) {
      if (b.x === player.x && b.y === player.y) return;
    }

    const bombId = uuidv4();
    const bomb = {
      id: bombId,
      ownerId: socketId,
      x: player.x,
      y: player.y,
      range: player.explosionRange,
      timer: BOMB_TIMER,
      remote: player.remoteBomb,
    };

    player.bombCount++;
    this.bombs.set(bombId, bomb);
    this._broadcast('bomb_placed', { bomb: { ...bomb } });

    if (!bomb.remote) {
      const handle = setTimeout(() => this.explodeBomb(bombId), BOMB_TIMER);
      this._bombTimeouts.set(bombId, handle);
    }
    return bomb;
  }

  detonateRemoteBombs(socketId) {
    if (this.phase !== 'playing') return;
    for (const [bombId, bomb] of this.bombs) {
      if (bomb.ownerId === socketId && bomb.remote) {
        // Clear any existing timer just in case
        const handle = this._bombTimeouts.get(bombId);
        if (handle) { clearTimeout(handle); this._bombTimeouts.delete(bombId); }
        this.explodeBomb(bombId);
      }
    }
  }

  /**
   * Explode a bomb. Chain reaction handled recursively.
   * @param {string} bombId
   * @param {Set} [visited] - already-exploded bomb ids (cycle prevention)
   */
  explodeBomb(bombId, visited = new Set()) {
    if (visited.has(bombId)) return;
    visited.add(bombId);

    const bomb = this.bombs.get(bombId);
    if (!bomb) return;

    // Cancel pending timer
    const handle = this._bombTimeouts.get(bombId);
    if (handle) { clearTimeout(handle); this._bombTimeouts.delete(bombId); }
    this.bombs.delete(bombId);

    const owner = this.players.get(bomb.ownerId);
    if (owner) owner.bombCount = Math.max(0, owner.bombCount - 1);

    const explosionTiles = [{ x: bomb.x, y: bomb.y }];
    const destroyedTiles = [];
    const powerUpsSpawned = [];
    const eliminatedPlayers = [];
    const chainBombs = [];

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
        if (tile === TILE_WALL) break; // indestructible: stop

        explosionTiles.push({ x: tx, y: ty });

        if (tile === TILE_DESTRUCTIBLE) {
          this.tiles[ty][tx] = TILE_EMPTY;
          destroyedTiles.push({ x: tx, y: ty });
          // Spawn powerup?
          if (Math.random() < POWERUP_SPAWN_CHANCE) {
            const pu = spawnPowerUp(tx, ty);
            this.powerUps.set(pu.id, pu);
            powerUpsSpawned.push({ id: pu.id, x: pu.x, y: pu.y, type: pu.type });
          }
          break; // stop after destructible
        }

        // Check for chain bombs
        for (const [bid, b] of this.bombs) {
          if (b.x === tx && b.y === ty && !visited.has(bid)) {
            chainBombs.push(bid);
          }
        }
      }
    }

    // Check explosion hits center tile too for players
    for (const tile of explosionTiles) {
      for (const [sid, player] of this.players) {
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
            this._broadcast('player_eliminated', { playerId: sid, killerId });
          }
        }
      }
    }

    this._broadcast('bomb_exploded', {
      bombId,
      explosionTiles,
      destroyedTiles,
      eliminatedPlayers,
      powerUpsSpawned,
    });

    // Chain explosions
    for (const bid of chainBombs) {
      this.explodeBomb(bid, visited);
    }

    this._checkWinCondition();
  }

  collectPowerUp(socketId, powerUpId) {
    const player = this.players.get(socketId);
    const pu = this.powerUps.get(powerUpId);
    if (!player || !pu || !player.alive) return;

    this.powerUps.delete(powerUpId);

    switch (pu.type) {
      case POWERUP_TYPES.EXTRA_BOMB:
        player.maxBombs = Math.min(player.maxBombs + 1, 8);
        break;
      case POWERUP_TYPES.BIGGER_EXPLOSION:
        player.explosionRange = Math.min(player.explosionRange + 1, 8);
        break;
      case POWERUP_TYPES.SPEED_BOOST:
        player.speed = Math.min(player.speed * 1.3, 3);
        break;
      case POWERUP_TYPES.SHIELD:
        player.shield = true;
        break;
      case POWERUP_TYPES.REMOTE_BOMB:
        player.remoteBomb = true;
        break;
    }

    this._broadcast('powerup_collected', {
      playerId: socketId,
      powerUpId,
      type: pu.type,
    });
  }

  // ─── State serialization ───────────────────────────────────────────────────

  getRoomState() {
    return {
      roomCode: this.roomId,
      phase: this.phase,
      players: [...this.players.values()].map(p => ({
        id: p.id,
        name: p.name,
        alive: p.alive,
      })),
      hostId: this.hostId,
      mapId: this.selectedMap.id,
      maxPlayers: 8,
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
      players: [...this.players.values()].map(p => ({ ...p })),
      bombs: [...this.bombs.values()].map(b => ({ ...b })),
      powerUps: [...this.powerUps.values()].map(pu => ({ ...pu })),
      timeRemaining: this.gameTimer,
      hostId: this.hostId,
    };
  }

  setPublicAutoStart(handle) {
    this._publicAutoStart = handle;
  }

  get playerCount() {
    return this.players.size;
  }
}

module.exports = { GameRoom };
