/**
 * Türkçe altyazı yöneticisi.
 * Uzun replikleri okunabilir 2-3 satırlık parçalara böler ve gerçek oynatma süresine göre gösterir.
 */
export class SubtitleManager {
  constructor(boxEl, speakerEl, textEl) {
    this.boxEl = boxEl;
    this.speakerEl = speakerEl;
    this.textEl = textEl;
    this.enabled = true;
    this.chunks = [];
    this.activeChunkIndex = -1;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.hide();
    } else if (this.chunks.length > 0 && this.activeChunkIndex >= 0) {
      this.boxEl.classList.remove('is-hidden');
    }
  }

  /**
   * Metni maksimum ~95 karakterlik dengeli parçalara böler.
   */
  splitIntoChunks(text, maxChars = 96) {
    const words = String(text || '').trim().split(/\s+/);
    const chunks = [];
    let current = '';

    for (const word of words) {
      if ((current + ' ' + word).trim().length > maxChars && current.length > 0) {
        chunks.push(current.trim());
        current = word;
      } else {
        current = (current + ' ' + word).trim();
      }
    }
    if (current) chunks.push(current);
    return chunks.length > 0 ? chunks : [''];
  }

  showDialogue(character, text) {
    const speakerLabel = character === 'hacivat' ? 'Hacivat' : 'Karagöz';
    this.speakerEl.textContent = speakerLabel;
    this.speakerEl.classList.toggle('is-karagoz', character === 'karagoz');

    this.chunks = this.splitIntoChunks(text);
    this.activeChunkIndex = 0;
    this.textEl.textContent = this.chunks[0];

    if (this.enabled) {
      this.boxEl.classList.remove('is-hidden');
    }
  }

  updateProgress(progressRatio) {
    if (this.chunks.length <= 1) return;
    const clamped = Math.max(0, Math.min(0.999, progressRatio));
    const idx = Math.floor(clamped * this.chunks.length);
    if (idx !== this.activeChunkIndex && this.chunks[idx]) {
      this.activeChunkIndex = idx;
      this.textEl.textContent = this.chunks[idx];
    }
  }

  hide() {
    this.boxEl.classList.add('is-hidden');
  }

  clear() {
    this.chunks = [];
    this.activeChunkIndex = -1;
    this.textEl.textContent = '';
    this.hide();
  }
}
