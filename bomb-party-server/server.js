'use strict';

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { GameManager } = require('./game/GameManager');

const PORT = process.env.PORT || 3001;

// ─── Express app ─────────────────────────────────────────────────────────────
const app = express();

app.use(cors({
  origin: process.env.CLIENT_ORIGIN || '*',
  methods: ['GET', 'POST'],
}));

app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

app.get('/rooms', (_req, res) => {
  // Returns count of active rooms for diagnostics
  const rooms = gameManager
    ? [...gameManager.rooms.entries()].map(([code, room]) => ({
        code,
        phase: room.phase,
        players: room.playerCount,
        isPrivate: room.isPrivate,
      }))
    : [];
  res.json({ count: rooms.length, rooms });
});

// ─── HTTP + Socket.IO server ─────────────────────────────────────────────────
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_ORIGIN || '*',
    methods: ['GET', 'POST'],
  },
  pingTimeout: 30000,
  pingInterval: 10000,
});

// ─── Game Manager ─────────────────────────────────────────────────────────────
let gameManager;

io.on('connection', (socket) => {
  console.log(`[+] Socket connected: ${socket.id}`);
  gameManager.setupSocketHandlers(socket);

  socket.on('disconnect', (reason) => {
    console.log(`[-] Socket disconnected: ${socket.id} (${reason})`);
  });
});

// ─── Start ────────────────────────────────────────────────────────────────────
server.listen(PORT, () => {
  gameManager = new GameManager(io);
  console.log(`🎮 Bomb Party server running on http://localhost:${PORT}`);
  console.log(`   Health check: GET http://localhost:${PORT}/health`);
});

server.on('error', (err) => {
  console.error('Server error:', err);
  process.exit(1);
});
