import { EVENTS, GAME_STATES } from '../config/constants.js';

const STORAGE_KEY = 'bonsai_tachometer_muted';

/**
 * Lightweight, zero-dependency Web Audio synthesizer for G1521-Bonsai Tachometer.
 * Generates bonsai pruning snips, gear/clutch/governor mechanical clicks,
 * speed-modulated flywheel hum, redline alerts, and win/loss chimes.
 */
export class SoundSystem {
  /**
   * @param {{ eventBus: import('../core/EventBus.js').EventBus }} deps
   */
  constructor({ eventBus }) {
    this.eventBus = eventBus;
    this.ctx = null;
    this.masterGain = null;
    this.mechGain = null;
    this.mechOsc = null;
    this.mechSubOsc = null;
    this.mechFilter = null;
    this._noiseBuffer = null;

    this.muted = this._loadMutePref();
    this._isPlaying = false;
    this._currentSpeedRatio = 0;

    this._unlock = this._unlockAudio.bind(this);
    this._unsubscribers = [];

    this._bindUnlockEvents();
    this._bindBusEvents();
  }

  _loadMutePref() {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  _saveMutePref() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
      }
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }

  _bindUnlockEvents() {
    if (typeof window === 'undefined') return;
    window.addEventListener('pointerdown', this._unlock, { passive: true });
    window.addEventListener('keydown', this._unlock, { passive: true });
  }

  _bindBusEvents() {
    if (!this.eventBus) return;
    this._unsubscribers.push(
      this.eventBus.on(EVENTS.CANOPY_PRUNED, (payload) => {
        this.playPrune(payload?.remainingStage ?? 1);
      }),
      this.eventBus.on(EVENTS.GOVERNOR_CHANGED, (payload) => {
        this.playGovernor(payload?.notchIndex ?? 2);
      }),
      this.eventBus.on(EVENTS.GEAR_RATIO_CHANGED, (payload) => {
        this.playGearShift(payload?.gearRatio ?? 1);
      }),
      this.eventBus.on(EVENTS.OBJECT_INTERACTED, ({ object } = {}) => {
        if (!object) return;
        if (object.type === 'clutch_switch') {
          this.playClutch(Boolean(object.active));
        } else if (object.type === 'wind_valve') {
          this.playWindValve();
        }
      }),
      this.eventBus.on(EVENTS.FLYWHEEL_SPEED_CHANGED, ({ primaryRpm = 0, auxRpm = 0 } = {}) => {
        const peak = Math.max(primaryRpm, auxRpm);
        this.setFlywheelSpeed(Math.min(1, peak / 300));
      }),
      this.eventBus.on(EVENTS.REDLINE_WARNING, ({ level } = {}) => {
        if (level === 'redline') {
          this.playRedlineAlert();
        }
      }),
      this.eventBus.on(EVENTS.STATE_CHANGED, ({ current } = {}) => {
        this._isPlaying = current === GAME_STATES.PLAYING;
        if (!this._isPlaying) {
          this._updateMechanicalHum(0);
        } else {
          this._updateMechanicalHum(this._currentSpeedRatio);
        }

        if (current === GAME_STATES.WON) {
          this.playWin();
        } else if (current === GAME_STATES.LOST) {
          this.playLoss();
        }
      }),
      this.eventBus.on(EVENTS.LEVEL_RESET, () => {
        this._currentSpeedRatio = 0;
        this._updateMechanicalHum(0);
      })
    );
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.35;
    this.masterGain.connect(this.ctx.destination);

    this._initMechanicalNodes();
    this._noiseBuffer = this._createNoiseBuffer(0.25);
    return this.ctx;
  }

  _initMechanicalNodes() {
    if (!this.ctx || !this.masterGain) return;
    this.mechFilter = this.ctx.createBiquadFilter();
    this.mechFilter.type = 'lowpass';
    this.mechFilter.frequency.value = 180;
    this.mechFilter.Q.value = 1.4;

    this.mechGain = this.ctx.createGain();
    this.mechGain.gain.value = 0;

    this.mechOsc = this.ctx.createOscillator();
    this.mechOsc.type = 'triangle';
    this.mechOsc.frequency.value = 58;

    this.mechSubOsc = this.ctx.createOscillator();
    this.mechSubOsc.type = 'sawtooth';
    this.mechSubOsc.frequency.value = 116;

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.22;

    this.mechOsc.connect(this.mechFilter);
    this.mechSubOsc.connect(subGain);
    subGain.connect(this.mechFilter);
    this.mechFilter.connect(this.mechGain);
    this.mechGain.connect(this.masterGain);

    this.mechOsc.start();
    this.mechSubOsc.start();
  }

  _createNoiseBuffer(durationSec) {
    if (!this.ctx) return null;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * durationSec));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _unlockAudio() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  isMuted() {
    return this.muted;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._saveMutePref();
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.35, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  toggleMute() {
    this._unlockAudio();
    return this.setMuted(!this.muted);
  }

  setFlywheelSpeed(speedRatio) {
    this._currentSpeedRatio = Math.max(0, Math.min(1, speedRatio));
    if (this._isPlaying) {
      this._updateMechanicalHum(this._currentSpeedRatio);
    }
  }

  _updateMechanicalHum(ratio) {
    if (!this.ctx || !this.mechGain || !this.mechOsc || !this.mechSubOsc || !this.mechFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const active = !this.muted && this._isPlaying && ratio > 0.01;
    const targetGain = active ? 0.02 + ratio * 0.11 : 0;
    const baseFreq = 54 + ratio * 135;

    this.mechGain.gain.setTargetAtTime(targetGain, now, 0.06);
    this.mechOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.mechSubOsc.frequency.setTargetAtTime(baseFreq * 2, now, 0.06);
    this.mechFilter.frequency.setTargetAtTime(160 + ratio * 560, now, 0.06);
  }

  _canPlay() {
    if (this.muted) return false;
    const ctx = this._ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return true;
  }

  _playTone({ type = 'sine', startFreq, endFreq = startFreq, duration = 0.08, gain = 0.25, delay = 0 }) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  _playNoise({ filterType = 'bandpass', startFreq = 1600, endFreq = startFreq, q = 1.5, duration = 0.06, gain = 0.2, delay = 0 }) {
    if (!this._canPlay() || !this._noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    filter.Q.value = q;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.01);
  }

  /** Crisp bonsai pruning shear snip. */
  playPrune(remainingStage = 1) {
    const pitchBoost = (3 - Math.max(0, Math.min(3, remainingStage))) * 140;
    this._playNoise({
      filterType: 'highpass',
      startFreq: 2100 + pitchBoost,
      endFreq: 1400,
      q: 1.2,
      duration: 0.048,
      gain: 0.26,
    });
    this._playTone({
      type: 'triangle',
      startFreq: 960 + pitchBoost,
      endFreq: 380,
      duration: 0.055,
      gain: 0.16,
    });
  }

  /** Brass governor slider notch detent click. */
  playGovernor(notchIndex = 2) {
    this._playTone({
      type: 'sine',
      startFreq: 420 + notchIndex * 70,
      endFreq: 320 + notchIndex * 45,
      duration: 0.04,
      gain: 0.16,
    });
  }

  /** Mechanical gear-ratio shift clunk. */
  playGearShift(gearRatio = 1) {
    this._playTone({
      type: 'triangle',
      startFreq: 190 + gearRatio * 75,
      endFreq: 95,
      duration: 0.075,
      gain: 0.26,
    });
    this._playTone({
      type: 'sine',
      startFreq: 1120,
      endFreq: 680,
      duration: 0.032,
      gain: 0.12,
      delay: 0.012,
    });
  }

  /** Clutch engagement / disengagement latch sound. */
  playClutch(engaged) {
    if (engaged) {
      this._playTone({ type: 'triangle', startFreq: 145, endFreq: 225, duration: 0.09, gain: 0.26 });
      this._playTone({ type: 'sine', startFreq: 660, endFreq: 740, duration: 0.055, gain: 0.14, delay: 0.025 });
    } else {
      this._playTone({ type: 'triangle', startFreq: 250, endFreq: 105, duration: 0.09, gain: 0.22 });
      this._playNoise({ filterType: 'bandpass', startFreq: 1200, endFreq: 520, duration: 0.055, gain: 0.12 });
    }
  }

  /** Wind bellows impulse burst. */
  playWindValve() {
    this._playNoise({
      filterType: 'bandpass',
      startFreq: 420,
      endFreq: 980,
      q: 1.8,
      duration: 0.14,
      gain: 0.22,
    });
    this._playTone({ type: 'sine', startFreq: 220, endFreq: 340, duration: 0.11, gain: 0.12 });
  }

  /** Subtle dual-ping alert when entering redline. */
  playRedlineAlert() {
    this._playTone({ type: 'sine', startFreq: 880, endFreq: 820, duration: 0.08, gain: 0.18 });
    this._playTone({ type: 'sine', startFreq: 880, endFreq: 820, duration: 0.08, gain: 0.15, delay: 0.11 });
  }

  /** Harmonic pentatonic chime on victory. */
  playWin() {
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
    notes.forEach((freq, idx) => {
      this._playTone({
        type: idx % 2 === 0 ? 'triangle' : 'sine',
        startFreq: freq,
        duration: 0.34,
        gain: 0.18,
        delay: idx * 0.075,
      });
    });
  }

  /** Gentle descending cadence on game over. */
  playLoss() {
    const notes = [392.0, 329.63, 246.94];
    notes.forEach((freq, idx) => {
      this._playTone({
        type: 'triangle',
        startFreq: freq,
        endFreq: freq * 0.96,
        duration: 0.28,
        gain: 0.2,
        delay: idx * 0.12,
      });
    });
  }

  destroy() {
    for (const off of this._unsubscribers) {
      off();
    }
    this._unsubscribers = [];
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this._unlock);
      window.removeEventListener('keydown', this._unlock);
    }
    if (this.mechOsc) {
      try { this.mechOsc.stop(); } catch {}
      this.mechOsc = null;
    }
    if (this.mechSubOsc) {
      try { this.mechSubOsc.stop(); } catch {}
      this.mechSubOsc = null;
    }
    if (this.ctx && typeof this.ctx.close === 'function') {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
