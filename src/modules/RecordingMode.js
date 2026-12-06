/**
 * OBS Studio Full HD kayıt modunu yönetir.
 * Kontrol panelini ve imleci gizler, 16:9 oranı korur, ESC ile çıkış sağlar.
 */
export class RecordingMode {
  constructor(engine, onToggle) {
    this.engine = engine;
    this.onToggle = onToggle || (() => {});
    this.active = false;
  }

  async enter() {
    if (this.active) return;
    this.active = true;
    document.body.classList.add('recording-mode');
    this.onToggle(true);

    if (this.engine.state === 'idle' || this.engine.state === 'ended') {
      await this.engine.startShow();
    } else if (this.engine.state === 'paused') {
      await this.engine.resume();
    }
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    document.body.classList.remove('recording-mode');
    this.onToggle(false);
  }

  toggle() {
    if (this.active) {
      this.exit();
    } else {
      return this.enter();
    }
    return Promise.resolve();
  }
}
