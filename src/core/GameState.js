import { EVENTS, GAME_STATES } from '../config/constants.js';

/**
 * Central state machine managing high-level application and game flow states.
 * Supports lifecycle callbacks (`onEnter`, `onExit`) for clean transitions.
 */
export class GameState {
  /**
   * @param {import('./EventBus.js').EventBus} eventBus
   */
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.current = GAME_STATES.BOOT;
    this.previous = null;
    this.elapsedInState = 0;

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
   * Transition to a target state if different from current.
   * @param {string} nextState
   * @param {Record<string, *>} [context]
   */
  transition(nextState, context = {}) {
    if (this.current === nextState) return;

    const prevHandler = this.handlers.get(this.current);
    if (prevHandler?.onExit) {
      prevHandler.onExit(nextState, context);
    }

    this.previous = this.current;
    this.current = nextState;
    this.elapsedInState = 0;

    const nextHandler = this.handlers.get(this.current);
    if (nextHandler?.onEnter) {
      nextHandler.onEnter(this.previous, context);
    }

    this.eventBus.emit(EVENTS.STATE_CHANGED, {
      current: this.current,
      previous: this.previous,
      context,
    });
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
}
