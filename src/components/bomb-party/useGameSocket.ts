import { useEffect, useRef, useState, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { getSocket, disconnectSocket, forceReconnect, hasDedicatedServer } from './socketClient';
import { BombPartyP2PClient } from './p2pEngine';
import { bombPartyAudio } from './soundEngine';
import { GameState, RoomState, ActiveExplosion, ExplosionTile, PlayerState, BombState, PowerUpState } from './types';

export type ConnectionStatus = 'connected' | 'disconnected' | 'reconnecting';
export type TransportMode = 'server' | 'p2p';

export interface ChatMessage {
  playerId: string;
  playerName: string;
  message: string;
  timestamp: number;
}

// Backend sends arrays; we normalize to Records for the canvas
function normalizePlayers(arr: any[]): Record<string, PlayerState> {
  const result: Record<string, PlayerState> = {};
  if (!Array.isArray(arr)) return arr || {};
  arr.forEach(p => { result[p.id] = p; });
  return result;
}

function normalizeBombs(arr: any[]): Record<string, BombState> {
  const result: Record<string, BombState> = {};
  if (!Array.isArray(arr)) return arr || {};
  arr.forEach(b => { result[b.id] = b; });
  return result;
}

function normalizePowerUps(arr: any[]): Record<string, PowerUpState> {
  const result: Record<string, PowerUpState> = {};
  if (!Array.isArray(arr)) return arr || {};
  arr.forEach(pu => { result[pu.id] = pu; });
  return result;
}

function normalizeRoomState(data: any): RoomState | null {
  if (!data) return null;
  const raw = data.roomState || data;
  return {
    roomCode: raw.roomCode || '',
    phase: raw.phase || 'lobby',
    players: Array.isArray(raw.players) ? raw.players : [],
    hostId: raw.hostId || '',
    mapId: raw.mapId || 'map1',
    maxPlayers: raw.maxPlayers || 8,
    isPrivate: Boolean(raw.isPrivate),
  };
}

function normalizeGameState(raw: any): GameState {
  const state = raw?.gameState || raw || {};
  return {
    phase: state.phase,
    players: normalizePlayers(state.players),
    bombs: normalizeBombs(state.bombs),
    powerUps: normalizePowerUps(state.powerUps),
    tiles: state.map?.tiles || state.tiles || [],
    timeRemaining: state.timeRemaining ?? 120,
    mapId: state.map?.id || state.mapId || '',
    mapName: state.map?.name || state.mapName || '',
  };
}

interface UseGameSocketReturn {
  socket: Socket | null;
  roomState: RoomState | null;
  gameState: GameState | null;
  myId: string | null;
  activeExplosions: ActiveExplosion[];
  countdown: number | null;
  error: string | null;
  connectionStatus: ConnectionStatus;
  transportMode: TransportMode;
  chatMessages: ChatMessage[];
  winnerId: string | null;
  winnerName: string | null;
  createRoom: (playerName: string, isPrivate?: boolean) => void;
  joinRoom: (playerName: string, roomCode: string) => void;
  joinPublic: (playerName: string) => void;
  startGame: (roomCode: string) => void;
  sendMove: (direction: 'up' | 'down' | 'left' | 'right', roomCode: string) => void;
  placeBomb: (roomCode: string) => void;
  detonateBombs: (roomCode: string) => void;
  collectPowerUp: (roomCode: string, powerUpId: string) => void;
  sendChat: (roomCode: string, text: string) => void;
  changeMap: (mapId: string) => void;
  playAgain: (roomCode: string) => void;
  leaveRoom: (roomCode?: string) => void;
  reconnect: () => void;
  clearError: () => void;
}

export function useGameSocket(): UseGameSocketReturn {
  const socketRef = useRef<Socket | null>(null);
  const p2pRef = useRef<BombPartyP2PClient | null>(null);
  const activeTransportRef = useRef<TransportMode>(hasDedicatedServer() ? 'server' : 'p2p');
  const currentRoomCodeRef = useRef<string | null>(null);
  const currentPlayerNameRef = useRef<string | null>(null);
  const inRoomRef = useRef<boolean>(false);

  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [activeExplosions, setActiveExplosions] = useState<ActiveExplosion[]>([]);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('reconnecting');
  const [transportMode, setTransportMode] = useState<TransportMode>(activeTransportRef.current);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [winnerName, setWinnerName] = useState<string | null>(null);

  useEffect(() => {
    inRoomRef.current = Boolean(roomState);
  }, [roomState]);

  useEffect(() => {
    const countdownTimers: ReturnType<typeof setTimeout>[] = [];

    const bindGameEvents = (source: { on: (ev: string, cb: (data: any) => void) => any }) => {
      source.on('room_updated', (data: any) => {
        const normalized = normalizeRoomState(data);
        if (normalized) {
          setRoomState(normalized);
          if (normalized.roomCode) currentRoomCodeRef.current = normalized.roomCode;
        }
      });

      source.on('room_created', (data: any) => {
        const normalized = normalizeRoomState(data);
        if (normalized) {
          setRoomState(normalized);
          if (normalized.roomCode) currentRoomCodeRef.current = normalized.roomCode;
        }
      });

      source.on('room_joined', (data: any) => {
        const normalized = normalizeRoomState(data);
        if (normalized) {
          setRoomState(normalized);
          if (normalized.roomCode) currentRoomCodeRef.current = normalized.roomCode;
        }
      });

      source.on('returned_to_lobby', (data: any) => {
        const normalized = normalizeRoomState(data);
        if (normalized) {
          setRoomState(normalized);
          if (normalized.roomCode) currentRoomCodeRef.current = normalized.roomCode;
        }
        setGameState(null);
        setWinnerId(null);
        setWinnerName(null);
        setActiveExplosions([]);
        setCountdown(null);
        setError(null);
      });

      source.on('game_started', (data: any) => {
        setWinnerId(null);
        setWinnerName(null);
        setActiveExplosions([]);
        setCountdown(null);
        setError(null);
        setGameState(normalizeGameState(data));
        bombPartyAudio.startMusic();
      });

      source.on('game_tick', (data: any) => {
        setGameState(prev => prev ? { ...prev, timeRemaining: data.timeRemaining } : prev);
      });

      source.on('player_moved', (data: { playerId?: string; id?: string; x: number; y: number }) => {
        const id = data.playerId || data.id;
        if (!id) return;
        setGameState(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            players: {
              ...prev.players,
              [id]: {
                ...prev.players[id],
                x: data.x,
                y: data.y,
              },
            },
          };
        });
      });

      source.on('bomb_placed', (data: { bomb: any }) => {
        bombPartyAudio.playBombPlaced();
        const bomb = data.bomb;
        setGameState(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            bombs: {
              ...prev.bombs,
              [bomb.id]: bomb,
            },
          };
        });
      });

      source.on('bomb_exploded', (data: {
        bombId: string;
        explosionTiles?: ExplosionTile[];
        tiles?: ExplosionTile[];
        destroyedTiles: Array<{ x: number; y: number }>;
        eliminatedPlayers: string[];
        powerUpsSpawned?: any[];
      }) => {
        bombPartyAudio.playExplosion();
        const tiles = data.explosionTiles || data.tiles || [];
        const explosion: ActiveExplosion = {
          id: data.bombId,
          tiles,
          startTime: Date.now(),
        };
        setActiveExplosions(prev => [...prev, explosion]);

        setTimeout(() => {
          setActiveExplosions(prev => prev.filter(e => e.id !== data.bombId));
        }, 600);

        setGameState(prev => {
          if (!prev) return prev;
          const newBombs = { ...prev.bombs };
          delete newBombs[data.bombId];

          const newTiles = prev.tiles.map(row => [...row]);
          (data.destroyedTiles || []).forEach(({ x, y }) => {
            if (newTiles[y]?.[x] !== undefined) newTiles[y][x] = 0;
          });

          const newPlayers = { ...prev.players };
          (data.eliminatedPlayers || []).forEach(pid => {
            if (newPlayers[pid]) newPlayers[pid] = { ...newPlayers[pid], alive: false };
          });

          const newPowerUps = { ...prev.powerUps };
          (data.powerUpsSpawned || []).forEach((pu: any) => {
            newPowerUps[pu.id] = pu;
          });

          return { ...prev, bombs: newBombs, tiles: newTiles, players: newPlayers, powerUps: newPowerUps };
        });
      });

      source.on('powerup_collected', (data: { playerId: string; powerUpId: string; type?: string }) => {
        bombPartyAudio.playPowerUp();
        setGameState(prev => {
          if (!prev) return prev;
          const newPowerUps = { ...prev.powerUps };
          delete newPowerUps[data.powerUpId];
          return { ...prev, powerUps: newPowerUps };
        });
      });

      source.on('player_eliminated', (data: { playerId: string; killerId?: string }) => {
        bombPartyAudio.playElimination();
        setGameState(prev => {
          if (!prev) return prev;
          const newPlayers = { ...prev.players };
          if (newPlayers[data.playerId]) {
            newPlayers[data.playerId] = { ...newPlayers[data.playerId], alive: false };
          }
          if (data.killerId && newPlayers[data.killerId]) {
            newPlayers[data.killerId] = { ...newPlayers[data.killerId], kills: (newPlayers[data.killerId].kills || 0) + 1 };
          }
          return { ...prev, players: newPlayers };
        });
      });

      source.on('game_over', (data: any) => {
        bombPartyAudio.stopMusic();
        setWinnerId(data.winnerId || null);
        setWinnerName(data.winnerName || null);
        if (data.stats || data.finalState) {
          setGameState(prev => prev ? { ...prev, phase: 'gameover' } : prev);
        }
      });

      source.on('countdown', (data: { count: number }) => {
        bombPartyAudio.playCountdown(data.count);
        setCountdown(data.count);
        if (data.count === 0) {
          countdownTimers.push(setTimeout(() => setCountdown(null), 500));
        }
        setGameState(prev => prev ? { ...prev, phase: 'countdown' } : prev);
      });

      source.on('chat_message', (data: ChatMessage) => {
        setChatMessages(prev => [...prev, data]);
      });

      source.on('error', (data: { message: string }) => {
        setError(data.message);
      });
    };

    const activateP2P = () => {
      if (!p2pRef.current) {
        const p2p = new BombPartyP2PClient();
        p2pRef.current = p2p;
        bindGameEvents(p2p);
      }
      activeTransportRef.current = 'p2p';
      setTransportMode('p2p');
      setConnectionStatus('connected');
      setMyId(p2pRef.current.clientId);
      setError(null);
    };

    // Published static sites (no dedicated server URL) immediately activate serverless P2P
    if (!hasDedicatedServer()) {
      activateP2P();
      return () => {
        countdownTimers.forEach(clearTimeout);
        bombPartyAudio.stopMusic();
        p2pRef.current?.destroy();
        p2pRef.current = null;
      };
    }

    // Local / custom server: try Socket.IO first, auto-fallback to P2P if no local server is running
    const socket = getSocket();
    socketRef.current = socket;

    const tryRejoinServer = () => {
      if (activeTransportRef.current === 'server' && currentRoomCodeRef.current && currentPlayerNameRef.current) {
        socket.emit('join_room', {
          playerName: currentPlayerNameRef.current,
          roomCode: currentRoomCodeRef.current,
        });
      }
    };

    if (socket.connected) {
      activeTransportRef.current = 'server';
      setTransportMode('server');
      setConnectionStatus('connected');
      setMyId(socket.id ?? null);
    }

    const fallbackTimer = setTimeout(() => {
      if (!socket.connected && !inRoomRef.current) {
        activateP2P();
      }
    }, 1500);

    socket.on('connect', () => {
      clearTimeout(fallbackTimer);
      // Only switch back to dedicated server if user isn't currently inside a P2P room
      if (!inRoomRef.current || activeTransportRef.current === 'server') {
        activeTransportRef.current = 'server';
        setTransportMode('server');
        setConnectionStatus('connected');
        setMyId(socket.id ?? null);
        setError(null);
        tryRejoinServer();
      }
    });

    const onReconnectAttempt = () => {
      if (activeTransportRef.current === 'server') {
        setConnectionStatus('reconnecting');
      }
    };

    const onReconnectSuccess = () => {
      if (!inRoomRef.current || activeTransportRef.current === 'server') {
        activeTransportRef.current = 'server';
        setTransportMode('server');
        setConnectionStatus('connected');
        setMyId(socket.id ?? null);
        setError(null);
        tryRejoinServer();
      }
    };

    socket.on('disconnect', () => {
      if (activeTransportRef.current === 'server') {
        setConnectionStatus('disconnected');
      }
    });

    socket.io.on('reconnect_attempt', onReconnectAttempt);
    socket.io.on('reconnect', onReconnectSuccess);

    // Gate server events so they only fire when server transport is active
    const serverSource = {
      on: (ev: string, cb: (data: any) => void) =>
        socket.on(ev, (data: any) => {
          if (activeTransportRef.current === 'server') cb(data);
        }),
    };
    bindGameEvents(serverSource);

    return () => {
      clearTimeout(fallbackTimer);
      countdownTimers.forEach(clearTimeout);
      bombPartyAudio.stopMusic();
      socket.io.off('reconnect_attempt', onReconnectAttempt);
      socket.io.off('reconnect', onReconnectSuccess);
      socket.removeAllListeners();
      disconnectSocket();
      p2pRef.current?.destroy();
      p2pRef.current = null;
    };
  }, []);

  // Sync / re-assert room presence when returning to tab
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) return;
      if (activeTransportRef.current === 'p2p') {
        if (currentRoomCodeRef.current && currentPlayerNameRef.current) {
          p2pRef.current?.joinRoom(currentPlayerNameRef.current, currentRoomCodeRef.current);
        }
        return;
      }
      if (socketRef.current) {
        if (!socketRef.current.connected) {
          socketRef.current.connect();
        } else if (currentRoomCodeRef.current && currentPlayerNameRef.current) {
          socketRef.current.emit('join_room', {
            playerName: currentPlayerNameRef.current,
            roomCode: currentRoomCodeRef.current,
          });
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const createRoom = useCallback((playerName: string, isPrivate = true) => {
    setError(null);
    currentPlayerNameRef.current = playerName;
    if (activeTransportRef.current === 'p2p') {
      p2pRef.current?.createRoom(playerName, isPrivate);
    } else {
      socketRef.current?.emit('create_room', { playerName, isPrivate });
    }
  }, []);

  const joinRoom = useCallback((playerName: string, roomCode: string) => {
    setError(null);
    currentPlayerNameRef.current = playerName;
    currentRoomCodeRef.current = roomCode.toUpperCase();
    if (activeTransportRef.current === 'p2p') {
      p2pRef.current?.joinRoom(playerName, roomCode);
    } else {
      socketRef.current?.emit('join_room', { playerName, roomCode });
    }
  }, []);

  const joinPublic = useCallback((playerName: string) => {
    setError(null);
    currentPlayerNameRef.current = playerName;
    if (activeTransportRef.current === 'p2p') {
      p2pRef.current?.joinPublic(playerName);
    } else {
      socketRef.current?.emit('join_public', { playerName });
    }
  }, []);

  const startGame = useCallback((roomCode: string) => {
    if (activeTransportRef.current === 'p2p') {
      p2pRef.current?.sendAction('start_game', { roomCode });
    } else {
      socketRef.current?.emit('start_game', { roomCode });
    }
  }, []);

  const sendMove = useCallback((direction: 'up' | 'down' | 'left' | 'right', roomCode: string) => {
    if (activeTransportRef.current === 'p2p') {
      p2pRef.current?.sendAction('player_move', { direction, roomCode });
    } else {
      socketRef.current?.emit('player_move', { direction, roomCode });
    }
  }, []);

  const placeBomb = useCallback((roomCode: string) => {
    if (activeTransportRef.current === 'p2p') {
      p2pRef.current?.sendAction('place_bomb', { roomCode });
    } else {
      socketRef.current?.emit('place_bomb', { roomCode });
    }
  }, []);

  const detonateBombs = useCallback((roomCode: string) => {
    if (activeTransportRef.current === 'p2p') {
      p2pRef.current?.sendAction('detonate_bombs', { roomCode });
    } else {
      socketRef.current?.emit('detonate_bombs', { roomCode });
    }
  }, []);

  const collectPowerUp = useCallback((roomCode: string, powerUpId: string) => {
    if (activeTransportRef.current === 'p2p') {
      p2pRef.current?.sendAction('collect_powerup', { roomCode, powerUpId });
    } else {
      socketRef.current?.emit('collect_powerup', { roomCode, powerUpId });
    }
  }, []);

  const sendChat = useCallback((roomCode: string, text: string) => {
    if (activeTransportRef.current === 'p2p') {
      p2pRef.current?.sendAction('chat_message', { roomCode, message: text });
    } else {
      socketRef.current?.emit('chat_message', { roomCode, message: text });
    }
  }, []);

  const changeMap = useCallback((mapId: string) => {
    if (activeTransportRef.current === 'p2p') {
      p2pRef.current?.sendAction('change_map', { mapId });
    } else {
      socketRef.current?.emit('change_map', { mapId });
    }
  }, []);

  const playAgain = useCallback((roomCode: string) => {
    setGameState(null);
    setWinnerId(null);
    setWinnerName(null);
    setActiveExplosions([]);
    setCountdown(null);
    setError(null);
    if (activeTransportRef.current === 'p2p') {
      p2pRef.current?.sendAction('play_again', { roomCode });
    } else {
      socketRef.current?.emit('play_again', { roomCode });
    }
  }, []);

  const leaveRoom = useCallback((roomCode?: string) => {
    const code = roomCode || currentRoomCodeRef.current;
    if (code) {
      if (activeTransportRef.current === 'p2p') {
        p2pRef.current?.sendAction('leave_room', { roomCode: code });
      } else {
        socketRef.current?.emit('leave_room', { roomCode: code });
      }
    }
    currentRoomCodeRef.current = null;
    bombPartyAudio.stopMusic();
    setRoomState(null);
    setGameState(null);
    setWinnerId(null);
    setWinnerName(null);
    setActiveExplosions([]);
    setCountdown(null);
    setChatMessages([]);
    setError(null);
  }, []);

  const reconnect = useCallback(() => {
    setConnectionStatus('reconnecting');
    if (hasDedicatedServer()) {
      forceReconnect();
    } else if (p2pRef.current) {
      activeTransportRef.current = 'p2p';
      setTransportMode('p2p');
      setConnectionStatus('connected');
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    socket: socketRef.current,
    roomState,
    gameState,
    myId,
    activeExplosions,
    countdown,
    error,
    connectionStatus,
    transportMode,
    chatMessages,
    winnerId,
    winnerName,
    createRoom,
    joinRoom,
    joinPublic,
    startGame,
    sendMove,
    placeBomb,
    detonateBombs,
    collectPowerUp,
    sendChat,
    changeMap,
    playAgain,
    leaveRoom,
    reconnect,
    clearError,
  };
}
