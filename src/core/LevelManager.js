import { EVENTS } from '../config/constants.js';
import { LEVEL_MANIFEST } from '../config/levels.js';

/**
 * Manages the 5-stage progressive level catalog, unlock progression,
 * active level selection, and stage shell context preparation.
 */
export class LevelManager {
  /**
   * @param {import('./EventBus.js').EventBus} eventBus
   */
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.levels = LEVEL_MANIFEST.map((entry) => ({
      ...entry,
      unlocked: entry.unlockedByDefault,
      completed: false,
      bestMetrics: null,
    }));
    this.activeIndex = 0;
  }

  getAllLevels() {
    return this.levels;
  }

  getActiveLevel() {
    return this.levels[this.activeIndex] ?? this.levels[0];
  }

  getLevelCount() {
    return this.levels.length;
  }

  /**
   * Select a level by 1-based ID or 0-based index.
   * @param {number} levelId
   * @returns {boolean}
   */
  selectLevelById(levelId) {
    const idx = this.levels.findIndex((lvl) => lvl.id === levelId);
    if (idx === -1 || !this.levels[idx].unlocked) {
      return false;
    }
    this.activeIndex = idx;
    this.eventBus.emit(EVENTS.LEVEL_CHANGED, {
      level: this.getActiveLevel(),
      index: this.activeIndex,
    });
    return true;
  }

  hasNextLevel() {
    return this.activeIndex < this.levels.length - 1;
  }

  /**
   * Advance strictly to the next stage without wrapping past the final stage.
   * @returns {boolean}
   */
  advanceLevel() {
    if (!this.hasNextLevel()) return false;
    const nextIdx = this.activeIndex + 1;
    if (!this.levels[nextIdx].unlocked) return false;
    this.activeIndex = nextIdx;
    this.eventBus.emit(EVENTS.LEVEL_CHANGED, {
      level: this.getActiveLevel(),
      index: this.activeIndex,
    });
    return true;
  }

  /**
   * Step relative to the active level (used for preview/cycling).
   * @param {number} delta
   */
  stepLevel(delta) {
    const nextIdx = (this.activeIndex + delta + this.levels.length) % this.levels.length;
    if (!this.levels[nextIdx].unlocked) return false;
    this.activeIndex = nextIdx;
    this.eventBus.emit(EVENTS.LEVEL_CHANGED, {
      level: this.getActiveLevel(),
      index: this.activeIndex,
    });
    return true;
  }

  /**
   * Prepare/reset the runtime shell for the active level.
   * Future gameplay entities & mechanics will initialize here.
   */
  prepareActiveStage() {
    const active = this.getActiveLevel();
    this.eventBus.emit(EVENTS.LEVEL_RESET, {
      level: active,
      index: this.activeIndex,
    });
    return active;
  }

  /**
   * Placeholder progression hook for when a future level is cleared.
   * @param {number} levelId
   * @param {Record<string, *>} [metrics]
   */
  markCompleted(levelId, metrics = null) {
    const idx = this.levels.findIndex((lvl) => lvl.id === levelId);
    if (idx === -1) return;

    this.levels[idx].completed = true;
    if (metrics) {
      this.levels[idx].bestMetrics = metrics;
    }
    if (idx + 1 < this.levels.length) {
      this.levels[idx + 1].unlocked = true;
    }
  }
}
