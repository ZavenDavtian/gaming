'use strict';

const { v4: uuidv4 } = require('uuid');

const POWERUP_TYPES = {
  EXTRA_BOMB: 'extra_bomb',
  BIGGER_EXPLOSION: 'bigger_explosion',
  SPEED_BOOST: 'speed_boost',
  SHIELD: 'shield',
  REMOTE_BOMB: 'remote_bomb',
};

const POWERUP_WEIGHTS = [
  { type: POWERUP_TYPES.EXTRA_BOMB, weight: 30 },
  { type: POWERUP_TYPES.BIGGER_EXPLOSION, weight: 30 },
  { type: POWERUP_TYPES.SPEED_BOOST, weight: 20 },
  { type: POWERUP_TYPES.SHIELD, weight: 10 },
  { type: POWERUP_TYPES.REMOTE_BOMB, weight: 10 },
];

function pickRandomType() {
  const total = POWERUP_WEIGHTS.reduce((sum, w) => sum + w.weight, 0);
  let r = Math.random() * total;
  for (const { type, weight } of POWERUP_WEIGHTS) {
    r -= weight;
    if (r <= 0) return type;
  }
  return POWERUP_TYPES.EXTRA_BOMB;
}

/**
 * spawnPowerUp(x, y) → PowerUp object
 * @param {number} x - grid x
 * @param {number} y - grid y
 * @returns {{ id: string, x: number, y: number, type: string }}
 */
function spawnPowerUp(x, y) {
  return {
    id: uuidv4(),
    x,
    y,
    type: pickRandomType(),
  };
}

module.exports = { POWERUP_TYPES, spawnPowerUp };
