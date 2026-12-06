import gsap from 'gsap';

/**
 * Geleneksel perde açılış/kapanış ve yumuşak kararma geçişlerini yönetir.
 */
export class TransitionManager {
  constructor(curtainLeftEl, curtainRightEl, fadeEl) {
    this.curtainLeftEl = curtainLeftEl;
    this.curtainRightEl = curtainRightEl;
    this.fadeEl = fadeEl;
    this.activeTimeline = null;
  }

  killActive() {
    if (this.activeTimeline) {
      this.activeTimeline.kill();
      this.activeTimeline = null;
    }
  }

  async openCurtains(duration = 1.3) {
    this.killActive();
    gsap.set(this.curtainLeftEl, { xPercent: 0 });
    gsap.set(this.curtainRightEl, { xPercent: 0 });
    await new Promise((resolve) => {
      this.activeTimeline = gsap.timeline({ onComplete: resolve });
      this.activeTimeline
        .to(this.curtainLeftEl, { xPercent: -102, duration, ease: 'power3.inOut' }, 0)
        .to(this.curtainRightEl, { xPercent: 102, duration, ease: 'power3.inOut' }, 0)
        .to(this.fadeEl, { opacity: 0, duration: duration * 0.7, ease: 'power2.out' }, 0.1);
    });
  }

  async closeCurtains(duration = 1.4) {
    this.killActive();
    await new Promise((resolve) => {
      this.activeTimeline = gsap.timeline({ onComplete: resolve });
      this.activeTimeline
        .to(this.curtainLeftEl, { xPercent: 0, duration, ease: 'power3.inOut' }, 0)
        .to(this.curtainRightEl, { xPercent: 0, duration, ease: 'power3.inOut' }, 0);
    });
  }

  async sceneTransition(onMidpoint) {
    this.killActive();
    await new Promise((resolve) => {
      this.activeTimeline = gsap.timeline({ onComplete: resolve });
      this.activeTimeline
        .to(this.fadeEl, { opacity: 0.72, duration: 0.35, ease: 'power2.in' })
        .add(() => {
          if (typeof onMidpoint === 'function') onMidpoint();
        })
        .to(this.fadeEl, { opacity: 0, duration: 0.45, ease: 'power2.out' });
    });
  }
}
