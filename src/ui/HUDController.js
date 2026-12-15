import { EVENTS, GAME_STATES, STATE_LABELS } from '../config/constants.js';

/**
 * Synchronizes DOM HUD controls, state overlays (Title, 5-Stage Blueprint, Pause),
 * and live pointer/FPS readouts with GameState and LevelManager.
 */
export class HUDController {
  /**
   * @param {{
   *   eventBus: import('../core/EventBus.js').EventBus,
   *   gameState: import('../core/GameState.js').GameState,
   *   levelManager: import('../core/LevelManager.js').LevelManager,
   * }} deps
   */
  constructor({ eventBus, gameState, levelManager }) {
    this.eventBus = eventBus;
    this.gameState = gameState;
    this.levelManager = levelManager;

    this.el = {
      hudLevelLabel: document.getElementById('hud-level-label'),
      hudStateLabel: document.getElementById('hud-state-label'),
      btnLevels: document.getElementById('btn-levels'),
      btnPause: document.getElementById('btn-pause'),
      btnStart: document.getElementById('btn-start'),
      btnOpenLevels: document.getElementById('btn-open-levels'),
      btnLevelsBack: document.getElementById('btn-levels-back'),
      btnResume: document.getElementById('btn-resume'),
      btnPauseLevels: document.getElementById('btn-pause-levels'),
      btnQuitTitle: document.getElementById('btn-quit-title'),
      overlayTitle: document.getElementById('overlay-title'),
      overlayLevels: document.getElementById('overlay-levels'),
      overlayPause: document.getElementById('overlay-pause'),
      levelGrid: document.getElementById('level-grid'),
      pauseLevelMeta: document.getElementById('pause-level-meta'),
      footerCoords: document.getElementById('footer-coords'),
      footerFps: document.getElementById('footer-fps'),
    };

    this._unsubscribers = [];
    this._bindDomEvents();
    this._bindBusEvents();
    this._renderLevelGrid();
    this.sync();
  }

  _bindDomEvents() {
    this.el.btnStart.addEventListener('click', () => {
      this.levelManager.prepareActiveStage();
      this.gameState.transition(GAME_STATES.STAGE_READY);
    });

    this.el.btnOpenLevels.addEventListener('click', () => {
      this.gameState.transition(GAME_STATES.LEVEL_SELECT);
    });

    this.el.btnLevels.addEventListener('click', () => {
      if (this.gameState.is(GAME_STATES.LEVEL_SELECT)) {
        const returnTarget =
          this.gameState.previous === GAME_STATES.STAGE_READY ||
          this.gameState.previous === GAME_STATES.PAUSED
            ? GAME_STATES.STAGE_READY
            : GAME_STATES.TITLE;
        this.gameState.transition(returnTarget);
      } else {
        this.gameState.transition(GAME_STATES.LEVEL_SELECT);
      }
    });

    this.el.btnLevelsBack.addEventListener('click', () => {
      const returnTarget =
        this.gameState.previous === GAME_STATES.PAUSED
          ? GAME_STATES.PAUSED
          : this.gameState.previous === GAME_STATES.STAGE_READY
            ? GAME_STATES.STAGE_READY
            : GAME_STATES.TITLE;
      this.gameState.transition(returnTarget);
    });

    this.el.btnPause.addEventListener('click', () => {
      if (this.gameState.is(GAME_STATES.STAGE_READY)) {
        this.gameState.transition(GAME_STATES.PAUSED);
      } else if (this.gameState.is(GAME_STATES.PAUSED)) {
        this.gameState.transition(GAME_STATES.STAGE_READY);
      }
    });

    this.el.btnResume.addEventListener('click', () => {
      this.gameState.transition(GAME_STATES.STAGE_READY);
    });

    this.el.btnPauseLevels.addEventListener('click', () => {
      this.gameState.transition(GAME_STATES.LEVEL_SELECT);
    });

    this.el.btnQuitTitle.addEventListener('click', () => {
      this.gameState.transition(GAME_STATES.TITLE);
    });
  }

  _bindBusEvents() {
    this._unsubscribers.push(
      this.eventBus.on(EVENTS.STATE_CHANGED, () => this.sync()),
      this.eventBus.on(EVENTS.LEVEL_CHANGED, () => {
        this._renderLevelGrid();
        this.sync();
      }),
      this.eventBus.on(EVENTS.METRICS_UPDATED, ({ fps }) => {
        this.el.footerFps.textContent = `${fps} FPS`;
      })
    );
  }

  _renderLevelGrid() {
    const active = this.levelManager.getActiveLevel();
    const levels = this.levelManager.getAllLevels();
    this.el.levelGrid.innerHTML = '';

    for (const level of levels) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card';
      if (level.id === active.id) {
        card.classList.add('is-selected');
      }
      card.disabled = !level.unlocked;
      card.setAttribute('role', 'listitem');

      const statusLabel = level.implemented ? 'Ready' : 'Blueprint Stub';

      card.innerHTML = `
        <div class="level-card__top">
          <span class="level-card__num">${level.code}</span>
          <span class="level-card__tier">${level.tier}</span>
        </div>
        <h3 class="level-card__name">${level.title}</h3>
        <p class="level-card__desc">${level.summary}</p>
        <span class="level-card__status">${statusLabel} · ${level.difficultyScale.toFixed(2)}×</span>
      `;

      card.addEventListener('click', () => {
        if (this.levelManager.selectLevelById(level.id)) {
          this.levelManager.prepareActiveStage();
          this.gameState.transition(GAME_STATES.STAGE_READY);
        }
      });

      this.el.levelGrid.appendChild(card);
    }
  }

  /**
   * Update pointer readout in footer.
   * @param {{ x: number, y: number, inside: boolean }} pointer
   */
  updatePointerDisplay(pointer) {
    if (!pointer.inside) {
      this.el.footerCoords.textContent = 'Canvas: 1280×720';
      return;
    }
    const px = Math.round(pointer.x);
    const py = Math.round(pointer.y);
    this.el.footerCoords.textContent = `Canvas: 1280×720 · Pointer (${px}, ${py})`;
  }

  sync() {
    const state = this.gameState.current;
    const activeLevel = this.levelManager.getActiveLevel();

    this.el.hudStateLabel.textContent = STATE_LABELS[state] ?? state;
    this.el.hudLevelLabel.textContent =
      state === GAME_STATES.TITLE
        ? 'Terrace · Overview'
        : `${activeLevel.code} · ${activeLevel.title}`;

    this.el.pauseLevelMeta.textContent =
      `${activeLevel.code} — ${activeLevel.title} (${activeLevel.tier})`;

    const canPause =
      state === GAME_STATES.STAGE_READY || state === GAME_STATES.PAUSED;
    this.el.btnPause.disabled = !canPause;
    this.el.btnPause.textContent = state === GAME_STATES.PAUSED ? 'Resume' : 'Pause';

    this._setOverlayVisibility(this.el.overlayTitle, state === GAME_STATES.TITLE);
    this._setOverlayVisibility(this.el.overlayLevels, state === GAME_STATES.LEVEL_SELECT);
    this._setOverlayVisibility(this.el.overlayPause, state === GAME_STATES.PAUSED);
  }

  _setOverlayVisibility(element, isVisible) {
    if (isVisible) {
      element.hidden = false;
      requestAnimationFrame(() => element.classList.add('is-active'));
    } else {
      element.classList.remove('is-active');
      element.hidden = true;
    }
  }

  destroy() {
    for (const off of this._unsubscribers) {
      off();
    }
    this._unsubscribers = [];
  }
}
