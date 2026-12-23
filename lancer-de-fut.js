import * as THREE from 'https://unpkg.com/three@0.169.0/build/three.module.js';

const PSEUDO_KEY = 'fcb_fut_pseudo';
const TOP_CACHE_KEY = 'fcb_fut_top_cache';
const PX_PER_METER = 14;
const GRAVITY = 15.5;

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

function ensureModalDom() {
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
          <div class="modal-sub">Marcel &amp; barbe · Cadrage suivi · Espace / Clic · scores_fut</div>
        </div>
        <button type="button" class="btn" id="futCloseBtn" aria-label="Fermer">✕</button>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;font-family:'IBM Plex Mono',monospace;font-size:0.78rem;">
        <div class="counter-pill">Dist : <span id="futHudDist">0 m</span></div>
        <div class="counter-pill">Score : <span id="futHudScore">0</span></div>
        <div class="counter-pill">Pression : <span id="futHudBoost">3/3</span></div>
        <div class="counter-pill">Jauge : <span id="futHudGauge">38°</span></div>
      </div>

      <div id="futStage" style="position:relative;width:100%;height:380px;border:1.5px solid var(--rule);background:#16384d;overflow:hidden;touch-action:none;">
        <div id="futAltBadge" style="display:none;position:absolute;top:10px;right:10px;z-index:2;padding:4px 8px;background:rgba(20,23,21,0.82);color:#fde047;border:1px solid #fde047;font-family:'IBM Plex Mono',monospace;font-size:0.74rem;font-weight:700;"></div>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:10px;">
        <span id="futActionHint" style="font-family:'IBM Plex Mono',monospace;font-size:0.76rem;color:var(--ink-soft);">Clic / Tap / Espace pour fixer l’angle</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-pitch" id="futPrimaryBtn">Fixer l’angle</button>
          <button type="button" class="btn" id="futResetBtn">Rejouer</button>
        </div>
      </div>

      <div id="futFinishPanel" style="display:none;margin-top:12px;padding:10px;background:var(--amber-soft);border:1.5px solid var(--rule);">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-family:'IBM Plex Mono',monospace;font-size:0.82rem;font-weight:700;">
          <span id="futGradeLabel"></span>
          <span id="futBreakdownLabel"></span>
          <span id="futFinalScore"></span>
        </div>
        <form id="futScoreForm" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
          <input id="futPseudoInput" class="field-input" style="flex:1 1 180px;" maxlength="18" placeholder="Ton pseudo" required />
          <button type="submit" id="futSubmitBtn" class="btn btn-pitch">Envoyer le score</button>
        </form>
        <div id="futScoreStatus" class="modal-feedback"></div>
      </div>

      <div style="margin-top:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <strong style="font-family:'IBM Plex Mono',monospace;font-size:0.76rem;text-transform:uppercase;">Classement (scores_fut)</strong>
          <button type="button" class="btn btn-sm" id="futRefreshTopBtn">Actualiser</button>
        </div>
        <div style="overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:0.8rem;">
            <thead>
              <tr style="border-bottom:1.5px solid var(--rule);text-align:left;font-family:'IBM Plex Mono',monospace;font-size:0.72rem;">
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

function buildThrowerMesh() {
  const group = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.72 });
  const marcelMat = new THREE.MeshStandardMaterial({ color: 0xfaf8f3, roughness: 0.85 });
  const beardMat = new THREE.MeshStandardMaterial({ color: 0x3f2a1d, roughness: 0.92 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: 0x154734, roughness: 0.8 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.05, 0.44), marcelMat);
  torso.position.y = 1.25;
  group.add(torso);

  const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.25, 0.46), marcelMat);
  strapL.position.set(-0.22, 1.82, 0);
  const strapR = strapL.clone();
  strapR.position.x = 0.22;
  group.add(strapL, strapR);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.31, 14, 14), skinMat);
  head.position.y = 2.15;
  group.add(head);

  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.31, 0.42, 12), beardMat);
  beard.rotation.x = Math.PI;
  beard.position.set(0.11, 1.93, 0);
  group.add(beard);

  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.78, 0.28), skinMat);
  legL.position.set(-0.18, 0.42, 0);
  const legR = legL.clone();
  legR.position.x = 0.18;
  const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 0.46), shortsMat);
  shorts.position.y = 0.72;
  group.add(legL, legR, shorts);

  // Bras pivotant pour le lancer
  const armPivot = new THREE.Group();
  armPivot.position.set(0.25, 1.62, 0.24);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 0.24), skinMat);
  arm.position.set(0.45, 0, 0);
  armPivot.add(arm);
  group.add(armPivot);

  return { group, armPivot };
}

function buildKegMesh() {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.28 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.6 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9820b, metalness: 0.45, roughness: 0.35 });

  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.8, 22), bodyMat);
  cyl.rotation.z = Math.PI / 2;
  group.add(cyl);

  for (const offset of [-0.55, 0.55]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.16, 22), bandMat);
    band.rotation.z = Math.PI / 2;
    band.position.x = offset;
    group.add(band);
  }

  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.67, 0.67, 0.32, 22), goldMat);
  stripe.rotation.z = Math.PI / 2;
  group.add(stripe);

  return group;
}

function buildBeerPitcherMesh() {
  const group = new THREE.Group();
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc, transparent: true, opacity: 0.45, roughness: 0.1, metalness: 0.05
  });
  const beerMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.2, metalness: 0.1 });
  const foamMat = new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.85 });

  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.46, 1.35, 14, 1, true), glassMat);
  const beer = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.42, 1.05, 14), beerMat);
  beer.position.y = -0.1;
  const foam = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.51, 0.32, 14), foamMat);
  foam.position.y = 0.52;

  group.add(beer, foam, glass);
  return group;
}

function buildCanopyMesh() {
  const group = new THREE.Group();
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9e2a2b, roughness: 0.65 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xfaf8f3, roughness: 0.7 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.4 });

  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.45, 2.6), roofMat);
  roof.position.y = 2.4;
  group.add(roof);

  for (const x of [-1.2, 0, 1.2]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.47, 2.64), trimMat);
    stripe.position.set(x, 2.4, 0);
    group.add(stripe);
  }

  for (const x of [-1.85, 1.85]) {
    for (const z of [-1.1, 1.1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 6), poleMat);
      pole.position.set(x, 1.2, z);
      group.add(pole);
    }
  }
  return group;
}

function buildSideBuvetteMesh(variant = 0) {
  const group = new THREE.Group();
  const counterMat = new THREE.MeshStandardMaterial({ color: 0x854d27, roughness: 0.8 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xfaf8f3, roughness: 0.75 });
  const roofMat = new THREE.MeshStandardMaterial({ color: variant % 2 === 0 ? 0x154734 : 0x6b1d2f, roughness: 0.6 });
  const signMat = new THREE.MeshStandardMaterial({ color: 0xd9820b, roughness: 0.4 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.6, 3.6), wallMat);
  base.position.y = 1.3;
  const counter = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.3, 4.1), counterMat);
  counter.position.y = 1.25;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.55, 4.4), roofMat);
  roof.position.y = 2.95;
  const sign = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.65, 0.25), signMat);
  sign.position.set(0, 3.55, 1.9);

  group.add(base, counter, roof, sign);
  return group;
}

function buildPersonMesh(shirtColor, hasFlag = false) {
  const group = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.75 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.7 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.85, 0.34), shirtMat);
  torso.position.y = 1.05;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), skinMat);
  head.position.y = 1.72;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.65, 0.22), pantsMat);
  legL.position.set(-0.14, 0.35, 0);
  const legR = legL.clone();
  legR.position.x = 0.14;
  group.add(torso, head, legL, legR);

  if (hasFlag) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.7, 6), new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }));
    pole.position.set(0.38, 1.6, 0);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.45, 0.04), new THREE.MeshStandardMaterial({ color: 0xd9820b }));
    flag.position.set(0.76, 2.15, 0);
    group.add(pole, flag);
  }
  return { group, legL, legR };
}

function createRuntime(apiUrl, escapeHtml) {
  const modal = ensureModalDom();
  const stage = modal.querySelector('#futStage');
  const altBadge = modal.querySelector('#futAltBadge');
  const finishPanel = modal.querySelector('#futFinishPanel');
  const scoreForm = modal.querySelector('#futScoreForm');
  const pseudoInput = modal.querySelector('#futPseudoInput');
  const submitBtn = modal.querySelector('#futSubmitBtn');
  const statusEl = modal.querySelector('#futScoreStatus');
  const leaderboardBody = modal.querySelector('#futLeaderboardBody');
  const primaryBtn = modal.querySelector('#futPrimaryBtn');
  const hintEl = modal.querySelector('#futActionHint');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x28566b);
  scene.fog = new THREE.Fog(0x28566b, 55, 220);

  const camera = new THREE.PerspectiveCamera(52, Math.max(1, stage.clientWidth) / Math.max(1, stage.clientHeight), 0.1, 360);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  const enableShadows = window.innerWidth >= 900;
  renderer.shadowMap.enabled = enableShadows;
  stage.appendChild(renderer.domElement);

  const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e4d2b, 1.0);
  scene.add(hemi);
  const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.5);
  dirLight.position.set(14, 28, 18);
  dirLight.castShadow = enableShadows;
  scene.add(dirLight);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 140), new THREE.MeshStandardMaterial({ color: 0x245932, roughness: 0.92 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const trackMat = new THREE.MeshStandardMaterial({ color: 0x7c857e, roughness: 0.95 });
  const trackBack = new THREE.Mesh(new THREE.PlaneGeometry(1600, 7), trackMat);
  trackBack.rotation.x = -Math.PI / 2;
  trackBack.position.set(0, 0.01, -9.5);
  const trackFront = trackBack.clone();
  trackFront.position.z = 9.5;
  scene.add(trackBack, trackFront);

  const touchLine = new THREE.Mesh(new THREE.PlaneGeometry(1600, 0.35), new THREE.MeshBasicMaterial({ color: 0xf4f1ea }));
  touchLine.rotation.x = -Math.PI / 2;
  touchLine.position.set(0, 0.03, 0);
  scene.add(touchLine);

  const thrower = buildThrowerMesh();
  thrower.group.position.set(-2.2, 0, 0);
  scene.add(thrower.group);

  const kegMesh = buildKegMesh();
  scene.add(kegMesh);

  const aimCount = 36;
  const aimPositions = new Float32Array(aimCount * 3);
  const aimGeo = new THREE.BufferGeometry();
  aimGeo.setAttribute('position', new THREE.BufferAttribute(aimPositions, 3));
  const aimPoints = new THREE.Points(aimGeo, new THREE.PointsMaterial({ color: 0xfde047, size: 0.46, transparent: true, opacity: 0.95 }));
  scene.add(aimPoints);

  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const state = {
    phase: 'angle', angleDeg: 38, angleDir: 1, power: 0.55, powerDir: 1,
    boostsLeft: 3, x: 0, y: 1.65, vx: 0, vy: 0, rotZ: 0, vRotZ: 0,
    maxDistM: 0, pichets: 0, tonnelles: 0, currentsHit: 0,
    stopTimer: 0, slowMoTimer: 0, timeScale: 1, impactZoom: 0,
    throwAnim: 0, animClock: 0,
    camPos: new THREE.Vector3(6, 10, 34), camLook: new THREE.Vector3(12, 4, 0),
    objects: [], crowd: [], runners: [], particles: [],
    nextSpawnX: 18, nextSceneryX: -35
  };

  let rafId = null;
  let lastTime = 0;
  let scoreSubmitted = false;
  let lastRunStats = null;
  let highlightedId = null;

  function resizeRenderer() {
    const w = Math.max(1, stage.clientWidth);
    const h = Math.max(1, stage.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function clearWorldObjects() {
    while (worldGroup.children.length > 0) worldGroup.remove(worldGroup.children[0]);
    state.objects = [];
    state.crowd = [];
    state.runners = [];
    state.particles = [];
  }

  function spawnBurst(x, y, color, count = 12) {
    const geo = new THREE.SphereGeometry(0.18, 6, 6);
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, (Math.random() - 0.5) * 1.4);
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 7;
      worldGroup.add(mesh);
      state.particles.push({ mesh, vx: Math.cos(a) * spd, vy: Math.abs(Math.sin(a)) * spd + 1.5, vz: (Math.random() - 0.5) * 3, life: 0.45 + Math.random() * 0.3 });
    }
  }

  function triggerImpactSlowMo(zoomStrength = 0.12) {
    state.slowMoTimer = 0.3;
    state.timeScale = 0.3;
    state.impactZoom = Math.min(0.2, state.impactZoom + zoomStrength);
  }

  function generateSceneryUpTo(targetX) {
    const palette = [0x154734, 0x9e2a2b, 0xd9820b, 0x2563eb, 0xfaf8f3, 0x6b1d2f];
    while (state.nextSceneryX < targetX) {
      const x = state.nextSceneryX;
      const idx = Math.floor(Math.abs(x) / 22);

      const backBuv = buildSideBuvetteMesh(idx);
      backBuv.position.set(x, 0, -17.5);
      worldGroup.add(backBuv);

      if (idx % 2 === 0) {
        const frontBuv = buildSideBuvetteMesh(idx + 1);
        frontBuv.position.set(x + 9, 0, 17.5);
        frontBuv.rotation.y = Math.PI;
        worldGroup.add(frontBuv);
      }

      for (let row = 0; row < 3; row++) {
        for (let k = -2; k <= 2; k++) {
          const person = buildPersonMesh(palette[(idx + row + k + 12) % palette.length], row === 2 && k === 0);
          person.group.position.set(x + k * 2.2, row * 0.45, -12.5 - row * 1.4);
          worldGroup.add(person.group);
          state.crowd.push({ mesh: person.group, phase: (x + k * 3 + row) * 0.65, baseY: row * 0.45 });
        }
      }
      state.nextSceneryX += 22;
    }
  }

  function initRunners() {
    const colors = [0x154734, 0xd9820b, 0x9e2a2b, 0x1d4ed8, 0x0f766e];
    for (let i = 0; i < 5; i++) {
      const runner = buildPersonMesh(colors[i % colors.length], i === 0);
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
        const mesh = buildCanopyMesh();
        mesh.position.set(x, 0, 0);
        worldGroup.add(mesh);
        state.objects.push({ type: 'tonnelle', x, y: 2.4, mesh, cooldown: 0, bounce: 0 });
      } else if (r < 0.56) {
        const mesh = buildBeerPitcherMesh();
        const y = 2.8 + Math.random() * 6.5;
        mesh.position.set(x, y, 0);
        worldGroup.add(mesh);
        state.objects.push({ type: 'pichet', x, y, mesh, taken: false });
      } else {
        const mesh = new THREE.Mesh(
          new THREE.TorusGeometry(1.45, 0.14, 10, 24),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.65, transparent: true, opacity: 0.85 })
        );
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
    const score = distM + state.pichets * 25 + state.tonnelles * 15 + state.currentsHit * 20;
    modal.querySelector('#futHudDist').textContent = `${distM} m`;
    modal.querySelector('#futHudScore').textContent = String(score);
    modal.querySelector('#futHudBoost').textContent = `${state.boostsLeft}/3`;
    modal.querySelector('#futHudGauge').textContent = state.phase === 'power'
      ? `${Math.round(state.power * 100)}%`
      : `${Math.round(state.angleDeg)}°`;
  }

  function resetGame() {
    resizeRenderer();
    clearWorldObjects();
    Object.assign(state, {
      phase: 'angle', angleDeg: 38, angleDir: 1, power: 0.55, powerDir: 1,
      boostsLeft: 3, x: 0, y: 1.65, vx: 0, vy: 0, rotZ: 0, vRotZ: 0,
      maxDistM: 0, pichets: 0, tonnelles: 0, currentsHit: 0,
      stopTimer: 0, slowMoTimer: 0, timeScale: 1, impactZoom: 0,
      throwAnim: 0, nextSpawnX: 18, nextSceneryX: -35
    });
    thrower.group.position.set(-2.2, 0, 0);
    thrower.armPivot.rotation.z = 0.6;
    state.camPos.set(8, 11, 36);
    state.camLook.set(14, 5, 0);
    generateSceneryUpTo(180);
    initRunners();
    generateObjectsUpTo(140);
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
  }

  function endRun() {
    state.phase = 'ended';
    primaryBtn.disabled = true;
    primaryBtn.textContent = 'Lancer terminé';
    hintEl.textContent = 'Entre ton pseudo pour enregistrer ce lancer';
    const distanceM = Math.max(0, Math.round(state.maxDistM));
    const score = distanceM + state.pichets * 25 + state.tonnelles * 15 + state.currentsHit * 20;
    const grade = computeGrade(score);
    lastRunStats = { distanceM, pichets: state.pichets, tonnelles: state.tonnelles, score, grade };
    modal.querySelector('#futGradeLabel').textContent = grade;
    modal.querySelector('#futBreakdownLabel').textContent = `${distanceM} m · ${state.pichets} pichets · ${state.tonnelles} tonnelles`;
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
      updateHud();
      return;
    }
    if (state.phase === 'flight' && state.boostsLeft > 0) {
      state.boostsLeft -= 1;
      state.vy = Math.max(state.vy, 2.5) + 8.5;
      state.vx *= 1.07;
      state.vRotZ -= 3.2;
      spawnBurst(state.x, state.y, 0xf8fafc, 16);
      triggerImpactSlowMo(0.08);
      updateHud();
    }
  }

  function updateGame(rawDt) {
    state.animClock += rawDt;
    if (state.slowMoTimer > 0) {
      state.slowMoTimer -= rawDt;
      if (state.slowMoTimer <= 0) state.timeScale = 1;
    }
    const dt = rawDt * state.timeScale;

    if (state.phase === 'angle') {
      state.angleDeg += state.angleDir * 68 * rawDt;
      if (state.angleDeg >= 72) { state.angleDeg = 72; state.angleDir = -1; }
      if (state.angleDeg <= 16) { state.angleDeg = 16; state.angleDir = 1; }
      thrower.armPivot.rotation.z = (state.angleDeg * Math.PI) / 180;
      updateAimCurve();
    } else if (state.phase === 'power') {
      state.power += state.powerDir * 1.15 * rawDt;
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
            obj.cooldown = 0.5;
            obj.bounce = 1;
            spawnBurst(state.x, obj.y, 0xf5b700, 14);
            triggerImpactSlowMo(0.16);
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
            state.maxDistM += 25;
            spawnBurst(obj.x, obj.y, 0xeab308, 16);
            triggerImpactSlowMo(0.11);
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
            spawnBurst(obj.x, obj.y, 0x38bdf8, 16);
            triggerImpactSlowMo(0.12);
          }
        }
      }

      if (state.y <= 0.7) {
        state.y = 0.7;
        if (Math.abs(state.vy) > 3.6) {
          state.vy = -state.vy * 0.44;
          state.vx *= 0.78;
          state.vRotZ = -state.vx * 0.35;
          spawnBurst(state.x, 0.4, 0x65a30d, 10);
          triggerImpactSlowMo(0.14);
        } else {
          state.vy = 0;
          state.vx *= Math.pow(0.25, dt);
          state.vRotZ = -state.vx * 0.3;
          if (Math.abs(state.vx) < 0.45) {
            state.stopTimer += rawDt;
            if (state.stopTimer >= 0.55) endRun();
          }
        }
      }
      updateHud();
    }

    if (state.throwAnim > 0) {
      state.throwAnim = Math.max(0, state.throwAnim - rawDt * 2.8);
      thrower.armPivot.rotation.z = (state.angleDeg * Math.PI) / 180 + (1 - state.throwAnim) * 0.9;
    }

    for (const c of state.crowd) {
      c.mesh.position.y = c.baseY + Math.max(0, Math.sin(state.animClock * 5 + c.phase)) * 0.25;
    }

    const chaseSpeed = state.phase === 'flight' ? Math.max(6, state.vx * 0.78) : 0;
    for (const r of state.runners) {
      const targetX = state.x + r.offsetX * r.speedFactor;
      if (state.phase === 'flight') {
        r.mesh.position.x += (targetX - r.mesh.position.x) * Math.min(1, rawDt * 2.5) + chaseSpeed * rawDt * 0.15;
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
      p.life -= rawDt;
      p.vy -= GRAVITY * 0.6 * rawDt;
      p.mesh.position.x += p.vx * rawDt;
      p.mesh.position.y += p.vy * rawDt;
      p.mesh.position.z += p.vz * rawDt;
      if (p.life <= 0) {
        worldGroup.remove(p.mesh);
        state.particles.splice(i, 1);
      }
    }

    // Cadrage garanti : garde le fût et son altitude dans le champ FOV
    state.impactZoom = Math.max(0, state.impactZoom - rawDt * 0.45);
    const vFov = (camera.fov * Math.PI) / 180;
    const tanHalfV = Math.tan(vFov / 2);
    const isPreLaunch = state.phase === 'angle' || state.phase === 'power';
    const requiredHalfHeight = Math.max(9.5, state.y * 0.72 + (isPreLaunch ? 6.5 : 4.5));
    const minZForAltitude = requiredHalfHeight / tanHalfV;
    const speedZ = Math.min(16, Math.hypot(state.vx, state.vy) * 0.45);
    const targetZ = Math.min(115, Math.max(24, minZForAltitude + speedZ - state.impactZoom * 3.5));

    const targetCamPos = new THREE.Vector3(
      state.x + (isPreLaunch ? 7.5 : -2.5),
      Math.max(5.5, state.y * 0.58 + (isPreLaunch ? 6.2 : 4.2)),
      targetZ
    );
    const targetCamLook = new THREE.Vector3(
      state.x + (isPreLaunch ? 11.5 : 7.5),
      Math.max(1.8, state.y * 0.52 + (isPreLaunch ? 2.2 : 0.6)),
      0
    );

    state.camPos.lerp(targetCamPos, Math.min(1, rawDt * 6.5));
    state.camLook.lerp(targetCamLook, Math.min(1, rawDt * 8.0));

    // Badge d'altitude si le fût monte très haut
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
      <tr style="border-bottom:1px solid var(--rule-light);${highlightedId && row.id === highlightedId ? 'background:var(--amber-soft);font-weight:700;' : ''}">
        <td style="padding:5px 4px;">${idx + 1}</td>
        <td style="padding:5px 4px;">${escapeHtml(row.pseudo || 'Anonyme')}</td>
        <td style="padding:5px 4px;">${Number(row.score) || 0}</td>
        <td style="padding:5px 4px;">${Number(row.distance_m) || 0} m</td>
        <td style="padding:5px 4px;">${escapeHtml(row.grade || '')}</td>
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
      const res = await fetch(`${apiUrl}?action=top_fut&limit=10`);
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.top)) {
        localStorage.setItem(TOP_CACHE_KEY, JSON.stringify(data.top));
        renderLeaderboard(data.top);
      }
    } catch (_) {}
  }

  function loop(ts) {
    if (!lastTime) lastTime = ts;
    const rawDt = Math.min(0.05, (ts - lastTime) / 1000);
    lastTime = ts;
    updateGame(rawDt);
    renderer.render(scene, camera);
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
  primaryBtn.addEventListener('click', handlePrimaryAction);
  stage.addEventListener('pointerdown', (e) => { e.preventDefault(); handlePrimaryAction(); }, { passive: false });
  window.addEventListener('resize', () => { if (modal.classList.contains('open')) resizeRenderer(); });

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
      const res = await fetch(apiUrl, {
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
    resetGame();
    fetchLeaderboard();
    lastTime = 0;
    rafId = requestAnimationFrame(loop);
  }

  function close() {
    modal.classList.remove('open');
    window.removeEventListener('keydown', onKeyDown);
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
