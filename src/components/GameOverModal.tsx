import { useState } from 'react';
import { CheckCircle2, Home, RotateCcw, Send, Trophy } from 'lucide-react';
import type { RunSummary } from '../game/types';
import {
  getSavedCallsign,
  submitGlobalScore,
  validateCallsign,
} from '../services/leaderboardApi';

interface GameOverModalProps {
  summary: RunSummary;
  personalBest: number;
  device: 'mobile' | 'desktop';
  onRestart: () => void;
  onReturnTitle: () => void;
  onOpenLeaderboard: (highlightId?: string) => void;
}

export function GameOverModal({
  summary,
  personalBest,
  device,
  onRestart,
  onReturnTitle,
  onOpenLeaderboard,
}: GameOverModalProps) {
  const [callsign, setCallsign] = useState(() => getSavedCallsign());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRank, setSubmittedRank] = useState<number | null>(null);
  const [submittedEntryId, setSubmittedEntryId] = useState<string | null>(null);

  const canSubmit = summary.score > 0 && submittedRank === null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || submitting) return;

    const validation = validateCallsign(callsign);
    if (validation) {
      setError(validation);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await submitGlobalScore({
        playerName: callsign.trim(),
        score: summary.score,
        distance: summary.distance,
        maxCombo: summary.maxCombo,
        peakSpeed: summary.peakSpeed,
        device,
      });
      setSubmittedRank(res.rank);
      setSubmittedEntryId(res.entry.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit score.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Run Complete Summary"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#111111]/60 p-4"
    >
      <div className="pop-panel w-full max-w-md overflow-hidden">
        {/* Pop-Red Comic Header */}
        <div className="pop-halftone-red flex items-center justify-between gap-3 border-b-[3px] border-[#111111] px-5 py-4">
          <div>
            <h2 className="font-display text-2xl tracking-wide text-white uppercase">
              Run Ended
            </h2>
            <p className="mt-0.5 text-xs font-bold text-[#ffe135]">
              {summary.isNewPersonalBest
                ? 'NEW PERSONAL BEST!'
                : `Personal Best: ${Math.max(personalBest, summary.score).toLocaleString()}`}
            </p>
          </div>
          <div className="border-[2.5px] border-[#111111] bg-[#ffe135] px-3 py-1.5 text-right shadow-[3px_3px_0_#111111]">
            <div className="text-[9px] font-extrabold tracking-wider text-[#111111] uppercase">
              Final Score
            </div>
            <div className="font-display font-mono-num text-2xl leading-none text-[#111111]">
              {summary.score.toLocaleString()}
            </div>
          </div>
        </div>

        <div className="bg-[#ffffff] p-5">
          {/* 3 Tabular Comic Stat Cells */}
          <div className="mb-5 grid grid-cols-3 border-2 border-[#111111] bg-[#fffdf5] text-center">
            <div className="border-r-2 border-[#111111] py-2.5">
              <div className="text-[10px] font-extrabold text-[#555555] uppercase">Distance</div>
              <div className="mt-0.5 font-display font-mono-num text-base text-[#111111]">
                {summary.distance} m
              </div>
            </div>
            <div className="border-r-2 border-[#111111] py-2.5">
              <div className="text-[10px] font-extrabold text-[#555555] uppercase">Peak Speed</div>
              <div className="mt-0.5 font-display font-mono-num text-base text-[#e62429]">
                {Math.round(summary.peakSpeed * 3.6)} km/h
              </div>
            </div>
            <div className="py-2.5">
              <div className="text-[10px] font-extrabold text-[#555555] uppercase">Max Combo</div>
              <div className="mt-0.5 font-display font-mono-num text-base text-[#111111]">
                x{summary.maxCombo}
              </div>
            </div>
          </div>

          {/* Global Leaderboard Score Submission */}
          {summary.score > 0 && (
            <div className="mb-5">
              {submittedRank !== null ? (
                <div className="flex items-center justify-between gap-3 border-2 border-[#111111] bg-[#ffe135] px-4 py-3 text-sm font-bold text-[#111111] shadow-[3px_3px_0_#111111]">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4.5 w-4.5 shrink-0 stroke-[2.5] text-[#e62429]" />
                    <span>
                      Posted globally at{' '}
                      <strong className="font-mono-num text-[#e62429]">#{submittedRank}</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenLeaderboard(submittedEntryId ?? undefined)}
                    className="font-display text-xs text-[#111111] uppercase underline decoration-2 underline-offset-2 hover:text-[#e62429] whitespace-nowrap"
                  >
                    View Board
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="space-y-2">
                  <label
                    htmlFor="runner-callsign"
                    className="block font-display text-xs tracking-wide text-[#111111] uppercase"
                  >
                    Post to Global Leaderboard
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="runner-callsign"
                      type="text"
                      value={callsign}
                      onChange={(e) => {
                        setCallsign(e.target.value);
                        if (error) setError(null);
                      }}
                      maxLength={16}
                      placeholder="Callsign (e.g. NOVA_01)"
                      autoComplete="nickname"
                      className="min-h-[44px] flex-1 border-[2.5px] border-[#111111] bg-[#fffdf5] px-3.5 py-2 text-sm font-bold text-[#111111] placeholder-[#777777] focus:bg-[#ffffff] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="pop-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 bg-[#ffe135] px-4 py-2 font-display text-xs text-[#111111] uppercase hover:bg-[#ffea61] disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <Send className="h-3.5 w-3.5 stroke-[2.5]" />
                      <span>{submitting ? 'Saving...' : 'Save'}</span>
                    </button>
                  </div>
                  {error && (
                    <p role="alert" className="text-xs font-bold text-[#e62429]">
                      {error}
                    </p>
                  )}
                </form>
              )}
            </div>
          )}

          {/* Primary & Secondary Actions */}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="pop-btn inline-flex min-h-[50px] w-full items-center justify-center gap-2 bg-[#e62429] px-5 py-3 font-display text-base tracking-wide text-white uppercase hover:bg-[#f22e33]"
            >
              <RotateCcw className="h-4.5 w-4.5 stroke-[2.5]" />
              <span>Run Again</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onOpenLeaderboard(submittedEntryId ?? undefined)}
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
