/**
 * Core configuration constants for G1521-Bonsai Tachometer.
 * Keeps logical coordinate dimensions, timing, states, and palette tokens centralized.
 */

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;

export const TIMING = Object.freeze({
  FIXED_STEP_SEC: 1 / 60,
  MAX_DELTA_SEC: 0.1,
});

export const GAME_STATES = Object.freeze({
  BOOT: 'boot',
  TITLE: 'title',
  LEVEL_SELECT: 'level_select',
  STAGE_READY: 'stage_ready',
  PAUSED: 'paused',
});

export const STATE_LABELS = Object.freeze({
  [GAME_STATES.BOOT]: 'Booting',
  [GAME_STATES.TITLE]: 'Title',
  [GAME_STATES.LEVEL_SELECT]: 'Stage Blueprint',
  [GAME_STATES.STAGE_READY]: 'Stage Shell',
  [GAME_STATES.PAUSED]: 'Paused',
});

export const INPUT_ACTIONS = Object.freeze({
  CONFIRM: ['Enter', 'Space'],
  PAUSE: ['Escape', 'KeyP'],
  LEVEL_MENU: ['KeyL'],
  RESET_STAGE: ['KeyR'],
  PREV_LEVEL: ['ArrowLeft', 'KeyA'],
  NEXT_LEVEL: ['ArrowRight', 'KeyD'],
});

export const EVENTS = Object.freeze({
  STATE_CHANGED: 'state:changed',
  LEVEL_CHANGED: 'level:changed',
  LEVEL_RESET: 'level:reset',
  METRICS_UPDATED: 'metrics:updated',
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
  brassFace: '#f5eedc',
  inkDark: '#232a23',
});
