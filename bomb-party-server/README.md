# 💣 BOMB PARTY - Backend Server

Server-authoritative, real-time online multiplayer game server powered by **Node.js**, **Express**, and **Socket.IO**.

---

## 🚀 Quick Start (Local Development)

### 1. Install Dependencies
```bash
cd bomb-party-server
npm install
```

### 2. Start the Server
```bash
# Production mode (Port 3001)
npm start

# Development mode with hot-reloading (requires nodemon)
npm run dev
```

The server will start on `http://localhost:3001`.
- **Health Check**: `GET http://localhost:3001/health`
- **Active Rooms**: `GET http://localhost:3001/rooms`

---

## 🌐 Playing Over Local Wi-Fi / LAN

If playing with friends on the same Wi-Fi network:
1. Find your computer's local IP address (e.g. `192.168.1.216`).
2. Run backend: `PORT=3001 npm start`
3. In the React frontend, set the server URL in `.env`:
   ```bash
   REACT_APP_BOMB_SERVER_URL=http://192.168.1.216:3001
   ```
4. Start frontend: `npm start`
5. Friends on your Wi-Fi open `http://192.168.1.216:3000/bomb-party` and join your 6-character room code!

---

## ☁️ Deploying Online

### Option A: Render.com (Recommended Free/Low Cost)
1. Push your repository to GitHub.
2. In Render dashboard, click **New Web Service**.
3. Choose your repository and set:
   - **Root Directory**: `bomb-party-server`
   - **Environment**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
   - **Environment Variables**:
     - `PORT`: `3001` (or Render will assign one automatically via `process.env.PORT`)
     - `CLIENT_ORIGIN`: Your frontend URL (e.g., `https://your-app.netlify.app` or `*`)
4. Copy the assigned URL (e.g., `https://bomb-party-api.onrender.com`).
5. In your frontend host (Vercel/Netlify), set environment variable:
   ```bash
   REACT_APP_BOMB_SERVER_URL=https://bomb-party-api.onrender.com
   ```

### Option B: Railway.app
```bash
cd bomb-party-server
railway up
```
Railway will detect Node.js and deploy the service, providing a public HTTPS/WSS endpoint.

### Option C: Fly.io
```bash
cd bomb-party-server
fly launch
fly deploy
```

---

## 📡 Socket.IO Architecture & Protocol

All game logic (movement collision, bomb timers, block destruction, player eliminations, and power-ups) is **strictly server-authoritative** to prevent cheating and state desynchronization.

### Client to Server Events:
- `create_room` (`{ playerName, isPrivate }`): Creates room, returns 6-character room code.
- `join_room` (`{ playerName, roomCode }`): Joins existing lobby.
- `join_public` (`{ playerName }`): Auto-matches into public matchmaking queue.
- `start_game` (`{ roomCode }`): (Host only) starts 3-second countdown and launches game.
- `player_move` (`{ roomCode, direction }`): Sends desired move (`up`, `down`, `left`, `right`). Server validates collision against walls/bombs and broadcasts `player_moved`.
- `place_bomb` (`{ roomCode }`): Places bomb on current player grid cell.
- `detonate_bombs` (`{ roomCode }`): Remote trigger if player has acquired the Remote Bomb power-up.
- `chat_message` (`{ roomCode, message }`): Sends lobby text chat.

### Server Broadcasts:
- `room_updated`: Lobby participant updates and readiness.
- `countdown`: `3`, `2`, `1` countdown ticks before round starts.
- `game_started`: Full initial game state (map grid, players, spawn positions).
- `player_moved`: Validated grid coordinate changes.
- `bomb_placed`: New active bomb with 2000ms timer.
- `bomb_exploded`: Explosion tiles array, destroyed blocks, eliminated players, and spawned power-ups.
- `powerup_collected`: Power-up application to player stats.
- `player_eliminated`: Death notification.
- `game_over`: Winner announcement and final statistics.
- `game_tick`: Synchronized match countdown timer.
