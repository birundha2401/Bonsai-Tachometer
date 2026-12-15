import { TIMING } from '../config/constants.js';

/**
 * Fixed-timestep + interpolated render requestAnimationFrame game loop.
 * Protects against tab-switch delta spikes and tracks rolling FPS metrics.
 */
export class GameLoop {
  /**
   * @param {{
   *   onUpdate: (fixedDt: number) => void,
   *   onRender: (alpha: number, elapsedSec: number) => void,
   *   onMetrics?: (metrics: { fps: number }) => void,
   * }} callbacks
   */
  constructor({ onUpdate, onRender, onMetrics }) {
    this.onUpdate = onUpdate;
    this.onRender = onRender;
    this.onMetrics = onMetrics;

    this.fixedStep = TIMING.FIXED_STEP_SEC;
    this.maxDelta = TIMING.MAX_DELTA_SEC;

    this.running = false;
    this.rafId = null;
    this.lastTimestamp = 0;
    this.accumulator = 0;
    this.elapsedSec = 0;

    this._frameCount = 0;
    this._fpsTimer = 0;
    this._currentFps = 60;

    this._tick = this._tick.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = performance.now();
    this.accumulator = 0;
    this._frameCount = 0;
    this._fpsTimer = 0;
    this.rafId = requestAnimationFrame(this._tick);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  _tick(timestamp) {
    if (!this.running) return;

    const rawDelta = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;

    const dt = Math.min(Math.max(rawDelta, 0), this.maxDelta);
    this.accumulator += dt;
    this.elapsedSec += dt;

    while (this.accumulator >= this.fixedStep) {
      this.onUpdate(this.fixedStep);
      this.accumulator -= this.fixedStep;
    }

    const alpha = this.accumulator / this.fixedStep;
    this.onRender(alpha, this.elapsedSec);

    this._updateFps(dt);
    this.rafId = requestAnimationFrame(this._tick);
  }

  _updateFps(dt) {
    this._frameCount += 1;
    this._fpsTimer += dt;
    if (this._fpsTimer >= 0.5) {
      this._currentFps = Math.round(this._frameCount / this._fpsTimer);
      this._frameCount = 0;
      this._fpsTimer = 0;
      if (this.onMetrics) {
        this.onMetrics({ fps: this._currentFps });
      }
    }
  }
}
