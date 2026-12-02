'use strict';

const { GameRoom } = require('./GameRoom');

const PUBLIC_AUTO_START_DELAY = 10000; // 10s after 2nd player joins
const MAX_PLAYERS_PER_ROOM = 8;

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

class GameManager {
  /**
   * @param {import('socket.io').Server} io
   */
  constructor(io) {
    this.io = io;
    this.rooms = new Map();       // roomCode → GameRoom
    this.publicQueue = new Set(); // socketIds in public queue
    this.publicRoom = null;       // current open public room code

    // Map from socketId → roomCode for quick lookup
    this._socketRoom = new Map();
    this._socketName = new Map();
  }

  generateRoomCode() {
    let code;
    do { code = generateRoomCode(); } while (this.rooms.has(code));
    return code;
  }

  _makeRoom(isPrivate) {
    const code = this.generateRoomCode();
    const room = new GameRoom(code, isPrivate, this.io);
    this.rooms.set(code, room);
    return room;
  }

  createRoom(socketId, playerName, isPrivate = true) {
    const room = this._makeRoom(isPrivate);
    this._socketName.set(socketId, playerName);
    room.addPlayer(socketId, playerName);
    this._socketRoom.set(socketId, room.roomId);
    return room;
  }

  joinRoom(socketId, playerName, roomCode) {
    const code = roomCode.toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { error: 'Room not found.' };

    // Check for reconnect first (allowed even if game is in progress)
    const existingPlayer = room.findPlayerByName ? room.findPlayerByName(playerName) : null;
    if (existingPlayer) {
      const reconnected = room.reconnectPlayer(socketId, playerName);
      if (reconnected) {
        this._socketName.set(socketId, playerName);
        this._socketRoom.set(socketId, room.roomId);
        return { room };
      }
    }

    if (room.phase !== 'lobby') return { error: 'Game already in progress.' };
    if (room.playerCount >= MAX_PLAYERS_PER_ROOM) return { error: 'Room is full.' };

    this._socketName.set(socketId, playerName);
    room.addPlayer(socketId, playerName);
    this._socketRoom.set(socketId, room.roomId);
    return { room };
  }

  joinPublicMatch(socketId, playerName) {
    this._socketName.set(socketId, playerName);

    // Try to join existing public room
    if (this.publicRoom) {
      const room = this.rooms.get(this.publicRoom);
      if (room && room.phase === 'lobby' && room.playerCount < MAX_PLAYERS_PER_ROOM) {
        const reconnected = room.reconnectPlayer(socketId, playerName);
        if (!reconnected) room.addPlayer(socketId, playerName);
        this._socketRoom.set(socketId, room.roomId);

        // Schedule auto-start if 2+ players
        if (room.playerCount >= 2 && !room._publicAutoStart) {
          const handle = setTimeout(() => {
            if (room.phase === 'lobby' && room.playerCount >= 2) {
              room.startCountdown();
              this.publicRoom = null;
            }
          }, PUBLIC_AUTO_START_DELAY);
          room.setPublicAutoStart(handle);
        }

        // If full, start immediately
        if (room.playerCount >= MAX_PLAYERS_PER_ROOM) {
          this.publicRoom = null;
          room.startCountdown();
        }

        return { room };
      }
    }

    // Create new public room
    const room = this._makeRoom(false);
    this.publicRoom = room.roomId;
    room.addPlayer(socketId, playerName);
    this._socketRoom.set(socketId, room.roomId);
    return { room };
  }

  handleDisconnect(socketId, immediate = false) {
    const roomCode = this._socketRoom.get(socketId);
    this._socketRoom.delete(socketId);
    this._socketName.delete(socketId);

    if (roomCode) {
      const room = this.rooms.get(roomCode);
      if (room) {
        room.removePlayer(socketId, immediate);
        const hasTimeouts = room._disconnectTimeouts && room._disconnectTimeouts.size > 0;
        if (room.playerCount === 0 && !hasTimeouts) {
          this.rooms.delete(roomCode);
          if (this.publicRoom === roomCode) this.publicRoom = null;
        }
      }
    }

    this.publicQueue.delete(socketId);
  }

  getRoomForSocket(socketId) {
    const code = this._socketRoom.get(socketId);
    return code ? this.rooms.get(code) : null;
  }

  /**
   * Bind all socket event handlers for a new connection.
   * @param {import('socket.io').Socket} socket
   */
  setupSocketHandlers(socket) {
    const mgr = this;

    socket.on('create_room', ({ playerName, isPrivate } = {}) => {
      if (!playerName || typeof playerName !== 'string') {
        return socket.emit('error', { message: 'Invalid player name.' });
      }
      const name = playerName.trim().slice(0, 20);
      const room = mgr.createRoom(socket.id, name, isPrivate !== false);
      socket.emit('room_created', {
        roomCode: room.roomId,
        roomState: room.getRoomState(),
      });
    });

    socket.on('join_room', ({ playerName, roomCode } = {}) => {
      if (!playerName || !roomCode) {
        return socket.emit('error', { message: 'Missing playerName or roomCode.' });
      }
      const name = playerName.trim().slice(0, 20);
      const result = mgr.joinRoom(socket.id, name, roomCode);
      if (result.error) {
        return socket.emit('error', { message: result.error });
      }
      socket.emit('room_joined', { roomState: result.room.getRoomState() });
    });

    socket.on('join_public', ({ playerName } = {}) => {
      if (!playerName) {
        return socket.emit('error', { message: 'Missing playerName.' });
      }
      const name = playerName.trim().slice(0, 20);
      const result = mgr.joinPublicMatch(socket.id, name);
      socket.emit('room_joined', { roomState: result.room.getRoomState() });
    });

    socket.on('start_game', ({ roomCode } = {}) => {
      const code = (roomCode || '').toUpperCase();
      const room = mgr.rooms.get(code);
      if (!room) return socket.emit('error', { message: 'Room not found.' });
      if (room.hostId !== socket.id) return socket.emit('error', { message: 'Only the host can start the game.' });
      if (room.phase !== 'lobby') return socket.emit('error', { message: 'Game already started.' });
      if (room.playerCount < 1) return socket.emit('error', { message: 'Need at least 1 player.' });
      room.startCountdown();
    });

    socket.on('player_move', ({ roomCode, direction } = {}) => {
      const code = (roomCode || '').toUpperCase();
      const room = mgr.rooms.get(code);
      if (!room) return;
      room.movePlayer(socket.id, direction);
    });

    socket.on('place_bomb', ({ roomCode } = {}) => {
      const code = (roomCode || '').toUpperCase();
      const room = mgr.rooms.get(code);
      if (!room) return;
      room.placeBomb(socket.id);
    });

    socket.on('detonate_bombs', ({ roomCode } = {}) => {
      const code = (roomCode || '').toUpperCase();
      const room = mgr.rooms.get(code);
      if (!room) return;
      room.detonateRemoteBombs(socket.id);
    });

    socket.on('collect_powerup', ({ roomCode, powerUpId } = {}) => {
      const code = (roomCode || '').toUpperCase();
      const room = mgr.rooms.get(code);
      if (!room) return;
      room.collectPowerUp(socket.id, powerUpId);
    });

    socket.on('chat_message', ({ roomCode, message } = {}) => {
      const code = (roomCode || '').toUpperCase();
      const room = mgr.rooms.get(code);
      if (!room) return;
      const player = room.players.get(socket.id);
      if (!player) return;
      const sanitized = String(message).trim().slice(0, 200);
      if (!sanitized) return;
      mgr.io.to(room.roomId).emit('chat_message', {
        playerName: player.name,
        playerId: socket.id,
        message: sanitized,
        timestamp: Date.now(),
      });
    });

    socket.on('play_again', ({ roomCode } = {}) => {
      const code = (roomCode || '').toUpperCase();
      const room = mgr.rooms.get(code) || mgr.getRoomForSocket(socket.id);
      if (!room) return socket.emit('error', { message: 'Room not found.' });
      const roomState = room.returnToLobby();
      socket.emit('returned_to_lobby', { roomState });
    });

    socket.on('leave_room', ({ roomCode } = {}) => {
      const code = (roomCode || '').toUpperCase();
      const room = mgr.rooms.get(code) || mgr.getRoomForSocket(socket.id);
      if (room) {
        socket.leave(room.roomId);
      }
      mgr.handleDisconnect(socket.id, true);
    });

    socket.on('disconnect', () => {
      mgr.handleDisconnect(socket.id, false);
    });
  }
}

module.exports = { GameManager };
