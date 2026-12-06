import React from 'react';
import { motion } from 'framer-motion';
import { FiPlay, FiPlus, FiLogIn, FiHelpCircle, FiSettings, FiWifi, FiWifiOff } from 'react-icons/fi';
import { ConnectionStatus, TransportMode } from './useGameSocket';
import { getServerUrl } from './socketClient';

interface MainMenuProps {
  onPlayOnline: () => void;
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onHowToPlay: () => void;
  onSettings: () => void;
  onReconnect?: () => void;
  connectionStatus: ConnectionStatus;
  transportMode?: TransportMode;
}

const BOMB_EMOJIS = ['💣', '💥', '🔥', '💣', '💥'];

const FloatingBomb: React.FC<{ emoji: string; delay: number; duration: number; x: number }> = ({
  emoji,
  delay,
  duration,
  x,
}) => (
  <motion.div
    className="absolute text-2xl select-none pointer-events-none"
    style={{ left: `${x}%`, bottom: '-10%' }}
    animate={{ y: [0, -120, -240, -360, -500], opacity: [0, 1, 1, 0.5, 0], rotate: [0, 15, -15, 10, 0] }}
    transition={{ duration, delay, repeat: Infinity, repeatDelay: Math.random() * 3 }}
  >
    {emoji}
  </motion.div>
);

const buttonVariants = {
  rest: { scale: 1 },
  hover: { scale: 1.04, y: -2 },
  tap: { scale: 0.97 },
};

interface MenuButtonProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  colorClass: string;
  glowColor: string;
  disabled?: boolean;
}

const MenuButton: React.FC<MenuButtonProps> = ({ icon, label, onClick, colorClass, glowColor, disabled }) => (
  <motion.button
    variants={buttonVariants}
    initial="rest"
    whileHover={disabled ? undefined : 'hover'}
    whileTap={disabled ? undefined : 'tap'}
    onClick={disabled ? undefined : onClick}
    disabled={disabled}
    className={`flex items-center gap-3 w-full max-w-xs px-7 py-4 rounded-xl font-bold text-white text-lg transition-shadow duration-200 ${colorClass} ${
      disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
    }`}
    style={{ boxShadow: disabled ? undefined : `0 0 20px ${glowColor}` }}
  >
    <span className="text-xl">{icon}</span>
    <span>{label}</span>
  </motion.button>
);

const MainMenu: React.FC<MainMenuProps> = ({
  onPlayOnline,
  onCreateRoom,
  onJoinRoom,
  onHowToPlay,
  onSettings,
  onReconnect,
  connectionStatus,
  transportMode = 'server',
}) => {
  const bgBombs = Array.from({ length: 12 }, (_, i) => ({
    id: i,
    emoji: BOMB_EMOJIS[i % BOMB_EMOJIS.length],
    delay: i * 0.7,
    duration: 4 + (i % 4),
    x: (i * 8.5) % 95,
  }));

  const isConnected = connectionStatus === 'connected';

  return (
    <div className="relative min-h-screen w-full bg-[#0d0d1a] flex flex-col items-center justify-center overflow-hidden">
      {/* Animated background bombs */}
      <div className="absolute inset-0 overflow-hidden">
        {bgBombs.map(b => (
          <FloatingBomb key={b.id} emoji={b.emoji} delay={b.delay} duration={b.duration} x={b.x} />
        ))}
      </div>

      {/* Background gradient blobs */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-red-600/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-orange-600/10 rounded-full blur-[120px] pointer-events-none" />

      {/* Content */}
      <motion.div
        className="relative z-10 flex flex-col items-center gap-8"
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
      >
        {/* Title */}
        <div className="text-center mb-2">
          <motion.h1
            className="text-6xl md:text-7xl font-black tracking-tight mb-2"
            style={{
              background: 'linear-gradient(135deg, #ff4444 0%, #ff8800 50%, #ffdd00 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              textShadow: 'none',
              filter: 'drop-shadow(0 0 30px rgba(255,100,0,0.6))',
            }}
            animate={{ filter: ['drop-shadow(0 0 20px rgba(255,100,0,0.5))', 'drop-shadow(0 0 40px rgba(255,100,0,0.8))', 'drop-shadow(0 0 20px rgba(255,100,0,0.5))'] }}
            transition={{ duration: 2, repeat: Infinity }}
          >
            BOMB PARTY 💣
          </motion.h1>
          <p className="text-slate-400 text-lg font-medium tracking-widest uppercase">
            Real-time Multiplayer Bomberman
          </p>
        </div>

        {/* Buttons */}
        <motion.div
          className="flex flex-col items-center gap-3"
          initial="hidden"
          animate="visible"
          variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.1 } } }}
        >
          {[
            { icon: <FiPlay />, label: 'Play Online', onClick: onPlayOnline, colorClass: 'bg-gradient-to-r from-green-600 to-emerald-500 hover:from-green-500 hover:to-emerald-400', glowColor: 'rgba(16,185,129,0.4)' },
            { icon: <FiPlus />, label: 'Create Room', onClick: onCreateRoom, colorClass: 'bg-gradient-to-r from-blue-700 to-indigo-600 hover:from-blue-600 hover:to-indigo-500', glowColor: 'rgba(99,102,241,0.4)' },
            { icon: <FiLogIn />, label: 'Join Room', onClick: onJoinRoom, colorClass: 'bg-gradient-to-r from-cyan-600 to-teal-500 hover:from-cyan-500 hover:to-teal-400', glowColor: 'rgba(6,182,212,0.4)' },
            { icon: <FiHelpCircle />, label: 'How To Play', onClick: onHowToPlay, colorClass: 'bg-gradient-to-r from-yellow-600 to-amber-500 hover:from-yellow-500 hover:to-amber-400', glowColor: 'rgba(245,158,11,0.4)' },
            { icon: <FiSettings />, label: 'Settings', onClick: onSettings, colorClass: 'bg-gradient-to-r from-slate-700 to-slate-600 hover:from-slate-600 hover:to-slate-500', glowColor: 'rgba(100,116,139,0.3)' },
          ].map((btn, i) => (
            <motion.div
              key={btn.label}
              variants={{ hidden: { opacity: 0, x: -20 }, visible: { opacity: 1, x: 0 } }}
            >
              <MenuButton {...btn} />
            </motion.div>
          ))}
        </motion.div>

        {/* Connection status */}
        <div className="flex items-center gap-2 mt-2">
          {isConnected ? (
            <>
              <div className={`w-2.5 h-2.5 rounded-full animate-pulse ${transportMode === 'p2p' ? 'bg-cyan-400' : 'bg-green-400'}`} />
              <FiWifi className={transportMode === 'p2p' ? 'text-cyan-400' : 'text-green-400'} />
              <span className={`text-sm font-medium ${transportMode === 'p2p' ? 'text-cyan-400' : 'text-green-400'}`}>
                {transportMode === 'p2p' ? 'Online P2P Ready (Works Without Server)' : 'Server Connected'}
              </span>
            </>
          ) : connectionStatus === 'reconnecting' ? (
            <>
              <div className="w-2.5 h-2.5 rounded-full bg-yellow-400 animate-pulse" />
              <span className="text-yellow-400 text-sm font-medium">Connecting...</span>
            </>
          ) : (
            <div className="flex flex-col items-center gap-1.5 text-center">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-red-400" />
                <FiWifiOff className="text-red-400" />
                <span className="text-red-400 text-sm font-medium">Disconnected — Server is offline</span>
                {onReconnect && (
                  <button
                    type="button"
                    onClick={onReconnect}
                    className="ml-1 px-2.5 py-0.5 rounded-md bg-red-500/20 hover:bg-red-500/35 border border-red-500/40 text-red-200 text-xs font-bold transition-colors"
                  >
                    Retry
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-400 font-mono bg-slate-900/80 px-2.5 py-1 rounded-lg border border-slate-800">
                Server: <span className="text-cyan-300">{getServerUrl()}</span> · Start: <span className="text-amber-300 font-bold">npm run server:bomb</span>
              </p>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};

export default MainMenu;
