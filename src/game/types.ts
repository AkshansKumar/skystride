export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type SegmentKind =
  | 'runway'
  | 'gap_jump'
  | 'slide_gate'
  | 'building_side_slide'
  | 'launch_pad'
  | 'split_rail';

export type BuildingStyle = 'glass' | 'concrete' | 'terracotta' | 'penthouse';

export interface PlatformBox {
  id: string;
  cx: number; // center X
  cz: number; // center Z
  y: number; // top surface Y
  width: number; // local X width
  length: number; // local Z length
  angle: number; // yaw orientation in radians (0 = forward along -Z)
  height: number; // building depth below top surface
  style: BuildingStyle;
  hasTakeoffLip?: boolean;
  isSpeedRail?: boolean;
  hasHelipad?: boolean;
}

export interface WallRunPanel {
  id: string;
  side: 'left' | 'right';
  cx: number; // center X of the building's running face
  cz: number; // center Z of the building's running face
  angle: number; // yaw orientation matching path direction
  yBottom: number;
  yTop: number;
  length: number; // run length along local -Z
  depth: number; // full skyscraper depth extending outward from running face
  style: BuildingStyle;
}

export interface SlideGate {
  id: string;
  cx: number;
  cz: number;
  angle: number;
  yClearance: number; // bottom of overhead beam; player must have eyeY below this
  yTop: number;
  width: number;
  cleared: boolean;
}

export interface LaunchPad {
  id: string;
  cx: number;
  cz: number;
  angle: number;
  y: number;
  width: number;
  length: number;
  boostVy: number;
  boostSpeed: number;
  triggered: boolean;
}

export interface VaultObstacle {
  id: string;
  cx: number;
  cz: number;
  angle: number;
  yBottom: number;
  yTop: number;
  width: number;
  depth: number;
}

export interface SpeedRing {
  id: string;
  x: number;
  y: number;
  z: number;
  angle: number;
  radius: number;
  collected: boolean;
}

export interface SolidBuilding {
  id: string;
  cx: number;
  cz: number;
  yBottom: number; // full shaft bottom (street level)
  yTop: number; // roof top surface
  width: number; // full local X width (or diameter if cylindrical)
  length: number; // full local Z length
  angle: number; // yaw orientation in radians
  isCylinder?: boolean;
  isPlayableCourse?: boolean;
}

export interface CourseSegment {
  index: number;
  kind: SegmentKind;
  startX: number;
  startY: number;
  startZ: number;
  endX: number;
  endY: number;
  endZ: number;
  heading: number; // radians; 0 = -Z, positive turns left, negative turns right
  platforms: PlatformBox[];
  wallPanels: WallRunPanel[];
  slideGates: SlideGate[];
  launchPads: LaunchPad[];
  vaults: VaultObstacle[];
  rings: SpeedRing[];
}

export interface ParkourInput {
  moveForward: number; // -1..1 (+1 = forward)
  moveRight: number; // -1..1 (+1 = right)
  yaw: number; // radians; 0 = facing -Z
  pitch: number; // radians
  jumpJustPressed: boolean;
  jumpHeld: boolean;
  slideHeld: boolean;
  slideJustPressed: boolean;
  dashJustPressed: boolean;
}

export type ParkourEventType =
  | 'jump'
  | 'double_jump'
  | 'wall_run_start'
  | 'wall_slide_start'
  | 'wall_jump'
  | 'slide_start'
  | 'slide_clear'
  | 'dash'
  | 'launch_pad'
  | 'ring_collect'
  | 'landing'
  | 'platform_chain'
  | 'vault_boost'
  | 'fall_out';

export interface ParkourEvent {
  type: ParkourEventType;
  label?: string;
  points?: number;
  x: number;
  y: number;
  z: number;
  intensity: number;
}

export interface PlayerState {
  x: number;
  y: number; // feet Y
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  eyeHeight: number;
  cameraRoll: number;
  fov: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  airJumpsLeft: number;
  sliding: boolean;
  slideTimer: number;
  slideBoostCooldown: number;
  wallRunning: 'left' | 'right' | null;
  wallSliding: boolean;
  wallNormalX: number;
  wallNormalZ: number;
  wallForwardX: number;
  wallForwardZ: number;
  wallRunTimer: number;
  wallSlideSparkTimer: number;
  wallJumpLockTimer: number;
  lastWallId: string | null;
  lastWallSlideId: string | null;
  dashCooldown: number;
  dashActiveTimer: number;
  launchBoostTimer: number;
  strideDistance: number;
  lastStepIndex: number;
  landingDip: number;
  trauma: number;
  lastPlatformId: string | null;
  courseDistance: number; // total distance traveled along non-straight rooftop route
  peakSpeed: number;
  elapsed: number;
  dead: boolean;
}

export interface ScoreState {
  score: number;
  distance: number;
  combo: number;
  maxCombo: number;
  flowTimer: number; // 0..1 normalized remaining combo time
  ringsCollected: number;
  lastCallout: string;
  lastCalloutPoints: number;
  calloutAge: number;
}

export interface HudSnapshot {
  score: number;
  distance: number;
  speed: number;
  combo: number;
  flowRatio: number;
  dashReadyRatio: number; // 0..1 (1 = ready)
  wallRunning: 'left' | 'right' | null;
  wallSliding: boolean;
  sliding: boolean;
  calloutText: string;
  calloutPoints: number;
  calloutSeq: number;
}

export interface RunSummary {
  score: number;
  distance: number;
  maxCombo: number;
  peakSpeed: number;
  ringsCollected: number;
  elapsed: number;
  isNewPersonalBest: boolean;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  score: number;
  distance: number;
  maxCombo: number;
  peakSpeed: number;
  device: 'mobile' | 'desktop';
  createdAt: string;
}
