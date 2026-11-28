import test from 'node:test';
import assert from 'node:assert/strict';
import { CourseGenerator, forwardFromHeading } from './courseGenerator';
import {
  createInitialPlayerState,
  stepPlayerPhysics,
  SLIDE_EYE_HEIGHT,
  STAND_EYE_HEIGHT,
  WALL_SLIDE_EYE_HEIGHT,
  COYOTE_TIME,
  localToWorldXZ,
} from './physics';
import {
  createInitialScoreState,
  advanceScoreFromDistance,
  applyParkourEventScore,
  MAX_COMBO,
} from './scoring';
import type { CourseSegment, ParkourInput } from './types';

function neutralInput(overrides: Partial<ParkourInput> = {}): ParkourInput {
  return {
    moveForward: 0,
    moveRight: 0,
    yaw: 0,
    pitch: 0,
    jumpJustPressed: false,
    jumpHeld: false,
    slideHeld: false,
    slideJustPressed: false,
    dashJustPressed: false,
    ...overrides,
  };
}

test('CourseGenerator creates curved non-straight building-to-building skyline with varied headings & styles', () => {
  const gen = new CourseGenerator(42);
  const seg0 = gen.generateNext();
  assert.equal(seg0.kind, 'runway');
  assert.ok(seg0.platforms[0].width >= 10, 'opening rooftop should be wide and forgiving');

  const headings = new Set<number>([Math.round(seg0.heading * 100)]);
  const styles = new Set<string>([seg0.platforms[0].style]);
  const kinds = new Set<string>([seg0.kind]);
  let maxAbsX = 0;

  let totalRings = seg0.rings.length;
  for (let i = 1; i < 36; i++) {
    const seg = gen.generateNext();
    kinds.add(seg.kind);
    headings.add(Math.round(seg.heading * 100));
    seg.platforms.forEach((p) => styles.add(p.style));
    maxAbsX = Math.max(maxAbsX, Math.abs(seg.endX));
    totalRings += seg.rings.length;
  }

  assert.equal(totalRings, 0, 'course generator must not spawn coin-like ring collectibles');
  assert.ok(headings.size >= 8, 'course must genuinely curve and turn instead of staying straight');
  assert.ok(maxAbsX >= 18, 'non-straight building route must weave substantially laterally');
  assert.ok(styles.size >= 3, 'buildings should vary across architectural styles');
  assert.ok(kinds.has('building_side_slide'), 'course must include dedicated building side-slide segments');
  assert.ok(gen.getDifficulty(35) > gen.getDifficulty(5), 'difficulty should ramp smoothly');
});

test('Player survives idle on starting rooftop without falling', () => {
  const gen = new CourseGenerator(101);
  const segments = [gen.generateNext(), gen.generateNext()];
  const player = createInitialPlayerState();

  for (let i = 0; i < 240; i++) {
    stepPlayerPhysics(player, neutralInput(), segments, 1 / 60);
  }
  assert.equal(player.dead, false);
  assert.equal(player.grounded, true);
  assert.equal(player.y, 0);
});

test('Player sprints across curved oriented rooftops and accumulates distance & score', () => {
  const angle = 0.45; // turned left ~26 deg
  const { fx, fz } = forwardFromHeading(angle);
  const curvedSeg: CourseSegment = {
    index: 0,
    kind: 'gap_jump',
    startX: 0,
    startY: 0,
    startZ: 0,
    endX: fx * 40,
    endY: 0,
    endZ: fz * 40,
    heading: angle,
    platforms: [
      {
        id: 'p-curved',
        cx: fx * 20,
        cz: fz * 20,
        y: 0,
        width: 10,
        length: 42,
        angle,
        height: 60,
        style: 'glass',
      },
    ],
    wallPanels: [],
    slideGates: [],
    launchPads: [],
    vaults: [],
    rings: [
      { id: 'r0', x: fx * 12, y: 1.6, z: fz * 12, angle, radius: 1.2, collected: false },
    ],
  };

  const player = createInitialPlayerState();
  const score = createInitialScoreState();
  let ringCollected = false;

  for (let i = 0; i < 90; i++) {
    const events = stepPlayerPhysics(
      player,
      neutralInput({ moveForward: 1, yaw: angle }),
      [curvedSeg],
      1 / 60
    );
    for (const ev of events) {
      if (ev.type === 'ring_collect') ringCollected = true;
      applyParkourEventScore(score, ev);
    }
    advanceScoreFromDistance(score, player.courseDistance, Math.hypot(player.vx, player.vz), 1 / 60);
  }

  assert.equal(player.grounded, true, 'player should stay grounded while running along angled rooftop');
  assert.ok(player.courseDistance > 16, 'curved forward progression must accumulate distance');
  assert.equal(ringCollected, true, 'player should collect ring along curved heading');
  assert.ok(score.score > 200);
});

test('Coyote time allows jump shortly after running off a building edge', () => {
  const platformSeg: CourseSegment = {
    index: 0,
    kind: 'runway',
    startX: 0,
    startY: 0,
    startZ: 5,
    endX: 0,
    endY: 0,
    endZ: -5,
    heading: 0,
    platforms: [
      { id: 'p0', cx: 0, cz: 0, y: 0, width: 8, length: 10, angle: 0, height: 50, style: 'concrete' },
    ],
    wallPanels: [],
    slideGates: [],
    launchPads: [],
    vaults: [],
    rings: [],
  };

  const player = createInitialPlayerState();
  player.z = -5.4;
  player.vz = -16;
  stepPlayerPhysics(player, neutralInput({ moveForward: 1 }), [platformSeg], 0.03);
  assert.equal(player.grounded, false);
  assert.ok(player.coyoteTimer > 0 && player.coyoteTimer <= COYOTE_TIME);

  const events = stepPlayerPhysics(
    player,
    neutralInput({ moveForward: 1, jumpJustPressed: true, jumpHeld: true }),
    [platformSeg],
    0.02
  );
  assert.ok(events.some((e) => e.type === 'jump'));
  assert.equal(player.airJumpsLeft, 1);
  assert.ok(player.vy > 9);
});

test('Sliding lowers eye height and clears oriented overhead slide gate', () => {
  const angle = -0.35;
  const { fx, fz } = forwardFromHeading(angle);
  const gateSeg: CourseSegment = {
    index: 0,
    kind: 'slide_gate',
    startX: 0,
    startY: 0,
    startZ: 0,
    endX: fx * 34,
    endY: 0,
    endZ: fz * 34,
    heading: angle,
    platforms: [
      { id: 'p0', cx: fx * 17, cz: fz * 17, y: 0, width: 9, length: 36, angle, height: 60, style: 'terracotta' },
    ],
    wallPanels: [],
    slideGates: [
      { id: 'g0', cx: fx * 14, cz: fz * 14, angle, yClearance: 1.34, yTop: 3.4, width: 8.2, cleared: false },
    ],
    launchPads: [],
    vaults: [],
    rings: [],
  };

  const player = createInitialPlayerState();
  player.x = fx * 7;
  player.z = fz * 7;
  player.vx = fx * 18;
  player.vz = fz * 18;
  let cleared = false;

  for (let i = 0; i < 45; i++) {
    const events = stepPlayerPhysics(
      player,
      neutralInput({ moveForward: 1, yaw: angle, slideHeld: true, slideJustPressed: i === 0 }),
      [gateSeg],
      1 / 60
    );
    if (events.some((e) => e.type === 'slide_clear')) cleared = true;
  }

  assert.ok(player.eyeHeight < STAND_EYE_HEIGHT - 0.5 && player.eyeHeight >= SLIDE_EYE_HEIGHT - 0.05);
  assert.equal(cleared, true);
});

test('Side-of-building Wall Run & Wall Slide latch onto angled skyscraper facade and launch cleanly', () => {
  const angle = 0.3;
  const { fx, fz } = forwardFromHeading(angle);
  const wallCx = fx * 14;
  const wallCz = fz * 14;

  const wallSeg: CourseSegment = {
    index: 0,
    kind: 'building_side_slide',
    startX: 0,
    startY: 0,
    startZ: 0,
    endX: fx * 28,
    endY: 0,
    endZ: fz * 28,
    heading: angle,
    platforms: [],
    wallPanels: [
      {
        id: 'w0',
        side: 'right',
        cx: wallCx,
        cz: wallCz,
        angle,
        yBottom: -2,
        yTop: 8,
        length: 20,
        depth: 12,
        style: 'glass',
      },
    ],
    slideGates: [],
    launchPads: [],
    vaults: [],
    rings: [],
  };

  // Place player airborne right next to the angled building's left-facing inner facade (lx = -0.8)
  const startPos = localToWorldXZ(-0.85, 6, wallCx, wallCz, angle);
  const player = createInitialPlayerState();
  player.grounded = false;
  player.x = startPos.wx;
  player.y = 1.6;
  player.z = startPos.wz;
  player.vx = fx * 18;
  player.vz = fz * 18;

  let latchedRun = false;
  let latchedSlide = false;
  for (let i = 0; i < 20; i++) {
    const events = stepPlayerPhysics(
      player,
      neutralInput({ moveForward: 1, yaw: angle, slideHeld: i >= 6 }),
      [wallSeg],
      1 / 60
    );
    if (events.some((e) => e.type === 'wall_run_start')) latchedRun = true;
    if (events.some((e) => e.type === 'wall_slide_start')) latchedSlide = true;
  }

  assert.equal(latchedRun, true, 'airborne runner beside building wall should latch wall-run');
  assert.equal(latchedSlide, true, 'holding Slide on building side should trigger wall_slide_start');
  assert.equal(player.wallRunning, 'right');
  assert.equal(player.wallSliding, true);
  assert.ok(player.cameraRoll > 0.14, 'right building side-slide should tilt camera strongly');
  assert.ok(player.eyeHeight < STAND_EYE_HEIGHT && player.eyeHeight >= WALL_SLIDE_EYE_HEIGHT - 0.1);

  const jumpEvents = stepPlayerPhysics(
    player,
    neutralInput({ moveForward: 1, yaw: angle, jumpJustPressed: true, jumpHeld: true }),
    [wallSeg],
    1 / 60
  );
  assert.ok(jumpEvents.some((e) => e.type === 'wall_jump'));
  assert.equal(player.wallSliding, false);
});

test('Exterior side of a regular skyscraper supports wall-slide rescue and launch', () => {
  const seg: CourseSegment = {
    index: 0,
    kind: 'gap_jump',
    startX: 0,
    startY: 0,
    startZ: 10,
    endX: 0,
    endY: 0,
    endZ: -10,
    heading: 0,
    platforms: [
      { id: 'b0', cx: 0, cz: 0, y: 0, width: 10, length: 20, angle: 0, height: 60, style: 'glass' },
    ],
    wallPanels: [],
    slideGates: [],
    launchPads: [],
    vaults: [],
    rings: [],
  };

  // Player drops just alongside the right exterior wall (x = +5.7, y = -2.2) while holding Slide
  const player = createInitialPlayerState();
  player.grounded = false;
  player.x = 5.65;
  player.y = -2.2;
  player.z = 4;
  player.vz = -18;

  const events = stepPlayerPhysics(
    player,
    neutralInput({ moveForward: 1, slideHeld: true }),
    [seg],
    1 / 60
  );
  assert.equal(player.wallRunning, 'left');
  assert.equal(player.wallSliding, true);
  assert.ok(events.some((e) => e.type === 'wall_slide_start'));
});

test('Launch pad boosts player along oriented heading and falling triggers defeat', () => {
  const angle = 0.25;
  const { fx, fz } = forwardFromHeading(angle);
  const padSeg: CourseSegment = {
    index: 0,
    kind: 'launch_pad',
    startX: 0,
    startY: 0,
    startZ: 0,
    endX: fx * 15,
    endY: 0,
    endZ: fz * 15,
    heading: angle,
    platforms: [
      { id: 'p0', cx: fx * 7, cz: fz * 7, y: 0, width: 8, length: 15, angle, height: 60, style: 'penthouse' },
    ],
    wallPanels: [],
    slideGates: [],
    launchPads: [
      { id: 'pad0', cx: fx * 10, cz: fz * 10, angle, y: 0, width: 5.4, length: 4.8, boostVy: 22.0, boostSpeed: 29.5, triggered: false },
    ],
    vaults: [],
    rings: [],
  };

  const player = createInitialPlayerState();
  player.x = fx * 9.8;
  player.z = fz * 9.8;
  const padEvents = stepPlayerPhysics(player, neutralInput({ moveForward: 1, yaw: angle, jumpHeld: false }), [padSeg], 1 / 60);
  assert.ok(padEvents.some((e) => e.type === 'launch_pad'));
  assert.ok(player.vy >= 21, 'launch pad should impart strong upward jump velocity');

  // Verify sustained arc without holding Space clears a towering high-jump building (peak > +6.5m)
  let peakY = player.y;
  for (let i = 0; i < 50; i++) {
    stepPlayerPhysics(player, neutralInput({ moveForward: 1, yaw: angle, jumpHeld: false }), [padSeg], 1 / 60);
    if (player.y > peakY) peakY = player.y;
  }
  assert.ok(peakY >= 6.5, `expected high launch ramp apex >= 6.5m without holding jump, got ${peakY}`);

  player.x = 40;
  player.y = -19;
  player.vy = -12;
  const fallEvents = stepPlayerPhysics(player, neutralInput(), [padSeg], 1 / 60);
  assert.equal(player.dead, true);
  assert.ok(fallEvents.some((e) => e.type === 'fall_out'));
});

test('Combo caps cleanly at MAX_COMBO and rewards building side-slides', () => {
  const score = createInitialScoreState();
  const res = applyParkourEventScore(score, { type: 'wall_slide_start', x: 0, y: 0, z: 0, intensity: 1 });
  assert.equal(res?.label, 'BUILDING SIDE SLIDE');
  assert.ok((res?.awarded ?? 0) >= 200);

  for (let i = 0; i < 12; i++) {
    applyParkourEventScore(score, { type: 'ring_collect', x: 0, y: 0, z: 0, intensity: 1 });
  }
  assert.equal(score.combo, MAX_COMBO);
  assert.equal(score.maxCombo, MAX_COMBO);
});

test('Playable building shafts are stiff down-to-up and block pass-through below roof height', () => {
  const seg: CourseSegment = {
    index: 0,
    kind: 'gap_jump',
    startX: 0,
    startY: 0,
    startZ: 10,
    endX: 0,
    endY: 0,
    endZ: -10,
    heading: 0,
    platforms: [
      { id: 'tower-0', cx: 0, cz: 0, y: 0, width: 10, length: 20, angle: 0, height: 64, style: 'concrete' },
    ],
    wallPanels: [],
    slideGates: [],
    launchPads: [],
    vaults: [],
    rings: [],
  };

  // Player drops short of the building's front face (z = +10) and dashes hard straight toward -Z at y = -8
  const player = createInitialPlayerState();
  player.grounded = false;
  player.x = 0;
  player.y = -8;
  player.z = 11.2;
  player.vz = -28;

  for (let i = 0; i < 15; i++) {
    stepPlayerPhysics(player, neutralInput({ moveForward: 1 }), [seg], 1 / 60);
    // Must stay strictly outside front facade z >= +10 + PLAYER_RADIUS (10.48)
    assert.ok(player.z >= 10.45, `player penetrated building front wall at step ${i}: z=${player.z}`);
  }
});

test('Wall-run skyscraper body is stiff down-to-up even at slow speed or below wall-run band', () => {
  const seg: CourseSegment = {
    index: 0,
    kind: 'building_side_slide',
    startX: 0,
    startY: 0,
    startZ: 10,
    endX: 0,
    endY: 0,
    endZ: -20,
    heading: 0,
    platforms: [],
    wallPanels: [
      {
        id: 'w-solid',
        side: 'right',
        cx: 4,
        cz: -5,
        angle: 0,
        yBottom: -1,
        yTop: 8,
        length: 18,
        depth: 12,
        style: 'glass',
      },
    ],
    slideGates: [],
    launchPads: [],
    vaults: [],
    rings: [],
  };

  // Approach inner face (x = 4 + 0.15 = 4.15) slowly at y = -10 (below wall-run band)
  const player = createInitialPlayerState();
  player.grounded = false;
  player.x = 3.2;
  player.y = -10;
  player.z = -5;
  player.vx = 14;
  for (let i = 0; i < 12; i++) {
    stepPlayerPhysics(player, neutralInput({ moveRight: 1 }), [seg], 1 / 60);
    // Must stay strictly outside x <= 4.15 - PLAYER_RADIUS (3.67)
    assert.ok(player.x <= 3.7, `player penetrated wall-run skyscraper body at step ${i}: x=${player.x}`);
  }
});

test('Nearby & lower surrounding buildings (box & cylinder) are stiff down-to-up and support rooftop landings', () => {
  const startSeg: CourseSegment = {
    index: 0,
    kind: 'runway',
    startX: 0,
    startY: 0,
    startZ: 10,
    endX: 0,
    endY: 0,
    endZ: -10,
    heading: 0,
    platforms: [
      { id: 'start-0', cx: 0, cz: 0, y: 0, width: 10, length: 20, angle: 0, height: 64, style: 'penthouse' },
    ],
    wallPanels: [],
    slideGates: [],
    launchPads: [],
    vaults: [],
    rings: [],
  };

  const nearbyBuildings = [
    // Lower mid-rise building right next to & below the player (roof at y = -5, shaft down to -54)
    {
      id: 'lower-roof',
      cx: 15,
      cz: 0,
      yBottom: -54,
      yTop: -5,
      width: 12,
      length: 12,
      angle: 0,
      isCylinder: false,
      isPlayableCourse: false,
    },
    // Tall cylindrical tower right beside the player (street -54 all the way up to +60)
    {
      id: 'cyl-tower',
      cx: -14,
      cz: 0,
      yBottom: -54,
      yTop: 60,
      width: 12, // radius 6
      length: 12,
      angle: 0,
      isCylinder: true,
      isPlayableCourse: false,
    },
  ];

  // 1. Falling onto the lower building below the player lands solidly on y = -5 (does NOT pass through!)
  const faller = createInitialPlayerState();
  faller.grounded = false;
  faller.x = 15;
  faller.y = -1;
  faller.z = 0;
  faller.vy = -12;
  for (let i = 0; i < 45; i++) {
    stepPlayerPhysics(faller, neutralInput(), [startSeg], 1 / 60, nearbyBuildings);
  }
  assert.equal(faller.grounded, true, 'player must land solidly on lower building roof');
  assert.equal(faller.y, -5, 'player feet must rest cleanly on lower building roof at y=-5');

  // 2. Dashing horizontally into the nearby cylindrical skyscraper stops stiffly outside radius + PLAYER_RADIUS (6.48)
  const runner = createInitialPlayerState();
  runner.grounded = false;
  runner.x = -6.8;
  runner.y = -3;
  runner.z = 0;
  runner.vx = -30;
  for (let i = 0; i < 15; i++) {
    stepPlayerPhysics(runner, neutralInput({ moveRight: -1 }), [startSeg], 1 / 60, nearbyBuildings);
    const distFromCenter = Math.hypot(runner.x - -14, runner.z - 0);
    assert.ok(distFromCenter >= 6.45, `player penetrated cylindrical skyscraper at step ${i}: dist=${distFromCenter}`);
  }
});
