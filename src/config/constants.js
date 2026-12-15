/**
 * Core configuration constants for G1521-Bonsai Tachometer.
 * Keeps logical coordinate dimensions, timing, physics, states, and palette centralized.
 */

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;

export const TIMING = Object.freeze({
  FIXED_STEP_SEC: 1 / 60,
  MAX_DELTA_SEC: 0.1,
});

export const PHYSICS = Object.freeze({
  TWO_PI: Math.PI * 2,
  RPM_PER_RAD_S: 60 / (Math.PI * 2),
  RAD_S_PER_RPM: (Math.PI * 2) / 60,
  DEFAULT_DAMPING: 0.28,
  MIN_ANGULAR_VELOCITY: 0.01,
});

export const GAME_STATES = Object.freeze({
  MENU: 'menu',
  LEVEL_SELECT: 'level_select',
  PLAYING: 'playing',
  PAUSED: 'paused',
  WON: 'won',
  LOST: 'lost',
});

export const STATE_LABELS = Object.freeze({
  [GAME_STATES.MENU]: 'Menu',
  [GAME_STATES.LEVEL_SELECT]: 'Stage Blueprint',
  [GAME_STATES.PLAYING]: 'Playing',
  [GAME_STATES.PAUSED]: 'Paused',
  [GAME_STATES.WON]: 'Won',
  [GAME_STATES.LOST]: 'Lost',
});

export const VALID_TRANSITIONS = Object.freeze({
  [GAME_STATES.MENU]: [GAME_STATES.PLAYING, GAME_STATES.LEVEL_SELECT],
  [GAME_STATES.LEVEL_SELECT]: [GAME_STATES.MENU, GAME_STATES.PLAYING, GAME_STATES.PAUSED],
  [GAME_STATES.PLAYING]: [
    GAME_STATES.PAUSED,
    GAME_STATES.WON,
    GAME_STATES.LOST,
    GAME_STATES.MENU,
    GAME_STATES.LEVEL_SELECT,
  ],
  [GAME_STATES.PAUSED]: [GAME_STATES.PLAYING, GAME_STATES.MENU, GAME_STATES.LEVEL_SELECT],
  [GAME_STATES.WON]: [GAME_STATES.PLAYING, GAME_STATES.LEVEL_SELECT, GAME_STATES.MENU],
  [GAME_STATES.LOST]: [GAME_STATES.PLAYING, GAME_STATES.LEVEL_SELECT, GAME_STATES.MENU],
});

export const INPUT_ACTIONS = Object.freeze({
  CONFIRM: ['Enter', 'Space'],
  PAUSE: ['Escape', 'KeyP'],
  LEVEL_MENU: ['KeyL'],
  RESET_STAGE: ['KeyR'],
  PREV_LEVEL: ['BracketLeft'],
  NEXT_LEVEL: ['BracketRight'],
  SPIN_CW: ['ArrowRight', 'KeyD'],
  SPIN_CCW: ['ArrowLeft', 'KeyA'],
  TOGGLE_PRIMARY_CLUTCH: ['Space'],
  CYCLE_INTERACTIVE: ['Tab'],
});

export const EVENTS = Object.freeze({
  STATE_CHANGED: 'state:changed',
  LEVEL_CHANGED: 'level:changed',
  LEVEL_RESET: 'level:reset',
  METRICS_UPDATED: 'metrics:updated',
  HUD_UPDATED: 'hud:updated',
  MOVE_CONSUMED: 'move:consumed',
  FLYWHEEL_SPEED_CHANGED: 'flywheel:speed_changed',
  COLLISION_DETECTED: 'collision:detected',
  OBJECT_INTERACTED: 'object:interacted',
});

export const TERRACE_PALETTE = Object.freeze({
  skyTop: '#d7e3d4',
  skyMid: '#efe6cf',
  skyHorizon: '#f5d9b1',
  mountainFar: '#8ca08c',
  mountainNear: '#6a826c',
  hinokiLight: '#d3a978',
  hinokiMid: '#b58656',
  hinokiDark: '#7a5634',
  gravelLight: '#dedad0',
  gravelShadow: '#c7c1b4',
  stoneDark: '#474f4b',
  stoneMid: '#68716b',
  ceramicPot: '#364d56',
  ceramicRim: '#4a6670',
  trunkBark: '#564133',
  trunkHighlight: '#735847',
  mossBright: '#6c9c58',
  mossMid: '#4c7a42',
  mossDeep: '#2e512d',
  brassRim: '#c98e33',
  brassBright: '#e6b45c',
  brassFace: '#f5eedc',
  copper: '#b86246',
  inkDark: '#232a23',
});
