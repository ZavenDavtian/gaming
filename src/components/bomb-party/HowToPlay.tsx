import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiX } from 'react-icons/fi';

interface HowToPlayProps {
  onClose: () => void;
}

const HowToPlay: React.FC<HowToPlayProps> = ({ onClose }) => {
  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      >
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.9, opacity: 0 }}
          className="relative w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl p-8 overflow-y-auto max-h-[90vh]"
        >
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-400 hover:text-white transition-colors"
          >
            <FiX size={20} />
          </button>

          <h2 className="text-3xl font-black text-white mb-6 flex items-center gap-2">
            💣 How To Play
          </h2>

          {/* Controls */}
          <section className="mb-6">
            <h3 className="text-orange-400 font-bold uppercase tracking-widest text-sm mb-3">Controls</h3>
            <div className="grid grid-cols-2 gap-3">
              {[
                { keys: ['W', 'A', 'S', 'D'], action: 'Move Up / Left / Down / Right' },
                { keys: ['↑', '←', '↓', '→'], action: 'Move (Arrow Keys)' },
                { keys: ['Space'], action: 'Place Bomb' },
                { keys: ['E'], action: 'Detonate Remote Bombs' },
              ].map(({ keys, action }) => (
                <div key={action} className="flex items-center gap-3 bg-slate-800 rounded-xl p-3">
                  <div className="flex gap-1 flex-shrink-0">
                    {keys.map(k => (
                      <kbd key={k} className="px-2 py-1 bg-slate-700 border border-slate-600 rounded text-white text-xs font-mono font-bold">
                        {k}
                      </kbd>
                    ))}
                  </div>
                  <span className="text-slate-300 text-sm">{action}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Power-ups */}
          <section className="mb-6">
            <h3 className="text-orange-400 font-bold uppercase tracking-widest text-sm mb-3">Power-Ups</h3>
            <div className="space-y-2">
              {[
                { icon: '💣', name: 'Extra Bomb', desc: 'Carry and place one more bomb at a time', color: 'text-red-400' },
                { icon: '⭐', name: 'Bigger Explosion', desc: 'Your bomb blasts reach further', color: 'text-orange-400' },
                { icon: '⚡', name: 'Speed Boost', desc: 'Move 30% faster across the map', color: 'text-cyan-400' },
                { icon: '🛡', name: 'Shield', desc: 'Survive one bomb explosion', color: 'text-blue-400' },
                { icon: '📡', name: 'Remote Bomb', desc: 'Press E to detonate your bombs manually', color: 'text-purple-400' },
              ].map(({ icon, name, desc, color }) => (
                <div key={name} className="flex items-start gap-3 bg-slate-800 rounded-xl p-3">
                  <span className="text-2xl flex-shrink-0">{icon}</span>
                  <div>
                    <div className={`font-bold ${color}`}>{name}</div>
                    <div className="text-slate-400 text-sm">{desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Game Rules */}
          <section>
            <h3 className="text-orange-400 font-bold uppercase tracking-widest text-sm mb-3">Game Rules</h3>
            <ul className="space-y-2 text-slate-300 text-sm">
              {[
                '💥 Place bombs to destroy destructible blocks and eliminate opponents',
                '🧱 Indestructible walls cannot be destroyed — use them for cover',
                '🔥 Bomb explosions travel in 4 directions and can chain-detonate other bombs',
                '⚰️ If your explosion tile touches another player, they are eliminated',
                '🏆 Last player standing wins! If time runs out, most kills wins',
                '💀 If you are eliminated, you can still spectate until the game ends',
                '🎯 Chain explosions and trap opponents to rack up kills',
                '⏱ Each game lasts 2 minutes — act fast!',
              ].map((rule, i) => (
                <li key={i} className="flex gap-2">
                  <span className="flex-shrink-0 text-slate-500">{i + 1}.</span>
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </section>

          <motion.button
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={onClose}
            className="mt-8 w-full py-3 rounded-xl bg-gradient-to-r from-orange-600 to-red-600 text-white font-bold text-lg"
          >
            Got it! Let's Play 💣
          </motion.button>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default HowToPlay;
