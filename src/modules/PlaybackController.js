/**
 * Sahne dışı oynatma kontrol panelini ve klavye kısayollarını yönetir.
 */
export class PlaybackController {
  constructor({ engine, sceneManager, audioManager, subtitleManager, recordingMode, dom }) {
    this.engine = engine;
    this.sceneManager = sceneManager;
    this.audioManager = audioManager;
    this.subtitles = subtitleManager;
    this.recordingMode = recordingMode;
    this.dom = dom;
    this.isSeeking = false;

    this.populateSceneSelect();
    this.bindEvents();
  }

  formatTime(seconds) {
    const total = Math.max(0, Math.floor(seconds || 0));
    const mins = String(Math.floor(total / 60)).padStart(2, '0');
    const secs = String(total % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  }

  populateSceneSelect() {
    this.dom.sceneSelect.innerHTML = '';
    this.sceneManager.scenes.forEach((scene, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${idx + 1}. ${scene.title}`;
      this.dom.sceneSelect.appendChild(opt);
    });
    this.dom.timeTotal.textContent = this.formatTime(this.sceneManager.totalDuration);
    this.dom.timelineSlider.max = String(Math.max(1, this.sceneManager.totalDuration));
  }

  updateUI({ state, sceneIndex, elapsedSeconds, totalSeconds }) {
    if (state === 'playing') {
      this.dom.btnPlayPause.textContent = '⏸ Duraklat';
      this.dom.statusText.textContent = `Oynatılıyor • Sahne ${sceneIndex + 1}/10`;
    } else if (state === 'paused') {
      this.dom.btnPlayPause.textContent = '▶ Devam Et';
      this.dom.statusText.textContent = `Duraklatıldı • Sahne ${sceneIndex + 1}/10`;
    } else if (state === 'ended') {
      this.dom.btnPlayPause.textContent = '↻ Tekrar Başlat';
      this.dom.statusText.textContent = 'Gösteri tamamlandı.';
    } else {
      this.dom.btnPlayPause.textContent = '▶ Başlat';
      this.dom.statusText.textContent = 'Hazır — Başlatmak için tıklayın veya Space tuşuna basın.';
    }

    if (this.dom.sceneSelect.value !== String(sceneIndex)) {
      this.dom.sceneSelect.value = String(sceneIndex);
    }

    if (!this.isSeeking) {
      this.dom.timelineSlider.value = String(elapsedSeconds || 0);
    }
    this.dom.timeElapsed.textContent = this.formatTime(elapsedSeconds);
    this.dom.timeTotal.textContent = this.formatTime(totalSeconds);
  }

  bindEvents() {
    this.dom.btnStartShow.addEventListener('click', () => this.engine.startShow());
    this.dom.btnReplayShow.addEventListener('click', () => this.engine.restart());
    this.dom.btnPlayPause.addEventListener('click', () => this.engine.togglePlayPause());
    this.dom.btnRestart.addEventListener('click', () => this.engine.restart());

    this.dom.btnPrevScene.addEventListener('click', () => {
      this.engine.goToScene(this.engine.currentSceneIndex - 1);
    });
    this.dom.btnNextScene.addEventListener('click', () => {
      this.engine.goToScene(this.engine.currentSceneIndex + 1);
    });
    this.dom.sceneSelect.addEventListener('change', (e) => {
      this.engine.goToScene(Number(e.target.value));
    });

    this.dom.timelineSlider.addEventListener('input', () => {
      this.isSeeking = true;
      this.dom.timeElapsed.textContent = this.formatTime(Number(this.dom.timelineSlider.value));
    });
    this.dom.timelineSlider.addEventListener('change', (e) => {
      this.isSeeking = false;
      this.engine.seekToGlobalTime(Number(e.target.value));
    });

    this.dom.volumeSlider.addEventListener('input', (e) => {
      this.audioManager.setVolume(Number(e.target.value));
    });

    this.dom.btnMute.addEventListener('click', () => this.toggleMute());
    this.dom.btnMusic.addEventListener('click', () => this.toggleMusic());
    this.dom.btnSubtitles.addEventListener('click', () => this.toggleSubtitles());
    this.dom.btnFullscreen.addEventListener('click', () => this.toggleFullscreen());
    this.dom.btnRecordMode.addEventListener('click', () => this.recordingMode.toggle());

    window.addEventListener('keydown', (e) => this.handleKeydown(e));
  }

  toggleMute() {
    const next = !this.audioManager.muted;
    this.audioManager.setMuted(next);
    this.dom.btnMute.textContent = next ? '🔇' : '🔊';
  }

  toggleMusic() {
    const next = !this.audioManager.musicEnabled;
    this.audioManager.setMusicEnabled(next);
    this.dom.btnMusic.textContent = next ? '🎵 Müzik: Açık' : '🎵 Müzik: Kapalı';
    this.dom.btnMusic.classList.toggle('is-active', next);
  }

  toggleSubtitles() {
    const next = !this.subtitles.enabled;
    this.subtitles.setEnabled(next);
    this.dom.btnSubtitles.textContent = next ? '💬 Altyazı: Açık' : '💬 Altyazı: Kapalı';
    this.dom.btnSubtitles.classList.toggle('is-active', next);
  }

  async toggleFullscreen() {
    if (!document.fullscreenElement) {
      await this.dom.stageViewport.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  }

  handleKeydown(e) {
    if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) {
      if (e.code === 'Escape' && this.recordingMode.active) {
        this.recordingMode.exit();
      }
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      this.engine.togglePlayPause();
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      this.toggleFullscreen();
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      this.engine.goToScene(this.engine.currentSceneIndex + 1);
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      this.engine.goToScene(this.engine.currentSceneIndex - 1);
    } else if (e.code === 'KeyR') {
      e.preventDefault();
      this.engine.restart();
    } else if (e.code === 'KeyM') {
      e.preventDefault();
      this.toggleMute();
    } else if (e.code === 'Escape' && this.recordingMode.active) {
      e.preventDefault();
      this.recordingMode.exit();
    }
  }
}
