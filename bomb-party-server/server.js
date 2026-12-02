'use strict';

const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { Server } = require('socket.io');
const cors = require('cors');
const { GameManager } = require('./game/GameManager');

const PORT = process.env.PORT || 3001;
const BUILD_DIR = path.join(__dirname, '..', 'build');

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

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

app.get('/network-info', (_req, res) => {
  res.json({
    lanIp: getLanIp(),
    port: PORT,
  });
});

// Serve production React app on the same origin when built (enables single-URL online invites/tunnels)
if (fs.existsSync(path.join(BUILD_DIR, 'index.html'))) {
  app.use(express.static(BUILD_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/socket.io') || req.path === '/health' || req.path === '/rooms' || req.path === '/network-info') {
      return next();
    }
    res.sendFile(path.join(BUILD_DIR, 'index.html'));
  });
}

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
