import { GOVERNOR_NOTCHES, PHYSICS, SHAFT_RATIOS, TERRACE_PALETTE } from '../config/constants.js';
import { clamp, pointInRect } from '../physics/Collision.js';

/**
 * Interactive Brass Shaft Governor & Ratio Control Deck rendered on the terrace deck.
 * Lets players govern shaft drive speed via mouse drag/click or keyboard notches,
 * plus adjust coupled shaft gear ratio and clutch state cleanly.
 */
export class GovernorControl {
  /**
   * @param {{
   *   x?: number,
   *   y?: number,
   *   targetShaft: import('./Shaft.js').Shaft,
   *   initialNotchIndex?: number,
   * }} config
   */
  constructor(config) {
    this.x = config.x ?? 268;
    this.y = config.y ?? 548;
    this.width = 230;
    this.height = 132;

    this.targetShaft = config.targetShaft;
    this.notchIndex = clamp(
      config.initialNotchIndex ?? 2,
      0,
      GOVERNOR_NOTCHES.length - 1
    );
    this.draggingSlider = false;
    this._dragStartNotch = this.notchIndex;
    this.hoveredControl = null; // 'slider' | 'ratioDown' | 'ratioUp' | 'clutch' | null

    this.syncShaftGovernor();
  }

  getNotchValue() {
    return GOVERNOR_NOTCHES[this.notchIndex] ?? 0;
  }

  syncShaftGovernor() {
    if (!this.targetShaft) return;
    this.targetShaft.setGovernorDrive(this.getNotchValue());
  }

  /** Step governor notch by +1 or -1. Returns true if notch changed. */
  stepNotch(delta) {
    const next = clamp(this.notchIndex + delta, 0, GOVERNOR_NOTCHES.length - 1);
    if (next === this.notchIndex) return false;
    this.notchIndex = next;
    this.syncShaftGovernor();
    return true;
  }

  setNotchIndex(idx) {
    const next = clamp(idx, 0, GOVERNOR_NOTCHES.length - 1);
    if (next === this.notchIndex) return false;
    this.notchIndex = next;
    this.syncShaftGovernor();
    return true;
  }

  clearHover() {
    this.hoveredControl = null;
  }

  _getSliderRect() {
    return { x: this.x + 10, y: this.y + 40, width: this.width - 20, height: 32 };
  }

  _getRatioDownRect() {
    return { x: this.x + 18, y: this.y + 88, width: 34, height: 26 };
  }

  _getRatioUpRect() {
    return { x: this.x + 114, y: this.y + 88, width: 34, height: 26 };
  }

  _getClutchRect() {
    return { x: this.x + 156, y: this.y + 88, width: 56, height: 26 };
  }

  _notchFromPointerX(px) {
    const slider = this._getSliderRect();
    const pad = 12;
    const usable = slider.width - pad * 2;
    const t = clamp((px - (slider.x + pad)) / usable, 0, 1);
    return Math.round(t * (GOVERNOR_NOTCHES.length - 1));
  }

  /**
   * Handle mouse hover, click, and drag interactions on the governor deck.
   * Commits move consumption only when a notch, ratio, or clutch actually changes.
   */
  handlePointer(pointer, { canSpendMove, onGovernorCommit, onRatioShift, onClutchToggle } = {}) {
    if (this.draggingSlider) {
      if (pointer.isDown) {
        this.setNotchIndex(this._notchFromPointerX(pointer.x));
      } else {
        this.draggingSlider = false;
        if (this.notchIndex !== this._dragStartNotch) {
          if (canSpendMove && !canSpendMove(1)) {
            this.setNotchIndex(this._dragStartNotch);
          } else if (onGovernorCommit) {
            onGovernorCommit(this.notchIndex, this.getNotchValue());
          }
        }
      }
      return;
    }

    if (!pointer.inside) {
      this.hoveredControl = null;
      return;
    }

    const sliderRect = this._getSliderRect();
    const downRect = this._getRatioDownRect();
    const upRect = this._getRatioUpRect();
    const clutchRect = this._getClutchRect();

    if (pointInRect(pointer.x, pointer.y, sliderRect)) {
      this.hoveredControl = 'slider';
    } else if (pointInRect(pointer.x, pointer.y, downRect)) {
      this.hoveredControl = 'ratioDown';
    } else if (pointInRect(pointer.x, pointer.y, upRect)) {
      this.hoveredControl = 'ratioUp';
    } else if (pointInRect(pointer.x, pointer.y, clutchRect)) {
      this.hoveredControl = 'clutch';
    } else {
      this.hoveredControl = null;
    }

    if (!pointer.justPressed || !this.hoveredControl) return;

    if (this.hoveredControl === 'slider') {
      if (canSpendMove && !canSpendMove(1)) return;
      this.draggingSlider = true;
      this._dragStartNotch = this.notchIndex;
      this.setNotchIndex(this._notchFromPointerX(pointer.x));
    } else if (this.hoveredControl === 'ratioDown') {
      if (canSpendMove && !canSpendMove(1)) return;
      if (this.targetShaft?.stepGearRatio(-1) && onRatioShift) {
        onRatioShift(this.targetShaft.gearRatio);
      }
    } else if (this.hoveredControl === 'ratioUp') {
      if (canSpendMove && !canSpendMove(1)) return;
      if (this.targetShaft?.stepGearRatio(1) && onRatioShift) {
        onRatioShift(this.targetShaft.gearRatio);
      }
    } else if (this.hoveredControl === 'clutch') {
      if (canSpendMove && !canSpendMove(1)) return;
      if (this.targetShaft) {
        this.targetShaft.engaged = !this.targetShaft.engaged;
        if (onClutchToggle) {
          onClutchToggle(this.targetShaft.engaged);
        }
      }
    }
  }

  render(ctx) {
    const { x, y, width, height } = this;
    const slider = this._getSliderRect();
    const downRect = this._getRatioDownRect();
    const upRect = this._getRatioUpRect();
    const clutchRect = this._getClutchRect();
    const ratio = this.targetShaft?.gearRatio ?? 1.0;
    const engaged = this.targetShaft?.engaged ?? true;

    ctx.save();

    // Washi & cedar panel
    ctx.fillStyle = 'rgba(247, 242, 230, 0.93)';
    ctx.strokeStyle = 'rgba(125, 91, 59, 0.52)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, width, height, 10);
    } else {
      ctx.rect(x, y, width, height);
    }
    ctx.fill();
    ctx.stroke();

    // Header text
    ctx.fillStyle = TERRACE_PALETTE.inkDark;
    ctx.font = '700 11px Consolas, monospace';
    ctx.textAlign = 'left';
    const pct = Math.round(this.getNotchValue() * 100);
    ctx.fillText(`SHAFT GOVERNOR · ${pct}%`, x + 16, y + 24);

    // Governor track + notches
    const pad = 12;
    const trackX = slider.x + pad;
    const trackW = slider.width - pad * 2;
    const trackY = slider.y + slider.height * 0.5;

    ctx.strokeStyle = 'rgba(71, 79, 75, 0.35)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(trackX, trackY);
    ctx.lineTo(trackX + trackW, trackY);
    ctx.stroke();

    const activeRatio = this.notchIndex / (GOVERNOR_NOTCHES.length - 1);
    ctx.strokeStyle =
      pct >= 75 ? TERRACE_PALETTE.amberWarn : TERRACE_PALETTE.mossBright;
    ctx.beginPath();
    ctx.moveTo(trackX, trackY);
    ctx.lineTo(trackX + trackW * activeRatio, trackY);
    ctx.stroke();

    for (let i = 0; i < GOVERNOR_NOTCHES.length; i++) {
      const nx = trackX + (trackW * i) / (GOVERNOR_NOTCHES.length - 1);
      ctx.fillStyle = i <= this.notchIndex ? TERRACE_PALETTE.brassRim : '#8c9288';
      ctx.beginPath();
      ctx.arc(nx, trackY, 3.5, 0, PHYSICS.TWO_PI);
      ctx.fill();
    }

    // Brass knob
    const knobX = trackX + trackW * activeRatio;
    ctx.fillStyle =
      this.hoveredControl === 'slider' || this.draggingSlider
        ? TERRACE_PALETTE.brassBright
        : TERRACE_PALETTE.brassRim;
    ctx.beginPath();
    ctx.arc(knobX, trackY, 10, 0, PHYSICS.TWO_PI);
    ctx.fill();
    ctx.strokeStyle = TERRACE_PALETTE.inkDark;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Ratio -/+ & Clutch buttons
    this._drawMiniButton(ctx, downRect, 'Q-', this.hoveredControl === 'ratioDown', ratio <= SHAFT_RATIOS[0]);
    this._drawMiniButton(
      ctx,
      upRect,
      'E+',
      this.hoveredControl === 'ratioUp',
      ratio >= SHAFT_RATIOS[SHAFT_RATIOS.length - 1]
    );

    ctx.fillStyle = TERRACE_PALETTE.inkDark;
    ctx.font = '700 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${ratio.toFixed(2)}×`, (downRect.x + downRect.width + upRect.x) * 0.5, upRect.y + 17);

    // Clutch button
    ctx.fillStyle = engaged ? TERRACE_PALETTE.mossDeep : TERRACE_PALETTE.copper;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(clutchRect.x, clutchRect.y, clutchRect.width, clutchRect.height, 6);
    } else {
      ctx.rect(clutchRect.x, clutchRect.y, clutchRect.width, clutchRect.height);
    }
    ctx.fill();
    if (this.hoveredControl === 'clutch') {
      ctx.strokeStyle = TERRACE_PALETTE.brassBright;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = '#f6f3ea';
    ctx.font = '700 10px Consolas, monospace';
    ctx.fillText(engaged ? 'CLUTCH' : 'OPEN', clutchRect.x + clutchRect.width * 0.5, clutchRect.y + 17);

    ctx.restore();
  }

  _drawMiniButton(ctx, rect, label, hovered, disabled) {
    ctx.save();
    ctx.globalAlpha = disabled ? 0.45 : 1;
    ctx.fillStyle = hovered && !disabled ? '#dfd4bc' : '#ece5d3';
    ctx.strokeStyle = 'rgba(125, 91, 59, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(rect.x, rect.y, rect.width, rect.height, 5);
    } else {
      ctx.rect(rect.x, rect.y, rect.width, rect.height);
    }
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = TERRACE_PALETTE.inkDark;
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, rect.x + rect.width * 0.5, rect.y + 17);
    ctx.restore();
  }
}
