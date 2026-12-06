import gsap from 'gsap';

/**
 * Hacivat (sağda, sola dönük) ve Karagöz (solda, sağa dönük) kukla animasyonlarını yönetir.
 * Tek parça PNG tasvirler üzerinde deformasyon yapmadan rotation, x, y ve orantılı scale kullanır.
 */
export class CharacterController {
  constructor(karagozWrapEl, hacivatWrapEl) {
    this.elements = {
      karagoz: karagozWrapEl,
      hacivat: hacivatWrapEl,
    };
    this.activeSpeaker = null;
    this.activeTweens = {
      karagoz: null,
      hacivat: null,
    };
    this.idleTweens = {
      karagoz: null,
      hacivat: null,
    };
    this.paused = false;
  }

  enterStage() {
    gsap.fromTo(
      this.elements.karagoz,
      { x: -180, opacity: 0 },
      { x: 0, opacity: 1, duration: 1.0, ease: 'power3.out' },
    );
    gsap.fromTo(
      this.elements.hacivat,
      { x: 180, opacity: 0 },
      { x: 0, opacity: 1, duration: 1.0, ease: 'power3.out', delay: 0.15 },
    );
  }

  stopAll() {
    this.activeSpeaker = null;
    for (const key of ['karagoz', 'hacivat']) {
      if (this.activeTweens[key]) {
        this.activeTweens[key].kill();
        this.activeTweens[key] = null;
      }
      if (this.idleTweens[key]) {
        this.idleTweens[key].kill();
        this.idleTweens[key] = null;
      }
      this.elements[key].classList.remove('is-speaking');
      gsap.set(this.elements[key], { x: 0, y: 0, rotation: 0, scale: 1 });
    }
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    for (const key of ['karagoz', 'hacivat']) {
      if (this.activeTweens[key]) {
        this.paused ? this.activeTweens[key].pause() : this.activeTweens[key].resume();
      }
      if (this.idleTweens[key]) {
        this.paused ? this.idleTweens[key].pause() : this.idleTweens[key].resume();
      }
    }
  }

  startDialogue(character, animationCue) {
    const other = character === 'hacivat' ? 'karagoz' : 'hacivat';
    this.activeSpeaker = character;

    // Konuşmayan karakteri dinleme animasyonuna al
    this.setIdleListening(other);
    this.elements[other].classList.remove('is-speaking');

    // Konuşan karakterin animasyonunu başlat
    if (this.idleTweens[character]) {
      this.idleTweens[character].kill();
      this.idleTweens[character] = null;
    }
    if (this.activeTweens[character]) {
      this.activeTweens[character].kill();
    }

    const el = this.elements[character];
    el.classList.add('is-speaking');
    gsap.set(el, { x: 0, y: 0, rotation: 0, scale: 1 });

    this.activeTweens[character] = this.buildCueTween(character, el, animationCue);
    if (this.paused && this.activeTweens[character]) {
      this.activeTweens[character].pause();
    }
  }

  endDialogue() {
    if (this.activeSpeaker) {
      const prev = this.activeSpeaker;
      this.elements[prev].classList.remove('is-speaking');
      if (this.activeTweens[prev]) {
        this.activeTweens[prev].kill();
        this.activeTweens[prev] = null;
      }
      this.setIdleListening(prev);
      this.activeSpeaker = null;
    }
  }

  setIdleListening(character) {
    const el = this.elements[character];
    if (this.idleTweens[character]) {
      this.idleTweens[character].kill();
    }
    const dir = character === 'hacivat' ? -1.4 : 1.4;
    this.idleTweens[character] = gsap.to(el, {
      y: -5,
      rotation: dir,
      duration: 1.9,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
    });
  }

  /**
   * AnalyserNode'dan gelen ses şiddetine bağlı kukla titreşimi uygular.
   */
  applySpeechIntensity(intensity) {
    if (!this.activeSpeaker || this.paused) return;
    const el = this.elements[this.activeSpeaker];
    const boost = 1 + intensity * 0.032;
    gsap.set(el, { scale: boost });
  }

  buildCueTween(character, el, cue = '') {
    if (character === 'hacivat') {
      if (cue.includes('greet') || cue.includes('farewell')) {
        return gsap.timeline({ repeat: -1, yoyo: true })
          .to(el, { rotation: -5, x: -10, y: 3, duration: 0.9, ease: 'power1.inOut' })
          .to(el, { rotation: 1.5, x: 0, y: -4, duration: 0.9, ease: 'power1.inOut' });
      }
      if (cue.includes('point') || cue.includes('serious')) {
        return gsap.timeline({ repeat: -1, yoyo: true })
          .to(el, { x: -16, rotation: -3.5, y: -6, duration: 0.85, ease: 'sine.inOut' })
          .to(el, { x: -4, rotation: 0.5, y: 0, duration: 0.85, ease: 'sine.inOut' });
      }
      return gsap.timeline({ repeat: -1, yoyo: true })
        .to(el, { rotation: -3, x: -8, y: -6, duration: 0.75, ease: 'sine.inOut' })
        .to(el, { rotation: 1.5, x: 2, y: 0, duration: 0.75, ease: 'sine.inOut' });
    }

    // Karagöz enerjik ve mizahi tepkiler
    if (cue.includes('surprised') || cue.includes('shocked')) {
      return gsap.timeline({ repeat: -1, yoyo: true })
        .to(el, { x: -18, y: -16, rotation: -7, duration: 0.35, ease: 'back.out(2)' })
        .to(el, { x: 8, y: 0, rotation: 4, duration: 0.45, ease: 'sine.inOut' });
    }
    if (cue.includes('laugh') || cue.includes('excited') || cue.includes('boast')) {
      return gsap.timeline({ repeat: -1, yoyo: true })
        .to(el, { y: -14, rotation: 6, x: 10, duration: 0.32, ease: 'power2.out' })
        .to(el, { y: 2, rotation: -4, x: -4, duration: 0.32, ease: 'power2.in' });
    }
    if (cue.includes('grumble') || cue.includes('confused') || cue.includes('sad')) {
      return gsap.timeline({ repeat: -1, yoyo: true })
        .to(el, { rotation: -5, x: -10, y: 4, duration: 0.55, ease: 'sine.inOut' })
        .to(el, { rotation: 3.5, x: 6, y: -4, duration: 0.55, ease: 'sine.inOut' });
    }
    return gsap.timeline({ repeat: -1, yoyo: true })
      .to(el, { x: 14, y: -9, rotation: 5, duration: 0.48, ease: 'sine.inOut' })
      .to(el, { x: -4, y: 0, rotation: -2, duration: 0.48, ease: 'sine.inOut' });
  }
}
