import { useCallback, useEffect, useRef, useState } from 'react';
import { AboutModal } from './components/AboutModal';
import { GameHud } from './components/GameHud';
import { GameOverModal } from './components/GameOverModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { PauseModal } from './components/PauseModal';
import {
  RESOLUTION_SCALE_MAP,
  SettingsModal,
  type ResolutionPreset,
} from './components/SettingsModal';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { ParkourEngine } from './game/ParkourEngine';
import type { GamePhase, HudSnapshot, RunSummary } from './game/types';
import { getPersonalBest, savePersonalBest } from './services/leaderboardApi';

const INITIAL_HUD: HudSnapshot = {
  score: 0,
  distance: 0,
  speed: 0,
  combo: 1,
  flowRatio: 0,
  dashReadyRatio: 1,
  wallRunning: null,
  wallSliding: false,
  sliding: false,
  calloutText: '',
  calloutPoints: 0,
  calloutSeq: 0,
};

function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.innerWidth <= 900
  );
}

function readInitialTouchEnabled(): boolean {
  try {
    const saved = window.localStorage.getItem('skystride_touch');
    if (saved === '1') return true;
    if (saved === '0') return false;
  } catch {
    // ignore storage restrictions
  }
  return detectMobileDevice();
}

function readInitialSensitivity(): number {
  try {
    const saved = parseFloat(window.localStorage.getItem('skystride_sensitivity') ?? '');
    if (!Number.isNaN(saved) && saved >= 0.4 && saved <= 2.5) return saved;
  } catch {
    // ignore
  }
  return 1.0;
}

function readInitialResolution(): ResolutionPreset {
  try {
    const saved = window.localStorage.getItem('skystride_resolution');
    if (saved === 'low' || saved === 'medium' || saved === 'high' || saved === 'ultra') {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'medium';
}

function readInitialShadows(): boolean {
  try {
    const saved = window.localStorage.getItem('skystride_shadows');
    return saved === null ? true : saved === '1';
  } catch {
    return true;
  }
}

function readInitialMuted(): boolean {
  try {
    return window.localStorage.getItem('skystride_muted') === '1';
  } catch {
    return false;
  }
}

function readInitialVolume(): number {
  try {
    const saved = parseFloat(window.localStorage.getItem('skystride_volume') ?? '');
    if (!Number.isNaN(saved) && saved >= 0 && saved <= 1) return saved;
  } catch {
    // ignore
  }
  return 0.85;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ParkourEngine | null>(null);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [personalBest, setPersonalBest] = useState<number>(() => getPersonalBest());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);

  // Persisted Settings State
  const [touchEnabled, setTouchEnabled] = useState<boolean>(() => readInitialTouchEnabled());
  const [sensitivity, setSensitivity] = useState<number>(() => readInitialSensitivity());
  const [resolution, setResolution] = useState<ResolutionPreset>(() => readInitialResolution());
  const [shadowsEnabled, setShadowsEnabled] = useState<boolean>(() => readInitialShadows());
  const [muted, setMuted] = useState<boolean>(() => readInitialMuted());
  const [volume, setVolume] = useState<number>(() => readInitialVolume());

  // Modals
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [highlightEntryId, setHighlightEntryId] = useState<string | null>(null);

  // Refs for stable callbacks inside single-mount Three.js lifecycle
  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;
  const leaderboardOpenRef = useRef<boolean>(leaderboardOpen);
  leaderboardOpenRef.current = leaderboardOpen;
  const settingsOpenRef = useRef<boolean>(settingsOpen);
  settingsOpenRef.current = settingsOpen;
  const aboutOpenRef = useRef<boolean>(aboutOpen);
  aboutOpenRef.current = aboutOpen;
  const touchEnabledRef = useRef<boolean>(touchEnabled);
  touchEnabledRef.current = touchEnabled;

  // Mirror state to document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Auto-enable joystick on mobile viewport widths unless user explicitly disabled it
  useEffect(() => {
    const onResize = () => {
      try {
        if (window.localStorage.getItem('skystride_touch') !== null) return;
      } catch {
        // ignore
      }
      if (window.innerWidth <= 900) {
        setTouchEnabled(true);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Track Fullscreen API state cleanly
  useEffect(() => {
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  // Mount Three.js WebGLRenderer once in isolated sibling container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const initialShadows = readInitialShadows();
    const initialSens = readInitialSensitivity();
    const initialRes = readInitialResolution();
    const initialMuted = readInitialMuted();
    const initialVol = readInitialVolume();

    const engine = new ParkourEngine(
      mount,
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onPhaseChange: (nextPhase) => {
          setPhase(nextPhase);
        },
        onPointerLockChange: (locked) => {
          setPointerLocked(locked);
        },
        onGameOver: (runSummary) => {
          const isNewBest = savePersonalBest(runSummary.score);
          if (isNewBest) {
            setPersonalBest(runSummary.score);
          }
          setSummary({ ...runSummary, isNewPersonalBest: isNewBest });
        },
      },
      initialShadows
    );

    engine.setLookSensitivity(initialSens);
    engine.setResolutionScale(RESOLUTION_SCALE_MAP[initialRes]);
    engine.setMuted(initialMuted);
    engine.setVolume(initialVol);
    engineRef.current = engine;

    // Support ?autostart=1 to jump straight into gameplay
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startNewRun(false, false);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setLeaderboardOpen(false);
    setSettingsOpen(false);
    setAboutOpen(false);
    setSummary(null);
    setHud(INITIAL_HUD);
    const wantLock = !touchEnabledRef.current && window.innerWidth > 900;
    engineRef.current?.startNewRun(wantLock);
  }, []);

  const handleResume = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setSettingsOpen(false);
    const wantLock = !touchEnabledRef.current && window.innerWidth > 900;
    engineRef.current?.resume(wantLock);
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pause();
  }, []);

  const handleReturnTitle = useCallback(() => {
    setLeaderboardOpen(false);
    setSettingsOpen(false);
    setAboutOpen(false);
    setSummary(null);
    engineRef.current?.returnToTitle();
  }, []);

  const handleSetTouchEnabled = useCallback((enabled: boolean) => {
    setTouchEnabled(enabled);
    try {
      window.localStorage.setItem('skystride_touch', enabled ? '1' : '0');
    } catch {
      // ignore
    }
  }, []);

  const handleChangeSensitivity = useCallback((value: number) => {
    setSensitivity(value);
    try {
      window.localStorage.setItem('skystride_sensitivity', String(value));
    } catch {
      // ignore
    }
    engineRef.current?.setLookSensitivity(value);
  }, []);

  const handleChangeResolution = useCallback((preset: ResolutionPreset) => {
    setResolution(preset);
    try {
      window.localStorage.setItem('skystride_resolution', preset);
    } catch {
      // ignore
    }
    engineRef.current?.setResolutionScale(RESOLUTION_SCALE_MAP[preset]);
  }, []);

  const handleSetShadowsEnabled = useCallback((enabled: boolean) => {
    setShadowsEnabled(enabled);
    try {
      window.localStorage.setItem('skystride_shadows', enabled ? '1' : '0');
    } catch {
      // ignore
    }
    engineRef.current?.setShadowsEnabled(enabled);
  }, []);

  const handleSetMuted = useCallback((nextMuted: boolean) => {
    setMuted(nextMuted);
    try {
      window.localStorage.setItem('skystride_muted', nextMuted ? '1' : '0');
    } catch {
      // ignore
    }
    engineRef.current?.setMuted(nextMuted);
  }, []);

  const handleChangeVolume = useCallback((nextVolume: number) => {
    setVolume(nextVolume);
    try {
      window.localStorage.setItem('skystride_volume', String(nextVolume));
    } catch {
      // ignore
    }
    engineRef.current?.setVolume(nextVolume);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element;
      webkitExitFullscreen?: () => Promise<void>;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };

    const active = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    if (active) {
      try {
        if (doc.exitFullscreen) {
          void doc.exitFullscreen().catch(() => {});
        } else if (doc.webkitExitFullscreen) {
          void doc.webkitExitFullscreen();
        }
      } catch {
        // ignore fullscreen restrictions
      }
    } else {
      try {
        if (root.requestFullscreen) {
          void root.requestFullscreen().catch(() => {});
        } else if (root.webkitRequestFullscreen) {
          void root.webkitRequestFullscreen();
        }
      } catch {
        // ignore fullscreen restrictions
      }
    }
  }, []);

  const handleOpenLeaderboard = useCallback((highlightId?: string) => {
    setHighlightEntryId(highlightId ?? null);
    setLeaderboardOpen(true);
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (leaderboardOpenRef.current || settingsOpenRef.current || aboutOpenRef.current) {
        if (e.code === 'Escape') {
          setLeaderboardOpen(false);
          setSettingsOpen(false);
          setAboutOpen(false);
        }
        return;
      }

      if (e.code === 'KeyM') {
        handleSetMuted(!muted);
        return;
      }

      const cur = phaseRef.current;
      if (cur === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleStart();
      } else if (cur === 'playing' && (e.code === 'Escape' || e.code === 'KeyP')) {
        e.preventDefault();
        handlePause();
      } else if (cur === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          handleResume();
        } else if (e.code === 'KeyR') {
          e.preventDefault();
          handleStart();
        }
      } else if (cur === 'gameover' && e.code === 'KeyR') {
        e.preventDefault();
        handleStart();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePause, handleResume, handleSetMuted, handleStart, muted]);

  // Touch controls stable handlers
  const handleTouchMove = useCallback((right: number, forward: number) => {
    engineRef.current?.setTouchMove(right, forward);
  }, []);

  const handleTouchLook = useCallback((dx: number, dy: number) => {
    engineRef.current?.addLookDelta(dx, dy);
  }, []);

  const handleTouchJump = useCallback((down: boolean) => {
    engineRef.current?.setTouchJump(down);
  }, []);

  const handleTouchSlide = useCallback((down: boolean) => {
    engineRef.current?.setTouchSlide(down);
  }, []);

  const handleTouchDash = useCallback(() => {
    engineRef.current?.triggerTouchDash();
  }, []);

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#fffdf5]">
      {/* Isolated WebGL Mount Container (never re-rendered by React HUD updates) */}
      <div
        ref={canvasMountRef}
        data-testid="parkour-canvas-mount"
        className="fixed inset-0 h-full w-full"
      />

      {/* Minimalist Pop-Art Title Screen */}
      {phase === 'title' && (
        <TitleScreen
          isFullscreen={isFullscreen}
          onStart={handleStart}
          onOpenLeaderboard={() => handleOpenLeaderboard()}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenAbout={() => setAboutOpen(true)}
          onToggleFullscreen={handleToggleFullscreen}
        />
      )}

      {/* Active Gameplay Pop-Art HUD & Optional Mobile Touch Controls */}
      {phase === 'playing' && (
        <>
          <GameHud
            hud={hud}
            touchEnabled={touchEnabled}
            pointerLocked={pointerLocked}
            onPause={handlePause}
          />
          {touchEnabled && (
            <TouchControls
              dashReadyRatio={hud.dashReadyRatio}
              onMove={handleTouchMove}
              onLookDelta={handleTouchLook}
              onJumpChange={handleTouchJump}
              onSlideChange={handleTouchSlide}
              onDash={handleTouchDash}
            />
          )}
        </>
      )}

      {/* Pause Modal (with Top-Right Fullscreen Icon & Settings) */}
      {phase === 'paused' && (
        <PauseModal
          score={hud.score}
          distance={hud.distance}
          isFullscreen={isFullscreen}
          onResume={handleResume}
          onRestart={handleStart}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenLeaderboard={() => handleOpenLeaderboard()}
          onToggleFullscreen={handleToggleFullscreen}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {/* Game Over Modal with Global Leaderboard Submission */}
      {phase === 'gameover' && summary && (
        <GameOverModal
          summary={summary}
          personalBest={personalBest}
          device={touchEnabled ? 'mobile' : 'desktop'}
          onRestart={handleStart}
          onReturnTitle={handleReturnTitle}
          onOpenLeaderboard={(entryId) => handleOpenLeaderboard(entryId)}
        />
      )}

      {/* Settings Modal (Controls / Video / Sound) */}
      <SettingsModal
        open={settingsOpen}
        touchEnabled={touchEnabled}
        sensitivity={sensitivity}
        resolution={resolution}
        shadowsEnabled={shadowsEnabled}
        muted={muted}
        volume={volume}
        onToggleTouch={handleSetTouchEnabled}
        onChangeSensitivity={handleChangeSensitivity}
        onChangeResolution={handleChangeResolution}
        onToggleShadows={handleSetShadowsEnabled}
        onToggleMuted={handleSetMuted}
        onChangeVolume={handleChangeVolume}
        onClose={() => setSettingsOpen(false)}
      />

      {/* About Modal */}
      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />

      {/* Persistent Global High-Score Leaderboard Modal */}
      <LeaderboardModal
        open={leaderboardOpen}
        highlightId={highlightEntryId}
        onClose={() => setLeaderboardOpen(false)}
      />
    </main>
  );
}
