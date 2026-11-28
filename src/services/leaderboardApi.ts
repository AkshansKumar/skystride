import type { LeaderboardEntry } from '../game/types';

const PERSONAL_BEST_KEY = 'skystride_personal_best_v1';
const LAST_CALLSIGN_KEY = 'skystride_callsign_v1';
const CALLSIGN_REGEX = /^[A-Za-z0-9 _-]{2,16}$/;

export function getPersonalBest(): number {
  try {
    const raw = window.localStorage.getItem(PERSONAL_BEST_KEY);
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
  } catch {
    return 0;
  }
}

export function savePersonalBest(score: number): boolean {
  const rounded = Math.max(0, Math.round(score));
  const current = getPersonalBest();
  if (rounded > current) {
    try {
      window.localStorage.setItem(PERSONAL_BEST_KEY, String(rounded));
    } catch {
      // ignore storage quota errors
    }
    return true;
  }
  return false;
}

export function getSavedCallsign(): string {
  try {
    return window.localStorage.getItem(LAST_CALLSIGN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveCallsign(name: string): void {
  try {
    window.localStorage.setItem(LAST_CALLSIGN_KEY, name.trim().toUpperCase());
  } catch {
    // ignore storage errors
  }
}

export function validateCallsign(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < 2) return 'Enter at least 2 characters for your runner callsign.';
  if (trimmed.length > 16) return 'Callsign must be 16 characters or fewer.';
  if (!CALLSIGN_REGEX.test(trimmed)) {
    return 'Use only letters, numbers, spaces, underscores, or hyphens.';
  }
  return null;
}

export async function fetchGlobalLeaderboard(): Promise<LeaderboardEntry[]> {
  const res = await fetch('/api/leaderboard', {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error('Could not load global leaderboard.');
  }
  const data = (await res.json()) as { entries?: LeaderboardEntry[] };
  return Array.isArray(data.entries) ? data.entries : [];
}

export async function submitGlobalScore(payload: {
  playerName: string;
  score: number;
  distance: number;
  maxCombo: number;
  peakSpeed: number;
  device: 'mobile' | 'desktop';
}): Promise<{ entry: LeaderboardEntry; rank: number; entries: LeaderboardEntry[] }> {
  const validationError = validateCallsign(payload.playerName);
  if (validationError) {
    throw new Error(validationError);
  }

  const res = await fetch('/api/leaderboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json()) as {
    error?: string;
    entry?: LeaderboardEntry;
    rank?: number;
    entries?: LeaderboardEntry[];
  };

  if (!res.ok || !data.entry) {
    throw new Error(data.error || 'Could not submit score.');
  }

  saveCallsign(payload.playerName);
  return {
    entry: data.entry,
    rank: data.rank ?? 1,
    entries: Array.isArray(data.entries) ? data.entries : [],
  };
}
