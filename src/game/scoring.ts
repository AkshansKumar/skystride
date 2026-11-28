import type { ParkourEvent, ScoreState } from './types';

export const MAX_COMBO = 8;
export const FLOW_DURATION = 4.8; // seconds before combo decays without momentum/tricks

export function createInitialScoreState(): ScoreState {
  return {
    score: 0,
    distance: 0,
    combo: 1,
    maxCombo: 1,
    flowTimer: 0,
    ringsCollected: 0,
    lastCallout: '',
    lastCalloutPoints: 0,
    calloutAge: 99,
  };
}

export function advanceScoreFromDistance(
  scoreState: ScoreState,
  newDistance: number,
  horizontalSpeed: number,
  dt: number
): void {
  const deltaDist = Math.max(0, newDistance - scoreState.distance);
  if (deltaDist > 0) {
    const distMultiplier = 1 + (scoreState.combo - 1) * 0.25;
    scoreState.score += Math.round(deltaDist * 10 * distMultiplier);
    scoreState.distance = newDistance;
  }

  if (scoreState.combo > 1) {
    const decayRate = horizontalSpeed >= 15 ? 0.45 : 1.1;
    scoreState.flowTimer = Math.max(0, scoreState.flowTimer - (dt * decayRate) / FLOW_DURATION);
    if (scoreState.flowTimer <= 0) {
      scoreState.combo = Math.max(1, scoreState.combo - 1);
      scoreState.flowTimer = scoreState.combo > 1 ? 0.65 : 0;
    }
  } else {
    scoreState.flowTimer = Math.max(0, scoreState.flowTimer - dt * 0.5);
  }

  scoreState.calloutAge += dt;
}

export function applyParkourEventScore(
  scoreState: ScoreState,
  event: ParkourEvent
): { awarded: number; label: string } | null {
  let basePoints = 0;
  let label = '';
  let bumpCombo = false;

  switch (event.type) {
    case 'ring_collect':
      basePoints = 100;
      label = 'SPEED RING';
      bumpCombo = true;
      scoreState.ringsCollected += 1;
      break;
    case 'slide_clear':
      basePoints = 150;
      label = 'SLIDE CLEAR';
      bumpCombo = true;
      break;
    case 'wall_run_start':
      basePoints = 90;
      label = 'WALL RUN';
      bumpCombo = true;
      break;
    case 'wall_slide_start':
      basePoints = 140;
      label = 'BUILDING SIDE SLIDE';
      bumpCombo = true;
      break;
    case 'wall_jump':
      basePoints = 150;
      label = 'WALL LAUNCH';
      bumpCombo = true;
      break;
    case 'launch_pad':
      basePoints = 200;
      label = 'SKYLINE BOOST';
      bumpCombo = true;
      break;
    case 'platform_chain':
      basePoints = 60;
      label = 'ROOFTOP CHAIN';
      bumpCombo = false;
      scoreState.flowTimer = Math.min(1, scoreState.flowTimer + 0.35);
      break;
    case 'vault_boost':
      basePoints = 120;
      label = 'VAULT LEAP';
      bumpCombo = true;
      break;
    case 'dash':
      basePoints = 40;
      label = 'AIR DASH';
      bumpCombo = false;
      scoreState.flowTimer = Math.min(1, scoreState.flowTimer + 0.25);
      break;
    default:
      return null;
  }

  if (bumpCombo) {
    scoreState.combo = Math.min(MAX_COMBO, scoreState.combo + 1);
    scoreState.maxCombo = Math.max(scoreState.maxCombo, scoreState.combo);
    scoreState.flowTimer = 1;
  }

  const awarded = Math.round(basePoints * scoreState.combo);
  scoreState.score += awarded;
  scoreState.lastCallout = label;
  scoreState.lastCalloutPoints = awarded;
  scoreState.calloutAge = 0;
  event.label = label;
  event.points = awarded;

  return { awarded, label };
}
