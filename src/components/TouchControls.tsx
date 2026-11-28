import { useCallback, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Zap } from 'lucide-react';

interface TouchControlsProps {
  dashReadyRatio: number;
  onMove: (right: number, forward: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onJumpChange: (down: boolean) => void;
  onSlideChange: (down: boolean) => void;
  onDash: () => void;
}

const JOYSTICK_MAX_RADIUS = 46;

export function TouchControls({
  dashReadyRatio,
  onMove,
  onLookDelta,
  onJumpChange,
  onSlideChange,
  onDash,
}: TouchControlsProps) {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [joyActive, setJoyActive] = useState(false);
  const [jumpActive, setJumpActive] = useState(false);
  const [slideActive, setSlideActive] = useState(false);

  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef({ x: 0, y: 0 });
  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });

  const updateJoystick = useCallback(
    (clientX: number, clientY: number) => {
      const dx = clientX - joyOrigin.current.x;
      const dy = clientY - joyOrigin.current.y;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, JOYSTICK_MAX_RADIUS);
      const angle = Math.atan2(dy, dx);
      const ox = Math.cos(angle) * clamped;
      const oy = Math.sin(angle) * clamped;

      setKnobOffset({ x: ox, y: oy });

      const normX = Math.abs(ox) < 6 ? 0 : ox / JOYSTICK_MAX_RADIUS;
      const normForward = Math.abs(oy) < 6 ? 0 : -oy / JOYSTICK_MAX_RADIUS;
      onMove(normX, normForward);
    },
    [onMove]
  );

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
    setJoyActive(true);
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setJoyActive(false);
    setKnobOffset({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPointerId.current = e.pointerId;
    lookLast.current = { x: e.clientX, y: e.clientY };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lookLast.current.x;
    const dy = e.clientY - lookLast.current.y;
    lookLast.current = { x: e.clientX, y: e.clientY };
    onLookDelta(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    lookPointerId.current = null;
  };

  const dashReady = dashReadyRatio >= 0.99;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-15"
      data-testid="touch-controls-layer"
    >
      {/* Right-half Drag-to-Look Surface (below top HUD bar) */}
      <div
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        aria-label="Drag to look around"
        className="pointer-events-auto fixed top-20 right-0 bottom-0 w-1/2 touch-none"
      />

      {/* Bottom-Left: Minimalist Pop-Art Comic Virtual Thumbstick */}
      <div className="pointer-events-auto fixed bottom-6 left-5 sm:bottom-8 sm:left-8">
        <div
          role="slider"
          aria-label="Movement joystick"
          aria-valuemin={-1}
          aria-valuemax={1}
          aria-valuenow={Math.round((-knobOffset.y / JOYSTICK_MAX_RADIUS) * 100) / 100}
          tabIndex={-1}
          data-testid="virtual-joystick"
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyUp}
          onPointerCancel={handleJoyUp}
          className={`relative flex h-32 w-32 touch-none items-center justify-center rounded-full border-[3px] border-[#111111] shadow-[4px_4px_0_#111111] transition-colors ${
            joyActive ? 'bg-[#ffe135]/85' : 'bg-[#ffffff]/80'
          }`}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2 text-[10px] font-black text-[#111111]"
          >
            ▲
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2 text-[10px] font-black text-[#111111]/60"
          >
            ▼
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 text-[10px] font-black text-[#111111]/60"
          >
            ◀
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-2.5 text-[10px] font-black text-[#111111]/60"
          >
            ▶
          </span>

          <div
            className={`pointer-events-none h-14 w-14 rounded-full border-[3px] border-[#111111] shadow-[2px_2px_0_#111111] transition-colors ${
              joyActive ? 'bg-[#e62429]' : 'bg-[#ffe135]'
            }`}
            style={{
              transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
            }}
          />
        </div>
      </div>

      {/* Bottom-Right: Pop-Art Action Button Cluster (Jump, Slide, Dash) */}
      <div className="pointer-events-auto fixed right-5 bottom-6 flex items-end gap-3 sm:right-8 sm:bottom-8">
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Dash forward"
            data-testid="btn-touch-dash"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onDash();
            }}
            className={`flex h-15 w-15 touch-none flex-col items-center justify-center rounded-full border-[3px] border-[#111111] font-display text-[10px] tracking-wide uppercase shadow-[4px_4px_0_#111111] transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-[1px_1px_0_#111111] ${
              dashReady
                ? 'bg-[#ffe135] text-[#111111]'
                : 'bg-[#ffffff]/85 text-[#555555]'
            }`}
          >
            <Zap className="h-4.5 w-4.5 stroke-[2.5]" />
            <span className="font-mono-num">
              {dashReady ? 'Dash' : `${Math.round(dashReadyRatio * 100)}%`}
            </span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Slide"
            data-testid="btn-touch-slide"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              e.currentTarget.blur();
              setSlideActive(true);
              onSlideChange(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setSlideActive(false);
              onSlideChange(false);
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              setSlideActive(false);
              onSlideChange(false);
            }}
            className={`flex h-16 w-16 touch-none flex-col items-center justify-center rounded-full border-[3px] border-[#111111] font-display text-[10px] tracking-wide uppercase shadow-[4px_4px_0_#111111] transition-transform ${
              slideActive
                ? 'translate-x-[2px] translate-y-[2px] bg-[#ffe135] text-[#111111] shadow-[1px_1px_0_#111111]'
                : 'bg-[#ffffff] text-[#111111]'
            }`}
          >
            <ArrowDown className="h-5 w-5 stroke-[2.75]" />
            <span>Slide</span>
          </button>
        </div>

        {/* Primary Thumb Action: JUMP (Bold Pop Red) */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Jump"
          data-testid="btn-touch-jump"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            e.currentTarget.blur();
            setJumpActive(true);
            onJumpChange(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            setJumpActive(false);
            onJumpChange(false);
          }}
          onPointerCancel={(e) => {
            e.stopPropagation();
            setJumpActive(false);
            onJumpChange(false);
          }}
          className={`flex h-20 w-20 touch-none flex-col items-center justify-center rounded-full border-[3px] border-[#111111] font-display text-xs tracking-wider text-white uppercase shadow-[4px_4px_0_#111111] transition-transform ${
            jumpActive
              ? 'translate-x-[2px] translate-y-[2px] bg-[#c91b20] shadow-[1px_1px_0_#111111]'
              : 'bg-[#e62429]'
          }`}
        >
          <ArrowUp className="h-7 w-7 stroke-[2.8]" />
          <span>Jump</span>
        </button>
      </div>
    </div>
  );
}
