/**
 * Unified keyboard and mouse/pointer input manager.
 * Maps pointer coordinates into the canvas's logical 1280x720 coordinate space,
 * tracks mouse buttons, drag deltas, wheel scrolling, and per-frame edge triggers.
 */
export class InputManager {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ clientToLogical: (x: number, y: number) => { x: number, y: number } }} canvasManager
   * @param {{ isGameplayActive?: () => boolean }} [options]
   */
  constructor(canvas, canvasManager, options = {}) {
    this.canvas = canvas;
    this.canvasManager = canvasManager;
    this.isGameplayActive = options.isGameplayActive || (() => false);

    /** @type {Set<string>} */
    this.keysDown = new Set();
    /** @type {Set<string>} */
    this.keysPressed = new Set();
    /** @type {Set<string>} */
    this.keysReleased = new Set();

    /** @type {Set<number>} */
    this.mouseButtonsDown = new Set();
    /** @type {Set<number>} */
    this.mouseButtonsPressed = new Set();
    /** @type {Set<number>} */
    this.mouseButtonsReleased = new Set();

    this.pointer = {
      x: 0,
      y: 0,
      prevX: 0,
      prevY: 0,
      dx: 0,
      dy: 0,
      isDown: false,
      justPressed: false,
      justReleased: false,
      isDragging: false,
      dragStartX: 0,
      dragStartY: 0,
      wheelDelta: 0,
      inside: false,
    };

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onCanvasPointerMove = this._handleCanvasPointerMove.bind(this);
    this._onWindowPointerMove = this._handleWindowPointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onContextMenu = this._handleContextMenu.bind(this);
    this._onBlur = this._handleBlur.bind(this);

    this._bindEvents();
  }

  _bindEvents() {
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('pointermove', this._onCanvasPointerMove);
    window.addEventListener('pointermove', this._onWindowPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    this.canvas.addEventListener('pointerleave', this._onPointerLeave);
    this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this._onContextMenu);
  }

  _handleKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
      const targetTag = event.target?.tagName;
      if (this.isGameplayActive() || (targetTag !== 'BUTTON' && targetTag !== 'INPUT')) {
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
    const rect = this.canvas.getBoundingClientRect();
    const insideCanvas =
      rect.width > 0 &&
      rect.height > 0 &&
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;

    const logical = this.canvasManager.clientToLogical(event.clientX, event.clientY);
    this.pointer.x = logical.x;
    this.pointer.y = logical.y;
    this.pointer.dx = this.pointer.x - this.pointer.prevX;
    this.pointer.dy = this.pointer.y - this.pointer.prevY;
    this.pointer.inside = insideCanvas;

    if (this.pointer.isDown && !this.pointer.isDragging) {
      const moveSq =
        (this.pointer.x - this.pointer.dragStartX) ** 2 +
        (this.pointer.y - this.pointer.dragStartY) ** 2;
      if (moveSq >= 16) {
        this.pointer.isDragging = true;
      }
    }
  }

  _handlePointerDown(event) {
    if (typeof document !== 'undefined' && document.activeElement?.tagName === 'BUTTON') {
      document.activeElement.blur();
    }
    this._updatePointerCoords(event);
    const button = typeof event.button === 'number' ? event.button : 0;

    if (!this.mouseButtonsDown.has(button)) {
      this.mouseButtonsPressed.add(button);
    }
    this.mouseButtonsDown.add(button);

    if (!this.pointer.isDown) {
      this.pointer.justPressed = true;
      this.pointer.dragStartX = this.pointer.x;
      this.pointer.dragStartY = this.pointer.y;
      this.pointer.isDragging = false;
    }
    this.pointer.isDown = true;
  }

  _handleCanvasPointerMove(event) {
    this._updatePointerCoords(event);
  }

  _handleWindowPointerMove(event) {
    if (this.pointer.isDown && event.target !== this.canvas) {
      this._updatePointerCoords(event);
    }
  }

  _handlePointerUp(event) {
    const button = typeof event.button === 'number' ? event.button : 0;
    if (this.mouseButtonsDown.has(button)) {
      this.mouseButtonsReleased.add(button);
    }
    this.mouseButtonsDown.delete(button);

    if (this.pointer.isDown && this.mouseButtonsDown.size === 0) {
      this._updatePointerCoords(event);
      this.pointer.justReleased = true;
      this.pointer.isDown = false;
      this.pointer.isDragging = false;
    }
  }

  _handlePointerLeave() {
    this.pointer.inside = false;
  }

  _handleWheel(event) {
    event.preventDefault();
    this.pointer.wheelDelta += event.deltaY;
  }

  _handleContextMenu(event) {
    event.preventDefault();
  }

  _handleBlur() {
    this.keysDown.clear();
    this.keysPressed.clear();
    this.keysReleased.clear();
    this.mouseButtonsDown.clear();
    this.mouseButtonsPressed.clear();
    this.mouseButtonsReleased.clear();
    this.pointer.isDown = false;
    this.pointer.justPressed = false;
    this.pointer.justReleased = false;
    this.pointer.isDragging = false;
    this.pointer.wheelDelta = 0;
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

  /** @param {number} [button] 0=left, 1=middle, 2=right */
  isMouseDown(button = 0) {
    return this.mouseButtonsDown.has(button);
  }

  /** @param {number} [button] */
  wasMousePressed(button = 0) {
    return this.mouseButtonsPressed.has(button);
  }

  /** @param {number} [button] */
  wasMouseReleased(button = 0) {
    return this.mouseButtonsReleased.has(button);
  }

  getWheelDelta() {
    return this.pointer.wheelDelta;
  }

  getPointer() {
    return { ...this.pointer };
  }

  /** Clear per-frame edge triggers and update previous pointer position. */
  endFrame() {
    this.keysPressed.clear();
    this.keysReleased.clear();
    this.mouseButtonsPressed.clear();
    this.mouseButtonsReleased.clear();

    this.pointer.prevX = this.pointer.x;
    this.pointer.prevY = this.pointer.y;
    this.pointer.dx = 0;
    this.pointer.dy = 0;
    this.pointer.justPressed = false;
    this.pointer.justReleased = false;
    this.pointer.wheelDelta = 0;
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);

    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('pointermove', this._onCanvasPointerMove);
    window.removeEventListener('pointermove', this._onWindowPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
    this.canvas.removeEventListener('wheel', this._onWheel);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
  }
}
