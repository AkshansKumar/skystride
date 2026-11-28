import { Mail, User, X } from 'lucide-react';

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

export function AboutModal({ open, onClose }: AboutModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="About SKYSTRIDE"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#111111]/60 p-4"
    >
      <div className="pop-panel flex w-full max-w-lg flex-col overflow-hidden">
        {/* Pop-Red Comic Header */}
        <div className="pop-halftone-red flex items-center justify-between border-b-[3px] border-[#111111] px-5 py-4">
          <h2 className="font-display text-2xl tracking-wide text-white uppercase">
            About SKYSTRIDE
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close about"
            className="pop-btn inline-flex h-10 w-10 items-center justify-center bg-[#ffe135] text-[#111111] hover:bg-[#ffffff]"
          >
            <X className="h-5 w-5 stroke-[2.75]" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 bg-[#ffffff] p-5 sm:p-6">
          <div className="space-y-2.5">
            <h3 className="font-display text-sm tracking-wide text-[#e62429] uppercase">
              The Game
            </h3>
            <p className="text-sm leading-relaxed font-medium text-[#222222]">
              SKYSTRIDE is an endless, high-speed first-person 3D rooftop parkour game set across a sunlit white skyline. Sprint from building to building along curving city corridors, chain jumps, slides, exterior building wall-runs, side-slides, launch ramps, and air dashes to push your combo multiplier and claim a spot on the global leaderboard.
            </p>
            <p className="text-sm leading-relaxed font-medium text-[#444444]">
              Built for smooth performance on both desktop (keyboard & mouse) and mobile (auto on-screen joystick, touch look, and fullscreen support).
            </p>
          </div>

          {/* Creator Credit Block */}
          <div className="border-[2.5px] border-[#111111] bg-[#ffe135] p-4 shadow-[4px_4px_0_#111111]">
            <div className="mb-2.5 font-display text-xs tracking-wide text-[#111111] uppercase">
              Creator
            </div>
            <div className="space-y-2 text-sm font-bold text-[#111111]">
              <div className="flex items-center gap-2.5">
                <User className="h-4 w-4 shrink-0 stroke-[2.5] text-[#e62429]" />
                <span>Akshans Kumar</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 shrink-0 stroke-[2.5] text-[#e62429]" />
                <a
                  href="mailto:akshanskumar95@gmail.com"
                  className="underline decoration-2 underline-offset-2 hover:text-[#e62429] break-all"
                >
                  akshanskumar95@gmail.com
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
