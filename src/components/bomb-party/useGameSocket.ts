import { useEffect, useRef, useState, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { getSocket, disconnectSocket } from './socketClient';
import { bombPartyAudio } from './soundEngine';
import { GameState, RoomState, ActiveExplosion, ExplosionTile, PlayerState, BombState, PowerUpState } from './types';

export type ConnectionStatus = 'connected' | 'disconnected' | 'reconnecting';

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
  error: string | null;
  connectionStatus: ConnectionStatus;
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
}

export function useGameSocket(): UseGameSocketReturn {
  const socketRef = useRef<Socket | null>(null);
  const currentRoomCodeRef = useRef<string | null>(null);
  const currentPlayerNameRef = useRef<string | null>(null);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [activeExplosions, setActiveExplosions] = useState<ActiveExplosion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [winnerName, setWinnerName] = useState<string | null>(null);

  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;

    if (socket.connected) {
      setConnectionStatus('connected');
      setMyId(socket.id ?? null);
    }

    const tryRejoin = () => {
      if (currentRoomCodeRef.current && currentPlayerNameRef.current) {
        socket.emit('join_room', {
          playerName: currentPlayerNameRef.current,
          roomCode: currentRoomCodeRef.current,
        });
      }
    };

    socket.on('connect', () => {
      setConnectionStatus('connected');
      setMyId(socket.id ?? null);
      setError(null);
      tryRejoin();
    });

    socket.on('disconnect', () => {
      setConnectionStatus('disconnected');
    });

    socket.on('reconnecting', () => {
      setConnectionStatus('reconnecting');
    });

    socket.on('reconnect', () => {
      setConnectionStatus('connected');
      setMyId(socket.id ?? null);
      tryRejoin();
    });

    socket.on('room_updated', (data: any) => {
      const normalized = normalizeRoomState(data);
      if (normalized) {
        setRoomState(normalized);
        if (normalized.roomCode) currentRoomCodeRef.current = normalized.roomCode;
      }
    });

    socket.on('room_created', (data: any) => {
      const normalized = normalizeRoomState(data);
      if (normalized) {
        setRoomState(normalized);
        if (normalized.roomCode) currentRoomCodeRef.current = normalized.roomCode;
      }
    });

    socket.on('room_joined', (data: any) => {
      const normalized = normalizeRoomState(data);
      if (normalized) {
        setRoomState(normalized);
        if (normalized.roomCode) currentRoomCodeRef.current = normalized.roomCode;
      }
    });

    socket.on('game_started', (data: any) => {
      setWinnerId(null);
      setWinnerName(null);
      setActiveExplosions([]);
      setError(null);
      setGameState(normalizeGameState(data));
      bombPartyAudio.startMusic();
    });

    socket.on('returned_to_lobby', (data: any) => {
      const normalized = normalizeRoomState(data);
      if (normalized) {
        setRoomState(normalized);
        if (normalized.roomCode) currentRoomCodeRef.current = normalized.roomCode;
      }
      setGameState(null);
      setWinnerId(null);
      setWinnerName(null);
      setActiveExplosions([]);
      setError(null);
    });

    socket.on('game_tick', (data: any) => {
      setGameState(prev => prev ? { ...prev, timeRemaining: data.timeRemaining } : prev);
    });

    socket.on('player_moved', (data: { playerId?: string; id?: string; x: number; y: number }) => {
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

    socket.on('bomb_placed', (data: { bomb: any }) => {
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

    socket.on('bomb_exploded', (data: {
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

    socket.on('powerup_collected', (data: { playerId: string; powerUpId: string; type?: string }) => {
      bombPartyAudio.playPowerUp();
      setGameState(prev => {
        if (!prev) return prev;
        const newPowerUps = { ...prev.powerUps };
        delete newPowerUps[data.powerUpId];
        return { ...prev, powerUps: newPowerUps };
      });
    });

    socket.on('player_eliminated', (data: { playerId: string; killerId?: string }) => {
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

    socket.on('game_over', (data: any) => {
      bombPartyAudio.stopMusic();
      setWinnerId(data.winnerId || null);
      setWinnerName(data.winnerName || null);
      if (data.stats || data.finalState) {
        setGameState(prev => prev ? { ...prev, phase: 'gameover' } : prev);
      }
    });

    socket.on('countdown', (data: { count: number }) => {
      bombPartyAudio.playCountdown(data.count);
      setGameState(prev => prev ? { ...prev, phase: 'countdown' } : prev);
    });

    socket.on('chat_message', (data: ChatMessage) => {
      setChatMessages(prev => [...prev, data]);
    });

    socket.on('error', (data: { message: string }) => {
      setError(data.message);
    });

    return () => {
      bombPartyAudio.stopMusic();
      socket.removeAllListeners();
      disconnectSocket();
    };
  }, []);

  // Sync / re-assert room presence when returning to tab
  useEffect(() => {
    const handleVisibility = () => {
      if (!document.hidden && socketRef.current) {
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
    currentPlayerNameRef.current = playerName;
    socketRef.current?.emit('create_room', { playerName, isPrivate });
  }, []);

  const joinRoom = useCallback((playerName: string, roomCode: string) => {
    currentPlayerNameRef.current = playerName;
    currentRoomCodeRef.current = roomCode.toUpperCase();
    socketRef.current?.emit('join_room', { playerName, roomCode });
  }, []);

  const joinPublic = useCallback((playerName: string) => {
    currentPlayerNameRef.current = playerName;
    socketRef.current?.emit('join_public', { playerName });
  }, []);

  const startGame = useCallback((roomCode: string) => {
    socketRef.current?.emit('start_game', { roomCode });
  }, []);

  const sendMove = useCallback((direction: 'up' | 'down' | 'left' | 'right', roomCode: string) => {
    socketRef.current?.emit('player_move', { direction, roomCode });
  }, []);

  const placeBomb = useCallback((roomCode: string) => {
    socketRef.current?.emit('place_bomb', { roomCode });
  }, []);

  const detonateBombs = useCallback((roomCode: string) => {
    socketRef.current?.emit('detonate_bombs', { roomCode });
  }, []);

  const collectPowerUp = useCallback((roomCode: string, powerUpId: string) => {
    socketRef.current?.emit('collect_powerup', { roomCode, powerUpId });
  }, []);

  const sendChat = useCallback((roomCode: string, text: string) => {
    socketRef.current?.emit('chat_message', { roomCode, message: text });
  }, []);

  const changeMap = useCallback((mapId: string) => {
    socketRef.current?.emit('change_map', { mapId });
  }, []);

  const playAgain = useCallback((roomCode: string) => {
    setGameState(null);
    setWinnerId(null);
    setWinnerName(null);
    setActiveExplosions([]);
    setError(null);
    socketRef.current?.emit('play_again', { roomCode });
  }, []);

  const leaveRoom = useCallback((roomCode?: string) => {
    const code = roomCode || currentRoomCodeRef.current;
    if (code) {
      socketRef.current?.emit('leave_room', { roomCode: code });
    }
    currentRoomCodeRef.current = null;
    bombPartyAudio.stopMusic();
    setRoomState(null);
    setGameState(null);
    setWinnerId(null);
    setWinnerName(null);
    setActiveExplosions([]);
    setChatMessages([]);
    setError(null);
  }, []);

  return {
    socket: socketRef.current,
    roomState,
    gameState,
    myId,
    activeExplosions,
    error,
    connectionStatus,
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
  };
}
