import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { FiX, FiVolume2, FiVolumeX, FiUser, FiServer, FiCheck } from 'react-icons/fi';
import { bombPartyAudio } from './soundEngine';
import { getServerUrl } from './socketClient';
import { TransportMode } from './useGameSocket';

interface SettingsModalProps {
  onClose: () => void;
  transportMode?: TransportMode;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ onClose, transportMode = 'server' }) => {
  const [isMuted, setIsMuted] = useState(() => bombPartyAudio.isMuted);
  const [name, setName] = useState(() => localStorage.getItem('bombPartyName') || 'Bomber');
  const [savedName, setSavedName] = useState(false);
  const serverUrl = getServerUrl();

  const handleToggleMute = () => {
    const nextMuted = bombPartyAudio.toggleMute();
    setIsMuted(nextMuted);
  };

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    localStorage.setItem('bombPartyName', name.trim());
    setSavedName(true);
    setTimeout(() => setSavedName(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        className="bg-slate-900 border border-slate-700/80 rounded-2xl p-6 sm:p-8 w-full max-w-md shadow-2xl relative"
      >
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-white transition-colors"
          title="Close Settings"
        >
          <FiX size={22} />
        </button>

        <h2 className="text-2xl font-black text-white mb-6 flex items-center gap-2">
          ⚙️ Game Settings
        </h2>

        <div className="space-y-6">
          {/* Audio Controls */}
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {isMuted ? <FiVolumeX className="text-red-400 text-lg" /> : <FiVolume2 className="text-green-400 text-lg" />}
                <span className="font-bold text-white text-sm">Audio & Chiptune BGM</span>
              </div>
              <button
                type="button"
                onClick={handleToggleMute}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  isMuted
                    ? 'bg-red-500/20 text-red-300 border border-red-500/40 hover:bg-red-500/30'
                    : 'bg-green-500/20 text-green-300 border border-green-500/40 hover:bg-green-500/30'
                }`}
              >
                {isMuted ? 'Muted' : 'Sound ON'}
              </button>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Toggles retro chiptune background music, explosions, bomb drop sound, and power-up pickup chimes.
            </p>
          </div>

          {/* Default Player Alias */}
          <form onSubmit={handleSaveName} className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-300 uppercase tracking-wider">
              <FiUser /> Default Player Name
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={name}
                maxLength={16}
                onChange={e => setName(e.target.value)}
                className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500"
                placeholder="Enter alias..."
              />
              <button
                type="submit"
                className="px-4 py-2 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5"
              >
                {savedName ? <FiCheck /> : null}
                <span>{savedName ? 'Saved' : 'Save'}</span>
              </button>
            </div>
          </form>

          {/* Server Connection Info */}
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-400 uppercase tracking-wider">
              <FiServer /> Multiplayer Transport
            </div>
            <div className="text-xs font-mono text-cyan-300 bg-slate-900 px-3 py-2 rounded-lg border border-slate-800 break-all">
              {transportMode === 'p2p' ? 'Serverless WebRTC P2P + Cross-Tab (No server required)' : serverUrl}
            </div>
            <p className="text-[11px] text-slate-500">
              {transportMode === 'p2p'
                ? 'Automatically active on published static sites so invite links work everywhere.'
                : 'Connected to dedicated Bomb Party server on port 3001.'}
            </p>
          </div>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-sm transition-colors"
          >
            Done
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export default SettingsModal;
