import React, { useRef, useEffect, useCallback } from 'react';
import { GameState, ActiveExplosion, PowerUpState } from './types';

const PLAYER_COLORS = ['#FF4444', '#44FF44', '#4444FF', '#FFFF44', '#FF44FF', '#44FFFF', '#FF8844', '#8844FF'];

interface GameCanvasProps {
  gameState: GameState;
  myId: string | null;
  activeExplosions: ActiveExplosion[];
  tileSize?: number;
  playerColorMap?: Record<string, string>;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

const GameCanvas: React.FC<GameCanvasProps> = ({
  gameState,
  myId,
  activeExplosions,
  tileSize = 48,
  playerColorMap = {},
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const particlesRef = useRef<Particle[]>([]);
  const seenExplosionsRef = useRef<Set<string>>(new Set());

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !gameState?.tiles) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tiles = gameState.tiles;
    const mapHeight = tiles.length;
    const mapWidth = tiles[0]?.length || 0;

    const dpr = window.devicePixelRatio || 1;
    const logicalWidth = mapWidth * tileSize;
    const logicalHeight = mapHeight * tileSize;

    if (canvas.width !== logicalWidth * dpr || canvas.height !== logicalHeight * dpr) {
      canvas.width = logicalWidth * dpr;
      canvas.height = logicalHeight * dpr;
      canvas.style.width = `${logicalWidth}px`;
      canvas.style.height = `${logicalHeight}px`;
      ctx.scale(dpr, dpr);
    }

    // Clear
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, logicalWidth, logicalHeight);

    // Draw tiles
    for (let row = 0; row < mapHeight; row++) {
      for (let col = 0; col < mapWidth; col++) {
        const tile = tiles[row][col];
        const x = col * tileSize;
        const y = row * tileSize;

        if (tile === 0) {
          // Empty floor
          ctx.fillStyle = '#2a2a3e';
          ctx.fillRect(x, y, tileSize, tileSize);
          // Grid lines
          ctx.strokeStyle = '#1f1f30';
          ctx.lineWidth = 0.5;
          ctx.strokeRect(x + 0.5, y + 0.5, tileSize - 1, tileSize - 1);
        } else if (tile === 1) {
          // Indestructible wall - bevel effect
          ctx.fillStyle = '#4a4a6e';
          ctx.fillRect(x, y, tileSize, tileSize);
          // Top/left highlight
          ctx.fillStyle = '#5a5a8e';
          ctx.fillRect(x, y, tileSize, 3);
          ctx.fillRect(x, y, 3, tileSize);
          // Bottom/right shadow
          ctx.fillStyle = '#3a3a5e';
          ctx.fillRect(x, y + tileSize - 3, tileSize, 3);
          ctx.fillRect(x + tileSize - 3, y, 3, tileSize);
          // Inner border
          ctx.strokeStyle = '#6a6a9e';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 1, y + 1, tileSize - 2, tileSize - 2);
        } else if (tile === 2) {
          // Destructible block
          ctx.fillStyle = '#8B6914';
          ctx.fillRect(x, y, tileSize, tileSize);
          ctx.strokeStyle = '#6B4F10';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, tileSize - 2, tileSize - 2);
          // Crack pattern
          ctx.strokeStyle = '#6B4F10';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + tileSize * 0.3, y + tileSize * 0.2);
          ctx.lineTo(x + tileSize * 0.5, y + tileSize * 0.5);
          ctx.lineTo(x + tileSize * 0.7, y + tileSize * 0.6);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x + tileSize * 0.2, y + tileSize * 0.6);
          ctx.lineTo(x + tileSize * 0.45, y + tileSize * 0.55);
          ctx.stroke();
        }
      }
    }

    // Draw power-ups
    Object.values(gameState.powerUps || {}).forEach((pu: PowerUpState) => {
      const px = pu.x * tileSize + tileSize / 2;
      const py = pu.y * tileSize + tileSize / 2;
      const r = tileSize * 0.35;

      ctx.save();
      ctx.translate(px, py);

      switch (pu.type) {
        case 'extra_bomb':
          ctx.fillStyle = '#cc2222';
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.font = `${tileSize * 0.4}px serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('💣', 0, 1);
          break;
        case 'bigger_explosion': {
          // Orange star
          ctx.fillStyle = '#ff8800';
          ctx.beginPath();
          for (let i = 0; i < 5; i++) {
            const angle = (i * Math.PI * 2) / 5 - Math.PI / 2;
            const outerX = Math.cos(angle) * r;
            const outerY = Math.sin(angle) * r;
            const innerAngle = angle + Math.PI / 5;
            const innerX = Math.cos(innerAngle) * r * 0.4;
            const innerY = Math.sin(innerAngle) * r * 0.4;
            if (i === 0) ctx.moveTo(outerX, outerY);
            else ctx.lineTo(outerX, outerY);
            ctx.lineTo(innerX, innerY);
          }
          ctx.closePath();
          ctx.fill();
          break;
        }
        case 'speed_boost': {
          // Cyan lightning bolt
          ctx.fillStyle = '#00ccff';
          ctx.beginPath();
          ctx.moveTo(r * 0.2, -r);
          ctx.lineTo(-r * 0.3, 0);
          ctx.lineTo(r * 0.1, 0);
          ctx.lineTo(-r * 0.2, r);
          ctx.lineTo(r * 0.5, -r * 0.1);
          ctx.lineTo(r * 0.0, -r * 0.1);
          ctx.closePath();
          ctx.fill();
          break;
        }
        case 'shield': {
          // Blue hexagon
          ctx.fillStyle = '#4488ff';
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const angle = (i * Math.PI) / 3 - Math.PI / 6;
            if (i === 0) ctx.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
            else ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
          }
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#88aaff';
          ctx.lineWidth = 2;
          ctx.stroke();
          break;
        }
        case 'remote_bomb':
          ctx.fillStyle = '#8800cc';
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.font = `${tileSize * 0.35}px serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('📡', 0, 1);
          break;
      }
      ctx.restore();
    });

    // Draw explosions & spawn particles
    const now = Date.now();
    activeExplosions.forEach(explosion => {
      // Spawn burst particles once per explosion
      if (!seenExplosionsRef.current.has(explosion.id)) {
        seenExplosionsRef.current.add(explosion.id);
        const sparkColors = ['#ffdd00', '#ff8800', '#ff3300', '#ffffff', '#ffaa00'];
        explosion.tiles.forEach(tile => {
          const centerX = tile.x * tileSize + tileSize / 2;
          const centerY = tile.y * tileSize + tileSize / 2;
          for (let p = 0; p < 6; p++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 1.2 + Math.random() * 3.5;
            particlesRef.current.push({
              x: centerX,
              y: centerY,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              life: 0,
              maxLife: 20 + Math.floor(Math.random() * 25),
              color: sparkColors[Math.floor(Math.random() * sparkColors.length)],
              size: 2 + Math.random() * 3,
            });
          }
        });
      }

      const elapsed = now - explosion.startTime;
      const alpha = Math.max(0, 1 - elapsed / 600);
      explosion.tiles.forEach((tile, idx) => {
        const ex = tile.x * tileSize;
        const ey = tile.y * tileSize;
        const isCenter = idx === 0;
        const gradient = ctx.createRadialGradient(
          ex + tileSize / 2, ey + tileSize / 2, 0,
          ex + tileSize / 2, ey + tileSize / 2, tileSize / 2
        );
        if (isCenter) {
          gradient.addColorStop(0, `rgba(255, 255, 100, ${alpha})`);
          gradient.addColorStop(1, `rgba(255, 100, 0, ${alpha * 0.8})`);
        } else {
          gradient.addColorStop(0, `rgba(255, 180, 0, ${alpha * 0.9})`);
          gradient.addColorStop(1, `rgba(255, 50, 0, ${alpha * 0.5})`);
        }
        ctx.fillStyle = gradient;
        ctx.fillRect(ex, ey, tileSize, tileSize);
      });
    });

    // Update and draw explosion particles
    const particles = particlesRef.current;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life++;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      const pAlpha = 1 - p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = pAlpha;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (activeExplosions.length === 0 && seenExplosionsRef.current.size > 0) {
      seenExplosionsRef.current.clear();
    }

    // Draw bombs
    const bombPulse = 0.875 + 0.125 * Math.sin(Date.now() / 300);
    Object.values(gameState.bombs || {}).forEach(bomb => {
      const bx = bomb.x * tileSize + tileSize / 2;
      const by = bomb.y * tileSize + tileSize / 2;
      const br = (tileSize * 0.38) * bombPulse;

      ctx.save();
      ctx.translate(bx, by);

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(2, br * 0.5, br * 0.8, br * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Bomb body
      const gradient = ctx.createRadialGradient(-br * 0.3, -br * 0.3, 0, 0, 0, br);
      gradient.addColorStop(0, '#555');
      gradient.addColorStop(0.5, '#222');
      gradient.addColorStop(1, '#111');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(0, 0, br, 0, Math.PI * 2);
      ctx.fill();

      // Highlight
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath();
      ctx.arc(-br * 0.3, -br * 0.3, br * 0.25, 0, Math.PI * 2);
      ctx.fill();

      // Fuse
      ctx.strokeStyle = '#8B6914';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -br);
      ctx.quadraticCurveTo(br * 0.3, -br * 1.3, br * 0.1, -br * 1.5);
      ctx.stroke();

      // Spark
      ctx.fillStyle = '#ffdd00';
      ctx.shadowColor = '#ffaa00';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(br * 0.1, -br * 1.5, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.restore();
    });

    // Draw players
    const playerEntries = Object.values(gameState.players || {});
    playerEntries.forEach((player, idx) => {
      const px = player.x * tileSize + tileSize / 2;
      const py = player.y * tileSize + tileSize / 2;
      const pr = tileSize * 0.38;
      const color = playerColorMap[player.id] || PLAYER_COLORS[idx % PLAYER_COLORS.length];

      ctx.save();
      ctx.translate(px, py);

      if (!player.alive) {
        // Dead - greyed out with X
        ctx.globalAlpha = 0.4;
        ctx.fillStyle = '#666';
        ctx.beginPath();
        ctx.arc(0, 0, pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ff4444';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-pr * 0.5, -pr * 0.5);
        ctx.lineTo(pr * 0.5, pr * 0.5);
        ctx.moveTo(pr * 0.5, -pr * 0.5);
        ctx.lineTo(-pr * 0.5, pr * 0.5);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.restore();
        return;
      }

      // Shield glow
      if (player.shield) {
        ctx.shadowColor = '#4488ff';
        ctx.shadowBlur = 15;
        ctx.strokeStyle = '#4488ff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, pr + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      // Highlight current player
      if (player.id === myId) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 12;
      }

      // Player circle
      const pg = ctx.createRadialGradient(-pr * 0.3, -pr * 0.3, 0, 0, 0, pr);
      pg.addColorStop(0, lightenColor(color, 40));
      pg.addColorStop(1, color);
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(0, 0, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Border
      ctx.strokeStyle = player.id === myId ? '#ffffff' : darkenColor(color, 30);
      ctx.lineWidth = player.id === myId ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, pr, 0, Math.PI * 2);
      ctx.stroke();

      // Player initial/number
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${tileSize * 0.3}px Arial`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(player.name.charAt(0).toUpperCase(), 0, 0);

      // Name label above
      ctx.font = `${tileSize * 0.22}px Arial`;
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 4;
      ctx.fillText(player.name.substring(0, 8), 0, -pr - 8);
      ctx.shadowBlur = 0;

      ctx.restore();
    });

    rafRef.current = requestAnimationFrame(draw);
  }, [gameState, myId, activeExplosions, tileSize, playerColorMap]);

  useEffect(() => {
    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [draw]);

  const tiles = gameState?.tiles;
  const mapHeight = tiles?.length || 13;
  const mapWidth = tiles?.[0]?.length || 15;
  const logicalWidth = mapWidth * tileSize;
  const logicalHeight = mapHeight * tileSize;

  return (
    <div ref={containerRef} className="flex items-center justify-center">
      <canvas
        ref={canvasRef}
        style={{ width: logicalWidth, height: logicalHeight, display: 'block' }}
      />
    </div>
  );
};

function lightenColor(hex: string, amount: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, (num >> 16) + amount);
  const g = Math.min(255, ((num >> 8) & 0xff) + amount);
  const b = Math.min(255, (num & 0xff) + amount);
  return `rgb(${r},${g},${b})`;
}

function darkenColor(hex: string, amount: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.max(0, (num >> 16) - amount);
  const g = Math.max(0, ((num >> 8) & 0xff) - amount);
  const b = Math.max(0, (num & 0xff) - amount);
  return `rgb(${r},${g},${b})`;
}

export default GameCanvas;
