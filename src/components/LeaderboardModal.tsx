import { useEffect, useState } from 'react';
import { Monitor, RefreshCw, Smartphone, Trophy, X } from 'lucide-react';
import type { LeaderboardEntry } from '../game/types';
import { fetchGlobalLeaderboard } from '../services/leaderboardApi';

interface LeaderboardModalProps {
  open: boolean;
  highlightId?: string | null;
  onClose: () => void;
}

export function LeaderboardModal({
  open,
  highlightId,
  onClose,
}: LeaderboardModalProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchGlobalLeaderboard();
      setEntries(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch leaderboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void load();
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global High-Score Leaderboard"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#111111]/60 p-4"
    >
      <div className="pop-panel flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden">
        {/* Pop-Yellow Comic Header */}
        <div className="pop-halftone-yellow flex items-center justify-between border-b-[3px] border-[#111111] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 stroke-[2.5] text-[#e62429]" />
            <h2 className="font-display text-xl tracking-wide text-[#111111] uppercase sm:text-2xl">
              Global Leaderboard
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              aria-label="Refresh leaderboard"
              className="pop-btn inline-flex h-10 w-10 items-center justify-center bg-[#ffffff] text-[#111111] hover:bg-[#fff6c2]"
            >
              <RefreshCw className={`h-4 w-4 stroke-[2.5] ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close leaderboard"
              className="pop-btn inline-flex h-10 w-10 items-center justify-center bg-[#ffffff] text-[#111111] hover:bg-[#e62429] hover:text-white"
            >
              <X className="h-5 w-5 stroke-[2.75]" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto bg-[#ffffff] p-4 sm:p-5">
          {loading && entries.length === 0 ? (
            <div className="py-12 text-center text-sm font-bold text-[#555555]">
              Loading global high scores...
            </div>
          ) : error ? (
            <div className="border-2 border-[#111111] bg-[#fff5f5] p-4 text-center text-sm font-bold text-[#e62429]">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="pop-btn mt-3 bg-[#e62429] px-4 py-2 font-display text-xs text-white uppercase"
              >
                Retry
              </button>
            </div>
          ) : entries.length === 0 ? (
            <div className="py-12 text-center text-sm font-bold text-[#555555]">
              No runs posted yet. Complete a run to claim the top rank.
            </div>
          ) : (
            <div className="overflow-x-auto border-2 border-[#111111]">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-[#111111] bg-[#fffdf5] font-display text-[11px] text-[#111111] uppercase">
                    <th className="px-3 py-2.5">Rank</th>
                    <th className="px-3 py-2.5">Runner</th>
                    <th className="px-3 py-2.5 text-right">Score</th>
                    <th className="px-3 py-2.5 text-right">Distance</th>
                    <th className="hidden px-3 py-2.5 text-right sm:table-cell">Max Combo</th>
                    <th className="px-3 py-2.5 text-right">Mode</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111111]/15">
                  {entries.map((entry, idx) => {
                    const isHighlighted = highlightId && entry.id === highlightId;
                    const rank = idx + 1;
                    return (
                      <tr
                        key={entry.id}
                        className={
                          isHighlighted
                            ? 'bg-[#ffe135] text-[#111111]'
                            : 'bg-[#ffffff] text-[#111111] hover:bg-[#fffdf5]'
                        }
                      >
                        <td className="px-3 py-2.5 font-mono-num font-extrabold">
                          <span
                            className={
                              rank === 1
                                ? 'inline-block border-2 border-[#111111] bg-[#e62429] px-1.5 py-0.5 text-xs text-white'
                                : rank <= 3
                                  ? 'inline-block border-2 border-[#111111] bg-[#ffe135] px-1.5 py-0.5 text-xs text-[#111111]'
                                  : 'text-xs text-[#555555]'
                            }
                          >
                            #{rank}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-display text-sm tracking-wide">
                          {entry.playerName}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num font-extrabold text-[#111111]">
                          {entry.score.toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num text-xs font-bold text-[#444444]">
                          {entry.distance} m
                        </td>
                        <td className="hidden px-3 py-2.5 text-right font-mono-num text-xs font-extrabold text-[#e62429] sm:table-cell">
                          x{entry.maxCombo}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <span
                            className="inline-flex items-center justify-end text-[#111111]"
                            title={entry.device === 'mobile' ? 'Mobile Touch' : 'Desktop PC'}
                          >
                            {entry.device === 'mobile' ? (
                              <Smartphone className="h-4 w-4 stroke-[2.25]" />
                            ) : (
                              <Monitor className="h-4 w-4 stroke-[2.25]" />
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
