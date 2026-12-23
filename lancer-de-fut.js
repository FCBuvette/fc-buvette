const PSEUDO_KEY = 'fcb_fut_pseudo';
const TOP_CACHE_KEY = 'fcb_fut_top_cache';
const PX_PER_METER = 14;
const GRAVITY = 420;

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
          <h3 id="futModalTitle" class="modal-title">🛢️ Lancer de fût</h3>
          <div class="modal-sub">1 lancer = 1 partie · Caméra suivie · scores_fut</div>
        </div>
        <button type="button" class="btn" id="futCloseBtn" aria-label="Fermer">✕</button>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;font-family:'IBM Plex Mono',monospace;font-size:0.78rem;">
        <div class="counter-pill">Dist : <span id="futHudDist">0 m</span></div>
        <div class="counter-pill">Score : <span id="futHudScore">0</span></div>
        <div class="counter-pill">Pression : <span id="futHudBoost">3/3</span></div>
        <div class="counter-pill">Phase : <span id="futHudPhase">Angle</span></div>
      </div>

      <canvas id="futCanvas" style="display:block;width:100%;height:320px;border:1.5px solid var(--rule);background:#16384d;touch-action:none;"></canvas>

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

function createRuntime(apiUrl, escapeHtml) {
  const modal = ensureModalDom();
  const canvas = modal.querySelector('#futCanvas');
  const ctx = canvas.getContext('2d');
  const finishPanel = modal.querySelector('#futFinishPanel');
  const scoreForm = modal.querySelector('#futScoreForm');
  const pseudoInput = modal.querySelector('#futPseudoInput');
  const submitBtn = modal.querySelector('#futSubmitBtn');
  const statusEl = modal.querySelector('#futScoreStatus');
  const leaderboardBody = modal.querySelector('#futLeaderboardBody');
  const primaryBtn = modal.querySelector('#futPrimaryBtn');
  const hintEl = modal.querySelector('#futActionHint');

  const state = {
    phase: 'angle', angleDeg: 38, angleDir: 1, power: 0.55, powerDir: 1,
    boostsLeft: 3, x: 90, y: 0, vx: 0, vy: 0, rot: 0, vRot: 0,
    camZoom: 1, trail: [], maxDistM: 0, pichets: 0, tonnelles: 0,
    stopTimer: 0, objects: [], particles: [], nextSpawnX: 280
  };

  let rafId = null;
  let lastTime = 0;
  let scoreSubmitted = false;
  let lastRunStats = null;
  let highlightedId = null;

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function getGroundY() {
    return Math.max(180, canvas.getBoundingClientRect().height - 46);
  }

  function spawnParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 140;
      state.particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 40, life: 0.45 + Math.random() * 0.35, color });
    }
  }

  function generateObjectsUpTo(targetX) {
    const groundY = getGroundY();
    while (state.nextSpawnX < targetX) {
      const x = state.nextSpawnX;
      const r = Math.random();
      if (r < 0.32) state.objects.push({ type: 'tonnelle', x, y: groundY - 62, w: 78, h: 26, hitCooldown: 0, bounceAnim: 0 });
      else if (r < 0.68) state.objects.push({ type: 'pichet', x, y: groundY - (75 + Math.random() * 135), r: 15, taken: false });
      else state.objects.push({ type: 'vide', x, y: groundY - (65 + Math.random() * 115), r: 14, taken: false });
      state.nextSpawnX += 150 + Math.random() * 120;
    }
  }

  function updateHud() {
    const distM = Math.max(0, Math.round(state.maxDistM));
    const score = distM + state.pichets * 25 + state.tonnelles * 15;
    modal.querySelector('#futHudDist').textContent = `${distM} m`;
    modal.querySelector('#futHudScore').textContent = String(score);
    modal.querySelector('#futHudBoost').textContent = `${state.boostsLeft}/3`;
    modal.querySelector('#futHudPhase').textContent = ({ angle: 'Angle', power: 'Pression', flight: 'En vol', ended: 'Terminé' })[state.phase];
  }

  function resetGame() {
    resizeCanvas();
    const groundY = getGroundY();
    Object.assign(state, {
      phase: 'angle', angleDeg: 38, angleDir: 1, power: 0.55, powerDir: 1,
      boostsLeft: 3, x: 90, y: groundY - 22, vx: 0, vy: 0, rot: 0, vRot: 0,
      camZoom: 1, trail: [], maxDistM: 0, pichets: 0, tonnelles: 0,
      stopTimer: 0, objects: [], particles: [], nextSpawnX: 280
    });
    generateObjectsUpTo(2000);
    scoreSubmitted = false;
    lastRunStats = null;
    submitBtn.disabled = false;
    statusEl.textContent = '';
    finishPanel.style.display = 'none';
    primaryBtn.disabled = false;
    primaryBtn.textContent = 'Fixer l’angle';
    hintEl.textContent = 'Tape / Clique pour fixer l’angle';
    updateHud();
  }

  function endRun() {
    state.phase = 'ended';
    primaryBtn.disabled = true;
    primaryBtn.textContent = 'Lancer terminé';
    hintEl.textContent = 'Entre ton pseudo pour enregistrer ce lancer';
    const distanceM = Math.max(0, Math.round(state.maxDistM));
    const score = distanceM + state.pichets * 25 + state.tonnelles * 15;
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
      updateHud();
      return;
    }
    if (state.phase === 'power') {
      const rad = (state.angleDeg * Math.PI) / 180;
      const speed = 360 + state.power * 520;
      state.vx = Math.cos(rad) * speed;
      state.vy = -Math.sin(rad) * speed;
      state.vRot = 5 + state.power * 7;
      state.phase = 'flight';
      primaryBtn.textContent = 'Coup de pression (mousse)';
      hintEl.textContent = 'En vol : tape pour un coup de mousse vers le haut';
      spawnParticles(state.x, state.y, '#fde047', 14);
      updateHud();
      return;
    }
    if (state.phase === 'flight' && state.boostsLeft > 0) {
      state.boostsLeft -= 1;
      state.vy = Math.min(state.vy, -120) - 210;
      state.vx *= 1.08;
      state.vRot += 3.5;
      spawnParticles(state.x, state.y + 10, '#f8fafc', 14);
      updateHud();
    }
  }

  function updateGame(dt) {
    const groundY = getGroundY();
    if (state.phase === 'angle') {
      state.angleDeg += state.angleDir * 68 * dt;
      if (state.angleDeg >= 72) { state.angleDeg = 72; state.angleDir = -1; }
      if (state.angleDeg <= 16) { state.angleDeg = 16; state.angleDir = 1; }
      state.camZoom += (1 - state.camZoom) * Math.min(1, dt * 6);
      return;
    }
    if (state.phase === 'power') {
      state.power += state.powerDir * 1.15 * dt;
      if (state.power >= 1) { state.power = 1; state.powerDir = -1; }
      if (state.power <= 0.1) { state.power = 0.1; state.powerDir = 1; }
      state.camZoom += (1 - state.camZoom) * Math.min(1, dt * 6);
      return;
    }
    if (state.phase === 'flight') {
      state.vy += GRAVITY * dt;
      state.vx *= Math.pow(0.96, dt);
      state.x += state.vx * dt;
      state.y += state.vy * dt;
      state.rot += state.vRot * dt;

      const altitude = Math.max(0, groundY - state.y);
      const targetZoom = Math.max(0.72, Math.min(1, 1 - altitude / 950));
      state.camZoom += (targetZoom - state.camZoom) * Math.min(1, dt * 4.5);

      state.trail.push({ x: state.x, y: state.y, life: 1 });
      if (state.trail.length > 36) state.trail.shift();

      const distM = Math.max(0, (state.x - 90) / PX_PER_METER);
      if (distM > state.maxDistM) state.maxDistM = distM;
      generateObjectsUpTo(state.x + 1400);

      for (const obj of state.objects) {
        if (obj.hitCooldown > 0) obj.hitCooldown -= dt;
        if (obj.bounceAnim > 0) obj.bounceAnim = Math.max(0, obj.bounceAnim - dt * 3);
        if (obj.type === 'tonnelle' && obj.hitCooldown <= 0) {
          if (state.x + 20 > obj.x && state.x - 20 < obj.x + obj.w && state.y + 14 >= obj.y && state.y - 14 <= obj.y + obj.h && state.vy > 0) {
            state.vy = -Math.max(270, Math.abs(state.vy) * 0.86);
            state.vx *= 1.15;
            state.vRot = 8.5;
            state.tonnelles += 1;
            obj.hitCooldown = 0.4;
            obj.bounceAnim = 1;
            spawnParticles(state.x, obj.y, '#f5b700', 12);
          }
        } else if (!obj.taken) {
          const dx = state.x - obj.x;
          const dy = state.y - obj.y;
          if (dx * dx + dy * dy < (obj.r + 19) * (obj.r + 19)) {
            obj.taken = true;
            if (obj.type === 'pichet') {
              state.vy = Math.min(state.vy, -80) - 235;
              state.vx *= 1.1;
              state.pichets += 1;
              state.maxDistM += 25;
              spawnParticles(obj.x, obj.y, '#fbbf24', 14);
            } else {
              state.vy += 240;
              state.vx *= 0.86;
              spawnParticles(obj.x, obj.y, '#94a3b8', 10);
            }
          }
        }
      }

      if (state.y >= groundY - 14) {
        state.y = groundY - 14;
        if (Math.abs(state.vy) > 95) {
          state.vy = -state.vy * 0.42;
          state.vx *= 0.78;
          state.vRot = state.vx * 0.03;
          spawnParticles(state.x, groundY, '#65a30d', 8);
        } else {
          state.vy = 0;
          state.vx *= Math.pow(0.22, dt);
          state.vRot = state.vx * 0.025;
          if (Math.abs(state.vx) < 12) {
            state.stopTimer += dt;
            if (state.stopTimer >= 0.55) endRun();
          }
        }
      }
      updateHud();
    }

    for (let i = state.trail.length - 1; i >= 0; i--) {
      state.trail[i].life -= dt * 1.4;
      if (state.trail[i].life <= 0) state.trail.splice(i, 1);
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      p.vy += 260 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
  }

  function drawKeg(x, y, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    const grad = ctx.createLinearGradient(0, -14, 0, 14);
    grad.addColorStop(0, '#64748b');
    grad.addColorStop(0.35, '#e2e8f0');
    grad.addColorStop(0.75, '#475569');
    grad.addColorStop(1, '#1e293b');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-22, -13, 44, 26, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-13, -13, 4, 26);
    ctx.fillRect(9, -13, 4, 26);
    ctx.fillStyle = '#d9820b';
    ctx.fillRect(-8, -5, 16, 10);
    ctx.restore();
  }

  function drawGame() {
    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    const groundY = getGroundY();

    ctx.clearRect(0, 0, w, h);
    const sky = ctx.createLinearGradient(0, 0, 0, groundY);
    sky.addColorStop(0, '#16384d');
    sky.addColorStop(0.65, '#3b6e84');
    sky.addColorStop(1, '#a9c7c9');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w * 0.34, groundY - 22);
    ctx.scale(state.camZoom, state.camZoom);
    ctx.translate(-state.x, -state.y);

    const worldStart = state.x - w * 2.5;
    const worldSpan = w * 5;
    ctx.fillStyle = '#255a34';
    ctx.fillRect(worldStart, groundY, worldSpan, 240);
    ctx.fillStyle = '#f4f1ea';
    ctx.fillRect(worldStart, groundY, worldSpan, 3);

    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.fillStyle = '#faf8f3';
    ctx.font = '700 11px "IBM Plex Mono", monospace';
    const firstMeter = Math.max(0, Math.floor((state.x - 900) / PX_PER_METER / 25) * 25);
    for (let m = firstMeter; m < firstMeter + 120; m += 25) {
      const wx = 90 + m * PX_PER_METER;
      ctx.beginPath();
      ctx.moveTo(wx, groundY - 16);
      ctx.lineTo(wx, groundY + 18);
      ctx.stroke();
      ctx.fillText(`${m} m`, wx + 4, groundY + 15);
    }

    for (let i = 0; i < state.trail.length; i++) {
      const t = state.trail[i];
      ctx.fillStyle = `rgba(250,248,243,${t.life * 0.35})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 4 + (i / state.trail.length) * 5, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const obj of state.objects) {
      if (Math.abs(obj.x - state.x) > w * 1.6) continue;
      if (obj.type === 'tonnelle') {
        const oy = obj.bounceAnim * 9;
        ctx.fillStyle = '#9e2a2b';
        ctx.fillRect(obj.x, obj.y + oy, obj.w, obj.h);
        ctx.fillStyle = '#faf8f3';
        for (let rx = obj.x + 12; rx < obj.x + obj.w - 8; rx += 24) ctx.fillRect(rx, obj.y + oy, 12, obj.h);
      } else if (!obj.taken && obj.type === 'pichet') {
        ctx.fillStyle = '#d9820b';
        ctx.beginPath();
        ctx.roundRect(obj.x - 11, obj.y - 14, 22, 28, 4);
        ctx.fill();
        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(obj.x - 11, obj.y - 18, 22, 7);
      } else if (!obj.taken && obj.type === 'vide') {
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.arc(obj.x, obj.y, obj.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (state.phase === 'angle' || state.phase === 'power') {
      const rad = (state.angleDeg * Math.PI) / 180;
      const len = 48 + state.power * 62;
      ctx.strokeStyle = '#f6e7cb';
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(state.x, state.y);
      ctx.lineTo(state.x + Math.cos(rad) * len, state.y - Math.sin(rad) * len);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const alt = Math.max(0, groundY - state.y);
    const shadowScale = Math.max(0.25, 1 - alt / 320);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(state.x, groundY + 4, 24 * shadowScale, 5 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    drawKeg(state.x, state.y, state.rot);

    for (const p of state.particles) {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, p.life * 1.3);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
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
    const dt = Math.min(0.05, (ts - lastTime) / 1000);
    lastTime = ts;
    updateGame(dt);
    drawGame();
    rafId = requestAnimationFrame(loop);
  }

  modal.querySelector('#futCloseBtn').addEventListener('click', closeFutModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeFutModal(); });
  modal.querySelector('#futResetBtn').addEventListener('click', resetGame);
  modal.querySelector('#futRefreshTopBtn').addEventListener('click', fetchLeaderboard);
  primaryBtn.addEventListener('click', handlePrimaryAction);
  canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); handlePrimaryAction(); }, { passive: false });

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
