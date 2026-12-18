import { EVENTS } from '../config/constants.js';
import { LEVEL_MANIFEST } from '../config/levels.js';

const DEFAULT_PROGRESS_KEY = 'bonsai_tachometer_progress_v1';

/**
 * Manages the 5-stage progressive level catalog, unlock progression,
 * active level selection, localStorage persistence, and stage shell preparation.
 */
export class LevelManager {
  /**
   * @param {import('./EventBus.js').EventBus} eventBus
   * @param {{ storageKey?: string | null }} [options]
   */
  constructor(eventBus, options = {}) {
    this.eventBus = eventBus;
    this.storageKey = options.storageKey === undefined ? DEFAULT_PROGRESS_KEY : options.storageKey;
    this.levels = LEVEL_MANIFEST.map((entry) => ({
      ...entry,
      unlocked: entry.unlockedByDefault,
      completed: false,
      bestMovesUsed: null,
      bestMetrics: null,
    }));
    this.activeIndex = 0;
    this._loadProgress();
  }

  _loadProgress() {
    if (!this.storageKey || typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const savedLevels = parsed?.levels;
      if (!savedLevels || typeof savedLevels !== 'object') return;

      for (let i = 0; i < this.levels.length; i++) {
        const lvl = this.levels[i];
        const saved = savedLevels[String(lvl.id)];
        if (!saved || typeof saved !== 'object') continue;

        if (saved.completed) {
          lvl.completed = true;
          lvl.unlocked = true;
          if (i + 1 < this.levels.length) {
            this.levels[i + 1].unlocked = true;
          }
        }
        if (saved.unlocked) {
          lvl.unlocked = true;
        }
        if (typeof saved.bestMovesUsed === 'number' && Number.isFinite(saved.bestMovesUsed)) {
          lvl.bestMovesUsed = Math.max(0, Math.round(saved.bestMovesUsed));
        }
        if (saved.bestMetrics && typeof saved.bestMetrics === 'object') {
          lvl.bestMetrics = saved.bestMetrics;
        }
      }
    } catch {
      // Ignore malformed or restricted localStorage data
    }
  }

  _saveProgress() {
    if (!this.storageKey || typeof localStorage === 'undefined') return;
    try {
      const levels = {};
      for (const lvl of this.levels) {
        levels[String(lvl.id)] = {
          completed: Boolean(lvl.completed),
          unlocked: Boolean(lvl.unlocked),
          bestMovesUsed: lvl.bestMovesUsed,
          bestMetrics: lvl.bestMetrics,
        };
      }
      localStorage.setItem(this.storageKey, JSON.stringify({ levels }));
    } catch {
      // Ignore storage failures in restricted contexts
    }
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
   * Mark a stage as completed, preserve best move count (lowest movesUsed),
   * unlock the next stage, and persist progress to localStorage.
   * @param {number} levelId
   * @param {Record<string, *>} [metrics]
   */
  markCompleted(levelId, metrics = null) {
    const idx = this.levels.findIndex((lvl) => lvl.id === levelId);
    if (idx === -1) return;

    const level = this.levels[idx];
    level.completed = true;

    let movesUsed = null;
    if (typeof metrics?.movesUsed === 'number' && Number.isFinite(metrics.movesUsed)) {
      movesUsed = Math.max(0, Math.round(metrics.movesUsed));
    } else if (
      typeof metrics?.movesRemaining === 'number' &&
      Number.isFinite(metrics.movesRemaining)
    ) {
      const budget =
        typeof metrics.moveBudget === 'number' ? metrics.moveBudget : level.moveBudget;
      movesUsed = Math.max(0, Math.round(budget - metrics.movesRemaining));
    }

    if (movesUsed !== null) {
      if (level.bestMovesUsed === null || movesUsed < level.bestMovesUsed) {
        level.bestMovesUsed = movesUsed;
        level.bestMetrics = { ...metrics, movesUsed };
      }
    } else if (metrics && !level.bestMetrics) {
      level.bestMetrics = metrics;
    }

    if (idx + 1 < this.levels.length) {
      this.levels[idx + 1].unlocked = true;
    }
    this._saveProgress();
  }
}
