import { EVENTS, GAME_STATES, STATE_LABELS } from '../config/constants.js';

/**
 * Synchronizes DOM HUD controls (Level, Move Budget, Flywheel Speed),
 * state overlays (Menu, Level Select, Paused, Won, Lost), and live footer readouts.
 */
export class HUDController {
  /**
   * @param {{
   *   eventBus: import('../core/EventBus.js').EventBus,
   *   gameState: import('../core/GameState.js').GameState,
   *   levelManager: import('../core/LevelManager.js').LevelManager,
   *   world?: import('../engine/EngineWorld.js').EngineWorld,
   *   sound?: import('../audio/SoundSystem.js').SoundSystem,
   * }} deps
   */
  constructor({ eventBus, gameState, levelManager, world = null, sound = null }) {
    this.eventBus = eventBus;
    this.gameState = gameState;
    this.levelManager = levelManager;
    this.world = world;
    this.sound = sound;

    this.el = {
      hudLevelLabel: document.getElementById('hud-level-label'),
      hudMovesLabel: document.getElementById('hud-moves-label'),
      hudSpeedPill: document.getElementById('hud-speed-pill'),
      hudSpeedLabel: document.getElementById('hud-speed-label'),
      hudSpeedFill: document.getElementById('hud-speed-fill'),
      hudStateLabel: document.getElementById('hud-state-label'),
      btnMute: document.getElementById('btn-mute'),
      btnLevels: document.getElementById('btn-levels'),
      btnPause: document.getElementById('btn-pause'),
      btnStart: document.getElementById('btn-start'),
      btnOpenLevels: document.getElementById('btn-open-levels'),
      btnLevelsBack: document.getElementById('btn-levels-back'),
      btnResume: document.getElementById('btn-resume'),
      btnPauseReset: document.getElementById('btn-pause-reset'),
      btnPauseLevels: document.getElementById('btn-pause-levels'),
      btnQuitMenu: document.getElementById('btn-quit-menu'),
      btnWonNext: document.getElementById('btn-won-next'),
      btnWonRetry: document.getElementById('btn-won-retry'),
      btnWonMenu: document.getElementById('btn-won-menu'),
      btnLostRetry: document.getElementById('btn-lost-retry'),
      btnLostLevels: document.getElementById('btn-lost-levels'),
      btnLostMenu: document.getElementById('btn-lost-menu'),
      overlayMenu: document.getElementById('overlay-menu'),
      overlayLevels: document.getElementById('overlay-levels'),
      overlayPause: document.getElementById('overlay-pause'),
      overlayWon: document.getElementById('overlay-won'),
      overlayLost: document.getElementById('overlay-lost'),
      levelGrid: document.getElementById('level-grid'),
      pauseLevelMeta: document.getElementById('pause-level-meta'),
      wonSummary: document.getElementById('won-summary'),
      lostSummary: document.getElementById('lost-summary'),
      footerCoords: document.getElementById('footer-coords'),
      footerFps: document.getElementById('footer-fps'),
    };

    this._unsubscribers = [];
    this._bindDomEvents();
    this._bindBusEvents();
    this._renderLevelGrid();
    this.sync();
  }

  _startActiveLevel() {
    const level = this.levelManager.prepareActiveStage();
    this.world?.loadStageShell(level);
    this.gameState.transition(GAME_STATES.PLAYING);
  }

  _exitLevelSelect() {
    const returnable = [
      GAME_STATES.PLAYING,
      GAME_STATES.PAUSED,
      GAME_STATES.WON,
      GAME_STATES.LOST,
    ];
    const returnTarget = returnable.includes(this.gameState.previous)
      ? this.gameState.previous
      : GAME_STATES.MENU;
    this.gameState.transition(returnTarget);
  }

  _bindDomEvents() {
    this.el.btnMute?.addEventListener('click', () => {
      if (!this.sound) return;
      this.sound.toggleMute();
      this.syncMuteButton();
    });

    this.el.btnStart?.addEventListener('click', () => this._startActiveLevel());

    this.el.btnOpenLevels?.addEventListener('click', () => {
      this.gameState.transition(GAME_STATES.LEVEL_SELECT);
    });

    this.el.btnLevels?.addEventListener('click', () => {
      if (this.gameState.is(GAME_STATES.LEVEL_SELECT)) {
        this._exitLevelSelect();
      } else {
        this.gameState.transition(GAME_STATES.LEVEL_SELECT);
      }
    });

    this.el.btnLevelsBack?.addEventListener('click', () => this._exitLevelSelect());

    this.el.btnPause?.addEventListener('click', () => {
      if (this.gameState.is(GAME_STATES.PLAYING)) {
        this.gameState.transition(GAME_STATES.PAUSED);
      } else if (this.gameState.is(GAME_STATES.PAUSED)) {
        this.gameState.transition(GAME_STATES.PLAYING);
      }
    });

    this.el.btnResume?.addEventListener('click', () => {
      this.gameState.transition(GAME_STATES.PLAYING);
    });

    this.el.btnPauseReset?.addEventListener('click', () => this._startActiveLevel());

    this.el.btnPauseLevels?.addEventListener('click', () => {
      this.gameState.transition(GAME_STATES.LEVEL_SELECT);
    });

    this.el.btnQuitMenu?.addEventListener('click', () => {
      this.gameState.transition(GAME_STATES.MENU);
    });

    this.el.btnWonNext?.addEventListener('click', () => {
      if (this.levelManager.advanceLevel()) {
        this._startActiveLevel();
      }
    });

    this.el.btnWonRetry?.addEventListener('click', () => this._startActiveLevel());

    this.el.btnWonMenu?.addEventListener('click', () => {
      this.gameState.transition(GAME_STATES.MENU);
    });

    this.el.btnLostRetry?.addEventListener('click', () => this._startActiveLevel());

    this.el.btnLostLevels?.addEventListener('click', () => {
      this.gameState.transition(GAME_STATES.LEVEL_SELECT);
    });

    this.el.btnLostMenu?.addEventListener('click', () => {
      this.gameState.transition(GAME_STATES.MENU);
    });
  }

  _bindBusEvents() {
    this._unsubscribers.push(
      this.eventBus.on(EVENTS.STATE_CHANGED, () => this.sync()),
      this.eventBus.on(EVENTS.LEVEL_CHANGED, () => {
        this._renderLevelGrid();
        this.sync();
      }),
      this.eventBus.on(EVENTS.LEVEL_RESET, () => {
        this._renderLevelGrid();
      }),
      this.eventBus.on(EVENTS.HUD_UPDATED, (snapshot) => {
        this.syncHudMetrics(snapshot);
      }),
      this.eventBus.on(EVENTS.METRICS_UPDATED, ({ fps }) => {
        if (this.el.footerFps) {
          this.el.footerFps.textContent = `${fps} FPS`;
        }
      })
    );
  }

  _renderLevelGrid() {
    if (!this.el.levelGrid) return;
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
      if (level.completed) {
        card.classList.add('is-completed');
      }
      card.disabled = !level.unlocked;
      card.setAttribute('role', 'listitem');

      const statusLabel = level.completed
        ? level.bestMovesUsed !== null
          ? `Best: ${level.bestMovesUsed} / ${level.moveBudget} Moves`
          : `Cleared · ${level.moveBudget} Moves`
        : `${level.implemented ? 'Ready' : 'Blueprint Stub'} · ${level.moveBudget} Moves`;

      const badgeHtml = level.completed
        ? '<span class="level-card__badge" aria-label="Completed">✓ Cleared</span>'
        : `<span class="level-card__tier">${level.tier}</span>`;

      card.innerHTML = `
        <div class="level-card__top">
          <span class="level-card__num">${level.code}</span>
          ${badgeHtml}
        </div>
        <h3 class="level-card__name">${level.title}</h3>
        <p class="level-card__desc">${level.summary}</p>
        <span class="level-card__status">${statusLabel}</span>
      `;

      card.addEventListener('click', () => {
        if (this.levelManager.selectLevelById(level.id)) {
          this._startActiveLevel();
        }
      });

      this.el.levelGrid.appendChild(card);
    }
  }

  /**
   * Update live Level, Move Budget, and Flywheel Speed HUD readouts.
   */
  syncHudMetrics(snapshot) {
    if (!snapshot) return;

    if (this.el.hudLevelLabel) {
      this.el.hudLevelLabel.textContent = `Level: ${snapshot.levelCode} · ${snapshot.levelTitle}`;
    }

    if (this.el.hudMovesLabel) {
      this.el.hudMovesLabel.textContent = `Moves: ${snapshot.movesRemaining} / ${snapshot.moveBudget}`;
      this.el.hudMovesLabel.classList.toggle(
        'is-low',
        snapshot.moveBudget > 0 && snapshot.movesRemaining <= Math.ceil(snapshot.moveBudget * 0.25)
      );
    }

    const rpmRounded = Math.round(snapshot.flywheelRpm || 0);
    const auxRounded = Math.round(snapshot.auxFlywheelRpm || 0);
    const warning = snapshot.warningLevel || 'normal';

    if (this.el.hudSpeedLabel) {
      const warnSuffix = warning === 'redline' ? ' · REDLINE!' : warning === 'caution' ? ' · CAUTION' : '';
      this.el.hudSpeedLabel.textContent = `Speed: ${rpmRounded} / ${auxRounded} RPM${warnSuffix}`;
    }

    if (this.el.hudSpeedPill) {
      this.el.hudSpeedPill.classList.toggle('is-caution', warning === 'caution');
      this.el.hudSpeedPill.classList.toggle('is-redline', warning === 'redline');
    }

    if (this.el.hudSpeedFill) {
      const displayRpm = Math.max(snapshot.flywheelRpm || 0, snapshot.auxFlywheelRpm || 0);
      const pct = Math.min(
        100,
        Math.max(0, (displayRpm / Math.max(1, snapshot.flywheelMaxRpm || 300)) * 100)
      );
      this.el.hudSpeedFill.style.width = `${pct.toFixed(1)}%`;
    }
  }

  /**
   * Update pointer readout in footer.
   * @param {{ x: number, y: number, inside: boolean }} pointer
   */
  updatePointerDisplay(pointer) {
    if (!this.el.footerCoords) return;
    if (!pointer.inside) {
      this.el.footerCoords.textContent = 'Canvas: 1280×720';
      return;
    }
    const px = Math.round(pointer.x);
    const py = Math.round(pointer.y);
    this.el.footerCoords.textContent = `Canvas: 1280×720 · Pointer (${px}, ${py})`;
  }

  syncMuteButton() {
    if (!this.el.btnMute || !this.sound) return;
    const muted = this.sound.isMuted();
    this.el.btnMute.textContent = muted ? 'Muted' : 'Sound: On';
    this.el.btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }

  sync() {
    const state = this.gameState.current;
    const activeLevel = this.levelManager.getActiveLevel();
    this.syncMuteButton();

    if (this.el.hudStateLabel) {
      this.el.hudStateLabel.textContent = STATE_LABELS[state] ?? state;
    }

    if (this.world?.activeLevel && state !== GAME_STATES.MENU) {
      this.syncHudMetrics(this.world.getHudSnapshot());
    } else if (this.el.hudLevelLabel && this.el.hudMovesLabel) {
      this.el.hudLevelLabel.textContent = `Level: ${activeLevel.code} · ${activeLevel.title}`;
      this.el.hudMovesLabel.textContent = `Moves: ${activeLevel.moveBudget} / ${activeLevel.moveBudget}`;
      this.el.hudMovesLabel.classList.remove('is-low');
      if (this.el.hudSpeedLabel) this.el.hudSpeedLabel.textContent = 'Speed: 0 / 0 RPM';
      if (this.el.hudSpeedFill) this.el.hudSpeedFill.style.width = '0%';
      if (this.el.hudSpeedPill) {
        this.el.hudSpeedPill.classList.remove('is-caution', 'is-redline');
      }
    }

    if (this.el.pauseLevelMeta) {
      this.el.pauseLevelMeta.textContent = `${activeLevel.code} — ${activeLevel.title} (${activeLevel.tier})`;
    }

    if (this.gameState.outcome?.state === GAME_STATES.WON && this.el.wonSummary) {
      const baseSummary =
        this.gameState.outcome.reason ||
        `${activeLevel.code} · ${activeLevel.title} calibrated cleanly.`;
      this.el.wonSummary.textContent = this.levelManager.hasNextLevel()
        ? baseSummary
        : `${baseSummary} Final terrace stage mastered!`;
    }

    if (this.el.btnWonNext) {
      const hasNext = this.levelManager.hasNextLevel();
      this.el.btnWonNext.hidden = !hasNext;
      this.el.btnWonNext.disabled = !hasNext;
    }

    if (this.gameState.outcome?.state === GAME_STATES.LOST && this.el.lostSummary) {
      this.el.lostSummary.textContent =
        this.gameState.outcome.reason ||
        `Move budget exhausted on ${activeLevel.code} · ${activeLevel.title}.`;
    }

    if (this.el.btnPause) {
      const canPause = state === GAME_STATES.PLAYING || state === GAME_STATES.PAUSED;
      this.el.btnPause.disabled = !canPause;
      this.el.btnPause.textContent = state === GAME_STATES.PAUSED ? 'Resume' : 'Pause';
    }

    if (state === GAME_STATES.LEVEL_SELECT) {
      this._renderLevelGrid();
    }

    this._setOverlayVisibility(this.el.overlayMenu, state === GAME_STATES.MENU);
    this._setOverlayVisibility(this.el.overlayLevels, state === GAME_STATES.LEVEL_SELECT);
    this._setOverlayVisibility(this.el.overlayPause, state === GAME_STATES.PAUSED);
    this._setOverlayVisibility(this.el.overlayWon, state === GAME_STATES.WON);
    this._setOverlayVisibility(this.el.overlayLost, state === GAME_STATES.LOST);
  }

  _setOverlayVisibility(element, isVisible) {
    if (!element) return;
    if (isVisible) {
      if (element.hidden) {
        element.hidden = false;
        void element.offsetWidth;
      }
      element.classList.add('is-active');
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
