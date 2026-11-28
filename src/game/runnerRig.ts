import * as THREE from 'three';
import type { PlayerState } from './types';

interface ShadowArm {
  shoulder: THREE.Group;
  elbow: THREE.Group;
}

interface ShadowLeg {
  hip: THREE.Group;
  knee: THREE.Group;
}

/**
 * Shadow-Only Articulated Runner Body Rig
 * - Completely invisible to the first-person camera (colorWrite: false, depthWrite: false),
 *   keeping the entire first-person viewport wide open with zero visible hands or legs.
 * - Casts a full, anatomically proportioned animated human shadow (head, neck, shoulders, torso,
 *   pumping arms, and sprinting/jumping/sliding legs) onto the sunlit rooftops whenever shadows are enabled.
 */
export class RunnerBodyRig {
  public readonly root = new THREE.Group();

  private readonly bodyRig = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly leftArm: ShadowArm;
  private readonly rightArm: ShadowArm;
  private readonly leftLeg: ShadowLeg;
  private readonly rightLeg: ShadowLeg;

  private readonly footShadowDisc: THREE.Mesh;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private slideBlend = 0;
  private airBlend = 0;
  private wallLeftBlend = 0;
  private wallRightBlend = 0;
  private speedBlend = 0;
  private idleClock = 0;

  constructor(contactShadowTexture: THREE.Texture) {
    this.root.name = 'runnerBodyRig';

    // Invisible to the first-person camera while casting a solid human silhouette in the sun shadow map
    const shadowOnlyMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: false,
      })
    );

    const boxGeo = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const cylGeo = this.trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 10));
    const sphereGeo = this.trackGeo(new THREE.SphereGeometry(0.5, 10, 8));
    const discGeo = this.trackGeo(new THREE.CircleGeometry(0.54, 18));

    const addShadowPart = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      sx: number,
      sy: number,
      sz: number,
      px = 0,
      py = 0,
      pz = 0
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, shadowOnlyMat);
      m.scale.set(sx, sy, sz);
      m.position.set(px, py, pz);
      m.castShadow = true;
      m.receiveShadow = false;
      parent.add(m);
      return m;
    };

    this.root.add(this.bodyRig);

    // ---- 1. Pelvis, Torso, Shoulders, Neck & Head ----
    addShadowPart(this.bodyRig, boxGeo, 0.32, 0.16, 0.19, 0, 0.88, 0);

    this.torsoGroup.position.set(0, 0.94, 0);
    this.bodyRig.add(this.torsoGroup);

    // Athletic tapered torso + broad shoulders + neck + head
    addShadowPart(this.torsoGroup, boxGeo, 0.35, 0.48, 0.21, 0, 0.24, 0);
    addShadowPart(this.torsoGroup, boxGeo, 0.46, 0.14, 0.2, 0, 0.46, 0);
    addShadowPart(this.torsoGroup, cylGeo, 0.11, 0.14, 0.11, 0, 0.56, 0);
    addShadowPart(this.torsoGroup, sphereGeo, 0.24, 0.28, 0.25, 0, 0.74, -0.01);

    // ---- 2. Anatomically Mounted Arms on Shoulders (for a clean natural running shadow!) ----
    const buildShadowArm = (side: -1 | 1): ShadowArm => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.25, 0.45, 0);
      this.torsoGroup.add(shoulder);

      // Upper arm hanging down along -Y from shoulder
      addShadowPart(shoulder, cylGeo, 0.095, 0.3, 0.095, 0, -0.15, 0);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.3, 0);
      shoulder.add(elbow);

      // Forearm + hand extending down along -Y from elbow (folds forward with +X rotation!)
      addShadowPart(elbow, cylGeo, 0.08, 0.28, 0.08, 0, -0.14, 0);
      addShadowPart(elbow, sphereGeo, 0.085, 0.12, 0.085, 0, -0.31, 0);

      return { shoulder, elbow };
    };

    this.leftArm = buildShadowArm(-1);
    this.rightArm = buildShadowArm(1);

    // ---- 3. Articulated Legs & Feet ----
    const buildShadowLeg = (side: -1 | 1): ShadowLeg => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.12, 0.88, 0);
      this.bodyRig.add(hip);

      // Thigh hanging down along -Y
      addShadowPart(hip, cylGeo, 0.145, 0.44, 0.15, 0, -0.22, 0);

      const knee = new THREE.Group();
      knee.position.set(0, -0.44, 0);
      hip.add(knee);

      // Shin + foot extending forward along -Z
      addShadowPart(knee, cylGeo, 0.11, 0.42, 0.115, 0, -0.21, 0);
      addShadowPart(knee, boxGeo, 0.12, 0.09, 0.28, 0, -0.41, -0.06);

      return { hip, knee };
    };

    this.leftLeg = buildShadowLeg(-1);
    this.rightLeg = buildShadowLeg(1);

    // ---- 4. Soft Grounded Contact Shadow Under Feet ----
    const footShadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: contactShadowTexture,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      })
    );
    this.footShadowDisc = new THREE.Mesh(discGeo, footShadowMat);
    this.footShadowDisc.rotation.x = -Math.PI / 2;
    this.footShadowDisc.position.set(0, 0.025, 0);
    this.root.add(this.footShadowDisc);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public setShadowEnabled(enabled: boolean): void {
    this.footShadowDisc.visible = enabled;
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj !== this.footShadowDisc) {
        obj.castShadow = enabled;
      }
    });
  }

  public update(
    player: PlayerState,
    _cameraPitch: number,
    cameraRoll: number,
    dt: number,
    shadowsEnabled: boolean
  ): void {
    this.idleClock += dt;
    const speed = Math.hypot(player.vx, player.vz);
    const targetSpeedNorm = THREE.MathUtils.clamp(speed / 15.0, 0, 1.15);
    const damp = (cur: number, target: number, lambda: number) =>
      THREE.MathUtils.damp(cur, target, lambda, dt);

    this.speedBlend = damp(this.speedBlend, targetSpeedNorm, 11);
    this.slideBlend = damp(this.slideBlend, player.sliding ? 1 : 0, 16);
    this.airBlend = damp(this.airBlend, !player.grounded && !player.wallRunning ? 1 : 0, 10);
    this.wallLeftBlend = damp(this.wallLeftBlend, player.wallRunning === 'left' ? 1 : 0, 14);
    this.wallRightBlend = damp(this.wallRightBlend, player.wallRunning === 'right' ? 1 : 0, 14);

    // Anchor shadow silhouette directly at the player's world feet & heading
    this.root.position.set(player.x, player.y, player.z);
    this.root.rotation.set(0, player.yaw, 0);

    const cycle = player.strideDistance * 0.58;
    const runFactor =
      THREE.MathUtils.clamp(this.speedBlend, 0, 1) *
      (1 - this.slideBlend) *
      (1 - this.airBlend * 0.72);
    const strideBounceY = -Math.cos(cycle * 2) * 0.03 * runFactor;

    // Lower body crouches cleanly during slides
    this.bodyRig.position.set(0, -this.slideBlend * 0.42 + strideBounceY, 0);
    this.torsoGroup.rotation.set(
      0.16 * runFactor - this.slideBlend * 0.65,
      Math.sin(cycle) * 0.16 * runFactor,
      cameraRoll * 0.5
    );

    // Animate Shadow Arms (hanging along -Y: +X swings arm FORWARD toward -Z, -X swings BACK toward +Z)
    const animateArm = (arm: ShadowArm, side: -1 | 1) => {
      const phase = side === -1 ? cycle : cycle + Math.PI;
      const swing = Math.sin(phase);
      const wallOnThisSide = side === -1 ? this.wallLeftBlend : this.wallRightBlend;

      const idleBreath = Math.sin(this.idleClock * 2.0) * 0.04;
      const runShoulderX = swing * 0.95 * runFactor;
      const runElbowX = (0.85 + Math.max(0, swing) * 0.55) * runFactor;

      const airShoulderX = (0.45 + side * 0.15) * this.airBlend;
      const airShoulderZ = side * 0.42 * this.airBlend;
      const airElbowX = 0.55 * this.airBlend;

      const slideShoulderX = (side === 1 ? 0.55 : -0.45) * this.slideBlend;
      const slideShoulderZ = side * 0.35 * this.slideBlend;

      arm.shoulder.rotation.set(
        idleBreath + runShoulderX + airShoulderX + slideShoulderX + wallOnThisSide * 0.8,
        0,
        side * 0.12 + airShoulderZ + slideShoulderZ + side * wallOnThisSide * 0.75
      );
      arm.elbow.rotation.set(
        0.18 + runElbowX + airElbowX + this.slideBlend * 0.45,
        0,
        0
      );
    };

    animateArm(this.leftArm, -1);
    animateArm(this.rightArm, 1);

    // Animate Shadow Legs (+X swings thigh FORWARD toward -Z, -X bends knee BACKWARD toward +Z)
    const animateLeg = (leg: ShadowLeg, side: -1 | 1) => {
      const phase = side === 1 ? cycle : cycle + Math.PI;
      const s = Math.sin(phase);
      const c = Math.cos(phase);

      const runHip = (0.96 * Math.max(0, s) - 0.68 * Math.max(0, -s)) * runFactor;
      const runKnee = -(0.16 + Math.max(0, -c) * 1.18 + Math.max(0, s) * 0.2) * runFactor;

      const airHip = (side === -1 ? 0.85 : -0.35) * this.airBlend;
      const airKnee = (side === -1 ? -1.12 : -0.55) * this.airBlend;

      const slideHip = (side === 1 ? 1.48 : 0.82) * this.slideBlend;
      const slideKnee = (side === 1 ? -0.14 : -1.24) * this.slideBlend;

      leg.hip.rotation.set(runHip + airHip + slideHip, 0, side * 0.03);
      leg.knee.rotation.set(runKnee + airKnee + slideKnee, 0, 0);
    };

    animateLeg(this.leftLeg, -1);
    animateLeg(this.rightLeg, 1);

    // Grounded soft contact shadow
    this.footShadowDisc.visible = shadowsEnabled && player.grounded;
    if (this.footShadowDisc.visible) {
      const s = 1 + this.slideBlend * 0.35 + runFactor * 0.08;
      this.footShadowDisc.scale.set(s, s * 1.15, 1);
    }
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
