import { SoundSystem } from './audio/SoundSystem.js';
import { EVENTS, GAME_STATES, INPUT_ACTIONS } from './config/constants.js';
import { EventBus } from './core/EventBus.js';
import { GameLoop } from './core/GameLoop.js';
import { GameState } from './core/GameState.js';
import { InputManager } from './core/InputManager.js';
import { LevelManager } from './core/LevelManager.js';
import { EngineWorld } from './engine/EngineWorld.js';
import { CanvasManager } from './render/CanvasManager.js';
import { Renderer } from './render/Renderer.js';
import { HUDController } from './ui/HUDController.js';

/**
 * Application root for G1521-Bonsai Tachometer.
 * Coordinates the core game loop, state machine, input handling,
 * canvas rendering, collision detection, mechanical systems, and HUD.
 */
export class BonsaiTachometerApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.stageFrame = document.getElementById('stage-frame');

    this.eventBus = new EventBus();
    this.canvasManager = new CanvasManager(this.canvas, this.stageFrame);
    this.gameState = new GameState(this.eventBus, GAME_STATES.MENU);
    this.input = new InputManager(this.canvas, this.canvasManager, {
      isGameplayActive: () => this.gameState.isPlayable(),
    });
    this.levelManager = new LevelManager(this.eventBus);
    this.world = new EngineWorld(this.eventBus);
    this.sound = new SoundSystem({ eventBus: this.eventBus });
    this.gameState.registerState(GAME_STATES.MENU, {
      onEnter: () => this.world.clear(),
    });
    this.gameState.registerState(GAME_STATES.PLAYING, {
      onEnter: () => {
        if (typeof document !== 'undefined' && document.activeElement?.tagName === 'BUTTON') {
          document.activeElement.blur();
        }
      },
    });
    this.renderer = new Renderer(this.canvasManager);
    this.hud = new HUDController({
      eventBus: this.eventBus,
      gameState: this.gameState,
      levelManager: this.levelManager,
      world: this.world,
      sound: this.sound,
    });

    this.loop = new GameLoop({
      onUpdate: (dt) => this._update(dt),
      onRender: (alpha, elapsedSec) => this._render(alpha, elapsedSec),
      onMetrics: (metrics) => this.eventBus.emit(EVENTS.METRICS_UPDATED, metrics),
    });

    this._visualElapsedSec = 0;
    this._onVisibilityChange = this._handleVisibilityChange.bind(this);
    this.eventBus.on(EVENTS.LEVEL_RESET, () => {
      this.renderer.reset();
      this.gameState.elapsedInState = 0;
    });
  }

  boot() {
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    this.canvasManager.resize();
    this.hud.sync();
    this.loop.start();
  }

  startStage(levelId = null) {
    if (levelId !== null) {
      this.levelManager.selectLevelById(levelId);
    }
    const level = this.levelManager.prepareActiveStage();
    this.canvasManager.resize();
    this.world.loadStageShell(level);
    this.gameState.transition(GAME_STATES.PLAYING);
  }

  winStage(reason = '') {
    if (this.gameState.is(GAME_STATES.PLAYING)) {
      const level = this.levelManager.getActiveLevel();
      this.levelManager.markCompleted(level.id, this.world.getHudSnapshot());
      this.gameState.transition(GAME_STATES.WON, { reason });
    }
  }

  loseStage(reason = '') {
    if (this.gameState.is(GAME_STATES.PLAYING)) {
      this.gameState.transition(GAME_STATES.LOST, { reason });
    }
  }

  _handleVisibilityChange() {
    if (document.hidden && this.gameState.is(GAME_STATES.PLAYING)) {
      this.gameState.transition(GAME_STATES.PAUSED);
    }
  }

  _update(dt) {
    this.gameState.update(dt);
    this._processGlobalInput();

    const activeLevel = this.levelManager.getActiveLevel();
    if (!this.gameState.is(GAME_STATES.PAUSED)) {
      this._visualElapsedSec += dt;
      this.renderer.update(dt, activeLevel);
    }

    if (this.gameState.isPlayable()) {
      this.world.step(dt, this.input);
      if (this.world.redlineTripped) {
        this.loseStage('Redline limit exceeded — brass bearings overheated.');
      } else if (this.world.movesExhausted) {
        this.loseStage('Move budget exhausted — target RPM equilibrium could not be achieved.');
      } else if (this.world.equilibriumAchieved) {
        this.winStage('Tachometer equilibrium held cleanly within target RPM band.');
      }
    }

    this.hud.updatePointerDisplay(this.input.getPointer());
    this.input.endFrame();
  }

  _processGlobalInput() {
    if (this.input.wasPressed(INPUT_ACTIONS.TOGGLE_MUTE)) {
      this.sound.toggleMute();
      this.hud.syncMuteButton();
    }

    if (this.input.wasPressed(INPUT_ACTIONS.LEVEL_MENU)) {
      if (this.gameState.is(GAME_STATES.LEVEL_SELECT)) {
        const returnable = [
          GAME_STATES.PLAYING,
          GAME_STATES.PAUSED,
          GAME_STATES.WON,
          GAME_STATES.LOST,
        ];
        const target = returnable.includes(this.gameState.previous)
          ? this.gameState.previous
          : GAME_STATES.MENU;
        this.gameState.transition(target);
      } else {
        this.gameState.transition(GAME_STATES.LEVEL_SELECT);
      }
      return;
    }

    if (this.gameState.is(GAME_STATES.MENU)) {
      if (this.input.wasPressed(INPUT_ACTIONS.CONFIRM)) {
        this.startStage();
      }
      return;
    }

    if (this.gameState.is(GAME_STATES.PLAYING)) {
      if (this.input.wasPressed(INPUT_ACTIONS.PAUSE)) {
        this.gameState.transition(GAME_STATES.PAUSED);
      } else if (this.input.wasPressed(INPUT_ACTIONS.RESET_STAGE)) {
        this.startStage();
      } else if (this.input.wasPressed(INPUT_ACTIONS.PREV_LEVEL)) {
        this.levelManager.stepLevel(-1);
        this.startStage();
      } else if (this.input.wasPressed(INPUT_ACTIONS.NEXT_LEVEL)) {
        this.levelManager.stepLevel(1);
        this.startStage();
      }
      return;
    }

    if (this.gameState.is(GAME_STATES.PAUSED)) {
      if (this.input.wasPressed(INPUT_ACTIONS.PAUSE)) {
        this.gameState.transition(GAME_STATES.PLAYING);
      }
    }
  }

  _render(alpha, _elapsedSec) {
    this.renderer.render({
      alpha: this.gameState.isPlayable() ? alpha : 1,
      elapsedSec: this._visualElapsedSec,
      gameState: this.gameState,
      activeLevel: this.levelManager.getActiveLevel(),
      world: this.world,
    });
  }

  destroy() {
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this.loop.stop();
    this.hud.destroy();
    this.sound.destroy();
    this.input.destroy();
    this.canvasManager.destroy();
    this.eventBus.clear();
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const initApp = () => {
    const canvas = document.getElementById('game-canvas');
    if (!canvas || window.__BONSAI_APP__) return;
    const app = new BonsaiTachometerApp();
    app.boot();
    window.__BONSAI_APP__ = app;
  };

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
}
