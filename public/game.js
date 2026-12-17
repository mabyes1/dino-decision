(() => {
  'use strict';

  // ---- DOM Elements ----
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const canvasWrap = document.getElementById('canvasWrap');
  const thinkingPill = document.getElementById('thinkingPill');
  const thinkingText = document.getElementById('thinkingText');
  const actionToast = document.getElementById('actionToast');

  const keyStatus = document.getElementById('keyStatus');
  const keyInputGroup = document.getElementById('keyInputGroup');
  const apiKeyInput = document.getElementById('apiKeyInput');
  const saveKeyBtn = document.getElementById('saveKeyBtn');
  const testApiBtn = document.getElementById('testApiBtn');
  const changeKeyBtn = document.getElementById('changeKeyBtn');
  const errorBanner = document.getElementById('errorBanner');
  const activeModelBadge = document.getElementById('activeModelBadge');

  const startBtn = document.getElementById('startBtn');
  const pauseBtn = document.getElementById('pauseBtn');
  const resetBtn = document.getElementById('resetBtn');
  const inputModeGroup = document.getElementById('inputModeGroup');
  const aiQuickToggles = document.getElementById('aiQuickToggles');
  const humanControls = document.getElementById('humanControls');
  const touchJumpBtn = document.getElementById('touchJumpBtn');
  const touchDuckBtn = document.getElementById('touchDuckBtn');
  const toggleAdvBtn = document.getElementById('toggleAdvBtn');
  const advancedBar = document.getElementById('advancedBar');

  const radarToggle = document.getElementById('radarToggle');
  const autoRescueToggle = document.getElementById('autoRescueToggle');
  const soundToggle = document.getElementById('soundToggle');
  const modelSelect = document.getElementById('modelSelect');
  const resolutionSelect = document.getElementById('resolutionSelect');

  const humanPkStrip = document.getElementById('humanPkStrip');
  const pkCurrentScore = document.getElementById('pkCurrentScore');
  const pkHumanHi = document.getElementById('pkHumanHi');
  const pkAiHi = document.getElementById('pkAiHi');
  const pkGapText = document.getElementById('pkGapText');

  const aiMetricsStrip = document.getElementById('aiMetricsStrip');
  const aiTelemetryGrid = document.getElementById('aiTelemetryGrid');
  const devDrawer = document.getElementById('devDrawer');
  const drawerBody = document.getElementById('drawerBody');
  const collapseDrawerBtn = document.getElementById('collapseDrawerBtn');

  const metricLatency = document.getElementById('metricLatency');
  const metricOutputTokens = document.getElementById('metricOutputTokens');
  const metricInputTokens = document.getElementById('metricInputTokens');
  const metricCost = document.getElementById('metricCost');
  const metricCalls = document.getElementById('metricCalls');
  const metricHiScore = document.getElementById('metricHiScore');
  const metricHumanHi = document.getElementById('metricHumanHi');

  const choiceConf = document.getElementById('choiceConf');
  const choiceWinner = document.getElementById('choiceWinner');
  const probJumpVal = document.getElementById('probJumpVal');
  const probDuckVal = document.getElementById('probDuckVal');
  const probRunVal = document.getElementById('probRunVal');
  const probJumpBar = document.getElementById('probJumpBar');
  const probDuckBar = document.getElementById('probDuckBar');
  const probRunBar = document.getElementById('probRunBar');

  const scoreConf = document.getElementById('scoreConf');
  const dangerScoreVal = document.getElementById('dangerScoreVal');
  const dangerLabel = document.getElementById('dangerLabel');
  const dangerBar = document.getElementById('dangerBar');
  const scoreDist = document.getElementById('scoreDist');

  const noulConf = document.getElementById('noulConf');
  const noulText = document.getElementById('noulText');
  const noulVal = document.getElementById('noulVal');
  const noulBar = document.getElementById('noulBar');

  const visionPreview = document.getElementById('visionPreview');
  const visionPlaceholder = document.getElementById('visionPlaceholder');
  const visionMeta = document.getElementById('visionMeta');

  const logList = document.getElementById('logList');
  const clearLogBtn = document.getElementById('clearLogBtn');
  const rawJsonBox = document.getElementById('rawJsonBox');

  // ---- Retro Web Audio ----
  let audioCtx = null;
  function playTone(freq, duration = 0.08, type = 'square', gainVal = 0.04) {
    if (!soundToggle.checked) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch {
      // ignore audio errors
    }
  }

  // ---- Game Constants ----
  const W = canvas.width;   // 1100
  const H = canvas.height;  // 260
  const GROUND_Y = 216;
  const DINO_X = 72;
  const DINO_STAND_W = 44;
  const DINO_STAND_H = 48;
  const DINO_DUCK_W = 58;
  const DINO_DUCK_H = 28;
  const JUMP_VY = -13.4;
  const GRAVITY = 0.68;
  // Exact original Chromium Runner.config speed & scoring curve
  const BASE_SPEED = 6.0;
  const MAX_SPEED = 13.0;
  const ACCELERATION = 0.001;
  const DISTANCE_COEFF = 0.025;

  // ---- State ----
  let apiConfigured = false;
  let playMode = 'lookahead';  // 'lookahead' | 'bullet' | 'human'
  let inputMode = 'hybrid';    // 'hybrid' | 'vision' | 'state'

  let running = false;
  let paused = false;
  let gameOver = false;
  let gameOverReason = '';
  let bulletPaused = false;
  let activeRequests = 0;
  let captureTargetObsId = null;
  let rafId = null;
  let lastTs = 0;
  let runGeneration = 0;

  let estimatedLatencyMs = 700;
  let lastLatencyMs = null;

  let score = 0;
  let distanceRan = 0;
  let aiHiScore = Number(localStorage.getItem('dino_decision_hi') || 0);
  let humanHiScore = Number(localStorage.getItem('dino_human_hi') || 0);
  let lastMilestone = 0;
  let speed = BASE_SPEED;
  let frameTick = 0;
  let nextObstacleId = 1;
  let spawnTimer = 20;
  let decisionCount = 0;
  let toastTimer = null;

  const dino = {
    x: DINO_X,
    y: GROUND_Y - DINO_STAND_H,
    vy: 0,
    onGround: true,
    ducking: false,
    autoDuckUntilObsId: null,
  };

  let obstacles = [];
  let clouds = [
    { x: 180, y: 52, w: 46 },
    { x: 480, y: 36, w: 54 },
    { x: 780, y: 64, w: 40 },
  ];
  let groundBumps = Array.from({ length: 40 }, (_, i) => ({
    x: i * 26 + Math.random() * 14,
    w: 2 + Math.floor(Math.random() * 6),
    y: GROUND_Y + 6 + Math.floor(Math.random() * 10),
  }));

  let lastDecisionBadge = null;

  // ---- UI Sync & Mode Switching ----
  function syncScoresUI() {
    const intScore = Math.floor(score);
    metricHiScore.textContent = String(aiHiScore);
    metricHumanHi.textContent = String(humanHiScore);
    pkCurrentScore.textContent = String(intScore);
    pkHumanHi.textContent = String(humanHiScore);
    pkAiHi.textContent = String(aiHiScore);

    if (aiHiScore === 0) {
      pkGapText.textContent = intScore > 0 ? `自由奔跑中（${intScore} 分）` : '按 Space 開始手動挑戰！';
    } else if (intScore > aiHiScore) {
      pkGapText.textContent = `🔥 已超越 Gemini AI +${intScore - aiHiScore} 分！`;
    } else if (humanHiScore > aiHiScore) {
      pkGapText.textContent = `👑 人類最高分領先 AI +${humanHiScore - aiHiScore} 分`;
    } else {
      pkGapText.textContent = `距離 AI 紀錄還差 ${aiHiScore - Math.max(intScore, humanHiScore)} 分`;
    }
  }

  function syncModeLayout() {
    const isHuman = playMode === 'human';

    inputModeGroup.classList.toggle('hidden', isHuman);
    aiQuickToggles.classList.toggle('hidden', isHuman);
    humanControls.classList.toggle('hidden', !isHuman);
    humanPkStrip.classList.toggle('hidden', !isHuman);
    aiMetricsStrip.classList.toggle('hidden', isHuman);
    aiTelemetryGrid.classList.toggle('hidden', isHuman);
    devDrawer.classList.toggle('hidden', isHuman);
    canvasWrap.classList.toggle('manual-clickable', isHuman);

    if (isHuman) {
      advancedBar.classList.add('hidden');
      thinkingPill.classList.add('hidden');
      canvasWrap.classList.remove('thinking');
      showError('');
    }

    if (!running) {
      startBtn.textContent = isHuman ? '▶ 開始手動遊玩' : '▶ 開始 AI 自動玩';
    }
    syncScoresUI();
    drawScene();
  }

  function showError(msg) {
    if (!msg) {
      errorBanner.classList.add('hidden');
      errorBanner.textContent = '';
      return;
    }
    errorBanner.textContent = msg;
    errorBanner.classList.remove('hidden');
  }

  function showToast(action, probPct, isPlanned = false) {
    const prefix = isPlanned ? '預約 ' : '';
    const map = {
      jump: `${prefix}▲ JUMP ${probPct}%`,
      duck: `${prefix}▼ DUCK ${probPct}%`,
      run: `${prefix}→ RUN ${probPct}%`,
    };
    actionToast.textContent = map[action] || action.toUpperCase();
    actionToast.className = `action-toast ${action}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => actionToast.classList.add('hidden'), 1100);
  }

  function getExecZonePx() {
    // Exact mathematical safe-range midpoint from BASE_SPEED=6.0 to MAX_SPEED=13.0
    return Math.round(18 * speed - 34);
  }

  function getLookaheadHorizonPx() {
    return W - (DINO_X + DINO_STAND_W) - 56;
  }

  function getRunwayMs() {
    const runwayPx = Math.max(0, getLookaheadHorizonPx() - getExecZonePx());
    return Math.round((runwayPx / speed) * 16.6667);
  }

  function getDinoRect() {
    const w = dino.ducking && dino.onGround ? DINO_DUCK_W : DINO_STAND_W;
    const h = dino.ducking && dino.onGround ? DINO_DUCK_H : DINO_STAND_H;
    const y = dino.onGround ? GROUND_Y - h : dino.y;
    return { x: dino.x + 6, y: y + 4, w: w - 12, h: h - 8, rawX: dino.x, rawY: y, rawW: w, rawH: h };
  }

  function getUpcomingObstacles() {
    const dinoFront = dino.x + DINO_STAND_W;
    return obstacles
      .filter((o) => o.x + o.w > dino.x + 4)
      .sort((a, b) => a.x - b.x)
      .map((o) => ({
        obs: o,
        distancePx: Math.round(o.x - dinoFront),
      }));
  }

  function spawnObstacle() {
    const allowBird = score >= 50;
    const isBird = allowBird && Math.random() < 0.36;
    if (isBird) {
      const levels = [
        { altitude: 'low', bottomY: 204 },
        { altitude: 'mid', bottomY: 176 },
        { altitude: 'high', bottomY: 142 },
      ];
      const pick = levels[Math.floor(Math.random() * levels.length)];
      const h = 30;
      const w = 44;
      obstacles.push({
        id: nextObstacleId++,
        kind: 'pterodactyl',
        altitude: pick.altitude,
        x: W + 16,
        y: pick.bottomY - h,
        w,
        h,
        bottomY: pick.bottomY,
        decided: false,
        scanning: false,
        rescueSent: false,
        fastPath: false,
        plannedAction: null,
        plannedProb: 0,
        executed: false,
      });
    } else {
      const variants = [
        { w: 20, h: 38, count: 1 },
        { w: 26, h: 50, count: 1 },
        { w: 40, h: 42, count: 2 },
        { w: 54, h: 46, count: 3 },
      ];
      const v = variants[Math.floor(Math.random() * variants.length)];
      obstacles.push({
        id: nextObstacleId++,
        kind: 'cactus',
        altitude: 'ground',
        count: v.count,
        x: W + 16,
        y: GROUND_Y - v.h,
        w: v.w,
        h: v.h,
        bottomY: GROUND_Y,
        decided: false,
        scanning: false,
        rescueSent: false,
        fastPath: false,
        plannedAction: null,
        plannedProb: 0,
        executed: false,
      });
    }
  }

  // ---- Controls ----
  function doJump() {
    if (!dino.onGround) return;
    dino.ducking = false;
    dino.autoDuckUntilObsId = null;
    dino.vy = JUMP_VY;
    dino.onGround = false;
    dino.y = GROUND_Y - DINO_STAND_H;
    playTone(540, 0.08, 'square', 0.035);
  }

  function doDuck(active, untilObsId = null) {
    if (active) {
      if (!dino.onGround) {
        dino.vy = Math.max(dino.vy, 10);
      }
      dino.ducking = true;
      dino.autoDuckUntilObsId = untilObsId;
    } else {
      dino.ducking = false;
      dino.autoDuckUntilObsId = null;
    }
  }

  // ---- Game Lifecycle ----
  function resetGame(autoStart = false) {
    runGeneration += 1;
    distanceRan = 0;
    score = 0;
    lastMilestone = 0;
    speed = BASE_SPEED;
    frameTick = 0;
    spawnTimer = 18;
    obstacles = [];
    dino.y = GROUND_Y - DINO_STAND_H;
    dino.vy = 0;
    dino.onGround = true;
    dino.ducking = false;
    dino.autoDuckUntilObsId = null;
    gameOver = false;
    gameOverReason = '';
    bulletPaused = false;
    paused = false;
    activeRequests = 0;
    captureTargetObsId = null;
    lastDecisionBadge = null;
    thinkingPill.classList.add('hidden');
    canvasWrap.classList.remove('thinking');
    showError('');
    syncScoresUI();

    if (autoStart) {
      startGame();
    } else {
      running = false;
      stopLoop();
      pauseBtn.disabled = true;
      pauseBtn.textContent = '⏸ 暫停';
      startBtn.textContent = playMode === 'human' ? '▶ 開始手動遊玩' : '▶ 開始 AI 自動玩';
      drawScene();
    }
  }

  function startGame() {
    if (playMode !== 'human' && !apiConfigured) {
      showError('請先在右上角貼上你的 Google AI Studio API Key 並點擊「儲存 Key」，或切換到「🎮 手動玩」試玩！');
      apiKeyInput.focus();
      return;
    }
    if (gameOver) {
      resetGame(false);
    }
    showError('');
    running = true;
    paused = false;
    pauseBtn.disabled = false;
    pauseBtn.textContent = '⏸ 暫停';
    startBtn.textContent = '▶ 運行中...';
    lastTs = performance.now();
    startLoop();
  }

  function togglePause() {
    if (!running || gameOver) return;
    paused = !paused;
    pauseBtn.textContent = paused ? '▶ 繼續' : '⏸ 暫停';
    if (!paused) {
      lastTs = performance.now();
      startLoop();
    } else {
      stopLoop();
      drawScene();
    }
  }

  function startLoop() {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  // ---- Gemini Decisions API Integration ----
  function captureFrameBase64() {
    const off = document.createElement('canvas');
    off.width = 420;
    off.height = 100;
    const octx = off.getContext('2d');
    octx.drawImage(canvas, 0, 0, off.width, off.height);
    return off.toDataURL('image/jpeg', 0.60);
  }

  function buildGameStatePayload(targetObs = null) {
    const upcoming = getUpcomingObstacles();
    const dinoFront = dino.x + DINO_STAND_W;
    const toDto = (obs) =>
      obs
        ? {
            kind: obs.kind,
            altitude: obs.altitude,
            distance_px: Math.round(obs.x - dinoFront),
            eta_ms: Math.max(0, Math.round(((obs.x - dinoFront) / speed) * 16.6667)),
            width_px: obs.w,
            height_px: obs.h,
            bottom_y: obs.bottomY,
          }
        : null;

    const primaryObs = targetObs || upcoming[0]?.obs || null;
    const secondaryObs = upcoming.find((u) => !primaryObs || u.obs.id !== primaryObs.id)?.obs || null;

    return {
      dinoOnGround: dino.onGround,
      dinoStandingTopY: GROUND_Y - DINO_STAND_H,
      dinoDuckingTopY: GROUND_Y - DINO_DUCK_H,
      groundY: GROUND_Y,
      speed: Number(speed.toFixed(2)),
      triggerWindowPx: getExecZonePx(),
      lookaheadPx: getLookaheadHorizonPx(),
      nearestObstacle: toDto(primaryObs),
      secondObstacle: toDto(secondaryObs),
    };
  }

  function syncThinkingIndicator() {
    if (playMode === 'human') {
      thinkingPill.classList.add('hidden');
      canvasWrap.classList.remove('thinking');
      return;
    }
    if (activeRequests > 0) {
      canvasWrap.classList.add('thinking');
      thinkingText.textContent =
        playMode === 'lookahead'
          ? `⚡ 前瞻推論中 ×${activeRequests}（60fps不停格・跑道 ${getRunwayMs()}ms）`
          : `${modelSelect.value.toUpperCase()} 子彈時間決策中...`;
      thinkingPill.classList.remove('hidden');
    } else {
      thinkingPill.classList.add('hidden');
      canvasWrap.classList.remove('thinking');
    }
  }

  async function requestDecision(targetObs = null, { forceState = false, isRescue = false } = {}) {
    if (playMode === 'human') return;
    const myGen = runGeneration;
    const isBullet = playMode === 'bullet';
    const isLookahead = playMode === 'lookahead';

    if (isBullet && activeRequests > 0) return;

    const runwayTight =
      inputMode === 'hybrid' &&
      autoRescueToggle.checked &&
      getRunwayMs() < Math.max(1250, estimatedLatencyMs * 1.35);

    const effectiveMode = forceState || runwayTight ? 'state' : inputMode;
    const usedFastPath = effectiveMode !== inputMode;
    if (targetObs && usedFastPath) targetObs.fastPath = true;

    activeRequests += 1;
    if (targetObs) targetObs.scanning = true;
    if (isBullet) bulletPaused = true;
    syncThinkingIndicator();

    let frameDataUrl = '';
    if (effectiveMode === 'vision' || effectiveMode === 'hybrid') {
      captureTargetObsId = targetObs ? targetObs.id : null;
      drawScene();
      frameDataUrl = captureFrameBase64();
      captureTargetObsId = null;
      visionPreview.src = frameDataUrl;
      visionPreview.classList.remove('hidden');
      visionPlaceholder.classList.add('hidden');
      const kb = Math.max(1, Math.round((frameDataUrl.length * 0.75) / 1024));
      visionMeta.textContent = `420×100 JPEG (~${kb} KB, res=${resolutionSelect.value})`;
    } else if (usedFastPath) {
      visionMeta.textContent = isRescue ? '⚡ 觸發防爛線快路徑救援' : '⚡ 高速自動切換純數據快路徑';
    } else {
      visionMeta.textContent = '純數據模式（未送圖）';
    }

    const state = buildGameStatePayload(targetObs);

    try {
      const resp = await fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: effectiveMode,
          playMode,
          model: modelSelect.value,
          resolution: resolutionSelect.value,
          state,
          imageBase64: frameDataUrl,
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        const err = new Error(data.error || `HTTP ${resp.status}`);
        err.statusCode = resp.status;
        throw err;
      }

      if (myGen !== runGeneration || playMode === 'human') return;

      lastLatencyMs = data.latencyMs;
      if (effectiveMode === 'state') {
        if (inputMode === 'state') {
          estimatedLatencyMs = Math.round(0.6 * estimatedLatencyMs + 0.4 * data.latencyMs);
        }
      } else {
        estimatedLatencyMs = Math.round(0.6 * estimatedLatencyMs + 0.4 * data.latencyMs);
      }

      updateTelemetryUI(data, state, { usedFastPath, isRescue });

      const chosen = data.answers?.action?.choice || 'run';
      const probs = data.answers?.action?.probabilities || {};
      const winPct = Math.round((probs[chosen] ?? data.answers?.action?.confidence ?? 0) * 100);

      lastDecisionBadge = {
        action: chosen,
        prob: winPct,
        expiresAt: performance.now() + 1100,
      };

      if (isLookahead && targetObs) {
        if (!targetObs.plannedAction) {
          targetObs.plannedAction = chosen;
          targetObs.plannedProb = winPct;
          showToast(chosen, winPct, true);
        }
      } else {
        showToast(chosen, winPct, false);
        if (running && !gameOver && !paused) {
          if (chosen === 'jump') {
            doJump();
          } else if (chosen === 'duck') {
            doDuck(true, targetObs ? targetObs.id : null);
          } else if (!dino.autoDuckUntilObsId) {
            doDuck(false);
          }
        }
      }
    } catch (err) {
      if (myGen === runGeneration && playMode !== 'human') {
        const isFatalAuth = err.statusCode && err.statusCode >= 400 && err.statusCode < 429;
        showError(`Decisions API 錯誤：${err.message}`);
        if (isFatalAuth || isBullet) {
          paused = true;
          pauseBtn.textContent = '▶ 繼續';
        } else if (
          isLookahead &&
          targetObs &&
          !targetObs.plannedAction &&
          !targetObs.rescueSent &&
          effectiveMode !== 'state' &&
          autoRescueToggle.checked
        ) {
          targetObs.rescueSent = true;
          requestDecision(targetObs, { forceState: true, isRescue: true });
        }
      }
    } finally {
      if (targetObs) targetObs.scanning = false;
      activeRequests = Math.max(0, activeRequests - 1);
      if (isBullet) {
        bulletPaused = false;
        lastTs = performance.now();
      }
      syncThinkingIndicator();
    }
  }

  function updateTelemetryUI(data, stateSnapshot = null, meta = {}) {
    decisionCount += 1;
    metricLatency.textContent =
      playMode === 'lookahead'
        ? `${data.latencyMs}ms / ${getRunwayMs()}ms跑道`
        : `${data.latencyMs} ms`;
    metricOutputTokens.textContent = String(data.sessionStats?.totalOutputTokens ?? 0);
    metricInputTokens.textContent = Number(data.sessionStats?.totalInputTokens ?? 0).toLocaleString();
    metricCost.textContent = `$${Number(data.sessionStats?.totalEstimatedCostUsd ?? 0).toFixed(6)}`;
    metricCalls.textContent = String(data.sessionStats?.totalCalls ?? decisionCount);

    // 1. Choice
    const act = data.answers?.action;
    if (act) {
      const winner = act.choice || 'run';
      const p = act.probabilities || {};
      const pJump = (p.jump ?? 0) * 100;
      const pDuck = (p.duck ?? 0) * 100;
      const pRun = (p.run ?? 0) * 100;

      choiceConf.textContent = `信心度 ${Math.round((act.confidence ?? 0) * 100)}%`;
      choiceWinner.textContent = winner.toUpperCase();
      choiceWinner.className = `winner-badge ${winner}`;

      probJumpVal.textContent = `${pJump.toFixed(1)}%`;
      probDuckVal.textContent = `${pDuck.toFixed(1)}%`;
      probRunVal.textContent = `${pRun.toFixed(1)}%`;
      probJumpBar.style.width = `${pJump.toFixed(1)}%`;
      probDuckBar.style.width = `${pDuck.toFixed(1)}%`;
      probRunBar.style.width = `${pRun.toFixed(1)}%`;
    }

    // 2. Score
    const danger = data.answers?.danger;
    if (danger) {
      const val = Number(danger.score ?? 0);
      dangerScoreVal.textContent = val.toFixed(2);
      scoreConf.textContent = `信心度 ${Math.round((danger.confidence ?? 0) * 100)}%`;
      dangerBar.style.width = `${Math.min(100, (val / 3) * 100).toFixed(1)}%`;

      if (val < 0.8) {
        dangerLabel.textContent = '安全';
        dangerLabel.className = 'danger-tag';
      } else if (val < 1.8) {
        dangerLabel.textContent = '接近中';
        dangerLabel.className = 'danger-tag warn';
      } else if (val < 2.5) {
        dangerLabel.textContent = '迫近！';
        dangerLabel.className = 'danger-tag high';
      } else {
        dangerLabel.textContent = '極度危急';
        dangerLabel.className = 'danger-tag high';
      }

      const dp = danger.probabilities || {};
      scoreDist.innerHTML = ['0', '1', '2', '3']
        .map((k) => `<div class="score-chip">L${k}: ${Math.round((dp[k] ?? 0) * 100)}%</div>`)
        .join('');
    }

    // 3. Noul
    const airborne = data.answers?.is_airborne;
    if (airborne) {
      const probYes = Number(airborne.noul ?? 0) * 100;
      noulVal.textContent = `${probYes.toFixed(1)}%`;
      noulConf.textContent = `信心度 ${Math.round((airborne.confidence ?? 0) * 100)}%`;
      noulBar.style.width = `${probYes.toFixed(1)}%`;
      noulText.textContent = probYes >= 50 ? '🦅 偵測到空中翼龍！' : '🌵 地面仙人掌／無空中威脅';
    }

    // Log entry
    if (logList.querySelector('.log-empty')) {
      logList.innerHTML = '';
    }
    const row = document.createElement('div');
    row.className = 'log-row';
    const actChoice = act?.choice || 'run';
    const actPct = Math.round(((act?.probabilities?.[actChoice]) ?? act?.confidence ?? 0) * 100);
    const obsTag = stateSnapshot?.nearestObstacle
      ? `${stateSnapshot.nearestObstacle.kind === 'pterodactyl' ? `鳥(${stateSnapshot.nearestObstacle.altitude})` : '仙人掌'} ${stateSnapshot.nearestObstacle.distance_px}px`
      : '空曠';
    const fastTag = meta.isRescue ? ' 🛡️救援' : meta.usedFastPath ? ' ⚡快路徑' : '';
    row.innerHTML = `
      <span>#${decisionCount}</span>
      <span class="log-act ${actChoice}">${actChoice.toUpperCase()}</span>
      <span>${actPct}%</span>
      <span>危險 ${Number(danger?.score ?? 0).toFixed(1)}/3</span>
      <span>鳥 ${Math.round(Number(airborne?.noul ?? 0) * 100)}%</span>
      <span style="margin-left:auto;color:#93a1b7">${obsTag}${fastTag} · ${data.latencyMs}ms</span>
    `;
    logList.prepend(row);
    while (logList.children.length > 30) {
      logList.removeChild(logList.lastChild);
    }

    rawJsonBox.textContent = JSON.stringify(data.raw || data, null, 2);
  }

  // ---- Main Update Loop (Pure 60fps Fixed Sub-Stepping) ----
  function updatePhysics(dt) {
    frameTick += dt;
    if (speed < MAX_SPEED) {
      speed = Math.min(MAX_SPEED, speed + ACCELERATION * dt);
    }
    distanceRan += speed * dt;
    score = distanceRan * DISTANCE_COEFF;

    const intScore = Math.floor(score);
    if (intScore > 0 && Math.floor(intScore / 100) > lastMilestone) {
      lastMilestone = Math.floor(intScore / 100);
      playTone(880, 0.08, 'square', 0.03);
      setTimeout(() => playTone(1174, 0.12, 'square', 0.03), 90);
    }
    if (playMode === 'human') {
      syncScoresUI();
    }

    for (const b of groundBumps) {
      b.x -= speed * dt;
      if (b.x + b.w < 0) b.x = W + Math.random() * 60;
    }
    for (const c of clouds) {
      c.x -= speed * 0.22 * dt;
      if (c.x + c.w < 0) {
        c.x = W + 30 + Math.random() * 140;
        c.y = 26 + Math.random() * 64;
      }
    }

    // Dino vertical physics
    if (!dino.onGround) {
      dino.vy += GRAVITY * dt;
      dino.y += dino.vy * dt;
      const standFloor = GROUND_Y - DINO_STAND_H;
      if (dino.y >= standFloor) {
        dino.y = standFloor;
        dino.vy = 0;
        dino.onGround = true;
      }
    }

    // Spawn obstacles with physically fair landing spacing (safe up to MAX_SPEED=13)
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      const rightmost = obstacles.reduce((m, o) => Math.max(m, o.x + o.w), 0);
      const minGapPx = Math.round(speed * 48 + 70);
      if (W + 16 - rightmost >= minGapPx) {
        spawnObstacle();
        spawnTimer = 50 + Math.random() * 38;
      } else {
        spawnTimer = 8;
      }
    }

    for (const o of obstacles) {
      o.x -= speed * dt;
    }
    obstacles = obstacles.filter((o) => o.x + o.w > -40);

    // Release auto-duck once target obstacle has cleared T-Rex (AI only)
    if (dino.autoDuckUntilObsId !== null) {
      const target = obstacles.find((o) => o.id === dino.autoDuckUntilObsId);
      if (!target || target.x + target.w < dino.x - 4) {
        doDuck(false);
      }
    }

    // ---- AI Lookahead / Bullet Pipeline ----
    if (playMode !== 'human') {
      const upcoming = getUpcomingObstacles();
      const execPx = getExecZonePx();

      if (playMode === 'lookahead') {
        for (const item of upcoming) {
          const o = item.obs;
          if (!o.plannedAction || o.executed) continue;

          if (o.plannedAction === 'jump') {
            if (item.distancePx <= execPx && item.distancePx >= -8 && dino.onGround) {
              o.executed = true;
              doJump();
            }
          } else if (o.plannedAction === 'duck') {
            if (item.distancePx <= execPx + 34 && item.distancePx >= -o.w) {
              o.executed = true;
              doDuck(true, o.id);
            }
          } else if (o.plannedAction === 'run') {
            if (item.distancePx <= execPx) {
              o.executed = true;
              if (!dino.autoDuckUntilObsId) doDuck(false);
            }
          }
        }

        if (activeRequests < 4) {
          const candidate = upcoming.find(
            (item) =>
              !item.obs.decided &&
              (inputMode === 'state' || item.obs.x + item.obs.w <= W - 10) &&
              item.distancePx >= 8
          );
          if (candidate) {
            candidate.obs.decided = true;
            requestDecision(candidate.obs);
          }
        }

        if (inputMode === 'hybrid' && autoRescueToggle.checked) {
          for (const item of upcoming) {
            const o = item.obs;
            if (!o.decided || o.plannedAction || o.rescueSent || o.executed) continue;
            const etaToExecMs = ((item.distancePx - execPx) / speed) * 16.6667;
            if (etaToExecMs <= 500 && item.distancePx > execPx) {
              o.rescueSent = true;
              requestDecision(o, { forceState: true, isRescue: true });
            }
          }
        }
      } else if (playMode === 'bullet') {
        if (activeRequests === 0) {
          const nearest = upcoming[0];
          if (
            nearest &&
            !nearest.obs.decided &&
            dino.onGround &&
            nearest.distancePx <= execPx &&
            nearest.distancePx >= 12
          ) {
            nearest.obs.decided = true;
            requestDecision(nearest.obs);
          }
        }
      }
    }

    // Collision check
    const dr = getDinoRect();
    for (const o of obstacles) {
      const ox = o.x + 4;
      const oy = o.y + 4;
      const ow = o.w - 8;
      const oh = o.h - 8;
      if (dr.x < ox + ow && dr.x + dr.w > ox && dr.y < oy + oh && dr.y + dr.h > oy) {
        let reason = '';
        if (playMode !== 'human') {
          if (o.scanning || !o.plannedAction) {
            reason = `網路延遲超時（API 尚未回傳，目前估算 ${estimatedLatencyMs}ms）`;
          } else {
            const expected =
              o.kind === 'cactus' || o.altitude === 'low'
                ? 'JUMP'
                : o.altitude === 'mid'
                  ? 'DUCK'
                  : 'RUN';
            if (o.plannedAction.toUpperCase() !== expected) {
              reason = `AI 誤判：選了 ${o.plannedAction.toUpperCase()}（${o.plannedProb}%），實際應為 ${expected}`;
            } else {
              reason = `時機擦撞（AI 已正確選 ${o.plannedAction.toUpperCase()}）`;
            }
          }
        }
        triggerGameOver(reason);
        return;
      }
    }
  }

  function triggerGameOver(reason = '') {
    gameOver = true;
    gameOverReason = reason;
    running = false;
    bulletPaused = false;
    stopLoop();
    playTone(170, 0.22, 'sawtooth', 0.05);
    const intScore = Math.floor(score);
    if (playMode === 'human') {
      if (intScore > humanHiScore) {
        humanHiScore = intScore;
        localStorage.setItem('dino_human_hi', String(humanHiScore));
      }
    } else if (intScore > aiHiScore) {
      aiHiScore = intScore;
      localStorage.setItem('dino_decision_hi', String(aiHiScore));
    }
    syncScoresUI();
    pauseBtn.disabled = true;
    startBtn.textContent = '↺ 再玩一次';
    drawScene();
  }

  function loop(ts) {
    rafId = null;
    if (!running || paused) return;

    const elapsedMs = Math.min(50, ts - lastTs);
    lastTs = ts;
    let remainingDt = elapsedMs / 16.6667;

    if (!bulletPaused) {
      const STEP = 0.5;
      while (remainingDt > 0.0001 && running && !paused && !gameOver && !bulletPaused) {
        const stepDt = Math.min(STEP, remainingDt);
        updatePhysics(stepDt);
        remainingDt -= stepDt;
      }
    }

    drawScene();

    if (running && !paused && !gameOver) {
      rafId = requestAnimationFrame(loop);
    }
  }

  // ---- Pixel Art Drawing ----
  function isNightMode() {
    return Math.floor(score / 500) % 2 === 1;
  }

  function drawDino(ink, bg) {
    const legPhase = Math.floor(frameTick / 6) % 2;

    if (dino.ducking && dino.onGround) {
      const x = dino.x;
      const y = GROUND_Y - DINO_DUCK_H;
      ctx.fillStyle = ink;
      ctx.fillRect(x, y + 6, 10, 8);
      ctx.fillRect(x + 8, y + 3, 30, 15);
      ctx.fillRect(x + 36, y + 1, 22, 14);
      ctx.fillRect(x + 42, y + 15, 10, 3);
      ctx.fillStyle = bg;
      ctx.fillRect(x + 44, y + 4, 4, 4);
      ctx.fillStyle = ink;
      if (legPhase === 0) {
        ctx.fillRect(x + 14, y + 18, 6, 10);
        ctx.fillRect(x + 26, y + 18, 6, 6);
      } else {
        ctx.fillRect(x + 14, y + 18, 6, 6);
        ctx.fillRect(x + 26, y + 18, 6, 10);
      }
      return;
    }

    const x = dino.x;
    const y = Math.round(dino.onGround ? GROUND_Y - DINO_STAND_H : dino.y);
    ctx.fillStyle = ink;
    ctx.fillRect(x + 20, y, 22, 16);
    ctx.fillRect(x + 24, y + 16, 14, 3);
    ctx.fillStyle = bg;
    if (gameOver) {
      ctx.fillRect(x + 25, y + 3, 6, 6);
      ctx.fillStyle = ink;
      ctx.fillRect(x + 27, y + 5, 2, 2);
    } else {
      ctx.fillRect(x + 26, y + 4, 4, 4);
    }
    ctx.fillStyle = ink;
    ctx.fillRect(x + 16, y + 14, 14, 18);
    ctx.fillRect(x + 8, y + 20, 18, 16);
    ctx.fillRect(x + 2, y + 18, 8, 12);
    ctx.fillRect(x, y + 14, 4, 9);
    ctx.fillRect(x + 28, y + 22, 6, 3);
    ctx.fillRect(x + 32, y + 22, 2, 6);

    if (!dino.onGround || gameOver) {
      ctx.fillRect(x + 11, y + 36, 6, 12);
      ctx.fillRect(x + 21, y + 36, 6, 12);
    } else if (legPhase === 0) {
      ctx.fillRect(x + 11, y + 36, 6, 12);
      ctx.fillRect(x + 21, y + 36, 6, 7);
    } else {
      ctx.fillRect(x + 11, y + 36, 6, 7);
      ctx.fillRect(x + 21, y + 36, 6, 12);
    }
  }

  function drawCactus(o, ink) {
    ctx.fillStyle = ink;
    const count = o.count || 1;
    const step = Math.floor(o.w / count);
    for (let i = 0; i < count; i++) {
      const cx = o.x + i * step + Math.floor(step / 2);
      const h = i % 2 === 0 ? o.h : Math.round(o.h * 0.8);
      const top = GROUND_Y - h;
      ctx.fillRect(cx - 4, top, 8, h);
      ctx.fillRect(cx - 10, top + 10, 6, 4);
      ctx.fillRect(cx - 10, top + 4, 4, 10);
      ctx.fillRect(cx + 4, top + 14, 6, 4);
      ctx.fillRect(cx + 6, top + 8, 4, 10);
    }
  }

  function drawPterodactyl(o, ink) {
    ctx.fillStyle = ink;
    const x = Math.round(o.x);
    const y = Math.round(o.y);
    const flap = Math.floor(frameTick / 8) % 2 === 0;

    ctx.fillRect(x, y + 12, 12, 4);
    ctx.fillRect(x + 8, y + 8, 12, 8);
    ctx.fillRect(x + 16, y + 12, 20, 8);
    ctx.fillRect(x + 34, y + 14, 10, 4);
    if (flap) {
      ctx.fillRect(x + 18, y, 8, 12);
      ctx.fillRect(x + 14, y + 4, 6, 8);
    } else {
      ctx.fillRect(x + 18, y + 20, 8, 10);
      ctx.fillRect(x + 14, y + 20, 6, 6);
    }
  }

  function drawRadar(night) {
    if (playMode === 'human') return;
    if (!radarToggle.checked && captureTargetObsId === null) return;
    const execPx = getExecZonePx();
    const zoneX = dino.x + DINO_STAND_W;

    ctx.save();

    if (radarToggle.checked) {
      ctx.strokeStyle = night ? 'rgba(52,211,153,0.75)' : 'rgba(22,163,74,0.65)';
      ctx.fillStyle = night ? 'rgba(52,211,153,0.10)' : 'rgba(22,163,74,0.07)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.fillRect(zoneX, GROUND_Y - 78, execPx, 78);
      ctx.strokeRect(zoneX, GROUND_Y - 78, execPx, 78);

      ctx.font = 'bold 10px ui-monospace, Menlo, monospace';
      ctx.fillStyle = night ? '#6ee7b7' : '#15803d';
      ctx.fillText(`EXEC (${execPx}px)`, zoneX + 4, GROUND_Y - 82);

      if (playMode === 'lookahead') {
        const lookX = W - 12;
        ctx.strokeStyle = activeRequests > 0 ? '#06b6d4' : night ? 'rgba(192,132,252,0.85)' : 'rgba(147,51,234,0.7)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(lookX, 42);
        ctx.lineTo(lookX, GROUND_Y);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle = activeRequests > 0 ? '#0891b2' : night ? '#d8b4fe' : '#7e22ce';
        ctx.textAlign = 'right';
        ctx.fillText(`👁️ FULL HORIZON SCAN (~${getRunwayMs()}ms 跑道)`, lookX - 6, 54);
        ctx.textAlign = 'left';
      }
    }

    ctx.setLineDash([]);

    const upcoming = getUpcomingObstacles();
    for (const item of upcoming) {
      const o = item.obs;
      const isCaptureTarget = o.id === captureTargetObsId;

      if (isCaptureTarget || o.scanning) {
        const eyeX = dino.x + 30;
        const eyeY = (dino.onGround ? GROUND_Y - (dino.ducking ? DINO_DUCK_H : DINO_STAND_H) : dino.y) + 8;
        ctx.strokeStyle = 'rgba(6,182,212,0.75)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(eyeX, eyeY);
        ctx.lineTo(o.x + o.w / 2, o.y + o.h / 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 2.8;
        ctx.strokeRect(o.x - 4, o.y - 4, o.w + 8, o.h + 8);
        ctx.fillStyle = '#0891b2';
        ctx.font = 'bold 11px ui-monospace, Menlo, monospace';
        ctx.fillText(isCaptureTarget ? 'TARGET' : `SCANNING ${item.distancePx}px`, o.x - 4, o.y - 9);
      } else if (radarToggle.checked && o.plannedAction) {
        const colorMap = {
          jump: night ? '#60a5fa' : '#2563eb',
          duck: night ? '#facc15' : '#ca8a04',
          run: night ? '#4ade80' : '#16a34a',
        };
        const c = colorMap[o.plannedAction] || '#2563eb';
        ctx.strokeStyle = c;
        ctx.lineWidth = 2;
        ctx.strokeRect(o.x - 3, o.y - 3, o.w + 6, o.h + 6);
        ctx.fillStyle = c;
        ctx.font = 'bold 10px ui-monospace, Menlo, monospace';
        const tag = o.executed
          ? `✓ ${o.plannedAction.toUpperCase()}`
          : `LOCKED: ${o.plannedAction.toUpperCase()} ${o.plannedProb}%`;
        ctx.fillText(tag, o.x - 3, o.y - 8);
      }
    }

    if (radarToggle.checked && lastDecisionBadge && performance.now() < lastDecisionBadge.expiresAt) {
      const colors = { jump: '#2563eb', duck: '#d97706', run: '#16a34a' };
      ctx.fillStyle = colors[lastDecisionBadge.action] || '#2563eb';
      ctx.font = 'bold 12px ui-monospace, Menlo, monospace';
      ctx.fillText(
        `${lastDecisionBadge.action.toUpperCase()} ${lastDecisionBadge.prob}%`,
        dino.x,
        (dino.onGround ? GROUND_Y - (dino.ducking ? DINO_DUCK_H : DINO_STAND_H) : dino.y) - 10
      );
    }

    ctx.restore();
  }

  function drawScene() {
    const night = isNightMode();
    const bg = night ? '#1b2028' : '#f7f7f7';
    const ink = night ? '#e5e7eb' : '#535353';
    const subtle = night ? '#374151' : '#dcdcdc';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = subtle;
    for (const c of clouds) {
      ctx.fillRect(c.x, c.y, c.w, 10);
      ctx.fillRect(c.x + 8, c.y - 6, c.w - 16, 8);
    }

    ctx.fillStyle = ink;
    ctx.fillRect(0, GROUND_Y, W, 2);
    for (const b of groundBumps) {
      ctx.fillRect(Math.round(b.x), b.y, b.w, 2);
    }

    drawRadar(night);

    for (const o of obstacles) {
      if (o.kind === 'pterodactyl') {
        drawPterodactyl(o, ink);
      } else {
        drawCactus(o, ink);
      }
    }

    drawDino(ink, bg);

    // Scoreboard top-right
    const activeHi = playMode === 'human' ? humanHiScore : aiHiScore;
    const hiLabel = playMode === 'human' ? 'YOU HI' : 'AI HI';
    const scoreStr = String(Math.floor(score)).padStart(5, '0');
    const hiStr = String(Math.max(activeHi, Math.floor(score))).padStart(5, '0');
    ctx.font = 'bold 16px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = night ? '#9ca3af' : '#7a7a7a';
    ctx.fillText(`${hiLabel} ${hiStr}`, W - 92, 28);
    ctx.fillStyle = ink;
    ctx.fillText(scoreStr, W - 18, 28);
    ctx.textAlign = 'left';

    // Mode tag bottom-left
    ctx.font = '11px ui-monospace, Menlo, monospace';
    ctx.fillStyle = night ? '#9ca3af' : '#7a7a7a';
    if (playMode === 'human') {
      ctx.fillText(`SPEED ${speed.toFixed(1)} | MANUAL PLAY (Space/↑/W 跳・↓/S 蹲) | AI 紀錄 ${aiHiScore}`, 14, H - 10);
    } else {
      const latText = lastLatencyMs !== null ? `LAST ${lastLatencyMs}ms` : `EST ${estimatedLatencyMs}ms`;
      ctx.fillText(
        `SPEED ${speed.toFixed(1)} | ${playMode.toUpperCase()} | ${inputMode.toUpperCase()} | ${latText}`,
        14,
        H - 10
      );
    }

    if (bulletPaused) {
      ctx.fillStyle = 'rgba(6, 182, 212, 0.08)';
      ctx.fillRect(0, 0, W, H);
    }

    if (!running && !paused) {
      ctx.textAlign = 'center';
      ctx.fillStyle = ink;
      ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
      if (gameOver) {
        ctx.fillText('G A M E   O V E R', W / 2, H / 2 - 22);
        ctx.font = '13px -apple-system, sans-serif';
        const intScore = Math.floor(score);
        if (playMode === 'human' && aiHiScore > 0) {
          const msg =
            intScore > aiHiScore
              ? `太強了！你拿到 ${intScore} 分，超越 Gemini AI（${aiHiScore} 分）！按 Space 再來一局`
              : `得分 ${intScore}（距離 AI 紀錄 ${aiHiScore} 分還差 ${aiHiScore - intScore} 分）— 按 Space 或點畫面重玩`;
          ctx.fillText(msg, W / 2, H / 2 + 4);
        } else {
          ctx.fillText(`得分 ${intScore} — 按 Space 或「再玩一次」重新挑戰`, W / 2, H / 2 + 2);
          if (gameOverReason) {
            ctx.fillStyle = '#dc2626';
            ctx.font = 'bold 12px -apple-system, sans-serif';
            ctx.fillText(`死因診斷：${gameOverReason}`, W / 2, H / 2 + 24);
          }
        }
      } else if (playMode === 'human') {
        ctx.fillText('🎮 MANUAL PLAY — HUMAN vs GEMINI AI', W / 2, H / 2 - 14);
        ctx.font = '13px -apple-system, sans-serif';
        ctx.fillText('按 Space / ↑ / W 或點擊畫面起跳，按住 ↓ / S 蹲下閃翼龍！', W / 2, H / 2 + 12);
      } else {
        ctx.fillText('🦖 DINO × GEMINI DECISIONS API (FULL-HORIZON LOOKAHEAD)', W / 2, H / 2 - 14);
        ctx.font = '13px -apple-system, sans-serif';
        ctx.fillText('全程 60fps 不暫停！障礙物一進入畫面立刻平行預判，抵達起跳區瞬間執行', W / 2, H / 2 + 12);
      }
      ctx.textAlign = 'left';
    } else if (paused) {
      ctx.textAlign = 'center';
      ctx.fillStyle = ink;
      ctx.font = 'bold 18px ui-monospace, Menlo, monospace';
      ctx.fillText('P A U S E D', W / 2, H / 2);
      ctx.textAlign = 'left';
    }
  }

  // ---- API Key & Server Status ----
  async function checkStatus() {
    try {
      const resp = await fetch('/api/status');
      const data = await resp.json();
      apiConfigured = Boolean(data.configured);
      if (apiConfigured) {
        keyStatus.textContent = `Key 就緒 (${data.keyPreview})`;
        keyStatus.classList.add('ready');
        keyInputGroup.classList.add('hidden');
        changeKeyBtn.classList.remove('hidden');
      } else {
        keyStatus.textContent = '尚未設定 API Key';
        keyStatus.classList.remove('ready');
        keyInputGroup.classList.remove('hidden');
        changeKeyBtn.classList.add('hidden');
      }
    } catch {
      showError('無法連線到本機代理伺服器（server.js）。');
    }
  }

  async function saveApiKey() {
    const key = apiKeyInput.value.trim();
    if (!key) {
      showError('請貼上 Google AI Studio API Key！');
      return;
    }
    saveKeyBtn.disabled = true;
    showError('');
    try {
      const resp = await fetch('/api/set-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: key, persist: true }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || '儲存失敗');
      apiKeyInput.value = '';
      await checkStatus();
      await runConnectionTest();
    } catch (err) {
      showError(err.message);
    } finally {
      saveKeyBtn.disabled = false;
    }
  }

  async function runConnectionTest() {
    testApiBtn.disabled = true;
    testApiBtn.textContent = '測試中...';
    showError('');
    try {
      const resp = await fetch('/api/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelSelect.value }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      lastLatencyMs = data.latencyMs;
      updateTelemetryUI(data, {
        nearestObstacle: { kind: 'cactus', altitude: 'ground', distance_px: 88 },
      });
      showToast(data.answers?.action?.choice || 'jump', Math.round((data.answers?.action?.confidence ?? 0) * 100));
    } catch (err) {
      showError(`API 測試失敗：${err.message}`);
    } finally {
      testApiBtn.disabled = false;
      testApiBtn.textContent = '測試連線';
    }
  }

  // ---- Event Listeners ----
  saveKeyBtn.addEventListener('click', saveApiKey);
  apiKeyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveApiKey();
  });
  testApiBtn.addEventListener('click', runConnectionTest);
  changeKeyBtn.addEventListener('click', () => {
    keyInputGroup.classList.remove('hidden');
    changeKeyBtn.classList.add('hidden');
    apiKeyInput.focus();
  });

  startBtn.addEventListener('click', () => {
    if (gameOver || !running) startGame();
  });
  pauseBtn.addEventListener('click', togglePause);
  resetBtn.addEventListener('click', () => resetGame(false));

  toggleAdvBtn.addEventListener('click', () => {
    advancedBar.classList.toggle('hidden');
  });

  clearLogBtn.addEventListener('click', () => {
    logList.innerHTML = '<div class="log-empty">紀錄已清空。</div>';
  });

  // Tabbed Developer Drawer
  document.querySelectorAll('[data-drawer-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('[data-drawer-tab]').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const target = tab.dataset.drawerTab;
      logList.classList.toggle('hidden', target !== 'logs');
      rawJsonBox.classList.toggle('hidden', target !== 'json');
      clearLogBtn.classList.toggle('hidden', target !== 'logs');
      drawerBody.classList.remove('hidden');
      collapseDrawerBtn.textContent = '收合';
    });
  });

  collapseDrawerBtn.addEventListener('click', () => {
    const collapsed = drawerBody.classList.toggle('hidden');
    collapseDrawerBtn.textContent = collapsed ? '展開' : '收合';
  });

  modelSelect.addEventListener('change', () => {
    activeModelBadge.textContent = modelSelect.value;
  });

  radarToggle.addEventListener('change', () => drawScene());

  document.querySelectorAll('[data-play-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.playMode;
      if (nextMode === playMode) return;
      document.querySelectorAll('[data-play-mode]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      playMode = nextMode;
      // Clean reset when switching between Human & AI modes so scores/PK are fair
      resetGame(false);
      syncModeLayout();
    });
  });

  document.querySelectorAll('[data-input-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-input-mode]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      inputMode = btn.dataset.inputMode;
      drawScene();
    });
  });

  // Canvas & Arcade Touch/Mouse Controls for Manual Play
  canvas.addEventListener('pointerdown', (e) => {
    if (playMode !== 'human') return;
    e.preventDefault();
    if (!running || gameOver) {
      startGame();
    } else if (!paused) {
      doJump();
    }
  });

  touchJumpBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!running || gameOver) {
      startGame();
    } else if (!paused) {
      doJump();
    }
  });

  const releaseDuck = () => {
    touchDuckBtn.classList.remove('pressed');
    if (playMode === 'human') doDuck(false);
  };
  touchDuckBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    touchDuckBtn.classList.add('pressed');
    if (running && !paused) doDuck(true, null);
  });
  touchDuckBtn.addEventListener('pointerup', releaseDuck);
  touchDuckBtn.addEventListener('pointerleave', releaseDuck);
  touchDuckBtn.addEventListener('pointercancel', releaseDuck);

  window.addEventListener('keydown', (e) => {
    if (document.activeElement === apiKeyInput) return;

    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      if (!running && (playMode === 'human' || gameOver)) {
        startGame();
      } else if (running && !paused) {
        doJump();
      }
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      e.preventDefault();
      if (running && !paused) {
        doDuck(true, null);
      }
    } else if (e.key.toLowerCase() === 'p') {
      togglePause();
    }
  });

  window.addEventListener('keyup', (e) => {
    if ((e.code === 'ArrowDown' || e.code === 'KeyS') && playMode === 'human') {
      doDuck(false);
    }
  });

  window.addEventListener('blur', () => {
    if (playMode === 'human') doDuck(false);
  });

  // ---- Init ----
  checkStatus();
  syncModeLayout();
})();
