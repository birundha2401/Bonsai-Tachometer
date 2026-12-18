import { PHYSICS, TERRACE_PALETTE } from '../config/constants.js';
import { clamp, pointInCircle } from '../physics/Collision.js';

/**
 * Interactive bonsai CanopyPad linked to a Flywheel.
 * Each foliage layer adds aerodynamic drag and rotational inertia to its linked flywheel.
 * Pruning a pad reduces drag & inertia immediately, letting the flywheel spin faster and respond crisper.
 */
export class CanopyPad {
  /**
   * @param {{
   *   id: string,
   *   label: string,
   *   hotkey?: string,
   *   x: number,
   *   y: number,
   *   radius?: number,
   *   stages?: number,
   *   initialStage?: number,
   *   dragPerStage?: number,
   *   inertiaPerStage?: number,
   *   linkedFlywheel?: import('./Flywheel.js').Flywheel | null,
   *   moveCost?: number,
   * }} config
   */
  constructor(config) {
    this.id = config.id;
    this.label = config.label;
    this.hotkey = config.hotkey || '';
    this.x = config.x;
    this.y = config.y;
    this.baseRadius = config.radius ?? 56;
    this.maxStages = config.stages ?? 3;
    this.stage = clamp(config.initialStage ?? this.maxStages, 0, this.maxStages);

    this.dragPerStage = config.dragPerStage ?? 0.24;
    this.inertiaPerStage = config.inertiaPerStage ?? 0.14;
    this.linkedFlywheel = config.linkedFlywheel || null;
    this.moveCost = config.moveCost ?? 1;

    this.hovered = false;
    this.snipFlash = 0;
    this.swayPhase = (this.x * 0.03) % PHYSICS.TWO_PI;
  }

  canPrune() {
    return this.stage > 0;
  }

  getCurrentDrag() {
    return this.stage * this.dragPerStage;
  }

  getCurrentInertia() {
    return this.stage * this.inertiaPerStage;
  }

  getVisualRadius() {
    const ratio = 0.34 + 0.66 * (this.stage / Math.max(1, this.maxStages));
    return this.baseRadius * ratio;
  }

  containsPoint(px, py) {
    return pointInCircle(px, py, {
      x: this.x,
      y: this.y,
      radius: Math.max(28, this.getVisualRadius() + 6),
    });
  }

  /**
   * Prune one foliage layer from this canopy pad.
   * @returns {boolean} True if a layer was pruned.
   */
  prune() {
    if (!this.canPrune()) return false;
    this.stage -= 1;
    this.snipFlash = 1;
    return true;
  }

  update(dt, windIntensity = 0.35) {
    this.swayPhase += dt * (1.2 + windIntensity * 1.4);
    if (this.snipFlash > 0) {
      this.snipFlash = Math.max(0, this.snipFlash - dt * 2.8);
    }
  }

  render(ctx) {
    const rx = this.getVisualRadius();
    const ry = rx * 0.44;
    const sway = Math.sin(this.swayPhase) * 2.8;
    const breathY = Math.cos(this.swayPhase * 1.6) * 0.8;
    const recoilY = this.snipFlash > 0 ? Math.sin(this.snipFlash * Math.PI) * 4.0 : 0;
    const popScale = this.snipFlash > 0 ? 1 + Math.sin(this.snipFlash * Math.PI) * 0.08 : 1;
    const cx = this.x + sway;
    const cy = this.y + breathY + recoilY;

    ctx.save();
    // Connection tether line to linked flywheel when hovered
    if (this.hovered && this.linkedFlywheel) {
      ctx.strokeStyle = 'rgba(200, 141, 50, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(this.linkedFlywheel.x, this.linkedFlywheel.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Hover / snip selection halo
    if (this.hovered || this.snipFlash > 0) {
      ctx.strokeStyle =
        this.snipFlash > 0
          ? `rgba(230, 180, 92, ${this.snipFlash})`
          : this.canPrune()
            ? 'rgba(230, 180, 92, 0.92)'
            : 'rgba(130, 140, 130, 0.6)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx + 8, ry + 8, 0, 0, PHYSICS.TWO_PI);
      ctx.stroke();
    }

    // Bare branch core when fully pruned, or layered bonsai foliage pads
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(popScale, 2 - popScale);
    ctx.translate(-cx, -cy);
    if (this.stage === 0) {
      ctx.strokeStyle = TERRACE_PALETTE.trunkBark;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 18, cy + 4);
      ctx.quadraticCurveTo(cx, cy - 6, cx + 18, cy + 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = TERRACE_PALETTE.mossDeep;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 5, rx, ry, 0, 0, PHYSICS.TWO_PI);
      ctx.fill();

      ctx.fillStyle = TERRACE_PALETTE.mossMid;
      ctx.beginPath();
      ctx.ellipse(cx - rx * 0.07, cy, rx * 0.9, ry * 0.86, 0, 0, PHYSICS.TWO_PI);
      ctx.fill();

      ctx.fillStyle = TERRACE_PALETTE.mossBright;
      ctx.beginPath();
      ctx.ellipse(cx - rx * 0.12, cy - ry * 0.22, rx * 0.65, ry * 0.54, 0, 0, PHYSICS.TWO_PI);
      ctx.fill();
    }
    ctx.restore();

    // Compact pruning stage pips + label pill
    const pillY = cy + ry + 16;
    ctx.fillStyle = 'rgba(247, 242, 230, 0.9)';
    ctx.strokeStyle = this.hovered ? TERRACE_PALETTE.brassRim : 'rgba(125, 91, 59, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(cx - 50, pillY - 11, 100, 18, 6);
    } else {
      ctx.rect(cx - 50, pillY - 11, 100, 18);
    }
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = this.canPrune() ? '#232a23' : '#7b8278';
    ctx.font = '700 9.5px Consolas, monospace';
    ctx.textAlign = 'center';
    const keyPrefix = this.hotkey ? `[${this.hotkey}] ` : '';
    ctx.fillText(`${keyPrefix}${this.label} ${this.stage}/${this.maxStages}`, cx, pillY + 1);

    ctx.restore();
  }
}

/**
 * Manages interactive CanopyPads, falling leaf particles, and syncs canopy drag/inertia
 * onto linked flywheels each simulation step.
 */
export class CanopySystem {
  constructor() {
    /** @type {CanopyPad[]} */
    this.pads = [];
    this.hoveredPad = null;
    this.fallingLeaves = [];
    this._prunedInStroke = new Set();
    this._pruneTrail = [];
    this._snipBursts = [];
  }

  clear() {
    this.pads = [];
    this.hoveredPad = null;
    this.fallingLeaves = [];
    this._prunedInStroke.clear();
    this._pruneTrail = [];
    this._snipBursts = [];
  }

  /** @param {CanopyPad | Object} padOrConfig */
  addPad(padOrConfig) {
    const pad = padOrConfig instanceof CanopyPad ? padOrConfig : new CanopyPad(padOrConfig);
    this.pads.push(pad);
    this.syncFlywheelLoads();
    return pad;
  }

  getPads() {
    return this.pads;
  }

  getPadById(id) {
    return this.pads.find((p) => p.id === id) || null;
  }

  pickAt(x, y) {
    for (let i = this.pads.length - 1; i >= 0; i--) {
      if (this.pads[i].containsPoint(x, y)) {
        return this.pads[i];
      }
    }
    return null;
  }

  /**
   * Prune a specific CanopyPad and spawn falling leaf snip particles.
   * @param {CanopyPad} pad
   * @returns {boolean}
   */
  prunePad(pad) {
    if (!pad || !pad.prune()) return false;
    this._spawnLeaves(pad.x, pad.y, 12);
    this._snipBursts.push({
      x: pad.x,
      y: pad.y,
      radius: pad.getVisualRadius(),
      life: 0.32,
      maxLife: 0.32,
    });
    this.syncFlywheelLoads();
    return true;
  }

  /** Recompute and apply total canopy drag & inertia load to each linked Flywheel. */
  syncFlywheelLoads() {
    const totals = new Map();
    for (const pad of this.pads) {
      if (!pad.linkedFlywheel) continue;
      const fw = pad.linkedFlywheel;
      const prev = totals.get(fw) || { drag: 0, inertia: 0 };
      prev.drag += pad.getCurrentDrag();
      prev.inertia += pad.getCurrentInertia();
      totals.set(fw, prev);
    }

    // Reset any flywheel referenced by pads first, then apply summed loads
    for (const pad of this.pads) {
      pad.linkedFlywheel?.setCanopyLoad(0, 0);
    }
    for (const [fw, load] of totals.entries()) {
      fw.setCanopyLoad(load.drag, load.inertia);
    }
  }

  _spawnLeaves(x, y, count) {
    const leafColors = [
      TERRACE_PALETTE.mossBright,
      TERRACE_PALETTE.mossMid,
      TERRACE_PALETTE.mossDeep,
      '#84b36a',
    ];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * PHYSICS.TWO_PI + (i % 3) * 0.42;
      const speed = 38 + (i % 4) * 22;
      const maxLife = 1.25 + (i % 4) * 0.22;
      this.fallingLeaves.push({
        x: x + Math.cos(angle) * 14,
        y: y + Math.sin(angle) * 8,
        vx: Math.cos(angle) * speed + 14,
        vy: Math.sin(angle) * speed * 0.45 - 28,
        rot: angle,
        vRot: (i % 2 === 0 ? 1 : -1) * (3.2 + (i % 3) * 1.1),
        flutterPhase: i * 0.85,
        size: 4.5 + (i % 3) * 1.4,
        color: leafColors[i % leafColors.length],
        life: maxLife,
        maxLife,
      });
    }
  }

  clearHover() {
    if (this.hoveredPad) {
      this.hoveredPad.hovered = false;
      this.hoveredPad = null;
    }
    this._prunedInStroke.clear();
  }

  handlePointer(pointer, { onPrune } = {}) {
    const hit = pointer.inside ? this.pickAt(pointer.x, pointer.y) : null;
    if (hit !== this.hoveredPad) {
      if (this.hoveredPad) this.hoveredPad.hovered = false;
      this.hoveredPad = hit;
      if (this.hoveredPad) this.hoveredPad.hovered = true;
    }

    if (!pointer.isDown) {
      this._prunedInStroke.clear();
    }

    if (pointer.isDown && pointer.isDragging && pointer.inside) {
      this._pruneTrail.push({ x: pointer.x, y: pointer.y, life: 0.24, maxLife: 0.24 });
      if (this._pruneTrail.length > 18) {
        this._pruneTrail.shift();
      }
    }

    const shouldPrune =
      hit &&
      hit.canPrune() &&
      (pointer.justPressed ||
        (pointer.isDown && pointer.isDragging && !this._prunedInStroke.has(hit.id)));

    if (shouldPrune) {
      this._prunedInStroke.add(hit.id);
      if (onPrune) {
        onPrune(hit);
      } else {
        this.prunePad(hit);
      }
    }
  }

  update(dt, windIntensity = 0.35) {
    for (const pad of this.pads) {
      pad.update(dt, windIntensity);
    }

    for (let i = this._pruneTrail.length - 1; i >= 0; i--) {
      this._pruneTrail[i].life -= dt;
      if (this._pruneTrail[i].life <= 0) {
        this._pruneTrail.splice(i, 1);
      }
    }

    for (let i = this._snipBursts.length - 1; i >= 0; i--) {
      this._snipBursts[i].life -= dt;
      if (this._snipBursts[i].life <= 0) {
        this._snipBursts.splice(i, 1);
      }
    }

    for (let i = this.fallingLeaves.length - 1; i >= 0; i--) {
      const leaf = this.fallingLeaves[i];
      leaf.flutterPhase += dt * 6.5;
      leaf.vx *= Math.exp(-1.6 * dt);
      leaf.vy = Math.min(82, leaf.vy + 74 * dt);
      leaf.x += (leaf.vx + windIntensity * 38 + Math.sin(leaf.flutterPhase) * 22) * dt;
      leaf.y += leaf.vy * dt;
      leaf.rot += leaf.vRot * dt;
      leaf.life -= dt;
      if (leaf.life <= 0) {
        this.fallingLeaves.splice(i, 1);
      }
    }
  }

  render(ctx) {
    for (const pad of this.pads) {
      pad.render(ctx);
    }

    if (this._pruneTrail.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < this._pruneTrail.length; i++) {
        const prev = this._pruneTrail[i - 1];
        const curr = this._pruneTrail[i];
        const alpha = clamp(curr.life / curr.maxLife, 0, 1) * 0.55;
        ctx.strokeStyle = `rgba(230, 180, 92, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 2.5 * alpha + 1;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Expanding brass snip ring + shear flash bursts
    for (const burst of this._snipBursts) {
      const progress = 1 - clamp(burst.life / burst.maxLife, 0, 1);
      const alpha = (1 - progress) * 0.85;
      const ringR = burst.radius * (0.65 + progress * 0.75);
      ctx.save();
      ctx.strokeStyle = `rgba(230, 180, 92, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 2.6 * (1 - progress) + 0.8;
      ctx.beginPath();
      ctx.ellipse(burst.x, burst.y, ringR, ringR * 0.48, 0, 0, PHYSICS.TWO_PI);
      ctx.stroke();

      // Subtle shear cross-flash
      const slash = 14 + progress * 10;
      ctx.strokeStyle = `rgba(247, 242, 230, ${(alpha * 0.9).toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(burst.x - slash, burst.y - slash * 0.45);
      ctx.lineTo(burst.x + slash, burst.y + slash * 0.45);
      ctx.moveTo(burst.x - slash * 0.8, burst.y + slash * 0.45);
      ctx.lineTo(burst.x + slash * 0.8, burst.y - slash * 0.45);
      ctx.stroke();
      ctx.restore();
    }

    // Render falling pruned bonsai leaves with tapered silhouette
    ctx.save();
    for (const leaf of this.fallingLeaves) {
      const alpha = clamp(leaf.life / leaf.maxLife, 0, 1);
      const r = leaf.size || 6;
      ctx.save();
      ctx.translate(leaf.x, leaf.y);
      ctx.rotate(leaf.rot);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = leaf.color || TERRACE_PALETTE.mossBright;
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.quadraticCurveTo(0, -r * 0.7, r, 0);
      ctx.quadraticCurveTo(0, r * 0.7, -r, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}
