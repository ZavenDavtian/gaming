import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiVolume2, FiVolumeX } from 'react-icons/fi';
import { GameState } from './types';
import { bombPartyAudio } from './soundEngine';

const PLAYER_COLORS = ['#FF4444', '#44FF44', '#4444FF', '#FFFF44', '#FF44FF', '#44FFFF', '#FF8844', '#8844FF'];

interface HUDProps {
  gameState: GameState;
  myId: string | null;
  countdown?: number | null;
  playerColorMap?: Record<string, string>;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const HUD: React.FC<HUDProps> = ({ gameState, myId, countdown, playerColorMap = {} }) => {
  const [isMuted, setIsMuted] = useState(() => bombPartyAudio.isMuted);
  const players = Object.values(gameState.players || {});
  const myPlayer = myId ? gameState.players[myId] : null;
  const alivePlayers = players.filter(p => p.alive);

  const toggleMute = () => {
    const next = bombPartyAudio.toggleMute();
    setIsMuted(next);
  };

  return (
    <div className="absolute inset-0 pointer-events-none select-none">
      {/* Top bar */}
      <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-4 py-2 bg-black/60 backdrop-blur-sm pointer-events-none">
        {/* Timer */}
        <div className={`flex items-center gap-2 font-mono font-bold text-2xl ${gameState.timeRemaining <= 30 ? 'text-red-400 animate-pulse' : 'text-white'}`}>
          ⏱ {formatTime(gameState.timeRemaining || 0)}
        </div>

        {/* Map name */}
        <div className="text-slate-300 font-semibold text-sm">
          🗺 {gameState.mapName || 'Classic'}
        </div>

        {/* Right side: Mute & Players alive */}
        <div className="flex items-center gap-3">
          <button
            onClick={toggleMute}
            className="pointer-events-auto p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors"
            title={isMuted ? 'Unmute Sound' : 'Mute Sound'}
          >
            {isMuted ? <FiVolumeX size={18} className="text-red-400" /> : <FiVolume2 size={18} className="text-green-400" />}
          </button>
          <div className="flex items-center gap-1 text-white font-bold">
            <span className="text-green-400">👥</span>
            <span className="text-green-400">{alivePlayers.length}</span>
            <span className="text-slate-400">/ {players.length}</span>
          </div>
        </div>
      </div>

      {/* My stats - left panel */}
      {myPlayer && myPlayer.alive && (
        <div className="absolute left-2 top-14 bg-black/70 backdrop-blur-sm rounded-xl p-3 text-xs space-y-1.5 border border-slate-700/50">
          <div className="text-orange-400 font-bold uppercase tracking-wider text-[10px] mb-2">YOU</div>
          <StatRow icon="💣" label="Bombs" value={`${myPlayer.bombCount ?? 0}/${myPlayer.maxBombs ?? 1}`} />
          <StatRow icon="💥" label="Range" value={String(myPlayer.explosionRange ?? 2)} />
          <StatRow icon="⚡" label="Speed" value={`x${myPlayer.speed?.toFixed(1) ?? '1.0'}`} />
          <StatRow icon="🛡" label="Shield" value={myPlayer.shield ? '✓' : '✗'} active={myPlayer.shield} />
          <StatRow icon="📡" label="Remote" value={myPlayer.remoteBomb ? '✓' : '✗'} active={myPlayer.remoteBomb} />
          <div className="border-t border-slate-700 pt-1 mt-1">
            <StatRow icon="🎯" label="Kills" value={String(myPlayer.kills ?? 0)} />
          </div>
        </div>
      )}

      {/* Player list - right panel */}
      <div className="absolute right-2 top-14 bg-black/70 backdrop-blur-sm rounded-xl p-3 text-xs space-y-1.5 border border-slate-700/50 min-w-[120px]">
        <div className="text-slate-400 font-bold uppercase tracking-wider text-[10px] mb-2">Players</div>
        {players.map((player, idx) => {
          const color = playerColorMap[player.id] || PLAYER_COLORS[idx % PLAYER_COLORS.length];
          return (
            <div key={player.id} className={`flex items-center gap-2 ${!player.alive ? 'opacity-40' : ''}`}>
              <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
              <span className={`font-medium truncate max-w-[70px] ${player.id === myId ? 'text-white' : 'text-slate-300'}`}>
                {player.name}
                {player.id === myId ? ' ★' : ''}
              </span>
              <span className="ml-auto text-slate-400">{player.kills ?? 0}💀</span>
              {!player.alive && <span className="text-red-400 text-[10px]">✗</span>}
            </div>
          );
        })}
      </div>

      {/* Countdown overlay */}
      <AnimatePresence>
        {(gameState.phase === 'countdown' || (countdown != null && countdown > 0)) && (
          <motion.div
            key={countdown}
            initial={{ scale: 2, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.5, opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="absolute inset-0 flex items-center justify-center"
          >
            <div className="text-center">
              <div
                className="text-9xl font-black"
                style={{
                  background: 'linear-gradient(135deg, #ff4444, #ff8800)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  filter: 'drop-shadow(0 0 30px rgba(255,100,0,0.8))',
                }}
              >
                {countdown ?? '...'}
              </div>
              <div className="text-white text-2xl font-bold mt-2 opacity-80">GET READY!</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const StatRow: React.FC<{ icon: string; label: string; value: string; active?: boolean }> = ({
  icon,
  label,
  value,
  active,
}) => (
  <div className="flex items-center gap-2">
    <span>{icon}</span>
    <span className="text-slate-400">{label}</span>
    <span className={`ml-auto font-semibold ${active ? 'text-green-400' : active === false ? 'text-slate-500' : 'text-white'}`}>
      {value}
    </span>
  </div>
);

export default HUD;
