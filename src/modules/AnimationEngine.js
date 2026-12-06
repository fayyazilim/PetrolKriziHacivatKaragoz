import { CREDITS_CONFIG } from '../config/credits-config.js';

/**
 * Gösterinin ana orkestrasyon motoru.
 * Açılış -> 10 Sahne (60 Replik) -> Kapanış akışını gerçek ses süreleriyle senkronize eder.
 */
export class AnimationEngine {
  constructor({
    sceneManager,
    audioManager,
    characterController,
    illustrationController,
    subtitleManager,
    transitionManager,
    sourcesData,
    dom,
    onStateChange,
  }) {
    this.sceneManager = sceneManager;
    this.audioManager = audioManager;
    this.characters = characterController;
    this.illustrations = illustrationController;
    this.subtitles = subtitleManager;
    this.transitions = transitionManager;
    this.sourcesData = sourcesData;
    this.dom = dom;
    this.onStateChange = onStateChange || (() => {});

    this.state = 'idle'; // 'idle' | 'opening' | 'playing' | 'paused' | 'ended'
    this.currentSceneIndex = 0;
    this.currentDialogueIndex = 0;
    this.runToken = 0;
    this.rafId = null;

    this.populateClosingCredits();
  }

  populateClosingCredits() {
    this.dom.closingTitle.textContent = CREDITS_CONFIG.title;
    this.dom.closingSubtitle.textContent = CREDITS_CONFIG.subtitle;

    const metaParts = [CREDITS_CONFIG.preparedBy, CREDITS_CONFIG.courseName, CREDITS_CONFIG.instructor]
      .filter((v) => v && v.trim());
    this.dom.closingMeta.textContent = metaParts.join(' • ');
    this.dom.closingMeta.style.display = metaParts.length > 0 ? 'block' : 'none';

    this.dom.closingSourcesList.innerHTML = '';
    for (const src of this.sourcesData?.sources || []) {
      const li = document.createElement('li');
      li.textContent = `${src.institution}: ${src.topic}`;
      this.dom.closingSourcesList.appendChild(li);
    }
  }

  getGlobalElapsedTime() {
    const entry = this.sceneManager.getDialogue(this.currentSceneIndex, this.currentDialogueIndex);
    if (!entry) return 0;
    const localTime = this.audioManager.getCurrentTime();
    return Math.min(this.sceneManager.totalDuration, entry.startTime + localTime);
  }

  startRafLoop() {
    this.stopRafLoop();
    const tick = () => {
      if (this.state === 'playing') {
        const entry = this.sceneManager.getDialogue(this.currentSceneIndex, this.currentDialogueIndex);
        if (entry) {
          const current = this.audioManager.getCurrentTime();
          const dur = entry.durationSeconds || 1;
          this.subtitles.updateProgress(current / dur);
          const intensity = this.audioManager.getSpeechIntensity();
          this.characters.applySpeechIntensity(intensity);
        }
        this.emitState();
      }
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  stopRafLoop() {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  emitState() {
    this.onStateChange({
      state: this.state,
      sceneIndex: this.currentSceneIndex,
      dialogueIndex: this.currentDialogueIndex,
      elapsedSeconds: this.getGlobalElapsedTime(),
      totalSeconds: this.sceneManager.totalDuration,
    });
  }

  async startShow() {
    const token = ++this.runToken;
    this.state = 'opening';
    this.emitState();

    await this.audioManager.ensureContext();
    this.audioManager.startAmbientMusic();
    this.audioManager.playTransitionEffect('curtain');

    this.dom.openingOverlay.classList.add('is-hidden');
    this.dom.closingOverlay.classList.add('is-hidden');

    this.currentSceneIndex = 0;
    this.currentDialogueIndex = 0;
    this.prepareSceneVisuals(0);

    await this.transitions.openCurtains(1.3);
    if (token !== this.runToken) return;

    this.characters.enterStage();
    await new Promise((r) => setTimeout(r, 900));
    if (token !== this.runToken) return;

    this.state = 'playing';
    this.startRafLoop();
    await this.playDialogueAt(0, 0, 0, token);
  }

  prepareSceneVisuals(sceneIndex) {
    const scene = this.sceneManager.getScene(sceneIndex);
    if (!scene) return;
    this.dom.sceneBadge.textContent = `SAHNE ${sceneIndex + 1} / ${this.sceneManager.getSceneCount()}`;
    this.dom.sceneTitle.textContent = scene.title;
    this.illustrations.renderScene(scene);
  }

  async playDialogueAt(sceneIndex, dialogueIndex, startOffset = 0, token = this.runToken) {
    if (token !== this.runToken) return;
    const entry = this.sceneManager.getDialogue(sceneIndex, dialogueIndex);
    if (!entry) {
      await this.finishShow(token);
      return;
    }

    this.currentSceneIndex = sceneIndex;
    this.currentDialogueIndex = dialogueIndex;
    this.subtitles.showDialogue(entry.character, entry.text);
    this.characters.startDialogue(entry.character, entry.animation);
    this.emitState();

    try {
      await this.audioManager.playDialogue(entry.audio, {
        startOffset,
        onEnded: async () => {
          if (token !== this.runToken || this.state !== 'playing') return;
          this.characters.endDialogue();
          await this.advanceNextDialogue(token);
        },
      });
    } catch (err) {
      console.error('Ses oynatma hatası:', err);
    }
  }

  async advanceNextDialogue(token) {
    if (token !== this.runToken) return;
    const scene = this.sceneManager.getScene(this.currentSceneIndex);
    const nextDialogueIdx = this.currentDialogueIndex + 1;

    if (scene && nextDialogueIdx < (scene.dialogues?.length || 0)) {
      await this.playDialogueAt(this.currentSceneIndex, nextDialogueIdx, 0, token);
      return;
    }

    const nextSceneIdx = this.currentSceneIndex + 1;
    if (nextSceneIdx < this.sceneManager.getSceneCount()) {
      this.subtitles.hide();
      this.audioManager.playTransitionEffect('curtain');
      await this.transitions.sceneTransition(() => {
        if (token !== this.runToken) return;
        this.prepareSceneVisuals(nextSceneIdx);
      });
      if (token !== this.runToken) return;
      await this.playDialogueAt(nextSceneIdx, 0, 0, token);
      return;
    }

    await this.finishShow(token);
  }

  async finishShow(token) {
    if (token !== this.runToken) return;
    this.state = 'ended';
    this.stopRafLoop();
    this.audioManager.stopCurrentDialogue();
    this.characters.endDialogue();
    this.subtitles.clear();
    this.audioManager.playTransitionEffect('curtain');
    await this.transitions.closeCurtains(1.3);
    if (token !== this.runToken) return;
    this.dom.closingOverlay.classList.remove('is-hidden');
    this.emitState();
  }

  async pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.audioManager.pauseDialogue();
    this.characters.setPaused(true);
    this.illustrations.setPaused(true);
    this.emitState();
  }

  async resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.characters.setPaused(false);
    this.illustrations.setPaused(false);
    await this.audioManager.resumeDialogue();
    this.emitState();
  }

  async togglePlayPause() {
    if (this.state === 'idle' || this.state === 'ended') {
      await this.startShow();
    } else if (this.state === 'playing') {
      await this.pause();
    } else if (this.state === 'paused') {
      await this.resume();
    }
  }

  async goToScene(sceneIndex) {
    const count = this.sceneManager.getSceneCount();
    const target = Math.max(0, Math.min(sceneIndex, count - 1));
    const token = ++this.runToken;

    this.audioManager.stopCurrentDialogue();
    this.characters.stopAll();
    this.subtitles.clear();
    this.dom.openingOverlay.classList.add('is-hidden');
    this.dom.closingOverlay.classList.add('is-hidden');

    await this.audioManager.ensureContext();
    if (this.audioManager.musicEnabled) {
      this.audioManager.startAmbientMusic();
    }

    this.state = 'playing';
    this.characters.setPaused(false);
    this.illustrations.setPaused(false);
    this.startRafLoop();

    this.audioManager.playTransitionEffect('curtain');
    await this.transitions.sceneTransition(() => {
      if (token !== this.runToken) return;
      this.prepareSceneVisuals(target);
    });
    if (token !== this.runToken) return;
    await this.playDialogueAt(target, 0, 0, token);
  }

  async seekToGlobalTime(seconds) {
    const target = this.sceneManager.findByGlobalTime(seconds);
    const token = ++this.runToken;
    this.audioManager.stopCurrentDialogue();
    this.characters.stopAll();
    this.dom.openingOverlay.classList.add('is-hidden');
    this.dom.closingOverlay.classList.add('is-hidden');

    if (target.sceneIndex !== this.currentSceneIndex) {
      this.prepareSceneVisuals(target.sceneIndex);
    }

    this.state = 'playing';
    this.characters.setPaused(false);
    this.illustrations.setPaused(false);
    this.startRafLoop();
    await this.playDialogueAt(target.sceneIndex, target.dialogueIndex, target.offsetInDialogue, token);
  }

  async restart() {
    this.runToken += 1;
    this.audioManager.stopCurrentDialogue();
    this.characters.stopAll();
    this.illustrations.clear();
    this.subtitles.clear();
    await this.startShow();
  }
}
