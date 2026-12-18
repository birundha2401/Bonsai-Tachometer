import { EVENTS, INPUT_ACTIONS, PHYSICS, TIMING } from '../config/constants.js';
import { clamp, CollisionSystem } from '../physics/Collision.js';
import { CanopySystem } from './CanopySystem.js';
import { FlywheelSystem } from './Flywheel.js';
import { GovernorControl } from './GovernorControl.js';
import {
  ClutchSwitch,
  InteractiveObjectSystem,
  StoneBumper,
  TachometerSensor,
  WindValve,
} from './InteractiveObject.js';
import { ShaftSystem } from './Shaft.js';

/**
 * Integrates FlywheelSystem, ShaftSystem, CanopySystem, GovernorControl,
 * InteractiveObjectSystem, CollisionSystem, Redline monitoring, and Move Budget
 * for Bonsai Tachometer.
 */
export class EngineWorld {
  /**
   * @param {import('../core/EventBus.js').EventBus} eventBus
   */
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.flywheels = new FlywheelSystem();
    this.shafts = new ShaftSystem();
    this.canopy = new CanopySystem();
    this.objects = new InteractiveObjectSystem();
    this.collisions = new CollisionSystem();
    this.governorControl = null;

    this.activeLevel = null;
    this.moveBudget = 0;
    this.movesUsed = 0;
    this.activeContacts = [];
    this.selectedFlywheelId = null;

    this.lastWarningLevel = 'normal';
    this.redlineTripped = false;
    this.movesExhausted = false;
    this.equilibriumAchieved = false;
    this._movesExhaustedTimer = 0;
    this._wheelAccumulator = 0;
    this._lastReportedPrimaryRpm = 0;
    this._lastReportedAuxRpm = 0;
  }

  clear() {
    this.flywheels.clear();
    this.shafts.clear();
    this.canopy.clear();
    this.objects.clear();
    this.collisions.clear();
    this.governorControl = null;
    this.activeLevel = null;
    this.moveBudget = 0;
    this.movesUsed = 0;
    this.activeContacts = [];
    this.selectedFlywheelId = null;
    this.lastWarningLevel = 'normal';
    this.redlineTripped = false;
    this.movesExhausted = false;
    this.equilibriumAchieved = false;
    this._movesExhaustedTimer = 0;
    this._wheelAccumulator = 0;
    this._lastReportedPrimaryRpm = 0;
    this._lastReportedAuxRpm = 0;
  }

  getMovesRemaining() {
    return Math.max(0, this.moveBudget - this.movesUsed);
  }

  hasMovesRemaining(cost = 1) {
    return this.getMovesRemaining() >= cost;
  }

  /**
   * Attempt to spend moves from the stage move budget.
   * @param {number} cost
   * @returns {boolean}
   */
  consumeMove(cost = 1) {
    if (cost <= 0) return true;
    if (!this.hasMovesRemaining(cost)) return false;
    this.movesUsed += cost;
    this.eventBus.emit(EVENTS.MOVE_CONSUMED, {
      cost,
      movesUsed: this.movesUsed,
      movesRemaining: this.getMovesRemaining(),
      moveBudget: this.moveBudget,
    });
    this.emitHudUpdate();
    return true;
  }

  /**
   * Initialize the interactive Terrace Calibration Rig for the selected stage metadata.
   * Complete puzzle levels are intentionally deferred; all core mechanics
   * (canopy pruning, shaft speed governing, coupled flywheels, redline limits,
   * move budget, and collision detection) are active and connected.
   * @param {Object} levelConfig
   */
  loadStageShell(levelConfig) {
    this.clear();
    this.activeLevel = levelConfig;
    this.moveBudget = levelConfig?.moveBudget ?? 12;
    this.movesUsed = 0;

    const band = levelConfig?.targetRpmBand || { min: 110, max: 160 };
    const stageRedlineRpm = Math.max(PHYSICS.DEFAULT_REDLINE_RPM, band.max + 8);
    const stageMaxRpm = Math.max(PHYSICS.DEFAULT_MAX_RPM, stageRedlineRpm + 42);

    // 1. Coupled Flywheels (FW-A driven on left, FW-B monitored on right)
    const primaryWheel = this.flywheels.add({
      id: 'fw-main',
      label: 'FW-A',
      x: 345,
      y: 265,
      radius: 56,
      inertia: 1.2,
      damping: 0.18,
      maxRpm: stageMaxRpm,
      warningRpm: PHYSICS.DEFAULT_WARNING_RPM,
      redlineRpm: stageRedlineRpm,
      initialRpm: 0,
      isPrimary: true,
      spokeCount: 5,
    });

    const secondaryWheel = this.flywheels.add({
      id: 'fw-aux',
      label: 'FW-B',
      x: 935,
      y: 265,
      radius: 46,
      inertia: 0.85,
      damping: 0.2,
      maxRpm: stageMaxRpm,
      warningRpm: PHYSICS.DEFAULT_WARNING_RPM,
      redlineRpm: stageRedlineRpm,
      initialRpm: 0,
      isPrimary: false,
      spokeCount: 4,
    });

    this.selectedFlywheelId = primaryWheel.id;
    primaryWheel.isSelected = true;

    // 2. Coupled Shaft connecting FW-A and FW-B with governor drive
    const mainShaft = this.shafts.add({
      id: 'shaft-main',
      label: 'Main Shaft',
      flywheelA: primaryWheel,
      flywheelB: secondaryWheel,
      gearRatio: 1.25,
      efficiency: 0.96,
      direction: 1,
      engaged: true,
      governorDrive: 0.5,
      maxDriveTorque: 24,
      collidable: true,
    });

    // 3. Interactive Shaft Governor & Ratio Control Deck
    this.governorControl = new GovernorControl({
      x: 248,
      y: 558,
      targetShaft: mainShaft,
      initialNotchIndex: 2, // 50% drive
    });

    // 4. Interactive Bonsai Canopy Pads coupled to Flywheels (aligned to bonsai branches)
    this.canopy.addPad({
      id: 'pad-left',
      label: 'Left Pad',
      hotkey: '1',
      x: 528,
      y: 350,
      radius: 66,
      stages: 3,
      initialStage: 3,
      dragPerStage: 0.14,
      inertiaPerStage: 0.1,
      linkedFlywheel: primaryWheel,
      moveCost: 1,
    });

    this.canopy.addPad({
      id: 'pad-crown',
      label: 'Crown',
      hotkey: '2',
      x: 646,
      y: 274,
      radius: 86,
      stages: 3,
      initialStage: 3,
      dragPerStage: 0.14,
      inertiaPerStage: 0.1,
      linkedFlywheel: primaryWheel,
      moveCost: 1,
    });

    this.canopy.addPad({
      id: 'pad-right',
      label: 'Right Pad',
      hotkey: '3',
      x: 758,
      y: 322,
      radius: 70,
      stages: 3,
      initialStage: 3,
      dragPerStage: 0.14,
      inertiaPerStage: 0.1,
      linkedFlywheel: secondaryWheel,
      moveCost: 1,
    });

    // 5. Interactive Objects (Wind Valve, Clutch Switch, Tachometer Sensor, Stone Bumper)
    this.objects.add(
      new WindValve({
        id: 'valve-cw',
        label: 'IMPULSE +',
        x: 215,
        y: 265,
        targetFlywheel: primaryWheel,
        impulse: 8.5,
        moveCost: 1,
      })
    );

    this.objects.add(
      new ClutchSwitch({
        id: 'clutch-main',
        label: 'Clutch',
        x: 640,
        y: 162,
        targetShaft: mainShaft,
        moveCost: 1,
      })
    );

    this.objects.add(
      new TachometerSensor({
        id: 'sensor-main',
        label: 'Sensor',
        x: 1065,
        y: 265,
        targetFlywheel: secondaryWheel,
        minRpm: band.min,
        maxRpm: band.max,
      })
    );

    this.objects.add(
      new StoneBumper({
        id: 'bumper-demo',
        label: 'DRAG STONE',
        x: 865,
        y: 485,
        radius: 24,
        draggable: true,
      })
    );

    // 6. Register collidables in CollisionSystem
    this.collisions.register(primaryWheel, { layer: 'flywheel', ignoreIds: ['shaft-main'] });
    this.collisions.register(secondaryWheel, { layer: 'flywheel', ignoreIds: ['shaft-main'] });
    this.collisions.register(mainShaft, {
      layer: 'shaft',
      ignoreIds: ['fw-main', 'fw-aux'],
    });
    for (const obj of this.objects.getAll()) {
      if (obj.collidable) {
        this.collisions.register(obj, { layer: 'object' });
      }
    }

    this.emitHudUpdate();
  }

  /**
   * Step engine simulation, pointer/keyboard interactions, coupled physics, and collisions.
   * @param {number} dt
   * @param {import('../core/InputManager.js').InputManager} input
   */
  step(dt, input) {
    this._handleInput(input);

    this.canopy.syncFlywheelLoads();
    this.shafts.applyAllGovernorTorques();
    this.flywheels.update(dt);
    this.shafts.solveAllCouplings();
    this.shafts.update(dt);

    const wind = this.activeLevel?.ambiance?.windIntensity ?? 0.35;
    this.canopy.update(dt, wind);
    this.objects.update(dt, { world: this });

    this.activeContacts = this.collisions.detectAll({ notify: true });
    if (this.activeContacts.length > 0) {
      this.eventBus.emit(EVENTS.COLLISION_DETECTED, {
        count: this.activeContacts.length,
        contacts: this.activeContacts,
      });
    }

    this._evaluateSafetyAndTargets(dt);
    this._emitSpeedChangeIfNeeded();
    this.emitHudUpdate();
  }

  _emitSpeedChangeIfNeeded() {
    const primary = this.flywheels.getPrimary();
    const aux = this.flywheels.getById('fw-aux');
    const pRpm = Math.round(primary ? primary.getRpm() : 0);
    const aRpm = Math.round(aux ? aux.getRpm() : 0);
    if (pRpm !== this._lastReportedPrimaryRpm || aRpm !== this._lastReportedAuxRpm) {
      this._lastReportedPrimaryRpm = pRpm;
      this._lastReportedAuxRpm = aRpm;
      this.eventBus.emit(EVENTS.FLYWHEEL_SPEED_CHANGED, {
        primaryRpm: primary ? primary.getRpm() : 0,
        auxRpm: aux ? aux.getRpm() : 0,
      });
    }
  }

  _tryPrunePad(pad) {
    if (!pad || !pad.canPrune()) return false;
    if (!this.hasMovesRemaining(pad.moveCost)) return false;
    if (!this.canopy.prunePad(pad)) return false;

    this.consumeMove(pad.moveCost);
    this.eventBus.emit(EVENTS.CANOPY_PRUNED, {
      pad,
      remainingStage: pad.stage,
    });
    return true;
  }

  _tryStepGovernor(delta) {
    if (!this.governorControl || !this.hasMovesRemaining(1)) return false;
    const changed = this.governorControl.stepNotch(delta);
    if (!changed) return false;

    this.consumeMove(1);
    this.eventBus.emit(EVENTS.GOVERNOR_CHANGED, {
      notchIndex: this.governorControl.notchIndex,
      drive: this.governorControl.getNotchValue(),
    });
    return true;
  }

  _tryStepRatio(delta) {
    const mainShaft = this.shafts.getById('shaft-main');
    if (!mainShaft || !this.hasMovesRemaining(1)) return false;
    if (!mainShaft.stepGearRatio(delta)) return false;
    this.consumeMove(1);
    this.eventBus.emit(EVENTS.GEAR_RATIO_CHANGED, { gearRatio: mainShaft.gearRatio });
    return true;
  }

  _tryToggleClutch() {
    const clutch = this.objects.getById('clutch-main');
    if (!clutch || !this.hasMovesRemaining(clutch.moveCost)) return false;
    if (!clutch.onClick()) return false;
    this.consumeMove(clutch.moveCost);
    this.eventBus.emit(EVENTS.OBJECT_INTERACTED, { object: clutch });
    return true;
  }

  _clearFlywheelHover() {
    for (const fw of this.flywheels.getAll()) {
      fw.isHovered = false;
    }
  }

  _selectFlywheel(fw) {
    if (!fw) return;
    this.selectedFlywheelId = fw.id;
    for (const item of this.flywheels.getAll()) {
      item.isSelected = item.id === fw.id;
    }
  }

  _handleInput(input) {
    if (!input) return;
    const pointer = input.getPointer();

    const governorCallbacks = {
      canSpendMove: (cost) => this.hasMovesRemaining(cost),
      onGovernorCommit: (notchIndex, drive) => {
        if (!this.consumeMove(1)) {
          this.governorControl.setNotchIndex(this.governorControl._dragStartNotch);
          return;
        }
        this.eventBus.emit(EVENTS.GOVERNOR_CHANGED, { notchIndex, drive });
      },
      onRatioShift: (gearRatio) => {
        this.consumeMove(1);
        this.eventBus.emit(EVENTS.GEAR_RATIO_CHANGED, { gearRatio });
      },
      onClutchToggle: () => {
        this.consumeMove(1);
        const clutch = this.objects.getById('clutch-main');
        const shaft = this.shafts.getById('shaft-main');
        if (clutch && shaft) {
          clutch.active = shaft.engaged;
          this.eventBus.emit(EVENTS.OBJECT_INTERACTED, { object: clutch });
        }
      },
    };

    const objectCallbacks = {
      canSpendMove: (cost) => this.hasMovesRemaining(cost),
      onAction: (obj) => {
        if (obj.moveCost > 0 && !this.consumeMove(obj.moveCost)) {
          return;
        }
        this.eventBus.emit(EVENTS.OBJECT_INTERACTED, { object: obj });
      },
    };

    // 1. Active drags retain exclusive pointer capture until release
    if (this.governorControl?.draggingSlider) {
      this.governorControl.handlePointer(pointer, governorCallbacks);
      this.canopy.clearHover();
      this.objects.clearHover();
      this._clearFlywheelHover();
    } else if (this.objects.draggedObject) {
      this.objects.handlePointer(pointer, objectCallbacks);
      this.governorControl?.clearHover();
      this.canopy.clearHover();
      this._clearFlywheelHover();
    } else {
      // 2. Governor Control Deck pointer interaction
      this.governorControl?.handlePointer(pointer, governorCallbacks);
      const overGovernor = Boolean(
        this.governorControl?.hoveredControl || this.governorControl?.draggingSlider
      );

      // 3. Canopy pruning via pointer click (only if not over governor deck)
      if (!overGovernor) {
        this.canopy.handlePointer(pointer, {
          onPrune: (pad) => this._tryPrunePad(pad),
        });
      } else {
        this.canopy.clearHover();
      }

      // 4. Interactive objects (WindValve, ClutchSwitch, StoneBumper)
      if (!overGovernor && !this.canopy.hoveredPad) {
        this.objects.handlePointer(pointer, objectCallbacks);
      } else {
        this.objects.clearHover();
      }

      // 5. Flywheel hover & click selection (only if not over higher-priority controls)
      const pointerBusy = Boolean(
        overGovernor ||
          this.canopy.hoveredPad ||
          this.objects.hoveredObject ||
          this.objects.draggedObject
      );
      const hoveredFw =
        pointer.inside && !pointerBusy ? this.flywheels.pickAt(pointer.x, pointer.y) : null;
      for (const fw of this.flywheels.getAll()) {
        fw.isHovered = fw === hoveredFw;
      }

      if (pointer.justPressed && hoveredFw && !pointerBusy) {
        this._selectFlywheel(hoveredFw);
      }
    }

    // 6. Keyboard Controls for Shaft Governing, Flywheel Trim, Ratio, Clutch, and Canopy Pruning
    if (!this.governorControl?.draggingSlider) {
      if (input.wasPressed(INPUT_ACTIONS.GOVERNOR_UP)) {
        this._tryStepGovernor(1);
      } else if (input.wasPressed(INPUT_ACTIONS.GOVERNOR_DOWN)) {
        this._tryStepGovernor(-1);
      }
    }

    if (input.wasPressed(INPUT_ACTIONS.RATIO_UP)) {
      this._tryStepRatio(1);
    } else if (input.wasPressed(INPUT_ACTIONS.RATIO_DOWN)) {
      this._tryStepRatio(-1);
    }

    if (input.wasPressed(INPUT_ACTIONS.TOGGLE_CLUTCH)) {
      this._tryToggleClutch();
    }

    if (input.wasPressed(INPUT_ACTIONS.PRUNE_PAD_1)) {
      this._tryPrunePad(this.canopy.getPadById('pad-left'));
    } else if (input.wasPressed(INPUT_ACTIONS.PRUNE_PAD_2)) {
      this._tryPrunePad(this.canopy.getPadById('pad-crown'));
    } else if (input.wasPressed(INPUT_ACTIONS.PRUNE_PAD_3)) {
      this._tryPrunePad(this.canopy.getPadById('pad-right'));
    }

    if (input.wasPressed(INPUT_ACTIONS.CYCLE_FLYWHEEL)) {
      const list = this.flywheels.getAll();
      if (list.length > 0) {
        const idx = list.findIndex((fw) => fw.id === this.selectedFlywheelId);
        const next = list[(idx + 1) % list.length];
        this._selectFlywheel(next);
      }
    }

    // Mouse wheel governor stepping (accumulated so trackpad micro-scrolls step 1 notch cleanly)
    const wheel = input.getWheelDelta();
    if (wheel !== 0 && pointer.inside && !this.governorControl?.draggingSlider) {
      this._wheelAccumulator += wheel;
      const threshold = 40;
      if (Math.abs(this._wheelAccumulator) >= threshold) {
        const dir = this._wheelAccumulator < 0 ? 1 : -1;
        this._wheelAccumulator = 0;
        this._tryStepGovernor(dir);
      }
    } else if (!pointer.inside) {
      this._wheelAccumulator = 0;
    }

    // Discrete manual flywheel trim impulse (A/D or Left/Right)
    const selectedFw =
      this.flywheels.getById(this.selectedFlywheelId) || this.flywheels.getPrimary();
    if (selectedFw) {
      if (input.wasPressed(INPUT_ACTIONS.SPIN_CW) && this.consumeMove(1)) {
        selectedFw.applyAngularImpulse(6.5);
      } else if (input.wasPressed(INPUT_ACTIONS.SPIN_CCW) && this.consumeMove(1)) {
        selectedFw.applyAngularImpulse(-6.5);
      }
    }
  }

  _evaluateSafetyAndTargets(dt = TIMING.FIXED_STEP_SEC) {
    const worst = this.flywheels.getWorstWarningState();
    if (worst.level !== this.lastWarningLevel) {
      this.lastWarningLevel = worst.level;
      this.eventBus.emit(EVENTS.REDLINE_WARNING, worst);
    }

    if (!this.redlineTripped && worst.maxRedlineTimer >= PHYSICS.REDLINE_TOLERANCE_SEC) {
      this.redlineTripped = true;
      this.eventBus.emit(EVENTS.REDLINE_TRIPPED, {
        redlineTimer: worst.maxRedlineTimer,
      });
    }

    const sensor = this.objects.getById('sensor-main');
    if (
      sensor &&
      !this.equilibriumAchieved &&
      worst.level !== 'redline' &&
      sensor.dwellSec >= PHYSICS.EQUILIBRIUM_HOLD_SEC
    ) {
      this.equilibriumAchieved = true;
    }

    if (
      !this.redlineTripped &&
      !this.equilibriumAchieved &&
      !this.movesExhausted &&
      this.getMovesRemaining() === 0 &&
      worst.level !== 'redline' &&
      !this._canReachTargetEquilibrium(sensor)
    ) {
      this._movesExhaustedTimer += dt;
      if (this._movesExhaustedTimer >= 0.75) {
        this.movesExhausted = true;
      }
    } else {
      this._movesExhaustedTimer = 0;
    }
  }

  _canReachTargetEquilibrium(sensor) {
    if (!sensor || !sensor.targetFlywheel) return true;
    if (sensor.inBand) return true;

    const targetFw = sensor.targetFlywheel;
    const currentSignedRpm = targetFw.getSignedRpm();
    const currentRpm = Math.abs(currentSignedRpm);
    const projectedSignedRpm = this._estimateSteadyStateSignedRpm(targetFw);
    const projectedRpm = Math.abs(projectedSignedRpm);

    if (currentRpm < sensor.minRpm && projectedRpm < sensor.minRpm) {
      return false;
    }

    const sameDirection =
      projectedRpm < 0.01 || currentSignedRpm * projectedSignedRpm >= 0;
    if (
      sameDirection &&
      currentRpm > sensor.maxRpm &&
      projectedRpm > sensor.maxRpm &&
      projectedRpm < targetFw.redlineRpm
    ) {
      return false;
    }

    return true;
  }

  _estimateSteadyStateSignedRpm(targetFw, dt = TIMING.FIXED_STEP_SEC) {
    const shaft = this.shafts.getConnectedTo(targetFw.id)[0] || null;

    if (!shaft || !shaft.engaged || !shaft.flywheelA || !shaft.flywheelB) {
      if (shaft && shaft.flywheelA === targetFw && Math.abs(shaft.governorDrive) >= 0.01) {
        const torque = shaft.governorDrive * shaft.maxDriveTorque;
        const effI = targetFw.getEffectiveInertia();
        const effD = targetFw.getEffectiveDamping();
        const decay = Math.exp((-effD * dt) / effI);
        const omega =
          1 - decay > 1e-8 ? (((torque * dt) / effI) * decay) / (1 - decay) : 0;
        if (Math.abs(omega) < PHYSICS.MIN_ANGULAR_VELOCITY) return 0;
        return clamp(omega * PHYSICS.RPM_PER_RAD_S, -targetFw.maxRpm, targetFw.maxRpm);
      }
      return 0;
    }

    const fwA = shaft.flywheelA;
    const fwB = shaft.flywheelB;
    const torque =
      Math.abs(shaft.governorDrive) < 0.01 ? 0 : shaft.governorDrive * shaft.maxDriveTorque;
    if (torque === 0) return 0;

    const k = shaft.direction * shaft.gearRatio;
    const iA = fwA.getEffectiveInertia();
    const iB = fwB.getEffectiveInertia();
    const eA = Math.exp((-fwA.getEffectiveDamping() * dt) / iA);
    const eB = Math.exp((-fwB.getEffectiveDamping() * dt) / iB);
    const denom = iA * (1 - eA) + k * k * iB * (1 - eB);

    const maxOmegaA = fwA.getMaxOmega();
    const omegaA = clamp(denom > 1e-8 ? (torque * dt * eA) / denom : 0, -maxOmegaA, maxOmegaA);
    const maxOmegaB = fwB.getMaxOmega();
    const omegaB = clamp(k * omegaA, -maxOmegaB, maxOmegaB);

    const omegaTarget = targetFw === fwA ? omegaA : omegaB;
    if (Math.abs(omegaTarget) < PHYSICS.MIN_ANGULAR_VELOCITY) return 0;
    return omegaTarget * PHYSICS.RPM_PER_RAD_S;
  }

  getHudSnapshot() {
    const primary = this.flywheels.getPrimary();
    const aux = this.flywheels.getById('fw-aux');
    const shaft = this.shafts.getById('shaft-main');
    const sensor = this.objects.getById('sensor-main');
    const worst = this.flywheels.getWorstWarningState();

    // Display monitored speed (primary or driven wheel) accurately
    const primaryRpm = primary ? primary.getRpm() : 0;
    const auxRpm = aux ? aux.getRpm() : 0;
    const maxRpm =
      Math.max(primary ? primary.maxRpm : 0, aux ? aux.maxRpm : 0) ||
      PHYSICS.DEFAULT_MAX_RPM;

    return {
      levelCode: this.activeLevel?.code ?? 'S-01',
      levelTitle: this.activeLevel?.title ?? 'Terrace',
      movesRemaining: this.getMovesRemaining(),
      movesUsed: this.movesUsed,
      moveBudget: this.moveBudget,
      flywheelRpm: primaryRpm,
      auxFlywheelRpm: auxRpm,
      flywheelSignedRpm: primary ? primary.getSignedRpm() : 0,
      flywheelMaxRpm: maxRpm,
      warningLevel: worst.level,
      redlineProgress: Math.min(1, worst.maxRedlineTimer / PHYSICS.REDLINE_TOLERANCE_SEC),
      governorPct: this.governorControl ? Math.round(this.governorControl.getNotchValue() * 100) : 0,
      gearRatio: shaft ? shaft.gearRatio : 1,
      clutchEngaged: shaft ? shaft.engaged : true,
      targetBand: sensor ? { min: sensor.minRpm, max: sensor.maxRpm } : null,
      sensorInBand: sensor ? sensor.inBand : false,
      equilibriumProgress: sensor
        ? Math.min(1, sensor.dwellSec / PHYSICS.EQUILIBRIUM_HOLD_SEC)
        : 0,
      contactCount: this.activeContacts.length,
    };
  }

  emitHudUpdate() {
    this.eventBus.emit(EVENTS.HUD_UPDATED, this.getHudSnapshot());
  }

  render(ctx, alpha = 1) {
    this.shafts.render(ctx, alpha);
    this.flywheels.render(ctx, alpha);
    this.canopy.render(ctx);
    this.objects.render(ctx, alpha);
    this.governorControl?.render(ctx);

    if (this.activeContacts.length > 0) {
      ctx.save();
      for (const { contact } of this.activeContacts) {
        ctx.fillStyle = 'rgba(218, 102, 72, 0.88)';
        ctx.beginPath();
        ctx.arc(contact.pointX, contact.pointY, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
