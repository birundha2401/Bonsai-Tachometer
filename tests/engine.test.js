import { SoundSystem } from '../src/audio/SoundSystem.js';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  EVENTS,
  GAME_STATES,
  PHYSICS,
} from '../src/config/constants.js';
import { LEVEL_MANIFEST } from '../src/config/levels.js';
import { EventBus } from '../src/core/EventBus.js';
import { GameLoop } from '../src/core/GameLoop.js';
import { GameState } from '../src/core/GameState.js';
import { InputManager } from '../src/core/InputManager.js';
import { LevelManager } from '../src/core/LevelManager.js';
import { CanopyPad, CanopySystem } from '../src/engine/CanopySystem.js';
import { EngineWorld } from '../src/engine/EngineWorld.js';
import { Flywheel, FlywheelSystem } from '../src/engine/Flywheel.js';
import { GovernorControl } from '../src/engine/GovernorControl.js';
import {
  ClutchSwitch,
  StoneBumper,
  TachometerSensor,
  WindValve,
} from '../src/engine/InteractiveObject.js';
import { Shaft, ShaftSystem } from '../src/engine/Shaft.js';
import {
  CollisionSystem,
  capsuleIntersectsCircle,
  circleIntersectsCircle,
  circleIntersectsRect,
  pointInCapsule,
  pointInCircle,
  pointInRect,
  rectIntersectsRect,
  segmentIntersectsSegment,
} from '../src/physics/Collision.js';
import { CanvasManager } from '../src/render/CanvasManager.js';
import { HUDController } from '../src/ui/HUDController.js';

function assert(condition, message) {
  if (!condition) {
    throw new Error(message || 'Assertion failed');
  }
}

function assertClose(actual, expected, tolerance = 1e-3, message = '') {
  if (Math.abs(actual - expected) > tolerance) {
    throw new Error(
      `${message ? message + ': ' : ''}Expected ${actual} to be within ${tolerance} of ${expected}`
    );
  }
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

// 1. EventBus
test('EventBus subscribes, emits, unsubscribes, and clears', () => {
  const bus = new EventBus();
  let count = 0;
  const off = bus.on('ping', (v) => {
    count += v;
  });
  bus.emit('ping', 3);
  assert(count === 3, 'Expected handler to receive 3');
  off();
  bus.emit('ping', 5);
  assert(count === 3, 'Expected unsubscribed handler not to run');
  bus.on('ping', () => {
    count += 10;
  });
  bus.clear();
  bus.emit('ping', 1);
  assert(count === 3, 'Expected clear() to remove all listeners');
});

// 2. GameState (menu, playing, paused, won, lost)
test('GameState enforces valid transitions across menu, playing, paused, won, and lost', () => {
  const bus = new EventBus();
  const gs = new GameState(bus, GAME_STATES.MENU);

  assert(gs.is(GAME_STATES.MENU), 'Initial state should be menu');
  assert(!gs.transition(GAME_STATES.WON), 'Menu -> Won should be rejected');
  assert(gs.transition(GAME_STATES.PLAYING), 'Menu -> Playing should succeed');
  assert(gs.isPlayable(), 'Playing should be playable');
  assert(gs.transition(GAME_STATES.PAUSED), 'Playing -> Paused should succeed');
  assert(!gs.isPlayable(), 'Paused should not be playable');
  assert(gs.transition(GAME_STATES.PLAYING), 'Paused -> Playing should succeed');
  assert(
    gs.transition(GAME_STATES.WON, { reason: 'Balanced' }),
    'Playing -> Won should succeed'
  );
  assert(gs.outcome?.reason === 'Balanced', 'Won outcome should carry reason');
  assert(gs.transition(GAME_STATES.PLAYING), 'Won -> Playing should succeed');
  assert(
    gs.transition(GAME_STATES.LOST, { reason: 'Redline' }),
    'Playing -> Lost should succeed'
  );
  assert(gs.transition(GAME_STATES.MENU), 'Lost -> Menu should succeed');

  gs.update(0.25);
  assertClose(gs.elapsedInState, 0.25, 1e-6, 'elapsedInState');
});

// 3. GameLoop fixed timestep & delta clamping
test('GameLoop steps fixed dt and clamps large frame jumps', () => {
  let updates = 0;
  let renderedAlpha = -1;
  const loop = new GameLoop({
    onUpdate: () => {
      updates += 1;
    },
    onRender: (alpha) => {
      renderedAlpha = alpha;
    },
  });

  loop.running = true;
  loop.lastTimestamp = 1000;
  // Simulate a huge 5-second pause jump -> clamped to MAX_DELTA_SEC (0.1s -> 6 fixed steps at 1/60)
  const origRaf = window.requestAnimationFrame;
  window.requestAnimationFrame = () => 1;
  try {
    loop._tick(6000);
  } finally {
    loop.running = false;
    window.requestAnimationFrame = origRaf;
  }

  assert(updates === 6, `Expected 6 clamped steps, got ${updates}`);
  assert(renderedAlpha >= 0 && renderedAlpha < 1, 'Alpha should be in [0, 1)');
});

// 4. CanvasManager & InputManager (keyboard + mouse)
test('CanvasManager scales coordinates and InputManager tracks keyboard & mouse events', () => {
  const container = document.createElement('div');
  const canvas = document.createElement('canvas');
  container.appendChild(canvas);
  container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 360 });
  canvas.getBoundingClientRect = () => ({ left: 100, top: 50, width: 640, height: 360 });

  const cm = new CanvasManager(canvas, container);
  const logical = cm.clientToLogical(100 + 320, 50 + 180);
  assertClose(logical.x, CANVAS_WIDTH / 2, 0.5, 'Logical center X');
  assertClose(logical.y, CANVAS_HEIGHT / 2, 0.5, 'Logical center Y');

  const input = new InputManager(canvas, cm);

  // Keyboard
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
  assert(input.isDown('KeyW'), 'KeyW should be down');
  assert(input.wasPressed('KeyW'), 'KeyW should be just pressed');
  input.endFrame();
  assert(input.isDown('KeyW') && !input.wasPressed('KeyW'), 'Edge trigger should clear');
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
  assert(input.wasReleased('KeyW'), 'KeyW should be just released');

  // Mouse pointer + drag + wheel
  canvas.dispatchEvent(
    new MouseEvent('pointerdown', { clientX: 260, clientY: 140, button: 0 })
  );
  assert(input.isMouseDown(0) && input.wasMousePressed(0), 'Left mouse button pressed');
  canvas.dispatchEvent(
    new MouseEvent('pointermove', { clientX: 300, clientY: 140 })
  );
  assert(input.getPointer().isDragging, 'Pointer movement >4px should enter dragging');
  canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, cancelable: true }));
  assert(input.getWheelDelta() === -120, 'Wheel delta should accumulate');

  input.destroy();
  cm.destroy();
});

// 5. 2D Collision Detection primitives & CollisionSystem
test('Collision primitives and CollisionSystem accurately detect contacts', () => {
  assert(pointInCircle(12, 10, { x: 10, y: 10, radius: 5 }), 'pointInCircle');
  assert(pointInRect(15, 25, { x: 10, y: 20, width: 20, height: 20 }), 'pointInRect');
  assert(
    pointInCapsule(50, 14, { x1: 0, y1: 10, x2: 100, y2: 10, radius: 5 }),
    'pointInCapsule'
  );

  const cc = circleIntersectsCircle(
    { x: 0, y: 0, radius: 10 },
    { x: 15, y: 0, radius: 10 }
  );
  assert(cc && cc.hit && cc.depth === 5 && cc.normalX === 1, 'circleIntersectsCircle');

  const rr = rectIntersectsRect(
    { x: 0, y: 0, width: 20, height: 20 },
    { x: 15, y: 5, width: 20, height: 20 }
  );
  assert(rr && rr.hit && rr.depth === 5, 'rectIntersectsRect');

  const cr = circleIntersectsRect(
    { x: 24, y: 10, radius: 6 },
    { x: 0, y: 0, width: 20, height: 20 }
  );
  assert(cr && cr.hit && cr.depth === 2, 'circleIntersectsRect');

  const capC = capsuleIntersectsCircle(
    { x1: 0, y1: 0, x2: 100, y2: 0, radius: 5 },
    { x: 50, y: 12, radius: 10 }
  );
  assert(capC && capC.hit && capC.depth === 3, 'capsuleIntersectsCircle');

  const ss = segmentIntersectsSegment(
    { x1: 0, y1: 0, x2: 20, y2: 20 },
    { x1: 0, y1: 20, x2: 20, y2: 0 }
  );
  assert(ss && ss.hit && Math.abs(ss.pointX - 10) < 1e-4, 'segmentIntersectsSegment');

  const cs = new CollisionSystem();
  const fw = new Flywheel({ id: 'a', x: 100, y: 100, radius: 40 });
  const stone = new StoneBumper({ id: 'b', x: 150, y: 100, radius: 20 });
  cs.register(fw);
  cs.register(stone);
  const contacts = cs.detectAll({ notify: true });
  assert(contacts.length === 1, 'CollisionSystem should report 1 contact');
  assert(fw.collisionFlash === 1 && stone.collisionFlash === 1, 'onCollision notified');
});

// 6. Flywheel & Coupled Shaft Speed Relationships
test('Coupled Shaft enforces accurate gear ratio and direction across Flywheels', () => {
  const fwA = new Flywheel({ id: 'a', x: 100, y: 100, inertia: 1.0, damping: 0 });
  const fwB = new Flywheel({ id: 'b', x: 300, y: 100, inertia: 1.0, damping: 0 });
  const shaft = new Shaft({
    id: 's1',
    flywheelA: fwA,
    flywheelB: fwB,
    gearRatio: 1.5,
    direction: -1,
    efficiency: 1.0,
    engaged: true,
    governorDrive: 0.5,
    maxDriveTorque: 20,
  });

  const fws = new FlywheelSystem();
  fws.add(fwA);
  fws.add(fwB);
  const shafts = new ShaftSystem();
  shafts.add(shaft);

  for (let i = 0; i < 60; i++) {
    shafts.applyAllGovernorTorques();
    fws.update(1 / 60);
    shafts.solveAllCouplings();
  }

  assert(fwA.getRpm() > 20, 'Driven flywheel A should accelerate');
  assertClose(
    fwB.getSignedRpm(),
    -1.5 * fwA.getSignedRpm(),
    0.5,
    'Coupled flywheel B speed should match -1.5x flywheel A'
  );

  // Disengage clutch -> independent coasting
  shaft.engaged = false;
  const speedBAtRelease = fwB.getSignedRpm();
  fwA.applyAngularImpulse(10);
  fws.update(1 / 60);
  shafts.solveAllCouplings();
  assertClose(fwB.getSignedRpm(), speedBAtRelease, 0.2, 'Disengaged B should stay decoupled');
});

// 6b. Flywheel Acceleration, Damping, Immediate Warning Sync & Gear Ratios
test('Flywheels accelerate from low torque, damp to rest, sync warnings on ratio shifts, and emit speed events', () => {
  const fwLow = new Flywheel({ id: 'low', x: 0, y: 0, inertia: 2.0, damping: 0.4 });
  for (let i = 0; i < 120; i++) {
    fwLow.applyTorque(0.4); // 0.4 / 2.0 * (1/60) = 0.0033 < MIN_ANGULAR_VELOCITY per step
    fwLow.step(1 / 60);
  }
  assert(fwLow.getRpm() > 2, 'Low continuous torque should accumulate from rest');
  for (let i = 0; i < 1800; i++) {
    fwLow.step(1 / 60);
  }
  assert(fwLow.getRpm() === 0, 'Damping with no torque should settle to 0 RPM');

  // Immediate warning sync after gear ratio shift
  const bus = new EventBus();
  let speedEvents = 0;
  bus.on(EVENTS.FLYWHEEL_SPEED_CHANGED, () => {
    speedEvents += 1;
  });
  const world = new EngineWorld(bus);
  world.loadStageShell(LEVEL_MANIFEST[0]);
  world.governorControl.setNotchIndex(4);
  world.canopy.prunePad(world.canopy.getPadById('pad-left'));
  world.canopy.prunePad(world.canopy.getPadById('pad-crown'));
  world.canopy.prunePad(world.canopy.getPadById('pad-right'));
  const shaft = world.shafts.getById('shaft-main');
  shaft.gearRatio = 0.75;
  for (let i = 0; i < 300; i++) {
    world.step(1 / 60, null);
  }
  const fwB = world.flywheels.getById('fw-aux');
  assert(fwB.warningLevel === 'normal', 'At 0.75x fwB should be below caution');
  shaft.stepGearRatio(3); // 0.75 -> 1.5
  world.step(1 / 60, null);
  assert(fwB.getRpm() >= fwB.warningRpm, 'Ratio shift 0.75->1.5 should push fwB above warningRpm');
  assert(fwB.warningLevel === 'caution', 'Warning level should sync immediately after coupling');
  assert(speedEvents > 0, 'FLYWHEEL_SPEED_CHANGED should emit as speed changes');
});

// 7. Canopy Pruning Mechanics
test('Canopy pruning reduces drag & inertia so coupled flywheel reaches higher RPM', () => {
  function runSteadyRpm(pruneCount) {
    const fw = new Flywheel({ id: 'fw', x: 200, y: 200, inertia: 1.0, damping: 0.2 });
    const canopy = new CanopySystem();
    const pad = canopy.addPad(
      new CanopyPad({
        id: 'p1',
        label: 'Crown',
        x: 200,
        y: 120,
        stages: 3,
        initialStage: 3,
        dragPerStage: 0.3,
        inertiaPerStage: 0.15,
        linkedFlywheel: fw,
      })
    );
    for (let i = 0; i < pruneCount; i++) {
      canopy.prunePad(pad);
    }
    canopy.syncFlywheelLoads();
    for (let i = 0; i < 360; i++) {
      fw.applyTorque(10);
      fw.step(1 / 60);
    }
    return fw.getRpm();
  }

  const unprunedRpm = runSteadyRpm(0);
  const prunedRpm = runSteadyRpm(3);
  assert(
    prunedRpm > unprunedRpm * 2.0,
    `Expected pruned RPM (${prunedRpm.toFixed(1)}) > 2x unpruned (${unprunedRpm.toFixed(1)})`
  );

  // Dragging across multiple pads prunes each pad once per stroke and spawns leaves
  const fw2 = new Flywheel({ id: 'fw2', x: 500, y: 200 });
  const cs = new CanopySystem();
  const pA = cs.addPad({ id: 'a', label: 'A', x: 100, y: 100, linkedFlywheel: fw2 });
  const pB = cs.addPad({ id: 'b', label: 'B', x: 300, y: 100, linkedFlywheel: fw2 });
  const initialDrag = fw2.externalDrag;
  cs.handlePointer({ x: 100, y: 100, inside: true, isDown: true, justPressed: true, isDragging: false });
  cs.handlePointer({ x: 110, y: 100, inside: true, isDown: true, justPressed: false, isDragging: true });
  cs.handlePointer({ x: 300, y: 100, inside: true, isDown: true, justPressed: false, isDragging: true });
  cs.handlePointer({ x: 300, y: 100, inside: false, isDown: false, justPressed: false, isDragging: false });
  assert(pA.stage === 2 && pB.stage === 2, 'Drag stroke should prune each crossed pad once');
  assert(cs.fallingLeaves.length === 24, 'Each pruned pad should spawn 12 falling leaves');
  assert(fw2.externalDrag < initialDrag, 'Pruning should reduce linked flywheel externalDrag');
});

// 8. Redline Warnings, Overheat Loss, Move Budget & Equilibrium Win
test('EngineWorld handles move budget, redline warnings, and equilibrium outcomes', () => {
  const bus = new EventBus();
  const world = new EngineWorld(bus);
  world.loadStageShell(LEVEL_MANIFEST[0]);

  const initialMoves = world.getMovesRemaining();
  assert(initialMoves === 12, 'S-01 should start with 12 moves');

  // Prune a canopy pad via EngineWorld helper
  const pad = world.canopy.getPadById('pad-crown');
  assert(world._tryPrunePad(pad), 'Pruning pad should succeed');
  assert(world.getMovesRemaining() === initialMoves - 1, 'Pruning should consume 1 move');

  // Step governor & ratio
  assert(world._tryStepGovernor(1), 'Stepping governor up should succeed');
  assert(world.getMovesRemaining() === initialMoves - 2, 'Governor step should consume 1 move');
  assert(world._tryStepRatio(1), 'Stepping gear ratio up should succeed');
  assert(world.getMovesRemaining() === initialMoves - 3, 'Ratio shift should consume 1 move');

  // Exhaust remaining moves
  while (world.getMovesRemaining() > 0) {
    world.consumeMove(1);
  }
  assert(!world._tryPrunePad(pad), 'Pruning should be blocked at 0 moves');

  // Test Redline threshold & trip
  const fwB = world.flywheels.getById('fw-aux');
  fwB.setRpm(220);
  assert(fwB.warningLevel === 'caution', '220 RPM should trigger caution');
  fwB.setRpm(265);
  assert(fwB.warningLevel === 'redline', '265 RPM should trigger redline');

  for (let i = 0; i < 200; i++) {
    fwB.setRpm(265);
    world.flywheels.update(1 / 60);
    world._evaluateSafetyAndTargets();
    if (world.redlineTripped) break;
  }
  assert(world.redlineTripped, 'Sustained redline should trip overheat');

  // Test TachometerSensor equilibrium achievement
  world.loadStageShell(LEVEL_MANIFEST[0]);
  const fwA2 = world.flywheels.getById('fw-main');
  const fwB2 = world.flywheels.getById('fw-aux');
  fwA2.setRpm(108);
  fwB2.setRpm(135); // Inside 110..160 target band
  for (let i = 0; i < 150; i++) {
    fwA2.setRpm(108);
    fwB2.setRpm(135);
    world.objects.update(1 / 60, { world });
    world._evaluateSafetyAndTargets();
    if (world.equilibriumAchieved) break;
  }
  assert(world.equilibriumAchieved, 'Holding target RPM band should achieve equilibrium');
});

// 8b. Move Budget Exhaustion Loss
test('EngineWorld triggers movesExhausted when 0 moves remain and equilibrium is unreachable', () => {
  const bus = new EventBus();
  const world = new EngineWorld(bus);
  world.loadStageShell(LEVEL_MANIFEST[0]);

  // Exhaust moves with steady state (~72 RPM) below target band (110..160 RPM)
  while (world.getMovesRemaining() > 0) {
    world.consumeMove(1);
  }
  for (let i = 0; i < 90; i++) {
    world.step(1 / 60, null);
    if (world.movesExhausted) break;
  }
  assert(world.movesExhausted, 'Unreachable target RPM at 0 moves should set movesExhausted');

  // Exhausting moves on a valid trajectory (governor 100% -> ~144 RPM) should still win
  world.loadStageShell(LEVEL_MANIFEST[0]);
  world._tryStepGovernor(1);
  world._tryStepGovernor(1);
  while (world.getMovesRemaining() > 0) {
    world.consumeMove(1);
  }
  for (let i = 0; i < 400; i++) {
    world.step(1 / 60, null);
    assert(!world.movesExhausted, 'Reachable equilibrium at 0 moves should not trigger loss');
    if (world.equilibriumAchieved) break;
  }
  assert(world.equilibriumAchieved, 'Reachable target RPM at 0 moves should achieve equilibrium');

  // Redline on another wheel must prevent banking dwellSec or winning
  world.loadStageShell(LEVEL_MANIFEST[0]);
  const fwA3 = world.flywheels.getById('fw-main');
  const fwB3 = world.flywheels.getById('fw-aux');
  const sensor3 = world.objects.getById('sensor-main');
  for (let i = 0; i < 150; i++) {
    fwA3.setRpm(265); // redline on fwA
    fwB3.setRpm(135); // inside S-01 target band on fwB
    world.flywheels.update(1 / 60);
    world.objects.update(1 / 60, { world });
    world._evaluateSafetyAndTargets(1 / 60);
  }
  assert(sensor3.dwellSec === 0, 'Dwell timer must not advance while another flywheel is redlining');
  assert(!world.equilibriumAchieved, 'Cannot win while any flywheel is in redline');

  // Stage S-05 upper target band (248 RPM) should not falsely trip redline
  world.loadStageShell(LEVEL_MANIFEST[4]);
  const fwB5 = world.flywheels.getById('fw-aux');
  for (let i = 0; i < 150; i++) {
    fwB5.setRpm(248);
    world.flywheels.update(1 / 60);
    world.objects.update(1 / 60, { world });
    world._evaluateSafetyAndTargets(1 / 60);
    if (world.equilibriumAchieved) break;
  }
  assert(world.equilibriumAchieved && !world.redlineTripped, 'S-05 target band 248 RPM should win cleanly');
});

// 9. InteractiveObject & GovernorControl behaviors
test('InteractiveObject subclasses and GovernorControl respond accurately', () => {
  const fw = new Flywheel({ id: 'fw', x: 100, y: 100, inertia: 1.0 });
  const shaft = new Shaft({ id: 's', flywheelA: fw, engaged: true });
  const clutch = new ClutchSwitch({ id: 'c', x: 50, y: 50, targetShaft: shaft });
  const valve = new WindValve({ id: 'v', x: 150, y: 50, targetFlywheel: fw, impulse: 6 });
  const sensor = new TachometerSensor({
    id: 't',
    x: 200,
    y: 50,
    targetFlywheel: fw,
    minRpm: 40,
    maxRpm: 80,
  });

  assert(clutch.onClick() && !shaft.engaged, 'ClutchSwitch toggles shaft off');
  assert(valve.onClick() && fw.getRpm() > 40, 'WindValve accelerates flywheel');
  sensor.update(0.1, {});
  assert(sensor.inBand, 'TachometerSensor detects RPM in band');

  const gov = new GovernorControl({ targetShaft: shaft, initialNotchIndex: 2 });
  assertClose(gov.getNotchValue(), 0.5, 1e-6, 'Initial governor notch 50%');
  assert(gov.stepNotch(1) && gov.getNotchValue() === 0.75, 'Governor steps to 75%');
  assert(gov.stepNotch(1) && gov.getNotchValue() === 1.0, 'Governor steps to 100%');
  assert(!gov.stepNotch(1), 'Governor clamps at 100%');
  assert(gov.setNotchIndex(0) && gov.getNotchValue() === 0, 'Governor reaches 0% notch');
  assert(gov.setNotchIndex(1) && gov.getNotchValue() === 0.25, 'Governor reaches 25% notch');

  // Verify all 4 gear ratios step up and down cleanly
  assert(shaft.gearRatio === 1.0, 'Initial shaft gearRatio is 1.0');
  assert(shaft.stepGearRatio(-1) && shaft.gearRatio === 0.75, 'Gear ratio steps to 0.75x');
  assert(!shaft.stepGearRatio(-1), 'Gear ratio clamps at 0.75x');
  assert(shaft.stepGearRatio(1) && shaft.gearRatio === 1.0, 'Gear ratio steps to 1.0x');
  assert(shaft.stepGearRatio(1) && shaft.gearRatio === 1.25, 'Gear ratio steps to 1.25x');
  assert(shaft.stepGearRatio(1) && shaft.gearRatio === 1.5, 'Gear ratio steps to 1.5x');
  assert(!shaft.stepGearRatio(1), 'Gear ratio clamps at 1.5x');
});

// 10. HUDController real-time metrics & overlay synchronization
test('HUDController updates level, moves, flywheel speed, and state overlays', () => {
  const bus = new EventBus();
  const gs = new GameState(bus, GAME_STATES.MENU);
  const lm = new LevelManager(bus);
  const world = new EngineWorld(bus);

  // Build minimal DOM fixture in an isolated container
  const fixture = document.createElement('div');
  fixture.innerHTML = `
    <span id="hud-level-label"></span>
    <span id="hud-moves-label"></span>
    <span id="hud-speed-pill"><span id="hud-speed-label"></span><span id="hud-speed-fill"></span></span>
    <span id="hud-state-label"></span>
    <div id="level-grid"></div>
    <p id="pause-level-meta"></p>
    <p id="won-summary"></p>
    <p id="lost-summary"></p>
    <button id="btn-pause"></button>
    <section id="overlay-menu"></section>
    <section id="overlay-levels" hidden></section>
    <section id="overlay-pause" hidden></section>
    <section id="overlay-won" hidden></section>
    <section id="overlay-lost" hidden></section>
  `;
  document.body.appendChild(fixture);

  try {
    const hud = new HUDController({ eventBus: bus, gameState: gs, levelManager: lm, world });
    world.loadStageShell(lm.getActiveLevel());
    gs.transition(GAME_STATES.PLAYING);
    world.flywheels.getById('fw-aux').setRpm(255);
    world.emitHudUpdate();

    assert(
      document.getElementById('hud-level-label').textContent.includes('S-01'),
      'HUD level label updated'
    );
    assert(
      document.getElementById('hud-moves-label').textContent.includes('12 / 12'),
      'HUD move budget updated'
    );
    assert(
      document.getElementById('hud-speed-label').textContent.includes('REDLINE!'),
      'HUD speed warning updated'
    );
    assert(
      document.getElementById('hud-speed-pill').classList.contains('is-redline'),
      'HUD speed pill has redline class'
    );
    assert(document.getElementById('overlay-menu').hidden === true, 'Menu overlay hidden in playing');

    // Stage 5 victory should not expose or wrap Next Stage back to Stage 1
    lm.selectLevelById(5);
    assert(!lm.hasNextLevel(), 'Stage 5 has no next level');
    assert(!lm.advanceLevel() && lm.getActiveLevel().id === 5, 'advanceLevel must not wrap Stage 5 to Stage 1');
    gs.transition(GAME_STATES.WON, { reason: 'Mastered' });
    assert(hud.el.wonSummary !== undefined, 'HUDController rendered win state');
    hud.destroy();
  } finally {
    fixture.remove();
  }
});

// 11. SoundSystem mute toggle & safe EventBus integration
test('SoundSystem toggles mute state and handles gameplay events safely', () => {
  const bus = new EventBus();
  const sound = new SoundSystem({ eventBus: bus });
  const initialMuted = sound.isMuted();
  assert(sound.toggleMute() === !initialMuted, 'toggleMute flips mute state');
  assert(sound.setMuted(false) === false, 'setMuted(false) unmutes');
  assert(sound.setMuted(true) === true, 'setMuted(true) mutes');

  // Emitting all audio-mapped events should not throw even without AudioContext
  bus.emit(EVENTS.CANOPY_PRUNED, { remainingStage: 2 });
  bus.emit(EVENTS.GOVERNOR_CHANGED, { notchIndex: 3 });
  bus.emit(EVENTS.GEAR_RATIO_CHANGED, { gearRatio: 1.5 });
  bus.emit(EVENTS.OBJECT_INTERACTED, { object: { type: 'clutch_switch', active: false } });
  bus.emit(EVENTS.FLYWHEEL_SPEED_CHANGED, { primaryRpm: 120, auxRpm: 150 });
  bus.emit(EVENTS.REDLINE_WARNING, { level: 'redline' });
  bus.emit(EVENTS.STATE_CHANGED, { current: GAME_STATES.WON });
  bus.emit(EVENTS.STATE_CHANGED, { current: GAME_STATES.LOST });

  sound.destroy();
});

// 12. LevelManager localStorage progress persistence & best moves preservation
test('LevelManager persists completed stages and lowest bestMovesUsed in localStorage', () => {
  const testKey = 'bonsai_test_progress_' + Date.now();
  try {
    const bus = new EventBus();
    const lm1 = new LevelManager(bus, { storageKey: testKey });
    lm1.markCompleted(1, { movesUsed: 5, movesRemaining: 7, moveBudget: 12 });
    // Worse score must not overwrite better bestMovesUsed
    lm1.markCompleted(1, { movesUsed: 9, movesRemaining: 3, moveBudget: 12 });
    // Better score updates bestMovesUsed
    lm1.markCompleted(1, { movesUsed: 3, movesRemaining: 9, moveBudget: 12 });
    // Worse score again must not overwrite
    lm1.markCompleted(1, { movesUsed: 6, movesRemaining: 6, moveBudget: 12 });

    const lm2 = new LevelManager(new EventBus(), { storageKey: testKey });
    const s1 = lm2.getAllLevels()[0];
    assert(s1.completed === true, 'Completed state restored from localStorage');
    assert(s1.bestMovesUsed === 3, `Expected bestMovesUsed=3, got ${s1.bestMovesUsed}`);
    assert(lm2.getAllLevels()[1].completed === false, 'Uncompleted stages stay false');
  } finally {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(testKey);
    }
  }
});

export async function runAllTests() {
  const results = [];
  for (const t of tests) {
    try {
      await t.fn();
      results.push({ name: t.name, passed: true });
    } catch (err) {
      results.push({ name: t.name, passed: false, error: err?.message || String(err) });
    }
  }
  return results;
}
