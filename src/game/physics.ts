import { forwardFromHeading, rightFromHeading } from './courseGenerator';
import type {
  CourseSegment,
  ParkourEvent,
  ParkourInput,
  PlayerState,
  SolidBuilding,
} from './types';

export const STAND_EYE_HEIGHT = 1.75;
export const SLIDE_EYE_HEIGHT = 0.82;
export const WALL_SLIDE_EYE_HEIGHT = 1.24;
export const PLAYER_RADIUS = 0.48;
export const GRAVITY = 30.5;
export const WALL_GRAVITY = 4.6;
export const WALL_SLIDE_GRAVITY = 2.6;
export const BASE_RUN_SPEED = 16.5;
export const MAX_FLOW_RUN_SPEED = 27.5;
export const JUMP_VELOCITY = 12.2;
export const DOUBLE_JUMP_VELOCITY = 11.4;
export const WALL_JUMP_UP_VELOCITY = 12.8;
export const WALL_JUMP_SIDE_VELOCITY = 10.6;
export const COYOTE_TIME = 0.12;
export const JUMP_BUFFER_TIME = 0.12;
export const DASH_COOLDOWN = 2.2;
export const DASH_DURATION = 0.22;
export const DASH_SPEED = 34.0;
export const BASE_FOV = 78;
export const MAX_FOV = 98;

export function createInitialPlayerState(): PlayerState {
  return {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: -0.04,
    eyeHeight: STAND_EYE_HEIGHT,
    cameraRoll: 0,
    fov: BASE_FOV,
    grounded: true,
    coyoteTimer: COYOTE_TIME,
    jumpBufferTimer: 0,
    airJumpsLeft: 1,
    sliding: false,
    slideTimer: 0,
    slideBoostCooldown: 0,
    wallRunning: null,
    wallSliding: false,
    wallNormalX: 0,
    wallNormalZ: 0,
    wallForwardX: 0,
    wallForwardZ: -1,
    wallRunTimer: 0,
    wallSlideSparkTimer: 0,
    wallJumpLockTimer: 0,
    lastWallId: null,
    lastWallSlideId: null,
    dashCooldown: 0,
    dashActiveTimer: 0,
    launchBoostTimer: 0,
    strideDistance: 0,
    lastStepIndex: 0,
    landingDip: 0,
    trauma: 0,
    lastPlatformId: 'seg-0-p0',
    courseDistance: 0,
    peakSpeed: 0,
    elapsed: 0,
    dead: false,
  };
}

/**
 * Transform world (px, pz) into an oriented box's local (lx, lz) space where
 * local -Z is forward (heading `angle`) and local +X is right.
 */
export function worldToLocalXZ(
  px: number,
  pz: number,
  cx: number,
  cz: number,
  angle: number
): { lx: number; lz: number } {
  const dx = px - cx;
  const dz = pz - cz;
  const { fx, fz } = forwardFromHeading(angle);
  const { rx, rz } = rightFromHeading(angle);
  const lx = dx * rx + dz * rz;
  const lz = -(dx * fx + dz * fz); // local -Z is forward along heading
  return { lx, lz };
}

/**
 * Transform local (lx, lz) offset back to world (wx, wz) relative to (cx, cz, angle).
 */
export function localToWorldXZ(
  lx: number,
  lz: number,
  cx: number,
  cz: number,
  angle: number
): { wx: number; wz: number } {
  const { fx, fz } = forwardFromHeading(angle);
  const { rx, rz } = rightFromHeading(angle);
  return {
    wx: cx + rx * lx - fx * lz,
    wz: cz + rz * lx - fz * lz,
  };
}

/**
 * Pure deterministic physics step for non-straight building-to-building 3D parkour,
 * supporting oriented rooftops, full-height stiff building collisions (down to up) on both
 * course skyscrapers and surrounding/lower skyline towers, exterior side-running, and side-sliding.
 */
export function stepPlayerPhysics(
  player: PlayerState,
  input: ParkourInput,
  segments: CourseSegment[],
  rawDt: number,
  extraBuildings: readonly SolidBuilding[] = []
): ParkourEvent[] {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const events: ParkourEvent[] = [];
  if (player.dead || dt === 0) return events;

  player.elapsed += dt;
  player.yaw = input.yaw;
  player.pitch = clamp(input.pitch, -1.25, 1.25);

  // Timers
  if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  if (player.dashActiveTimer > 0) player.dashActiveTimer = Math.max(0, player.dashActiveTimer - dt);
  if (player.launchBoostTimer > 0) player.launchBoostTimer = Math.max(0, player.launchBoostTimer - dt);
  if (player.slideBoostCooldown > 0) player.slideBoostCooldown = Math.max(0, player.slideBoostCooldown - dt);
  if (player.wallJumpLockTimer > 0) player.wallJumpLockTimer = Math.max(0, player.wallJumpLockTimer - dt);
  if (player.trauma > 0) player.trauma = Math.max(0, player.trauma - dt * 1.9);

  if (input.jumpJustPressed) {
    player.jumpBufferTimer = JUMP_BUFFER_TIME;
  } else if (player.jumpBufferTimer > 0) {
    player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
  }

  if (player.grounded) {
    player.coyoteTimer = COYOTE_TIME;
    player.airJumpsLeft = 1;
    player.lastWallId = null;
    player.lastWallSlideId = null;
  } else if (player.coyoteTimer > 0) {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }

  const { fx: forwardX, fz: forwardZ } = forwardFromHeading(player.yaw);
  const { rx: rightX, rz: rightZ } = rightFromHeading(player.yaw);

  const targetMaxSpeed = Math.min(
    MAX_FLOW_RUN_SPEED,
    BASE_RUN_SPEED + player.courseDistance * 0.015
  );

  let wishX = forwardX * input.moveForward + rightX * input.moveRight;
  let wishZ = forwardZ * input.moveForward + rightZ * input.moveRight;
  const wishMag = Math.hypot(wishX, wishZ);
  if (wishMag > 1) {
    wishX /= wishMag;
    wishZ /= wishMag;
  }

  // Ground Slide state
  const horizSpeed = Math.hypot(player.vx, player.vz);
  if (input.slideHeld && player.grounded) {
    if (!player.sliding) {
      player.sliding = true;
      player.slideTimer = 0;
      if (horizSpeed > 8 && player.slideBoostCooldown <= 0) {
        const boostDirX = horizSpeed > 0.1 ? player.vx / horizSpeed : forwardX;
        const boostDirZ = horizSpeed > 0.1 ? player.vz / horizSpeed : forwardZ;
        const boostSpeed = Math.min(targetMaxSpeed + 7.5, horizSpeed + 6.5);
        player.vx = boostDirX * boostSpeed;
        player.vz = boostDirZ * boostSpeed;
        player.slideBoostCooldown = 0.85;
        events.push({ type: 'slide_start', x: player.x, y: player.y, z: player.z, intensity: 0.7 });
      }
    }
    player.slideTimer += dt;
  } else {
    player.sliding = false;
    player.slideTimer = 0;
  }

  // Smooth eye height (standing vs ground slide vs angled building wall-slide)
  const targetEye = player.sliding
    ? SLIDE_EYE_HEIGHT
    : player.wallSliding
      ? WALL_SLIDE_EYE_HEIGHT
      : STAND_EYE_HEIGHT;
  player.eyeHeight = damp(player.eyeHeight, targetEye, 16, dt);

  // Air / Ground Dash
  if (input.dashJustPressed && player.dashCooldown <= 0) {
    const dashDirX = wishMag > 0.15 ? wishX : forwardX;
    const dashDirZ = wishMag > 0.15 ? wishZ : forwardZ;
    const speed = Math.max(DASH_SPEED, targetMaxSpeed + 10);
    player.vx = dashDirX * speed;
    player.vz = dashDirZ * speed;
    player.vy = Math.max(player.vy, 3.0);
    player.dashCooldown = DASH_COOLDOWN;
    player.dashActiveTimer = DASH_DURATION;
    player.wallRunning = null;
    player.wallSliding = false;
    player.trauma = Math.min(1, player.trauma + 0.35);
    events.push({ type: 'dash', x: player.x, y: player.y, z: player.z, intensity: 0.9 });
  }

  // Horizontal acceleration
  if (player.dashActiveTimer <= 0) {
    if (player.sliding) {
      const friction = Math.exp(-1.15 * dt);
      player.vx = player.vx * friction + wishX * 6.5 * dt;
      player.vz = player.vz * friction + wishZ * 6.5 * dt;
    } else if (player.wallRunning) {
      // Glide swiftly along the oriented building side wall!
      const wallTargetSpeed = player.wallSliding
        ? Math.max(targetMaxSpeed + 5.8, horizSpeed)
        : Math.max(targetMaxSpeed + 2.5, horizSpeed);
      player.vx = damp(player.vx, player.wallForwardX * wallTargetSpeed, 8, dt);
      player.vz = damp(player.vz, player.wallForwardZ * wallTargetSpeed, 8, dt);
    } else if (player.grounded) {
      const targetVx = wishX * targetMaxSpeed;
      const targetVz = wishZ * targetMaxSpeed;
      const accel = wishMag > 0.05 ? 11.5 : 10.5;
      player.vx = damp(player.vx, targetVx, accel, dt);
      player.vz = damp(player.vz, targetVz, accel, dt);
    } else {
      const airAccel = 4.5;
      const targetVx = wishX * targetMaxSpeed;
      const targetVz = wishZ * targetMaxSpeed;
      if (wishMag > 0.05) {
        player.vx = damp(player.vx, targetVx, airAccel, dt);
        player.vz = damp(player.vz, targetVz, airAccel, dt);
      }
    }
  }

  // Jump resolution (Building Side Wall-Jump > Ground/Coyote > Double Jump)
  if (player.jumpBufferTimer > 0) {
    if (player.wallRunning) {
      const launchSpeed = targetMaxSpeed + (player.wallSliding ? 4.8 : 3.2);
      player.vy = WALL_JUMP_UP_VELOCITY;
      player.vx = player.wallForwardX * launchSpeed + player.wallNormalX * WALL_JUMP_SIDE_VELOCITY;
      player.vz = player.wallForwardZ * launchSpeed + player.wallNormalZ * WALL_JUMP_SIDE_VELOCITY;
      player.wallRunning = null;
      player.wallSliding = false;
      player.wallJumpLockTimer = 0.22;
      player.jumpBufferTimer = 0;
      player.airJumpsLeft = 1;
      player.trauma = Math.min(1, player.trauma + 0.24);
      events.push({ type: 'wall_jump', x: player.x, y: player.y, z: player.z, intensity: 0.85 });
    } else if (player.coyoteTimer > 0) {
      player.vy = JUMP_VELOCITY;
      player.grounded = false;
      player.coyoteTimer = 0;
      player.jumpBufferTimer = 0;
      player.sliding = false;
      events.push({ type: 'jump', x: player.x, y: player.y, z: player.z, intensity: 0.5 });
    } else if (player.airJumpsLeft > 0) {
      player.vy = DOUBLE_JUMP_VELOCITY;
      player.airJumpsLeft -= 1;
      player.jumpBufferTimer = 0;
      if (wishMag > 0.1) {
        player.vx = damp(player.vx, wishX * targetMaxSpeed, 14, 0.08);
        player.vz = damp(player.vz, wishZ * targetMaxSpeed, 14, 0.08);
      }
      events.push({ type: 'double_jump', x: player.x, y: player.y, z: player.z, intensity: 0.65 });
    }
  }

  if (
    !input.jumpHeld &&
    player.vy > 5.5 &&
    player.dashActiveTimer <= 0 &&
    player.launchBoostTimer <= 0 &&
    !player.wallRunning
  ) {
    player.vy *= Math.pow(0.22, dt * 8);
  }

  // Gravity
  if (player.dashActiveTimer > 0) {
    player.vy = damp(player.vy, 0, 10, dt);
  } else if (player.wallRunning) {
    const wg = player.wallSliding ? WALL_SLIDE_GRAVITY : WALL_GRAVITY;
    player.vy = Math.max(player.wallSliding ? -1.4 : -2.4, player.vy - wg * dt);
  } else if (!player.grounded) {
    player.vy -= GRAVITY * dt;
  }

  // Integrate position
  const prevY = player.y;
  const prevX = player.x;
  const prevZ = player.z;
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.z += player.vz * dt;

  // Nearby segments filter (2D bounding radius so curved routes always stay in range!)
  const nearbySegments = segments.filter((s) => {
    const midX = (s.startX + s.endX) * 0.5;
    const midZ = (s.startZ + s.endZ) * 0.5;
    const segLen = Math.hypot(s.endX - s.startX, s.endZ - s.startZ);
    const maxR = segLen * 0.65 + 26;
    const dx = player.x - midX;
    const dz = player.z - midZ;
    return dx * dx + dz * dz <= maxR * maxR;
  });

  // Collect ALL solid buildings near & below the player (playable towers + wall-run skyscrapers + surrounding city towers)
  const solidBuildings: SolidBuilding[] = [];
  for (const seg of nearbySegments) {
    for (const p of seg.platforms) {
      solidBuildings.push({
        id: p.id,
        cx: p.cx,
        cz: p.cz,
        yBottom: p.y - Math.max(p.height + 4, 80),
        yTop: p.y,
        width: p.width,
        length: p.length,
        angle: p.angle,
        isPlayableCourse: true,
      });
    }
    for (const w of seg.wallPanels) {
      // Exact match to ParkourEngine.ts skyscraper shaft geometry behind the runnable face
      const outerSign = w.side === 'left' ? -1 : 1;
      const bodyCenter = localToWorldXZ(outerSign * (w.depth * 0.5 + 0.15), 0, w.cx, w.cz, w.angle);
      const towerTopY = w.yTop + 14.9;
      solidBuildings.push({
        id: `${w.id}-body`,
        cx: bodyCenter.wx,
        cz: bodyCenter.wz,
        yBottom: towerTopY - 76,
        yTop: towerTopY,
        width: w.depth,
        length: w.length + 3.2,
        angle: w.angle,
        isPlayableCourse: false,
      });
    }
  }
  for (let i = 0; i < extraBuildings.length; i++) {
    const b = extraBuildings[i];
    const maxReach = Math.max(b.width, b.length) * 0.72 + PLAYER_RADIUS + 4;
    const dx = player.x - b.cx;
    const dz = player.z - b.cz;
    if (dx * dx + dz * dz <= maxReach * maxReach) {
      solidBuildings.push(b);
    }
  }

  // 1. Oriented Rooftop & Lower-Building Top Landings (Playable + Surrounding & Below Buildings)
  let landedBuilding: SolidBuilding | null = null;
  let highestSupportY = -Infinity;

  for (let i = 0; i < solidBuildings.length; i++) {
    const b = solidBuildings[i];
    let insideFootprint = false;
    if (b.isCylinder) {
      const r = b.width * 0.5 + PLAYER_RADIUS * 0.45;
      const dx = player.x - b.cx;
      const dz = player.z - b.cz;
      insideFootprint = dx * dx + dz * dz <= r * r;
    } else {
      const { lx, lz } = worldToLocalXZ(player.x, player.z, b.cx, b.cz, b.angle);
      const padW = b.isPlayableCourse ? PLAYER_RADIUS * 0.55 : PLAYER_RADIUS * 0.45;
      const padL = b.isPlayableCourse ? PLAYER_RADIUS * 0.6 : PLAYER_RADIUS * 0.45;
      insideFootprint = Math.abs(lx) <= b.width * 0.5 + padW && Math.abs(lz) <= b.length * 0.5 + padL;
    }
    if (!insideFootprint) continue;

    const crossedTop = prevY >= b.yTop - 0.55 && player.y <= b.yTop + 0.18 && player.vy <= 0.5;
    const standingOnTop = player.grounded && Math.abs(player.y - b.yTop) <= 0.45 && player.vy <= 0.5;

    if ((crossedTop || standingOnTop) && b.yTop > highestSupportY) {
      highestSupportY = b.yTop;
      landedBuilding = b;
    }
  }

  if (landedBuilding) {
    const impactVy = -player.vy;
    const wasAirborne = !player.grounded;
    player.y = landedBuilding.yTop;
    player.vy = 0;
    player.grounded = true;
    player.wallRunning = null;
    player.wallSliding = false;

    if (wasAirborne && impactVy > 4.5) {
      player.landingDip = Math.min(0.32, impactVy * 0.018);
      events.push({
        type: 'landing',
        x: player.x,
        y: player.y,
        z: player.z,
        intensity: Math.min(1, impactVy / 18),
      });
    }

    if (landedBuilding.isPlayableCourse && landedBuilding.id !== player.lastPlatformId) {
      player.lastPlatformId = landedBuilding.id;
      events.push({
        type: 'platform_chain',
        x: player.x,
        y: player.y,
        z: player.z,
        intensity: 0.55,
      });
    }
  } else {
    player.grounded = false;
  }

  // 1b. Full-Height Stiff Building Wall Collision (Down to Up across EVERY building shaft, corner & crown!)
  // Two solver passes keep tight urban alleys and building corners 100% solid with zero pass-through.
  const playerHeadHeight = player.eyeHeight + 0.12;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < solidBuildings.length; i++) {
      const b = solidBuildings[i];
      if (landedBuilding && b.id === landedBuilding.id) continue;

      const feetY = player.y;
      const headY = feetY + playerHeadHeight;
      // Full shaft vertical overlap from building base (down) all the way up to roof lip (up)
      if (headY <= b.yBottom || feetY >= b.yTop - 0.08) continue;

      if (b.isCylinder) {
        const dx = player.x - b.cx;
        const dz = player.z - b.cz;
        const minDist = b.width * 0.5 + PLAYER_RADIUS;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist) {
          let wnx = 1;
          let wnz = 0;
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            wnx = dx / dist;
            wnz = dz / dist;
          } else {
            const pdx = prevX - b.cx;
            const pdz = prevZ - b.cz;
            const pDist = Math.hypot(pdx, pdz);
            if (pDist > 1e-4) {
              wnx = pdx / pDist;
              wnz = pdz / pDist;
            }
          }
          player.x = b.cx + wnx * minDist;
          player.z = b.cz + wnz * minDist;
          const vn = player.vx * wnx + player.vz * wnz;
          if (vn < 0) {
            player.vx -= vn * wnx;
            player.vz -= vn * wnz;
          }
        }
      } else {
        const hx = b.width * 0.5;
        const hz = b.length * 0.5;
        const { lx, lz } = worldToLocalXZ(player.x, player.z, b.cx, b.cz, b.angle);
        const clampedX = clamp(lx, -hx, hx);
        const clampedZ = clamp(lz, -hz, hz);
        const dx = lx - clampedX;
        const dz = lz - clampedZ;
        const distSq = dx * dx + dz * dz;

        if (distSq >= PLAYER_RADIUS * PLAYER_RADIUS) continue;

        let newLx = lx;
        let newLz = lz;
        let nx = 0;
        let nz = 0;

        if (distSq > 1e-8) {
          // Player center is outside the box, overlapping by PLAYER_RADIUS
          const dist = Math.sqrt(distSq);
          nx = dx / dist;
          nz = dz / dist;
          newLx = clampedX + nx * PLAYER_RADIUS;
          newLz = clampedZ + nz * PLAYER_RADIUS;
        } else {
          // Player center penetrated inside the box: eject toward the entry face (prevLocal) or nearest face
          const prevLoc = worldToLocalXZ(prevX, prevZ, b.cx, b.cz, b.angle);
          if (prevLoc.lx <= -hx) {
            nx = -1;
            newLx = -hx - PLAYER_RADIUS;
          } else if (prevLoc.lx >= hx) {
            nx = 1;
            newLx = hx + PLAYER_RADIUS;
          } else if (prevLoc.lz <= -hz) {
            nz = -1;
            newLz = -hz - PLAYER_RADIUS;
          } else if (prevLoc.lz >= hz) {
            nz = 1;
            newLz = hz + PLAYER_RADIUS;
          } else {
            const penLeft = lx + hx;
            const penRight = hx - lx;
            const penFront = lz + hz;
            const penBack = hz - lz;
            const minPen = Math.min(penLeft, penRight, penFront, penBack);
            if (minPen === penLeft) {
              nx = -1;
              newLx = -hx - PLAYER_RADIUS;
            } else if (minPen === penRight) {
              nx = 1;
              newLx = hx + PLAYER_RADIUS;
            } else if (minPen === penFront) {
              nz = -1;
              newLz = -hz - PLAYER_RADIUS;
            } else {
              nz = 1;
              newLz = hz + PLAYER_RADIUS;
            }
          }
        }

        const pushed = localToWorldXZ(newLx, newLz, b.cx, b.cz, b.angle);
        player.x = pushed.wx;
        player.z = pushed.wz;

        // Convert local outward normal (nx, nz) to world normal and remove inward velocity
        const { fx: bfx, fz: bfz } = forwardFromHeading(b.angle);
        const { rx: brx, rz: brz } = rightFromHeading(b.angle);
        const wnx = brx * nx - bfx * nz;
        const wnz = brz * nx - bfz * nz;
        const vn = player.vx * wnx + player.vz * wnz;
        if (vn < 0) {
          player.vx -= vn * wnx;
          player.vz -= vn * wnz;
        }
      }
    }
  }

  // Recompute actual traveled step after solid collision resolution (so running into a wall doesn't inflate distance/speed!)
  const stepDist = Math.hypot(player.x - prevX, player.z - prevZ);
  const currentHorizSpeed = dt > 0 ? stepDist / dt : 0;
  if (currentHorizSpeed > player.peakSpeed) {
    player.peakSpeed = currentHorizSpeed;
  }
  if (player.grounded && !player.sliding) {
    player.strideDistance += stepDist;
  }

  // Track forward progress along the active course heading (rewards true forward progression, not running in circles!)
  let progressHeading = player.yaw;
  if (nearbySegments.length > 0) {
    let bestDistSq = Infinity;
    for (const seg of nearbySegments) {
      const mx = (seg.startX + seg.endX) * 0.5;
      const mz = (seg.startZ + seg.endZ) * 0.5;
      const d2 = (player.x - mx) ** 2 + (player.z - mz) ** 2;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        progressHeading = seg.heading;
      }
    }
  }
  const { fx: pfx, fz: pfz } = forwardFromHeading(progressHeading);
  const forwardDot = (player.x - prevX) * pfx + (player.z - prevZ) * pfz;
  if (forwardDot > 0) {
    player.courseDistance += forwardDot;
  }

  // 2. Oriented Vault Obstacles
  for (const seg of nearbySegments) {
    for (const v of seg.vaults) {
      const { lx, lz } = worldToLocalXZ(player.x, player.z, v.cx, v.cz, v.angle);
      const halfW = v.width * 0.5 + PLAYER_RADIUS;
      const halfD = v.depth * 0.5 + PLAYER_RADIUS;
      if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfD) {
        const { fx: vfx, fz: vfz } = forwardFromHeading(v.angle);
        if (prevY >= v.yTop - 0.35 && player.y <= v.yTop + 0.18 && player.vy <= 0) {
          player.y = v.yTop;
          player.vy = JUMP_VELOCITY * 0.78;
          player.grounded = false;
          const speed = Math.max(currentHorizSpeed, targetMaxSpeed + 2.5);
          player.vx = vfx * speed;
          player.vz = vfz * speed;
          events.push({ type: 'vault_boost', x: player.x, y: v.yTop, z: player.z, intensity: 0.7 });
        } else if (player.y < v.yTop - 0.25 && player.y + player.eyeHeight > v.yBottom) {
          if (v.yTop - player.y <= 1.25) {
            player.y = v.yTop + 0.05;
            player.vy = Math.max(player.vy, 7.8);
            player.grounded = false;
            events.push({ type: 'vault_boost', x: player.x, y: v.yTop, z: player.z, intensity: 0.6 });
          }
        }
      }
    }
  }

  // 3. Side-of-Building Wall-Run & Wall-Slide Detection!
  // Checks BOTH dedicated side-slide skyscrapers AND the exterior sides of regular buildings when airborne beside them!
  let activeWall: 'left' | 'right' | null = null;
  let activeWallId: string | null = null;

  if (!player.grounded && player.wallJumpLockTimer <= 0 && currentHorizSpeed > 5.0) {
    // 3a. Dedicated Building Side-Slide Towers
    for (const seg of nearbySegments) {
      for (const w of seg.wallPanels) {
        const { lx, lz } = worldToLocalXZ(player.x, player.z, w.cx, w.cz, w.angle);
        const halfL = w.length * 0.5 + 0.35;
        if (Math.abs(lz) > halfL) continue;
        if (player.y < w.yBottom - 0.6 || player.y > w.yTop - 0.5) continue;

        // Inner running face is at lx = 0; player approaches from +lx if side='left', or -lx if side='right'
        const distFromFace = w.side === 'left' ? lx : -lx;
        if (distFromFace >= -0.45 && distFromFace <= 1.45) {
          const snappedLx = w.side === 'left' ? 0.72 : -0.72;
          const snapped = localToWorldXZ(snappedLx, lz, w.cx, w.cz, w.angle);
          player.x = snapped.wx;
          player.z = snapped.wz;

          const { fx: wfx, fz: wfz } = forwardFromHeading(w.angle);
          const { rx: wrx, rz: wrz } = rightFromHeading(w.angle);
          const nSign = w.side === 'left' ? 1 : -1;

          player.wallNormalX = wrx * nSign;
          player.wallNormalZ = wrz * nSign;
          player.wallForwardX = wfx;
          player.wallForwardZ = wfz;
          activeWall = w.side;
          activeWallId = w.id;
          break;
        }
      }
      if (activeWall) break;
    }

    // 3b. Exterior Sides of Any Skyscraper Building (Slide/Run on the Side of Buildings!)
    if (!activeWall) {
      for (const seg of nearbySegments) {
        for (const p of seg.platforms) {
          if (p.isSpeedRail) continue;
          const { lx, lz } = worldToLocalXZ(player.x, player.z, p.cx, p.cz, p.angle);
          const halfL = p.length * 0.5 - 0.25;
          if (Math.abs(lz) > halfL) continue;
          // Player is airborne alongside the exterior facade below the roof lip
          if (player.y > p.y - 0.25 || player.y < p.y - 10.5) continue;

          const halfW = p.width * 0.5;
          const distRightSide = lx - halfW; // player on building's right exterior -> wall is on player's LEFT
          const distLeftSide = -halfW - lx; // player on building's left exterior -> wall is on player's RIGHT

          const { fx: pfx, fz: pfz } = forwardFromHeading(p.angle);
          const { rx: prx, rz: prz } = rightFromHeading(p.angle);

          if (distRightSide >= -0.35 && distRightSide <= 1.35) {
            const snapped = localToWorldXZ(halfW + 0.72, lz, p.cx, p.cz, p.angle);
            player.x = snapped.wx;
            player.z = snapped.wz;
            player.wallNormalX = prx;
            player.wallNormalZ = prz;
            player.wallForwardX = pfx;
            player.wallForwardZ = pfz;
            activeWall = 'left';
            activeWallId = `${p.id}-side-r`;
            break;
          } else if (distLeftSide >= -0.35 && distLeftSide <= 1.35) {
            const snapped = localToWorldXZ(-halfW - 0.72, lz, p.cx, p.cz, p.angle);
            player.x = snapped.wx;
            player.z = snapped.wz;
            player.wallNormalX = -prx;
            player.wallNormalZ = -prz;
            player.wallForwardX = pfx;
            player.wallForwardZ = pfz;
            activeWall = 'right';
            activeWallId = `${p.id}-side-l`;
            break;
          }
        }
        if (activeWall) break;
      }
    }
  }

  if (activeWall && activeWallId) {
    const isFreshLatch = player.wallRunning !== activeWall;
    player.wallRunning = activeWall;
    player.wallRunTimer += dt;
    player.airJumpsLeft = 1;

    if (isFreshLatch) {
      player.vy = Math.max(player.vy, 3.8);
      if (player.lastWallId !== activeWallId) {
        player.lastWallId = activeWallId;
        events.push({
          type: 'wall_run_start',
          x: player.x,
          y: player.y + 1.0,
          z: player.z,
          intensity: 0.75,
        });
      }
    }

    // Holding Slide while running on the side of a building triggers a high-speed BUILDING SIDE SLIDE!
    if (input.slideHeld) {
      if (!player.wallSliding) {
        player.wallSliding = true;
        player.trauma = Math.min(1, player.trauma + 0.25);
        if (player.lastWallSlideId !== activeWallId) {
          player.lastWallSlideId = activeWallId;
          events.push({
            type: 'wall_slide_start',
            x: player.x,
            y: player.y + 0.9,
            z: player.z,
            intensity: 0.95,
          });
        }
      }
      player.wallSlideSparkTimer += dt;
    } else {
      player.wallSliding = false;
      player.wallSlideSparkTimer = 0;
    }
  } else {
    player.wallRunning = null;
    player.wallSliding = false;
    player.wallRunTimer = 0;
    player.wallSlideSparkTimer = 0;
  }

  // 4. Oriented Launch Pads
  for (const seg of nearbySegments) {
    for (const pad of seg.launchPads) {
      const { lx, lz } = worldToLocalXZ(player.x, player.z, pad.cx, pad.cz, pad.angle);
      const halfW = pad.width * 0.5 + PLAYER_RADIUS;
      const halfL = pad.length * 0.5 + PLAYER_RADIUS;
      if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfL && Math.abs(player.y - pad.y) <= 1.15) {
        const { fx: lfx, fz: lfz } = forwardFromHeading(pad.angle);
        const speed = Math.max(pad.boostSpeed, currentHorizSpeed + 5);
        player.vy = pad.boostVy;
        player.vx = lfx * speed;
        player.vz = lfz * speed;
        player.grounded = false;
        player.sliding = false;
        player.wallRunning = null;
        player.wallSliding = false;
        player.airJumpsLeft = 1;
        player.launchBoostTimer = 0.85;
        player.trauma = Math.min(1, player.trauma + 0.45);
        if (!pad.triggered) {
          pad.triggered = true;
          events.push({
            type: 'launch_pad',
            x: pad.cx,
            y: pad.y + 0.2,
            z: pad.cz,
            intensity: 1.0,
          });
        }
      }
    }
  }

  // 5. Oriented Overhead Slide Gates
  for (const seg of nearbySegments) {
    for (const gate of seg.slideGates) {
      const prevLocal = worldToLocalXZ(prevX, prevZ, gate.cx, gate.cz, gate.angle);
      const curLocal = worldToLocalXZ(player.x, player.z, gate.cx, gate.cz, gate.angle);
      const halfW = gate.width * 0.5;
      const crossedPlane = prevLocal.lz >= -0.65 && curLocal.lz <= 0.65 && Math.abs(curLocal.lz) <= 0.75;

      if (crossedPlane && Math.abs(curLocal.lx) <= halfW) {
        const headY = player.y + player.eyeHeight + 0.12;
        if (headY <= gate.yClearance) {
          if (!gate.cleared) {
            gate.cleared = true;
            const { fx: gfx, fz: gfz } = forwardFromHeading(gate.angle);
            const boost = Math.max(currentHorizSpeed + 3.5, targetMaxSpeed + 4.5);
            player.vx = gfx * boost;
            player.vz = gfz * boost;
            events.push({
              type: 'slide_clear',
              x: player.x,
              y: player.y + 0.8,
              z: player.z,
              intensity: 0.85,
            });
          }
        } else if (player.y < gate.yTop && headY > gate.yClearance) {
          // Push slightly back in gate local +Z without unfair instant death
          const pushed = localToWorldXZ(curLocal.lx, 0.78, gate.cx, gate.cz, gate.angle);
          player.x = pushed.wx;
          player.z = pushed.wz;
          player.vx *= 0.35;
          player.vz *= 0.35;
          player.trauma = Math.min(1, player.trauma + 0.55);
        }
      }
    }
  }

  // 6. Collectible Speed Rings
  for (const seg of nearbySegments) {
    for (const ring of seg.rings) {
      if (ring.collected) continue;
      const dx = player.x - ring.x;
      const dy = player.y + player.eyeHeight * 0.55 - ring.y;
      const dz = player.z - ring.z;
      const collectR = ring.radius + 0.78;
      if (dx * dx + dy * dy + dz * dz <= collectR * collectR) {
        ring.collected = true;
        if (currentHorizSpeed > 0.5) {
          const factor = (currentHorizSpeed + 1.6) / currentHorizSpeed;
          player.vx *= factor;
          player.vz *= factor;
        }
        events.push({
          type: 'ring_collect',
          x: ring.x,
          y: ring.y,
          z: ring.z,
          intensity: 0.7,
        });
      }
    }
  }

  // 7. Camera Roll (deeper dynamic tilt when sliding along building sides!), Landing Dip & Dynamic FOV
  const wallBank = player.wallSliding ? 0.33 : 0.24;
  const targetRoll =
    player.wallRunning === 'left'
      ? -wallBank
      : player.wallRunning === 'right'
        ? wallBank
        : -input.moveRight * 0.045;
  player.cameraRoll = damp(player.cameraRoll, targetRoll, 11, dt);
  player.landingDip = damp(player.landingDip, 0, 14, dt);

  const speedNorm = clamp((currentHorizSpeed - 10) / 22, 0, 1);
  const dashFovBonus = player.dashActiveTimer > 0 ? 7 : player.wallSliding ? 5 : 0;
  const targetFov = BASE_FOV + speedNorm * (MAX_FOV - BASE_FOV) + dashFovBonus;
  player.fov = damp(player.fov, targetFov, 7, dt);

  // 8. Fall-out Defeat Detection
  let referenceFloorY = 0;
  if (nearbySegments.length > 0) {
    referenceFloorY = Math.min(...nearbySegments.map((s) => Math.min(s.startY, s.endY)));
  }
  if (player.y < referenceFloorY - 17) {
    player.dead = true;
    events.push({ type: 'fall_out', x: player.x, y: player.y, z: player.z, intensity: 1.0 });
  }

  return events;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}
