import { useState } from 'react';
import { Gamepad2, Monitor, Volume2, VolumeX, X } from 'lucide-react';

export type ResolutionPreset = 'low' | 'medium' | 'high' | 'ultra';

export const RESOLUTION_SCALE_MAP: Record<ResolutionPreset, number> = {
  low: 0.65,
  medium: 1.0,
  high: 1.5,
  ultra: 2.0,
};

interface SettingsModalProps {
  open: boolean;
  touchEnabled: boolean;
  sensitivity: number;
  resolution: ResolutionPreset;
  shadowsEnabled: boolean;
  muted: boolean;
  volume: number;
  onToggleTouch: (enabled: boolean) => void;
  onChangeSensitivity: (value: number) => void;
  onChangeResolution: (preset: ResolutionPreset) => void;
  onToggleShadows: (enabled: boolean) => void;
  onToggleMuted: (muted: boolean) => void;
  onChangeVolume: (volume: number) => void;
  onClose: () => void;
}

type SettingsTab = 'controls' | 'video' | 'sound';

const CONTROL_ROWS = [
  { action: 'Move', pc: 'W A S D / Arrows', mobile: 'Left Joystick' },
  { action: 'Look', pc: 'Mouse / Drag', mobile: 'Drag Right Screen' },
  { action: 'Jump / Double Jump', pc: 'Space', mobile: 'Jump Button' },
  { action: 'Slide / Wall Slide', pc: 'Shift / C', mobile: 'Slide Button' },
  { action: 'Air Dash', pc: 'E / Right-Click', mobile: 'Dash Button' },
  { action: 'Pause', pc: 'P / Esc', mobile: 'Pause Button' },
];

const RESOLUTION_OPTIONS: { id: ResolutionPreset; label: string; detail: string }[] = [
  { id: 'low', label: 'Low', detail: '65%' },
  { id: 'medium', label: 'Medium', detail: '100%' },
  { id: 'high', label: 'High', detail: '150%' },
  { id: 'ultra', label: 'Ultra', detail: '200%' },
];

export function SettingsModal({
  open,
  touchEnabled,
  sensitivity,
  resolution,
  shadowsEnabled,
  muted,
  volume,
  onToggleTouch,
  onChangeSensitivity,
  onChangeResolution,
  onToggleShadows,
  onToggleMuted,
  onChangeVolume,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('controls');

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#111111]/60 p-4"
    >
      <div className="pop-panel flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden">
        {/* Pop-Yellow Comic Header Bar */}
        <div className="pop-halftone-yellow flex items-center justify-between border-b-[3px] border-[#111111] px-5 py-4">
          <h2 className="font-display text-2xl tracking-wide text-[#111111] uppercase">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="pop-btn inline-flex h-10 w-10 items-center justify-center bg-[#ffffff] text-[#111111] hover:bg-[#e62429] hover:text-white"
          >
            <X className="h-5 w-5 stroke-[2.75]" />
          </button>
        </div>

        {/* 3 Clean Category Tabs: Controls / Video / Sound */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="grid grid-cols-3 border-b-[3px] border-[#111111] bg-[#fffdf5]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'controls'}
            onClick={() => setTab('controls')}
            className={`inline-flex min-h-[48px] items-center justify-center gap-2 border-r-[2.5px] border-[#111111] px-3 py-3 font-display text-xs tracking-wide uppercase transition-colors sm:text-sm whitespace-nowrap ${
              tab === 'controls'
                ? 'bg-[#e62429] text-white'
                : 'bg-[#ffffff] text-[#111111] hover:bg-[#fff6c2]'
            }`}
          >
            <Gamepad2 className="h-4 w-4 shrink-0 stroke-[2.5]" />
            <span>Controls</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'video'}
            onClick={() => setTab('video')}
            className={`inline-flex min-h-[48px] items-center justify-center gap-2 border-r-[2.5px] border-[#111111] px-3 py-3 font-display text-xs tracking-wide uppercase transition-colors sm:text-sm whitespace-nowrap ${
              tab === 'video'
                ? 'bg-[#e62429] text-white'
                : 'bg-[#ffffff] text-[#111111] hover:bg-[#fff6c2]'
            }`}
          >
            <Monitor className="h-4 w-4 shrink-0 stroke-[2.5]" />
            <span>Video</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'sound'}
            onClick={() => setTab('sound')}
            className={`inline-flex min-h-[48px] items-center justify-center gap-2 px-3 py-3 font-display text-xs tracking-wide uppercase transition-colors sm:text-sm whitespace-nowrap ${
              tab === 'sound'
                ? 'bg-[#e62429] text-white'
                : 'bg-[#ffffff] text-[#111111] hover:bg-[#fff6c2]'
            }`}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 shrink-0 stroke-[2.5]" />
            ) : (
              <Volume2 className="h-4 w-4 shrink-0 stroke-[2.5]" />
            )}
            <span>Sound</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto bg-[#ffffff] p-5 sm:p-6">
          {tab === 'controls' && (
            <div className="space-y-6">
              {/* On-Screen Joystick Enable/Disable */}
              <div className="flex items-center justify-between gap-4 border-b-2 border-[#111111]/15 pb-5">
                <div>
                  <div className="font-display text-sm text-[#111111] uppercase">
                    On-Screen Joystick
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-[#444444]">
                    Automatically enabled on mobile devices.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={touchEnabled}
                  aria-label="Toggle on-screen joystick"
                  onClick={() => onToggleTouch(!touchEnabled)}
                  className={`pop-btn min-h-[42px] min-w-[92px] px-4 py-2 font-display text-xs tracking-wide uppercase whitespace-nowrap ${
                    touchEnabled
                      ? 'bg-[#ffe135] text-[#111111]'
                      : 'bg-[#ffffff] text-[#111111]'
                  }`}
                >
                  {touchEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              {/* Look Sensitivity Slider */}
              <div className="border-b-2 border-[#111111]/15 pb-5">
                <div className="mb-2.5 flex items-center justify-between">
                  <label
                    htmlFor="look-sensitivity-slider"
                    className="font-display text-sm text-[#111111] uppercase"
                  >
                    Look Sensitivity
                  </label>
                  <span
                    className="font-mono-num border-2 border-[#111111] bg-[#ffe135] px-2.5 py-0.5 text-xs font-bold text-[#111111]"
                    data-testid="sensitivity-value"
                  >
                    {sensitivity.toFixed(1)}x
                  </span>
                </div>
                <input
                  id="look-sensitivity-slider"
                  type="range"
                  min={0.4}
                  max={2.5}
                  step={0.1}
                  value={sensitivity}
                  onChange={(e) => onChangeSensitivity(parseFloat(e.target.value))}
                  className="pop-slider w-full"
                />
                <div className="mt-1.5 flex justify-between text-[11px] font-bold text-[#555555]">
                  <span>Slow (0.4x)</span>
                  <span>Default (1.0x)</span>
                  <span>Fast (2.5x)</span>
                </div>
              </div>

              {/* Read-Only Controls Guide (No rebind buttons) */}
              <div>
                <h3 className="mb-3 font-display text-sm text-[#111111] uppercase">
                  Control Guide
                </h3>
                <div className="overflow-x-auto border-2 border-[#111111]">
                  <table className="w-full border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b-2 border-[#111111] bg-[#ffe135] font-display text-[11px] text-[#111111] uppercase">
                        <th className="px-3 py-2">Action</th>
                        <th className="px-3 py-2">PC</th>
                        <th className="px-3 py-2">Mobile</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#111111]/20 bg-[#fffdf5]">
                      {CONTROL_ROWS.map((row) => (
                        <tr key={row.action}>
                          <td className="px-3 py-2 font-bold text-[#111111]">{row.action}</td>
                          <td className="px-3 py-2 font-mono-num text-xs font-semibold text-[#e62429]">
                            {row.pc}
                          </td>
                          <td className="px-3 py-2 font-medium text-[#222222]">{row.mobile}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'video' && (
            <div className="space-y-6">
              {/* Resolution Scale Selector */}
              <div className="border-b-2 border-[#111111]/15 pb-5">
                <div className="mb-1 font-display text-sm text-[#111111] uppercase">
                  Resolution
                </div>
                <p className="mb-3.5 text-xs font-medium text-[#444444]">
                  Lower resolution boosts smoothness on older mobile devices.
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {RESOLUTION_OPTIONS.map((opt) => {
                    const active = resolution === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeResolution(opt.id)}
                        className={`pop-btn flex min-h-[54px] flex-col items-center justify-center px-3 py-2 ${
                          active
                            ? 'bg-[#ffe135] text-[#111111]'
                            : 'bg-[#ffffff] text-[#111111] hover:bg-[#fffdf5]'
                        }`}
                      >
                        <span className="font-display text-xs uppercase">{opt.label}</span>
                        <span className="font-mono-num text-[11px] font-bold text-[#e62429]">
                          {opt.detail}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Shadows Toggle */}
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-display text-sm text-[#111111] uppercase">
                    Shadows
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-[#444444]">
                    Dynamic sunlight shadows across buildings, rooftops, and runner body.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={shadowsEnabled}
                  aria-label="Toggle shadows"
                  onClick={() => onToggleShadows(!shadowsEnabled)}
                  className={`pop-btn min-h-[42px] min-w-[92px] px-4 py-2 font-display text-xs tracking-wide uppercase whitespace-nowrap ${
                    shadowsEnabled
                      ? 'bg-[#ffe135] text-[#111111]'
                      : 'bg-[#ffffff] text-[#111111]'
                  }`}
                >
                  {shadowsEnabled ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          )}

          {tab === 'sound' && (
            <div className="space-y-6">
              {/* Sound Mute Toggle */}
              <div className="flex items-center justify-between gap-4 border-b-2 border-[#111111]/15 pb-5">
                <div>
                  <div className="font-display text-sm text-[#111111] uppercase">
                    Game Audio
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-[#444444]">
                    Footsteps, rooftop wind rush, jumps, wall slides, and dashes.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!muted}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  onClick={() => onToggleMuted(!muted)}
                  className={`pop-btn min-h-[42px] min-w-[92px] px-4 py-2 font-display text-xs tracking-wide uppercase whitespace-nowrap ${
                    !muted
                      ? 'bg-[#ffe135] text-[#111111]'
                      : 'bg-[#e62429] text-white'
                  }`}
                >
                  {muted ? 'Muted' : 'On'}
                </button>
              </div>

              {/* Master Volume Slider */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <label
                    htmlFor="master-volume-slider"
                    className="font-display text-sm text-[#111111] uppercase"
                  >
                    Master Volume
                  </label>
                  <span
                    className="font-mono-num border-2 border-[#111111] bg-[#ffe135] px-2.5 py-0.5 text-xs font-bold text-[#111111]"
                    data-testid="volume-value"
                  >
                    {muted ? '0%' : `${Math.round(volume * 100)}%`}
                  </span>
                </div>
                <input
                  id="master-volume-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    const next = parseFloat(e.target.value);
                    if (muted && next > 0) onToggleMuted(false);
                    onChangeVolume(next);
                  }}
                  className="pop-slider w-full"
                />
                <div className="mt-1.5 flex justify-between text-[11px] font-bold text-[#555555]">
                  <span>0%</span>
                  <span>50%</span>
                  <span>100%</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
