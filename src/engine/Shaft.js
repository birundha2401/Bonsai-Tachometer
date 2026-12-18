import { PHYSICS, SHAFT_RATIOS, TERRACE_PALETTE } from '../config/constants.js';
import { clamp, pointInCapsule } from '../physics/Collision.js';

/**
 * Reusable Shaft entity connecting two flywheels (or fixed endpoints) to transmit
 * rotational velocity using reflected-inertia coupling, adjustable gear ratio,
 * drive direction, clutch state, and optional shaft governor drive torque.
 */
export class Shaft {
  /**
   * @param {{
   *   id: string,
   *   label?: string,
   *   flywheelA?: import('./Flywheel.js').Flywheel | null,
   *   flywheelB?: import('./Flywheel.js').Flywheel | null,
   *   x1?: number,
   *   y1?: number,
   *   x2?: number,
   *   y2?: number,
   *   radius?: number,
   *   gearRatio?: number,
   *   efficiency?: number,
   *   direction?: 1 | -1,
   *   engaged?: boolean,
   *   governorDrive?: number,
   *   maxDriveTorque?: number,
   *   collidable?: boolean,
   * }} config
   */
  constructor(config) {
    this.id = config.id;
    this.label = config.label || config.id;
    this.flywheelA = config.flywheelA || null;
    this.flywheelB = config.flywheelB || null;
    this.x1 = config.x1 ?? this.flywheelA?.x ?? 0;
    this.y1 = config.y1 ?? this.flywheelA?.y ?? 0;
    this.x2 = config.x2 ?? this.flywheelB?.x ?? 0;
    this.y2 = config.y2 ?? this.flywheelB?.y ?? 0;

    this.radius = config.radius ?? 9;
    this.gearRatio = config.gearRatio ?? 1.0;
    this.efficiency = clamp(config.efficiency ?? 0.96, 0.1, 1);
    this.direction = config.direction === -1 ? -1 : 1;
    this.engaged = config.engaged ?? true;
    this.collidable = config.collidable ?? false;

    // Governor drive level [-1..1] or [0..1] applying governed torque on flywheelA
    this.governorDrive = clamp(config.governorDrive ?? 0, -1, 1);
    this.maxDriveTorque = config.maxDriveTorque ?? 18;

    this.phase = 0;
    this.prevPhase = 0;
    this.isHovered = false;
    this.isSelected = false;
    this.activeFlowSpeed = 0;
  }

  syncEndpoints() {
    if (this.flywheelA) {
      this.x1 = this.flywheelA.x;
      this.y1 = this.flywheelA.y;
    }
    if (this.flywheelB) {
      this.x2 = this.flywheelB.x;
      this.y2 = this.flywheelB.y;
    }
  }

  getLength() {
    return Math.hypot(this.x2 - this.x1, this.y2 - this.y1);
  }

  getAngle() {
    return Math.atan2(this.y2 - this.y1, this.x2 - this.x1);
  }

  getMidpoint() {
    return {
      x: (this.x1 + this.x2) * 0.5,
      y: (this.y1 + this.y2) * 0.5,
    };
  }

  getCollisionShape() {
    this.syncEndpoints();
    return {
      type: 'capsule',
      x1: this.x1,
      y1: this.y1,
      x2: this.x2,
      y2: this.y2,
      radius: this.radius,
    };
  }

  containsPoint(px, py) {
    return pointInCapsule(px, py, this.getCollisionShape());
  }

  setGovernorDrive(level) {
    this.governorDrive = clamp(level, -1, 1);
  }

  /** Step gear ratio cleanly across SHAFT_RATIOS. */
  stepGearRatio(delta) {
    let idx = SHAFT_RATIOS.findIndex((r) => Math.abs(r - this.gearRatio) < 0.05);
    if (idx === -1) idx = 1;
    const nextIdx = clamp(idx + delta, 0, SHAFT_RATIOS.length - 1);
    if (nextIdx === idx) return false;
    this.gearRatio = SHAFT_RATIOS[nextIdx];
    return true;
  }

  /** Apply continuous governor drive torque before flywheel integration. */
  applyGovernorTorque() {
    if (!this.flywheelA || Math.abs(this.governorDrive) < 0.01) return;
    this.flywheelA.applyTorque(this.governorDrive * this.maxDriveTorque);
  }

  /**
   * Solve exact kinematic angular-momentum coupling between flywheelA and flywheelB:
   *   omegaB = direction * gearRatio * omegaA
   * Uses effective reflected inertia so both wheels accelerate and slow together accurately.
   */
  solveCoupling() {
    if (!this.engaged || !this.flywheelA || !this.flywheelB) return;

    const a = this.flywheelA;
    const b = this.flywheelB;
    const k = this.direction * this.gearRatio;

    const inertiaA = a.getEffectiveInertia();
    const inertiaB = b.getEffectiveInertia();
    const denom = inertiaA + k * k * inertiaB;
    if (denom <= 1e-6) return;

    const targetOmegaA = (inertiaA * a.angularVelocity + k * inertiaB * b.angularVelocity) / denom;
    const targetOmegaB = k * targetOmegaA;

    // Blend by transmission efficiency (0.96 -> near-rigid coupling with slight slip)
    const couplingFactor = clamp(this.efficiency, 0.2, 1.0);
    a.angularVelocity = clamp(
      a.angularVelocity + (targetOmegaA - a.angularVelocity) * couplingFactor,
      -a.getMaxOmega(),
      a.getMaxOmega()
    );
    b.angularVelocity = clamp(
      b.angularVelocity + (targetOmegaB - b.angularVelocity) * couplingFactor,
      -b.getMaxOmega(),
      b.getMaxOmega()
    );
    a.syncWarningState?.();
    b.syncWarningState?.();
  }

  /** Advance visual helical flow animation. */
  stepVisual(dt) {
    this.syncEndpoints();
    this.prevPhase = this.phase;

    if (!this.engaged || !this.flywheelA) {
      this.activeFlowSpeed *= Math.exp(-6 * dt);
      this.phase += this.activeFlowSpeed * dt;
      return;
    }

    const avgOmega = this.flywheelB
      ? (this.flywheelA.angularVelocity + this.flywheelB.angularVelocity * this.direction) * 0.5
      : this.flywheelA.angularVelocity;
    this.activeFlowSpeed = avgOmega * 16;
    this.phase += this.activeFlowSpeed * dt;
  }

  getInterpolatedPhase(alpha = 1) {
    return this.prevPhase + (this.phase - this.prevPhase) * alpha;
  }

  render(ctx, alpha = 1) {
    this.syncEndpoints();
    const len = this.getLength();
    if (len < 1) return;

    const angle = this.getAngle();
    const phase = this.getInterpolatedPhase(alpha);
    const isRedline =
      this.flywheelA?.warningLevel === 'redline' ||
      this.flywheelB?.warningLevel === 'redline';

    ctx.save();
    ctx.translate(this.x1, this.y1);
    ctx.rotate(angle);

    // Shadow under shaft
    ctx.fillStyle = 'rgba(20, 24, 18, 0.22)';
    ctx.fillRect(0, -this.radius + 4, len, this.radius * 2);

    if (this.isHovered || this.isSelected || isRedline) {
      ctx.strokeStyle = isRedline
        ? 'rgba(214, 69, 58, 0.85)'
        : this.isSelected
          ? 'rgba(230, 180, 92, 0.9)'
          : 'rgba(108, 156, 88, 0.78)';
      ctx.lineWidth = 3;
      ctx.strokeRect(10, -this.radius - 3, len - 20, this.radius * 2 + 6);
    }

    // Shaft body (bamboo/hinoki rod or dashed disengaged outline)
    if (this.engaged) {
      const grad = ctx.createLinearGradient(0, -this.radius, 0, this.radius);
      grad.addColorStop(0, '#a3ab76');
      grad.addColorStop(0.5, '#c6ce96');
      grad.addColorStop(1, '#6f794c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, -this.radius, len, this.radius * 2);

      // Moving helical braid bands showing speed & drive direction
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, -this.radius, len, this.radius * 2);
      ctx.clip();

      ctx.strokeStyle = isRedline ? 'rgba(182, 42, 34, 0.6)' : 'rgba(72, 54, 34, 0.45)';
      ctx.lineWidth = 3;
      const spacing = 24;
      const offset = ((phase % spacing) + spacing) % spacing;
      for (let x = -spacing + offset; x < len + spacing; x += spacing) {
        ctx.beginPath();
        ctx.moveTo(x - 6, -this.radius);
        ctx.lineTo(x + 6, this.radius);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      ctx.strokeStyle = 'rgba(122, 86, 52, 0.55)';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Brass bearing collars near endpoints
    ctx.fillStyle = TERRACE_PALETTE.brassRim;
    ctx.fillRect(14, -this.radius - 2, 10, this.radius * 2 + 4);
    ctx.fillRect(len - 24, -this.radius - 2, 10, this.radius * 2 + 4);

    ctx.restore();

    // Ratio + coupling badge at midpoint
    const mid = this.getMidpoint();
    ctx.save();
    ctx.fillStyle = 'rgba(247, 242, 230, 0.9)';
    ctx.strokeStyle = isRedline ? 'rgba(214, 69, 58, 0.7)' : 'rgba(125, 91, 59, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(mid.x - 52, mid.y - 24, 104, 18, 6);
    } else {
      ctx.rect(mid.x - 52, mid.y - 24, 104, 18);
    }
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = this.engaged ? '#2e512d' : '#8a4c38';
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    const dirLabel = this.direction < 0 ? ' REV' : '';
    ctx.fillText(
      this.engaged ? `${this.gearRatio.toFixed(2)}×${dirLabel} COUPLED` : 'DISENGAGED',
      mid.x,
      mid.y - 11
    );
    ctx.restore();
  }
}

/**
 * Manages all Shaft instances and multi-iteration coupled drivetrain resolution.
 */
export class ShaftSystem {
  constructor() {
    /** @type {Shaft[]} */
    this.shafts = [];
  }

  clear() {
    this.shafts = [];
  }

  /** @param {Shaft | Object} shaftOrConfig */
  add(shaftOrConfig) {
    const shaft =
      shaftOrConfig instanceof Shaft ? shaftOrConfig : new Shaft(shaftOrConfig);
    this.shafts.push(shaft);
    return shaft;
  }

  remove(id) {
    this.shafts = this.shafts.filter((s) => s.id !== id);
  }

  getById(id) {
    return this.shafts.find((s) => s.id === id) || null;
  }

  getAll() {
    return this.shafts;
  }

  getConnectedTo(flywheelId) {
    return this.shafts.filter(
      (s) => s.flywheelA?.id === flywheelId || s.flywheelB?.id === flywheelId
    );
  }

  pickAt(x, y) {
    for (let i = this.shafts.length - 1; i >= 0; i--) {
      if (this.shafts[i].containsPoint(x, y)) {
        return this.shafts[i];
      }
    }
    return null;
  }

  applyAllGovernorTorques() {
    for (const shaft of this.shafts) {
      shaft.applyGovernorTorque();
    }
  }

  solveAllCouplings(iterations = PHYSICS.COUPLING_ITERATIONS) {
    for (let i = 0; i < iterations; i++) {
      for (const shaft of this.shafts) {
        shaft.solveCoupling();
      }
    }
  }

  update(dt) {
    for (const shaft of this.shafts) {
      shaft.stepVisual(dt);
    }
  }

  render(ctx, alpha = 1) {
    for (const shaft of this.shafts) {
      shaft.render(ctx, alpha);
    }
  }
}
