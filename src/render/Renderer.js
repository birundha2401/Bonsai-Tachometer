import { GAME_STATES } from '../config/constants.js';
import { TerraceRenderer } from './TerraceRenderer.js';

/**
 * Main render pipeline coordinating CanvasManager, TerraceRenderer,
 * and state-aware stage shell rendering.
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
   * @param {import('../config/levels.js').LEVEL_MANIFEST[number]} activeLevel
   */
  update(dt, activeLevel) {
    const wind = activeLevel?.ambiance?.windIntensity ?? 0.35;
    this.terrace.update(dt, wind);
  }

  /**
   * Render one frame in logical 1280x720 coordinates.
   * @param {{
   *   elapsedSec: number,
   *   gameState: import('../core/GameState.js').GameState,
   *   activeLevel: Object,
   * }} frame
   */
  render({ elapsedSec, gameState, activeLevel }) {
    this.canvasManager.beginFrame();
    const ctx = this.ctx;

    this.terrace.render(ctx, {
      elapsedSec,
      ambiance: activeLevel?.ambiance,
    });

    if (gameState.is(GAME_STATES.STAGE_READY)) {
      this._renderStageBlueprintPlaque(ctx, activeLevel);
    }
  }

  /**
   * Minimalist in-canvas stage plaque when viewing an active stage shell.
   * Confirms level/state architecture without implementing gameplay mechanics.
   */
  _renderStageBlueprintPlaque(ctx, level) {
    if (!level) return;

    const cardW = 460;
    const cardH = 104;
    const x = (this.canvasManager.logicalWidth - cardW) / 2;
    const y = 32;

    ctx.save();
    ctx.fillStyle = 'rgba(247, 242, 230, 0.9)';
    ctx.strokeStyle = 'rgba(125, 91, 59, 0.45)';
    ctx.lineWidth = 1.5;

    this._roundRect(ctx, x, y, cardW, cardH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#7d5b3b';
    ctx.font = '700 12px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      `${level.code}  ·  ${level.tier.toUpperCase()}  ·  SCALE ${level.difficultyScale.toFixed(2)}×`,
      x + cardW / 2,
      y + 28
    );

    ctx.fillStyle = '#242b24';
    ctx.font = '700 22px Georgia, serif';
    ctx.fillText(level.title, x + cardW / 2, y + 58);

    ctx.fillStyle = '#5a6358';
    ctx.font = '500 13px "Segoe UI", sans-serif';
    ctx.fillText('Stage Shell Ready — Gameplay Mechanics & Entities Pending', x + cardW / 2, y + 84);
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
