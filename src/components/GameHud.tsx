import { Pause } from 'lucide-react';
import type { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  touchEnabled: boolean;
  pointerLocked: boolean;
  onPause: () => void;
}

export function GameHud({
  hud,
  touchEnabled,
  pointerLocked,
  onPause,
}: GameHudProps) {
  const speedKmh = Math.round(hud.speed * 3.6);
  const dashPct = Math.round(hud.dashReadyRatio * 100);
  const flowPct = Math.round(hud.flowRatio * 100);

  const stanceSubtitle = hud.wallSliding
    ? 'SIDE SLIDE — JUMP TO LAUNCH!'
    : hud.wallRunning
      ? 'WALL RUN — HOLD SLIDE TO GRIND · JUMP TO LAUNCH'
      : hud.sliding
        ? 'SLIDING'
        : '';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
      {/* Top Row: Pop-Art Score Block (Left) + Minimal Pause Button ONLY (Right — no fullscreen during run) */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Minimalist Pop-Art Score & Speed Panel */}
        <div
          className="pop-box flex flex-col gap-1.5 bg-[#ffffff] px-3.5 py-2.5"
          data-testid="hud-score-panel"
        >
          <div className="flex items-center gap-3">
            <div>
              <div className="text-[10px] font-extrabold tracking-wider text-[#e62429] uppercase">
                Score
              </div>
              <div
                className="font-display font-mono-num text-2xl leading-none text-[#111111] sm:text-3xl"
                data-testid="hud-score"
              >
                {hud.score.toLocaleString()}
              </div>
            </div>

            {hud.combo > 1 && (
              <div className="flex flex-col border-l-2 border-[#111111] pl-2.5">
                <span className="inline-block -skew-x-6 border-2 border-[#111111] bg-[#ffe135] px-1.5 py-0.5 font-display font-mono-num text-sm leading-none text-[#111111]">
                  x{hud.combo}
                </span>
                <div className="mt-1.5 h-2 w-14 overflow-hidden border border-[#111111] bg-[#fffdf5]">
                  <div
                    className="h-full origin-left bg-[#e62429] transition-transform duration-100"
                    style={{ transform: `scaleX(${Math.max(0.05, flowPct / 100)})` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 border-t-2 border-[#111111]/15 pt-1 text-xs font-extrabold text-[#111111]">
            <span className="font-mono-num" data-testid="hud-distance">
              {hud.distance} m
            </span>
            <span aria-hidden="true" className="text-[#e62429]">
              /
            </span>
            <span className="font-mono-num" data-testid="hud-speed">
              {speedKmh} km/h
            </span>
          </div>
        </div>

        {/* Top-Right: Crisp Pop-Art Pause Button Only */}
        <div className="pointer-events-auto flex items-center">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game"
            title="Pause (P / Esc)"
            className="pop-btn inline-flex h-11 w-11 items-center justify-center bg-[#ffffff] text-[#111111] hover:bg-[#ffe135] sm:h-12 sm:w-12"
          >
            <Pause className="h-5 w-5 stroke-[2.75]" />
          </button>
        </div>
      </div>

      {/* Upper-Center Comic Pop-Art Action Subtitle (Trick Callout — unobstructed sightline above reticle!) */}
      {hud.calloutText && (
        <div className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 sm:top-24">
          <div
            key={hud.calloutSeq}
            data-testid="hud-callout"
            className="comic-callout-pop pop-halftone-yellow flex items-center gap-2.5 border-[3px] border-[#111111] px-4 py-1.5 shadow-[6px_6px_0_#111111]"
          >
            <span className="font-display text-sm tracking-wide text-[#111111] uppercase sm:text-base">
              {hud.calloutText}!
            </span>
            {hud.calloutPoints > 0 && (
              <span className="border-2 border-[#111111] bg-[#e62429] px-2 py-0.5 font-mono-num text-xs font-extrabold text-white">
                +{hud.calloutPoints}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Exact Center Minimalist Ink-Outlined Reticle */}
      <div className="pointer-events-none fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
        <svg
          viewBox="0 0 36 36"
          className={`h-8 w-8 transition-transform duration-150 ${
            hud.wallRunning ? 'scale-125' : hud.sliding ? 'scale-90' : 'scale-100'
          }`}
          aria-hidden="true"
        >
          <circle
            cx="18"
            cy="18"
            r="3.2"
            fill={hud.wallRunning ? '#e62429' : hud.dashReadyRatio >= 0.99 ? '#ffe135' : '#ffffff'}
            stroke="#111111"
            strokeWidth="2"
          />
          <line x1="18" y1="5" x2="18" y2="11" stroke="#111111" strokeWidth="3.5" strokeLinecap="square" />
          <line x1="18" y1="5" x2="18" y2="11" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="square" />
          <line x1="18" y1="25" x2="18" y2="31" stroke="#111111" strokeWidth="3.5" strokeLinecap="square" />
          <line x1="18" y1="25" x2="18" y2="31" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="square" />
          <line x1="5" y1="18" x2="11" y2="18" stroke="#111111" strokeWidth="3.5" strokeLinecap="square" />
          <line x1="5" y1="18" x2="11" y2="18" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="square" />
          <line x1="25" y1="18" x2="31" y2="18" stroke="#111111" strokeWidth="3.5" strokeLinecap="square" />
          <line x1="25" y1="18" x2="31" y2="18" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="square" />
        </svg>
      </div>

      {/* Bottom Center: Comic Narrator Stance Subtitle + Pop-Art Dash Meter */}
      <div className="flex flex-col items-center gap-2.5 pb-1">
        {/* Comic Caption Box for Active Stance Subtitles (Wall Run / Side Slide / Sliding) */}
        {stanceSubtitle && (
          <div
            data-testid="hud-subtitle"
            className="pop-halftone-yellow -skew-x-6 border-[3px] border-[#111111] border-l-[8px] border-l-[#e62429] px-4 py-1.5 shadow-[5px_5px_0_#111111]"
          >
            <span className="inline-block skew-x-6 font-display text-xs tracking-wider text-[#111111] uppercase sm:text-sm">
              {stanceSubtitle}
            </span>
          </div>
        )}

        {/* Desktop Dash Meter & Comic Narrator Control Caption */}
        {!touchEnabled && (
          <>
            <div className="pop-box flex items-center gap-2.5 bg-[#ffffff] px-3 py-1.5">
              <span className="font-display text-[11px] tracking-wider text-[#111111] uppercase">
                Dash
              </span>
              <div className="h-2.5 w-24 overflow-hidden border-2 border-[#111111] bg-[#fffdf5]">
                <div
                  className={`h-full origin-left transition-transform duration-100 ${
                    dashPct >= 100 ? 'bg-[#e62429]' : 'bg-[#ffe135]'
                  }`}
                  style={{ transform: `scaleX(${hud.dashReadyRatio})` }}
                />
              </div>
              <span
                className={`font-mono-num text-[11px] font-extrabold ${
                  dashPct >= 100 ? 'text-[#e62429]' : 'text-[#111111]'
                }`}
              >
                {dashPct >= 100 ? 'RDY' : `${dashPct}%`}
              </span>
            </div>

            {!pointerLocked && !stanceSubtitle && (
              <div
                data-testid="hud-caption"
                className="hidden -skew-x-6 items-center gap-2 border-[2.5px] border-[#111111] border-l-[6px] border-l-[#e62429] bg-[#fffdf5] px-3.5 py-1.5 shadow-[4px_4px_0_#111111] sm:inline-flex"
              >
                <span className="inline-flex skew-x-6 items-center gap-2 text-[11px] font-extrabold tracking-wide text-[#111111] uppercase">
                  <span className="border border-[#111111] bg-[#ffe135] px-1.5 py-0.5 font-display text-[10px] leading-none">
                    CLICK
                  </span>
                  <span>Lock View</span>
                  <span aria-hidden="true" className="text-[#e62429]">/</span>
                  <span className="border border-[#111111] bg-[#ffffff] px-1.5 py-0.5 font-mono-num text-[10px] leading-none">
                    WASD
                  </span>
                  <span>Move</span>
                  <span aria-hidden="true" className="text-[#e62429]">/</span>
                  <span className="border border-[#111111] bg-[#ffffff] px-1.5 py-0.5 font-mono-num text-[10px] leading-none">
                    SPACE
                  </span>
                  <span>Jump</span>
                  <span aria-hidden="true" className="text-[#e62429]">/</span>
                  <span className="border border-[#111111] bg-[#ffffff] px-1.5 py-0.5 font-mono-num text-[10px] leading-none">
                    SHIFT
                  </span>
                  <span>Slide</span>
                  <span aria-hidden="true" className="text-[#e62429]">/</span>
                  <span className="border border-[#111111] bg-[#ffffff] px-1.5 py-0.5 font-mono-num text-[10px] leading-none">
                    E
                  </span>
                  <span>Dash</span>
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
