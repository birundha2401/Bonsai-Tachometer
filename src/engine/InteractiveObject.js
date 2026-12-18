import { PHYSICS, TERRACE_PALETTE } from '../config/constants.js';
import { clamp, pointInCircle, pointInRect } from '../physics/Collision.js';

/**
 * Base class for reusable interactive terrace objects (switches, wind valves,
 * sensors, movable blocks/bumpers). Supports hover, click, drag, collision bounds,
 * and move-budget cost metadata.
 */
export class InteractiveObject {
  /**
   * @param {{
   *   id: string,
   *   type?: string,
   *   label?: string,
   *   x: number,
   *   y: number,
   *   shape?: 'circle' | 'rect',
   *   radius?: number,
   *   width?: number,
   *   height?: number,
   *   interactive?: boolean,
   *   draggable?: boolean,
   *   collidable?: boolean,
   *   active?: boolean,
   *   moveCost?: number,
   * }} config
   */
  constructor(config) {
    this.id = config.id;
    this.type = config.type || 'object';
    this.label = config.label || config.id;
    this.x = config.x;
    this.y = config.y;
    this.shape = config.shape || 'circle';
    this.radius = config.radius ?? 26;
    this.width = config.width ?? 52;
    this.height = config.height ?? 52;

    this.interactive = config.interactive ?? true;
    this.draggable = config.draggable ?? false;
    this.collidable = config.collidable ?? true;
    this.active = config.active ?? false;
    this.moveCost = config.moveCost ?? 1;

    this.hovered = false;
    this.selected = false;
    this.dragging = false;
    this.collisionFlash = 0;
  }

  containsPoint(px, py) {
    if (this.shape === 'rect') {
      return pointInRect(px, py, {
        x: this.x - this.width * 0.5,
        y: this.y - this.height * 0.5,
        width: this.width,
        height: this.height,
      });
    }
    return pointInCircle(px, py, { x: this.x, y: this.y, radius: this.radius });
  }

  getCollisionShape() {
    if (this.shape === 'rect') {
      return {
        type: 'rect',
        x: this.x - this.width * 0.5,
        y: this.y - this.height * 0.5,
        width: this.width,
        height: this.height,
      };
    }
    return {
      type: 'circle',
      x: this.x,
      y: this.y,
      radius: this.radius,
    };
  }

  onHoverEnter() {
    this.hovered = true;
  }

  onHoverExit() {
    this.hovered = false;
  }

  /** @returns {boolean} True if interaction performed an action eligible for move cost. */
  onClick(_context) {
    this.active = !this.active;
    return true;
  }

  onDragStart(_x, _y) {
    if (!this.draggable) return;
    this.dragging = true;
  }

  onDragMove(x, y) {
    if (!this.draggable || !this.dragging) return;
    this.x = clamp(x, 60, 1220);
    this.y = clamp(y, 80, 660);
  }

  onDragEnd() {
    this.dragging = false;
  }

  onCollision(_other, _contact) {
    this.collisionFlash = 1;
  }

  update(dt, _context) {
    if (this.collisionFlash > 0) {
      this.collisionFlash = Math.max(0, this.collisionFlash - dt * 3);
    }
  }

  render(ctx, _alpha = 1) {
    ctx.save();
    ctx.translate(this.x, this.y);

    if (this.hovered || this.selected || this.collisionFlash > 0) {
      ctx.strokeStyle =
        this.collisionFlash > 0
          ? `rgba(218, 102, 72, ${0.5 + 0.5 * this.collisionFlash})`
          : this.selected
            ? TERRACE_PALETTE.brassBright
            : TERRACE_PALETTE.mossBright;
      ctx.lineWidth = 3;
      if (this.shape === 'rect') {
        ctx.strokeRect(
          -this.width * 0.5 - 4,
          -this.height * 0.5 - 4,
          this.width + 8,
          this.height + 8
        );
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, this.radius + 5, 0, PHYSICS.TWO_PI);
        ctx.stroke();
      }
    }

    ctx.fillStyle = this.active ? TERRACE_PALETTE.mossMid : TERRACE_PALETTE.stoneMid;
    if (this.shape === 'rect') {
      ctx.fillRect(-this.width * 0.5, -this.height * 0.5, this.width, this.height);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, this.radius, 0, PHYSICS.TWO_PI);
      ctx.fill();
    }

    ctx.restore();
  }
}

/**
 * ClutchSwitch: toggles a Shaft's engaged state when clicked.
 */
export class ClutchSwitch extends InteractiveObject {
  constructor(config) {
    super({
      ...config,
      type: 'clutch_switch',
      shape: 'rect',
      width: config.width ?? 68,
      height: config.height ?? 38,
      collidable: false,
    });
    this.targetShaft = config.targetShaft || null;
    this.active = Boolean(this.targetShaft?.engaged ?? true);
  }

  onClick() {
    if (!this.targetShaft) return false;
    this.targetShaft.engaged = !this.targetShaft.engaged;
    this.active = this.targetShaft.engaged;
    return true;
  }

  update(dt, context) {
    super.update(dt, context);
    if (this.targetShaft) {
      this.active = this.targetShaft.engaged;
    }
  }

  render(ctx) {
    const w = this.width;
    const h = this.height;
    ctx.save();
    ctx.translate(this.x, this.y);

    if (this.hovered || this.selected) {
      ctx.strokeStyle = this.selected ? TERRACE_PALETTE.brassBright : TERRACE_PALETTE.mossBright;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-w * 0.5 - 4, -h * 0.5 - 4, w + 8, h + 8);
    }

    // Hinoki switch plate
    ctx.fillStyle = TERRACE_PALETTE.hinokiDark;
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.strokeStyle = TERRACE_PALETTE.brassRim;
    ctx.lineWidth = 2;
    ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);

    // Toggle lever thumb
    const leverX = this.active ? 12 : -12;
    ctx.fillStyle = this.active ? TERRACE_PALETTE.mossBright : TERRACE_PALETTE.copper;
    ctx.fillRect(leverX - 11, -h * 0.5 + 5, 22, h - 10);

    ctx.fillStyle = '#232a23';
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(this.active ? 'CLUTCH: ON' : 'CLUTCH: OFF', 0, h * 0.5 + 15);
    ctx.restore();
  }
}

/**
 * WindValve: applies a directional rotational impulse to a target Flywheel when clicked.
 */
export class WindValve extends InteractiveObject {
  constructor(config) {
    super({
      ...config,
      type: 'wind_valve',
      shape: 'circle',
      radius: config.radius ?? 26,
      collidable: false,
    });
    this.targetFlywheel = config.targetFlywheel || null;
    this.impulse = config.impulse ?? 7.5;
    this.pulseAnim = 0;
  }

  onClick() {
    if (!this.targetFlywheel) return false;
    this.targetFlywheel.applyAngularImpulse(this.impulse);
    this.pulseAnim = 1;
    return true;
  }

  update(dt, context) {
    super.update(dt, context);
    if (this.pulseAnim > 0) {
      this.pulseAnim = Math.max(0, this.pulseAnim - dt * 2.5);
    }
  }

  render(ctx) {
    const r = this.radius;
    ctx.save();
    ctx.translate(this.x, this.y);

    if (this.pulseAnim > 0) {
      ctx.strokeStyle = `rgba(108, 156, 88, ${this.pulseAnim})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r + (1 - this.pulseAnim) * 20, 0, PHYSICS.TWO_PI);
      ctx.stroke();
    }

    if (this.hovered || this.selected) {
      ctx.strokeStyle = TERRACE_PALETTE.brassBright;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r + 5, 0, PHYSICS.TWO_PI);
      ctx.stroke();
    }

    // Ceramic bellows disk
    ctx.fillStyle = TERRACE_PALETTE.ceramicPot;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, PHYSICS.TWO_PI);
    ctx.fill();

    ctx.strokeStyle = TERRACE_PALETTE.brassRim;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Directional spiral/vane glyph
    ctx.strokeStyle = TERRACE_PALETTE.brassFace;
    ctx.lineWidth = 2.2;
    const dir = this.impulse >= 0 ? 1 : -1;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.48, -0.4, Math.PI * 1.25);
    ctx.stroke();

    const tipAngle = dir > 0 ? Math.PI * 1.25 : -0.4;
    const tx = Math.cos(tipAngle) * r * 0.48;
    const ty = Math.sin(tipAngle) * r * 0.48;
    ctx.fillStyle = TERRACE_PALETTE.brassFace;
    ctx.beginPath();
    ctx.arc(tx, ty, 3.2, 0, PHYSICS.TWO_PI);
    ctx.fill();

    ctx.fillStyle = '#232a23';
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(this.label, 0, r + 16);
    ctx.restore();
  }
}

/**
 * TachometerSensor: monitors a Flywheel's RPM against a target [minRpm, maxRpm] band.
 */
export class TachometerSensor extends InteractiveObject {
  constructor(config) {
    super({
      ...config,
      type: 'tachometer_sensor',
      shape: 'circle',
      radius: config.radius ?? 22,
      interactive: false,
      collidable: false,
      moveCost: 0,
    });
    this.targetFlywheel = config.targetFlywheel || null;
    this.minRpm = config.minRpm ?? 110;
    this.maxRpm = config.maxRpm ?? 160;
    this.inBand = false;
    this.dwellSec = 0;
  }

  update(dt, context) {
    super.update(dt, context);
    if (!this.targetFlywheel) return;
    const rpm = this.targetFlywheel.getRpm();
    const worstLevel = context?.world?.flywheels?.getWorstWarningState?.().level;
    this.inBand = rpm >= this.minRpm && rpm <= this.maxRpm && worstLevel !== 'redline';
    this.active = this.inBand;
    if (this.inBand) {
      this.dwellSec += dt;
    } else {
      this.dwellSec = Math.max(0, this.dwellSec - dt * 1.5);
    }
  }

  render(ctx) {
    const r = this.radius;
    ctx.save();
    ctx.translate(this.x, this.y);

    ctx.fillStyle = this.inBand ? TERRACE_PALETTE.mossBright : '#444d46';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, PHYSICS.TWO_PI);
    ctx.fill();

    ctx.strokeStyle = this.inBand ? TERRACE_PALETTE.brassBright : TERRACE_PALETTE.stoneDark;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = TERRACE_PALETTE.brassFace;
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, PHYSICS.TWO_PI);
    ctx.fill();

    ctx.fillStyle = '#232a23';
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      `TARGET ${this.minRpm}-${this.maxRpm} RPM`,
      0,
      r + 16
    );
    ctx.restore();
  }
}

/**
 * StoneBumper: draggable, collidable terrace stone demonstrating CollisionSystem detection.
 */
export class StoneBumper extends InteractiveObject {
  constructor(config) {
    super({
      ...config,
      type: 'stone_bumper',
      shape: config.shape || 'circle',
      radius: config.radius ?? 24,
      draggable: config.draggable ?? true,
      collidable: true,
      moveCost: config.moveCost ?? 0,
    });
  }

  onClick() {
    // Dragging/inspecting does not auto-toggle active state
    return false;
  }

  render(ctx) {
    const r = this.radius;
    ctx.save();
    ctx.translate(this.x, this.y);

    if (this.hovered || this.dragging || this.collisionFlash > 0) {
      ctx.strokeStyle =
        this.collisionFlash > 0
          ? `rgba(218, 102, 72, ${0.5 + 0.5 * this.collisionFlash})`
          : TERRACE_PALETTE.brassBright;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r + 5, 0, PHYSICS.TWO_PI);
      ctx.stroke();
    }

    ctx.fillStyle = TERRACE_PALETTE.stoneMid;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, PHYSICS.TWO_PI);
    ctx.fill();

    ctx.fillStyle = TERRACE_PALETTE.mossDeep;
    ctx.beginPath();
    ctx.arc(-4, -5, r * 0.45, 0, PHYSICS.TWO_PI);
    ctx.fill();

    ctx.fillStyle = '#232a23';
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(this.label, 0, r + 16);
    ctx.restore();
  }
}

/**
 * Manages all InteractiveObject instances, hover/click/drag dispatch, and rendering.
 */
export class InteractiveObjectSystem {
  constructor() {
    /** @type {InteractiveObject[]} */
    this.objects = [];
    this.hoveredObject = null;
    this.draggedObject = null;
  }

  clear() {
    this.objects = [];
    this.hoveredObject = null;
    this.draggedObject = null;
  }

  add(obj) {
    this.objects.push(obj);
    return obj;
  }

  remove(id) {
    this.objects = this.objects.filter((o) => o.id !== id);
  }

  getById(id) {
    return this.objects.find((o) => o.id === id) || null;
  }

  getAll() {
    return this.objects;
  }

  pickAt(x, y) {
    for (let i = this.objects.length - 1; i >= 0; i--) {
      const obj = this.objects[i];
      if (obj.interactive && obj.containsPoint(x, y)) {
        return obj;
      }
    }
    return null;
  }

  clearHover() {
    if (this.hoveredObject) {
      this.hoveredObject.onHoverExit();
      this.hoveredObject = null;
    }
  }

  /**
   * Process pointer hover, click, and drag interactions.
   * @param {Object} pointer
   * @param {{ onAction?: (obj: InteractiveObject) => void }} [callbacks]
   */
  handlePointer(pointer, callbacks = {}) {
    if (this.draggedObject) {
      if (pointer.isDown) {
        this.draggedObject.onDragMove(pointer.x, pointer.y, pointer.dx, pointer.dy);
      } else {
        this.draggedObject.onDragEnd();
        this.draggedObject = null;
      }
      return;
    }

    const hit = pointer.inside ? this.pickAt(pointer.x, pointer.y) : null;
    if (hit !== this.hoveredObject) {
      this.hoveredObject?.onHoverExit();
      this.hoveredObject = hit;
      this.hoveredObject?.onHoverEnter();
    }

    if (pointer.justPressed && hit) {
      if (hit.draggable) {
        hit.onDragStart(pointer.x, pointer.y);
        this.draggedObject = hit;
      } else {
        if (
          hit.moveCost > 0 &&
          callbacks.canSpendMove &&
          !callbacks.canSpendMove(hit.moveCost)
        ) {
          return;
        }
        const acted = hit.onClick(callbacks);
        if (acted && callbacks.onAction) {
          callbacks.onAction(hit);
        }
      }
    }
  }

  update(dt, context) {
    for (const obj of this.objects) {
      obj.update(dt, context);
    }
  }

  render(ctx, alpha = 1) {
    for (const obj of this.objects) {
      obj.render(ctx, alpha);
    }
  }
}
