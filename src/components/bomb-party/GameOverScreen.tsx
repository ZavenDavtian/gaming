import React from 'react';
import { motion } from 'framer-motion';
import { FiPlay, FiHome } from 'react-icons/fi';
import { GameState } from './types';

const PLAYER_COLORS = ['#FF4444', '#44FF44', '#4444FF', '#FFFF44', '#FF44FF', '#44FFFF', '#FF8844', '#8844FF'];

interface GameOverScreenProps {
  gameState: GameState | null;
  myId: string | null;
  winnerId: string | null;
  winnerName: string | null;
  onPlayAgain: () => void;
  onMainMenu: () => void;
  playerColorMap?: Record<string, string>;
}

const GameOverScreen: React.FC<GameOverScreenProps> = ({
  gameState,
  myId,
  winnerId,
  winnerName,
  onPlayAgain,
  onMainMenu,
  playerColorMap = {},
}) => {
  const players = Object.values(gameState?.players || {});
  const isWinner = myId === winnerId;

  // Sort by kills desc, then alive
  const sortedPlayers = [...players].sort((a, b) => {
    if (a.alive && !b.alive) return -1;
    if (!a.alive && b.alive) return 1;
    return (b.kills || 0) - (a.kills || 0);
  });

  return (
    <div className="min-h-screen bg-[#0d0d1a] flex flex-col items-center justify-center p-4">
      {/* Winner announcement */}
      <motion.div
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 200, damping: 15 }}
        className="text-center mb-10"
      >
        <div className="text-6xl mb-4">{isWinner ? '🏆' : winnerId ? '💀' : '🤝'}</div>
        <motion.h1
          className="text-5xl md:text-6xl font-black mb-3"
          style={{
            background: isWinner
              ? 'linear-gradient(135deg, #ffd700, #ffaa00)'
              : 'linear-gradient(135deg, #ff4444, #ff8800)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            filter: `drop-shadow(0 0 30px ${isWinner ? 'rgba(255,200,0,0.6)' : 'rgba(255,100,0,0.6)'})`,
          }}
          animate={{
            filter: [
              `drop-shadow(0 0 20px ${isWinner ? 'rgba(255,200,0,0.4)' : 'rgba(255,100,0,0.4)'})`,
              `drop-shadow(0 0 40px ${isWinner ? 'rgba(255,200,0,0.8)' : 'rgba(255,100,0,0.8)'})`,
              `drop-shadow(0 0 20px ${isWinner ? 'rgba(255,200,0,0.4)' : 'rgba(255,100,0,0.4)'})`,
            ],
          }}
          transition={{ duration: 2, repeat: Infinity }}
        >
          {isWinner ? 'YOU WIN! 🎉' : winnerName ? `${winnerName} Wins!` : 'Game Over!'}
        </motion.h1>
        {!isWinner && winnerName && (
          <p className="text-slate-400 text-lg">Better luck next time!</p>
        )}
        {winnerId == null && !winnerName && (
          <p className="text-slate-400 text-lg">It's a draw!</p>
        )}
      </motion.div>

      {/* Stats table */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden mb-8"
      >
        <div className="px-6 py-3 bg-slate-800 border-b border-slate-700">
          <h2 className="text-slate-300 font-bold uppercase tracking-widest text-sm">Final Standings</h2>
        </div>
        <table className="w-full">
          <thead>
            <tr className="text-slate-500 text-xs uppercase">
              <th className="text-left px-6 py-3">Rank</th>
              <th className="text-left px-6 py-3">Player</th>
              <th className="text-center px-4 py-3">Kills</th>
              <th className="text-center px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {sortedPlayers.map((player, idx) => {
              const color = playerColorMap[player.id] || PLAYER_COLORS[
                Object.keys(gameState?.players || {}).indexOf(player.id) % PLAYER_COLORS.length
              ];
              const isMe = player.id === myId;
              const isWin = player.id === winnerId;
              return (
                <motion.tr
                  key={player.id}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.4 + idx * 0.08 }}
                  className={`border-t border-slate-800 ${isMe ? 'bg-slate-800/60' : ''}`}
                >
                  <td className="px-6 py-3 text-slate-400 font-bold">
                    {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                  </td>
                  <td className="px-6 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded-full" style={{ backgroundColor: color }} />
                      <span className={`font-semibold ${isMe ? 'text-white' : 'text-slate-300'}`}>
                        {player.name}{isMe ? ' (you)' : ''}{isWin ? ' 👑' : ''}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center font-bold text-orange-400">{player.kills ?? 0}</td>
                  <td className="px-4 py-3 text-center">
                    {player.alive ? (
                      <span className="text-green-400 text-sm font-semibold">✓ Survived</span>
                    ) : (
                      <span className="text-red-400 text-sm">✗ Eliminated</span>
                    )}
                  </td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
      </motion.div>

      {/* Action buttons */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.6 }}
        className="flex gap-4"
      >
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.96 }}
          onClick={onPlayAgain}
          className="flex items-center gap-2 px-8 py-4 rounded-xl bg-gradient-to-r from-green-600 to-emerald-500 text-white font-bold text-lg shadow-[0_0_20px_rgba(16,185,129,0.4)]"
        >
          <FiPlay />
          Play Again
        </motion.button>
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.96 }}
          onClick={onMainMenu}
          className="flex items-center gap-2 px-8 py-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-lg border border-slate-700"
        >
          <FiHome />
          Main Menu
        </motion.button>
      </motion.div>
    </div>
  );
};

export default GameOverScreen;
