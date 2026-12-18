import { PHYSICS, TERRACE_PALETTE } from '../config/constants.js';
import { clamp, pointInCircle } from '../physics/Collision.js';

/**
 * Reusable Flywheel entity representing a rotational inertia wheel on the bonsai terrace.
 * Supports external load drag & inertia (from canopy pads), redline monitoring,
 * smooth interpolated rotation, and visual warning states.
 */
export class Flywheel {
  /**
   * @param {{
   *   id: string,
   *   label?: string,
   *   x: number,
   *   y: number,
   *   radius?: number,
   *   inertia?: number,
   *   damping?: number,
   *   maxRpm?: number,
   *   warningRpm?: number,
   *   redlineRpm?: number,
   *   initialRpm?: number,
   *   isPrimary?: boolean,
   *   collidable?: boolean,
   *   spokeCount?: number,
   * }} config
   */
  constructor(config) {
    this.id = config.id;
    this.label = config.label || config.id;
    this.x = config.x;
    this.y = config.y;
    this.radius = config.radius ?? 56;
    this.baseInertia = Math.max(0.2, config.inertia ?? 1.0);
    this.extraInertia = 0;
    this.damping = config.damping ?? PHYSICS.DEFAULT_DAMPING;
    this.externalDrag = 0;

    this.maxRpm = config.maxRpm ?? PHYSICS.DEFAULT_MAX_RPM;
    this.warningRpm = config.warningRpm ?? PHYSICS.DEFAULT_WARNING_RPM;
    this.redlineRpm = config.redlineRpm ?? PHYSICS.DEFAULT_REDLINE_RPM;

    this.isPrimary = Boolean(config.isPrimary);
    this.collidable = config.collidable ?? true;
    this.spokeCount = config.spokeCount ?? 5;

    const initialOmega = (config.initialRpm ?? 0) * PHYSICS.RAD_S_PER_RPM;
    this.angularVelocity = initialOmega;
    this.angle = 0;
    this.prevAngle = 0;
    this.pendingTorque = 0;

    this.isHovered = false;
    this.isSelected = false;
    this.collisionFlash = 0;

    this.redlineTimer = 0;
    this.warningLevel = 'normal'; // 'normal' | 'caution' | 'redline'
    this._sparkPhase = 0;
  }

  getEffectiveInertia() {
    return Math.max(0.2, this.baseInertia + this.extraInertia);
  }

  getEffectiveDamping() {
    return Math.max(0, this.damping + this.externalDrag);
  }

  getMaxOmega() {
    return this.maxRpm * PHYSICS.RAD_S_PER_RPM;
  }

  /** Unsigned speed in revolutions per minute. */
  getRpm() {
    return Math.abs(this.angularVelocity) * PHYSICS.RPM_PER_RAD_S;
  }

  /** Signed velocity in revolutions per minute (+CW, -CCW). */
  getSignedRpm() {
    return this.angularVelocity * PHYSICS.RPM_PER_RAD_S;
  }

  /** Normalized speed ratio [0..1] against maxRpm. */
  getNormalizedSpeed() {
    return clamp(this.getRpm() / Math.max(1, this.maxRpm), 0, 1);
  }

  /** Set external aerodynamic load contributed by coupled canopy pads. */
  setCanopyLoad(extraDrag, extraInertia = 0) {
    this.externalDrag = Math.max(0, extraDrag);
    this.extraInertia = Math.max(0, extraInertia);
  }

  /** Set angular velocity directly from an RPM value. */
  setRpm(rpm) {
    const maxOmega = this.getMaxOmega();
    this.angularVelocity = clamp(rpm * PHYSICS.RAD_S_PER_RPM, -maxOmega, maxOmega);
    this._updateWarningState(0);
  }

  /** Accumulate rotational torque to apply on next physics step. */
  applyTorque(torque) {
    this.pendingTorque += torque;
  }

  /** Apply an immediate rotational impulse scaled by effective inertia. */
  applyAngularImpulse(impulse) {
    const maxOmega = this.getMaxOmega();
    this.angularVelocity = clamp(
      this.angularVelocity + impulse / this.getEffectiveInertia(),
      -maxOmega,
      maxOmega
    );
    this._updateWarningState(0);
  }

  /** Advance rotational integration by fixed timestep dt (seconds). */
  step(dt) {
    this.prevAngle = this.angle;
    const effInertia = this.getEffectiveInertia();
    const hadTorque = this.pendingTorque !== 0;

    if (hadTorque) {
      this.angularVelocity += (this.pendingTorque / effInertia) * dt;
      this.pendingTorque = 0;
    }

    // Exponential damping proportional to (base damping + canopy aerodynamic drag) / inertia
    const decayRate = this.getEffectiveDamping() / effInertia;
    const dampingFactor = Math.exp(-decayRate * dt);
    this.angularVelocity *= dampingFactor;

    if (!hadTorque && Math.abs(this.angularVelocity) < PHYSICS.MIN_ANGULAR_VELOCITY) {
      this.angularVelocity = 0;
    }

    const maxOmega = this.getMaxOmega();
    this.angularVelocity = clamp(this.angularVelocity, -maxOmega, maxOmega);

    this.angle += this.angularVelocity * dt;

    if (this.collisionFlash > 0) {
      this.collisionFlash = Math.max(0, this.collisionFlash - dt * 3);
    }

    this._updateWarningState(dt);
    this._sparkPhase += dt * (this.warningLevel === 'redline' ? 14 : 4);
  }

  /** Recompute warningLevel immediately from current RPM without advancing redlineTimer. */
  syncWarningState() {
    this._updateWarningState(0);
  }

  _updateWarningState(dt) {
    const rpm = this.getRpm();
    if (rpm >= this.redlineRpm) {
      this.warningLevel = 'redline';
      this.redlineTimer += dt;
    } else if (rpm >= this.warningRpm) {
      this.warningLevel = 'caution';
      this.redlineTimer = Math.max(0, this.redlineTimer - dt * 1.4);
    } else {
      this.warningLevel = 'normal';
      this.redlineTimer = Math.max(0, this.redlineTimer - dt * 2.0);
    }
  }

  getInterpolatedAngle(alpha = 1) {
    return this.prevAngle + (this.angle - this.prevAngle) * alpha;
  }

  containsPoint(px, py) {
    return pointInCircle(px, py, { x: this.x, y: this.y, radius: this.radius });
  }

  getCollisionShape() {
    return {
      type: 'circle',
      x: this.x,
      y: this.y,
      radius: this.radius,
    };
  }

  onCollision() {
    this.collisionFlash = 1;
  }

  render(ctx, alpha = 1) {
    const drawAngle = this.getInterpolatedAngle(alpha);
    const speedRatio = this.getNormalizedSpeed();
    const { x, y, radius } = this;
    const isRedline = this.warningLevel === 'redline';
    const isCaution = this.warningLevel === 'caution';

    // Subtle mechanical vibration when redlining
    const jitterX = isRedline ? Math.sin(this._sparkPhase * 2.3) * 1.6 : 0;
    const jitterY = isRedline ? Math.cos(this._sparkPhase * 3.1) * 1.6 : 0;

    ctx.save();
    ctx.translate(x + jitterX, y + jitterY);

    // Subtle ground shadow
    ctx.fillStyle = 'rgba(22, 26, 20, 0.28)';
    ctx.beginPath();
    ctx.arc(3, 6, radius + 3, 0, PHYSICS.TWO_PI);
    ctx.fill();

    // Redline or Caution outer warning halo + thermal sparks
    if (isRedline || isCaution) {
      const pulse = 0.55 + Math.sin(this._sparkPhase) * 0.35;
      ctx.strokeStyle = isRedline
        ? `rgba(214, 69, 58, ${pulse})`
        : `rgba(224, 154, 43, ${pulse * 0.85})`;
      ctx.lineWidth = isRedline ? 6 : 4;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 16, 0, PHYSICS.TWO_PI);
      ctx.stroke();

      if (isRedline) {
        for (let s = 0; s < 5; s++) {
          const sa = this._sparkPhase * 0.7 + (s * PHYSICS.TWO_PI) / 5;
          const sr = radius + 14 + Math.sin(this._sparkPhase * 1.9 + s * 1.7) * 5;
          ctx.fillStyle = s % 2 === 0 ? 'rgba(255, 209, 102, 0.9)' : 'rgba(235, 94, 72, 0.9)';
          ctx.beginPath();
          ctx.arc(Math.cos(sa) * sr, Math.sin(sa) * sr, 2.4, 0, PHYSICS.TWO_PI);
          ctx.fill();
        }
      }
    }

    // Hover / selection / collision ring
    if (this.isSelected || this.isHovered || this.collisionFlash > 0) {
      ctx.strokeStyle =
        this.collisionFlash > 0
          ? `rgba(218, 102, 72, ${0.5 + 0.5 * this.collisionFlash})`
          : this.isSelected
            ? 'rgba(230, 180, 92, 0.92)'
            : 'rgba(108, 156, 88, 0.78)';
      ctx.lineWidth = this.isSelected ? 3.5 : 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 7, 0, PHYSICS.TWO_PI);
      ctx.stroke();
    }

    // Speed arc indicator around rim (green -> amber -> crimson, matching spin direction)
    if (speedRatio > 0.015) {
      const ccw = this.angularVelocity < 0;
      const startArc = -Math.PI * 0.5;
      const endArc = startArc + (ccw ? -1 : 1) * PHYSICS.TWO_PI * speedRatio;
      ctx.strokeStyle = isRedline
        ? TERRACE_PALETTE.redline
        : isCaution
          ? TERRACE_PALETTE.amberWarn
          : TERRACE_PALETTE.mossBright;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 11, startArc, endArc, ccw);
      ctx.stroke();
    }

    // Outer brass rim
    ctx.fillStyle = isRedline ? '#d46a4e' : TERRACE_PALETTE.brassRim;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, PHYSICS.TWO_PI);
    ctx.fill();

    // Inner recessed stone-slate ring
    ctx.fillStyle = '#2d3732';
    ctx.beginPath();
    ctx.arc(0, 0, radius - 9, 0, PHYSICS.TWO_PI);
    ctx.fill();

    // Rotating cedar spokes + brass rim ticks + marker dot
    ctx.save();
    ctx.rotate(drawAngle);

    ctx.strokeStyle = 'rgba(245, 238, 220, 0.45)';
    ctx.lineWidth = 1.6;
    for (let t = 0; t < 8; t++) {
      const ta = (t / 8) * PHYSICS.TWO_PI;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ta) * (radius - 7), Math.sin(ta) * (radius - 7));
      ctx.lineTo(Math.cos(ta) * (radius - 2), Math.sin(ta) * (radius - 2));
      ctx.stroke();
    }

    ctx.strokeStyle = TERRACE_PALETTE.hinokiLight;
    ctx.lineWidth = Math.max(4, radius * 0.12);
    ctx.lineCap = 'round';
    for (let i = 0; i < this.spokeCount; i++) {
      const theta = (i / this.spokeCount) * PHYSICS.TWO_PI;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(theta) * (radius - 10), Math.sin(theta) * (radius - 10));
      ctx.stroke();
    }

    // Reference marker dot on spoke 0 for rotational direction & speed cues
    ctx.fillStyle = TERRACE_PALETTE.brassBright;
    ctx.beginPath();
    ctx.arc(radius - 15, 0, 4.5, 0, PHYSICS.TWO_PI);
    ctx.fill();

    // Subtle rotational motion-streak arcs behind spoke tips when spinning briskly
    if (speedRatio > 0.2) {
      const trailSpan = Math.min(0.42, speedRatio * 0.45);
      const dir = this.angularVelocity >= 0 ? 1 : -1;
      ctx.strokeStyle = `rgba(230, 180, 92, ${(speedRatio * 0.45).toFixed(2)})`;
      ctx.lineWidth = 2.2;
      for (let i = 0; i < this.spokeCount; i++) {
        const theta = (i / this.spokeCount) * PHYSICS.TWO_PI;
        ctx.beginPath();
        ctx.arc(
          0,
          0,
          radius - 14,
          theta - dir * trailSpan,
          theta,
          dir < 0
        );
        ctx.stroke();
      }
    }
    ctx.restore();

    // Center hub cap
    ctx.fillStyle = this.isPrimary ? TERRACE_PALETTE.copper : TERRACE_PALETTE.hinokiDark;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(10, radius * 0.24), 0, PHYSICS.TWO_PI);
    ctx.fill();

    ctx.fillStyle = TERRACE_PALETTE.brassFace;
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, PHYSICS.TWO_PI);
    ctx.fill();

    // Redline warning badge above wheel when critical
    if (isRedline) {
      ctx.fillStyle = TERRACE_PALETTE.redline;
      ctx.font = '700 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('! REDLINE !', 0, -radius - 20);
    }

    // Label + live RPM + canopy drag tag below wheel
    ctx.fillStyle = isRedline ? '#9a2920' : 'rgba(35, 42, 35, 0.88)';
    ctx.font = '700 11px Consolas, monospace';
    ctx.textAlign = 'center';
    const dirTag =
      Math.abs(this.angularVelocity) < 0.05
        ? ''
        : this.angularVelocity > 0
          ? ' CW'
          : ' CCW';
    ctx.fillText(`${this.label} · ${Math.round(this.getRpm())} RPM${dirTag}`, 0, radius + 24);

    if (this.externalDrag > 0.01) {
      ctx.fillStyle = '#3f6338';
      ctx.font = '600 9.5px Consolas, monospace';
      ctx.fillText(`Canopy Drag +${this.externalDrag.toFixed(2)}`, 0, radius + 37);
    }

    ctx.restore();
  }
}

/**
 * Manages all Flywheel entities in the active world.
 */
export class FlywheelSystem {
  constructor() {
    /** @type {Flywheel[]} */
    this.flywheels = [];
  }

  clear() {
    this.flywheels = [];
  }

  /** @param {Flywheel | Object} flywheelOrConfig */
  add(flywheelOrConfig) {
    const fw =
      flywheelOrConfig instanceof Flywheel
        ? flywheelOrConfig
        : new Flywheel(flywheelOrConfig);
    this.flywheels.push(fw);
    return fw;
  }

  remove(id) {
    this.flywheels = this.flywheels.filter((fw) => fw.id !== id);
  }

  getById(id) {
    return this.flywheels.find((fw) => fw.id === id) || null;
  }

  getAll() {
    return this.flywheels;
  }

  getPrimary() {
    return this.flywheels.find((fw) => fw.isPrimary) || this.flywheels[0] || null;
  }

  setPrimary(id) {
    for (const fw of this.flywheels) {
      fw.isPrimary = fw.id === id;
    }
  }

  /** Highest warning level across all flywheels (`normal` | `caution` | `redline`). */
  getWorstWarningState() {
    let worst = 'normal';
    let maxRedlineTimer = 0;
    for (const fw of this.flywheels) {
      if (fw.warningLevel === 'redline') {
        worst = 'redline';
      } else if (fw.warningLevel === 'caution' && worst === 'normal') {
        worst = 'caution';
      }
      if (fw.redlineTimer > maxRedlineTimer) {
        maxRedlineTimer = fw.redlineTimer;
      }
    }
    return { level: worst, maxRedlineTimer };
  }

  pickAt(x, y) {
    for (let i = this.flywheels.length - 1; i >= 0; i--) {
      if (this.flywheels[i].containsPoint(x, y)) {
        return this.flywheels[i];
      }
    }
    return null;
  }

  update(dt) {
    for (const fw of this.flywheels) {
      fw.step(dt);
    }
  }

  render(ctx, alpha = 1) {
    for (const fw of this.flywheels) {
      fw.render(ctx, alpha);
    }
  }
}
