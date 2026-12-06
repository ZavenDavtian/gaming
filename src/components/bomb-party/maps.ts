export interface MapDef {
  id: string;
  name: string;
  width: number;
  height: number;
  tiles: number[][];
  spawnPoints: Array<{ x: number; y: number }>;
}

function buildBorder(width: number, height: number): number[][] {
  const tiles: number[][] = [];
  for (let y = 0; y < height; y++) {
    tiles.push(new Array(width).fill(0));
  }
  for (let x = 0; x < width; x++) {
    tiles[0][x] = 1;
    tiles[height - 1][x] = 1;
  }
  for (let y = 0; y < height; y++) {
    tiles[y][0] = 1;
    tiles[y][width - 1] = 1;
  }
  return tiles;
}

function placePillars(tiles: number[][], width: number, height: number) {
  for (let y = 2; y < height - 1; y += 2) {
    for (let x = 2; x < width - 1; x += 2) {
      tiles[y][x] = 1;
    }
  }
}

function getSafeZones(width: number, height: number): Set<string> {
  const zones = new Set<string>();
  const corners = [
    [1, 1], [1, 2], [2, 1],
    [width - 2, 1], [width - 3, 1], [width - 2, 2],
    [1, height - 2], [1, height - 3], [2, height - 2],
    [width - 2, height - 2], [width - 3, height - 2], [width - 2, height - 3],
    [Math.floor(width / 2), 1], [Math.floor(width / 2) - 1, 1], [Math.floor(width / 2) + 1, 1],
    [Math.floor(width / 2), height - 2], [Math.floor(width / 2) - 1, height - 2], [Math.floor(width / 2) + 1, height - 2],
    [1, Math.floor(height / 2)], [1, Math.floor(height / 2) - 1], [1, Math.floor(height / 2) + 1],
    [width - 2, Math.floor(height / 2)], [width - 2, Math.floor(height / 2) - 1], [width - 2, Math.floor(height / 2) + 1],
  ];
  for (const [x, y] of corners) {
    zones.add(`${x},${y}`);
  }
  return zones;
}

function fillDestructible(tiles: number[][], width: number, height: number, density = 0.5, seed = 42) {
  const safeZones = getSafeZones(width, height);
  let s = seed;
  function rand() {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  }
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (tiles[y][x] === 0 && !safeZones.has(`${x},${y}`)) {
        if (rand() < density) {
          tiles[y][x] = 2;
        }
      }
    }
  }
}

const DEFAULT_SPAWNS = [
  { x: 1, y: 1 }, { x: 13, y: 1 },
  { x: 1, y: 11 }, { x: 13, y: 11 },
  { x: 7, y: 1 }, { x: 7, y: 11 },
  { x: 1, y: 6 }, { x: 13, y: 6 },
];

function buildClassic(): MapDef {
  const width = 15, height = 13;
  const tiles = buildBorder(width, height);
  placePillars(tiles, width, height);
  fillDestructible(tiles, width, height, 0.5, 42);
  return { id: 'map1', name: 'Classic', width, height, tiles, spawnPoints: DEFAULT_SPAWNS };
}

function buildCanyon(): MapDef {
  const width = 15, height = 13;
  const tiles = buildBorder(width, height);
  for (let x = 1; x < width - 1; x++) {
    tiles[3][x] = 1;
    tiles[9][x] = 1;
  }
  for (const ox of [3, 7, 11]) {
    tiles[3][ox] = 0;
    tiles[9][ox] = 0;
  }
  for (let y = 4; y <= 8; y += 2) {
    for (let x = 2; x < width - 1; x += 3) {
      tiles[y][x] = 1;
    }
  }
  fillDestructible(tiles, width, height, 0.45, 77);
  return { id: 'map2', name: 'Canyon', width, height, tiles, spawnPoints: DEFAULT_SPAWNS };
}

function buildLabyrinth(): MapDef {
  const width = 15, height = 13;
  const tiles = buildBorder(width, height);
  placePillars(tiles, width, height);
  const extraWalls = [
    [3, 1], [3, 2], [3, 3],
    [5, 3], [5, 4], [5, 5],
    [7, 5], [8, 5],
    [9, 3], [9, 4],
    [11, 1], [11, 2], [11, 3],
    [3, 9], [3, 10], [3, 11],
    [5, 7], [5, 8], [5, 9],
    [9, 7], [9, 8], [9, 9],
    [11, 9], [11, 10], [11, 11],
  ];
  for (const [x, y] of extraWalls) {
    if (y > 0 && y < height - 1 && x > 0 && x < width - 1) {
      tiles[y][x] = 1;
    }
  }
  fillDestructible(tiles, width, height, 0.4, 123);
  return { id: 'map3', name: 'Labyrinth', width, height, tiles, spawnPoints: DEFAULT_SPAWNS };
}

function buildArena(): MapDef {
  const width = 15, height = 13;
  const tiles = buildBorder(width, height);
  const ringPillars = [
    [4, 3], [6, 3], [8, 3], [10, 3],
    [4, 9], [6, 9], [8, 9], [10, 9],
    [3, 4], [3, 6], [3, 8],
    [11, 4], [11, 6], [11, 8],
  ];
  for (const [x, y] of ringPillars) {
    tiles[y][x] = 1;
  }
  for (let x = 2; x < width - 1; x += 2) {
    tiles[2][x] = 1;
    tiles[height - 3][x] = 1;
  }
  for (let y = 2; y < height - 1; y += 2) {
    tiles[y][2] = 1;
    tiles[y][width - 3] = 1;
  }
  fillDestructible(tiles, width, height, 0.35, 999);
  return { id: 'map4', name: 'Arena', width, height, tiles, spawnPoints: DEFAULT_SPAWNS };
}

export const BOMB_MAPS: MapDef[] = [
  buildClassic(),
  buildCanyon(),
  buildLabyrinth(),
  buildArena(),
];
