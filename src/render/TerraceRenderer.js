import { CANVAS_HEIGHT, CANVAS_WIDTH, TERRACE_PALETTE } from '../config/constants.js';

const SKY_PRESETS = Object.freeze({
  morning: ['#d4e3d6', '#efe7cf', '#f4dab3'],
  breeze: ['#cde0dc', '#eaf0df', '#f2e0bd'],
  noon: ['#c7dde4', '#e8efe2', '#f3e5c7'],
  golden: ['#cfcfbf', '#edd6b2', '#efb987'],
  dusk: ['#7d8896', '#c9a99c', '#eab78c'],
});

/**
 * Renders the miniature bonsai terrace visual theme.
 * Static scenery is cached onto an offscreen canvas per sky preset for 60 FPS efficiency,
 * while foliage breeze, ambient motes, lantern glow, and instrument bezel animate live.
 */
export class TerraceRenderer {
  constructor() {
    this.width = CANVAS_WIDTH;
    this.height = CANVAS_HEIGHT;

    this._cacheCanvas = document.createElement('canvas');
    this._cacheCanvas.width = this.width;
    this._cacheCanvas.height = this.height;
    this._cacheCtx = this._cacheCanvas.getContext('2d');
    this._cachedTint = null;

    this.motes = this._createMotes(40);
    this._needleRatio = 0;
    this._lastNeedleTime = null;
  }

  reset() {
    this._needleRatio = 0;
    this._lastNeedleTime = null;
  }

  _createMotes(count) {
    const items = [];
    for (let i = 0; i < count; i++) {
      items.push({
        x: ((i * 197) % this.width),
        y: ((i * 113) % (this.height - 120)),
        radius: 1.5 + (i % 4) * 0.7,
        speedX: 10 + (i % 5) * 4.5,
        speedY: 4 + (i % 3) * 2.5,
        phase: i * 0.7,
        isBlossom: i % 5 === 0,
      });
    }
    return items;
  }

  /**
   * Update ambient terrace particle motion.
   * @param {number} dt
   * @param {number} windIntensity
   */
  update(dt, windIntensity = 0.35) {
    const windFactor = 0.5 + windIntensity * 1.4;
    for (const mote of this.motes) {
      mote.x += mote.speedX * windFactor * dt;
      mote.y += (mote.speedY + Math.sin(mote.phase) * 4) * dt;
      mote.phase += dt * 1.6;

      if (mote.x > this.width + 20) mote.x = -20;
      if (mote.y > this.height - 90) {
        mote.y = -12;
        mote.x = (mote.x + 173) % this.width;
      }
    }
  }

  /**
   * Render complete terrace backdrop and subtle atmospheric elements.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{
   *   elapsedSec: number,
   *   ambiance?: { skyTint?: string, windIntensity?: number, moteCount?: number },
   *   tachometerRatio?: number,
   *   tachometerRpm?: number,
   *   warningLevel?: 'normal' | 'caution' | 'redline',
   *   redlineRatio?: number,
   *   targetBand?: { min: number, max: number } | null,
   *   maxRpm?: number,
   *   showStaticFoliage?: boolean,
   * }} options
   */
  render(
    ctx,
    {
      elapsedSec,
      ambiance = {},
      tachometerRatio = 0,
      tachometerRpm = 0,
      warningLevel = 'normal',
      redlineRatio = 0.82,
      targetBand = null,
      maxRpm = 300,
      showStaticFoliage = true,
    }
  ) {
    const tint = ambiance.skyTint || 'morning';
    const wind = ambiance.windIntensity ?? 0.35;
    const moteCount = Math.min(this.motes.length, ambiance.moteCount ?? 18);

    if (this._cachedTint !== tint) {
      this._buildStaticTerraceCache(tint);
      this._cachedTint = tint;
    }

    ctx.drawImage(this._cacheCanvas, 0, 0);
    this._drawLanternGlow(ctx, elapsedSec);
    this._drawBonsaiTree(ctx, elapsedSec, wind, showStaticFoliage);
    this._drawMotes(ctx, moteCount, elapsedSec);
    this._drawTachometerMotif(ctx, elapsedSec, {
      ratio: tachometerRatio,
      rpm: tachometerRpm,
      warningLevel,
      redlineRatio,
      targetBand,
      maxRpm,
    });
  }

  _buildStaticTerraceCache(tint) {
    const ctx = this._cacheCtx;
    const [top, mid, horizon] = SKY_PRESETS[tint] || SKY_PRESETS.morning;

    // 1. Atmospheric sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 470);
    skyGrad.addColorStop(0, top);
    skyGrad.addColorStop(0.58, mid);
    skyGrad.addColorStop(1, horizon);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Soft sun halo
    const sunGrad = ctx.createRadialGradient(930, 170, 12, 930, 170, 210);
    sunGrad.addColorStop(0, 'rgba(255, 248, 224, 0.72)');
    sunGrad.addColorStop(0.4, 'rgba(255, 236, 194, 0.24)');
    sunGrad.addColorStop(1, 'rgba(255, 236, 194, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(700, 0, 500, 400);

    // 2. Distant layered ridge silhouettes
    this._drawMountainLayer(ctx, 320, 44, TERRACE_PALETTE.mountainFar, 0.55);
    this._drawMountainLayer(ctx, 368, 32, TERRACE_PALETTE.mountainNear, 0.72);

    // 3. Bamboo garden privacy fence along terrace edge
    this._drawBambooFence(ctx);

    // 4. Raked karesansui gravel courtyard
    ctx.fillStyle = TERRACE_PALETTE.gravelLight;
    ctx.fillRect(0, 435, this.width, 130);

    ctx.strokeStyle = TERRACE_PALETTE.gravelShadow;
    ctx.lineWidth = 2;
    for (let y = 452; y < 556; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= this.width; x += 64) {
        const wave = Math.sin(x * 0.014 + y * 0.08) * 3;
        ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }

    // Concentric gravel rings around centerpiece plinth
    for (let r = 135; r <= 195; r += 16) {
      ctx.beginPath();
      ctx.ellipse(640, 520, r * 1.45, r * 0.34, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    }

    // 5. Foreground Hinoki wood terrace deck
    const deckY = 550;
    const deckGrad = ctx.createLinearGradient(0, deckY, 0, this.height);
    deckGrad.addColorStop(0, TERRACE_PALETTE.hinokiLight);
    deckGrad.addColorStop(0.35, TERRACE_PALETTE.hinokiMid);
    deckGrad.addColorStop(1, TERRACE_PALETTE.hinokiDark);
    ctx.fillStyle = deckGrad;
    ctx.fillRect(0, deckY, this.width, this.height - deckY);

    // Slatted deck seams & perspective grain
    ctx.strokeStyle = 'rgba(68, 45, 25, 0.36)';
    ctx.lineWidth = 2;
    for (const y of [578, 612, 652, 696]) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }

    // 6. Stone lantern (Toro) on right terrace edge
    this._drawStoneLantern(ctx, 1065, 470);

    // 7. Miniature cedar display stand + glazed ceramic bonsai pot (centerpiece)
    this._drawDisplayPlinthAndPot(ctx, 640, 540);

    // 8. Subtle left shoji/cedar architectural frame post
    ctx.fillStyle = '#4e3927';
    ctx.fillRect(0, 0, 26, this.height);
    ctx.fillRect(this.width - 26, 0, 26, this.height);
    ctx.fillStyle = 'rgba(225, 195, 152, 0.18)';
    ctx.fillRect(26, 0, 4, this.height);
    ctx.fillRect(this.width - 30, 0, 4, this.height);
  }

  _drawMountainLayer(ctx, baseY, amp, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 450);
    for (let x = 0; x <= this.width; x += 40) {
      const h =
        Math.sin(x * 0.0055) * amp +
        Math.cos(x * 0.013 + 1.2) * (amp * 0.45);
      ctx.lineTo(x, baseY - h);
    }
    ctx.lineTo(this.width, 450);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawBambooFence(ctx) {
    const topY = 365;
    const bottomY = 438;
    ctx.save();
    for (let x = 36; x < this.width - 36; x += 28) {
      ctx.fillStyle = x % 56 === 0 ? '#8c9668' : '#7b8759';
      ctx.fillRect(x, topY, 10, bottomY - topY);
      ctx.fillStyle = 'rgba(40, 48, 30, 0.35)';
      ctx.fillRect(x + 7, topY, 3, bottomY - topY);
    }
    // Horizontal bamboo rail
    ctx.fillStyle = '#6c774d';
    ctx.fillRect(26, topY + 18, this.width - 52, 7);
    ctx.fillRect(26, bottomY - 18, this.width - 52, 7);
    ctx.restore();
  }

  _drawStoneLantern(ctx, cx, baseY) {
    ctx.save();
    ctx.fillStyle = TERRACE_PALETTE.stoneDark;
    // Pedestal & post
    ctx.fillRect(cx - 28, baseY - 12, 56, 14);
    ctx.fillRect(cx - 12, baseY - 68, 24, 56);
    // Firebox platform
    ctx.fillStyle = TERRACE_PALETTE.stoneMid;
    ctx.fillRect(cx - 24, baseY - 80, 48, 12);
    // Firebox pillars
    ctx.fillStyle = TERRACE_PALETTE.stoneDark;
    ctx.fillRect(cx - 18, baseY - 112, 8, 32);
    ctx.fillRect(cx + 10, baseY - 112, 8, 32);
    // Curved pagoda roof
    ctx.beginPath();
    ctx.moveTo(cx - 38, baseY - 110);
    ctx.quadraticCurveTo(cx, baseY - 144, cx + 38, baseY - 110);
    ctx.closePath();
    ctx.fill();
    // Finial knob
    ctx.beginPath();
    ctx.arc(cx, baseY - 134, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawDisplayPlinthAndPot(ctx, cx, baseY) {
    ctx.save();
    // Drop shadow on gravel/deck border
    ctx.fillStyle = 'rgba(26, 30, 24, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 26, 175, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Low hinoki display stand (kadan)
    ctx.fillStyle = '#5c3f26';
    ctx.fillRect(cx - 145, baseY + 4, 290, 14);
    ctx.fillRect(cx - 126, baseY + 18, 22, 12);
    ctx.fillRect(cx + 104, baseY + 18, 22, 12);

    // Glazed ceramic bonsai pot (suiban)
    ctx.fillStyle = TERRACE_PALETTE.ceramicPot;
    ctx.beginPath();
    ctx.moveTo(cx - 118, baseY - 46);
    ctx.lineTo(cx + 118, baseY - 46);
    ctx.lineTo(cx + 98, baseY + 4);
    ctx.lineTo(cx - 98, baseY + 4);
    ctx.closePath();
    ctx.fill();

    // Pot rim
    ctx.fillStyle = TERRACE_PALETTE.ceramicRim;
    ctx.fillRect(cx - 124, baseY - 54, 248, 10);

    // Moss mound inside pot
    ctx.fillStyle = TERRACE_PALETTE.mossDeep;
    ctx.beginPath();
    ctx.ellipse(cx, baseY - 54, 108, 15, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawLanternGlow(ctx, elapsedSec) {
    const pulse = 0.5 + Math.sin(elapsedSec * 2.1) * 0.12;
    const cx = 1065;
    const cy = 374;
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 48);
    glow.addColorStop(0, `rgba(255, 222, 148, ${0.85 * pulse})`);
    glow.addColorStop(0.35, `rgba(244, 178, 86, ${0.35 * pulse})`);
    glow.addColorStop(1, 'rgba(244, 178, 86, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 52, cy - 52, 104, 104);
  }

  _drawBonsaiTree(ctx, elapsedSec, wind, showStaticFoliage = true) {
    const cx = 640;
    const rootY = 486;
    const swayPhase = elapsedSec * (1.2 + wind * 1.4);
    const sway = Math.sin(swayPhase) * (2.5 + wind * 5);
    const secondarySway = Math.sin(swayPhase + 0.9) * (1.4 + wind * 3.2);

    ctx.save();
    // Sculpted S-curve trunk
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = TERRACE_PALETTE.trunkBark;
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.moveTo(cx - 8, rootY);
    ctx.bezierCurveTo(cx - 48, rootY - 62, cx + 44, rootY - 125, cx + 6 + sway * 0.35, rootY - 190);
    ctx.stroke();

    // Subtle bark highlight
    ctx.strokeStyle = TERRACE_PALETTE.trunkHighlight;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(cx - 12, rootY - 8);
    ctx.bezierCurveTo(cx - 46, rootY - 64, cx + 38, rootY - 124, cx + 4 + sway * 0.35, rootY - 184);
    ctx.stroke();

    // Secondary branches reaching toward the interactive canopy pad anchors
    ctx.strokeStyle = TERRACE_PALETTE.trunkBark;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(cx - 14, rootY - 96);
    ctx.quadraticCurveTo(cx - 72, rootY - 118, cx - 105 + sway * 0.5 + secondarySway * 0.25, rootY - 134);
    ctx.moveTo(cx + 16, rootY - 134);
    ctx.quadraticCurveTo(cx + 78, rootY - 148, cx + 114 + sway * 0.5 - secondarySway * 0.25, rootY - 162);
    ctx.stroke();

    if (showStaticFoliage) {
      this._drawFoliagePad(ctx, cx - 112 + sway * 0.65, rootY - 136, 72, 26);
      this._drawFoliagePad(ctx, cx + 118 + sway * 0.65, rootY - 164, 78, 28);
      this._drawFoliagePad(ctx, cx + 6 + sway * 0.8, rootY - 212, 108, 38);
      this._drawFoliagePad(ctx, cx - 22 + sway * 0.9, rootY - 238, 66, 24);
    }
    ctx.restore();
  }

  _drawFoliagePad(ctx, x, y, rx, ry) {
    ctx.fillStyle = TERRACE_PALETTE.mossDeep;
    ctx.beginPath();
    ctx.ellipse(x, y + 6, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = TERRACE_PALETTE.mossMid;
    ctx.beginPath();
    ctx.ellipse(x - rx * 0.08, y, rx * 0.92, ry * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = TERRACE_PALETTE.mossBright;
    ctx.beginPath();
    ctx.ellipse(x - rx * 0.14, y - ry * 0.24, rx * 0.68, ry * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawMotes(ctx, count, elapsedSec) {
    ctx.save();
    for (let i = 0; i < count; i++) {
      const m = this.motes[i];
      const alpha = 0.32 + Math.sin(elapsedSec * 1.4 + m.phase) * 0.18;
      ctx.fillStyle = m.isBlossom
        ? `rgba(248, 214, 218, ${alpha})`
        : `rgba(255, 246, 214, ${alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Brass-and-washi tachometer dial in the bottom-left foreground.
   * Renders target band arc, redline hazard zone, live needle, and redline warning lamp.
   */
  _drawTachometerMotif(
    ctx,
    elapsedSec,
    {
      ratio = 0,
      rpm = 0,
      warningLevel = 'normal',
      redlineRatio = 0.82,
      targetBand = null,
      maxRpm = 300,
    } = {}
  ) {
    const cx = 132;
    const cy = 610;
    const radius = 64;
    const clampedRatio = Math.max(0, Math.min(1, ratio));
    const isRedline = warningLevel === 'redline';
    const isCaution = warningLevel === 'caution';

    const startAngle = Math.PI * 0.78;
    const endAngle = Math.PI * 2.22;
    const sweepSpan = endAngle - startAngle;

    ctx.save();
    // Pulsing hazard halo when at redline
    if (isRedline) {
      const pulse = 0.45 + 0.45 * Math.sin(elapsedSec * 12);
      ctx.strokeStyle = `rgba(214, 69, 58, ${pulse})`;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 11, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Bezel shadow
    ctx.fillStyle = 'rgba(20, 24, 18, 0.35)';
    ctx.beginPath();
    ctx.arc(cx + 3, cy + 5, radius + 6, 0, Math.PI * 2);
    ctx.fill();

    // Brass outer ring
    ctx.fillStyle = isRedline ? TERRACE_PALETTE.redline : TERRACE_PALETTE.brassRim;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
    ctx.fill();

    // Ivory dial face
    ctx.fillStyle = TERRACE_PALETTE.brassFace;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 3, 0, Math.PI * 2);
    ctx.fill();

    // Target equilibrium green arc (if provided)
    if (targetBand && maxRpm > 0) {
      const tMin = Math.max(0, Math.min(1, targetBand.min / maxRpm));
      const tMax = Math.max(0, Math.min(1, targetBand.max / maxRpm));
      ctx.strokeStyle = 'rgba(94, 140, 82, 0.55)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        radius - 11,
        startAngle + sweepSpan * tMin,
        startAngle + sweepSpan * tMax
      );
      ctx.stroke();
    }

    // Redline danger zone arc
    ctx.strokeStyle = 'rgba(214, 69, 58, 0.65)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(
      cx,
      cy,
      radius - 11,
      startAngle + sweepSpan * redlineRatio,
      endAngle
    );
    ctx.stroke();

    // Dial tick marks (240 deg sweep)
    const ticks = 12;
    for (let i = 0; i <= ticks; i++) {
      const t = i / ticks;
      const angle = startAngle + sweepSpan * t;
      const inner = i % 3 === 0 ? radius - 16 : radius - 11;
      const outer = radius - 6;
      ctx.strokeStyle = t >= redlineRatio ? TERRACE_PALETTE.redline : TERRACE_PALETTE.inkDark;
      ctx.lineWidth = i % 3 === 0 ? 2.2 : 1.3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
      ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
      ctx.stroke();
    }

    // Live needle angle smoothly eased toward flywheel speed (+ vibration at redline)
    const dt =
      this._lastNeedleTime === null
        ? 0
        : Math.min(0.05, Math.max(0, elapsedSec - this._lastNeedleTime));
    this._lastNeedleTime = elapsedSec;
    if (dt > 0) {
      const alpha = 1 - Math.exp(-14 * dt);
      this._needleRatio += (clampedRatio - this._needleRatio) * alpha;
    } else {
      this._needleRatio = clampedRatio;
    }

    const sweepAngle = startAngle + sweepSpan * this._needleRatio;
    const jitter = isRedline ? Math.sin(elapsedSec * 38) * 0.045 : Math.sin(elapsedSec * 1.5) * 0.01;
    const needleAngle = sweepAngle + jitter;
    ctx.strokeStyle = isRedline ? TERRACE_PALETTE.redline : '#b85a42';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(
      cx + Math.cos(needleAngle) * (radius - 16),
      cy + Math.sin(needleAngle) * (radius - 16)
    );
    ctx.stroke();

    // Center cap + live RPM readout + status lamp
    ctx.fillStyle = TERRACE_PALETTE.inkDark;
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isRedline
      ? TERRACE_PALETTE.redline
      : isCaution
        ? TERRACE_PALETTE.amberWarn
        : 'rgba(35, 42, 35, 0.85)';
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(rpm)} RPM`, cx, cy + 27);

    if (isRedline || isCaution) {
      ctx.fillText(isRedline ? 'REDLINE' : 'CAUTION', cx, cy + 39);
    }
    ctx.restore();
  }
}
