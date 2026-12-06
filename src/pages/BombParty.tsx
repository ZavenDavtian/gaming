import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import MainMenu from '../components/bomb-party/MainMenu';
import Lobby from '../components/bomb-party/Lobby';
import GameCanvas from '../components/bomb-party/GameCanvas';
import HUD from '../components/bomb-party/HUD';
import GameOverScreen from '../components/bomb-party/GameOverScreen';
import HowToPlay from '../components/bomb-party/HowToPlay';
import SettingsModal from '../components/bomb-party/SettingsModal';
import { useGameSocket } from '../components/bomb-party/useGameSocket';

const PLAYER_COLORS = ['#FF4444', '#44FF44', '#4444FF', '#FFFF44', '#FF44FF', '#44FFFF', '#FF8844', '#8844FF'];

type AppScreen = 'menu' | 'lobby' | 'game' | 'gameover';

const MOVE_THROTTLE_MS = 125;

interface JoinModalProps {
  mode: 'create' | 'join' | 'public' | null;
  initialCode?: string;
  invited?: boolean;
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmit: (name: string, code?: string) => void;
  error: string | null;
}

const JoinModal: React.FC<JoinModalProps> = ({
  mode,
  initialCode = '',
  invited = false,
  isSubmitting = false,
  onClose,
  onSubmit,
  error,
}) => {
  const [name, setName] = useState(() => localStorage.getItem('bombPartyName') || '');
  const [code, setCode] = useState(initialCode);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (initialCode) {
      setCode(initialCode.toUpperCase());
    }
  }, [initialCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!name.trim()) {
      setLocalError('Please enter your name first.');
      return;
    }
    if (mode === 'join' && !code.trim()) {
      setLocalError('Please enter the 6-character room code.');
      return;
    }
    setLocalError(null);
    localStorage.setItem('bombPartyName', name.trim());
    onSubmit(name.trim(), code.trim().toUpperCase() || undefined);
  };

  if (!mode) return null;

  const title = mode === 'create'
    ? '🏠 Create Room'
    : mode === 'join'
    ? (invited ? '💌 Room Invite' : '🔗 Join Room')
    : '🌐 Play Online';
  const btnLabel = isSubmitting
    ? (mode === 'create' ? 'Creating...' : mode === 'join' ? 'Joining...' : 'Searching...')
    : (mode === 'create' ? 'Create' : mode === 'join' ? 'Join Room' : 'Find Match');
  const displayError = error || localError;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm" onClick={e => { if (e.target === e.currentTarget && !isSubmitting) onClose(); }}>
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="bg-slate-900 border border-slate-700 rounded-2xl p-8 w-full max-w-sm"
      >
        <h2 className="text-2xl font-black text-white mb-2">{title}</h2>
        {invited && mode === 'join' && (
          <p className="text-sm text-orange-300 mb-4">
            You were invited to room <span className="font-mono font-bold text-white">{code}</span>! Enter your name to jump in.
          </p>
        )}
        {!invited && <div className="mb-4" />}
        {displayError && <div className="mb-4 px-4 py-3 bg-red-900/40 border border-red-700 rounded-xl text-red-300 text-sm">{displayError}</div>}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-slate-400 text-sm mb-1.5">Your Name</label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              maxLength={16}
              placeholder="Enter your name..."
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-orange-500"
            />
          </div>
          {mode === 'join' && (
            <div>
              <label className="block text-slate-400 text-sm mb-1.5">Room Code</label>
              <input
                type="text"
                value={code}
                onChange={e => setCode(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="XXXXXX"
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-white placeholder-slate-500 font-mono tracking-widest text-xl text-center focus:outline-none focus:border-orange-500"
              />
            </div>
          )}
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition-colors">Cancel</button>
            <motion.button
              type="submit"
              disabled={isSubmitting}
              whileHover={isSubmitting ? undefined : { scale: 1.03 }}
              whileTap={isSubmitting ? undefined : { scale: 0.97 }}
              className={`flex-1 py-3 rounded-xl bg-gradient-to-r from-orange-600 to-red-600 text-white font-bold ${isSubmitting ? 'opacity-70 cursor-wait' : ''}`}
            >
              {btnLabel}
            </motion.button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};

const BombParty: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const invitedRoomCode = (searchParams.get('room') || '').trim().toUpperCase();
  const [screen, setScreen] = useState<AppScreen>('menu');
  const [joinMode, setJoinMode] = useState<'create' | 'join' | 'public' | null>(() => (invitedRoomCode ? 'join' : null));
  const [isJoining, setIsJoining] = useState(false);
  const [inviteHandled, setInviteHandled] = useState(false);
  const [showHowToPlay, setShowHowToPlay] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [playerColorMap, setPlayerColorMap] = useState<Record<string, string>>({});

  const lastMoveRef = useRef<number>(0);
  const gamePhaseRef = useRef<string>('lobby');

  const {
    roomState,
    gameState,
    myId,
    activeExplosions,
    countdown,
    error,
    connectionStatus,
    transportMode,
    chatMessages,
    winnerId,
    winnerName,
    createRoom,
    joinRoom,
    joinPublic,
    startGame,
    sendMove,
    placeBomb,
    detonateBombs,
    sendChat,
    changeMap,
    playAgain,
    leaveRoom,
    reconnect,
    clearError,
  } = useGameSocket();

  // Track game phase in ref for keyboard handler
  useEffect(() => {
    gamePhaseRef.current = gameState?.phase || 'lobby';
  }, [gameState?.phase]);

  // Transition between menu, lobby, game, and gameover
  useEffect(() => {
    if (gameState?.phase === 'gameover' || (winnerId != null && screen === 'game')) {
      if (screen !== 'gameover') setScreen('gameover');
    } else if (gameState && winnerId == null) {
      if (screen !== 'game') setScreen('game');
    } else if (roomState && !gameState) {
      setIsJoining(false);
      setJoinMode(null);
      if (screen !== 'lobby') setScreen('lobby');
      if (roomState.roomCode && searchParams.get('room') !== roomState.roomCode) {
        const next = new URLSearchParams(searchParams);
        next.set('room', roomState.roomCode);
        setSearchParams(next, { replace: true });
      }
    } else if (!roomState && !gameState) {
      if (screen !== 'menu') setScreen('menu');
    }
  }, [roomState, gameState, winnerId, screen, searchParams, setSearchParams]);

  // Stop joining spinner if an error comes back
  useEffect(() => {
    if (error) {
      setIsJoining(false);
    }
  }, [error]);

  // Auto-open join modal when landing with an invite URL (?room=XXXXXX)
  useEffect(() => {
    if (invitedRoomCode && !roomState && !gameState && !inviteHandled && screen === 'menu') {
      setJoinMode('join');
      setInviteHandled(true);
    }
  }, [invitedRoomCode, roomState, gameState, inviteHandled, screen]);

  // Build player color map when room players change
  useEffect(() => {
    if (Array.isArray(roomState?.players)) {
      const map: Record<string, string> = {};
      roomState.players.forEach((p, idx) => {
        map[p.id] = PLAYER_COLORS[idx % PLAYER_COLORS.length];
      });
      setPlayerColorMap(map);
    }
  }, [roomState?.players]);

  // Keyboard controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (screen !== 'game' || !roomState) return;

      const phase = gamePhaseRef.current;
      const myPlayer = myId && gameState?.players[myId];
      if (phase !== 'playing' || !myPlayer?.alive) return;

      const roomCode = roomState.roomCode;
      const now = Date.now();

      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          e.preventDefault();
          if (now - lastMoveRef.current >= MOVE_THROTTLE_MS) {
            lastMoveRef.current = now;
            sendMove('up', roomCode);
          }
          break;
        case 'KeyS':
        case 'ArrowDown':
          e.preventDefault();
          if (now - lastMoveRef.current >= MOVE_THROTTLE_MS) {
            lastMoveRef.current = now;
            sendMove('down', roomCode);
          }
          break;
        case 'KeyA':
        case 'ArrowLeft':
          e.preventDefault();
          if (now - lastMoveRef.current >= MOVE_THROTTLE_MS) {
            lastMoveRef.current = now;
            sendMove('left', roomCode);
          }
          break;
        case 'KeyD':
        case 'ArrowRight':
          e.preventDefault();
          if (now - lastMoveRef.current >= MOVE_THROTTLE_MS) {
            lastMoveRef.current = now;
            sendMove('right', roomCode);
          }
          break;
        case 'Space':
          e.preventDefault();
          placeBomb(roomCode);
          break;
        case 'KeyE':
          e.preventDefault();
          detonateBombs(roomCode);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [screen, roomState, myId, gameState, sendMove, placeBomb, detonateBombs]);

  const handleJoinSubmit = (name: string, code?: string) => {
    setIsJoining(true);
    if (joinMode === 'create') createRoom(name, true);
    else if (joinMode === 'join' && code) joinRoom(name, code);
    else if (joinMode === 'public') joinPublic(name);
  };

  const handleStartGame = () => {
    if (roomState) startGame(roomState.roomCode);
  };

  const handleLeave = () => {
    leaveRoom(roomState?.roomCode);
    setPlayerColorMap({});
    const next = new URLSearchParams(searchParams);
    next.delete('room');
    setSearchParams(next, { replace: true });
    setScreen('menu');
  };

  const handlePlayAgain = () => {
    if (roomState) {
      playAgain(roomState.roomCode);
      setScreen('lobby');
    } else {
      leaveRoom();
      setScreen('menu');
    }
  };

  const handleChat = (text: string) => {
    if (roomState) sendChat(roomState.roomCode, text);
  };

  const handleChangeMap = (mapId: string) => {
    if (roomState) changeMap(mapId);
  };

  return (
    <div className="fixed inset-0 bg-[#0d0d1a] overflow-y-auto" style={{ zIndex: 100 }}>
      <AnimatePresence mode="wait">
        {screen === 'menu' && (
          <motion.div key="menu" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="w-full h-full">
            <MainMenu
              connectionStatus={connectionStatus}
              transportMode={transportMode}
              onPlayOnline={() => { clearError(); setIsJoining(false); setJoinMode('public'); }}
              onCreateRoom={() => { clearError(); setIsJoining(false); setJoinMode('create'); }}
              onJoinRoom={() => { clearError(); setIsJoining(false); setJoinMode('join'); }}
              onHowToPlay={() => setShowHowToPlay(true)}
              onSettings={() => setShowSettings(true)}
              onReconnect={reconnect}
            />
          </motion.div>
        )}

        {screen === 'lobby' && roomState && (
          <motion.div key="lobby" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="w-full h-full">
            <Lobby
              roomState={roomState}
              myId={myId}
              transportMode={transportMode}
              onStartGame={handleStartGame}
              onLeave={handleLeave}
              onChat={handleChat}
              onChangeMap={handleChangeMap}
              chatMessages={chatMessages}
            />
          </motion.div>
        )}

        {screen === 'game' && gameState && (
          <motion.div key="game" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="w-full h-full relative flex items-center justify-center bg-[#0d0d1a]">
            <GameCanvas
              gameState={gameState}
              myId={myId}
              activeExplosions={activeExplosions}
              playerColorMap={playerColorMap}
            />
            <HUD
              gameState={gameState}
              myId={myId}
              countdown={countdown}
              playerColorMap={playerColorMap}
            />
          </motion.div>
        )}

        {screen === 'gameover' && (
          <motion.div key="gameover" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="w-full h-full">
            <GameOverScreen
              gameState={gameState}
              myId={myId}
              winnerId={winnerId}
              winnerName={winnerName}
              onPlayAgain={handlePlayAgain}
              onMainMenu={handleLeave}
              playerColorMap={playerColorMap}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Join/Create Modal */}
      {joinMode && (
        <JoinModal
          mode={joinMode}
          initialCode={joinMode === 'join' ? invitedRoomCode : ''}
          invited={Boolean(invitedRoomCode && joinMode === 'join')}
          isSubmitting={isJoining}
          onClose={() => {
            if (isJoining) leaveRoom();
            setIsJoining(false);
            clearError();
            setJoinMode(null);
          }}
          onSubmit={handleJoinSubmit}
          error={error}
        />
      )}

      {/* How to play modal */}
      {showHowToPlay && <HowToPlay onClose={() => setShowHowToPlay(false)} />}

      {/* Settings modal */}
      {showSettings && <SettingsModal transportMode={transportMode} onClose={() => setShowSettings(false)} />}
    </div>
  );
};

export default BombParty;
