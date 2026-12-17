# 🦖 Dino Decision — Gemini Decisions API × Chrome T-Rex

A Google BuildNight demo showcasing **Google's Gemini Decisions API (`gemini-decision-2`)** playing the Chrome Offline T-Rex Dino game!

Unlike generative LLMs that output text token-by-token, `gemini-decision-2` evaluates **all three native decision primitives in a single forward pass with `0` output tokens**:
- **`choice`**: Pick optimal action (`jump`, `duck`, `run`) with calibrated probabilities & confidence
- **`score`**: Rate collision danger on a `0..3` rubric with spread-aware confidence
- **`noul`**: Binary calibrated probability of whether the incoming threat is an airborne pterodactyl

## Quick Start

```bash
cd ~/dino-decision
# Optional: put your key in .env, or just paste it in the browser UI
cp .env.example .env
npm start
```

Open **http://127.0.0.1:3000** in Chrome!

## Demo Modes
- **AI Bullet-Time (子彈時間)**: Automatically slows/freezes time when an obstacle enters the reaction zone so you can watch `gemini-decision-2` think and return calibrated probabilities before snapping back to 60fps!
- **AI Real-Time (即時競速)**: Fires async Decisions API calls without pausing.
- **Human Play (手動玩)**: `Space` / `↑` to Jump, `↓` to Duck.

## Input Modes
- **Vision + State (Hybrid)**: Sends both the game canvas JPEG frame (`resolution: "low"`) and structured state JSON.
- **Vision Only (純截圖視覺)**: Pure multimodal image evaluation — see the exact frame sent to Gemini!
- **State JSON Only (純狀態數據)**: Lowest latency & cost (`$0.10 / 1M input tokens`, `$0 output tokens`).
