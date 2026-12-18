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
      if (gameState.is(GAME_STATES.WON)) {
        this._renderVictoryAura(ctx, elapsedSec, gameState.elapsedInState);
      }
    }
  }

  _renderVictoryAura(ctx, elapsedSec, stateTime) {
    const fade = Math.min(1, stateTime / 0.65);
    const w = this.canvasManager.logicalWidth;
    const h = this.canvasManager.logicalHeight;

    ctx.save();
    // Warm sunlit equilibrium bloom behind bonsai centerpiece
    const bloom = ctx.createRadialGradient(640, 310, 30, 640, 310, 420);
    bloom.addColorStop(0, `rgba(255, 244, 206, ${(0.28 * fade).toFixed(3)})`);
    bloom.addColorStop(0.55, `rgba(230, 180, 92, ${(0.12 * fade).toFixed(3)})`);
    bloom.addColorStop(1, 'rgba(230, 180, 92, 0)');
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, w, h);

    // Floating sakura celebration petals
    for (let i = 0; i < 14; i++) {
      const t = elapsedSec * (0.45 + (i % 4) * 0.12) + i * 0.7;
      const px = ((i * 97 + t * 44) % (w + 40)) - 20;
      const py = ((i * 67 + t * 38) % (h - 80)) + 20;
      const rot = t * 1.6 + i;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.globalAlpha = fade * (0.55 + 0.3 * Math.sin(elapsedSec * 2 + i));
      ctx.fillStyle = i % 3 === 0 ? '#f6d4d8' : '#fae8ea';
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.5, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _renderRedlineScreenAlert(ctx, elapsedSec, redlineProgress) {
    const w = this.canvasManager.logicalWidth;
    const h = this.canvasManager.logicalHeight;
    const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 10);
    const intensity = 0.18 + Math.min(1, redlineProgress) * 0.25 + pulse * 0.12;

    ctx.save();
    // Soft radial crimson overheat vignette around frame perimeter
    const vignette = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.36, w * 0.5, h * 0.5, w * 0.62);
    vignette.addColorStop(0, 'rgba(214, 69, 58, 0)');
    vignette.addColorStop(1, `rgba(214, 69, 58, ${intensity.toFixed(3)})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = `rgba(214, 69, 58, ${(0.55 + pulse * 0.35).toFixed(2)})`;
    ctx.lineWidth = 8 + pulse * 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // Compact overheat warning meter at top-right
    const boxW = 228;
    const boxH = 46;
    const bx = w - boxW - 44;
    const by = 22;

    ctx.fillStyle = 'rgba(142, 34, 26, 0.94)';
    this._roundRect(ctx, bx, by, boxW, boxH, 8);
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 209, 102, ${(0.35 + pulse * 0.45).toFixed(2)})`;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Pulsing warning beacon dot
    ctx.fillStyle = pulse > 0.5 ? '#ffd166' : '#ff7b72';
    ctx.beginPath();
    ctx.arc(bx + 16, by + 15, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff3ef';
    ctx.font = '700 10.5px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('REDLINE OVERHEAT WARNING', bx + boxW / 2 + 6, by + 18);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(bx + 14, by + 27, boxW - 28, 8);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(bx + 14, by + 27, (boxW - 28) * Math.min(1, redlineProgress), 8);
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
