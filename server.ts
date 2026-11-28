import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface StoredLeaderboardEntry {
  id: string;
  playerName: string;
  score: number;
  distance: number;
  maxCombo: number;
  peakSpeed: number;
  device: 'mobile' | 'desktop';
  createdAt: string;
}

const DATA_DIR = path.resolve(__dirname, 'data');
const LEADERBOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');
const MAX_STORED_ENTRIES = 100;
const TOP_LIMIT = 25;

const SEED_ENTRIES: StoredLeaderboardEntry[] = [
  {
    id: 'seed-1',
    playerName: 'KAI_RUNNER',
    score: 18450,
    distance: 612,
    maxCombo: 8,
    peakSpeed: 31.4,
    device: 'desktop',
    createdAt: '2026-11-25T14:22:00.000Z',
  },
  {
    id: 'seed-2',
    playerName: 'SORA_V',
    score: 14280,
    distance: 495,
    maxCombo: 7,
    peakSpeed: 29.8,
    device: 'mobile',
    createdAt: '2026-11-26T09:15:00.000Z',
  },
  {
    id: 'seed-3',
    playerName: 'VEX_STRIDE',
    score: 11640,
    distance: 418,
    maxCombo: 6,
    peakSpeed: 28.5,
    device: 'desktop',
    createdAt: '2026-11-26T18:40:00.000Z',
  },
  {
    id: 'seed-4',
    playerName: 'MIRAE',
    score: 8920,
    distance: 334,
    maxCombo: 5,
    peakSpeed: 26.9,
    device: 'mobile',
    createdAt: '2026-11-27T06:05:00.000Z',
  },
  {
    id: 'seed-5',
    playerName: 'ZENITH_09',
    score: 6410,
    distance: 256,
    maxCombo: 4,
    peakSpeed: 25.1,
    device: 'desktop',
    createdAt: '2026-11-27T16:30:00.000Z',
  },
  {
    id: 'seed-6',
    playerName: 'ECHO_JUMP',
    score: 4150,
    distance: 178,
    maxCombo: 3,
    peakSpeed: 22.8,
    device: 'mobile',
    createdAt: '2026-11-27T21:10:00.000Z',
  },
];

function ensureLeaderboardFile(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(LEADERBOARD_FILE)) {
    fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(SEED_ENTRIES, null, 2), 'utf-8');
  }
}

function readEntries(): StoredLeaderboardEntry[] {
  ensureLeaderboardFile();
  try {
    const raw = fs.readFileSync(LEADERBOARD_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [...SEED_ENTRIES];
    }
    return parsed
      .filter((item): item is StoredLeaderboardEntry => Boolean(item && typeof item.score === 'number' && typeof item.playerName === 'string'))
      .sort((a, b) => b.score - a.score || b.distance - a.distance);
  } catch {
    return [...SEED_ENTRIES];
  }
}

function writeEntries(entries: StoredLeaderboardEntry[]): void {
  ensureLeaderboardFile();
  const sorted = [...entries]
    .sort((a, b) => b.score - a.score || b.distance - a.distance)
    .slice(0, MAX_STORED_ENTRIES);
  const tmpPath = `${LEADERBOARD_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(sorted, null, 2), 'utf-8');
  fs.renameSync(tmpPath, LEADERBOARD_FILE);
}

const NAME_REGEX = /^[A-Za-z0-9 _-]{2,16}$/;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/leaderboard', (_req, res) => {
    try {
      const entries = readEntries();
      res.json({ entries: entries.slice(0, TOP_LIMIT), total: entries.length });
    } catch (err) {
      console.error('Failed to read leaderboard:', err);
      res.status(500).json({ error: 'Unable to load leaderboard right now.' });
    }
  });

  app.post('/api/leaderboard', (req, res) => {
    try {
      const body = req.body ?? {};
      const rawName = typeof body.playerName === 'string' ? body.playerName.trim() : '';
      if (!NAME_REGEX.test(rawName)) {
        res.status(400).json({
          error: 'Callsign must be 2–16 characters (letters, numbers, spaces, _ or -).',
        });
        return;
      }

      const score = Math.round(Number(body.score));
      const distance = Math.round(Number(body.distance));
      const maxCombo = Math.round(Number(body.maxCombo ?? 1));
      const peakSpeed = Math.round(Number(body.peakSpeed ?? 0) * 10) / 10;
      const device: 'mobile' | 'desktop' = body.device === 'mobile' ? 'mobile' : 'desktop';

      if (!Number.isFinite(score) || score <= 0 || score > 5_000_000) {
        res.status(400).json({ error: 'Score must be a valid positive number.' });
        return;
      }
      if (!Number.isFinite(distance) || distance < 0 || distance > 200_000) {
        res.status(400).json({ error: 'Distance must be a valid number.' });
        return;
      }
      if (!Number.isFinite(maxCombo) || maxCombo < 1 || maxCombo > 12) {
        res.status(400).json({ error: 'Combo value is out of range.' });
        return;
      }
      if (!Number.isFinite(peakSpeed) || peakSpeed < 0 || peakSpeed > 120) {
        res.status(400).json({ error: 'Peak speed is out of range.' });
        return;
      }

      const entry: StoredLeaderboardEntry = {
        id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        playerName: rawName.toUpperCase(),
        score,
        distance,
        maxCombo,
        peakSpeed,
        device,
        createdAt: new Date().toISOString(),
      };

      const entries = readEntries();
      entries.push(entry);
      writeEntries(entries);

      const updated = readEntries();
      const rank = updated.findIndex((item) => item.id === entry.id) + 1;

      res.status(201).json({
        entry,
        rank,
        entries: updated.slice(0, TOP_LIMIT),
      });
    } catch (err) {
      console.error('Failed to save leaderboard score:', err);
      res.status(500).json({ error: 'Unable to save score right now.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SKYSTRIDE server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
