import React, { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { FiCopy, FiCheck, FiPlay, FiLogOut, FiSend, FiMap, FiLink, FiWifi } from 'react-icons/fi';
import { RoomState } from './types';
import { ChatMessage, TransportMode } from './useGameSocket';
import { getServerUrl } from './socketClient';

const PLAYER_COLORS = ['#FF4444', '#44FF44', '#4444FF', '#FFFF44', '#FF44FF', '#44FFFF', '#FF8844', '#8844FF'];

const MAP_OPTIONS = [
  { id: 'map1', name: 'Classic' },
  { id: 'map2', name: 'Canyon' },
  { id: 'map3', name: 'Labyrinth' },
  { id: 'map4', name: 'Arena' },
];

interface LobbyProps {
  roomState: RoomState;
  myId: string | null;
  transportMode?: TransportMode;
  onStartGame: () => void;
  onLeave: () => void;
  onChat: (text: string) => void;
  onChangeMap?: (mapId: string) => void;
  chatMessages: ChatMessage[];
}

const Lobby: React.FC<LobbyProps> = ({
  roomState,
  myId,
  transportMode = 'server',
  onStartGame,
  onLeave,
  onChat,
  onChangeMap,
  chatMessages,
}) => {
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedLanLink, setCopiedLanLink] = useState(false);
  const [lanIp, setLanIp] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  const isHost = myId === roomState?.hostId;
  const players = Array.isArray(roomState?.players) ? roomState.players : [];
  const maxPlayers = roomState?.maxPlayers || 8;
  const canStart = isHost && players.length >= 2;
  const isLocalhost = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  useEffect(() => {
    if (!isLocalhost || transportMode !== 'server') return;
    fetch(`${getServerUrl()}/network-info`)
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data?.lanIp) setLanIp(data.lanIp);
      })
      .catch(() => {});
  }, [isLocalhost, transportMode]);

  const buildInviteUrl = (baseOrigin?: string) => {
    const origin = baseOrigin || (typeof window !== 'undefined' ? window.location.origin : '');
    const pathname = typeof window !== 'undefined' && window.location.pathname
      ? window.location.pathname
      : '/bomb-party';
    const url = new URL(pathname, origin);
    url.searchParams.set('room', roomState.roomCode);
    if (transportMode === 'server') {
      const serverUrl = getServerUrl();
      if (serverUrl && serverUrl !== origin && !isLocalhost) {
        url.searchParams.set('server', serverUrl);
      }
    }
    return url.toString();
  };

  const inviteUrl = buildInviteUrl();
  const lanInviteUrl = lanIp ? buildInviteUrl(`http://${lanIp}:${window.location.port || '3001'}`) : null;

  const copyCode = () => {
    navigator.clipboard.writeText(roomState.roomCode).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const copyInviteLink = () => {
    navigator.clipboard.writeText(inviteUrl).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    });
  };

  const copyLanLink = () => {
    if (!lanInviteUrl) return;
    navigator.clipboard.writeText(lanInviteUrl).then(() => {
      setCopiedLanLink(true);
      setTimeout(() => setCopiedLanLink(false), 2500);
    });
  };

  const handleChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (chatInput.trim()) {
      onChat(chatInput.trim());
      setChatInput('');
    }
  };

  return (
    <div className="min-h-screen bg-[#0d0d1a] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Left panel */}
        <div className="md:col-span-2 space-y-4">
          {/* Room code & Invite link */}
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-4"
          >
            <div>
              <h2 className="text-slate-400 text-sm font-semibold uppercase tracking-widest mb-2">Room Code & Invite Link</h2>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-4xl sm:text-5xl font-black tracking-widest text-orange-400 font-mono">
                  {roomState.roomCode}
                </span>
                <button
                  onClick={copyCode}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
                >
                  {copied ? <FiCheck className="text-green-400" /> : <FiCopy />}
                  <span className="text-sm">{copied ? 'Copied!' : 'Copy Code'}</span>
                </button>
                <button
                  onClick={copyInviteLink}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-500 hover:to-red-500 text-white font-semibold shadow-[0_0_15px_rgba(234,88,12,0.35)] transition-all"
                >
                  {copiedLink ? <FiCheck className="text-green-200" /> : <FiLink />}
                  <span className="text-sm">{copiedLink ? 'Invite Link Copied!' : 'Copy Invite Link'}</span>
                </button>
                {lanInviteUrl && (
                  <button
                    onClick={copyLanLink}
                    title="Copy Wi-Fi link for friends on the same network"
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/40 text-cyan-300 font-semibold transition-all"
                  >
                    {copiedLanLink ? <FiCheck className="text-green-400" /> : <FiWifi />}
                    <span className="text-sm">{copiedLanLink ? 'Wi-Fi Link Copied!' : 'Copy Wi-Fi Link'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3">
              <span className="text-xs font-mono text-slate-300 truncate select-all">
                {inviteUrl}
              </span>
              <span className="text-[11px] text-slate-500 shrink-0">
                One-click join link
              </span>
            </div>
          </motion.div>

          {/* Players */}
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6">
            <h2 className="text-slate-400 text-sm font-semibold uppercase tracking-widest mb-4">
              Players ({players.length}/{maxPlayers})
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {players.map((player, idx) => (
                <motion.div
                  key={player.id}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="flex items-center gap-3 bg-slate-800 rounded-xl p-3"
                >
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-black text-sm"
                    style={{ backgroundColor: PLAYER_COLORS[idx % PLAYER_COLORS.length] }}
                  >
                    {player.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="text-white font-semibold truncate">{player.name}</span>
                      {player.id === roomState?.hostId && (
                        <span className="text-yellow-400 text-xs">👑</span>
                      )}
                      {player.id === myId && (
                        <span className="text-slate-400 text-xs">(you)</span>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))}
              {/* Empty slots */}
              {Array.from({ length: Math.max(0, maxPlayers - players.length) }).slice(0, 4).map((_, i) => (
                <div key={`empty-${i}`} className="flex items-center gap-3 bg-slate-800/40 border border-dashed border-slate-700 rounded-xl p-3">
                  <div className="w-8 h-8 rounded-full border-2 border-dashed border-slate-600" />
                  <span className="text-slate-600 text-sm">Waiting...</span>
                </div>
              ))}
            </div>
          </div>

          {/* Map selector */}
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <FiMap className="text-slate-400" />
              <h2 className="text-slate-400 text-sm font-semibold uppercase tracking-widest">Map</h2>
              {!isHost && <span className="text-slate-600 text-xs">(host selects)</span>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {MAP_OPTIONS.map(map => (
                <button
                  key={map.id}
                  onClick={() => isHost && onChangeMap?.(map.id)}
                  disabled={!isHost}
                  className={`px-4 py-3 rounded-xl text-sm font-semibold transition-all ${
                    roomState.mapId === map.id
                      ? 'bg-orange-600 text-white shadow-[0_0_15px_rgba(234,88,12,0.4)]'
                      : isHost
                      ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      : 'bg-slate-800/50 text-slate-500 cursor-default'
                  }`}
                >
                  {map.name}
                </button>
              ))}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex gap-3">
            {isHost ? (
              <motion.button
                whileHover={canStart ? { scale: 1.03 } : {}}
                whileTap={canStart ? { scale: 0.97 } : {}}
                onClick={canStart ? onStartGame : undefined}
                disabled={!canStart}
                className={`flex-1 flex items-center justify-center gap-2 py-4 rounded-xl font-bold text-lg transition-all ${
                  canStart
                    ? 'bg-gradient-to-r from-green-600 to-emerald-500 text-white shadow-[0_0_20px_rgba(16,185,129,0.4)]'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                <FiPlay />
                {canStart ? 'Start Game' : `Need ${Math.max(1, 2 - players.length)} more player(s)`}
              </motion.button>
            ) : (
              <div className="flex-1 flex items-center justify-center py-4 rounded-xl bg-slate-800 text-slate-400 font-semibold">
                Waiting for host to start...
              </div>
            )}
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={onLeave}
              className="flex items-center gap-2 px-5 py-4 rounded-xl bg-red-900/40 hover:bg-red-900/60 text-red-400 font-bold border border-red-900/40 transition-all"
            >
              <FiLogOut />
              Leave
            </motion.button>
          </div>
        </div>

        {/* Chat panel */}
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4 flex flex-col h-96 md:h-auto">
          <h2 className="text-slate-400 text-sm font-semibold uppercase tracking-widest mb-3">Chat</h2>
          <div className="flex-1 overflow-y-auto space-y-2 min-h-0 pr-1">
            {chatMessages.length === 0 && (
              <p className="text-slate-600 text-sm text-center mt-4">No messages yet...</p>
            )}
            {chatMessages.map((msg, idx) => (
              <div key={idx} className="text-sm">
                <span className="text-orange-400 font-semibold">{msg.playerName}: </span>
                <span className="text-slate-300">{msg.message}</span>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
          <form onSubmit={handleChat} className="flex gap-2 mt-3">
            <input
              type="text"
              value={chatInput}
              onChange={e => setChatInput(e.target.value)}
              maxLength={100}
              placeholder="Say something..."
              className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-orange-500"
            />
            <button
              type="submit"
              className="p-2 bg-orange-600 hover:bg-orange-500 rounded-lg text-white transition-colors"
            >
              <FiSend />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default Lobby;
