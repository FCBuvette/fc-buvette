import * as THREE from 'https://unpkg.com/three@0.169.0/build/three.module.js';

const PSEUDO_KEY = 'fcb_fut_pseudo';
const TOP_CACHE_KEY = 'fcb_fut_top_cache';
const BEST_DIST_KEY = 'fcb_fut_best_dist';
const PX_PER_METER = 14;
const GRAVITY = 15.5;
const REQUEST_TIMEOUT_MS = 8000;

let runtime = null;

function defaultEscapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[m]));
}

function computeGrade(score) {
  if (score >= 1000) return 'Satellisé au-dessus du chapiteau';
  if (score >= 600) return 'Légende de la buvette';
  if (score >= 300) return 'Tournée du patron';
  if (score >= 100) return 'Demi tiède';
  return 'Fût percé';
}

function ensureModalStyles() {
  if (document.getElementById('futModalStyle')) return;
  const style = document.createElement('style');
  style.id = 'futModalStyle';
  style.textContent = `
    #secretGameModal.modal-backdrop.open {
      display: flex;
      position: fixed;
      inset: 0;
      z-index: 3200;
      background: rgba(20, 23, 21, 0.78);
      align-items: center;
      justify-content: center;
      padding: 14px;
    }
    #secretGameModal .fut-modal-card {
      width: min(940px, 96vw);
      max-height: 92vh;
      overflow-y: auto;
      background: var(--card, #faf8f3);
      color: var(--ink, #141715);
      border: 2px solid var(--rule, #141715);
      box-shadow: 6px 6px 0 var(--rule, #141715);
      padding: 16px;
      opacity: 1;
    }
    #secretGameModal .fut-hud-row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 10px;
      font-family: 'IBM Plex Mono', monospace;
      font-size: 0.78rem;
    }
    #secretGameModal #futStage {
      position: relative;
      width: 100%;
      height: clamp(320px, 52vh, 460px);
      border: 1.5px solid var(--rule, #141715);
      background: #16384d;
      overflow: hidden;
      touch-action: none;
    }
    #secretGameModal #futStage canvas {
      display: block;
      width: 100% !important;
      height: 100% !important;
    }
    #secretGameModal #futAltBadge {
      display: none;
      position: absolute;
      top: 10px;
      right: 10px;
      z-index: 2;
      padding: 4px 8px;
      background: rgba(20, 23, 21, 0.88);
      color: #fde047;
      border: 1px solid #fde047;
      font-family: 'IBM Plex Mono', monospace;
      font-size: 0.74rem;
      font-weight: 700;
    }
    #secretGameModal #futToast {
      position: absolute;
      left: 12px;
      top: 10px;
      z-index: 2;
      padding: 4px 9px;
      background: rgba(21, 71, 52, 0.94);
      color: #f4f1ea;
      border: 1px solid #141715;
      font-family: 'IBM Plex Mono', monospace;
      font-size: 0.74rem;
      font-weight: 700;
      opacity: 0;
      transform: translateY(-4px);
      transition: opacity 0.16s ease, transform 0.16s ease;
      pointer-events: none;
    }
    #secretGameModal #futToast.show {
      opacity: 1;
      transform: translateY(0);
    }
    #secretGameModal .fut-controls-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 10px;
    }
    #secretGameModal .fut-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    #secretGameModal .fut-finish-panel {
      display: none;
      margin-top: 12px;
      padding: 10px;
      background: var(--amber-soft, #f6e7cb);
      border: 1.5px solid var(--rule, #141715);
    }
    #secretGameModal .fut-finish-summary {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      font-family: 'IBM Plex Mono', monospace;
      font-size: 0.82rem;
      font-weight: 700;
    }
    #secretGameModal .fut-score-form {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 8px;
    }
    #secretGameModal .fut-board-wrap {
      margin-top: 14px;
    }
    #secretGameModal .fut-board-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
    }
    #secretGameModal .fut-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.8rem;
    }
    #secretGameModal .fut-table th {
      border-bottom: 1.5px solid var(--rule, #141715);
      text-align: left;
      font-family: 'IBM Plex Mono', monospace;
      font-size: 0.72rem;
      padding: 4px;
    }
    #secretGameModal .fut-table td {
      border-bottom: 1px solid var(--rule-light, #c9c4b8);
      padding: 5px 4px;
    }
  `;
  document.head.appendChild(style);
}

function ensureModalDom() {
  ensureModalStyles();
  let modal = document.getElementById('secretGameModal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'secretGameModal';
  modal.className = 'modal-backdrop';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'futModalTitle');

  modal.innerHTML = `
    <div class="fut-modal-card">
      <div class="modal-head">
        <div>
          <h3 id="futModalTitle" class="modal-title">🛢️ Lancer de fût 3D</h3>
          <div class="modal-sub">Marcel &amp; barbe · Cadrage suivi · Combo · scores_fut</div>
        </div>
        <button type="button" class="btn" id="futCloseBtn" aria-label="Fermer">✕</button>
      </div>

      <div class="fut-hud-row">
        <div class="counter-pill">Dist : <span id="futHudDist">0 m</span></div>
        <div class="counter-pill">Record : <span id="futHudBest">0 m</span></div>
        <div class="counter-pill">Score : <span id="futHudScore">0</span></div>
        <div class="counter-pill">Pression : <span id="futHudBoost">3/3</span></div>
        <div class="counter-pill">Jauge : <span id="futHudGauge">38°</span></div>
      </div>

      <div id="futStage">
        <div id="futToast"></div>
        <div id="futAltBadge"></div>
      </div>

      <div class="fut-controls-row">
        <span id="futActionHint" style="font-family:'IBM Plex Mono',monospace;font-size:0.76rem;color:var(--ink-soft);">Clic / Tap / Espace pour fixer l’angle</span>
        <div class="fut-actions">
          <button type="button" class="btn btn-pitch" id="futPrimaryBtn">Fixer l’angle</button>
          <button type="button" class="btn" id="futResetBtn">Rejouer</button>
        </div>
      </div>

      <div id="futFinishPanel" class="fut-finish-panel">
        <div class="fut-finish-summary">
          <span id="futGradeLabel"></span>
          <span id="futBreakdownLabel"></span>
          <span id="futFinalScore"></span>
        </div>
        <form id="futScoreForm" class="fut-score-form">
          <input id="futPseudoInput" class="field-input" style="flex:1 1 180px;" maxlength="18" placeholder="Ton pseudo" required />
          <button type="submit" id="futSubmitBtn" class="btn btn-pitch">Envoyer le score</button>
        </form>
        <div id="futScoreStatus" class="modal-feedback"></div>
      </div>

      <div class="fut-board-wrap">
        <div class="fut-board-head">
          <strong style="font-family:'IBM Plex Mono',monospace;font-size:0.76rem;text-transform:uppercase;">Classement (scores_fut)</strong>
          <button type="button" class="btn btn-sm" id="futRefreshTopBtn">Actualiser</button>
        </div>
        <div style="overflow-x:auto;">
          <table class="fut-table">
            <thead>
              <tr>
                <th>#</th><th>Pseudo</th><th>Score</th><th>Dist</th><th>Grade</th>
              </tr>
            </thead>
            <tbody id="futLeaderboardBody"></tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  return modal;
}

function createSharedAssets() {
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.72 });
  const marcelMat = new THREE.MeshStandardMaterial({ color: 0xfaf8f3, roughness: 0.85 });
  const beardMat = new THREE.MeshStandardMaterial({ color: 0x3f2a1d, roughness: 0.92 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: 0x154734, roughness: 0.8 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x854d27, roughness: 0.8 });
  const signMat = new THREE.MeshStandardMaterial({ color: 0xd9820b, roughness: 0.45 });
  const roofGreenMat = new THREE.MeshStandardMaterial({ color: 0x154734, roughness: 0.65 });
  const roofWineMat = new THREE.MeshStandardMaterial({ color: 0x6b1d2f, roughness: 0.65 });
  const canopyRedMat = new THREE.MeshStandardMaterial({ color: 0x9e2a2b, roughness: 0.65 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.5, roughness: 0.45 });
  const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });

  const shirtPalette = [
    new THREE.MeshStandardMaterial({ color: 0x154734, roughness: 0.7 }),
    new THREE.MeshStandardMaterial({ color: 0x9e2a2b, roughness: 0.7 }),
    new THREE.MeshStandardMaterial({ color: 0xd9820b, roughness: 0.7 }),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.7 }),
    new THREE.MeshStandardMaterial({ color: 0xfaf8f3, roughness: 0.7 }),
    new THREE.MeshStandardMaterial({ color: 0x6b1d2f, roughness: 0.7 })
  ];

  const geos = {
    torso: new THREE.BoxGeometry(0.72, 1.05, 0.44),
    strap: new THREE.BoxGeometry(0.18, 0.25, 0.46),
    head: new THREE.SphereGeometry(0.31, 12, 12),
    beard: new THREE.ConeGeometry(0.31, 0.42, 10),
    leg: new THREE.BoxGeometry(0.25, 0.78, 0.28),
    shorts: new THREE.BoxGeometry(0.76, 0.42, 0.46),
    arm: new THREE.BoxGeometry(0.95, 0.24, 0.24),
    personTorso: new THREE.BoxGeometry(0.55, 0.85, 0.34),
    personHead: new THREE.SphereGeometry(0.24, 8, 8),
    personLeg: new THREE.BoxGeometry(0.2, 0.65, 0.22),
    flagPole: new THREE.CylinderGeometry(0.04, 0.04, 1.7, 6),
    flagCloth: new THREE.BoxGeometry(0.75, 0.45, 0.04),
    buvetteBase: new THREE.BoxGeometry(7.2, 2.6, 3.6),
    buvetteCounter: new THREE.BoxGeometry(7.5, 0.3, 4.1),
    buvetteRoof: new THREE.BoxGeometry(8.0, 0.55, 4.4),
    buvetteSign: new THREE.BoxGeometry(4.2, 0.65, 0.25),
    canopyRoof: new THREE.BoxGeometry(4.2, 0.45, 2.6),
    canopyStripe: new THREE.BoxGeometry(0.55, 0.47, 2.64),
    canopyPole: new THREE.CylinderGeometry(0.08, 0.08, 2.4, 6),
    pitcherGlass: new THREE.CylinderGeometry(0.55, 0.46, 1.35, 12, 1, true),
    pitcherBeer: new THREE.CylinderGeometry(0.49, 0.42, 1.05, 12),
    pitcherFoam: new THREE.CylinderGeometry(0.54, 0.51, 0.32, 12),
    currentRing: new THREE.TorusGeometry(1.45, 0.14, 8, 20),
    particle: new THREE.SphereGeometry(0.18, 6, 6),
    wave: new THREE.RingGeometry(0.5, 0.9, 20),
    recordPole: new THREE.CylinderGeometry(0.08, 0.08, 4.2, 8),
    recordPennant: new THREE.BoxGeometry(1.7, 0.72, 0.08),
    markerPost: new THREE.BoxGeometry(0.18, 2.2, 0.18)
  };

  const mats = {
    skinMat, marcelMat, beardMat, shortsMat, pantsMat, woodMat, signMat,
    roofGreenMat, roofWineMat, canopyRedMat, poleMat, flagPoleMat, shirtPalette,
    pitcherGlass: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.45, roughness: 0.15, metalness: 0.1 }),
    pitcherBeer: new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.25, metalness: 0.1 }),
    pitcherFoam: new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.85 }),
    currentRing: new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.65, transparent: true, opacity: 0.85 }),
    particleGold: new THREE.MeshBasicMaterial({ color: 0xfde047 }),
    particleFoam: new THREE.MeshBasicMaterial({ color: 0xf8fafc }),
    particleBlue: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    particleGrass: new THREE.MeshBasicMaterial({ color: 0x65a30d }),
    recordPole: new THREE.MeshStandardMaterial({ color: 0xfaf8f3, roughness: 0.6 }),
    recordPennant: new THREE.MeshStandardMaterial({ color: 0xd9820b, roughness: 0.5 })
  };

  return { geos, mats };
}

function buildThrowerMesh(assets) {
  const { geos, mats } = assets;
  const group = new THREE.Group();

  const torso = new THREE.Mesh(geos.torso, mats.marcelMat);
  torso.position.y = 1.25;
  const strapL = new THREE.Mesh(geos.strap, mats.marcelMat);
  strapL.position.set(-0.22, 1.82, 0);
  const strapR = new THREE.Mesh(geos.strap, mats.marcelMat);
  strapR.position.set(0.22, 1.82, 0);

  const head = new THREE.Mesh(geos.head, mats.skinMat);
  head.position.y = 2.15;
  const beard = new THREE.Mesh(geos.beard, mats.beardMat);
  beard.rotation.x = Math.PI;
  beard.position.set(0.11, 1.93, 0);

  const legL = new THREE.Mesh(geos.leg, mats.skinMat);
  legL.position.set(-0.18, 0.42, 0);
  const legR = new THREE.Mesh(geos.leg, mats.skinMat);
  legR.position.set(0.18, 0.42, 0);
  const shorts = new THREE.Mesh(geos.shorts, mats.shortsMat);
  shorts.position.y = 0.72;

  const armPivot = new THREE.Group();
  armPivot.position.set(0.25, 1.62, 0.24);
  const arm = new THREE.Mesh(geos.arm, mats.skinMat);
  arm.position.set(0.45, 0, 0);
  armPivot.add(arm);

  group.add(torso, strapL, strapR, head, beard, legL, legR, shorts, armPivot);
  return { group, armPivot };
}

function buildKegMesh(assets) {
  const { mats } = assets;
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.75, roughness: 0.28 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.6 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9820b, metalness: 0.45, roughness: 0.35 });

  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.8, 20), bodyMat);
  cyl.rotation.z = Math.PI / 2;
  group.add(cyl);

  for (const offset of [-0.55, 0.55]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.16, 20), bandMat);
    band.rotation.z = Math.PI / 2;
    band.position.x = offset;
    group.add(band);
  }

  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.67, 0.67, 0.32, 20), goldMat);
  stripe.rotation.z = Math.PI / 2;
  group.add(stripe);

  return { group, disposables: [cyl.geometry, bodyMat, bandMat, goldMat] };
}

function buildSideBuvetteMesh(assets, variant = 0) {
  const { geos, mats } = assets;
  const group = new THREE.Group();
  const base = new THREE.Mesh(geos.buvetteBase, mats.marcelMat);
  base.position.y = 1.3;
  const counter = new THREE.Mesh(geos.buvetteCounter, mats.woodMat);
  counter.position.y = 1.25;
  const roof = new THREE.Mesh(geos.buvetteRoof, variant % 2 === 0 ? mats.roofGreenMat : mats.roofWineMat);
  roof.position.y = 2.95;
  const sign = new THREE.Mesh(geos.buvetteSign, mats.signMat);
  sign.position.set(0, 3.55, 1.9);
  group.add(base, counter, roof, sign);
  return group;
}

function buildCanopyMesh(assets) {
  const { geos, mats } = assets;
  const group = new THREE.Group();
  const roof = new THREE.Mesh(geos.canopyRoof, mats.canopyRedMat);
  roof.position.y = 2.4;
  group.add(roof);

  for (const x of [-1.2, 0, 1.2]) {
    const stripe = new THREE.Mesh(geos.canopyStripe, mats.marcelMat);
    stripe.position.set(x, 2.4, 0);
    group.add(stripe);
  }
  for (const x of [-1.85, 1.85]) {
    for (const z of [-1.1, 1.1]) {
      const pole = new THREE.Mesh(geos.canopyPole, mats.poleMat);
      pole.position.set(x, 1.2, z);
      group.add(pole);
    }
  }
  return group;
}

function buildBeerPitcherMesh(assets) {
  const { geos, mats } = assets;
  const group = new THREE.Group();
  const glass = new THREE.Mesh(geos.pitcherGlass, mats.pitcherGlass);
  const beer = new THREE.Mesh(geos.pitcherBeer, mats.pitcherBeer);
  beer.position.y = -0.1;
  const foam = new THREE.Mesh(geos.pitcherFoam, mats.pitcherFoam);
  foam.position.y = 0.52;
  group.add(beer, foam, glass);
  return group;
}

function buildPersonMesh(assets, shirtMat, hasFlag = false) {
  const { geos, mats } = assets;
  const group = new THREE.Group();
  const torso = new THREE.Mesh(geos.personTorso, shirtMat);
  torso.position.y = 1.05;
  const head = new THREE.Mesh(geos.personHead, mats.skinMat);
  head.position.y = 1.72;
  const legL = new THREE.Mesh(geos.personLeg, mats.pantsMat);
  legL.position.set(-0.14, 0.35, 0);
  const legR = new THREE.Mesh(geos.personLeg, mats.pantsMat);
  legR.position.set(0.14, 0.35, 0);
  group.add(torso, head, legL, legR);

  if (hasFlag) {
    const pole = new THREE.Mesh(geos.flagPole, mats.flagPoleMat);
    pole.position.set(0.38, 1.6, 0);
    const flag = new THREE.Mesh(geos.flagCloth, mats.signMat);
    flag.position.set(0.76, 2.15, 0);
    group.add(pole, flag);
  }
  return { group, legL, legR };
}

function computeTargetCamera(state, camera) {
  const isPreLaunch = state.phase === 'angle' || state.phase === 'power';
  const vFov = (camera.fov * Math.PI) / 180;
  const tanHalfV = Math.tan(vFov / 2);
  const tanHalfH = tanHalfV * Math.max(0.65, camera.aspect || 1.5);

  const spanY = isPreLaunch ? 13.5 : Math.max(14, state.y * 1.4 + 8);
  const spanX = isPreLaunch ? 24 : Math.max(25, Math.min(48, Math.hypot(state.vx, state.vy) * 1.15 + 19));

  const rawZ = Math.max(spanY / (2 * tanHalfV), spanX / (2 * tanHalfH)) - state.impactKick * 2.2;
  const targetZ = Math.min(72, Math.max(23, rawZ));

  const camX = isPreLaunch ? 2.5 : state.x - 1.5;
  const camY = isPreLaunch ? 6.8 : Math.max(5.2, state.y * 0.52 + 4.4);
  const lookX = isPreLaunch ? 4.8 : state.x + Math.min(11, Math.max(4, state.vx * 0.24));
  const lookY = isPreLaunch ? 3.4 : Math.max(2.2, Math.min(18, state.y * 0.55 + 1.1));

  return {
    pos: new THREE.Vector3(camX, camY, targetZ),
    look: new THREE.Vector3(lookX, lookY, 0)
  };
}

function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

function createRuntime(apiUrl, escapeHtml) {
  const modal = ensureModalDom();
  const stage = modal.querySelector('#futStage');
  const altBadge = modal.querySelector('#futAltBadge');
  const toastEl = modal.querySelector('#futToast');
  const finishPanel = modal.querySelector('#futFinishPanel');
  const scoreForm = modal.querySelector('#futScoreForm');
  const pseudoInput = modal.querySelector('#futPseudoInput');
  const submitBtn = modal.querySelector('#futSubmitBtn');
  const statusEl = modal.querySelector('#futScoreStatus');
  const leaderboardBody = modal.querySelector('#futLeaderboardBody');
  const primaryBtn = modal.querySelector('#futPrimaryBtn');
  const hintEl = modal.querySelector('#futActionHint');
  const hudDist = modal.querySelector('#futHudDist');
  const hudBest = modal.querySelector('#futHudBest');
  const hudScore = modal.querySelector('#futHudScore');
  const hudBoost = modal.querySelector('#futHudBoost');
  const hudGauge = modal.querySelector('#futHudGauge');

  const assets = createSharedAssets();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x28566b);
  scene.fog = new THREE.Fog(0x28566b, 65, 235);

  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 380);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  stage.appendChild(renderer.domElement);

  const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e4d2b, 1.05);
  const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.55);
  dirLight.position.set(14, 28, 18);
  scene.add(hemi, dirLight);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1800, 150),
    new THREE.MeshStandardMaterial({ color: 0x245932, roughness: 0.92 })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const trackMat = new THREE.MeshStandardMaterial({ color: 0x7c857e, roughness: 0.95 });
  const trackBack = new THREE.Mesh(new THREE.PlaneGeometry(1800, 7), trackMat);
  trackBack.rotation.x = -Math.PI / 2;
  trackBack.position.set(0, 0.01, -9.5);
  const trackFront = trackBack.clone();
  trackFront.position.z = 9.5;
  scene.add(trackBack, trackFront);

  const touchLine = new THREE.Mesh(
    new THREE.PlaneGeometry(1800, 0.35),
    new THREE.MeshBasicMaterial({ color: 0xf4f1ea })
  );
  touchLine.rotation.x = -Math.PI / 2;
  touchLine.position.set(0, 0.03, 0);
  scene.add(touchLine);

  const thrower = buildThrowerMesh(assets);
  thrower.group.position.set(-2.2, 0, 0);
  scene.add(thrower.group);

  const kegBuilt = buildKegMesh(assets);
  const kegMesh = kegBuilt.group;
  scene.add(kegMesh);

  const recordFlag = new THREE.Group();
  const recordPole = new THREE.Mesh(assets.geos.recordPole, assets.mats.recordPole);
  recordPole.position.y = 2.1;
  const recordPennant = new THREE.Mesh(assets.geos.recordPennant, assets.mats.recordPennant);
  recordPennant.position.set(0.9, 3.7, 0);
  recordFlag.add(recordPole, recordPennant);
  scene.add(recordFlag);

  const aimCount = 36;
  const aimPositions = new Float32Array(aimCount * 3);
  const aimGeo = new THREE.BufferGeometry();
  aimGeo.setAttribute('position', new THREE.BufferAttribute(aimPositions, 3));
  const aimMat = new THREE.PointsMaterial({ color: 0xfde047, size: 0.48, transparent: true, opacity: 0.95 });
  const aimPoints = new THREE.Points(aimGeo, aimMat);
  scene.add(aimPoints);

  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const state = {
    phase: 'angle', angleDeg: 38, angleDir: 1, power: 0.55, powerDir: 1,
    boostsLeft: 3, x: 0, y: 1.65, vx: 0, vy: 0, rotZ: 0, vRotZ: 0,
    maxDistM: 0, bestDistM: 0, pichets: 0, tonnelles: 0, currentsHit: 0, combo: 1,
    stopTimer: 0, impactKick: 0, throwAnim: 0, animClock: 0,
    camPos: new THREE.Vector3(2.5, 6.8, 34), camLook: new THREE.Vector3(4.8, 3.4, 0),
    objects: [], sceneryChunks: [], crowd: [], runners: [], particles: [], waves: [],
    nextSpawnX: 18, nextSceneryX: -35, nextMarkerM: 50
  };

  let rafId = null;
  let lastTime = 0;
  let toastTimer = null;
  let scoreSubmitted = false;
  let lastRunStats = null;
  let highlightedId = null;
  let lastPointerTs = 0;

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 950);
  }

  function resizeRenderer() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (w <= 0 || h <= 0) return false;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    return true;
  }

  const resizeObserver = new ResizeObserver(() => {
    if (modal.classList.contains('open')) resizeRenderer();
  });
  resizeObserver.observe(stage);

  function clearWorldObjects() {
    while (worldGroup.children.length > 0) worldGroup.remove(worldGroup.children[0]);
    state.objects = [];
    state.sceneryChunks = [];
    state.crowd = [];
    state.runners = [];
    state.particles = [];
    state.waves = [];
  }

  function pruneBehind(minX) {
    while (state.sceneryChunks.length > 0 && state.sceneryChunks[0].x < minX) {
      const chunk = state.sceneryChunks.shift();
      worldGroup.remove(chunk.group);
    }
    state.crowd = state.crowd.filter((c) => c.mesh.position.x >= minX);
    state.objects = state.objects.filter((obj) => {
      if (obj.x < minX) {
        worldGroup.remove(obj.mesh);
        return false;
      }
      return true;
    });
  }

  function syncRecordFlag() {
    const x = state.bestDistM * (PX_PER_METER * 0.28);
    recordFlag.visible = state.bestDistM > 0;
    recordFlag.position.set(x, 0, -3.5);
  }

  function pickParticleMat(color) {
    if (color === 0xf8fafc) return assets.mats.particleFoam;
    if (color === 0x38bdf8) return assets.mats.particleBlue;
    if (color === 0x65a30d) return assets.mats.particleGrass;
    return assets.mats.particleGold;
  }

  function spawnBurst(x, y, color, count = 12) {
    const mat = pickParticleMat(color);
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(assets.geos.particle, mat);
      mesh.position.set(x, y, (Math.random() - 0.5) * 1.4);
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 7.5;
      worldGroup.add(mesh);
      state.particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: Math.abs(Math.sin(a)) * spd + 1.5,
        vz: (Math.random() - 0.5) * 3,
        life: 0.45 + Math.random() * 0.25
      });
    }
  }

  function spawnWave(x, y, color) {
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
    const mesh = new THREE.Mesh(assets.geos.wave, mat);
    mesh.position.set(x, y, 0);
    worldGroup.add(mesh);
    state.waves.push({ mesh, life: 0.35 });
    state.impactKick = Math.min(1, state.impactKick + 0.42);
  }

  function generateSceneryUpTo(targetX) {
    const palette = assets.mats.shirtPalette;
    while (state.nextSceneryX < targetX) {
      const x = state.nextSceneryX;
      const idx = Math.floor(Math.abs(x) / 22);
      const chunk = new THREE.Group();

      const backBuv = buildSideBuvetteMesh(assets, idx);
      backBuv.position.set(x, 0, -17.5);
      chunk.add(backBuv);

      if (idx % 2 === 0) {
        const frontBuv = buildSideBuvetteMesh(assets, idx + 1);
        frontBuv.position.set(x + 9, 0, 17.5);
        frontBuv.rotation.y = Math.PI;
        chunk.add(frontBuv);
      }

      for (let row = 0; row < 3; row++) {
        for (let k = -2; k <= 2; k++) {
          const mat = palette[(idx + row + k + 12) % palette.length];
          const person = buildPersonMesh(assets, mat, row === 2 && k === 0);
          person.group.position.set(x + k * 2.2, row * 0.45, -12.5 - row * 1.4);
          chunk.add(person.group);
          state.crowd.push({ mesh: person.group, phase: (x + k * 3 + row) * 0.65, baseY: row * 0.45 });
        }
      }

      while (state.nextMarkerM * (PX_PER_METER * 0.28) <= x + 11) {
        const mx = state.nextMarkerM * (PX_PER_METER * 0.28);
        const post = new THREE.Mesh(assets.geos.markerPost, assets.mats.recordPole);
        post.position.set(mx, 1.1, -5.2);
        chunk.add(post);
        state.nextMarkerM += 50;
      }

      worldGroup.add(chunk);
      state.sceneryChunks.push({ x, group: chunk });
      state.nextSceneryX += 22;
    }
  }

  function initRunners() {
    const palette = assets.mats.shirtPalette;
    for (let i = 0; i < 5; i++) {
      const runner = buildPersonMesh(assets, palette[i % palette.length], i === 0);
      const z = (i % 2 === 0 ? -1 : 1) * (4.2 + (i % 3) * 1.4);
      runner.group.position.set(-4 - i * 2.8, 0, z);
      worldGroup.add(runner.group);
      state.runners.push({ ...runner, offsetX: -4 - i * 2.8, speedFactor: 0.75 + i * 0.08, phase: i * 1.3 });
    }
  }

  function generateObjectsUpTo(targetX) {
    while (state.nextSpawnX < targetX) {
      const x = state.nextSpawnX;
      const r = Math.random();
      if (r < 0.26) {
        const mesh = buildCanopyMesh(assets);
        mesh.position.set(x, 0, 0);
        worldGroup.add(mesh);
        state.objects.push({ type: 'tonnelle', x, y: 2.4, mesh, cooldown: 0, bounce: 0 });
      } else if (r < 0.56) {
        const mesh = buildBeerPitcherMesh(assets);
        const y = 2.8 + Math.random() * 6.5;
        mesh.position.set(x, y, 0);
        worldGroup.add(mesh);
        state.objects.push({ type: 'pichet', x, y, mesh, taken: false });
      } else {
        const mesh = new THREE.Mesh(assets.geos.currentRing, assets.mats.currentRing);
        const y = 3.5 + Math.random() * 7.5;
        mesh.position.set(x, y, 0);
        worldGroup.add(mesh);
        state.objects.push({ type: 'courant', x, y, mesh, cooldown: 0 });
      }
      state.nextSpawnX += 11 + Math.random() * 8;
    }
  }

  function updateAimCurve() {
    const visible = state.phase === 'angle' || state.phase === 'power';
    aimPoints.visible = visible;
    if (!visible) return;
    aimMat.color.setHSL(0.15 - state.power * 0.14, 0.95, 0.55);

    const rad = (state.angleDeg * Math.PI) / 180;
    const speed = 13 + state.power * 20;
    let vx = Math.cos(rad) * speed;
    let vy = Math.sin(rad) * speed;
    let x = state.x;
    let y = state.y;
    const dt = 0.055;
    for (let i = 0; i < aimCount; i++) {
      aimPositions[i * 3] = x;
      aimPositions[i * 3 + 1] = Math.max(0.2, y);
      aimPositions[i * 3 + 2] = 0;
      vy -= GRAVITY * dt;
      vx *= 0.992;
      x += vx * dt;
      y += vy * dt;
    }
    aimGeo.attributes.position.needsUpdate = true;
  }

  function updateHud() {
    const distM = Math.max(0, Math.round(state.maxDistM));
    const bestM = Math.max(distM, Math.round(state.bestDistM));
    const score = distM + (state.pichets * 25 + state.tonnelles * 15 + state.currentsHit * 20) * state.combo;
    hudDist.textContent = `${distM} m`;
    hudBest.textContent = `${bestM} m`;
    hudScore.textContent = String(score);
    hudBoost.textContent = `${state.boostsLeft}/3`;
    hudGauge.textContent = state.phase === 'power'
      ? `${Math.round(state.power * 100)}%`
      : `${Math.round(state.angleDeg)}°`;
  }

  function resetGame() {
    resizeRenderer();
    clearWorldObjects();
    let savedBest = 0;
    try { savedBest = Number(localStorage.getItem(BEST_DIST_KEY) || 0) || 0; } catch (_) {}

    Object.assign(state, {
      phase: 'angle', angleDeg: 38, angleDir: 1, power: 0.55, powerDir: 1,
      boostsLeft: 3, x: 0, y: 1.65, vx: 0, vy: 0, rotZ: 0, vRotZ: 0,
      maxDistM: 0, bestDistM: savedBest, pichets: 0, tonnelles: 0, currentsHit: 0, combo: 1,
      stopTimer: 0, impactKick: 0, throwAnim: 0, nextSpawnX: 18, nextSceneryX: -35, nextMarkerM: 50
    });

    thrower.group.visible = true;
    thrower.group.position.set(-2.2, 0, 0);
    thrower.armPivot.rotation.z = 0.6;
    kegMesh.visible = true;
    kegMesh.position.set(state.x, state.y, 0);
    kegMesh.rotation.z = 0;

    generateSceneryUpTo(180);
    initRunners();
    generateObjectsUpTo(140);
    syncRecordFlag();

    const initialCam = computeTargetCamera(state, camera);
    state.camPos.copy(initialCam.pos);
    state.camLook.copy(initialCam.look);
    camera.position.copy(state.camPos);
    camera.lookAt(state.camLook);

    scoreSubmitted = false;
    lastRunStats = null;
    submitBtn.disabled = false;
    statusEl.textContent = '';
    finishPanel.style.display = 'none';
    primaryBtn.disabled = false;
    primaryBtn.textContent = 'Fixer l’angle';
    hintEl.textContent = 'Clic / Tap / Espace pour fixer l’angle';
    updateAimCurve();
    updateHud();
    if (resizeRenderer()) renderer.render(scene, camera);
  }

  function endRun() {
    state.phase = 'ended';
    primaryBtn.disabled = true;
    primaryBtn.textContent = 'Lancer terminé';
    hintEl.textContent = 'Entre ton pseudo pour enregistrer ce lancer';
    const distanceM = Math.max(0, Math.round(state.maxDistM));
    if (distanceM > state.bestDistM) {
      state.bestDistM = distanceM;
      try { localStorage.setItem(BEST_DIST_KEY, String(distanceM)); } catch (_) {}
      syncRecordFlag();
    }
    const score = distanceM + (state.pichets * 25 + state.tonnelles * 15 + state.currentsHit * 20) * state.combo;
    const grade = computeGrade(score);
    lastRunStats = { distanceM, pichets: state.pichets, tonnelles: state.tonnelles, score, grade };
    modal.querySelector('#futGradeLabel').textContent = grade;
    modal.querySelector('#futBreakdownLabel').textContent = `${distanceM} m · ${state.pichets} pichets · ${state.tonnelles} tonnelles · x${state.combo}`;
    modal.querySelector('#futFinalScore').textContent = `${score} pts`;
    finishPanel.style.display = 'block';
    updateHud();
  }

  function handlePrimaryAction() {
    if (state.phase === 'angle') {
      state.phase = 'power';
      primaryBtn.textContent = 'Lancer le fût !';
      hintEl.textContent = 'Clic / Tap / Espace pour lancer';
      updateAimCurve();
      updateHud();
      return;
    }
    if (state.phase === 'power') {
      const rad = (state.angleDeg * Math.PI) / 180;
      const speed = 13 + state.power * 20;
      state.vx = Math.cos(rad) * speed;
      state.vy = Math.sin(rad) * speed;
      state.vRotZ = -(4 + state.power * 6);
      state.throwAnim = 1;
      state.phase = 'flight';
      aimPoints.visible = false;
      primaryBtn.textContent = 'Coup de pression (mousse)';
      hintEl.textContent = 'En vol : Clic / Tap / Espace pour un coup de mousse';
      spawnBurst(state.x, state.y, 0xfefce8, 16);
      spawnWave(state.x, state.y, 0xfde047);
      updateHud();
      return;
    }
    if (state.phase === 'flight' && state.boostsLeft > 0) {
      state.boostsLeft -= 1;
      state.vy = Math.max(state.vy, 2.5) + 8.5;
      state.vx *= 1.07;
      state.vRotZ -= 3.2;
      spawnBurst(state.x, state.y, 0xf8fafc, 16);
      spawnWave(state.x, state.y, 0xf8fafc);
      showToast('💨 Coup de mousse !');
      updateHud();
    }
  }

  function updateGame(dt) {
    state.animClock += dt;

    if (state.phase === 'angle') {
      state.angleDeg += state.angleDir * 68 * dt;
      if (state.angleDeg >= 72) { state.angleDeg = 72; state.angleDir = -1; }
      if (state.angleDeg <= 16) { state.angleDeg = 16; state.angleDir = 1; }
      thrower.armPivot.rotation.z = (state.angleDeg * Math.PI) / 180;
      updateAimCurve();
    } else if (state.phase === 'power') {
      state.power += state.powerDir * 1.15 * dt;
      if (state.power >= 1) { state.power = 1; state.powerDir = -1; }
      if (state.power <= 0.1) { state.power = 0.1; state.powerDir = 1; }
      updateAimCurve();
    } else if (state.phase === 'flight') {
      state.vy -= GRAVITY * dt;
      state.vx *= Math.pow(0.985, dt);
      state.x += state.vx * dt;
      state.y += state.vy * dt;
      state.rotZ += state.vRotZ * dt;

      const distM = Math.max(0, state.x / (PX_PER_METER * 0.28));
      if (distM > state.maxDistM) state.maxDistM = distM;
      generateSceneryUpTo(state.x + 160);
      generateObjectsUpTo(state.x + 110);
      pruneBehind(state.x - 85);

      for (const obj of state.objects) {
        if (obj.cooldown > 0) obj.cooldown -= dt;
        if (obj.type === 'tonnelle') {
          if (obj.bounce > 0) {
            obj.bounce = Math.max(0, obj.bounce - dt * 3.5);
            obj.mesh.scale.y = 1 + obj.bounce * 0.22;
          }
          if (obj.cooldown <= 0 && Math.abs(state.x - obj.x) < 2.2 && state.y <= 3.1 && state.y >= 1.8 && state.vy < 0) {
            state.vy = Math.max(10, Math.abs(state.vy) * 0.92);
            state.vx *= 1.14;
            state.vRotZ -= 5;
            state.tonnelles += 1;
            state.combo = Math.min(5, state.combo + 1);
            obj.cooldown = 0.5;
            obj.bounce = 1;
            spawnBurst(state.x, obj.y, 0xfde047, 14);
            spawnWave(state.x, obj.y, 0xf5b700);
            showToast(`🎪 Tonnelle x${state.combo}`);
          }
        } else if (obj.type === 'pichet' && !obj.taken) {
          obj.mesh.rotation.y += dt * 2.2;
          const dx = state.x - obj.x;
          const dy = state.y - obj.y;
          if (dx * dx + dy * dy < 3.4) {
            obj.taken = true;
            obj.mesh.visible = false;
            state.vy = Math.max(state.vy, 3) + 7.5;
            state.vx *= 1.09;
            state.pichets += 1;
            state.combo = Math.min(5, state.combo + 1);
            state.maxDistM += 25;
            spawnBurst(obj.x, obj.y, 0xfde047, 16);
            spawnWave(obj.x, obj.y, 0xeab308);
            showToast(`🍺 Pichet x${state.combo}`);
          }
        } else if (obj.type === 'courant') {
          obj.mesh.rotation.z += dt * 1.4;
          const dx = state.x - obj.x;
          const dy = state.y - obj.y;
          if (obj.cooldown <= 0 && dx * dx + dy * dy < 4.5) {
            obj.cooldown = 0.9;
            state.vy += 9.5;
            state.vx *= 1.12;
            state.currentsHit += 1;
            state.combo = Math.min(5, state.combo + 1);
            spawnBurst(obj.x, obj.y, 0x38bdf8, 16);
            spawnWave(obj.x, obj.y, 0x38bdf8);
            showToast(`⚡ Courant x${state.combo}`);
          }
        }
      }

      if (state.y <= 0.7) {
        state.y = 0.7;
        if (Math.abs(state.vy) > 3.6) {
          state.vy = -state.vy * 0.44;
          state.vx *= 0.78;
          state.vRotZ = -state.vx * 0.35;
          state.combo = 1;
          spawnBurst(state.x, 0.4, 0x65a30d, 10);
          spawnWave(state.x, 0.2, 0x65a30d);
        } else {
          state.vy = 0;
          state.vx *= Math.pow(0.25, dt);
          state.vRotZ = -state.vx * 0.3;
          if (Math.abs(state.vx) < 0.45) {
            state.stopTimer += dt;
            if (state.stopTimer >= 0.55) endRun();
          }
        }
      }
      updateHud();
    }

    if (state.throwAnim > 0) {
      state.throwAnim = Math.max(0, state.throwAnim - dt * 2.8);
      thrower.armPivot.rotation.z = (state.angleDeg * Math.PI) / 180 + (1 - state.throwAnim) * 0.9;
    }

    for (const c of state.crowd) {
      c.mesh.position.y = c.baseY + Math.max(0, Math.sin(state.animClock * 5 + c.phase)) * 0.25;
    }

    const chaseSpeed = state.phase === 'flight' ? Math.max(6, state.vx * 0.78) : 0;
    for (const r of state.runners) {
      const targetX = state.x + r.offsetX * r.speedFactor;
      if (state.phase === 'flight') {
        r.mesh.position.x += (targetX - r.mesh.position.x) * Math.min(1, dt * 2.5) + chaseSpeed * dt * 0.15;
        const stride = Math.sin(state.animClock * 13 + r.phase) * 0.55;
        r.legL.rotation.x = stride;
        r.legR.rotation.x = -stride;
        r.mesh.position.y = Math.abs(stride) * 0.18;
      } else {
        r.legL.rotation.x = 0;
        r.legR.rotation.x = 0;
        r.mesh.position.y = 0;
      }
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      p.vy -= GRAVITY * 0.6 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.life <= 0) {
        worldGroup.remove(p.mesh);
        state.particles.splice(i, 1);
      }
    }

    for (let i = state.waves.length - 1; i >= 0; i--) {
      const w = state.waves[i];
      w.life -= dt;
      const scale = 1 + (0.35 - w.life) * 8;
      w.mesh.scale.set(scale, scale, 1);
      w.mesh.material.opacity = Math.max(0, w.life * 2.4);
      if (w.life <= 0) {
        worldGroup.remove(w.mesh);
        w.mesh.material.dispose();
        state.waves.splice(i, 1);
      }
    }

    state.impactKick = Math.max(0, state.impactKick - dt * 2.2);
    const camTarget = computeTargetCamera(state, camera);
    state.camPos.lerp(camTarget.pos, Math.min(1, dt * 6.5));
    state.camLook.lerp(camTarget.look, Math.min(1, dt * 8.0));

    if (state.y > 18) {
      altBadge.style.display = 'block';
      altBadge.textContent = `ALT ${Math.round(state.y * 1.4)} m`;
    } else {
      altBadge.style.display = 'none';
    }

    kegMesh.position.set(state.x, state.y, 0);
    kegMesh.rotation.z = state.rotZ;
    ground.position.x = state.x;
    trackBack.position.x = state.x;
    trackFront.position.x = state.x;
    touchLine.position.x = state.x;
    dirLight.position.set(state.x + 14, 28, 18);
    dirLight.target.position.set(state.x, 0, 0);
    dirLight.target.updateMatrixWorld();

    camera.position.copy(state.camPos);
    camera.lookAt(state.camLook);
  }

  function renderLeaderboard(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      leaderboardBody.innerHTML = '<tr><td colspan="5" style="padding:8px;color:var(--ink-soft);">Aucun score pour le moment.</td></tr>';
      return;
    }
    leaderboardBody.innerHTML = rows.map((row, idx) => `
      <tr style="${highlightedId && row.id === highlightedId ? 'background:var(--amber-soft);font-weight:700;' : ''}">
        <td>${idx + 1}</td>
        <td>${escapeHtml(row.pseudo || 'Anonyme')}</td>
        <td>${Number(row.score) || 0}</td>
        <td>${Number(row.distance_m) || 0} m</td>
        <td>${escapeHtml(row.grade || '')}</td>
      </tr>
    `).join('');
  }

  async function fetchLeaderboard() {
    try {
      const cached = JSON.parse(localStorage.getItem(TOP_CACHE_KEY) || '[]');
      renderLeaderboard(cached);
    } catch (_) {}
    if (!apiUrl || apiUrl.startsWith('COLLEZ_ICI')) return;
    try {
      const res = await fetchWithTimeout(`${apiUrl}?action=top_fut&limit=10`);
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.top)) {
        localStorage.setItem(TOP_CACHE_KEY, JSON.stringify(data.top));
        renderLeaderboard(data.top);
      }
    } catch (_) {}
  }

  function loop(ts) {
    if (!modal.classList.contains('open')) {
      rafId = null;
      return;
    }
    if (!lastTime) lastTime = ts;
    const dt = Math.min(0.05, (ts - lastTime) / 1000);
    lastTime = ts;
    updateGame(dt);
    if (resizeRenderer()) renderer.render(scene, camera);
    rafId = requestAnimationFrame(loop);
  }

  function onKeyDown(e) {
    if (!modal.classList.contains('open')) return;
    if (e.key === 'Escape') {
      closeFutModal();
    } else if (e.code === 'Space' && document.activeElement !== pseudoInput && state.phase !== 'ended') {
      e.preventDefault();
      handlePrimaryAction();
    }
  }

  modal.querySelector('#futCloseBtn').addEventListener('click', closeFutModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeFutModal(); });
  modal.querySelector('#futResetBtn').addEventListener('click', resetGame);
  modal.querySelector('#futRefreshTopBtn').addEventListener('click', fetchLeaderboard);
  primaryBtn.addEventListener('click', (e) => {
    e.preventDefault();
    handlePrimaryAction();
  });
  stage.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    lastPointerTs = performance.now();
    handlePrimaryAction();
  }, { passive: false });
  stage.addEventListener('click', (e) => {
    if (performance.now() - lastPointerTs < 300) return;
    e.preventDefault();
    handlePrimaryAction();
  });

  scoreForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!lastRunStats || scoreSubmitted) return;
    const pseudo = (pseudoInput.value || 'Anonyme').trim().slice(0, 18) || 'Anonyme';
    try { localStorage.setItem(PSEUDO_KEY, pseudo); } catch (_) {}
    if (!apiUrl || apiUrl.startsWith('COLLEZ_ICI')) {
      statusEl.textContent = 'API_URL non configurée : score non envoyé au Sheet.';
      return;
    }
    submitBtn.disabled = true;
    statusEl.textContent = 'Envoi du score dans scores_fut…';
    try {
      const res = await fetchWithTimeout(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'submit_score_fut',
          pseudo,
          distance_m: lastRunStats.distanceM,
          pichets: lastRunStats.pichets,
          tonnelles: lastRunStats.tonnelles,
          grade: lastRunStats.grade
        })
      });
      const data = await res.json();
      if (!data || !data.ok) throw new Error('Réponse invalide');
      scoreSubmitted = true;
      highlightedId = data.id || null;
      localStorage.setItem(TOP_CACHE_KEY, JSON.stringify(data.top || []));
      statusEl.textContent = data.rank ? `Enregistré ! Tu es #${data.rank} au classement.` : 'Score enregistré.';
      renderLeaderboard(data.top || []);
    } catch (_) {
      submitBtn.disabled = false;
      statusEl.textContent = 'Erreur réseau lors de l’envoi.';
    }
  });

  function open() {
    modal.classList.add('open');
    try { pseudoInput.value = localStorage.getItem(PSEUDO_KEY) || ''; } catch (_) {}
    window.addEventListener('keydown', onKeyDown);
    requestAnimationFrame(() => {
      resetGame();
      fetchLeaderboard();
      lastTime = 0;
      if (!rafId) rafId = requestAnimationFrame(loop);
    });
  }

  function close() {
    modal.classList.remove('open');
    window.removeEventListener('keydown', onKeyDown);
    clearTimeout(toastTimer);
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
  }

  return { open, close };
}

export function openFutModal({ apiUrl = '', escapeHtml = defaultEscapeHtml } = {}) {
  if (!runtime) runtime = createRuntime(apiUrl, escapeHtml);
  runtime.open();
}

export function closeFutModal() {
  if (runtime) runtime.close();
}
