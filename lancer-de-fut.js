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
          <div class="modal-sub">Courbe de visée · Courants de pression · Ralenti d’impact · scores_fut</div>
        </div>
        <button type="button" class="btn" id="futCloseBtn" aria-label="Fermer">✕</button>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;font-family:'IBM Plex Mono',monospace;font-size:0.78rem;">
        <div class="counter-pill">Dist : <span id="futHudDist">0 m</span></div>
        <div class="counter-pill">Score : <span id="futHudScore">0</span></div>
        <div class="counter-pill">Pression : <span id="futHudBoost">3/3</span></div>
        <div class="counter-pill">Phase : <span id="futHudPhase">Angle</span></div>
      </div>

      <div id="futStage" style="position:relative;width:100%;height:340px;border:1.5px solid var(--rule);background:#16384d;overflow:hidden;touch-action:none;"></div>

      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:10px;">
        <span id="futActionHint" style="font-family:'IBM Plex Mono',monospace;font-size:0.76rem;color:var(--ink-soft);">Tape / Clique pour fixer l’angle</span>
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

function buildKegMesh() {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.28 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.6 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9820b, metalness: 0.45, roughness: 0.35 });

  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.8, 24), bodyMat);
  cyl.rotation.z = Math.PI / 2;
  cyl.castShadow = true;
  group.add(cyl);

  for (const offset of [-0.55, 0.55]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.16, 24), bandMat);
    band.rotation.z = Math.PI / 2;
    band.position.x = offset;
    group.add(band);
  }

  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.67, 0.67, 0.32, 24), goldMat);
  stripe.rotation.z = Math.PI / 2;
  group.add(stripe);

  return group;
}

function buildBeerPitcherMesh() {
  const group = new THREE.Group();
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.45,
    roughness: 0.1,
    metalness: 0.05
  });
  const beerMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.2, metalness: 0.1 });
  const foamMat = new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.85 });

  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.46, 1.35, 16, 1, true), glassMat);
  const beer = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.42, 1.05, 16), beerMat);
  beer.position.y = -0.1;
  const foam = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.51, 0.32, 16), foamMat);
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
  roof.castShadow = true;
  group.add(roof);

  for (const x of [-1.2, 0, 1.2]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.47, 2.64), trimMat);
    stripe.position.set(x, 2.4, 0);
    group.add(stripe);
  }

  for (const x of [-1.85, 1.85]) {
    for (const z of [-1.1, 1.1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 8), poleMat);
      pole.position.set(x, 1.2, z);
      group.add(pole);
    }
  }
  return group;
}

function createRuntime(apiUrl, escapeHtml) {
  const modal = ensureModalDom();
  const stage = modal.querySelector('#futStage');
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
  scene.fog = new THREE.Fog(0x28566b, 28, 125);

  const camera = new THREE.PerspectiveCamera(48, Math.max(1, stage.clientWidth) / Math.max(1, stage.clientHeight), 0.1, 240);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.appendChild(renderer.domElement);

  const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e4d2b, 0.95);
  scene.add(hemi);
  const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.5);
  dirLight.position.set(14, 24, 16);
  dirLight.castShadow = true;
  scene.add(dirLight);

  const groundMat = new THREE.MeshStandardMaterial({ color: 0x245932, roughness: 0.92 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 90), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf4f1ea });
  const touchLine = new THREE.Mesh(new THREE.PlaneGeometry(900, 0.35), lineMat);
  touchLine.rotation.x = -Math.PI / 2;
  touchLine.position.set(0, 0.02, 0);
  scene.add(touchLine);

  const kegMesh = buildKegMesh();
  scene.add(kegMesh);

  // Courbe de visée avant tir
  const aimCount = 26;
  const aimPositions = new Float32Array(aimCount * 3);
  const aimGeo = new THREE.BufferGeometry();
  aimGeo.setAttribute('position', new THREE.BufferAttribute(aimPositions, 3));
  const aimPoints = new THREE.Points(
    aimGeo,
    new THREE.PointsMaterial({ color: 0xfde047, size: 0.36, transparent: true, opacity: 0.92 })
  );
  scene.add(aimPoints);

  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const state = {
    phase: 'angle',
    angleDeg: 38,
    angleDir: 1,
    power: 0.55,
    powerDir: 1,
    boostsLeft: 3,
    x: 0,
    y: 0.7,
    vx: 0,
    vy: 0,
    rotZ: 0,
    vRotZ: 0,
    maxDistM: 0,
    pichets: 0,
    tonnelles: 0,
    currentsHit: 0,
    stopTimer: 0,
    slowMoTimer: 0,
    timeScale: 1,
    impactZoom: 0,
    camPos: new THREE.Vector3(-4, 5, 15),
    camLook: new THREE.Vector3(3, 2, 0),
    objects: [],
    particles: [],
    nextSpawnX: 16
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
    while (worldGroup.children.length > 0) {
      worldGroup.remove(worldGroup.children[0]);
    }
    state.objects = [];
    state.particles = [];
  }

  function spawnBurst(x, y, color, count = 12) {
    const geo = new THREE.SphereGeometry(0.16, 6, 6);
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, (Math.random() - 0.5) * 1.2);
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 7;
      worldGroup.add(mesh);
      state.particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: Math.abs(Math.sin(a)) * spd + 1.5,
        vz: (Math.random() - 0.5) * 3,
        life: 0.45 + Math.random() * 0.3
      });
    }
  }

  function triggerImpactSlowMo(zoomStrength = 0.22) {
    state.slowMoTimer = 0.36;
    state.timeScale = 0.28;
    state.impactZoom = Math.min(0.35, state.impactZoom + zoomStrength);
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
        // Courant de pression (anneau ascendant)
        const ringGeo = new THREE.TorusGeometry(1.45, 0.14, 10, 26);
        const ringMat = new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0284c7,
          emissiveIntensity: 0.65,
          transparent: true,
          opacity: 0.85
        });
        const mesh = new THREE.Mesh(ringGeo, ringMat);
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
    const dt = 0.045;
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
    modal.querySelector('#futHudPhase').textContent = ({ angle: 'Angle', power: 'Pression', flight: 'En vol', ended: 'Terminé' })[state.phase];
  }

  function resetGame() {
    resizeRenderer();
    clearWorldObjects();
    Object.assign(state, {
      phase: 'angle', angleDeg: 38, angleDir: 1, power: 0.55, powerDir: 1,
      boostsLeft: 3, x: 0, y: 0.7, vx: 0, vy: 0, rotZ: 0, vRotZ: 0,
      maxDistM: 0, pichets: 0, tonnelles: 0, currentsHit: 0,
      stopTimer: 0, slowMoTimer: 0, timeScale: 1, impactZoom: 0,
      nextSpawnX: 16
    });
    state.camPos.set(-4, 4.5, 14);
    state.camLook.set(4, 2.5, 0);
    generateObjectsUpTo(130);
    scoreSubmitted = false;
    lastRunStats = null;
    submitBtn.disabled = false;
    statusEl.textContent = '';
    finishPanel.style.display = 'none';
    primaryBtn.disabled = false;
    primaryBtn.textContent = 'Fixer l’angle';
    hintEl.textContent = 'Tape / Clique pour fixer l’angle';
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
      hintEl.textContent = 'Tape / Clique pour déclencher la pression';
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
      state.phase = 'flight';
      aimPoints.visible = false;
      primaryBtn.textContent = 'Coup de pression (mousse)';
      hintEl.textContent = 'En vol : tape pour un coup de mousse vers le haut';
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
      triggerImpactSlowMo(0.12);
      updateHud();
    }
  }

  function updateGame(rawDt) {
    if (state.slowMoTimer > 0) {
      state.slowMoTimer -= rawDt;
      if (state.slowMoTimer <= 0) state.timeScale = 1;
    }
    const dt = rawDt * state.timeScale;

    if (state.phase === 'angle') {
      state.angleDeg += state.angleDir * 68 * rawDt;
      if (state.angleDeg >= 72) { state.angleDeg = 72; state.angleDir = -1; }
      if (state.angleDeg <= 16) { state.angleDeg = 16; state.angleDir = 1; }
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
      generateObjectsUpTo(state.x + 95);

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
            triggerImpactSlowMo(0.28);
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
            triggerImpactSlowMo(0.2);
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
            triggerImpactSlowMo(0.22);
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
          triggerImpactSlowMo(0.24);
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

    // Caméra de poursuite + dézoom altitude + zoom d'impact
    state.impactZoom = Math.max(0, state.impactZoom - rawDt * 0.45);
    const altitudeFactor = Math.min(14, Math.max(0, state.y * 0.65));
    const targetCamPos = new THREE.Vector3(
      state.x - 6.5 - altitudeFactor * 0.35 + state.impactZoom * 5.5,
      Math.max(3.8, state.y + 3.4 + altitudeFactor * 0.45 - state.impactZoom * 2.2),
      13.5 + altitudeFactor * 0.85 - state.impactZoom * 6.5
    );
    const targetCamLook = new THREE.Vector3(state.x + 5.5, Math.max(1.4, state.y * 0.65), 0);

    state.camPos.lerp(targetCamPos, Math.min(1, rawDt * 6.5));
    state.camLook.lerp(targetCamLook, Math.min(1, rawDt * 8));

    kegMesh.position.set(state.x, state.y, 0);
    kegMesh.rotation.z = state.rotZ;
    ground.position.x = state.x;
    touchLine.position.x = state.x;
    dirLight.position.set(state.x + 14, 24, 16);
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
    resetGame();
    fetchLeaderboard();
    lastTime = 0;
    rafId = requestAnimationFrame(loop);
  }

  function close() {
    modal.classList.remove('open');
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
