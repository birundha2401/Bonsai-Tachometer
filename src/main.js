import { EVENTS, GAME_STATES, INPUT_ACTIONS } from './config/constants.js';
import { EventBus } from './core/EventBus.js';
import { GameLoop } from './core/GameLoop.js';
import { GameState } from './core/GameState.js';
import { InputManager } from './core/InputManager.js';
import { LevelManager } from './core/LevelManager.js';
import { CanvasManager } from './render/CanvasManager.js';
import { Renderer } from './render/Renderer.js';
import { HUDController } from './ui/HUDController.js';

/**
 * Application root for G1521-Bonsai Tachometer.
 * Coordinates engine subsystems without implementing gameplay mechanics yet.
 */
class BonsaiTachometerApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.stageFrame = document.getElementById('stage-frame');

    this.eventBus = new EventBus();
    this.canvasManager = new CanvasManager(this.canvas, this.stageFrame);
    this.input = new InputManager(this.canvas, this.canvasManager);
    this.gameState = new GameState(this.eventBus);
    this.levelManager = new LevelManager(this.eventBus);
    this.renderer = new Renderer(this.canvasManager);
    this.hud = new HUDController({
      eventBus: this.eventBus,
      gameState: this.gameState,
      levelManager: this.levelManager,
    });

    this.loop = new GameLoop({
      onUpdate: (dt) => this._update(dt),
      onRender: (_alpha, elapsedSec) => this._render(elapsedSec),
      onMetrics: (metrics) => this.eventBus.emit(EVENTS.METRICS_UPDATED, metrics),
    });

    this._onVisibilityChange = this._handleVisibilityChange.bind(this);
  }

  boot() {
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    this.gameState.transition(GAME_STATES.TITLE);
    this.loop.start();
  }

  _handleVisibilityChange() {
    if (document.hidden && this.gameState.is(GAME_STATES.STAGE_READY)) {
      this.gameState.transition(GAME_STATES.PAUSED);
    }
  }

  _update(dt) {
    this.gameState.update(dt);
    this._processGlobalInput();

    const activeLevel = this.levelManager.getActiveLevel();
    if (!this.gameState.is(GAME_STATES.PAUSED)) {
      this.renderer.update(dt, activeLevel);
    }

    this.hud.updatePointerDisplay(this.input.getPointer());
    this.input.endFrame();
  }

  _processGlobalInput() {
    if (this.input.wasPressed(INPUT_ACTIONS.LEVEL_MENU)) {
      if (this.gameState.is(GAME_STATES.LEVEL_SELECT)) {
        this.gameState.transition(GAME_STATES.TITLE);
      } else {
        this.gameState.transition(GAME_STATES.LEVEL_SELECT);
      }
      return;
    }

    if (this.gameState.is(GAME_STATES.TITLE)) {
      if (this.input.wasPressed(INPUT_ACTIONS.CONFIRM)) {
        this.levelManager.prepareActiveStage();
        this.gameState.transition(GAME_STATES.STAGE_READY);
      }
      return;
    }

    if (this.gameState.is(GAME_STATES.STAGE_READY)) {
      if (this.input.wasPressed(INPUT_ACTIONS.PAUSE)) {
        this.gameState.transition(GAME_STATES.PAUSED);
      } else if (this.input.wasPressed(INPUT_ACTIONS.RESET_STAGE)) {
        this.levelManager.prepareActiveStage();
      } else if (this.input.wasPressed(INPUT_ACTIONS.PREV_LEVEL)) {
        this.levelManager.stepLevel(-1);
      } else if (this.input.wasPressed(INPUT_ACTIONS.NEXT_LEVEL)) {
        this.levelManager.stepLevel(1);
      }
      return;
    }

    if (this.gameState.is(GAME_STATES.PAUSED)) {
      if (this.input.wasPressed(INPUT_ACTIONS.PAUSE)) {
        this.gameState.transition(GAME_STATES.STAGE_READY);
      }
    }
  }

  _render(elapsedSec) {
    this.renderer.render({
      elapsedSec,
      gameState: this.gameState,
      activeLevel: this.levelManager.getActiveLevel(),
    });
  }

  destroy() {
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this.loop.stop();
    this.hud.destroy();
    this.input.destroy();
    this.canvasManager.destroy();
    this.eventBus.clear();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new BonsaiTachometerApp();
  app.boot();
  window.__BONSAI_APP__ = app;
});
