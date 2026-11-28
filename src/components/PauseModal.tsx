import {
  Home,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Settings,
  Trophy,
} from 'lucide-react';

interface PauseModalProps {
  score: number;
  distance: number;
  isFullscreen: boolean;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onOpenLeaderboard: () => void;
  onToggleFullscreen: () => void;
  onReturnTitle: () => void;
}

export function PauseModal({
  score,
  distance,
  isFullscreen,
  onResume,
  onRestart,
  onOpenSettings,
  onOpenLeaderboard,
  onToggleFullscreen,
  onReturnTitle,
}: PauseModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Game Paused"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#111111]/60 p-4"
    >
      <div className="pop-panel w-full max-w-sm overflow-hidden">
        {/* Pop-Yellow Comic Header with Top-Right Fullscreen Icon */}
        <div className="pop-halftone-yellow flex items-center justify-between border-b-[3px] border-[#111111] px-5 py-4">
          <h2 className="font-display text-2xl tracking-wide text-[#111111] uppercase">
            Paused
          </h2>

          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="pop-btn inline-flex h-10 w-10 items-center justify-center bg-[#ffffff] text-[#111111] hover:bg-[#e62429] hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4.5 w-4.5 stroke-[2.5]" />
            ) : (
              <Maximize2 className="h-4.5 w-4.5 stroke-[2.5]" />
            )}
          </button>
        </div>

        <div className="bg-[#ffffff] p-5">
          {/* Score & Distance Strip */}
          <div className="mb-5 grid grid-cols-2 border-2 border-[#111111] bg-[#fffdf5]">
            <div className="border-r-2 border-[#111111] px-3.5 py-2.5">
              <div className="text-[10px] font-extrabold tracking-wider text-[#e62429] uppercase">
                Score
              </div>
              <div className="font-display font-mono-num text-xl text-[#111111]">
                {score.toLocaleString()}
              </div>
            </div>
            <div className="px-3.5 py-2.5 text-right">
              <div className="text-[10px] font-extrabold tracking-wider text-[#555555] uppercase">
                Distance
              </div>
              <div className="font-display font-mono-num text-xl text-[#111111]">
                {distance} m
              </div>
            </div>
          </div>

          {/* Action Stack */}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="pop-btn inline-flex min-h-[50px] w-full items-center justify-center gap-2 bg-[#e62429] px-5 py-3 font-display text-base tracking-wide text-white uppercase hover:bg-[#f22e33]"
            >
              <Play className="h-4.5 w-4.5 fill-current stroke-[2.5]" />
              <span>Resume</span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className="pop-btn inline-flex min-h-[46px] w-full items-center justify-center gap-2 bg-[#ffe135] px-4 py-2.5 font-display text-sm tracking-wide text-[#111111] uppercase hover:bg-[#ffea61]"
            >
              <Settings className="h-4 w-4 stroke-[2.5]" />
              <span>Settings</span>
            </button>

            <button
              type="button"
              onClick={onRestart}
              className="pop-btn inline-flex min-h-[46px] w-full items-center justify-center gap-2 bg-[#ffffff] px-4 py-2.5 font-display text-sm tracking-wide text-[#111111] uppercase hover:bg-[#fff6c2]"
            >
              <RotateCcw className="h-4 w-4 stroke-[2.5]" />
              <span>Restart Run</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onOpenLeaderboard}
                className="pop-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 bg-[#ffffff] px-3 py-2.5 font-display text-xs tracking-wide text-[#111111] uppercase hover:bg-[#fff6c2] whitespace-nowrap"
              >
                <Trophy className="h-4 w-4 stroke-[2.5] text-[#e62429]" />
                <span>Leaderboard</span>
              </button>

              <button
                type="button"
                onClick={onReturnTitle}
                className="pop-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 bg-[#ffffff] px-3 py-2.5 font-display text-xs tracking-wide text-[#111111] uppercase hover:bg-[#fff6c2] whitespace-nowrap"
              >
                <Home className="h-4 w-4 stroke-[2.5]" />
                <span>Title</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
