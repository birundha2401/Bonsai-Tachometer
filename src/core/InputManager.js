/**
 * Unified keyboard and pointer (mouse/touch) input manager.
 * Maps pointer coordinates into the canvas's logical coordinate space
 * and provides per-frame edge-trigger queries (`wasPressed`, `wasReleased`).
 */
export class InputManager {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ clientToLogical: (x: number, y: number) => { x: number, y: number } }} canvasManager
   */
  constructor(canvas, canvasManager) {
    this.canvas = canvas;
    this.canvasManager = canvasManager;

    /** @type {Set<string>} */
    this.keysDown = new Set();
    /** @type {Set<string>} */
    this.keysPressed = new Set();
    /** @type {Set<string>} */
    this.keysReleased = new Set();

    this.pointer = {
      x: 0,
      y: 0,
      isDown: false,
      justPressed: false,
      justReleased: false,
      inside: false,
    };

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    this._onBlur = this._handleBlur.bind(this);

    this._bindEvents();
  }

  _bindEvents() {
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    this.canvas.addEventListener('pointerleave', this._onPointerLeave);
  }

  _handleKeyDown(event) {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
      const targetTag = event.target?.tagName;
      if (targetTag !== 'BUTTON' && targetTag !== 'INPUT') {
        event.preventDefault();
      }
    }

    if (!this.keysDown.has(event.code)) {
      this.keysPressed.add(event.code);
    }
    this.keysDown.add(event.code);
  }

  _handleKeyUp(event) {
    if (this.keysDown.has(event.code)) {
      this.keysReleased.add(event.code);
    }
    this.keysDown.delete(event.code);
  }

  _updatePointerCoords(event) {
    const logical = this.canvasManager.clientToLogical(event.clientX, event.clientY);
    this.pointer.x = logical.x;
    this.pointer.y = logical.y;
    this.pointer.inside = true;
  }

  _handlePointerDown(event) {
    this._updatePointerCoords(event);
    if (!this.pointer.isDown) {
      this.pointer.justPressed = true;
    }
    this.pointer.isDown = true;
  }

  _handlePointerMove(event) {
    this._updatePointerCoords(event);
  }

  _handlePointerUp(event) {
    if (this.pointer.isDown) {
      this._updatePointerCoords(event);
      this.pointer.justReleased = true;
    }
    this.pointer.isDown = false;
  }

  _handlePointerLeave() {
    this.pointer.inside = false;
  }

  _handleBlur() {
    this.keysDown.clear();
    this.keysPressed.clear();
    this.keysReleased.clear();
    this.pointer.isDown = false;
    this.pointer.justPressed = false;
    this.pointer.justReleased = false;
  }

  /** @param {string | string[]} codes */
  isDown(codes) {
    const list = Array.isArray(codes) ? codes : [codes];
    return list.some((code) => this.keysDown.has(code));
  }

  /** @param {string | string[]} codes */
  wasPressed(codes) {
    const list = Array.isArray(codes) ? codes : [codes];
    return list.some((code) => this.keysPressed.has(code));
  }

  /** @param {string | string[]} codes */
  wasReleased(codes) {
    const list = Array.isArray(codes) ? codes : [codes];
    return list.some((code) => this.keysReleased.has(code));
  }

  getPointer() {
    return { ...this.pointer };
  }

  /** Clear per-frame edge triggers at the end of a simulation/update step. */
  endFrame() {
    this.keysPressed.clear();
    this.keysReleased.clear();
    this.pointer.justPressed = false;
    this.pointer.justReleased = false;
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);

    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
  }
}
