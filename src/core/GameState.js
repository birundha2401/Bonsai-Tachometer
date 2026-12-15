import { EVENTS, GAME_STATES, VALID_TRANSITIONS } from '../config/constants.js';

/**
 * Central state machine managing game flow states:
 * menu, level_select, playing, paused, won, and lost.
 */
export class GameState {
  /**
   * @param {import('./EventBus.js').EventBus} eventBus
   * @param {string} [initialState]
   */
  constructor(eventBus, initialState = GAME_STATES.MENU) {
    this.eventBus = eventBus;
    this.current = initialState;
    this.previous = null;
    this.elapsedInState = 0;
    this.outcome = null;

    /** @type {Map<string, { onEnter?: Function, onExit?: Function }>} */
    this.handlers = new Map();
  }

  /**
   * Register optional lifecycle hooks for a state.
   * @param {string} state
   * @param {{ onEnter?: Function, onExit?: Function }} hooks
   */
  registerState(state, hooks) {
    this.handlers.set(state, hooks);
  }

  /**
   * Check whether a transition from current state to nextState is allowed.
   * @param {string} nextState
   * @returns {boolean}
   */
  canTransition(nextState) {
    if (this.current === nextState) return false;
    const allowed = VALID_TRANSITIONS[this.current];
    if (!allowed) return true;
    return allowed.includes(nextState);
  }

  /**
   * Transition to a target state if valid (or forced).
   * @param {string} nextState
   * @param {Record<string, *>} [context]
   * @param {{ force?: boolean }} [options]
   * @returns {boolean}
   */
  transition(nextState, context = {}, { force = false } = {}) {
    if (this.current === nextState) return false;
    if (!force && !this.canTransition(nextState)) {
      return false;
    }

    const prevHandler = this.handlers.get(this.current);
    if (prevHandler?.onExit) {
      prevHandler.onExit(nextState, context);
    }

    this.previous = this.current;
    this.current = nextState;
    this.elapsedInState = 0;
    this.outcome =
      nextState === GAME_STATES.WON || nextState === GAME_STATES.LOST
        ? { state: nextState, reason: context.reason || '', ...context }
        : null;

    const nextHandler = this.handlers.get(this.current);
    if (nextHandler?.onEnter) {
      nextHandler.onEnter(this.previous, context);
    }

    this.eventBus.emit(EVENTS.STATE_CHANGED, {
      current: this.current,
      previous: this.previous,
      context,
    });
    return true;
  }

  /**
   * Advance elapsed time in the current state.
   * @param {number} dt
   */
  update(dt) {
    this.elapsedInState += dt;
  }

  is(state) {
    return this.current === state;
  }

  isPlayable() {
    return this.current === GAME_STATES.PLAYING;
  }
}
