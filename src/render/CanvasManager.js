import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../config/constants.js';

/**
 * Manages responsive HTML5 Canvas sizing, high-DPI backing buffer scaling,
 * and client-to-logical coordinate transformations.
 */
export class CanvasManager {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} container
   */
  constructor(canvas, container) {
    this.canvas = canvas;
    this.container = container;
    this.ctx = canvas.getContext('2d', { alpha: false });

    this.logicalWidth = CANVAS_WIDTH;
    this.logicalHeight = CANVAS_HEIGHT;
    this.dpr = 1;

    this._handleResize = this.resize.bind(this);
    this.resizeObserver = null;
    this._bindResize();
    this.resize();
  }

  _bindResize() {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this._handleResize);
      this.resizeObserver.observe(this.container);
      this.resizeObserver.observe(this.canvas);
    }
    window.addEventListener('resize', this._handleResize);
  }

  resize() {
    const canvasRect = this.canvas.getBoundingClientRect();
    const rect =
      canvasRect.width > 0 && canvasRect.height > 0
        ? canvasRect
        : this.container.getBoundingClientRect();
    const cssWidth = Math.max(1, Math.floor(rect.width));
    const cssHeight = Math.max(1, Math.floor(rect.height));

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(cssWidth * this.dpr);
    this.canvas.height = Math.round(cssHeight * this.dpr);
  }

  /**
   * Prepare transform matrix so all drawing uses the fixed 1280x720 logical space.
   */
  beginFrame() {
    if (!this.ctx) return;
    const scaleX = this.canvas.width / this.logicalWidth;
    const scaleY = this.canvas.height / this.logicalHeight;
    this.ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  }

  /**
   * Convert viewport client coordinates into 1280x720 logical canvas coordinates.
   * @param {number} clientX
   * @param {number} clientY
   * @returns {{ x: number, y: number }}
   */
  clientToLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return { x: 0, y: 0 };
    }
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    return {
      x: Math.max(0, Math.min(this.logicalWidth, nx * this.logicalWidth)),
      y: Math.max(0, Math.min(this.logicalHeight, ny * this.logicalHeight)),
    };
  }

  destroy() {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }
    window.removeEventListener('resize', this._handleResize);
  }
}
