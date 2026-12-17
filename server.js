import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');
const ENV_PATH = path.join(__dirname, '.env');

const DECISIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/decisions';
const DEFAULT_MODEL = 'gemini-decision-2';
// Official pricing: $0.10 per 1M input tokens, $0 output tokens
const COST_PER_INPUT_TOKEN = 0.10 / 1_000_000;

function loadDotEnv() {
  if (!fs.existsSync(ENV_PATH)) return;
  const lines = fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key] && val) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

let runtimeApiKey = process.env.GEMINI_API_KEY || '';
const PORT = Number(process.env.PORT || 3000);

const sessionStats = {
  totalCalls: 0,
  totalInputTokens: 0,
  totalOutputTokens: 0,
  totalEstimatedCostUsd: 0,
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function buildDecisionPayload({
  mode = 'hybrid',
  playMode = 'lookahead',
  state = {},
  imageBase64 = '',
  resolution = 'low',
  model = DEFAULT_MODEL,
}) {
  const safeModel = model === 'gemini-decision-1' ? 'gemini-decision-1' : 'gemini-decision-2';
  const safeRes = ['low', 'medium', 'high'].includes(resolution) ? resolution : 'low';
  const isLookahead = playMode === 'lookahead';

  const input = [];

  if (mode === 'vision' || mode === 'hybrid') {
    const cleanBase64 = String(imageBase64 || '').replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    if (cleanBase64) {
      input.push({
        type: 'image',
        mime_type: 'image/jpeg',
        data: cleanBase64,
        resolution: safeRes,
      });
    }
  }

  if (mode === 'vision') {
    input.push({
      type: 'text',
      text: isLookahead
        ? [
            'Chrome Offline T-Rex Runner game frame (REAL-TIME LOOKAHEAD MODE — NO PAUSING).',
            'The T-Rex is on the left running right along the ground line.',
            'Look at the obstacle highlighted by the bright CYAN box labeled TARGET (or if none is highlighted, the nearest upcoming obstacle to the right of the T-Rex).',
            'Decide NOW what maneuver the T-Rex must schedule to clear THAT TARGET obstacle when it arrives:',
            '- Ground cactus (standing on the ground line): choose "jump".',
            '- Low flying pterodactyl (near the ground line): choose "jump".',
            '- Mid-altitude flying pterodactyl (at T-Rex head height): choose "duck".',
            '- High-altitude flying pterodactyl (flying well above the T-Rex head): choose "run".',
            '- No upcoming obstacle visible ahead: choose "run".',
          ].join('\n')
        : [
            'Chrome Offline T-Rex Runner game frame.',
            'The T-Rex is on the left running right along the ground line.',
            'Obstacles move from right to left:',
            '- Ground cacti (on the ground line): JUMP when the cactus enters the dashed trigger zone in front of the T-Rex.',
            '- Low flying pterodactyl (near ground height): JUMP over it when it enters the trigger zone.',
            '- Mid-altitude flying pterodactyl (at T-Rex head height): DUCK to slide underneath it.',
            '- High-altitude flying pterodactyl (well above T-Rex head): RUN safely without jumping.',
            '- Clear road or obstacle still far to the right: RUN.',
          ].join('\n'),
    });
  } else {
    const compactState = {
      mode: isLookahead ? 'realtime_lookahead_planning' : 'immediate_reactive',
      dino: {
        on_ground: Boolean(state.dinoOnGround),
        standing_head_y: state.dinoStandingTopY ?? 168,
        ducking_head_y: state.dinoDuckingTopY ?? 188,
        ground_y: state.groundY ?? 216,
      },
      speed_px_per_frame: Number(state.speed ?? 6),
      execution_zone_px: Number(state.triggerWindowPx ?? 100),
      lookahead_horizon_px: Number(state.lookaheadPx ?? 320),
      target_obstacle: state.nearestObstacle || null,
      second_obstacle: state.secondObstacle || null,
    };

    const rulesText = isLookahead
      ? [
          'Chrome T-Rex Runner REAL-TIME LOOKAHEAD state (y increases downward; ground_y=216, standing T-Rex spans y=168..216, ducking T-Rex spans y=188..216).',
          'Because the game runs in real time with zero pause, you are looking ahead early at `target_obstacle` BEFORE it arrives so the maneuver is queued in advance.',
          'Prospective maneuver rules for `target_obstacle`:',
          '1. If target_obstacle is null: choose "run".',
          '2. If target_obstacle.kind is "cactus" OR target_obstacle.altitude is "low" (bottom_y > 188): choose "jump".',
          '3. If target_obstacle.kind is "pterodactyl" AND target_obstacle.altitude is "mid" (bottom_y <= 188 and bottom_y > 164, hits standing head but clears ducking head): choose "duck".',
          '4. If target_obstacle.kind is "pterodactyl" AND target_obstacle.altitude is "high" (bottom_y <= 164, safely above standing head): choose "run".',
          'Game state JSON:',
          JSON.stringify(compactState),
        ].join('\n')
      : [
          'Chrome T-Rex Runner decision state (y increases downward; ground_y=216, standing T-Rex spans y=168..216, ducking T-Rex spans y=188..216).',
          'Decision rules:',
          '1. If target_obstacle is null OR target_obstacle.distance_px > execution_zone_px + 25: choose "run".',
          '2. If target_obstacle is within execution_zone_px (distance_px <= execution_zone_px + 25):',
          '   - If kind is "cactus" OR altitude is "low" (bottom_y > 188): choose "jump".',
          '   - If kind is "pterodactyl" AND altitude is "mid" (bottom_y <= 188 and bottom_y > 164, hits standing head but clears ducking head): choose "duck".',
          '   - If kind is "pterodactyl" AND altitude is "high" (bottom_y <= 164, safely above standing head): choose "run".',
          'Game state JSON:',
          JSON.stringify(compactState),
        ].join('\n');

    input.push({
      type: 'text',
      text: rulesText,
    });
  }

  return {
    model: safeModel,
    input,
    questions: {
      action: {
        type: 'choice',
        instructions: isLookahead
          ? 'Looking ahead at the upcoming target obstacle, choose the maneuver the T-Rex must execute to clear it cleanly.'
          : 'Choose the single best immediate control action for the T-Rex right now.',
        criteria: isLookahead
          ? {
              jump: 'Schedule JUMP to clear an incoming ground cactus or low-flying pterodactyl.',
              duck: 'Schedule DUCK to slide underneath an incoming mid-altitude pterodactyl at head height.',
              run: 'Keep RUNNING straight because there is no upcoming obstacle, or the incoming pterodactyl flies safely high above the T-Rex head.',
            }
          : {
              jump: 'Jump now because a ground cactus or low-flying pterodactyl is in the trigger zone ahead of the T-Rex.',
              duck: 'Duck now because a mid-altitude flying pterodactyl at head height is approaching and can be passed safely by ducking.',
              run: 'Keep running straight because there is no obstacle in the trigger zone, or the incoming pterodactyl is flying high above the T-Rex head.',
            },
      },
      danger: {
        type: 'score',
        instructions: 'Rate the collision danger level posed by the upcoming obstacle if the T-Rex takes no evasive action.',
        criteria: [
          'Safe: no obstacle ahead, or high-altitude pterodactyl passing safely above the T-Rex.',
          'Approaching: an obstacle is visible far ahead, plenty of time to plan.',
          'Imminent: an obstacle requires a timely jump or duck soon.',
          'Critical: an obstacle is very close and will collide almost immediately without action.',
        ],
      },
      is_airborne: {
        type: 'noul',
        instructions: 'Is the nearest upcoming obstacle a flying pterodactyl (bird) in the air rather than a ground cactus?',
        criteria: {
          true_description: 'The nearest upcoming obstacle is a flying pterodactyl/bird.',
          false_description: 'The nearest upcoming obstacle is a ground cactus, or there is no obstacle ahead.',
        },
      },
    },
  };
}

async function callDecisionsApi(payload, { timeoutMs = 6000, maxRetries = 1 } = {}) {
  if (!runtimeApiKey) {
    const err = new Error('GEMINI_API_KEY is not configured. Please enter your Google AI Studio API key.');
    err.statusCode = 400;
    throw err;
  }

  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const startedAt = performance.now();
    try {
      const resp = await fetch(DECISIONS_ENDPOINT, {
        method: 'POST',
        headers: {
          'x-goog-api-key': runtimeApiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const latencyMs = Math.round(performance.now() - startedAt);

      const rawText = await resp.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        data = { raw: rawText };
      }

      if (!resp.ok) {
        const msg = data?.error?.message || `Decisions API returned HTTP ${resp.status}`;
        const err = new Error(msg);
        err.statusCode = resp.status;
        err.details = data;
        // Retry only on transient server/rate errors, never on 400/401/403
        if ((resp.status >= 500 || resp.status === 429) && attempt < maxRetries) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 120));
          continue;
        }
        throw err;
      }

      const inputTokens = Number(data?.usage?.total_input_tokens ?? 0);
      const outputTokens = Number(data?.usage?.total_output_tokens ?? 0);
      const callCostUsd = inputTokens * COST_PER_INPUT_TOKEN;

      sessionStats.totalCalls += 1;
      sessionStats.totalInputTokens += inputTokens;
      sessionStats.totalOutputTokens += outputTokens;
      sessionStats.totalEstimatedCostUsd += callCostUsd;

      return {
        latencyMs,
        model: payload.model,
        answers: data.answers || {},
        usage: data.usage || {
          total_input_tokens: inputTokens,
          total_output_tokens: outputTokens,
          total_tokens: inputTokens + outputTokens,
        },
        callCostUsd,
        sessionStats: { ...sessionStats },
        raw: data,
      };
    } catch (err) {
      lastErr = err;
      const isAuthOrBadReq = err.statusCode && err.statusCode >= 400 && err.statusCode < 429;
      if (isAuthOrBadReq || attempt >= maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 120));
    }
  }
  throw lastErr;
}

function serveStatic(req, res, urlPath) {
  const cleanPath = urlPath === '/' ? '/index.html' : urlPath;
  const resolved = path.normalize(path.join(PUBLIC_DIR, cleanPath));
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  try {
    if (req.method === 'GET' && url.pathname === '/api/status') {
      return sendJson(res, 200, {
        configured: Boolean(runtimeApiKey),
        keyPreview: runtimeApiKey ? `${runtimeApiKey.slice(0, 6)}...${runtimeApiKey.slice(-4)}` : null,
        defaultModel: DEFAULT_MODEL,
        endpoint: DECISIONS_ENDPOINT,
        sessionStats: { ...sessionStats },
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/set-key') {
      const body = await readJsonBody(req);
      const apiKey = String(body.apiKey || '').trim();
      if (!apiKey || apiKey.length < 10) {
        return sendJson(res, 400, { error: '請輸入有效的 Google AI Studio API Key。' });
      }
      runtimeApiKey = apiKey;
      if (body.persist !== false) {
        fs.writeFileSync(ENV_PATH, `GEMINI_API_KEY=${apiKey}\nPORT=${PORT}\n`, { mode: 0o600 });
      }
      return sendJson(res, 200, {
        ok: true,
        configured: true,
        keyPreview: `${runtimeApiKey.slice(0, 6)}...${runtimeApiKey.slice(-4)}`,
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/test') {
      const body = await readJsonBody(req).catch(() => ({}));
      const testPayload = buildDecisionPayload({
        mode: 'state',
        model: body.model || DEFAULT_MODEL,
        state: {
          dinoOnGround: true,
          dinoStandingTopY: 168,
          dinoDuckingTopY: 188,
          groundY: 216,
          speed: 7,
          triggerWindowPx: 110,
          nearestObstacle: {
            kind: 'cactus',
            altitude: 'ground',
            distance_px: 88,
            width_px: 34,
            height_px: 48,
            bottom_y: 216,
          },
        },
      });
      const result = await callDecisionsApi(testPayload);
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && url.pathname === '/api/decide') {
      const body = await readJsonBody(req);
      const reqMode = body.mode || 'hybrid';
      const payload = buildDecisionPayload({
        mode: reqMode,
        playMode: body.playMode || 'lookahead',
        state: body.state || {},
        imageBase64: body.imageBase64 || '',
        resolution: body.resolution || 'low',
        model: body.model || DEFAULT_MODEL,
      });
      const hasImage = reqMode === 'vision' || reqMode === 'hybrid';
      const result = await callDecisionsApi(payload, {
        timeoutMs: hasImage ? 5500 : 2800,
        maxRetries: 1,
      });
      return sendJson(res, 200, result);
    }

    if (req.method === 'GET') {
      return serveStatic(req, res, url.pathname);
    }

    sendJson(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    const status = err.statusCode && Number.isInteger(err.statusCode) ? err.statusCode : 500;
    sendJson(res, status, {
      error: err.message || 'Internal Server Error',
      details: err.details || undefined,
    });
  }
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
});

process.on('unhandledRejection', (err) => {
  console.error('Unhandled rejection:', err);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n🦖 Dino Decision Server running at http://127.0.0.1:${PORT}`);
  console.log(`   Model: ${DEFAULT_MODEL} | Endpoint: ${DECISIONS_ENDPOINT}`);
  console.log(`   API Key: ${runtimeApiKey ? 'Loaded ✅' : 'Not set yet (enter in UI or .env)'}\n`);
});
