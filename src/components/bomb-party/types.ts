export type Phase = 'lobby' | 'countdown' | 'playing' | 'gameover';

export interface PlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  alive: boolean;
  kills: number;
  maxBombs: number;
  bombCount: number;
  explosionRange: number;
  speed: number;
  shield: boolean;
  remoteBomb: boolean;
  color: string;
}

export interface BombState {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  range: number;
  remote: boolean;
  placedAt: number;
}

export interface PowerUpState {
  id: string;
  x: number;
  y: number;
  type: 'extra_bomb' | 'bigger_explosion' | 'speed_boost' | 'shield' | 'remote_bomb';
}

export interface ExplosionTile {
  x: number;
  y: number;
}

export interface GameState {
  phase: Phase;
  players: Record<string, PlayerState>;
  bombs: Record<string, BombState>;
  powerUps: Record<string, PowerUpState>;
  tiles: number[][];
  timeRemaining: number;
  mapId: string;
  mapName: string;
}

export interface RoomState {
  roomCode: string;
  phase: Phase;
  players: Array<{ id: string; name: string }>;
  hostId: string;
  mapId: string;
  maxPlayers: number;
  isPrivate?: boolean;
}

export interface ActiveExplosion {
  id: string;
  tiles: ExplosionTile[];
  startTime: number;
}
