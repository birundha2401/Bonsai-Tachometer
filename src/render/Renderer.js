import { GAME_STATES } from '../config/constants.js';
import { TerraceRenderer } from './TerraceRenderer.js';

/**
 * Main render pipeline coordinating CanvasManager, TerraceRenderer,
 * EngineWorld entities, and state-specific stage overlays.
 */
export class Renderer {
  /**
   * @param {import('./CanvasManager.js').CanvasManager} canvasManager
   */
  constructor(canvasManager) {
    this.canvasManager = canvasManager;
    this.ctx = canvasManager.ctx;
    this.terrace = new TerraceRenderer();
  }

  /**
   * Advance purely visual/ambient rendering state.
   * @param {number} dt
   * @param {Object} activeLevel
   */
  update(dt, activeLevel) {
    const wind = activeLevel?.ambiance?.windIntensity ?? 0.35;
    this.terrace.update(dt, wind);
  }

  /**
   * Render one frame in logical 1280x720 coordinates with interpolation alpha.
   * @param {{
   *   alpha?: number,
   *   elapsedSec: number,
   *   gameState: import('../core/GameState.js').GameState,
   *   activeLevel: Object,
   *   world?: import('../engine/EngineWorld.js').EngineWorld,
   * }} frame
   */
  render({ alpha = 1, elapsedSec, gameState, activeLevel, world }) {
    this.canvasManager.beginFrame();
    const ctx = this.ctx;

    const primaryFw = world?.flywheels?.getPrimary();
    const tachometerRatio = primaryFw ? primaryFw.getNormalizedSpeed() : 0;
    const tachometerRpm = primaryFw ? primaryFw.getRpm() : 0;

    this.terrace.render(ctx, {
      elapsedSec,
      ambiance: activeLevel?.ambiance,
      tachometerRatio,
      tachometerRpm,
    });

    const showWorld =
      world &&
      (gameState.is(GAME_STATES.PLAYING) ||
        gameState.is(GAME_STATES.PAUSED) ||
        gameState.is(GAME_STATES.WON) ||
        gameState.is(GAME_STATES.LOST));

    if (showWorld) {
      world.render(ctx, alpha);
      this._renderWorkbenchBanner(ctx, activeLevel);
    }
  }

  _renderWorkbenchBanner(ctx, level) {
    if (!level) return;

    const cardW = 470;
    const cardH = 62;
    const x = (this.canvasManager.logicalWidth - cardW) / 2;
    const y = 20;

    ctx.save();
    ctx.fillStyle = 'rgba(247, 242, 230, 0.88)';
    ctx.strokeStyle = 'rgba(125, 91, 59, 0.42)';
    ctx.lineWidth = 1.4;
    this._roundRect(ctx, x, y, cardW, cardH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#242b24';
    ctx.font = '700 15px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      `${level.code} · ${level.title} — Engine Calibration Rig`,
      x + cardW / 2,
      y + 26
    );

    ctx.fillStyle = '#5a6358';
    ctx.font = '500 11.5px "Segoe UI", sans-serif';
    ctx.fillText(
      'A/D or Arrow Keys: Spin · Click Valve/Clutch · Drag Stone for Collision Test',
      x + cardW / 2,
      y + 46
    );
    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
