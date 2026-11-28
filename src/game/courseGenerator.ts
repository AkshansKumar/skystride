import type {
  BuildingStyle,
  CourseSegment,
  LaunchPad,
  PlatformBox,
  SlideGate,
  SpeedRing,
  VaultObstacle,
  WallRunPanel,
} from './types';

const BUILDING_STYLES: BuildingStyle[] = ['glass', 'concrete', 'terracotta', 'penthouse'];

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Forward unit vector for heading yaw (heading = 0 points along -Z, positive turns left) */
export function forwardFromHeading(heading: number): { fx: number; fz: number } {
  return { fx: -Math.sin(heading), fz: -Math.cos(heading) };
}

/** Right unit vector for heading yaw */
export function rightFromHeading(heading: number): { rx: number; rz: number } {
  return { rx: Math.cos(heading), rz: -Math.sin(heading) };
}

export class CourseGenerator {
  private rng: () => number;
  private nextIndex = 0;
  private cursorX = 0;
  private cursorY = 0;
  private cursorZ = 8; // behind spawn (0, 0, 0) so starting roof has generous margin
  private heading = 0; // dynamic heading in radians; curves & zig-zags across skyline!
  private turnBias = 1; // alternates sweeping left/right skyline turns

  constructor(seed: number = Date.now()) {
    this.rng = createSeededRng(seed);
  }

  public reset(seed: number = Date.now()): void {
    this.rng = createSeededRng(seed);
    this.nextIndex = 0;
    this.cursorX = 0;
    this.cursorY = 0;
    this.cursorZ = 8;
    this.heading = 0;
    this.turnBias = this.rng() < 0.5 ? 1 : -1;
  }

  public getDifficulty(segmentIndex: number): number {
    return Math.min(1, Math.max(0, (segmentIndex - 2) / 40));
  }

  private pickStyle(exclude?: BuildingStyle): BuildingStyle {
    const candidates = exclude
      ? BUILDING_STYLES.filter((s) => s !== exclude)
      : BUILDING_STYLES;
    return candidates[Math.floor(this.rng() * candidates.length) % candidates.length];
  }

  /**
   * Computes a smooth yet distinct non-straight turn angle so the parkour route
   * weaves organically from building to building across the metropolis.
   */
  private advanceHeading(minTurnRad: number, maxTurnRad: number): number {
    // Flip turn direction occasionally or when approaching sweeping S-curve bounds (±1.05 rad = ±60 deg)
    if (this.heading > 0.72) {
      this.turnBias = -1;
    } else if (this.heading < -0.72) {
      this.turnBias = 1;
    } else if (this.rng() < 0.42) {
      this.turnBias *= -1;
    }
    const delta = this.turnBias * (minTurnRad + this.rng() * (maxTurnRad - minTurnRad));
    this.heading = Math.max(-1.08, Math.min(1.08, this.heading + delta));
    return this.heading;
  }

  public generateNext(): CourseSegment {
    const idx = this.nextIndex++;
    const diff = this.getDifficulty(idx);

    // Segment 0: Iconic starting penthouse rooftop (wide & safe at spawn, leads straight to first chasm)
    if (idx === 0) {
      return this.buildOpeningRooftop(idx);
    }
    // Segment 1: First curved building-to-building leap (immediately shows non-straight route!)
    if (idx === 1) {
      return this.buildCurvedBuildingJump(idx, 0.06, 0.32);
    }
    // Segment 2: Iconic Building Side-Slide / Wall-Run skyscraper right next to the chasm!
    if (idx === 2) {
      return this.buildBuildingSideSlide(idx, 0.1);
    }
    // Segment 3: Rooftop slide gate on an angled corporate building
    if (idx === 3) {
      return this.buildSlideGateBuilding(idx, 0.14);
    }
    // Segment 4: Skyscraper kinetic launch pad over a huge angled canyon
    if (idx === 4) {
      return this.buildLaunchPadBuilding(idx, 0.18);
    }

    // Infinite non-straight building-to-building mix!
    const roll = this.rng();
    if (roll < 0.28) {
      return this.buildCurvedBuildingJump(idx, diff);
    }
    if (roll < 0.54) {
      return this.buildBuildingSideSlide(idx, diff);
    }
    if (roll < 0.72) {
      return this.buildSlideGateBuilding(idx, diff);
    }
    if (roll < 0.88) {
      return this.buildLaunchPadBuilding(idx, diff);
    }
    return this.buildSplitTowerSegment(idx, diff);
  }

  private buildOpeningRooftop(idx: number): CourseSegment {
    const startX = this.cursorX;
    const startY = this.cursorY;
    const startZ = this.cursorZ;
    const length = 29;
    const width = 11.5;
    const angle = 0;
    const { fx, fz } = forwardFromHeading(angle);

    const cx = startX + fx * (length * 0.5);
    const cz = startZ + fz * (length * 0.5);
    const endX = startX + fx * length;
    const endZ = startZ + fz * length;

    const platforms: PlatformBox[] = [
      {
        id: `seg-${idx}-p0`,
        cx,
        cz,
        y: startY,
        width,
        length,
        angle,
        height: 68,
        style: 'penthouse',
        hasTakeoffLip: true,
        hasHelipad: true,
      },
    ];

    const vaults: VaultObstacle[] = [
      {
        id: `seg-${idx}-v0`,
        cx: startX + fx * 19,
        cz: startZ + fz * 19,
        angle,
        yBottom: startY,
        yTop: startY + 1.0,
        width: 3.6,
        depth: 1.4,
      },
    ];

    const rings: SpeedRing[] = [];

    this.cursorX = endX;
    this.cursorY = startY;
    this.cursorZ = endZ;

    return {
      index: idx,
      kind: 'runway',
      startX,
      startY,
      startZ,
      endX,
      endY: startY,
      endZ,
      heading: angle,
      platforms,
      wallPanels: [],
      slideGates: [],
      launchPads: [],
      vaults,
      rings,
    };
  }

  private buildCurvedBuildingJump(idx: number, diff: number, forcedTurn?: number): CourseSegment {
    const startX = this.cursorX;
    const startY = this.cursorY;
    const startZ = this.cursorZ;
    const prevHeading = this.heading;

    const nextHeading =
      forcedTurn !== undefined
        ? Math.max(-1.05, Math.min(1.05, this.heading + forcedTurn * this.turnBias))
        : this.advanceHeading(0.18, 0.42);
    this.heading = nextHeading;

    const midHeading = (prevHeading + nextHeading) * 0.5;
    const { fx: mfx, fz: mfz } = forwardFromHeading(midHeading);
    const { rx: mrx, rz: mrz } = rightFromHeading(midHeading);

    const gap = 7.4 + diff * 4.2 + this.rng() * 1.8;
    const lateralStep = (this.rng() - 0.5) * 3.4;
    const deltaY = (this.rng() - 0.48) * (2.6 + diff * 2.2);
    const newY = clampElevation(startY + deltaY);

    const entryX = startX + mfx * gap + mrx * lateralStep;
    const entryZ = startZ + mfz * gap + mrz * lateralStep;

    // Distinct skyscraper rooftop footprint (punchier building-to-building jumps)
    const length = 16 + this.rng() * 9;
    const width = Math.max(7.2, 10.6 - diff * 2.0 + this.rng() * 1.6);
    const { fx, fz } = forwardFromHeading(nextHeading);

    const cx = entryX + fx * (length * 0.5);
    const cz = entryZ + fz * (length * 0.5);
    const endX = entryX + fx * length;
    const endZ = entryZ + fz * length;
    const style = this.pickStyle();

    const platforms: PlatformBox[] = [
      {
        id: `seg-${idx}-p0`,
        cx,
        cz,
        y: newY,
        width,
        length,
        angle: nextHeading,
        height: 62 + Math.round(this.rng() * 24),
        style,
        hasTakeoffLip: true,
        hasHelipad: style === 'penthouse' && width >= 9.5,
      },
    ];

    const vaults: VaultObstacle[] = [];
    if (length >= 19 && this.rng() < 0.55) {
      vaults.push({
        id: `seg-${idx}-v0`,
        cx: entryX + fx * (length * 0.54),
        cz: entryZ + fz * (length * 0.54),
        angle: nextHeading,
        yBottom: newY,
        yTop: newY + 1.05,
        width: 3.0,
        depth: 1.35,
      });
    }

    const rings: SpeedRing[] = [];

    this.cursorX = endX;
    this.cursorY = newY;
    this.cursorZ = endZ;

    return {
      index: idx,
      kind: 'gap_jump',
      startX,
      startY,
      startZ,
      endX,
      endY: newY,
      endZ,
      heading: nextHeading,
      platforms,
      wallPanels: [],
      slideGates: [],
      launchPads: [],
      vaults,
      rings,
    };
  }

  /**
   * Iconic Building Side-Slide / Wall-Run Section:
   * A massive full-height skyscraper rises right alongside an open chasm so the runner
   * jumps onto its exterior glass/steel side wall, runs or slides along the side of the building,
   * and wall-jumps onto the next curved rooftop tower!
   */
  private buildBuildingSideSlide(idx: number, diff: number): CourseSegment {
    const startX = this.cursorX;
    const startY = this.cursorY;
    const startZ = this.cursorZ;
    const prevHeading = this.heading;
    const wallHeading = this.advanceHeading(0.14, 0.34);
    const { fx, fz } = forwardFromHeading(wallHeading);
    const { rx, rz } = rightFromHeading(wallHeading);

    // Place the tall side-slide skyscraper on the outside of the turn for exhilarating banking!
    const side: 'left' | 'right' = wallHeading >= prevHeading ? 'right' : 'left';
    const sideSign = side === 'left' ? -1 : 1;

    const entryGap = 5.4 + diff * 2.0;
    const wallLength = 18 + diff * 4.5;
    const exitGap = 5.2 + diff * 1.8;

    const wallOffset = 3.5; // distance from corridor center to building's side face
    const wallCenterDist = entryGap + wallLength * 0.5;
    const wallCx = startX + fx * wallCenterDist + rx * (sideSign * wallOffset);
    const wallCz = startZ + fz * wallCenterDist + rz * (sideSign * wallOffset);
    const wallStyle = this.pickStyle();

    const wallPanels: WallRunPanel[] = [
      {
        id: `seg-${idx}-w0`,
        side,
        cx: wallCx,
        cz: wallCz,
        angle: wallHeading,
        yBottom: startY - 1.2,
        yTop: startY + 8.5,
        length: wallLength,
        depth: 12, // full massive skyscraper body behind the runnable facade!
        style: wallStyle,
      },
    ];

    // Secondary lower rooftop balcony/bridge opposite the wall so novices can still recover or double-jump
    const railOffset = -sideSign * 1.8;
    const railCx = startX + fx * wallCenterDist + rx * railOffset;
    const railCz = startZ + fz * wallCenterDist + rz * railOffset;

    // Landing skyscraper slightly curved after the wall-slide jump!
    const landingHeading = this.advanceHeading(0.12, 0.28);
    const { fx: lfx, fz: lfz } = forwardFromHeading(landingHeading);
    const landingEntryDist = entryGap + wallLength + exitGap;
    const landingEntryX = startX + fx * landingEntryDist - rx * (sideSign * 1.2);
    const landingEntryZ = startZ + fz * landingEntryDist - rz * (sideSign * 1.2);
    const landingLength = 18 + this.rng() * 7;
    const landingWidth = Math.max(7.6, 10.2 - diff * 1.4);
    const newY = clampElevation(startY + 0.5);

    const landingCx = landingEntryX + lfx * (landingLength * 0.5);
    const landingCz = landingEntryZ + lfz * (landingLength * 0.5);
    const endX = landingEntryX + lfx * landingLength;
    const endZ = landingEntryZ + lfz * landingLength;

    const platforms: PlatformBox[] = [
      {
        id: `seg-${idx}-rail`,
        cx: railCx,
        cz: railCz,
        y: startY - 2.0,
        width: 2.5,
        length: wallLength - 2.0,
        angle: wallHeading,
        height: 58,
        style: 'concrete',
        isSpeedRail: true,
      },
      {
        id: `seg-${idx}-p0`,
        cx: landingCx,
        cz: landingCz,
        y: newY,
        width: landingWidth,
        length: landingLength,
        angle: landingHeading,
        height: 66,
        style: this.pickStyle(wallStyle),
        hasTakeoffLip: true,
      },
    ];

    const rings: SpeedRing[] = [];

    this.cursorX = endX;
    this.cursorY = newY;
    this.cursorZ = endZ;

    return {
      index: idx,
      kind: 'building_side_slide',
      startX,
      startY,
      startZ,
      endX,
      endY: newY,
      endZ,
      heading: landingHeading,
      platforms,
      wallPanels,
      slideGates: [],
      launchPads: [],
      vaults: [],
      rings,
    };
  }

  private buildSlideGateBuilding(idx: number, diff: number): CourseSegment {
    const startX = this.cursorX;
    const startY = this.cursorY;
    const startZ = this.cursorZ;
    const nextHeading = this.advanceHeading(0.16, 0.36);
    const { fx, fz } = forwardFromHeading(nextHeading);

    const gap = 6.8 + diff * 3.4;
    const newY = clampElevation(startY + (this.rng() - 0.5) * 1.8);
    const width = Math.max(7.6, 10.2 - diff * 1.4);
    const length = 26 + this.rng() * 6;

    const entryX = startX + fx * gap;
    const entryZ = startZ + fz * gap;
    const cx = entryX + fx * (length * 0.5);
    const cz = entryZ + fz * (length * 0.5);
    const endX = entryX + fx * length;
    const endZ = entryZ + fz * length;

    const platforms: PlatformBox[] = [
      {
        id: `seg-${idx}-p0`,
        cx,
        cz,
        y: newY,
        width,
        length,
        angle: nextHeading,
        height: 64,
        style: this.pickStyle(),
        hasTakeoffLip: true,
      },
    ];

    const gateDist = length * 0.46;
    const gateX = entryX + fx * gateDist;
    const gateZ = entryZ + fz * gateDist;

    const slideGates: SlideGate[] = [
      {
        id: `seg-${idx}-g0`,
        cx: gateX,
        cz: gateZ,
        angle: nextHeading,
        yClearance: newY + 1.34,
        yTop: newY + 3.45,
        width: width - 0.5,
        cleared: false,
      },
    ];

    const rings: SpeedRing[] = [];

    this.cursorX = endX;
    this.cursorY = newY;
    this.cursorZ = endZ;

    return {
      index: idx,
      kind: 'slide_gate',
      startX,
      startY,
      startZ,
      endX,
      endY: newY,
      endZ,
      heading: nextHeading,
      platforms,
      wallPanels: [],
      slideGates,
      launchPads: [],
      vaults: [],
      rings,
    };
  }

  private buildLaunchPadBuilding(idx: number, diff: number): CourseSegment {
    const startX = this.cursorX;
    const startY = this.cursorY;
    const startZ = this.cursorZ;
    const launchHeading = this.advanceHeading(0.15, 0.34);
    const { fx, fz } = forwardFromHeading(launchHeading);

    const preGap = 6.2 + diff * 2.2;
    const deckLength = 14;
    const deckWidth = 8.4;
    const deckY = startY;

    const deckEntryX = startX + fx * preGap;
    const deckEntryZ = startZ + fz * preGap;
    const deckCx = deckEntryX + fx * (deckLength * 0.5);
    const deckCz = deckEntryZ + fz * (deckLength * 0.5);
    const deckEndX = deckEntryX + fx * deckLength;
    const deckEndZ = deckEntryZ + fz * deckLength;

    // Dramatic angled chasm launched over into a towering penthouse roof!
    const launchGap = 20 + diff * 6.5;
    const highY = clampElevation(deckY + 3.4 + this.rng() * 1.8);
    const landingLength = 20 + this.rng() * 7;
    const landingWidth = Math.max(8.4, 10.6 - diff * 1.2);

    const landingEntryX = deckEndX + fx * launchGap;
    const landingEntryZ = deckEndZ + fz * launchGap;
    const landingCx = landingEntryX + fx * (landingLength * 0.5);
    const landingCz = landingEntryZ + fz * (landingLength * 0.5);
    const endX = landingEntryX + fx * landingLength;
    const endZ = landingEntryZ + fz * landingLength;

    const style1 = this.pickStyle();
    const style2 = this.pickStyle(style1);

    const platforms: PlatformBox[] = [
      {
        id: `seg-${idx}-p0`,
        cx: deckCx,
        cz: deckCz,
        y: deckY,
        width: deckWidth,
        length: deckLength,
        angle: launchHeading,
        height: 62,
        style: style1,
      },
      {
        id: `seg-${idx}-p1`,
        cx: landingCx,
        cz: landingCz,
        y: highY,
        width: landingWidth,
        length: landingLength,
        angle: launchHeading,
        height: 74,
        style: style2,
        hasTakeoffLip: true,
        hasHelipad: true,
      },
    ];

    const padX = deckEndX - fx * 3.0;
    const padZ = deckEndZ - fz * 3.0;
    const launchPads: LaunchPad[] = [
      {
        id: `seg-${idx}-pad0`,
        cx: padX,
        cz: padZ,
        angle: launchHeading,
        y: deckY,
        width: 5.4,
        length: 4.8,
        boostVy: 22.0,
        boostSpeed: 29.5 + diff * 5.5,
        triggered: false,
      },
    ];

    const rings: SpeedRing[] = [];

    this.cursorX = endX;
    this.cursorY = highY;
    this.cursorZ = endZ;

    return {
      index: idx,
      kind: 'launch_pad',
      startX,
      startY,
      startZ,
      endX,
      endY: highY,
      endZ,
      heading: launchHeading,
      platforms,
      wallPanels: [],
      slideGates: [],
      launchPads,
      vaults: [],
      rings,
    };
  }

  private buildSplitTowerSegment(idx: number, diff: number): CourseSegment {
    const startX = this.cursorX;
    const startY = this.cursorY;
    const startZ = this.cursorZ;
    const nextHeading = this.advanceHeading(0.18, 0.38);
    const { fx, fz } = forwardFromHeading(nextHeading);
    const { rx, rz } = rightFromHeading(nextHeading);

    const gap = 6.8 + diff * 3.0;
    const length = 22 + this.rng() * 6;
    const baseY = clampElevation(startY + (this.rng() - 0.5) * 1.8);

    const entryX = startX + fx * gap;
    const entryZ = startZ + fz * gap;
    const midX = entryX + fx * (length * 0.5);
    const midZ = entryZ + fz * (length * 0.5);
    const endX = entryX + fx * length;
    const endZ = entryZ + fz * length;

    const railOnRight = this.rng() < 0.5;
    const safeOffset = railOnRight ? -4.2 : 4.2;
    const railOffset = railOnRight ? 4.2 : -4.2;

    const platforms: PlatformBox[] = [
      {
        id: `seg-${idx}-safe`,
        cx: midX + rx * safeOffset,
        cz: midZ + rz * safeOffset,
        y: baseY,
        width: 5.8,
        length,
        angle: nextHeading,
        height: 64,
        style: this.pickStyle(),
        hasTakeoffLip: true,
      },
      {
        id: `seg-${idx}-rail`,
        cx: midX + rx * railOffset,
        cz: midZ + rz * railOffset,
        y: baseY + 1.0,
        width: 2.8,
        length: length - 1.5,
        angle: nextHeading,
        height: 68,
        style: 'glass',
        isSpeedRail: true,
        hasTakeoffLip: true,
      },
    ];

    const rings: SpeedRing[] = [];

    this.cursorX = endX;
    this.cursorY = baseY;
    this.cursorZ = endZ;

    return {
      index: idx,
      kind: 'split_rail',
      startX,
      startY,
      startZ,
      endX,
      endY: baseY,
      endZ,
      heading: nextHeading,
      platforms,
      wallPanels: [],
      slideGates: [],
      launchPads: [],
      vaults: [],
      rings,
    };
  }
}

function clampElevation(y: number): number {
  return Math.max(-8, Math.min(20, y));
}
