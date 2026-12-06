/**
 * Web Audio API + HTMLAudioElement tabanlı ses yöneticisi.
 * - Aynı anda yalnızca tek replik MP3'ü oynatır (üst üste binmeyi engeller).
 * - AnalyserNode ile konuşma şiddeti (0..1) üretir.
 * - Konuşma sırasında arka plan müziğini otomatik kısar (ducking).
 * - assets/music ve assets/effects klasörleri boşsa geleneksel gölge oyunu atmosferi
 *   (yumuşak ney/tef nabzı ve perde/tepki efektleri) sentezler ve eksikleri raporlar.
 */
export class AudioManager {
  constructor() {
    this.audioCtx = null;
    this.masterGain = null;
    this.voiceGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.analyser = null;
    this.analyserData = null;

    this.currentAudio = null;
    this.currentSource = null;
    this.audioSourceCache = new WeakMap();
    this.elementPool = new Map();

    this.volume = 0.9;
    this.muted = false;
    this.musicEnabled = true;
    this.musicLoopTimer = null;
    this.missingAssets = ['assets/music/ (hazır müzik dosyası yok — Web Audio sentez aktif)', 'assets/effects/ (hazır efekt dosyası yok — Web Audio sentez aktif)'];

    this._onEnded = null;
    this._onTimeUpdate = null;
  }

  ensureContext() {
    if (!this.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioCtx();

      this.masterGain = this.audioCtx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.audioCtx.destination);

      this.voiceGain = this.audioCtx.createGain();
      this.voiceGain.gain.value = 1.0;

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyserData = new Uint8Array(this.analyser.frequencyBinCount);

      this.voiceGain.connect(this.analyser);
      this.analyser.connect(this.masterGain);

      this.musicGain = this.audioCtx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? 0.14 : 0;
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.audioCtx.createGain();
      this.sfxGain.gain.value = 0.22;
      this.sfxGain.connect(this.masterGain);
    }

    if (this.audioCtx.state === 'suspended') {
      return this.audioCtx.resume();
    }
    return Promise.resolve();
  }

  getMissingAssetsReport() {
    return [...this.missingAssets];
  }

  preloadAudio(audioPath) {
    if (this.elementPool.has(audioPath)) return this.elementPool.get(audioPath);
    const el = new Audio();
    el.preload = 'auto';
    el.src = `./${audioPath.replace(/^\.\//, '')}`;
    this.elementPool.set(audioPath, el);
    return el;
  }

  stopCurrentDialogue() {
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
      if (this._onEnded) {
        this.currentAudio.removeEventListener('ended', this._onEnded);
      }
      if (this._onTimeUpdate) {
        this.currentAudio.removeEventListener('timeupdate', this._onTimeUpdate);
      }
      this._onEnded = null;
      this._onTimeUpdate = null;
      this.currentAudio = null;
    }
    this.duckMusic(false);
  }

  pauseDialogue() {
    if (this.currentAudio && !this.currentAudio.paused) {
      this.currentAudio.pause();
    }
    this.duckMusic(false);
  }

  async resumeDialogue() {
    await this.ensureContext();
    if (this.currentAudio && this.currentAudio.paused) {
      await this.currentAudio.play();
      this.duckMusic(true);
    }
  }

  async playDialogue(audioPath, { startOffset = 0, onTimeUpdate, onEnded } = {}) {
    await this.ensureContext();
    this.stopCurrentDialogue();

    const audio = this.preloadAudio(audioPath);
    audio.currentTime = Math.max(0, startOffset);

    if (!this.audioSourceCache.has(audio)) {
      const source = this.audioCtx.createMediaElementSource(audio);
      source.connect(this.voiceGain);
      this.audioSourceCache.set(audio, source);
    }

    this._onTimeUpdate = () => {
      if (typeof onTimeUpdate === 'function') {
        onTimeUpdate(audio.currentTime, audio.duration);
      }
    };
    this._onEnded = () => {
      this.duckMusic(false);
      if (typeof onEnded === 'function') {
        onEnded();
      }
    };

    audio.addEventListener('timeupdate', this._onTimeUpdate);
    audio.addEventListener('ended', this._onEnded);

    this.currentAudio = audio;
    this.duckMusic(true);
    await audio.play();
    return audio;
  }

  getCurrentTime() {
    return this.currentAudio ? this.currentAudio.currentTime : 0;
  }

  /**
   * AnalyserNode üzerinden anlık konuşma şiddetini (0..1) döner.
   */
  getSpeechIntensity() {
    if (!this.analyser || !this.currentAudio || this.currentAudio.paused) {
      return 0;
    }
    this.analyser.getByteFrequencyData(this.analyserData);
    let sum = 0;
    const len = Math.min(32, this.analyserData.length);
    for (let i = 0; i < len; i += 1) {
      sum += this.analyserData[i];
    }
    return Math.min(1, sum / (len * 140));
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val)));
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.audioCtx.currentTime, 0.03);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.audioCtx.currentTime, 0.03);
    }
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    if (this.musicGain && this.audioCtx) {
      const target = this.musicEnabled ? (this.currentAudio && !this.currentAudio.paused ? 0.06 : 0.14) : 0;
      this.musicGain.gain.setTargetAtTime(target, this.audioCtx.currentTime, 0.15);
    }
    if (this.musicEnabled) {
      this.startAmbientMusic();
    } else {
      this.stopAmbientMusic();
    }
  }

  duckMusic(isSpeaking) {
    if (!this.musicGain || !this.audioCtx || !this.musicEnabled) return;
    const target = isSpeaking ? 0.055 : 0.14;
    this.musicGain.gain.setTargetAtTime(target, this.audioCtx.currentTime, 0.18);
  }

  /**
   * Geleneksel ney + hafif tef ritmini Web Audio ile düşük seviyede sentezler.
   */
  startAmbientMusic() {
    if (!this.musicEnabled || this.musicLoopTimer) return;
    if (!this.audioCtx) return;

    const scaleHz = [220, 246.94, 277.18, 293.66, 329.63, 293.66, 246.94];
    let step = 0;

    const triggerPulse = () => {
      if (!this.musicEnabled || !this.audioCtx || this.audioCtx.state !== 'running') return;
      const now = this.audioCtx.currentTime;

      // Yumuşak ney üflemesi
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(scaleHz[step % scaleHz.length], now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.07, now + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 1.6);

      // Hafif tef vuruşu (2 adımda bir)
      if (step % 2 === 0) {
        const drumOsc = this.audioCtx.createOscillator();
        const drumGain = this.audioCtx.createGain();
        drumOsc.type = 'triangle';
        drumOsc.frequency.setValueAtTime(135, now);
        drumOsc.frequency.exponentialRampToValueAtTime(58, now + 0.12);
        drumGain.gain.setValueAtTime(0.09, now);
        drumGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
        drumOsc.connect(drumGain);
        drumGain.connect(this.musicGain);
        drumOsc.start(now);
        drumOsc.stop(now + 0.15);
      }

      step += 1;
    };

    triggerPulse();
    this.musicLoopTimer = window.setInterval(triggerPulse, 1750);
  }

  stopAmbientMusic() {
    if (this.musicLoopTimer) {
      window.clearInterval(this.musicLoopTimer);
      this.musicLoopTimer = null;
    }
  }

  playTransitionEffect(type = 'curtain') {
    if (!this.audioCtx || this.audioCtx.state !== 'running' || this.muted) return;
    const now = this.audioCtx.currentTime;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    if (type === 'curtain') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(196, now);
      osc.frequency.exponentialRampToValueAtTime(293.66, now + 0.45);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.6);
    } else if (type === 'comic') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.09);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.15);
    }
  }
}
