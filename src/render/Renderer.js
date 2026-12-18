import { GAME_STATES, PHYSICS, TERRACE_PALETTE } from '../config/constants.js';
import { TerraceRenderer } from './TerraceRenderer.js';

/**
 * Main render pipeline coordinating CanvasManager, TerraceRenderer,
 * EngineWorld entities, redline visual alerts, and state-aware banners.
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

  reset() {
    this.terrace.reset();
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

    const showWorld =
      world &&
      (gameState.is(GAME_STATES.PLAYING) ||
        gameState.is(GAME_STATES.PAUSED) ||
        gameState.is(GAME_STATES.WON) ||
        gameState.is(GAME_STATES.LOST));

    const monitored = world?.flywheels?.getById('fw-aux') || world?.flywheels?.getPrimary();
    const snapshot = showWorld ? world.getHudSnapshot() : null;
    const maxRpm = monitored ? monitored.maxRpm : PHYSICS.DEFAULT_MAX_RPM;
    const redlineRatio = monitored
      ? monitored.redlineRpm / Math.max(1, maxRpm)
      : PHYSICS.DEFAULT_REDLINE_RPM / PHYSICS.DEFAULT_MAX_RPM;

    this.terrace.render(ctx, {
      elapsedSec,
      ambiance: activeLevel?.ambiance,
      tachometerRatio: monitored ? monitored.getNormalizedSpeed() : 0,
      tachometerRpm: monitored ? monitored.getRpm() : 0,
      warningLevel: snapshot?.warningLevel || 'normal',
      redlineRatio,
      targetBand: snapshot?.targetBand || activeLevel?.targetRpmBand || null,
      maxRpm,
      showStaticFoliage: !showWorld,
    });

    if (showWorld) {
      world.render(ctx, alpha);
      this._renderWorkbenchBanner(ctx, activeLevel, snapshot);
      if (snapshot?.warningLevel === 'redline') {
        this._renderRedlineScreenAlert(ctx, elapsedSec, snapshot.redlineProgress);
      }
    }
  }

  _renderRedlineScreenAlert(ctx, elapsedSec, redlineProgress) {
    const pulse = 0.14 + 0.14 * Math.sin(elapsedSec * 10);
    ctx.save();
    ctx.strokeStyle = `rgba(214, 69, 58, ${0.55 + pulse})`;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, this.canvasManager.logicalWidth - 10, this.canvasManager.logicalHeight - 10);

    // Compact overheat warning meter at top-right
    const boxW = 220;
    const boxH = 44;
    const bx = this.canvasManager.logicalWidth - boxW - 44;
    const by = 22;

    ctx.fillStyle = 'rgba(154, 41, 32, 0.92)';
    this._roundRect(ctx, bx, by, boxW, boxH, 8);
    ctx.fill();

    ctx.fillStyle = '#fff3ef';
    ctx.font = '700 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('! REDLINE OVERHEAT WARNING !', bx + boxW / 2, by + 18);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(bx + 14, by + 26, boxW - 28, 8);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(bx + 14, by + 26, (boxW - 28) * Math.min(1, redlineProgress), 8);
    ctx.restore();
  }

  _renderWorkbenchBanner(ctx, level, snapshot) {
    if (!level) return;

    const cardW = 540;
    const cardH = 66;
    const x = (this.canvasManager.logicalWidth - cardW) / 2;
    const y = 18;

    ctx.save();
    ctx.fillStyle = 'rgba(247, 242, 230, 0.9)';
    ctx.strokeStyle =
      snapshot?.sensorInBand ? TERRACE_PALETTE.mossBright : 'rgba(125, 91, 59, 0.42)';
    ctx.lineWidth = snapshot?.sensorInBand ? 2.2 : 1.4;
    this._roundRect(ctx, x, y, cardW, cardH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#242b24';
    ctx.font = '700 14.5px Georgia, serif';
    ctx.textAlign = 'center';
    const eqStatus = snapshot?.sensorInBand
      ? ` · EQUILIBRIUM ${Math.round((snapshot.equilibriumProgress || 0) * 100)}%`
      : '';
    ctx.fillText(
      `${level.code} · ${level.title} — Mechanics Rig${eqStatus}`,
      x + cardW / 2,
      y + 25
    );

    ctx.fillStyle = '#5a6358';
    ctx.font = '600 11px "Segoe UI", sans-serif';
    ctx.fillText(
      'Click Canopy [1/2/3] to Prune · W/S Governor · Q/E Ratio · Space Clutch · A/D Trim',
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
