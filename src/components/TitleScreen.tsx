import { Maximize2, Minimize2, Play, Settings, Trophy, Info } from 'lucide-react';

interface TitleScreenProps {
  isFullscreen: boolean;
  onStart: () => void;
  onOpenLeaderboard: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
  onToggleFullscreen: () => void;
}

export function TitleScreen({
  isFullscreen,
  onStart,
  onOpenLeaderboard,
  onOpenSettings,
  onOpenAbout,
  onToggleFullscreen,
}: TitleScreenProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-10">
      {/* Subtle warm comic vignette on left third so crisp white/yellow/red pop-art lockup leaps off the sunlit city */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(102deg, rgba(17, 17, 17, 0.34) 0%, rgba(17, 17, 17, 0.14) 38%, rgba(17, 17, 17, 0.0) 68%)',
        }}
      />

      {/* Top Bar: Top-Right Fullscreen Icon ONLY */}
      <div className="flex items-start justify-end">
        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          className="pop-btn pointer-events-auto inline-flex h-12 w-12 items-center justify-center bg-[#ffe135] text-[#111111] hover:bg-[#ffea61] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e62429]"
        >
          {isFullscreen ? (
            <Minimize2 className="h-5 w-5 stroke-[2.5]" />
          ) : (
            <Maximize2 className="h-5 w-5 stroke-[2.5]" />
          )}
        </button>
      </div>

      {/* Left-Third Minimalist Pop-Art Comic Title & 4 Menu Buttons ONLY */}
      <div className="my-auto w-full max-w-[360px]">
        {/* Pop-Art Comic Wordmark Lockup: SKYSTRIDE */}
        <div className="mb-8 inline-block">
          <div className="relative inline-block -rotate-2 bg-[#ffffff] px-5 py-3.5 border-[3.5px] border-[#111111] shadow-[8px_8px_0_#111111]">
            {/* Bold Pop-Yellow & Red Comic Corner Halftone Accent */}
            <div
              aria-hidden="true"
              className="pop-halftone-yellow absolute -top-2.5 -left-2.5 h-5 w-16 border-2 border-[#111111]"
            />
            <div
              aria-hidden="true"
              className="absolute -right-2.5 -bottom-2.5 h-5 w-12 bg-[#e62429] border-2 border-[#111111]"
            />
            <h1
              className="relative font-display text-4xl leading-none tracking-tight text-[#111111] uppercase sm:text-5xl"
              style={{
                textShadow: '3px 3px 0 #ffe135',
              }}
            >
              SKY<span className="text-[#e62429]">STRIDE</span>
            </h1>
          </div>
        </div>

        {/* Clean 4-Button Pop-Art Menu Stack */}
        <nav
          aria-label="Main Menu"
          className="pointer-events-auto flex w-full max-w-[316px] flex-col gap-3"
        >
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="pop-btn inline-flex min-h-[56px] w-full items-center justify-between gap-4 bg-[#e62429] px-6 py-3.5 font-display text-xl tracking-wide text-white uppercase hover:bg-[#f22e33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffe135] whitespace-nowrap"
          >
            <span>Run</span>
            <Play className="h-5 w-5 shrink-0 fill-current stroke-[2.5]" />
          </button>

          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="pop-btn inline-flex min-h-[50px] w-full items-center justify-between gap-4 bg-[#ffe135] px-5 py-3 font-display text-base tracking-wide text-[#111111] uppercase hover:bg-[#ffea61] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e62429] whitespace-nowrap"
          >
            <span>Global Leaderboard</span>
            <Trophy className="h-4.5 w-4.5 shrink-0 stroke-[2.5]" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="pop-btn inline-flex min-h-[50px] w-full items-center justify-between gap-4 bg-[#ffffff] px-5 py-3 font-display text-base tracking-wide text-[#111111] uppercase hover:bg-[#fff6c2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e62429] whitespace-nowrap"
          >
            <span>Settings</span>
            <Settings className="h-4.5 w-4.5 shrink-0 stroke-[2.5]" />
          </button>

          <button
            type="button"
            onClick={onOpenAbout}
            className="pop-btn inline-flex min-h-[50px] w-full items-center justify-between gap-4 bg-[#ffffff] px-5 py-3 font-display text-base tracking-wide text-[#111111] uppercase hover:bg-[#fff6c2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e62429] whitespace-nowrap"
          >
            <span>About</span>
            <Info className="h-4.5 w-4.5 shrink-0 stroke-[2.5]" />
          </button>
        </nav>
      </div>

      {/* Empty bottom spacer to keep title cleanly centered vertically */}
      <div aria-hidden="true" />
    </div>
  );
}
