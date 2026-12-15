import { EVENTS, INPUT_ACTIONS } from '../config/constants.js';
import { CollisionSystem } from '../physics/Collision.js';
import { FlywheelSystem } from './Flywheel.js';
import {
  ClutchSwitch,
  InteractiveObjectSystem,
  StoneBumper,
  TachometerSensor,
  WindValve,
} from './InteractiveObject.js';
import { ShaftSystem } from './Shaft.js';

/**
 * Integrates FlywheelSystem, ShaftSystem, InteractiveObjectSystem, CollisionSystem,
 * and Move Budget management for the active stage shell or level.
 */
export class EngineWorld {
  /**
   * @param {import('../core/EventBus.js').EventBus} eventBus
   */
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.flywheels = new FlywheelSystem();
    this.shafts = new ShaftSystem();
    this.objects = new InteractiveObjectSystem();
    this.collisions = new CollisionSystem();

    this.activeLevel = null;
    this.moveBudget = 0;
    this.movesUsed = 0;
    this.activeContacts = [];
    this.selectedFlywheelId = null;
  }

  clear() {
    this.flywheels.clear();
    this.shafts.clear();
    this.objects.clear();
    this.collisions.clear();
    this.activeContacts = [];
    this.selectedFlywheelId = null;
  }

  getMovesRemaining() {
    return Math.max(0, this.moveBudget - this.movesUsed);
  }

  /**
   * Attempt to spend moves from the stage move budget.
   * @param {number} cost
   * @returns {boolean}
   */
  consumeMove(cost = 1) {
    if (cost <= 0) return true;
    if (this.getMovesRemaining() < cost) return false;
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
   * Initialize the reusable calibration workbench for the selected level metadata.
   * Complete puzzle levels are intentionally deferred; this wires all engine systems
   * (flywheels, shafts, interactive objects, collisions, move budget, and HUD speed).
   * @param {Object} levelConfig
   */
  loadStageShell(levelConfig) {
    this.clear();
    this.activeLevel = levelConfig;
    this.moveBudget = levelConfig?.moveBudget ?? 10;
    this.movesUsed = 0;

    // 1. Reusable Flywheels
    const primaryWheel = this.flywheels.add({
      id: 'fw-main',
      label: 'FW-A',
      x: 410,
      y: 255,
      radius: 58,
      inertia: 1.2,
      damping: 0.24,
      maxRpm: 300,
      initialRpm: 0,
      isPrimary: true,
      spokeCount: 5,
    });

    const secondaryWheel = this.flywheels.add({
      id: 'fw-aux',
      label: 'FW-B',
      x: 870,
      y: 255,
      radius: 44,
      inertia: 0.85,
      damping: 0.28,
      maxRpm: 300,
      initialRpm: 0,
      isPrimary: false,
      spokeCount: 4,
    });

    this.selectedFlywheelId = primaryWheel.id;
    primaryWheel.isSelected = true;

    // 2. Reusable Shaft linking FW-A and FW-B
    const mainShaft = this.shafts.add({
      id: 'shaft-main',
      label: 'Shaft-1',
      flywheelA: primaryWheel,
      flywheelB: secondaryWheel,
      gearRatio: 1.3,
      efficiency: 0.96,
      direction: 1,
      engaged: true,
      collidable: true,
    });

    // 3. Reusable Interactive Objects
    this.objects.add(
      new WindValve({
        id: 'valve-cw',
        label: 'IMPULSE +',
        x: 270,
        y: 255,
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
        y: 185,
        targetShaft: mainShaft,
        moveCost: 1,
      })
    );

    const band = levelConfig?.targetRpmBand || { min: 110, max: 160 };
    this.objects.add(
      new TachometerSensor({
        id: 'sensor-main',
        label: 'Sensor',
        x: 995,
        y: 255,
        targetFlywheel: secondaryWheel,
        minRpm: band.min,
        maxRpm: band.max,
      })
    );

    this.objects.add(
      new StoneBumper({
        id: 'bumper-demo',
        label: 'DRAG STONE',
        x: 780,
        y: 455,
        radius: 24,
        draggable: true,
      })
    );

    // 4. Register collidables in CollisionSystem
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
   * Step engine simulation, pointer/keyboard interactions, and collision detection.
   * @param {number} dt
   * @param {import('../core/InputManager.js').InputManager} input
   */
  step(dt, input) {
    this._handleInput(dt, input);

    this.flywheels.update(dt);
    this.shafts.update(dt);
    this.objects.update(dt, { world: this });

    // Pairwise collision detection across flywheels, shafts, and interactive objects
    this.activeContacts = this.collisions.detectAll({ notify: true });
    if (this.activeContacts.length > 0) {
      this.eventBus.emit(EVENTS.COLLISION_DETECTED, {
        count: this.activeContacts.length,
        contacts: this.activeContacts,
      });
    }

    this.emitHudUpdate();
  }

  _handleInput(dt, input) {
    const pointer = input.getPointer();

    // Pointer hover & click on flywheels
    const hoveredFw = pointer.inside ? this.flywheels.pickAt(pointer.x, pointer.y) : null;
    for (const fw of this.flywheels.getAll()) {
      fw.isHovered = fw === hoveredFw;
    }

    if (pointer.justPressed && hoveredFw) {
      this.selectedFlywheelId = hoveredFw.id;
      for (const fw of this.flywheels.getAll()) {
        fw.isSelected = fw.id === hoveredFw.id;
      }
    }

    // Pointer hover/click/drag on interactive objects (respects move budget)
    this.objects.handlePointer(pointer, {
      onAction: (obj) => {
        if (obj.moveCost > 0) {
          this.consumeMove(obj.moveCost);
        }
        this.eventBus.emit(EVENTS.OBJECT_INTERACTED, { object: obj });
      },
    });

    // Keyboard torque controls on the selected flywheel
    const selectedFw =
      this.flywheels.getById(this.selectedFlywheelId) || this.flywheels.getPrimary();
    if (selectedFw) {
      const torqueMag = 16;
      if (input.isDown(INPUT_ACTIONS.SPIN_CW)) {
        selectedFw.applyTorque(torqueMag);
      } else if (input.isDown(INPUT_ACTIONS.SPIN_CCW)) {
        selectedFw.applyTorque(-torqueMag);
      }

      // Mouse wheel fine-tunes selected flywheel speed
      const wheel = input.getWheelDelta();
      if (wheel !== 0 && pointer.inside) {
        selectedFw.applyAngularImpulse(wheel < 0 ? 1.8 : -1.8);
      }
    }

    // Space toggles the clutch switch if moves remain
    if (input.wasPressed(INPUT_ACTIONS.TOGGLE_PRIMARY_CLUTCH)) {
      const clutch = this.objects.getById('clutch-main');
      if (clutch && this.getMovesRemaining() >= clutch.moveCost) {
        if (clutch.onClick()) {
          this.consumeMove(clutch.moveCost);
          this.eventBus.emit(EVENTS.OBJECT_INTERACTED, { object: clutch });
        }
      }
    }

    // Prevent unused-parameter lint issues while keeping dt available
    void dt;
  }

  getHudSnapshot() {
    const primary = this.flywheels.getPrimary();
    const speedRpm = primary ? primary.getRpm() : 0;
    const maxRpm = primary ? primary.maxRpm : 300;
    return {
      levelCode: this.activeLevel?.code ?? 'S-01',
      levelTitle: this.activeLevel?.title ?? 'Terrace',
      movesRemaining: this.getMovesRemaining(),
      moveBudget: this.moveBudget,
      flywheelRpm: speedRpm,
      flywheelMaxRpm: maxRpm,
      contactCount: this.activeContacts.length,
    };
  }

  emitHudUpdate() {
    this.eventBus.emit(EVENTS.HUD_UPDATED, this.getHudSnapshot());
  }

  render(ctx, alpha = 1) {
    this.shafts.render(ctx, alpha);
    this.flywheels.render(ctx, alpha);
    this.objects.render(ctx, alpha);

    // Subtle visual contact indicators when collisions occur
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
