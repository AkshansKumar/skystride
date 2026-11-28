import * as THREE from 'three';

export interface ParkourTextureSet {
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  wallRunMap: THREE.CanvasTexture;
  launchPadMap: THREE.CanvasTexture;
  glassFacadeMap: THREE.CanvasTexture;
  glassFacadeRoughness: THREE.CanvasTexture;
  concreteFacadeMap: THREE.CanvasTexture;
  concreteFacadeBump: THREE.CanvasTexture;
  terracottaFacadeMap: THREE.CanvasTexture;
  ribbedFacadeMap: THREE.CanvasTexture;
  ribbedFacadeBump: THREE.CanvasTexture;
  accentCladdingMap: THREE.CanvasTexture;
  accentCladdingBump: THREE.CanvasTexture;
  skylineGlassMap: THREE.CanvasTexture;
  solarBlueMap: THREE.CanvasTexture;
  billboardYellowMap: THREE.CanvasTexture;
  billboardBlueMap: THREE.CanvasTexture;
  billboardOrangeMap: THREE.CanvasTexture;
  billboardGreenMap: THREE.CanvasTexture;
  billboardMagentaMap: THREE.CanvasTexture;
  streetGridMap: THREE.CanvasTexture;
  helipadMap: THREE.CanvasTexture;
  hazardStripeMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

function createBillboardTexture(
  bgHex: string,
  accentHex: string,
  textHex: string,
  brand: string,
  tagline: string,
  aniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 256);

  // Diagonal modernist geometric swoosh
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.moveTo(0, 178);
  ctx.lineTo(512, 88);
  ctx.lineTo(512, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();

  // Subtle architectural halftone grid overlay
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let gx = 16; gx < 512; gx += 24) {
    for (let gy = 16; gy < 256; gy += 24) {
      ctx.fillRect(gx, gy, 3, 3);
    }
  }

  // Crisp emblem
  ctx.fillStyle = textHex;
  ctx.beginPath();
  ctx.arc(92, 128, 54, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = bgHex;
  ctx.beginPath();
  ctx.moveTo(76, 94);
  ctx.lineTo(124, 128);
  ctx.lineTo(76, 162);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = textHex;
  ctx.font = '900 70px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(brand, 170, 108);

  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(tagline, 172, 172);

  // Crisp metallic billboard rim frame + bolt rivets
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 240);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  return tex;
}

export function createParkourTextures(maxAnisotropy: number): ParkourTextureSet {
  const aniso = Math.min(maxAnisotropy || 1, 8);

  // 1. High-Detail Architectural White Tiled Rooftop Concrete (1024x1024 Albedo + Bump)
  const concreteCanvas = document.createElement('canvas');
  concreteCanvas.width = 1024;
  concreteCanvas.height = 1024;
  const cCtx = concreteCanvas.getContext('2d')!;
  cCtx.fillStyle = '#ebf0f5';
  cCtx.fillRect(0, 0, 1024, 1024);

  // Modular precast architectural rooftop slabs with subtle tonal & weathered micro-variation
  for (let gx = 0; gx < 8; gx++) {
    for (let gy = 0; gy < 8; gy++) {
      const tint = ((gx * 7 + gy * 13) % 5) * 3 - 4;
      cCtx.fillStyle = `rgb(${235 + tint}, ${240 + tint}, ${246 + tint})`;
      cCtx.fillRect(gx * 128 + 3, gy * 128 + 3, 122, 122);
      // Soft beveled top-left sunlit highlight & bottom-right ambient shadow inside each concrete slab
      cCtx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      cCtx.fillRect(gx * 128 + 3, gy * 128 + 3, 122, 3);
      cCtx.fillRect(gx * 128 + 3, gy * 128 + 3, 3, 122);
      cCtx.fillStyle = 'rgba(130, 152, 175, 0.16)';
      cCtx.fillRect(gx * 128 + 3, gy * 128 + 121, 122, 4);
    }
  }

  // Subtle architectural concrete aggregate grain
  for (let i = 0; i < 11000; i++) {
    const x = (i * 137) % 1024;
    const y = (i * 293 + Math.floor(i / 11) * 43) % 1024;
    const shade = 208 + (i % 34);
    cCtx.fillStyle = `rgb(${shade},${shade + 4},${shade + 9})`;
    cCtx.fillRect(x, y, 2, 2);
  }

  // Crisp expansion joints + subtle recessed roof drainage grates
  cCtx.strokeStyle = '#9db0c4';
  cCtx.lineWidth = 4;
  for (let p = 0; p <= 1024; p += 128) {
    cCtx.beginPath();
    cCtx.moveTo(p, 0);
    cCtx.lineTo(p, 1024);
    cCtx.stroke();
    cCtx.beginPath();
    cCtx.moveTo(0, p);
    cCtx.lineTo(1024, p);
    cCtx.stroke();
  }
  // Metallic roof drain grates on corner slabs
  for (const [dx, dy] of [
    [64, 64],
    [576, 576],
  ]) {
    cCtx.fillStyle = '#536475';
    cCtx.fillRect(dx - 16, dy - 16, 32, 32);
    cCtx.fillStyle = '#b6c5d4';
    for (let s = -12; s <= 12; s += 6) {
      cCtx.fillRect(dx - 14, dy + s - 1, 28, 2);
    }
  }

  const concreteMap = new THREE.CanvasTexture(concreteCanvas);
  concreteMap.colorSpace = THREE.SRGBColorSpace;
  concreteMap.wrapS = concreteMap.wrapT = THREE.RepeatWrapping;
  concreteMap.repeat.set(2, 4);
  concreteMap.anisotropy = aniso;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#dcdcdc';
  bCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4500; i++) {
    const x = (i * 97) % 512;
    const y = (i * 131 + Math.floor(i / 11) * 29) % 512;
    const v = 180 + (i % 52);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(x, y, 2, 2);
  }
  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 3;
  for (let p = 0; p <= 512; p += 64) {
    bCtx.beginPath();
    bCtx.moveTo(p, 0);
    bCtx.lineTo(p, 512);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, p);
    bCtx.lineTo(512, p);
    bCtx.stroke();
  }
  const concreteBump = new THREE.CanvasTexture(bumpCanvas);
  concreteBump.wrapS = concreteBump.wrapT = THREE.RepeatWrapping;
  concreteBump.repeat.set(2, 4);
  concreteBump.anisotropy = aniso;

  // 2. Vivid Runner-Red Building Exterior Side-Slide Chevron Track
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 512;
  wallCanvas.height = 256;
  const wCtx = wallCanvas.getContext('2d')!;
  wCtx.fillStyle = '#f4f7fb';
  wCtx.fillRect(0, 0, 512, 256);

  wCtx.fillStyle = '#e82c25';
  wCtx.fillRect(0, 26, 512, 204);

  // Subtle ribbed industrial backing lines on red track
  wCtx.fillStyle = 'rgba(130, 14, 10, 0.16)';
  for (let y = 32; y < 226; y += 12) {
    wCtx.fillRect(0, y, 512, 3);
  }

  wCtx.fillStyle = '#ffffff';
  wCtx.fillRect(0, 18, 512, 8);
  wCtx.fillRect(0, 230, 512, 8);

  for (let x = -64; x < 576; x += 128) {
    wCtx.beginPath();
    wCtx.moveTo(x + 24, 52);
    wCtx.lineTo(x + 68, 52);
    wCtx.lineTo(x + 112, 128);
    wCtx.lineTo(x + 68, 204);
    wCtx.lineTo(x + 24, 204);
    wCtx.lineTo(x + 68, 128);
    wCtx.closePath();
    wCtx.fill();
  }

  const wallRunMap = new THREE.CanvasTexture(wallCanvas);
  wallRunMap.colorSpace = THREE.SRGBColorSpace;
  wallRunMap.wrapS = wallRunMap.wrapT = THREE.RepeatWrapping;
  wallRunMap.repeat.set(3, 1);
  wallRunMap.anisotropy = aniso;

  // 3. Kinetic Jumping Ramp Booster Texture
  const padCanvas = document.createElement('canvas');
  padCanvas.width = 256;
  padCanvas.height = 256;
  const pCtx = padCanvas.getContext('2d')!;
  pCtx.fillStyle = '#e82c25';
  pCtx.fillRect(0, 0, 256, 256);
  // Subtle industrial deck grip ribs
  pCtx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let y = 0; y < 256; y += 8) {
    pCtx.fillRect(0, y, 256, 2);
  }
  pCtx.fillStyle = '#ffffff';
  for (let y = 22; y < 232; y += 72) {
    pCtx.beginPath();
    pCtx.moveTo(34, y + 48);
    pCtx.lineTo(128, y);
    pCtx.lineTo(222, y + 48);
    pCtx.lineTo(222, y + 66);
    pCtx.lineTo(128, y + 18);
    pCtx.lineTo(34, y + 66);
    pCtx.closePath();
    pCtx.fill();
  }
  pCtx.strokeStyle = '#ffffff';
  pCtx.lineWidth = 10;
  pCtx.strokeRect(8, 8, 240, 240);

  const launchPadMap = new THREE.CanvasTexture(padCanvas);
  launchPadMap.colorSpace = THREE.SRGBColorSpace;
  launchPadMap.anisotropy = aniso;

  // 4. High-Detail White Horizontal Ribbon-Window Tower (1024x1024 Albedo + Roughness Map!)
  const glassCanvas = document.createElement('canvas');
  glassCanvas.width = 1024;
  glassCanvas.height = 1024;
  const gCtx = glassCanvas.getContext('2d')!;
  gCtx.fillStyle = '#f3f6fa';
  gCtx.fillRect(0, 0, 1024, 1024);

  const glassRoughCanvas = document.createElement('canvas');
  glassRoughCanvas.width = 512;
  glassRoughCanvas.height = 512;
  const grCtx = glassRoughCanvas.getContext('2d')!;
  grCtx.fillStyle = '#d8d8d8'; // matte white concrete spandrels
  grCtx.fillRect(0, 0, 512, 512);

  for (let row = 0; row < 16; row++) {
    const y = row * 64;
    const ry = row * 32;
    const isMechFloor = row === 7 || row === 15;

    // Bright sunlit white spandrel + upper bevel highlight + lower AO shadow lip
    gCtx.fillStyle = '#ffffff';
    gCtx.fillRect(0, y, 1024, 4);
    gCtx.fillStyle = '#f1f5f9';
    gCtx.fillRect(0, y + 4, 1024, 20);
    gCtx.fillStyle = '#b8c8d8';
    gCtx.fillRect(0, y + 24, 1024, 4);

    if (isMechFloor) {
      // Dark louvered mechanical penthouse/HVAC floor band breaking up repetition!
      gCtx.fillStyle = '#5f7388';
      gCtx.fillRect(0, y + 28, 1024, 34);
      gCtx.fillStyle = '#334659';
      for (let ly = y + 30; ly < y + 60; ly += 6) {
        gCtx.fillRect(0, ly, 1024, 3);
      }
      grCtx.fillStyle = '#a0a0a0';
      grCtx.fillRect(0, ry + 14, 512, 17);
      continue;
    }

    // Glossy low-roughness window ribbon in roughness map
    grCtx.fillStyle = '#222222';
    grCtx.fillRect(0, ry + 14, 512, 17);

    // Reflective multi-pane ribbon window with blinds, interior rooms & crisp sky sheen
    for (let col = 0; col < 16; col++) {
      const x = col * 64;
      const hash = (row * 19 + col * 11) % 7;
      const winGrad = gCtx.createLinearGradient(x, y + 28, x, y + 62);
      if (hash === 0) {
        // Partially drawn crisp white office venetian blinds
        winGrad.addColorStop(0, '#c8d8e8');
        winGrad.addColorStop(0.45, '#52789a');
        winGrad.addColorStop(1, '#2d465e');
      } else if (hash === 2 || hash === 5) {
        // Bright sky-reflecting azure glass pane
        winGrad.addColorStop(0, '#447299');
        winGrad.addColorStop(0.5, '#73a8d4');
        winGrad.addColorStop(1, '#9ccbf0');
      } else {
        // Deep architectural slate-blue interior glass
        winGrad.addColorStop(0, '#273f54');
        winGrad.addColorStop(0.6, '#43698a');
        winGrad.addColorStop(1, '#6896bc');
      }
      gCtx.fillStyle = winGrad;
      gCtx.fillRect(x + 3, y + 28, 58, 34);

      // Subtle diagonal sunlit reflection streak
      if ((row + col) % 3 === 0) {
        gCtx.fillStyle = 'rgba(235, 248, 255, 0.24)';
        gCtx.beginPath();
        gCtx.moveTo(x + 6, y + 28);
        gCtx.lineTo(x + 28, y + 28);
        gCtx.lineTo(x + 14, y + 62);
        gCtx.lineTo(x + 3, y + 62);
        gCtx.closePath();
        gCtx.fill();
      }

      // Vertical architectural white concrete pilaster every 4 panes + slim anodized mullion
      gCtx.fillStyle = col % 4 === 0 ? '#eef3f8' : '#3a5064';
      gCtx.fillRect(x, y + 24, col % 4 === 0 ? 10 : 3, 40);
    }
  }
  const glassFacadeMap = new THREE.CanvasTexture(glassCanvas);
  glassFacadeMap.colorSpace = THREE.SRGBColorSpace;
  glassFacadeMap.wrapS = glassFacadeMap.wrapT = THREE.RepeatWrapping;
  glassFacadeMap.repeat.set(1.2, 3.5);
  glassFacadeMap.anisotropy = aniso;

  const glassFacadeRoughness = new THREE.CanvasTexture(glassRoughCanvas);
  glassFacadeRoughness.wrapS = glassFacadeRoughness.wrapT = THREE.RepeatWrapping;
  glassFacadeRoughness.repeat.set(1.2, 3.5);
  glassFacadeRoughness.anisotropy = aniso;

  // 5. High-Detail Precast White Concrete Office Block with Deep Recessed Windows & Balconies (Photo 1!)
  const concFacCanvas = document.createElement('canvas');
  concFacCanvas.width = 1024;
  concFacCanvas.height = 1024;
  const cfCtx = concFacCanvas.getContext('2d')!;
  cfCtx.fillStyle = '#f2f5f9';
  cfCtx.fillRect(0, 0, 1024, 1024);

  const concBumpCanvas = document.createElement('canvas');
  concBumpCanvas.width = 512;
  concBumpCanvas.height = 512;
  const cbCtx = concBumpCanvas.getContext('2d')!;
  cbCtx.fillStyle = '#ececec';
  cbCtx.fillRect(0, 0, 512, 512);

  // Subtle architectural precast panel variation
  for (let gx = 0; gx < 8; gx++) {
    for (let gy = 0; gy < 10; gy++) {
      const x = gx * 128;
      const y = Math.floor((gy * 1024) / 10);
      const h = Math.floor(1024 / 10);
      const shade = 240 + ((gx * 5 + gy * 7) % 9);
      cfCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      cfCtx.fillRect(x + 2, y + 2, 124, h - 4);
    }
  }

  // Crisp precast panel grid lines
  cfCtx.strokeStyle = '#cbd6e2';
  cfCtx.lineWidth = 3;
  for (let p = 0; p < 1024; p += 128) {
    cfCtx.beginPath();
    cfCtx.moveTo(p, 0);
    cfCtx.lineTo(p, 1024);
    cfCtx.stroke();
  }

  for (let row = 0; row < 10; row++) {
    const y = Math.floor((row * 1024) / 10);
    const by = Math.floor((row * 512) / 10);
    const hasBalconyBand = row % 4 === 2;

    cfCtx.fillStyle = '#d4dee8';
    cfCtx.fillRect(0, y, 1024, 4);

    for (let col = 0; col < 8; col++) {
      const x = col * 128;
      const bx = col * 64;

      // Deep shadowed recessed concrete window reveal (top & left shadow gives crisp 3D depth!)
      cfCtx.fillStyle = '#7e91a5';
      cfCtx.fillRect(x + 22, y + 20, 84, 58);
      cfCtx.fillStyle = '#ffffff';
      cfCtx.fillRect(x + 22, y + 76, 84, 5); // bright sunlit window sill!

      // Recessed dark depth in bump map
      cbCtx.fillStyle = '#282828';
      cbCtx.fillRect(bx + 11, by + 10, 42, 29);

      // Cool sky-reflective glass interior
      const wg = cfCtx.createLinearGradient(x + 28, y + 26, x + 28, y + 74);
      wg.addColorStop(0, '#324455');
      wg.addColorStop(0.6, '#506c85');
      wg.addColorStop(1, '#7599b8');
      cfCtx.fillStyle = wg;
      cfCtx.fillRect(x + 28, y + 26, 74, 48);

      // Dual-pane white mullion + subtle AC grille underneath
      cfCtx.fillStyle = '#dce5ef';
      cfCtx.fillRect(x + 63, y + 26, 4, 48);

      if (hasBalconyBand) {
        // Recessed balcony railing bar across lower half of window (Photo 1 iconic detail!)
        cfCtx.fillStyle = '#c5d2df';
        cfCtx.fillRect(x + 22, y + 54, 84, 5);
        cfCtx.fillStyle = 'rgba(235, 242, 248, 0.72)';
        cfCtx.fillRect(x + 22, y + 59, 84, 17);
      } else {
        // Small architectural vent louver under window
        cfCtx.fillStyle = '#a8b7c7';
        cfCtx.fillRect(x + 48, y + 85, 32, 8);
      }
    }
  }
  const concreteFacadeMap = new THREE.CanvasTexture(concFacCanvas);
  concreteFacadeMap.colorSpace = THREE.SRGBColorSpace;
  concreteFacadeMap.wrapS = concreteFacadeMap.wrapT = THREE.RepeatWrapping;
  concreteFacadeMap.repeat.set(1.2, 3.5);
  concreteFacadeMap.anisotropy = aniso;

  const concreteFacadeBump = new THREE.CanvasTexture(concBumpCanvas);
  concreteFacadeBump.wrapS = concreteFacadeBump.wrapT = THREE.RepeatWrapping;
  concreteFacadeBump.repeat.set(1.2, 3.5);
  concreteFacadeBump.anisotropy = aniso;

  // 6. Luminous Sunlit Sky-Cyan & Silver Curtain-Wall Glass Monolith (Downtown Towers!)
  const iceGlassCanvas = document.createElement('canvas');
  iceGlassCanvas.width = 512;
  iceGlassCanvas.height = 512;
  const igCtx = iceGlassCanvas.getContext('2d')!;
  const baseGrad = igCtx.createLinearGradient(0, 0, 512, 512);
  baseGrad.addColorStop(0, '#d8eefc');
  baseGrad.addColorStop(0.35, '#99c9ed');
  baseGrad.addColorStop(0.65, '#e8f6ff');
  baseGrad.addColorStop(1, '#7bb4df');
  igCtx.fillStyle = baseGrad;
  igCtx.fillRect(0, 0, 512, 512);

  for (let row = 0; row < 16; row++) {
    const y = row * 32;
    igCtx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    igCtx.fillRect(0, y, 512, 4);
    igCtx.fillStyle = 'rgba(54, 102, 145, 0.34)';
    igCtx.fillRect(0, y + 4, 512, 3);
    for (let col = 0; col < 8; col++) {
      const x = col * 64;
      igCtx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      igCtx.fillRect(x, y, 3, 32);
      // Varied sky reflection panels + subtle diagonal sun glint
      const h = (row * 5 + col * 3) % 6;
      if (h === 0 || h === 3) {
        igCtx.fillStyle = 'rgba(255, 255, 255, 0.32)';
        igCtx.fillRect(x + 4, y + 7, 56, 22);
      } else if (h === 4) {
        igCtx.fillStyle = 'rgba(38, 86, 130, 0.24)';
        igCtx.fillRect(x + 4, y + 7, 56, 22);
      }
    }
  }
  const terracottaFacadeMap = new THREE.CanvasTexture(iceGlassCanvas);
  terracottaFacadeMap.colorSpace = THREE.SRGBColorSpace;
  terracottaFacadeMap.wrapS = terracottaFacadeMap.wrapT = THREE.RepeatWrapping;
  terracottaFacadeMap.repeat.set(1.5, 4);
  terracottaFacadeMap.anisotropy = aniso;

  // 7. NEW: Modern Vertical White Louver-Fin Skyscraper Facade (High Architectural Variety!)
  const ribCanvas = document.createElement('canvas');
  ribCanvas.width = 512;
  ribCanvas.height = 512;
  const rCtx = ribCanvas.getContext('2d')!;
  rCtx.fillStyle = '#38546e';
  rCtx.fillRect(0, 0, 512, 512);

  const ribBumpCanvas = document.createElement('canvas');
  ribBumpCanvas.width = 512;
  ribBumpCanvas.height = 512;
  const rbCtx = ribBumpCanvas.getContext('2d')!;
  rbCtx.fillStyle = '#303030';
  rbCtx.fillRect(0, 0, 512, 512);

  // Sky-tinted glass vertical bays
  for (let col = 0; col < 16; col++) {
    const x = col * 32;
    const vg = rCtx.createLinearGradient(x, 0, x, 512);
    vg.addColorStop(0, '#466d91');
    vg.addColorStop(0.5, '#7cb0d8');
    vg.addColorStop(1, '#395a78');
    rCtx.fillStyle = vg;
    rCtx.fillRect(x + 12, 0, 20, 512);

    // Tall protruding pure-white architectural vertical fins!
    rCtx.fillStyle = '#ffffff';
    rCtx.fillRect(x, 0, 10, 512);
    rCtx.fillStyle = '#b4c5d6'; // fin side shadow
    rCtx.fillRect(x + 10, 0, 3, 512);

    rbCtx.fillStyle = '#ffffff';
    rbCtx.fillRect(x, 0, 11, 512);
  }
  // Horizontal floor slab bands + double-height dark mechanical atrium band
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    rCtx.fillStyle = '#edf3f8';
    rCtx.fillRect(0, y, 512, 10);
    rCtx.fillStyle = '#aebfd1';
    rCtx.fillRect(0, y + 10, 512, 3);
    rbCtx.fillStyle = '#d8d8d8';
    rbCtx.fillRect(0, y, 512, 10);
  }
  // Mid-tower recessed loggia terrace band
  rCtx.fillStyle = '#24384c';
  rCtx.fillRect(0, 256, 512, 36);
  rCtx.fillStyle = '#ffffff';
  for (let x = 0; x < 512; x += 64) {
    rCtx.fillRect(x, 256, 12, 36);
  }

  const ribbedFacadeMap = new THREE.CanvasTexture(ribCanvas);
  ribbedFacadeMap.colorSpace = THREE.SRGBColorSpace;
  ribbedFacadeMap.wrapS = ribbedFacadeMap.wrapT = THREE.RepeatWrapping;
  ribbedFacadeMap.repeat.set(1.5, 4);
  ribbedFacadeMap.anisotropy = aniso;

  const ribbedFacadeBump = new THREE.CanvasTexture(ribBumpCanvas);
  ribbedFacadeBump.wrapS = ribbedFacadeBump.wrapT = THREE.RepeatWrapping;
  ribbedFacadeBump.repeat.set(1.5, 4);
  ribbedFacadeBump.anisotropy = aniso;

  // 8. NEW: Corrugated Architectural Accent Cladding Texture (for colorful orange/blue/green/yellow/magenta building modules!)
  const cladCanvas = document.createElement('canvas');
  cladCanvas.width = 512;
  cladCanvas.height = 512;
  const clCtx = cladCanvas.getContext('2d')!;
  clCtx.fillStyle = '#f2f2f2';
  clCtx.fillRect(0, 0, 512, 512);

  const cladBumpCanvas = document.createElement('canvas');
  cladBumpCanvas.width = 512;
  cladBumpCanvas.height = 512;
  const clbCtx = cladBumpCanvas.getContext('2d')!;
  clbCtx.fillStyle = '#c8c8c8';
  clbCtx.fillRect(0, 0, 512, 512);

  // Modular ribbed architectural cladding tiles (like the iconic corrugated orange block in Photo 1!)
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      const x = gx * 64;
      const y = gy * 64;
      const shade = 232 + ((gx + gy) % 3) * 8;
      clCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
      clCtx.fillRect(x + 2, y + 2, 60, 60);
      // Top highlight + bottom bevel shadow per architectural cladding panel
      clCtx.fillStyle = 'rgba(255,255,255,0.38)';
      clCtx.fillRect(x + 2, y + 2, 60, 5);
      clCtx.fillStyle = 'rgba(0,0,0,0.18)';
      clCtx.fillRect(x + 2, y + 57, 60, 5);
      // Subtle vertical louver ribs inside each tile
      clCtx.fillStyle = 'rgba(0,0,0,0.08)';
      for (let rx = x + 10; rx < x + 58; rx += 12) {
        clCtx.fillRect(rx, y + 6, 3, 50);
      }

      clbCtx.fillStyle = '#f8f8f8';
      clbCtx.fillRect(x + 3, y + 3, 58, 58);
      clbCtx.strokeStyle = '#303030';
      clbCtx.lineWidth = 4;
      clbCtx.strokeRect(x + 2, y + 2, 60, 60);
    }
  }
  const accentCladdingMap = new THREE.CanvasTexture(cladCanvas);
  accentCladdingMap.colorSpace = THREE.SRGBColorSpace;
  accentCladdingMap.wrapS = accentCladdingMap.wrapT = THREE.RepeatWrapping;
  accentCladdingMap.repeat.set(2, 2);
  accentCladdingMap.anisotropy = aniso;

  const accentCladdingBump = new THREE.CanvasTexture(cladBumpCanvas);
  accentCladdingBump.wrapS = accentCladdingBump.wrapT = THREE.RepeatWrapping;
  accentCladdingBump.repeat.set(2, 2);
  accentCladdingBump.anisotropy = aniso;

  // 9. Distant Skyline Clean White & Glass Facade (kept for compatibility + crisp look)
  const skylineGlassMap = glassFacadeMap.clone();
  skylineGlassMap.needsUpdate = true;

  // 10. Vivid Cobalt-Blue Rooftop Solar Panel Grid
  const solarCanvas = document.createElement('canvas');
  solarCanvas.width = 256;
  solarCanvas.height = 256;
  const slCtx = solarCanvas.getContext('2d')!;
  const slGrad = slCtx.createLinearGradient(0, 0, 256, 256);
  slGrad.addColorStop(0, '#1258db');
  slGrad.addColorStop(0.5, '#1d6df2');
  slGrad.addColorStop(1, '#0d44b5');
  slCtx.fillStyle = slGrad;
  slCtx.fillRect(0, 0, 256, 256);

  slCtx.strokeStyle = 'rgba(210, 234, 255, 0.78)';
  slCtx.lineWidth = 3;
  for (let i = 0; i <= 256; i += 32) {
    slCtx.beginPath();
    slCtx.moveTo(i, 0);
    slCtx.lineTo(i, 256);
    slCtx.stroke();
    slCtx.beginPath();
    slCtx.moveTo(0, i);
    slCtx.lineTo(256, i);
    slCtx.stroke();
  }
  slCtx.strokeStyle = '#e8eef5';
  slCtx.lineWidth = 10;
  slCtx.strokeRect(5, 5, 246, 246);
  const solarBlueMap = new THREE.CanvasTexture(solarCanvas);
  solarBlueMap.colorSpace = THREE.SRGBColorSpace;
  solarBlueMap.anisotropy = aniso;

  // 11. Five Vivid Rooftop Graphic Billboards
  const billboardYellowMap = createBillboardTexture(
    '#f5c418',
    '#e3ad05',
    '#ffffff',
    'VITA+',
    'PURE SUNLIT ENERGY',
    aniso
  );
  const billboardBlueMap = createBillboardTexture(
    '#1560e8',
    '#0e47b8',
    '#ffffff',
    'AERO',
    'SKYLINE TRANSIT',
    aniso
  );
  const billboardOrangeMap = createBillboardTexture(
    '#f26b14',
    '#d95308',
    '#ffffff',
    'SOLAR',
    'CLEAN CITY GRID',
    aniso
  );
  const billboardGreenMap = createBillboardTexture(
    '#10b981',
    '#059669',
    '#ffffff',
    'VERDANT',
    'SKY GARDEN LIFE',
    aniso
  );
  const billboardMagentaMap = createBillboardTexture(
    '#e11d74',
    '#be185d',
    '#ffffff',
    'PULSE',
    'METRO SKY LINK',
    aniso
  );

  // 12. Sunlit City Street Canyon Asphalt + Crosswalk Grid
  const streetCanvas = document.createElement('canvas');
  streetCanvas.width = 512;
  streetCanvas.height = 512;
  const stCtx = streetCanvas.getContext('2d')!;
  stCtx.fillStyle = '#c8d4df';
  stCtx.fillRect(0, 0, 512, 512);
  stCtx.fillStyle = '#687786';
  stCtx.fillRect(156, 0, 200, 512);
  stCtx.fillRect(0, 156, 512, 200);
  stCtx.fillStyle = '#e8f0f7';
  for (let y = 12; y < 512; y += 44) {
    if (y > 140 && y < 370) continue;
    stCtx.fillRect(253, y, 6, 24);
    stCtx.fillRect(y, 253, 24, 6);
  }
  for (let x = 172; x <= 332; x += 22) {
    stCtx.fillRect(x, 128, 12, 24);
    stCtx.fillRect(x, 360, 12, 24);
    stCtx.fillRect(128, x, 24, 12);
    stCtx.fillRect(360, x, 24, 12);
  }
  const streetGridMap = new THREE.CanvasTexture(streetCanvas);
  streetGridMap.colorSpace = THREE.SRGBColorSpace;
  streetGridMap.wrapS = streetGridMap.wrapT = THREE.RepeatWrapping;
  streetGridMap.repeat.set(16, 16);
  streetGridMap.anisotropy = aniso;

  // 13. Minimalist Architectural Helipad Marking
  const heliCanvas = document.createElement('canvas');
  heliCanvas.width = 256;
  heliCanvas.height = 256;
  const heCtx = heliCanvas.getContext('2d')!;
  heCtx.clearRect(0, 0, 256, 256);
  heCtx.fillStyle = 'rgba(42, 58, 76, 0.8)';
  heCtx.beginPath();
  heCtx.arc(128, 128, 114, 0, Math.PI * 2);
  heCtx.fill();

  heCtx.strokeStyle = '#ffffff';
  heCtx.lineWidth = 10;
  heCtx.beginPath();
  heCtx.arc(128, 128, 102, 0, Math.PI * 2);
  heCtx.stroke();

  heCtx.fillStyle = '#ffffff';
  heCtx.fillRect(80, 66, 22, 124);
  heCtx.fillRect(154, 66, 22, 124);
  heCtx.fillRect(80, 117, 96, 22);

  const helipadMap = new THREE.CanvasTexture(heliCanvas);
  helipadMap.colorSpace = THREE.SRGBColorSpace;
  helipadMap.anisotropy = aniso;

  // 14. Slide Gate Caution Stripe
  const hazCanvas = document.createElement('canvas');
  hazCanvas.width = 256;
  hazCanvas.height = 64;
  const hCtx = hazCanvas.getContext('2d')!;
  hCtx.fillStyle = '#f8fafc';
  hCtx.fillRect(0, 0, 256, 64);
  hCtx.fillStyle = '#e82c25';
  for (let x = -64; x < 320; x += 48) {
    hCtx.beginPath();
    hCtx.moveTo(x, 0);
    hCtx.lineTo(x + 24, 0);
    hCtx.lineTo(x + 48, 64);
    hCtx.lineTo(x + 24, 64);
    hCtx.closePath();
    hCtx.fill();
  }
  const hazardStripeMap = new THREE.CanvasTexture(hazCanvas);
  hazardStripeMap.colorSpace = THREE.SRGBColorSpace;
  hazardStripeMap.wrapS = hazardStripeMap.wrapT = THREE.RepeatWrapping;
  hazardStripeMap.repeat.set(4, 1);
  hazardStripeMap.anisotropy = aniso;

  // 15. Soft Cool-Blue Contact Shadow Disc
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sCtx = shadowCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(30, 58, 92, 0.48)');
  grad.addColorStop(0.55, 'rgba(30, 58, 92, 0.18)');
  grad.addColorStop(1, 'rgba(30, 58, 92, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(shadowCanvas);

  return {
    concreteMap,
    concreteBump,
    wallRunMap,
    launchPadMap,
    glassFacadeMap,
    glassFacadeRoughness,
    concreteFacadeMap,
    concreteFacadeBump,
    terracottaFacadeMap,
    ribbedFacadeMap,
    ribbedFacadeBump,
    accentCladdingMap,
    accentCladdingBump,
    skylineGlassMap,
    solarBlueMap,
    billboardYellowMap,
    billboardBlueMap,
    billboardOrangeMap,
    billboardGreenMap,
    billboardMagentaMap,
    streetGridMap,
    helipadMap,
    hazardStripeMap,
    contactShadowMap,
    dispose: () => {
      concreteMap.dispose();
      concreteBump.dispose();
      wallRunMap.dispose();
      launchPadMap.dispose();
      glassFacadeMap.dispose();
      glassFacadeRoughness.dispose();
      concreteFacadeMap.dispose();
      concreteFacadeBump.dispose();
      terracottaFacadeMap.dispose();
      ribbedFacadeMap.dispose();
      ribbedFacadeBump.dispose();
      accentCladdingMap.dispose();
      accentCladdingBump.dispose();
      skylineGlassMap.dispose();
      solarBlueMap.dispose();
      billboardYellowMap.dispose();
      billboardBlueMap.dispose();
      billboardOrangeMap.dispose();
      billboardGreenMap.dispose();
      billboardMagentaMap.dispose();
      streetGridMap.dispose();
      helipadMap.dispose();
      hazardStripeMap.dispose();
      contactShadowMap.dispose();
    },
  };
}
