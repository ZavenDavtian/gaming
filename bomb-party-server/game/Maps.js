'use strict';

// Tile types: 0=empty, 1=indestructible wall, 2=destructible block

function buildBorder(width, height) {
  const tiles = [];
  for (let y = 0; y < height; y++) {
    const row = [];
    for (let x = 0; x < width; x++) {
      row.push(0);
    }
    tiles.push(row);
  }
  // Border walls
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

// Place classic Bomberman-style pillars (every 2 tiles inside border)
function placePillars(tiles, width, height) {
  for (let y = 2; y < height - 1; y += 2) {
    for (let x = 2; x < width - 1; x += 2) {
      tiles[y][x] = 1;
    }
  }
}

// Safe zones: 3x3 areas in corners (clear of destructibles)
function getSafeZones(width, height) {
  const zones = new Set();
  const corners = [
    [1, 1], [1, 2], [2, 1],                          // top-left
    [width - 2, 1], [width - 3, 1], [width - 2, 2],  // top-right
    [1, height - 2], [1, height - 3], [2, height - 2], // bottom-left
    [width - 2, height - 2], [width - 3, height - 2], [width - 2, height - 3], // bottom-right
    // Mid edges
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

// Fill ~50% of open spaces with destructible blocks (respecting safe zones)
function fillDestructible(tiles, width, height, density = 0.5, seed = 42) {
  const safeZones = getSafeZones(width, height);
  // Simple seeded pseudo-random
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

// --- MAP 1: Classic ---
function buildClassic() {
  const width = 15, height = 13;
  const tiles = buildBorder(width, height);
  placePillars(tiles, width, height);
  fillDestructible(tiles, width, height, 0.5, 42);
  const spawnPoints = [
    { x: 1, y: 1 }, { x: 13, y: 1 },
    { x: 1, y: 11 }, { x: 13, y: 11 },
    { x: 7, y: 1 }, { x: 7, y: 11 },
    { x: 1, y: 6 }, { x: 13, y: 6 },
  ];
  return { id: 'map1', name: 'Classic', width, height, tiles, spawnPoints };
}

// --- MAP 2: Canyon ---
function buildCanyon() {
  const width = 15, height = 13;
  const tiles = buildBorder(width, height);
  // Canyon: horizontal corridors separated by walls
  for (let x = 1; x < width - 1; x++) {
    tiles[3][x] = 1;
    tiles[9][x] = 1;
  }
  // Openings in horizontal walls
  const openings = [3, 7, 11];
  for (const ox of openings) {
    if (ox < width - 1) {
      tiles[3][ox] = 0;
      tiles[9][ox] = 0;
    }
  }
  // Pillars in middle section
  for (let y = 4; y <= 8; y += 2) {
    for (let x = 2; x < width - 1; x += 3) {
      tiles[y][x] = 1;
    }
  }
  fillDestructible(tiles, width, height, 0.45, 77);
  const spawnPoints = [
    { x: 1, y: 1 }, { x: 13, y: 1 },
    { x: 1, y: 11 }, { x: 13, y: 11 },
    { x: 7, y: 1 }, { x: 7, y: 11 },
    { x: 1, y: 6 }, { x: 13, y: 6 },
  ];
  return { id: 'map2', name: 'Canyon', width, height, tiles, spawnPoints };
}

// --- MAP 3: Labyrinth ---
function buildLabyrinth() {
  const width = 15, height = 13;
  const tiles = buildBorder(width, height);
  // Classic pillars
  placePillars(tiles, width, height);
  // Extra walls forming a loose maze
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
  const spawnPoints = [
    { x: 1, y: 1 }, { x: 13, y: 1 },
    { x: 1, y: 11 }, { x: 13, y: 11 },
    { x: 7, y: 1 }, { x: 7, y: 11 },
    { x: 1, y: 6 }, { x: 13, y: 6 },
  ];
  return { id: 'map3', name: 'Labyrinth', width, height, tiles, spawnPoints };
}

// --- MAP 4: Arena ---
function buildArena() {
  const width = 15, height = 13;
  const tiles = buildBorder(width, height);
  // Open center with ring of pillars
  const ringPillars = [
    [4, 3], [6, 3], [8, 3], [10, 3],
    [4, 9], [6, 9], [8, 9], [10, 9],
    [3, 4], [3, 6], [3, 8],
    [11, 4], [11, 6], [11, 8],
  ];
  for (const [x, y] of ringPillars) {
    tiles[y][x] = 1;
  }
  // Outer pillar ring (classic every-2 pattern on edges only)
  for (let x = 2; x < width - 1; x += 2) {
    tiles[2][x] = 1;
    tiles[height - 3][x] = 1;
  }
  for (let y = 2; y < height - 1; y += 2) {
    tiles[y][2] = 1;
    tiles[y][width - 3] = 1;
  }
  fillDestructible(tiles, width, height, 0.35, 999);
  const spawnPoints = [
    { x: 1, y: 1 }, { x: 13, y: 1 },
    { x: 1, y: 11 }, { x: 13, y: 11 },
    { x: 7, y: 1 }, { x: 7, y: 11 },
    { x: 1, y: 6 }, { x: 13, y: 6 },
  ];
  return { id: 'map4', name: 'Arena', width, height, tiles, spawnPoints };
}

const MAPS = [
  buildClassic(),
  buildCanyon(),
  buildLabyrinth(),
  buildArena(),
];

module.exports = { MAPS };
