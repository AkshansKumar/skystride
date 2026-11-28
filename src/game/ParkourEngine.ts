import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ParkourAudio } from './audio';
import { CourseGenerator, forwardFromHeading } from './courseGenerator';
import {
  BASE_FOV,
  createInitialPlayerState,
  DASH_COOLDOWN,
  stepPlayerPhysics,
  worldToLocalXZ,
} from './physics';
import {
  advanceScoreFromDistance,
  applyParkourEventScore,
  createInitialScoreState,
} from './scoring';
import { createParkourTextures, type ParkourTextureSet } from './textures';
import { RunnerBodyRig } from './runnerRig';
import type {
  BuildingStyle,
  CourseSegment,
  GamePhase,
  HudSnapshot,
  ParkourEvent,
  ParkourInput,
  PlayerState,
  RunSummary,
  ScoreState,
  SolidBuilding,
} from './types';

interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onGameOver: (summary: RunSummary) => void;
  onPhaseChange: (phase: GamePhase) => void;
  onPointerLockChange: (locked: boolean) => void;
}

interface RingVisual {
  id: string;
  group: THREE.Group;
  baseY: number;
  phase: number;
}

interface FanVisual {
  mesh: THREE.Object3D;
  speed: number;
}

interface SegmentVisual {
  segment: CourseSegment;
  group: THREE.Group;
  rings: RingVisual[];
  fans: FanVisual[];
}

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
}

interface SkylineTower {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  poolIndex: number;
  slotIndex: number;
  hasCrown: boolean;
  crownH: number;
  crownOffsetX: number;
  crownOffsetZ: number;
  crownScaleX: number;
  crownScaleZ: number;
  detailKind: 'hvac_twin' | 'mast' | 'water_tank' | 'bulkhead';
  accentKind: 'none' | 'block' | 'spire' | 'roof_banner' | 'crane' | 'band';
  accentColor: number;
}

interface TrafficCar {
  x: number;
  z: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
  speed: number;
  length: number;
}

interface PedestrianAgent {
  x: number;
  z: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
  speed: number;
  phase: number;
}

interface AerialCraft {
  x: number;
  y: number;
  z: number;
  angle: number;
  speed: number;
  bobPhase: number;
}

interface SkyBird {
  x: number;
  y: number;
  z: number;
  angle: number;
  speed: number;
  wingPhase: number;
}

const MAX_PARTICLES = 120;
const SKYLINE_COUNT = 324;
const TRAFFIC_COUNT = 84;
const PEDESTRIAN_COUNT = 56;
const AERIAL_COUNT = 16;
const BIRD_COUNT = 54;
const SEGMENTS_AHEAD = 10;

// Pre-allocated scratch math helpers (Zero GC in render loop)
const _dummyObj = new THREE.Object3D();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _color = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class ParkourEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private textures: ParkourTextureSet;
  private runnerRig: RunnerBodyRig;
  private audio = new ParkourAudio();
  private isSoftwareGl: boolean;
  private shadowsEnabled: boolean;

  private sharedGeo: Record<string, THREE.BufferGeometry> = {};
  private sharedMat: Record<string, THREE.Material> = {};

  private generator = new CourseGenerator(20261128);
  private activeSegments: SegmentVisual[] = [];

  // 360° White-Primary High-Detail Varied Metropolis + Street Canyon + Living Population
  private skylinePools: THREE.InstancedMesh[] = [];
  private skylineBoxGeo!: THREE.BoxGeometry;
  private skylineCylGeo!: THREE.CylinderGeometry;
  private skylineCrownMesh!: THREE.InstancedMesh;
  private skylineAccentMesh!: THREE.InstancedMesh;
  private skylineDetailMesh!: THREE.InstancedMesh;
  private skylineDarkDetailMesh!: THREE.InstancedMesh;
  private skylineData: SkylineTower[] = [];
  private nearbySolidBuildings: SolidBuilding[] = [];
  private streetPlane!: THREE.Mesh;

  // Living City Population (Street Traffic, Sidewalk Pedestrians, Aerial Craft, Soaring Birds)
  private trafficMesh!: THREE.InstancedMesh;
  private trafficData: TrafficCar[] = [];
  private pedestrianMesh!: THREE.InstancedMesh;
  private pedestrianData: PedestrianAgent[] = [];
  private aerialBodyMesh!: THREE.InstancedMesh;
  private aerialRotorMesh!: THREE.InstancedMesh;
  private aerialData: AerialCraft[] = [];
  private birdMesh!: THREE.InstancedMesh;
  private birdData: SkyBird[] = [];
  private cityClock = 0;

  // Zero-GC Particle Pool
  private particleMesh!: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // Game Loop & Simulation State
  private phase: GamePhase = 'title';
  private player: PlayerState = createInitialPlayerState();
  private scoreState: ScoreState = createInitialScoreState();
  private titleClock = 0;
  private fallDelayTimer = 0;
  private pendingFallSummary = false;
  private hudEmitAccum = 0;
  private wallSlideSparkAccum = 0;
  private calloutSeq = 0;
  private lastHudCallout = '';
  private frameId = 0;
  private lastTimeMs = 0;
  private disposed = false;

  // Unified Input State (PC + Mobile)
  private keysPressed = new Set<string>();
  private jumpEdgeQueued = false;
  private slideEdgeQueued = false;
  private dashEdgeQueued = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchJumpHeld = false;
  private touchSlideHeld = false;
  private mouseDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private pointerLocked = false;
  private yaw = 0;
  private pitch = -0.04;
  private lookSensitivity = 1.0;
  private resolutionScale = 1.0;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    callbacks: EngineCallbacks,
    initialShadowsEnabled = true
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.shadowsEnabled = initialShadowsEnabled;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.shadowMap.enabled = this.shadowsEnabled;
    this.renderer.shadowMap.type = this.isSoftwareGl
      ? THREE.BasicShadowMap
      : THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth || 1280;
    const height = container.clientHeight || window.innerHeight || 720;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Crisp Sunlit Mirror's Edge Azure Daylight Sky & Luminous Coastal Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcbe8fb);
    this.scene.fog = new THREE.Fog(0xcbe8fb, 85, 375);

    // Studio PBR Environment Reflections (balanced so crisp directional shadows never wash out!)
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = this.shadowsEnabled ? 0.32 : 0.72;
    pmremGenerator.dispose();

    this.camera = new THREE.PerspectiveCamera(BASE_FOV, width / height, 0.15, 490);
    this.camera.rotation.order = 'YXZ';

    // Crisp High-Altitude Sun + Cool Sky-Blue GI Bounce (dramatic icy-blue Mirror's Edge shadows on pure white concrete!)
    this.hemiLight = new THREE.HemisphereLight(
      0x68b8ff,
      0x4f769e,
      this.shadowsEnabled ? 0.44 : 0.94
    );
    this.hemiLight.position.set(0, 90, 0);
    this.scene.add(this.hemiLight);

    // Sun angled from behind-left-high so sunlit white rooftops gleam while buildings, props & the runner's full human shadow project crisply ahead-right!
    this.sunLight = new THREE.DirectionalLight(0xfffdf7, this.shadowsEnabled ? 2.38 : 1.54);
    this.sunLight.position.set(-16, 46, 34);
    this.sunLight.castShadow = this.shadowsEnabled;
    const shadowRes = this.isSoftwareGl ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 210;
    const d = 46;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x8ec8ff, this.shadowsEnabled ? 0.22 : 0.54);
    this.rimLight.position.set(-44, 30, -34);
    this.scene.add(this.rimLight);

    // Procedural Textures & Shared PBR Materials
    this.textures = createParkourTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.initSharedAssets();
    this.initSkyDome();
    this.initStreetCanyon();
    this.initDistantSkyline();
    this.initCityPopulation();
    this.initParticlePool();

    // Articulated First-Person Runner Body Rig (hands, arms, legs, sneakers & full person shadow)
    this.runnerRig = new RunnerBodyRig(this.textures.contactShadowMap);
    this.runnerRig.setVisible(false);
    this.runnerRig.setShadowEnabled(this.shadowsEnabled);
    this.scene.add(this.runnerRig.root);

    // Build initial curved building-to-building course & render first frame immediately
    this.rebuildCourse(20261128);
    this.updateTitleCamera(0);
    this.syncSunLightToCamera();
    this.renderer.render(this.scene, this.camera);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private initSharedAssets(): void {
    this.sharedGeo = {
      box1: new THREE.BoxGeometry(1, 1, 1),
      cyl1: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
      ringOuter: new THREE.TorusGeometry(0.95, 0.1, 10, 28),
      ringInner: new THREE.OctahedronGeometry(0.26, 0),
      plane1: new THREE.PlaneGeometry(1, 1),
      contactDisc: new THREE.CircleGeometry(1, 16),
      particle: new THREE.BoxGeometry(0.18, 0.18, 0.18),
    };

    this.sharedMat = {
      concreteDeck: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.concreteMap,
        bumpMap: this.textures.concreteBump,
        bumpScale: 0.045,
        roughness: 0.82,
        metalness: 0.05,
      }),
      speedRailDeck: new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        roughness: 0.3,
        metalness: 0.55,
      }),
      facadeGlass: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.glassFacadeMap,
        roughnessMap: this.textures.glassFacadeRoughness,
        roughness: 1.0,
        metalness: 0.34,
        envMapIntensity: 1.25,
      }),
      facadeConcrete: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.concreteFacadeMap,
        bumpMap: this.textures.concreteFacadeBump,
        bumpScale: 0.085,
        roughness: 0.78,
        metalness: 0.05,
      }),
      facadeRibbed: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.ribbedFacadeMap,
        bumpMap: this.textures.ribbedFacadeBump,
        bumpScale: 0.11,
        roughness: 0.44,
        metalness: 0.24,
        envMapIntensity: 1.15,
      }),
      facadeTerracotta: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.terracottaFacadeMap,
        roughness: 0.16,
        metalness: 0.56,
        envMapIntensity: 1.35,
      }),
      pureWhiteWall: new THREE.MeshStandardMaterial({
        color: 0xf6f9fc,
        roughness: 0.62,
        metalness: 0.06,
      }),
      copingTrim: new THREE.MeshStandardMaterial({
        color: 0xe6edf4,
        roughness: 0.45,
        metalness: 0.18,
      }),
      warmStoneTrim: new THREE.MeshStandardMaterial({
        color: 0xd9e4ef,
        roughness: 0.48,
        metalness: 0.2,
      }),
      darkSteel: new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.36,
        metalness: 0.68,
      }),
      brushedMetal: new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.28,
        metalness: 0.72,
      }),
      glassRailing: new THREE.MeshStandardMaterial({
        color: 0x7bc2f5,
        transparent: true,
        opacity: 0.38,
        roughness: 0.1,
        metalness: 0.68,
        depthWrite: false,
      }),
      solarPanel: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.solarBlueMap,
        roughness: 0.2,
        metalness: 0.48,
      }),
      accentBlue: new THREE.MeshStandardMaterial({
        color: 0x1560e8,
        roughness: 0.34,
        metalness: 0.18,
      }),
      accentOrange: new THREE.MeshStandardMaterial({
        color: 0xf26b14,
        roughness: 0.36,
        metalness: 0.14,
      }),
      accentGreen: new THREE.MeshStandardMaterial({
        color: 0x10b981,
        roughness: 0.42,
        metalness: 0.1,
      }),
      accentYellow: new THREE.MeshStandardMaterial({
        color: 0xf5c418,
        roughness: 0.34,
        metalness: 0.14,
      }),
      accentMagenta: new THREE.MeshStandardMaterial({
        color: 0xe11d74,
        roughness: 0.34,
        metalness: 0.16,
      }),
      accentCyan: new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        roughness: 0.3,
        metalness: 0.22,
      }),
      skinTone: new THREE.MeshStandardMaterial({
        color: 0xf1c7a5,
        roughness: 0.72,
        metalness: 0.02,
      }),
      billboardYellow: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.billboardYellowMap,
        roughness: 0.32,
        metalness: 0.08,
      }),
      billboardBlue: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.billboardBlueMap,
        roughness: 0.32,
        metalness: 0.08,
      }),
      billboardOrange: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.billboardOrangeMap,
        roughness: 0.32,
        metalness: 0.08,
      }),
      billboardGreen: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.billboardGreenMap,
        roughness: 0.32,
        metalness: 0.08,
      }),
      billboardMagenta: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.billboardMagentaMap,
        roughness: 0.32,
        metalness: 0.08,
      }),
      runnerRed: new THREE.MeshStandardMaterial({
        color: 0xe82c25,
        emissive: 0x6b100b,
        emissiveIntensity: 0.32,
        roughness: 0.32,
        metalness: 0.14,
      }),
      laserRed: new THREE.MeshStandardMaterial({
        color: 0xff3b30,
        emissive: 0xff2a1f,
        emissiveIntensity: 1.45,
        roughness: 0.15,
        metalness: 0.1,
      }),
      amberBeacon: new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.05,
        roughness: 0.2,
        metalness: 0.35,
      }),
      wallRunFace: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.wallRunMap,
        roughness: 0.34,
        metalness: 0.18,
      }),
      hazardBeam: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.hazardStripeMap,
        roughness: 0.36,
        metalness: 0.22,
      }),
      launchPadTop: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.launchPadMap,
        emissive: 0xe82c25,
        emissiveIntensity: 0.35,
        roughness: 0.26,
        metalness: 0.32,
      }),
      vaultCrate: new THREE.MeshStandardMaterial({
        color: 0xf4f7fb,
        roughness: 0.56,
        metalness: 0.1,
      }),
      ringGold: new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 0.52,
        roughness: 0.18,
        metalness: 0.85,
      }),
      ringCore: new THREE.MeshStandardMaterial({
        color: 0xfffbeb,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.15,
        roughness: 0.15,
        metalness: 0.2,
      }),
      helipadDecal: new THREE.MeshBasicMaterial({
        map: this.textures.helipadMap,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      contactShadow: new THREE.MeshBasicMaterial({
        map: this.textures.contactShadowMap,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
      skylineCrown: new THREE.MeshStandardMaterial({
        color: 0xf4f8fc,
        bumpMap: this.textures.concreteBump,
        bumpScale: 0.035,
        roughness: 0.48,
        metalness: 0.18,
      }),
      skylineAccent: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.accentCladdingMap,
        bumpMap: this.textures.accentCladdingBump,
        bumpScale: 0.095,
        roughness: 0.36,
        metalness: 0.18,
      }),
      skylineDetail: new THREE.MeshStandardMaterial({
        color: 0xe6eef6,
        roughness: 0.42,
        metalness: 0.38,
      }),
      skylineDarkDetail: new THREE.MeshStandardMaterial({
        color: 0x2f3d4e,
        roughness: 0.38,
        metalness: 0.62,
      }),
      streetCanyon: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.streetGridMap,
        roughness: 0.9,
        metalness: 0.04,
      }),
    };
  }

  private facadeMaterialFor(style: BuildingStyle, variantIndex = 0): THREE.Material {
    switch (style) {
      case 'terracotta':
        return this.sharedMat.facadeTerracotta;
      case 'concrete':
        return this.sharedMat.facadeConcrete;
      case 'penthouse':
        return variantIndex % 2 === 0 ? this.sharedMat.facadeRibbed : this.sharedMat.facadeGlass;
      case 'glass':
      default:
        return variantIndex % 3 === 0 ? this.sharedMat.facadeRibbed : this.sharedMat.facadeGlass;
    }
  }

  private initSkyDome(): void {
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 1024;
    skyCanvas.height = 512;
    const ctx = skyCanvas.getContext('2d')!;

    // Iconic Mirror's Edge vivid azure daytime sky dominating above crisp horizon cumulus clouds
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, '#045ec4');
    grad.addColorStop(0.28, '#0f86e6');
    grad.addColorStop(0.42, '#34a9f7');
    grad.addColorStop(0.49, '#9cd9fc');
    grad.addColorStop(0.525, '#eef8ff'); // crisp sunlit horizon
    grad.addColorStop(0.57, '#7dc4e8'); // coastal sunlit ocean bay shimmer
    grad.addColorStop(0.72, '#62afd9');
    grad.addColorStop(1.0, '#b5d4e8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 512);

    // Subtle sunlit atmospheric glare off to the side
    const sunX = 180;
    const sunY = 228;
    const halo = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 150);
    halo.addColorStop(0.0, 'rgba(255, 255, 252, 0.85)');
    halo.addColorStop(0.32, 'rgba(235, 248, 255, 0.42)');
    halo.addColorStop(1.0, 'rgba(204, 236, 255, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 1024, 512);

    // Compact, bright sunlit cumulus cloud banks hugging the horizon (leaving huge vivid blue sky above!)
    const drawCumulusCluster = (cx: number, cy: number, spread: number, puffs: number) => {
      for (let j = 0; j < puffs; j++) {
        const px = cx + ((j - puffs * 0.5) / puffs) * spread;
        const py = cy - Math.sin((j / Math.max(1, puffs - 1)) * Math.PI) * (spread * 0.1) + ((j * 13) % 8) - 4;
        const r = spread * (0.09 + ((j * 11) % 5) * 0.014);

        const under = ctx.createRadialGradient(px, py + r * 0.2, r * 0.1, px, py + r * 0.16, r);
        under.addColorStop(0.0, 'rgba(170, 216, 248, 0.55)');
        under.addColorStop(1.0, 'rgba(170, 216, 248, 0)');
        ctx.fillStyle = under;
        ctx.beginPath();
        ctx.arc(px, py + r * 0.16, r, 0, Math.PI * 2);
        ctx.fill();

        const top = ctx.createRadialGradient(px - r * 0.08, py - r * 0.1, r * 0.06, px, py, r * 0.94);
        top.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
        top.addColorStop(0.6, 'rgba(246, 252, 255, 0.65)');
        top.addColorStop(1.0, 'rgba(246, 252, 255, 0)');
        ctx.fillStyle = top;
        ctx.beginPath();
        ctx.arc(px, py, r * 0.94, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    drawCumulusCluster(120, 252, 150, 9);
    drawCumulusCluster(340, 248, 170, 10);
    drawCumulusCluster(600, 254, 155, 9);
    drawCumulusCluster(860, 249, 165, 10);

    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    const skyGeo = new THREE.SphereGeometry(420, 32, 20);
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.name = 'skyDome';
    this.scene.add(skyDome);
  }

  private initStreetCanyon(): void {
    // Sunlit urban city avenue floor far below the rooftops (Photo 1 street canyon depth!)
    const streetGeo = new THREE.PlaneGeometry(520, 520);
    this.streetPlane = new THREE.Mesh(streetGeo, this.sharedMat.streetCanyon);
    this.streetPlane.rotation.x = -Math.PI / 2;
    this.streetPlane.position.set(0, -52, 0);
    this.streetPlane.receiveShadow = true;
    this.scene.add(this.streetPlane);
  }

  private initDistantSkyline(): void {
    this.skylineBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.skylineCylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);

    // Pre-assign each of the 324 dense towers to 1 of 5 distinct architectural styles:
    // 0: Precast recessed concrete blocks (Mirror's Edge Photo 1 white residential/office)
    // 1: Horizontal ribbon-window glass towers (classic modernist corporate)
    // 2: Vertical white louver-fin skyscrapers (ribbed sunlit architecture)
    // 3: Luminous pale sky-cyan glass curtain-wall towers
    // 4: Curved cylindrical white office towers (iconic Photo 1 circular tower!)
    const poolAssignments: number[] = new Array(SKYLINE_COUNT);
    const poolCounts = [0, 0, 0, 0, 0];
    for (let i = 0; i < SKYLINE_COUNT; i++) {
      const h = (i * 7 + Math.floor(i / 18) * 13) % 20;
      let pool = 0;
      if (h < 5) pool = 0;        // 25% precast white concrete
      else if (h < 10) pool = 1;  // 25% horizontal ribbon-window glass
      else if (h < 14) pool = 2;  // 20% vertical ribbed white fins
      else if (h < 17) pool = 3;  // 15% pale sky-cyan glass monolith
      else pool = 4;              // 15% curved cylindrical white office tower
      poolAssignments[i] = pool;
      poolCounts[pool] += 1;
    }

    const poolMaterials = [
      this.sharedMat.facadeConcrete,
      this.sharedMat.facadeGlass,
      this.sharedMat.facadeRibbed,
      this.sharedMat.facadeTerracotta,
      this.sharedMat.facadeGlass,
    ];
    const poolGeometries = [
      this.skylineBoxGeo,
      this.skylineBoxGeo,
      this.skylineBoxGeo,
      this.skylineBoxGeo,
      this.skylineCylGeo,
    ];

    this.skylinePools = poolCounts.map((count, idx) => {
      const mesh = new THREE.InstancedMesh(poolGeometries[idx], poolMaterials[idx], Math.max(1, count));
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      return mesh;
    });

    this.skylineCrownMesh = new THREE.InstancedMesh(this.skylineBoxGeo, this.sharedMat.skylineCrown, SKYLINE_COUNT);
    this.skylineCrownMesh.frustumCulled = false;
    this.skylineCrownMesh.castShadow = true;
    this.skylineCrownMesh.receiveShadow = true;

    this.skylineAccentMesh = new THREE.InstancedMesh(this.skylineBoxGeo, this.sharedMat.skylineAccent, SKYLINE_COUNT);
    this.skylineAccentMesh.frustumCulled = false;
    this.skylineAccentMesh.castShadow = true;
    this.skylineAccentMesh.receiveShadow = true;

    // Twin detailed rooftop mechanical units / water tanks / antennae per surrounding tower
    this.skylineDetailMesh = new THREE.InstancedMesh(
      this.skylineBoxGeo,
      this.sharedMat.skylineDetail,
      SKYLINE_COUNT * 2
    );
    this.skylineDetailMesh.frustumCulled = false;
    this.skylineDetailMesh.castShadow = true;
    this.skylineDetailMesh.receiveShadow = true;

    // Dark recessed rooftop mechanical frames / louver grilles for architectural shadow contrast
    this.skylineDarkDetailMesh = new THREE.InstancedMesh(
      this.skylineBoxGeo,
      this.sharedMat.skylineDarkDetail,
      SKYLINE_COUNT
    );
    this.skylineDarkDetailMesh.frustumCulled = false;
    this.skylineDarkDetailMesh.castShadow = true;
    this.skylineDarkDetailMesh.receiveShadow = true;

    // Crisp pure-white primary architectural palette with subtle sunlit/cool tonal variance
    const whitePalette = [0xffffff, 0xfcfdff, 0xf7fbff, 0xf2f7fc, 0xffffff, 0xedf5fc];
    // Vibrant Mirror's Edge corrugated architectural cladding accents
    const accentColors = [
      0xf26b14, // safety orange (Photo 1 iconic corrugated orange block!)
      0x1560e8, // cobalt blue
      0x10b981, // emerald green
      0xf5c418, // sun yellow
      0xe11d74, // vivid magenta
      0x06b6d4, // electric cyan
      0xe82c25, // runner red
    ];
    const detailKinds: SkylineTower['detailKind'][] = ['hvac_twin', 'mast', 'water_tank', 'bulkhead'];

    const poolCursors = [0, 0, 0, 0, 0];
    const gridCols = 18;
    const cellSpacing = 19.5;
    for (let i = 0; i < SKYLINE_COUNT; i++) {
      const gx = ((i % gridCols) - (gridCols - 1) * 0.5) * cellSpacing + (((i * 13) % 7) - 3);
      const gz = (Math.floor(i / gridCols) - (gridCols - 1) * 0.5) * cellSpacing + (((i * 19) % 7) - 3);
      const poolIndex = poolAssignments[i];
      const slotIndex = poolCursors[poolIndex]++;

      // Varied architectural proportions: slender towers, wide slab blocks, cylindrical drums, mid-rise terraces
      const tier = i % 10;
      const isTallDowntown = tier === 0 || tier === 5 || poolIndex === 3;
      const isMidRiseTerrace = !isTallDowntown && (tier === 1 || tier === 3 || tier === 6 || tier === 8);
      const isSlabBlock = poolIndex === 0 && i % 3 === 0;

      let sx = isTallDowntown ? 12.5 + ((i * 7) % 8) : 11.2 + ((i * 5) % 7);
      let sz = isTallDowntown ? 12.5 + ((i * 11) % 8) : 11.2 + ((i * 7) % 7);
      if (isSlabBlock) {
        sx = 15.8 + (i % 4);
        sz = 9.8 + (i % 3);
      } else if (poolIndex === 4) {
        // Cylindrical tower uses symmetric circular diameter
        const diam = 12.0 + ((i * 5) % 7);
        sx = diam;
        sz = diam;
      }

      const sy = isTallDowntown
        ? 106 + ((i * 29) % 94)
        : isMidRiseTerrace
          ? 42 + ((i * 17) % 20)
          : 64 + ((i * 23) % 36);
      const y = sy * 0.5 - 52;
      const rotY = poolIndex === 4 ? (i % 8) * (Math.PI / 4) : (i % 2) * (Math.PI / 2);

      // Varied stepped crowns & offset mechanical penthouses
      const hasCrown = i % 5 !== 0;
      const crownH = hasCrown ? 2.6 + ((i * 3) % 8) : 0;
      const crownScaleX = poolIndex === 4 ? 0.62 : 0.48 + ((i * 7) % 4) * 0.1;
      const crownScaleZ = poolIndex === 4 ? 0.62 : 0.46 + ((i * 5) % 4) * 0.1;
      const crownOffsetX = poolIndex === 4 ? 0 : (((i * 11) % 3) - 1) * sx * 0.14;
      const crownOffsetZ = poolIndex === 4 ? 0 : (((i * 17) % 3) - 1) * sz * 0.14;

      // Rich colorful corrugated cladding modules across ~56% of white towers
      let accentKind: SkylineTower['accentKind'] = 'none';
      const mod = i % 11;
      if (mod === 1 || mod === 4) accentKind = 'block';
      else if (mod === 2 || mod === 7) accentKind = 'roof_banner';
      else if (mod === 5) accentKind = 'spire';
      else if (mod === 9) accentKind = 'crane';
      else if (mod === 10) accentKind = 'band';

      const accentColor =
        accentKind === 'crane'
          ? (i % 2 === 0 ? 0xf5c418 : 0xf26b14)
          : accentColors[(i * 3 + poolIndex) % accentColors.length];

      this.skylineData.push({
        x: gx,
        y,
        z: gz,
        sx,
        sy,
        sz,
        rotY,
        poolIndex,
        slotIndex,
        hasCrown,
        crownH,
        crownOffsetX,
        crownOffsetZ,
        crownScaleX,
        crownScaleZ,
        detailKind: detailKinds[(i + poolIndex) % detailKinds.length],
        accentKind,
        accentColor,
      });

      _color.setHex(whitePalette[i % whitePalette.length]);
      this.skylinePools[poolIndex].setColorAt(slotIndex, _color);
      _color.setHex(accentColor);
      this.skylineAccentMesh.setColorAt(i, _color);
    }

    for (const poolMesh of this.skylinePools) {
      if (poolMesh.instanceColor) poolMesh.instanceColor.needsUpdate = true;
    }
    if (this.skylineAccentMesh.instanceColor) {
      this.skylineAccentMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.skylineCrownMesh);
    this.scene.add(this.skylineAccentMesh);
    this.scene.add(this.skylineDetailMesh);
    this.scene.add(this.skylineDarkDetailMesh);
  }

  private initCityPopulation(): void {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);

    // 1. Sunlit Street Canyon Vehicles (sleek white + vibrant primary accent cars moving far below!)
    const carMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.4 });
    this.trafficMesh = new THREE.InstancedMesh(unitBox, carMat, TRAFFIC_COUNT);
    this.trafficMesh.frustumCulled = false;
    const carPalette = [0xffffff, 0xf8fafc, 0xe82c25, 0x1560e8, 0xf5c418, 0xf26b14, 0x10b981, 0x06b6d4, 0xe11d74];

    for (let i = 0; i < TRAFFIC_COUNT; i++) {
      const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
      const dir: 1 | -1 = (i % 4) < 2 ? 1 : -1;
      const laneBlock = ((i % 10) - 5) * 32.5 + (dir > 0 ? 2.6 : -2.6);
      const along = (((i * 41) % 320) - 160);
      const x = axis === 'z' ? laneBlock : along;
      const z = axis === 'z' ? along : laneBlock;
      this.trafficData.push({
        x,
        z,
        axis,
        dir,
        speed: 11 + (i % 7) * 2.4,
        length: 3.4 + (i % 3) * 0.9,
      });
      _color.setHex(carPalette[i % carPalette.length]);
      this.trafficMesh.setColorAt(i, _color);
    }
    if (this.trafficMesh.instanceColor) this.trafficMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.trafficMesh);

    // 2. Sidewalk Pedestrians walking along sunlit city avenues below
    const pedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.08 });
    this.pedestrianMesh = new THREE.InstancedMesh(unitBox, pedMat, PEDESTRIAN_COUNT);
    this.pedestrianMesh.frustumCulled = false;
    const pedPalette = [0xf26b14, 0x1560e8, 0x10b981, 0xf5c418, 0xe11d74, 0xffffff, 0x06b6d4, 0xe82c25];

    for (let i = 0; i < PEDESTRIAN_COUNT; i++) {
      const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
      const dir: 1 | -1 = (i % 4) < 2 ? 1 : -1;
      const sidewalkOffset = ((i % 10) - 5) * 32.5 + (dir > 0 ? 8.2 : -8.2);
      const along = (((i * 53) % 280) - 140);
      this.pedestrianData.push({
        x: axis === 'z' ? sidewalkOffset : along,
        z: axis === 'z' ? along : sidewalkOffset,
        axis,
        dir,
        speed: 2.2 + (i % 4) * 0.55,
        phase: i * 1.1,
      });
      _color.setHex(pedPalette[i % pedPalette.length]);
      this.pedestrianMesh.setColorAt(i, _color);
    }
    if (this.pedestrianMesh.instanceColor) this.pedestrianMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.pedestrianMesh);

    // 3. Skyline Aerial Shuttles / Helicopters & Delivery Drones cruising between white skyscrapers
    const aerialMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.45 });
    const rotorMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.7 });
    this.aerialBodyMesh = new THREE.InstancedMesh(unitBox, aerialMat, AERIAL_COUNT);
    this.aerialBodyMesh.frustumCulled = false;
    this.aerialRotorMesh = new THREE.InstancedMesh(unitBox, rotorMat, AERIAL_COUNT);
    this.aerialRotorMesh.frustumCulled = false;
    const aerialPalette = [0xffffff, 0xe82c25, 0x1560e8, 0xf26b14, 0x06b6d4, 0xf5c418, 0x10b981];

    for (let i = 0; i < AERIAL_COUNT; i++) {
      this.aerialData.push({
        x: (((i * 67) % 260) - 130),
        y: 20 + (i % 6) * 6.5,
        z: (((i * 89) % 260) - 130),
        angle: (i % 8) * (Math.PI / 4),
        speed: 12 + (i % 5) * 3.5,
        bobPhase: i * 0.9,
      });
      _color.setHex(aerialPalette[i % aerialPalette.length]);
      this.aerialBodyMesh.setColorAt(i, _color);
    }
    if (this.aerialBodyMesh.instanceColor) this.aerialBodyMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.aerialBodyMesh);
    this.scene.add(this.aerialRotorMesh);

    // 4. Soaring White City Birds wheeling across the bright azure sky
    const birdMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xdbeafe,
      emissiveIntensity: 0.25,
      roughness: 0.5,
      metalness: 0.05,
    });
    this.birdMesh = new THREE.InstancedMesh(unitBox, birdMat, BIRD_COUNT);
    this.birdMesh.frustumCulled = false;

    for (let i = 0; i < BIRD_COUNT; i++) {
      // Group into lively flocks of 6
      const flock = Math.floor(i / 6);
      const member = i % 6;
      const baseAngle = flock * 0.85;
      this.birdData.push({
        x: (((flock * 71) % 220) - 110) + (member - 2.5) * 3.2,
        y: 15 + (flock % 5) * 6 + (member % 3) * 1.4,
        z: (((flock * 97) % 220) - 110) + ((member * 7) % 5 - 2) * 3.0,
        angle: baseAngle,
        speed: 9.5 + (flock % 4) * 1.8,
        wingPhase: i * 1.3,
      });
    }
    this.scene.add(this.birdMesh);
  }

  private updateCityPopulation(dt: number, anchorX: number, anchorZ: number): void {
    this.cityClock += dt;
    const t = this.cityClock;
    const span = 320;
    const halfSpan = span * 0.5;

    // 1. Update Street Canyon Cars
    for (let i = 0; i < TRAFFIC_COUNT; i++) {
      const c = this.trafficData[i];
      if (c.axis === 'z') {
        c.z += c.dir * c.speed * dt;
      } else {
        c.x += c.dir * c.speed * dt;
      }
      while (c.x - anchorX > halfSpan) c.x -= span;
      while (c.x - anchorX < -halfSpan) c.x += span;
      while (c.z - anchorZ > halfSpan) c.z -= span;
      while (c.z - anchorZ < -halfSpan) c.z += span;

      _dummyObj.position.set(c.x, -51.2, c.z);
      _dummyObj.rotation.set(0, c.axis === 'z' ? 0 : Math.PI / 2, 0);
      _dummyObj.scale.set(1.75, 1.15, c.length);
      _dummyObj.updateMatrix();
      this.trafficMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    this.trafficMesh.instanceMatrix.needsUpdate = true;

    // 2. Update Sidewalk Pedestrians
    const pedSpan = 280;
    const pedHalf = pedSpan * 0.5;
    for (let i = 0; i < PEDESTRIAN_COUNT; i++) {
      const p = this.pedestrianData[i];
      if (p.axis === 'z') p.z += p.dir * p.speed * dt;
      else p.x += p.dir * p.speed * dt;
      while (p.x - anchorX > pedHalf) p.x -= pedSpan;
      while (p.x - anchorX < -pedHalf) p.x += pedSpan;
      while (p.z - anchorZ > pedHalf) p.z -= pedSpan;
      while (p.z - anchorZ < -pedHalf) p.z += pedSpan;

      const bob = Math.abs(Math.sin(t * 7.5 + p.phase)) * 0.14;
      _dummyObj.position.set(p.x, -50.9 + bob, p.z);
      _dummyObj.rotation.set(0, 0, 0);
      _dummyObj.scale.set(0.65, 1.85, 0.65);
      _dummyObj.updateMatrix();
      this.pedestrianMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    this.pedestrianMesh.instanceMatrix.needsUpdate = true;

    // 3. Update Aerial Shuttles & Helicopters
    const airSpan = 280;
    const airHalf = airSpan * 0.5;
    for (let i = 0; i < AERIAL_COUNT; i++) {
      const a = this.aerialData[i];
      a.x += Math.sin(a.angle) * a.speed * dt;
      a.z += Math.cos(a.angle) * a.speed * dt;
      while (a.x - anchorX > airHalf) a.x -= airSpan;
      while (a.x - anchorX < -airHalf) a.x += airSpan;
      while (a.z - anchorZ > airHalf) a.z -= airSpan;
      while (a.z - anchorZ < -airHalf) a.z += airSpan;

      const hoverY = a.y + Math.sin(t * 1.9 + a.bobPhase) * 0.65;
      _dummyObj.position.set(a.x, hoverY, a.z);
      _dummyObj.rotation.set(0.06, a.angle, 0);
      _dummyObj.scale.set(1.6, 1.3, 4.4);
      _dummyObj.updateMatrix();
      this.aerialBodyMesh.setMatrixAt(i, _dummyObj.matrix);

      // Spinning helicopter / drone rotor blade above fuselage
      _dummyObj.position.set(a.x, hoverY + 0.95, a.z);
      _dummyObj.rotation.set(0, t * 18 + i, 0);
      _dummyObj.scale.set(5.4, 0.1, 0.36);
      _dummyObj.updateMatrix();
      this.aerialRotorMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    this.aerialBodyMesh.instanceMatrix.needsUpdate = true;
    this.aerialRotorMesh.instanceMatrix.needsUpdate = true;

    // 4. Update Soaring White Birds
    const birdSpan = 230;
    const birdHalf = birdSpan * 0.5;
    for (let i = 0; i < BIRD_COUNT; i++) {
      const b = this.birdData[i];
      b.angle += Math.sin(t * 0.4 + b.wingPhase) * 0.22 * dt;
      b.x += Math.sin(b.angle) * b.speed * dt;
      b.z += Math.cos(b.angle) * b.speed * dt;
      while (b.x - anchorX > birdHalf) b.x -= birdSpan;
      while (b.x - anchorX < -birdHalf) b.x += birdSpan;
      while (b.z - anchorZ > birdHalf) b.z -= birdSpan;
      while (b.z - anchorZ < -birdHalf) b.z += birdSpan;

      const flap = Math.sin(t * 11 + b.wingPhase);
      _dummyObj.position.set(b.x, b.y + flap * 0.22, b.z);
      _dummyObj.rotation.set(0, b.angle, flap * 0.38);
      _dummyObj.scale.set(1.25, 0.14, 0.42);
      _dummyObj.updateMatrix();
      this.birdMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    this.birdMesh.instanceMatrix.needsUpdate = true;
  }

  private updateSurroundingSkyline(anchorX: number, anchorZ: number): void {
    const span = 351;
    const halfSpan = span * 0.5;

    // Keep sunlit street canyon grid snapped cleanly beneath the player
    if (this.streetPlane) {
      this.streetPlane.position.x = Math.round(anchorX / 32.5) * 32.5;
      this.streetPlane.position.z = Math.round(anchorZ / 32.5) * 32.5;
    }

    this.nearbySolidBuildings.length = 0;

    for (let i = 0; i < SKYLINE_COUNT; i++) {
      const b = this.skylineData[i];

      while (b.x - anchorX > halfSpan) b.x -= span;
      while (b.x - anchorX < -halfSpan) b.x += span;
      while (b.z - anchorZ > halfSpan) b.z -= span;
      while (b.z - anchorZ < -halfSpan) b.z += span;

      // Tight exact OBB exclusion: buildings hug right next to the play area across realistic 3.5-6m urban alleys!
      let tooCloseToCourse = false;
      const bHalf = Math.max(b.sx, b.sz) * 0.5;
      if (this.phase === 'title') {
        // Keep the title screen's panoramic flyover camera vantage cleanly unobstructed
        const titleDx = b.x - 0;
        const titleDz = b.z - 4;
        if (Math.abs(titleDx) < 9.5 + bHalf && Math.abs(titleDz) < 12 + bHalf) {
          tooCloseToCourse = true;
        }
      }
      if (!tooCloseToCourse) {
        for (const segVis of this.activeSegments) {
        const seg = segVis.segment;
        // 1. Check narrow jump-corridor spine connecting segment start -> end
        const midX = (seg.startX + seg.endX) * 0.5;
        const midZ = (seg.startZ + seg.endZ) * 0.5;
        const segLen = Math.hypot(seg.endX - seg.startX, seg.endZ - seg.startZ);
        const spineLocal = worldToLocalXZ(b.x, b.z, midX, midZ, seg.heading);
        if (
          Math.abs(spineLocal.lx) < 6.4 + bHalf &&
          Math.abs(spineLocal.lz) < segLen * 0.5 + bHalf + 1.8
        ) {
          tooCloseToCourse = true;
          break;
        }

        // 2. Check exact OBB of every playable rooftop platform (+ tight 3.4m urban alley margin)
        for (const p of seg.platforms) {
          const loc = worldToLocalXZ(b.x, b.z, p.cx, p.cz, p.angle);
          if (
            Math.abs(loc.lx) < p.width * 0.5 + bHalf + 3.4 &&
            Math.abs(loc.lz) < p.length * 0.5 + bHalf + 3.4
          ) {
            tooCloseToCourse = true;
            break;
          }
        }
        if (tooCloseToCourse) break;

        // 3. Check exact OBB of every side-of-building slide skyscraper
        for (const w of seg.wallPanels) {
          const loc = worldToLocalXZ(b.x, b.z, w.cx, w.cz, w.angle);
          if (
            Math.abs(loc.lx) < w.depth + bHalf + 3.6 &&
            Math.abs(loc.lz) < w.length * 0.5 + bHalf + 3.6
          ) {
            tooCloseToCourse = true;
            break;
          }
        }
        if (tooCloseToCourse) break;
        }
      }

      const poolMesh = this.skylinePools[b.poolIndex];
      const dSlot0 = i * 2;
      const dSlot1 = i * 2 + 1;

      if (tooCloseToCourse) {
        _dummyObj.position.set(b.x, -400, b.z);
        _dummyObj.scale.set(0.001, 0.001, 0.001);
        _dummyObj.rotation.set(0, 0, 0);
        _dummyObj.updateMatrix();
        poolMesh.setMatrixAt(b.slotIndex, _dummyObj.matrix);
        this.skylineCrownMesh.setMatrixAt(i, _dummyObj.matrix);
        this.skylineAccentMesh.setMatrixAt(i, _dummyObj.matrix);
        this.skylineDetailMesh.setMatrixAt(dSlot0, _dummyObj.matrix);
        this.skylineDetailMesh.setMatrixAt(dSlot1, _dummyObj.matrix);
        this.skylineDarkDetailMesh.setMatrixAt(i, _dummyObj.matrix);
      } else {
        // Main varied architectural tower body
        _dummyObj.position.set(b.x, b.y, b.z);
        _dummyObj.scale.set(b.sx, b.sy, b.sz);
        _dummyObj.rotation.set(0, b.rotY, 0);
        _dummyObj.updateMatrix();
        poolMesh.setMatrixAt(b.slotIndex, _dummyObj.matrix);

        const roofY = b.y + b.sy * 0.5;
        // Varied stepped architectural crown / mechanical penthouse
        if (b.hasCrown) {
          _dummyObj.position.set(
            b.x + b.crownOffsetX,
            roofY + b.crownH * 0.5,
            b.z + b.crownOffsetZ
          );
          _dummyObj.scale.set(b.sx * b.crownScaleX, b.crownH, b.sz * b.crownScaleZ);
          _dummyObj.rotation.set(0, b.rotY, 0);
          _dummyObj.updateMatrix();
          this.skylineCrownMesh.setMatrixAt(i, _dummyObj.matrix);
        } else {
          _dummyObj.position.set(b.x, -400, b.z);
          _dummyObj.scale.set(0.001, 0.001, 0.001);
          _dummyObj.rotation.set(0, 0, 0);
          _dummyObj.updateMatrix();
          this.skylineCrownMesh.setMatrixAt(i, _dummyObj.matrix);
        }

        const topY = roofY + b.crownH;

        // Crisp dark-steel parapet reveal / recessed mechanical louver box on top of roof
        _dummyObj.position.set(
          b.x + b.crownOffsetX * 0.5,
          roofY + 0.35,
          b.z + b.crownOffsetZ * 0.5
        );
        _dummyObj.scale.set(b.sx * 0.84, 0.72, b.sz * 0.84);
        _dummyObj.rotation.set(0, b.rotY, 0);
        _dummyObj.updateMatrix();
        this.skylineDarkDetailMesh.setMatrixAt(i, _dummyObj.matrix);

        // Twin architectural rooftop micro-details (HVAC chillers, comms masts, water tanks, bulkheads)
        if (b.detailKind === 'hvac_twin') {
          _dummyObj.position.set(b.x - b.sx * 0.22, roofY + 1.05, b.z - b.sz * 0.16);
          _dummyObj.scale.set(2.4, 1.5, 3.6);
          _dummyObj.rotation.set(0, b.rotY, 0);
          _dummyObj.updateMatrix();
          this.skylineDetailMesh.setMatrixAt(dSlot0, _dummyObj.matrix);

          _dummyObj.position.set(b.x + b.sx * 0.22, roofY + 0.95, b.z + b.sz * 0.18);
          _dummyObj.scale.set(2.1, 1.3, 3.2);
          _dummyObj.rotation.set(0, b.rotY, 0);
          _dummyObj.updateMatrix();
          this.skylineDetailMesh.setMatrixAt(dSlot1, _dummyObj.matrix);
        } else if (b.detailKind === 'mast') {
          // Tall slender white communications spire + rooftop transmitter base cabinet
          _dummyObj.position.set(b.x + b.crownOffsetX, topY + 6.5, b.z + b.crownOffsetZ);
          _dummyObj.scale.set(0.36, 13.0, 0.36);
          _dummyObj.rotation.set(0, 0, 0);
          _dummyObj.updateMatrix();
          this.skylineDetailMesh.setMatrixAt(dSlot0, _dummyObj.matrix);

          _dummyObj.position.set(b.x + b.crownOffsetX, topY + 1.1, b.z + b.crownOffsetZ);
          _dummyObj.scale.set(2.2, 2.2, 2.2);
          _dummyObj.rotation.set(0, b.rotY, 0);
          _dummyObj.updateMatrix();
          this.skylineDetailMesh.setMatrixAt(dSlot1, _dummyObj.matrix);
        } else if (b.detailKind === 'water_tank') {
          // Twin rooftop water/cooling towers
          _dummyObj.position.set(b.x - b.sx * 0.2, roofY + 1.65, b.z + b.sz * 0.15);
          _dummyObj.scale.set(2.5, 2.8, 2.5);
          _dummyObj.rotation.set(0, b.rotY, 0);
          _dummyObj.updateMatrix();
          this.skylineDetailMesh.setMatrixAt(dSlot0, _dummyObj.matrix);

          _dummyObj.position.set(b.x + b.sx * 0.16, roofY + 1.25, b.z - b.sz * 0.2);
          _dummyObj.scale.set(3.2, 1.8, 1.9);
          _dummyObj.rotation.set(0, b.rotY, 0);
          _dummyObj.updateMatrix();
          this.skylineDetailMesh.setMatrixAt(dSlot1, _dummyObj.matrix);
        } else {
          // Stairwell bulkhead + long horizontal ventilation duct
          _dummyObj.position.set(b.x - b.sx * 0.18, roofY + 1.4, b.z);
          _dummyObj.scale.set(2.8, 2.5, 3.8);
          _dummyObj.rotation.set(0, b.rotY, 0);
          _dummyObj.updateMatrix();
          this.skylineDetailMesh.setMatrixAt(dSlot0, _dummyObj.matrix);

          _dummyObj.position.set(b.x + b.sx * 0.2, roofY + 0.7, b.z);
          _dummyObj.scale.set(1.1, 0.9, b.sz * 0.55);
          _dummyObj.rotation.set(0, b.rotY, 0);
          _dummyObj.updateMatrix();
          this.skylineDetailMesh.setMatrixAt(dSlot1, _dummyObj.matrix);
        }

        // Corrugated Vivid Architectural Color-Block Accents (Photo 1 & 2 style)
        if (b.accentKind === 'block') {
          // Corrugated vivid architectural facade module protruding on white tower (Photo 1 iconic orange block!)
          _dummyObj.position.set(b.x, b.y + b.sy * 0.24, b.z);
          _dummyObj.scale.set(b.sx + 0.65, Math.min(18, b.sy * 0.26), b.sz + 0.65);
          _dummyObj.rotation.set(0, b.rotY, 0);
          _dummyObj.updateMatrix();
          this.skylineAccentMesh.setMatrixAt(i, _dummyObj.matrix);
        } else if (b.accentKind === 'band') {
          // Crisp architectural sky-lobby color accent collar near top of tower
          _dummyObj.position.set(b.x, roofY - 4.2, b.z);
          _dummyObj.scale.set(b.sx + 0.45, 3.2, b.sz + 0.45);
          _dummyObj.rotation.set(0, b.rotY, 0);
          _dummyObj.updateMatrix();
          this.skylineAccentMesh.setMatrixAt(i, _dummyObj.matrix);
        } else if (b.accentKind === 'roof_banner') {
          // Bold colored corporate rooftop penthouse signage cube atop white building
          _dummyObj.position.set(b.x, topY + 2.6, b.z);
          _dummyObj.scale.set(b.sx * 0.72, 5.0, 1.5);
          _dummyObj.rotation.set(0, b.rotY, 0);
          _dummyObj.updateMatrix();
          this.skylineAccentMesh.setMatrixAt(i, _dummyObj.matrix);
        } else if (b.accentKind === 'spire') {
          // Tall vivid landmark communications tower rising into azure sky (Photo 2 red spire!)
          _dummyObj.position.set(b.x, topY + 18, b.z);
          _dummyObj.scale.set(2.0, 36, 2.0);
          _dummyObj.rotation.set(0, 0, 0);
          _dummyObj.updateMatrix();
          this.skylineAccentMesh.setMatrixAt(i, _dummyObj.matrix);
        } else if (b.accentKind === 'crane') {
          // Horizontal sunlit yellow/orange tower crane jib above growing white city
          _dummyObj.position.set(b.x + 5, topY + 14, b.z);
          _dummyObj.scale.set(26, 1.4, 1.4);
          _dummyObj.rotation.set(0, (i % 5) * 0.6, 0);
          _dummyObj.updateMatrix();
          this.skylineAccentMesh.setMatrixAt(i, _dummyObj.matrix);
        } else {
          _dummyObj.position.set(b.x, -400, b.z);
          _dummyObj.scale.set(0.001, 0.001, 0.001);
          _dummyObj.rotation.set(0, 0, 0);
          _dummyObj.updateMatrix();
          this.skylineAccentMesh.setMatrixAt(i, _dummyObj.matrix);
        }

        // Register stiff full-height solid building colliders (street floor down to roof & crown up) for all towers near/below player
        const distFromAnchorX = b.x - anchorX;
        const distFromAnchorZ = b.z - anchorZ;
        if (distFromAnchorX * distFromAnchorX + distFromAnchorZ * distFromAnchorZ <= 95 * 95) {
          this.nearbySolidBuildings.push({
            id: `sky-${i}`,
            cx: b.x,
            cz: b.z,
            yBottom: -54,
            yTop: roofY,
            width: b.sx,
            length: b.sz,
            angle: b.rotY,
            isCylinder: b.poolIndex === 4,
            isPlayableCourse: false,
          });
          if (b.hasCrown && b.crownH > 0.2) {
            this.nearbySolidBuildings.push({
              id: `sky-${i}-crown`,
              cx: b.x + b.crownOffsetX,
              cz: b.z + b.crownOffsetZ,
              yBottom: roofY,
              yTop: roofY + b.crownH,
              width: b.sx * b.crownScaleX,
              length: b.sz * b.crownScaleZ,
              angle: b.rotY,
              isCylinder: false,
              isPlayableCourse: false,
            });
          }
          if (b.accentKind === 'block') {
            const blockH = Math.min(18, b.sy * 0.26);
            const blockMidY = b.y + b.sy * 0.24;
            this.nearbySolidBuildings.push({
              id: `sky-${i}-block`,
              cx: b.x,
              cz: b.z,
              yBottom: blockMidY - blockH * 0.5,
              yTop: blockMidY + blockH * 0.5,
              width: b.sx + 0.65,
              length: b.sz + 0.65,
              angle: b.rotY,
              isCylinder: false,
              isPlayableCourse: false,
            });
          } else if (b.accentKind === 'roof_banner') {
            this.nearbySolidBuildings.push({
              id: `sky-${i}-banner`,
              cx: b.x,
              cz: b.z,
              yBottom: topY,
              yTop: topY + 5.1,
              width: b.sx * 0.72,
              length: 1.5,
              angle: b.rotY,
              isCylinder: false,
              isPlayableCourse: false,
            });
          }
        }
      }
    }

    for (const poolMesh of this.skylinePools) {
      poolMesh.instanceMatrix.needsUpdate = true;
    }
    this.skylineCrownMesh.instanceMatrix.needsUpdate = true;
    this.skylineAccentMesh.instanceMatrix.needsUpdate = true;
    this.skylineDetailMesh.instanceMatrix.needsUpdate = true;
    this.skylineDarkDetailMesh.instanceMatrix.needsUpdate = true;
  }

  private initParticlePool(): void {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.25,
      emissive: 0x442208,
      emissiveIntensity: 0.45,
    });
    this.particleMesh = new THREE.InstancedMesh(this.sharedGeo.particle, mat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
      });
      _dummyObj.position.set(0, -999, 0);
      _dummyObj.scale.set(0.001, 0.001, 0.001);
      _dummyObj.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummyObj.matrix);
      _color.setHex(0xffffff);
      this.particleMesh.setColorAt(i, _color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);
  }

  private spawnParticleBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    hexColor: number,
    speed = 6
  ): void {
    _color.setHex(hexColor);
    for (let i = 0; i < count; i++) {
      const idx = this.particleCursor;
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const p = this.particles[idx];
      p.active = true;
      p.life = 0;
      p.maxLife = 0.26 + Math.random() * 0.34;
      p.x = x + (Math.random() - 0.5) * 0.45;
      p.y = y + Math.random() * 0.35;
      p.z = z + (Math.random() - 0.5) * 0.45;
      p.vx = (Math.random() - 0.5) * speed;
      p.vy = 1.4 + Math.random() * speed * 0.7;
      p.vz = (Math.random() - 0.5) * speed;
      p.scale = 0.65 + Math.random() * 0.85;
      this.particleMesh.setColorAt(idx, _color);
    }
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummyObj.position.set(0, -999, 0);
        _dummyObj.scale.set(0.001, 0.001, 0.001);
        _dummyObj.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummyObj.matrix);
        continue;
      }
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const remain = 1 - p.life / p.maxLife;
      const s = Math.max(0.01, p.scale * remain);
      _dummyObj.position.set(p.x, p.y, p.z);
      _dummyObj.rotation.set(p.life * 6, p.life * 4, 0);
      _dummyObj.scale.set(s, s, s);
      _dummyObj.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private buildSegmentVisual(segment: CourseSegment): SegmentVisual {
    const group = new THREE.Group();
    const rings: RingVisual[] = [];
    const fans: FanVisual[] = [];

    // 1. Rich Multi-Part Architectural Skyscrapers (8-12 sub-meshes per building)
    for (const p of segment.platforms) {
      const platGroup = new THREE.Group();
      platGroup.position.set(p.cx, p.y, p.cz);
      platGroup.rotation.y = p.angle;

      const slabH = 0.62;
      const halfW = p.width * 0.5;
      const halfL = p.length * 0.5;
      const trimMat = p.style === 'terracotta' ? this.sharedMat.warmStoneTrim : this.sharedMat.copingTrim;

      // Primary concrete/metal roof deck
      const deck = new THREE.Mesh(
        this.sharedGeo.box1,
        p.isSpeedRail ? this.sharedMat.speedRailDeck : this.sharedMat.concreteDeck
      );
      deck.position.set(0, -slabH * 0.5, 0);
      deck.scale.set(p.width, slabH, p.length);
      deck.receiveShadow = true;
      platGroup.add(deck);

      // Stepped crisp white architectural cornice band directly under the roof deck
      const cornice = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.pureWhiteWall);
      cornice.position.set(0, -slabH - 0.5, 0);
      cornice.scale.set(p.width + 0.32, 1.0, p.length + 0.32);
      platGroup.add(cornice);

      // Main skyscraper tower shaft with crisp white / ribbed-fin / ribbon-window / sky-glass facade
      const tower = new THREE.Mesh(this.sharedGeo.box1, this.facadeMaterialFor(p.style, segment.index));
      tower.position.set(0, -slabH - 1.0 - p.height * 0.5, 0);
      tower.scale.set(p.width - 0.14, p.height, Math.max(1.2, p.length - 0.14));
      tower.receiveShadow = true;
      platGroup.add(tower);

      // Crisp white architectural corner piers along building exterior corners
      if (!p.isSpeedRail) {
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const col = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.pureWhiteWall);
            col.position.set(sx * (halfW - 0.1), -slabH - 14, sz * (halfL - 0.1));
            col.scale.set(0.42, 28, 0.42);
            platGroup.add(col);
          }
        }
      }

      // Exterior side-of-building runner-red slide rail trim (clear hint that building sides are runnable/slidable!)
      if (!p.isSpeedRail && p.length >= 12) {
        for (const side of [-1, 1]) {
          const sideRail = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.runnerRed);
          sideRail.position.set(side * (halfW + 0.08), -2.4, 0);
          sideRail.scale.set(0.16, 0.42, p.length - 1.2);
          platGroup.add(sideRail);
        }
      }

      // Crisp white architectural parapet walls + clean coping caps along left & right edges
      for (const side of [-1, 1]) {
        const parapet = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.pureWhiteWall);
        parapet.position.set(side * (halfW - 0.2), 0.24, 0);
        parapet.scale.set(0.4, 0.48, p.length);
        parapet.castShadow = true;
        parapet.receiveShadow = true;
        platGroup.add(parapet);

        const copingCap = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.brushedMetal);
        copingCap.position.set(side * (halfW - 0.2), 0.5, 0);
        copingCap.scale.set(0.46, 0.07, p.length);
        platGroup.add(copingCap);
      }

      // Runner-Red high-visibility takeoff edge lip at far edge (-halfL)
      if (p.hasTakeoffLip) {
        const lip = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.runnerRed);
        lip.position.set(0, 0.04, -halfL + 0.65);
        lip.scale.set(p.width - 0.8, 0.08, 1.25);
        platGroup.add(lip);

        for (const side of [-1, 1]) {
          const beacon = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.runnerRed);
          beacon.position.set(side * (halfW - 0.48), 0.55, -halfL + 0.35);
          beacon.scale.set(0.24, 0.55, 0.24);
          platGroup.add(beacon);
        }
      }

      // Speed rail glowing runner-red & white edge accents
      if (p.isSpeedRail) {
        for (const side of [-1, 1]) {
          const railTrim = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.runnerRed);
          railTrim.position.set(side * (halfW - 0.06), 0.1, 0);
          railTrim.scale.set(0.12, 0.14, p.length - 0.2);
          platGroup.add(railTrim);
        }
      } else if (p.width >= 7.2) {
        // Authentic Mirror's Edge rooftop props placed along outer margins (center lane remains wide & open!)
        const propSide = segment.index % 2 === 0 ? 1 : -1;
        const propX = propSide * (halfW - 1.38);
        const oppX = -propSide * (halfW - 1.15);

        if (p.hasHelipad && p.length >= 16) {
          const pad = new THREE.Mesh(this.sharedGeo.plane1, this.sharedMat.helipadDecal);
          pad.rotation.x = -Math.PI / 2;
          pad.position.set(0, 0.03, 2.2);
          pad.scale.set(Math.min(6.2, p.width - 3.8), Math.min(6.2, p.width - 3.8), 1);
          platGroup.add(pad);
        }

        if (p.style === 'penthouse' || p.style === 'glass') {
          // Twin angled vivid Cobalt-Blue Solar Panel Arrays with steel frames & conduit box (Photo 2 iconic detail!)
          for (const zOff of [-2.5, 2.5]) {
            const rack = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.brushedMetal);
            rack.position.set(propX, 0.24, zOff);
            rack.scale.set(1.45, 0.48, 2.8);
            platGroup.add(rack);

            const frameRim = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.darkSteel);
            frameRim.position.set(propX, 0.58, zOff);
            frameRim.rotation.z = propSide * 0.34;
            frameRim.scale.set(1.74, 0.1, 3.12);
            platGroup.add(frameRim);

            const panel = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.solarPanel);
            panel.position.set(propX, 0.64, zOff);
            panel.rotation.z = propSide * 0.34;
            panel.scale.set(1.64, 0.06, 2.98);
            platGroup.add(panel);
          }

          // Steel cable conduit & rooftop electrical junction cabinet next to solar array
          const junction = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.pureWhiteWall);
          junction.position.set(propX, 0.48, 0);
          junction.scale.set(0.85, 0.96, 1.1);
          platGroup.add(junction);

          const conduit = new THREE.Mesh(this.sharedGeo.cyl1, this.sharedMat.brushedMetal);
          conduit.position.set(propX, 0.16, 0);
          conduit.rotation.x = Math.PI / 2;
          conduit.scale.set(0.14, 7.6, 0.14);
          platGroup.add(conduit);

          // Tall White Broadcast / Microwave Dish Tower on far corner with steel ladder ribs (Photo 1 landmark!)
          const mast = new THREE.Mesh(this.sharedGeo.cyl1, this.sharedMat.pureWhiteWall);
          mast.position.set(oppX, 6.2, -halfL + 2.4);
          mast.scale.set(0.32, 12.4, 0.32);
          platGroup.add(mast);

          const mastCollar = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.darkSteel);
          mastCollar.position.set(oppX, 0.45, -halfL + 2.4);
          mastCollar.scale.set(0.92, 0.9, 0.92);
          platGroup.add(mastCollar);

          for (const dishY of [7.8, 9.6, 11.2]) {
            const dish = new THREE.Mesh(this.sharedGeo.cyl1, this.sharedMat.pureWhiteWall);
            dish.position.set(oppX + propSide * 0.44, dishY, -halfL + 2.4);
            dish.rotation.z = Math.PI / 2;
            dish.scale.set(0.92, 0.24, 0.92);
            platGroup.add(dish);

            const dishRim = new THREE.Mesh(this.sharedGeo.cyl1, this.sharedMat.darkSteel);
            dishRim.position.set(oppX + propSide * 0.56, dishY, -halfL + 2.4);
            dishRim.rotation.z = Math.PI / 2;
            dishRim.scale.set(0.76, 0.06, 0.76);
            platGroup.add(dishRim);
          }

          const mastTip = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.laserRed);
          mastTip.position.set(oppX, 12.6, -halfL + 2.4);
          mastTip.scale.set(0.3, 0.3, 0.3);
          platGroup.add(mastTip);
        } else if (p.style === 'concrete') {
          // White Industrial HVAC Chiller Bank with Twin Circular Fan Cowls, Side Louvers & Spinning Blades (Photo 1!)
          const chiller = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.pureWhiteWall);
          chiller.position.set(propX, 0.64, 1.0);
          chiller.scale.set(1.65, 1.28, 3.8);
          chiller.castShadow = true;
          platGroup.add(chiller);

          // Louvered dark steel intake vents on inner chiller face
          const ventGrille = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.darkSteel);
          ventGrille.position.set(propX - propSide * 0.84, 0.64, 1.0);
          ventGrille.scale.set(0.06, 0.78, 3.1);
          platGroup.add(ventGrille);

          for (const fz of [0.05, 1.95]) {
            const cowl = new THREE.Mesh(this.sharedGeo.cyl1, this.sharedMat.darkSteel);
            cowl.position.set(propX, 1.32, fz);
            cowl.scale.set(1.22, 0.16, 1.22);
            platGroup.add(cowl);

            const fanBlade = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.brushedMetal);
            fanBlade.position.set(propX, 1.4, fz);
            fanBlade.scale.set(1.06, 0.06, 0.22);
            platGroup.add(fanBlade);
            fans.push({ mesh: fanBlade, speed: 7.4 });
          }

          // Twin cooling pipes + galvanized silver ventilation duct manifold along opposite edge
          const duct = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.brushedMetal);
          duct.position.set(oppX, 0.44, 0);
          duct.scale.set(0.78, 0.74, Math.min(8.8, p.length * 0.44));
          platGroup.add(duct);

          for (const pipeOff of [-0.28, 0.28]) {
            const pipe = new THREE.Mesh(this.sharedGeo.cyl1, this.sharedMat.darkSteel);
            pipe.position.set(oppX + pipeOff, 0.9, 0);
            pipe.rotation.x = Math.PI / 2;
            pipe.scale.set(0.14, Math.min(7.8, p.length * 0.38), 0.14);
            platGroup.add(pipe);
          }

          // Vivid Safety-Orange or Cobalt-Blue corrugated mechanical accent door on chiller
          const accentPanel = new THREE.Mesh(
            this.sharedGeo.box1,
            segment.index % 4 === 0 ? this.sharedMat.accentBlue : this.sharedMat.accentOrange
          );
          accentPanel.position.set(propX, 0.64, -0.92);
          accentPanel.scale.set(1.15, 0.92, 0.08);
          platGroup.add(accentPanel);
        } else {
          // Architectural Ribbed A-Frame Glass Skylight Strip (Photo 2 iconic foreground detail!)
          const skylightBase = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.pureWhiteWall);
          skylightBase.position.set(propX, 0.22, 0.8);
          skylightBase.scale.set(1.62, 0.44, 5.2);
          platGroup.add(skylightBase);

          const skylightGlass = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.glassRailing);
          skylightGlass.position.set(propX, 0.62, 0.8);
          skylightGlass.rotation.z = propSide * 0.28;
          skylightGlass.scale.set(1.56, 0.08, 4.9);
          platGroup.add(skylightGlass);

          // Structural steel skylight ribs evenly spaced along the glass strip
          for (let rz = -1.4; rz <= 3.01; rz += 1.1) {
            const rib = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.darkSteel);
            rib.position.set(propX, 0.56, rz);
            rib.rotation.z = propSide * 0.28;
            rib.scale.set(1.66, 0.14, 0.1);
            platGroup.add(rib);
          }

          // Color-blocked stairwell bulkhead with rooftop vent hood on opposite far edge
          const shed = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.pureWhiteWall);
          shed.position.set(oppX, 1.38, -halfL + 3.4);
          shed.scale.set(1.36, 2.76, 2.9);
          platGroup.add(shed);

          const shedCap = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.darkSteel);
          shedCap.position.set(oppX, 2.82, -halfL + 3.4);
          shedCap.scale.set(1.48, 0.14, 3.04);
          platGroup.add(shedCap);

          const shedStripe = new THREE.Mesh(
            this.sharedGeo.box1,
            segment.index % 2 === 0 ? this.sharedMat.accentBlue : this.sharedMat.accentOrange
          );
          shedStripe.position.set(oppX + propSide * 0.7, 1.4, -halfL + 3.4);
          shedStripe.scale.set(0.06, 2.1, 2.2);
          platGroup.add(shedStripe);
        }

        // Crisp rooftop perimeter architectural bollards & exhaust vent pipes along outer parapet corners
        for (const cornerZ of [-halfL + 1.6, halfL - 1.6]) {
          const ventStack = new THREE.Mesh(this.sharedGeo.cyl1, this.sharedMat.brushedMetal);
          ventStack.position.set(propSide * (halfW - 0.62), 0.55, cornerZ);
          ventStack.scale.set(0.22, 1.1, 0.22);
          platGroup.add(ventStack);

          const ventCap = new THREE.Mesh(this.sharedGeo.cyl1, this.sharedMat.darkSteel);
          ventCap.position.set(propSide * (halfW - 0.62), 1.14, cornerZ);
          ventCap.scale.set(0.32, 0.08, 0.32);
          platGroup.add(ventCap);
        }

        // Iconic Angled Rooftop Graphic Billboards across 5 vibrant colors on White Steel Struts
        if (p.length >= 14) {
          const billboards = [
            this.sharedMat.billboardYellow,
            this.sharedMat.billboardBlue,
            this.sharedMat.billboardGreen,
            this.sharedMat.billboardOrange,
            this.sharedMat.billboardMagenta,
          ];
          const bbMat = billboards[segment.index % billboards.length];
          const bbSide = -propSide;
          const bbX = bbSide * (halfW - 0.55);
          const bbZ = segment.index === 0 ? -3.2 : Math.min(halfL - 3.6, 2.2);

          const bbGroup = new THREE.Group();
          bbGroup.position.set(bbX, 0, bbZ);
          bbGroup.rotation.y = bbSide * 0.48;

          for (const px of [-1.45, 1.45]) {
            const post = new THREE.Mesh(this.sharedGeo.cyl1, this.sharedMat.pureWhiteWall);
            post.position.set(px, 1.5, 0);
            post.scale.set(0.18, 3.0, 0.18);
            bbGroup.add(post);

            const strut = new THREE.Mesh(this.sharedGeo.cyl1, this.sharedMat.brushedMetal);
            strut.position.set(px, 1.1, -0.65);
            strut.rotation.x = 0.52;
            strut.scale.set(0.12, 2.4, 0.12);
            bbGroup.add(strut);
          }

          const board = new THREE.Mesh(this.sharedGeo.box1, bbMat);
          board.position.set(0, 2.55, 0.08);
          board.scale.set(4.6, 2.2, 0.16);
          board.castShadow = true;
          bbGroup.add(board);

          platGroup.add(bbGroup);
        }

        // Lush Emerald Eco-Planter + Minimalist Populated Rooftop Citizens/Crew along outer parapet margins (never blocking runway!)
        const jacketMats = [
          this.sharedMat.accentOrange,
          this.sharedMat.accentBlue,
          this.sharedMat.accentGreen,
          this.sharedMat.accentYellow,
          this.sharedMat.accentMagenta,
          this.sharedMat.accentCyan,
        ];

        // Crisp white architectural planter box with vibrant emerald greenery
        const planterZ = segment.index === 0 ? -6.8 : -halfL + 5.2;
        const planterBox = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.pureWhiteWall);
        planterBox.position.set(propX, 0.3, planterZ);
        planterBox.scale.set(1.25, 0.6, 2.8);
        platGroup.add(planterBox);

        const greenery = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.accentGreen);
        greenery.position.set(propX, 0.72, planterZ);
        greenery.scale.set(1.0, 0.42, 2.5);
        platGroup.add(greenery);

        // Stylized colorful rooftop citizens / maintenance crew observing from the safe outer edge
        const citizenCount = p.length >= 18 ? 2 : 1;
        for (let cIdx = 0; cIdx < citizenCount; cIdx++) {
          const cSide = cIdx === 0 ? propSide : -propSide;
          const cx = cSide * (halfW - 0.92);
          const cz =
            segment.index === 0
              ? (cIdx === 0 ? -4.2 : 5.4)
              : (cIdx === 0 ? -halfL + 7.5 : halfL - 5.0);

          const person = new THREE.Group();
          person.position.set(cx, 0, cz);
          person.rotation.y = cSide > 0 ? -Math.PI * 0.42 : Math.PI * 0.42;

          // White/slate legs
          const legs = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.darkSteel);
          legs.position.set(0, 0.44, 0);
          legs.scale.set(0.34, 0.88, 0.24);
          person.add(legs);

          // Vibrant colored jacket torso
          const jacket = new THREE.Mesh(
            this.sharedGeo.box1,
            jacketMats[(segment.index * 2 + cIdx) % jacketMats.length]
          );
          jacket.position.set(0, 1.15, 0);
          jacket.scale.set(0.46, 0.62, 0.28);
          person.add(jacket);

          // Head
          const head = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.skinTone);
          head.position.set(0, 1.62, 0);
          head.scale.set(0.28, 0.28, 0.28);
          person.add(head);

          platGroup.add(person);
        }
      }

      group.add(platGroup);
    }

    // 2. Full-Height Side-of-Building Wall-Run & Wall-Slide Skyscrapers!
    for (const w of segment.wallPanels) {
      const wallGroup = new THREE.Group();
      wallGroup.position.set(w.cx, 0, w.cz);
      wallGroup.rotation.y = w.angle;

      const outerSign = w.side === 'left' ? -1 : 1;
      const trackH = w.yTop - w.yBottom;
      const trackMidY = (w.yTop + w.yBottom) * 0.5;

      // Full massive skyscraper body extending outward from the runnable exterior wall!
      const towerH = 74;
      const towerTopY = w.yTop + 14;
      const towerBody = new THREE.Mesh(this.sharedGeo.box1, this.facadeMaterialFor(w.style, segment.index + 1));
      towerBody.position.set(outerSign * (w.depth * 0.5 + 0.15), towerTopY - towerH * 0.5, 0);
      towerBody.scale.set(w.depth, towerH, w.length + 3.2);
      towerBody.receiveShadow = true;
      wallGroup.add(towerBody);

      // Crown cap on top of the side-slide skyscraper
      const towerRoof = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.darkSteel);
      towerRoof.position.set(outerSign * (w.depth * 0.5 + 0.15), towerTopY + 0.45, 0);
      towerRoof.scale.set(w.depth + 0.5, 0.9, w.length + 3.8);
      wallGroup.add(towerRoof);

      // Bold exterior runner-red chevron track panel mounted flush on the building's side!
      const trackPanel = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.wallRunFace);
      trackPanel.position.set(outerSign * 0.16, trackMidY, 0);
      trackPanel.scale.set(0.32, trackH * 0.62, w.length);
      trackPanel.castShadow = true;
      wallGroup.add(trackPanel);

      // Horizontal steel & glowing amber side-slide grind rails protruding slightly from the building side!
      for (const railOffsetY of [-1.2, 0.9]) {
        const grindRail = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.brushedMetal);
        grindRail.position.set(-outerSign * 0.08, trackMidY + railOffsetY, 0);
        grindRail.scale.set(0.24, 0.18, w.length + 0.4);
        wallGroup.add(grindRail);
      }
      const glowRail = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.amberBeacon);
      glowRail.position.set(-outerSign * 0.1, trackMidY - 1.38, 0);
      glowRail.scale.set(0.14, 0.1, w.length);
      wallGroup.add(glowRail);

      group.add(wallGroup);
    }

    // 3. Oriented Overhead Slide Gates
    for (const g of segment.slideGates) {
      const gateGroup = new THREE.Group();
      const floorY = g.yClearance - 1.34;
      gateGroup.position.set(g.cx, floorY, g.cz);
      gateGroup.rotation.y = g.angle;

      const halfW = g.width * 0.5;
      const beamH = g.yTop - g.yClearance;

      for (const side of [-1, 1]) {
        const pylon = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.darkSteel);
        pylon.position.set(side * (halfW + 0.25), 1.85, 0);
        pylon.scale.set(0.5, 3.7, 0.7);
        pylon.castShadow = true;
        gateGroup.add(pylon);

        const beacon = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.laserRed);
        beacon.position.set(side * (halfW + 0.25), 3.82, 0);
        beacon.scale.set(0.36, 0.24, 0.36);
        gateGroup.add(beacon);
      }

      const header = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.hazardBeam);
      header.position.set(0, 1.34 + beamH * 0.58, 0);
      header.scale.set(g.width + 0.8, beamH * 0.75, 0.65);
      header.castShadow = true;
      gateGroup.add(header);

      const laserBar = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.laserRed);
      laserBar.position.set(0, 1.42, 0);
      laserBar.scale.set(g.width, 0.14, 0.16);
      gateGroup.add(laserBar);

      group.add(gateGroup);
    }

    // 4. Oriented Kinetic Jumping Ramp Boosters
    for (const pad of segment.launchPads) {
      const padGroup = new THREE.Group();
      padGroup.position.set(pad.cx, pad.y, pad.cz);
      padGroup.rotation.y = pad.angle;

      const base = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.darkSteel);
      base.position.set(0, 0.14, 0);
      base.scale.set(pad.width + 0.45, 0.28, pad.length + 0.45);
      padGroup.add(base);

      // Angled upward ramp deck facing local -Z (takeoff direction)
      const plate = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.launchPadTop);
      plate.position.set(0, 0.42, -0.1);
      plate.rotation.x = 0.15;
      plate.scale.set(pad.width, 0.12, pad.length);
      padGroup.add(plate);

      // Front launch lip support wedge under raised takeoff edge (-Z)
      const frontSupport = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.pureWhiteWall);
      frontSupport.position.set(0, 0.36, -pad.length * 0.44);
      frontSupport.scale.set(pad.width + 0.1, 0.72, 0.36);
      padGroup.add(frontSupport);

      for (const side of [-1, 1]) {
        const fin = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.runnerRed);
        fin.position.set(side * (pad.width * 0.5 + 0.28), 0.42, -0.08);
        fin.rotation.x = 0.15;
        fin.scale.set(0.18, 0.46, pad.length * 0.88);
        padGroup.add(fin);
      }

      group.add(padGroup);
    }

    // 5. Oriented Vault Obstacles
    for (const v of segment.vaults) {
      const h = v.yTop - v.yBottom;
      const vGroup = new THREE.Group();
      vGroup.position.set(v.cx, v.yBottom, v.cz);
      vGroup.rotation.y = v.angle;

      const body = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.vaultCrate);
      body.position.set(0, h * 0.5, 0);
      body.scale.set(v.width, h, v.depth);
      body.castShadow = true;
      body.receiveShadow = true;
      vGroup.add(body);

      const topLip = new THREE.Mesh(this.sharedGeo.box1, this.sharedMat.runnerRed);
      topLip.position.set(0, h + 0.04, 0);
      topLip.scale.set(v.width + 0.08, 0.1, v.depth + 0.08);
      vGroup.add(topLip);

      const shadow = new THREE.Mesh(this.sharedGeo.contactDisc, this.sharedMat.contactShadow);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(0, 0.02, 0);
      shadow.scale.set(v.width * 0.72, v.depth * 0.95, 1);
      vGroup.add(shadow);

      group.add(vGroup);
    }

    // 6. Oriented Collectible Speed Rings
    for (const r of segment.rings) {
      const rGroup = new THREE.Group();
      rGroup.position.set(r.x, r.y, r.z);
      rGroup.rotation.y = r.angle;

      const torus = new THREE.Mesh(this.sharedGeo.ringOuter, this.sharedMat.ringGold);
      rGroup.add(torus);

      const core = new THREE.Mesh(this.sharedGeo.ringInner, this.sharedMat.ringCore);
      rGroup.add(core);

      group.add(rGroup);
      rings.push({
        id: r.id,
        group: rGroup,
        baseY: r.y,
        phase: ((r.x + r.z) * 0.35) % (Math.PI * 2),
      });
    }

    // Enable real directional shadow casting & receiving across every solid rooftop structure, prop, citizen & obstacle
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material;
        const isDecal =
          mat === this.sharedMat.helipadDecal ||
          mat === this.sharedMat.contactShadow ||
          mat === this.sharedMat.glassRailing;
        obj.receiveShadow = !isDecal;
        obj.castShadow = !isDecal;
      }
    });

    this.scene.add(group);
    return { segment, group, rings, fans };
  }

  private clearCourse(): void {
    for (const vis of this.activeSegments) {
      this.scene.remove(vis.group);
    }
    this.activeSegments = [];
  }

  private rebuildCourse(seed: number): void {
    this.clearCourse();
    this.generator.reset(seed);
    for (let i = 0; i < SEGMENTS_AHEAD; i++) {
      const seg = this.generator.generateNext();
      this.activeSegments.push(this.buildSegmentVisual(seg));
    }
    this.updateSurroundingSkyline(0, -35);
    this.updateCityPopulation(0.016, 0, -35);
  }

  private maintainInfiniteCourse(): void {
    // Generate ahead infinitely along the curved path so ~10 buildings always lie ahead
    while (this.activeSegments.length < SEGMENTS_AHEAD) {
      const seg = this.generator.generateNext();
      this.activeSegments.push(this.buildSegmentVisual(seg));
    }

    // Ensure at least 7 segments remain strictly ahead of player's nearest segment
    let nearestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.activeSegments.length; i++) {
      const s = this.activeSegments[i].segment;
      const mx = (s.startX + s.endX) * 0.5;
      const mz = (s.startZ + s.endZ) * 0.5;
      const d2 = (this.player.x - mx) ** 2 + (this.player.z - mz) ** 2;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        nearestIdx = i;
      }
    }

    while (this.activeSegments.length - 1 - nearestIdx < 7) {
      const seg = this.generator.generateNext();
      this.activeSegments.push(this.buildSegmentVisual(seg));
    }

    // Recycle old buildings safely behind the player
    while (nearestIdx > 2 && this.activeSegments.length > 9) {
      const oldest = this.activeSegments.shift();
      if (oldest) {
        this.scene.remove(oldest.group);
      }
      nearestIdx--;
    }

    this.updateSurroundingSkyline(this.player.x, this.player.z);
  }

  // ---- Public Lifecycle & Controls API ----

  public startNewRun(requestLock = false, fromUserGesture = true): void {
    if (fromUserGesture) {
      this.audio.unlock();
    }
    this.keysPressed.clear();
    this.jumpEdgeQueued = false;
    this.slideEdgeQueued = false;
    this.dashEdgeQueued = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchJumpHeld = false;
    this.touchSlideHeld = false;
    this.mouseDragging = false;
    this.fallDelayTimer = 0;
    this.pendingFallSummary = false;

    this.player = createInitialPlayerState();
    this.scoreState = createInitialScoreState();
    this.yaw = 0;
    this.pitch = -0.04;
    this.lastHudCallout = '';

    this.phase = 'playing';
    this.rebuildCourse(Date.now() & 0x7fffffff);
    this.updateSurroundingSkyline(this.player.x, this.player.z);

    this.camera.fov = BASE_FOV;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(this.player.x, this.player.y + this.player.eyeHeight, this.player.z);
    _euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(_euler);

    this.runnerRig.setVisible(true);
    this.runnerRig.update(this.player, this.pitch, 0, 0.016, this.shadowsEnabled);
    this.syncSunLightToCamera();
    this.renderer.render(this.scene, this.camera);

    this.callbacks.onPhaseChange('playing');
    this.emitHudSnapshot(true);

    if (requestLock && !this.isSoftwareGl) {
      this.requestPointerLock();
    }
  }

  public pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.keysPressed.clear();
    this.mouseDragging = false;
    this.audio.pauseLoops();
    this.exitPointerLock();
    this.callbacks.onPhaseChange('paused');
  }

  public resume(requestLock = false): void {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.keysPressed.clear();
    this.phase = 'playing';
    this.callbacks.onPhaseChange('playing');
    if (requestLock && !this.isSoftwareGl) {
      this.requestPointerLock();
    }
  }

  public returnToTitle(): void {
    this.phase = 'title';
    this.keysPressed.clear();
    this.mouseDragging = false;
    this.audio.pauseLoops();
    this.exitPointerLock();
    this.runnerRig.setVisible(false);
    this.rebuildCourse(20261128);
    this.updateTitleCamera(0);
    this.syncSunLightToCamera();
    this.renderer.render(this.scene, this.camera);
    this.callbacks.onPhaseChange('title');
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public setVolume(volume: number): void {
    this.audio.setVolume(volume);
  }

  public setLookSensitivity(multiplier: number): void {
    this.lookSensitivity = Math.max(0.3, Math.min(3.0, multiplier));
  }

  public setResolutionScale(scale: number): void {
    this.resolutionScale = Math.max(0.5, Math.min(2.0, scale));
    const dpr = this.isSoftwareGl
      ? Math.min(1, this.resolutionScale)
      : Math.min(2.25, (window.devicePixelRatio || 1) * this.resolutionScale);
    this.renderer.setPixelRatio(dpr);
    const width = this.container.clientWidth || window.innerWidth || 1280;
    const height = this.container.clientHeight || window.innerHeight || 720;
    this.renderer.setSize(width, height);
    if (!this.disposed) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public setShadowsEnabled(enabled: boolean): void {
    if (this.shadowsEnabled === enabled) return;
    this.shadowsEnabled = enabled;
    this.renderer.shadowMap.enabled = enabled;
    this.renderer.shadowMap.needsUpdate = true;
    this.sunLight.castShadow = enabled;
    this.scene.environmentIntensity = enabled ? 0.32 : 0.72;
    this.hemiLight.intensity = enabled ? 0.44 : 0.94;
    this.sunLight.intensity = enabled ? 2.38 : 1.54;
    this.rimLight.intensity = enabled ? 0.22 : 0.54;
    this.runnerRig.setShadowEnabled(enabled);

    // Recompile shaders across scene materials so toggling shadows ON/OFF updates immediately
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m) m.needsUpdate = true;
        }
      }
    });

    if (!this.disposed) {
      this.syncSunLightToCamera();
      this.renderer.render(this.scene, this.camera);
    }
  }

  public requestPointerLock(): void {
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // Safe no-op
    }
  }

  public exitPointerLock(): void {
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // Safe no-op
    }
  }

  public setTouchMove(right: number, forward: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, right));
    this.touchMoveY = Math.max(-1, Math.min(1, forward));
  }

  public addLookDelta(dx: number, dy: number): void {
    if (this.phase !== 'playing') return;
    const sens = 0.0044 * this.lookSensitivity;
    this.yaw -= dx * sens;
    this.pitch = Math.max(-1.22, Math.min(1.22, this.pitch - dy * sens));
  }

  public setTouchJump(down: boolean): void {
    this.audio.unlock();
    if (down && !this.touchJumpHeld) {
      this.jumpEdgeQueued = true;
    }
    this.touchJumpHeld = down;
  }

  public setTouchSlide(down: boolean): void {
    this.audio.unlock();
    if (down && !this.touchSlideHeld) {
      this.slideEdgeQueued = true;
    }
    this.touchSlideHeld = down;
  }

  public triggerTouchDash(): void {
    this.audio.unlock();
    this.dashEdgeQueued = true;
  }

  // ---- Main Simulation & Rendering Loop ----

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = window.requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTimeMs) / 1000);
    this.lastTimeMs = now;
    const dt = Math.min(rawDt, 0.05);

    this.animateWorldProps(dt);
    this.updateParticles(dt);

    if (this.phase === 'title') {
      this.updateTitleCamera(dt);
    } else if (this.phase === 'playing') {
      this.updateGameplay(dt);
    }

    const sky = this.scene.getObjectByName('skyDome');
    if (sky) {
      sky.position.copy(this.camera.position);
    }
    this.updateCityPopulation(dt, this.camera.position.x, this.camera.position.z);

    this.syncSunLightToCamera();

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  private syncSunLightToCamera(): void {
    // Snap shadow frustum anchor cleanly to avoid shadow shimmer while sprinting
    const anchorX = Math.round(this.camera.position.x * 2) * 0.5;
    const anchorY = Math.round(this.camera.position.y * 2) * 0.5;
    const anchorZ = Math.round(this.camera.position.z * 2) * 0.5;
    // Behind-left sun: projects crisp architectural shadows AND the player's full human shadow straight ahead-right across the sunlit white rooftop!
    this.sunLight.position.set(anchorX - 16, anchorY + 46, anchorZ + 34);
    this.sunLight.target.position.set(anchorX + 4, anchorY - 2, anchorZ - 14);
    this.sunLight.target.updateMatrixWorld();
  }

  private updateTitleCamera(dt: number): void {
    this.titleClock += dt;
    const t = this.titleClock;
    // Sweeping panoramic flyover directly down the sunlit white rooftop canyon
    const seg1 = this.activeSegments[1]?.segment;
    const seg2 = this.activeSegments[2]?.segment;
    const lookX = seg2 ? seg2.startX * 0.65 : -4;
    const lookY = seg2 ? seg2.startY + 4.2 : 4.2;
    const lookZ = seg2 ? seg2.startZ : -52;

    const camX = Math.sin(t * 0.28) * 2.4;
    const camY = 9.4 + Math.sin(t * 0.42) * 0.9;
    const camZ = 6.8 - ((t * 2.4) % 14);

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(
      lookX + (seg1 ? seg1.endX * 0.25 : 0),
      lookY,
      lookZ
    );
    if (Math.abs(this.camera.fov - 66) > 0.1) {
      this.camera.fov = 66;
      this.camera.updateProjectionMatrix();
    }
  }

  private updateGameplay(dt: number): void {
    if (this.pendingFallSummary) {
      this.fallDelayTimer -= dt;
      // Never pass through street floor or any lower building roof during the fall-out camera beat
      let floorClamp = -51.9;
      for (let i = 0; i < this.nearbySolidBuildings.length; i++) {
        const b = this.nearbySolidBuildings[i];
        if (b.yTop <= this.player.y + 0.4) {
          const inside = b.isCylinder
            ? Math.hypot(this.player.x - b.cx, this.player.z - b.cz) <= b.width * 0.5 + 0.45
            : (() => {
                const loc = worldToLocalXZ(this.player.x, this.player.z, b.cx, b.cz, b.angle);
                return Math.abs(loc.lx) <= b.width * 0.5 + 0.45 && Math.abs(loc.lz) <= b.length * 0.5 + 0.45;
              })();
          if (inside && b.yTop > floorClamp) {
            floorClamp = b.yTop;
          }
        }
      }
      this.player.y = Math.max(floorClamp, this.player.y - 18 * dt);
      this.camera.position.set(this.player.x, this.player.y + this.player.eyeHeight, this.player.z);
      if (this.fallDelayTimer <= 0) {
        this.pendingFallSummary = false;
        this.phase = 'gameover';
        this.audio.pauseLoops();
        this.exitPointerLock();
        this.callbacks.onPhaseChange('gameover');
        this.callbacks.onGameOver({
          score: this.scoreState.score,
          distance: Math.round(this.scoreState.distance),
          maxCombo: this.scoreState.maxCombo,
          peakSpeed: Math.round(this.player.peakSpeed * 10) / 10,
          ringsCollected: this.scoreState.ringsCollected,
          elapsed: this.player.elapsed,
          isNewPersonalBest: false,
        });
      }
      return;
    }

    // Optional keyboard turn assists (Q/E or let A/D strafe while mouse/drag turns)
    if (this.keysPressed.has('KeyQ')) this.yaw += 2.0 * dt;

    let moveForward = this.touchMoveY;
    let moveRight = this.touchMoveX;
    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) moveForward += 1;
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) moveForward -= 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) moveRight += 1;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) moveRight -= 1;

    const input: ParkourInput = {
      moveForward: Math.max(-1, Math.min(1, moveForward)),
      moveRight: Math.max(-1, Math.min(1, moveRight)),
      yaw: this.yaw,
      pitch: this.pitch,
      jumpJustPressed: this.jumpEdgeQueued,
      jumpHeld: this.keysPressed.has('Space') || this.touchJumpHeld,
      slideHeld:
        this.keysPressed.has('ShiftLeft') ||
        this.keysPressed.has('ShiftRight') ||
        this.keysPressed.has('KeyC') ||
        this.touchSlideHeld,
      slideJustPressed: this.slideEdgeQueued,
      dashJustPressed: this.dashEdgeQueued,
    };

    this.jumpEdgeQueued = false;
    this.slideEdgeQueued = false;
    this.dashEdgeQueued = false;

    const segments = this.activeSegments.map((s) => s.segment);
    const events = stepPlayerPhysics(
      this.player,
      input,
      segments,
      dt,
      this.nearbySolidBuildings
    );

    // Emit glowing friction sparks continuously while sliding along the side of a building!
    if (this.player.wallSliding) {
      this.wallSlideSparkAccum += dt;
      if (this.wallSlideSparkAccum >= 0.055) {
        this.wallSlideSparkAccum = 0;
        const wallX = this.player.x - this.player.wallNormalX * 0.55;
        const wallZ = this.player.z - this.player.wallNormalZ * 0.55;
        this.spawnParticleBurst(wallX, this.player.y + 0.85, wallZ, 3, 0xfbbf24, 5.2);
      }
    } else {
      this.wallSlideSparkAccum = 0;
    }

    const strideCycle = this.player.strideDistance * 0.58;
    const stepIndex = Math.floor(strideCycle / Math.PI);
    if (stepIndex > this.player.lastStepIndex && (this.player.grounded || (this.player.wallRunning && !this.player.wallSliding))) {
      this.player.lastStepIndex = stepIndex;
      this.audio.playFootstep(Boolean(this.player.wallRunning));
    }

    this.processParkourEvents(events);

    const horizSpeed = Math.hypot(this.player.vx, this.player.vz);
    advanceScoreFromDistance(
      this.scoreState,
      this.player.courseDistance,
      horizSpeed,
      dt
    );
    this.audio.updateWind(horizSpeed, !this.player.dead);

    const speedFactor = Math.min(1, horizSpeed / 16.5);
    const groundedRun = this.player.grounded && !this.player.sliding ? speedFactor : 0;
    // True 2-step human sprint bob: dips on BOTH left and right foot strikes (-cos(2*cycle))
    const bobY = -Math.cos(strideCycle * 2) * 0.068 * groundedRun;
    const bobLateral = Math.sin(strideCycle) * 0.036 * groundedRun;
    const strideRoll = Math.sin(strideCycle) * 0.015 * groundedRun;
    const rightX = Math.cos(this.player.yaw);
    const rightZ = -Math.sin(this.player.yaw);

    const shake = this.player.trauma * this.player.trauma;
    const shakePitch = (Math.random() - 0.5) * 0.045 * shake;
    const shakeRoll = (Math.random() - 0.5) * 0.055 * shake;

    this.camera.position.set(
      this.player.x + rightX * bobLateral,
      this.player.y + this.player.eyeHeight + bobY - this.player.landingDip,
      this.player.z + rightZ * bobLateral
    );
    _euler.set(
      this.player.pitch + shakePitch,
      this.player.yaw,
      this.player.cameraRoll + strideRoll + shakeRoll,
      'YXZ'
    );
    this.camera.quaternion.setFromEuler(_euler);

    if (Math.abs(this.camera.fov - this.player.fov) > 0.15) {
      this.camera.fov = this.player.fov;
      this.camera.updateProjectionMatrix();
    }

    // Update articulated first-person hands, arms, legs, red sneakers & full player shadow!
    this.runnerRig.setVisible(true);
    this.runnerRig.update(
      this.player,
      this.player.pitch + shakePitch,
      this.player.cameraRoll + shakeRoll,
      dt,
      this.shadowsEnabled
    );

    this.maintainInfiniteCourse();

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot(false);
    }
  }

  private processParkourEvents(events: ParkourEvent[]): void {
    for (const ev of events) {
      applyParkourEventScore(this.scoreState, ev);
      this.audio.playEvent(ev.type, this.scoreState.combo);

      switch (ev.type) {
        case 'ring_collect':
          this.spawnParticleBurst(ev.x, ev.y, ev.z, 14, 0xfbbf24, 7.5);
          this.syncCollectedRings();
          break;
        case 'landing':
          this.spawnParticleBurst(ev.x, ev.y + 0.05, ev.z, 6, 0xe2e8f0, 4.2);
          break;
        case 'wall_run_start':
        case 'wall_jump':
          this.spawnParticleBurst(ev.x, ev.y, ev.z, 10, 0xe8362b, 6.2);
          break;
        case 'wall_slide_start':
          this.spawnParticleBurst(ev.x, ev.y, ev.z, 16, 0xfbbf24, 8.0);
          break;
        case 'launch_pad':
          this.spawnParticleBurst(ev.x, ev.y + 0.2, ev.z, 18, 0xf59e0b, 9.5);
          break;
        case 'dash':
          this.spawnParticleBurst(ev.x, ev.y + 1.0, ev.z, 12, 0x38bdf8, 8.5);
          break;
        case 'slide_clear':
          this.spawnParticleBurst(ev.x, ev.y, ev.z, 10, 0x22c55e, 6.0);
          break;
        case 'fall_out':
          this.pendingFallSummary = true;
          this.fallDelayTimer = 0.45;
          break;
        default:
          break;
      }
    }
  }

  private syncCollectedRings(): void {
    for (const vis of this.activeSegments) {
      for (const ringData of vis.segment.rings) {
        if (!ringData.collected) continue;
        const rVis = vis.rings.find((rv) => rv.id === ringData.id);
        if (rVis && rVis.group.visible) {
          rVis.group.visible = false;
        }
      }
    }
  }

  private animateWorldProps(dt: number): void {
    const t = performance.now() * 0.0022;
    for (const vis of this.activeSegments) {
      for (const rv of vis.rings) {
        if (!rv.group.visible) continue;
        rv.group.rotation.y += dt * 2.4;
        rv.group.position.y = rv.baseY + Math.sin(t + rv.phase) * 0.16;
      }
      for (const fan of vis.fans) {
        fan.mesh.rotation.y += dt * fan.speed;
      }
    }
  }

  private emitHudSnapshot(forceCalloutReset: boolean): void {
    if (forceCalloutReset) {
      this.calloutSeq += 1;
      this.lastHudCallout = '';
    } else if (
      this.scoreState.lastCallout &&
      this.scoreState.calloutAge < 1.3 &&
      this.scoreState.lastCallout + this.scoreState.lastCalloutPoints !== this.lastHudCallout
    ) {
      this.calloutSeq += 1;
      this.lastHudCallout = this.scoreState.lastCallout + this.scoreState.lastCalloutPoints;
    }

    const speed = Math.hypot(this.player.vx, this.player.vz);
    this.callbacks.onHudUpdate({
      score: this.scoreState.score,
      distance: Math.round(this.scoreState.distance),
      speed: Math.round(speed * 10) / 10,
      combo: this.scoreState.combo,
      flowRatio: this.scoreState.flowTimer,
      dashReadyRatio: 1 - Math.min(1, this.player.dashCooldown / DASH_COOLDOWN),
      wallRunning: this.player.wallRunning,
      wallSliding: this.player.wallSliding,
      sliding: this.player.sliding,
      calloutText: this.scoreState.calloutAge < 1.35 ? this.scoreState.lastCallout : '',
      calloutPoints: this.scoreState.calloutAge < 1.35 ? this.scoreState.lastCalloutPoints : 0,
      calloutSeq: this.calloutSeq,
    });
  }

  // ---- Input & Window Listeners ----

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (this.phase === 'playing') {
      if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      if (!this.keysPressed.has(e.code)) {
        if (e.code === 'Space') this.jumpEdgeQueued = true;
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyC') {
          this.slideEdgeQueued = true;
        }
        if (e.code === 'KeyE' || e.code === 'KeyF') {
          this.dashEdgeQueued = true;
        }
      }
      this.keysPressed.add(e.code);
      this.audio.unlock();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysPressed.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;
    this.audio.unlock();

    if (e.button === 2) {
      e.preventDefault();
      this.dashEdgeQueued = true;
      return;
    }

    if (e.button === 0) {
      this.mouseDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      if (!this.pointerLocked && !this.isSoftwareGl) {
        this.requestPointerLock();
      }
    }
  };

  private onMouseUp = (): void => {
    this.mouseDragging = false;
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (this.pointerLocked) {
      const sens = 0.0022 * this.lookSensitivity;
      this.yaw -= e.movementX * sens;
      this.pitch = Math.max(-1.22, Math.min(1.22, this.pitch - e.movementY * sens));
    } else if (this.mouseDragging) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      const sens = 0.0038 * this.lookSensitivity;
      this.yaw -= dx * sens;
      this.pitch = Math.max(-1.22, Math.min(1.22, this.pitch - dy * sens));
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') {
      e.preventDefault();
    }
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.callbacks.onPointerLockChange(this.pointerLocked);
  };

  private onBlurOrVisibility = (): void => {
    this.keysPressed.clear();
    this.mouseDragging = false;
    this.touchJumpHeld = false;
    this.touchSlideHeld = false;
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };

  private onContextRestored = (): void => {
    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  };

  private handleResize(): void {
    const width = this.container.clientWidth || window.innerWidth || 1280;
    const height = this.container.clientHeight || window.innerHeight || 720;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (!this.disposed) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onBlurOrVisibility);
    document.addEventListener('visibilitychange', this.onBlurOrVisibility);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onBlurOrVisibility);
    document.removeEventListener('visibilitychange', this.onBlurOrVisibility);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.exitPointerLock();
    this.audio.dispose();
    this.textures.dispose();
    this.runnerRig.dispose();
    Object.values(this.sharedGeo).forEach((g) => g.dispose());
    Object.values(this.sharedMat).forEach((m) => m.dispose());
    this.skylineBoxGeo.dispose();
    this.skylineCylGeo.dispose();
    this.streetPlane.geometry.dispose();
    this.trafficMesh.geometry.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
