/**
 * Lightweight publish-subscribe EventBus for decoupled module communication.
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this.listeners = new Map();
  }

  /**
   * Subscribe a callback to an event name. Returns an unsubscribe function.
   * @param {string} event
   * @param {Function} handler
   * @returns {() => void}
   */
  on(event, handler) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  /**
   * Remove a previously registered callback.
   * @param {string} event
   * @param {Function} handler
   */
  off(event, handler) {
    const group = this.listeners.get(event);
    if (!group) return;
    group.delete(handler);
    if (group.size === 0) {
      this.listeners.delete(event);
    }
  }

  /**
   * Emit an event synchronously to all registered subscribers.
   * @param {string} event
   * @param {*} payload
   */
  emit(event, payload) {
    const group = this.listeners.get(event);
    if (!group) return;
    for (const handler of group) {
      handler(payload);
    }
  }

  clear() {
    this.listeners.clear();
  }
}
