/**
 * 10 sahne ve 60 repliği, data/audio-manifest.json içindeki gerçek sürelerle birleştirir.
 */
export class SceneManager {
  constructor(scenesData, manifestData) {
    this.title = scenesData.title || 'Kara Altının Peşinde';
    this.scenes = scenesData.scenes || [];
    this.manifestMap = new Map();

    for (const item of manifestData?.items || []) {
      this.manifestMap.set(`${item.sceneId}::${item.dialogueId}`, item);
    }

    this.timelineEntries = [];
    let cursor = 0;

    this.scenes.forEach((scene, sceneIndex) => {
      scene.sceneIndex = sceneIndex;
      scene.startTime = cursor;

      (scene.dialogues || []).forEach((dlg, dialogueIndex) => {
        const manifest = this.manifestMap.get(`${scene.id}::${dlg.id}`);
        const durationSeconds = manifest?.durationSeconds || 6.5;
        const entry = {
          sceneIndex,
          sceneId: scene.id,
          sceneTitle: scene.title,
          dialogueIndex,
          dialogueId: dlg.id,
          character: dlg.character,
          text: dlg.text,
          audio: dlg.audio,
          animation: dlg.animation,
          durationSeconds,
          startTime: cursor,
          endTime: cursor + durationSeconds,
        };
        this.timelineEntries.push(entry);
        cursor += durationSeconds;
      });

      scene.endTime = cursor;
    });

    this.totalDuration = cursor;
  }

  getSceneCount() {
    return this.scenes.length;
  }

  getScene(sceneIndex) {
    return this.scenes[sceneIndex] || null;
  }

  getDialogue(sceneIndex, dialogueIndex) {
    const scene = this.getScene(sceneIndex);
    if (!scene) return null;
    const dlg = scene.dialogues?.[dialogueIndex];
    if (!dlg) return null;
    return this.timelineEntries.find(
      (e) => e.sceneIndex === sceneIndex && e.dialogueIndex === dialogueIndex,
    );
  }

  findByGlobalTime(seconds) {
    const clamped = Math.max(0, Math.min(seconds, Math.max(0, this.totalDuration - 0.05)));
    for (const entry of this.timelineEntries) {
      if (clamped >= entry.startTime && clamped < entry.endTime) {
        return {
          sceneIndex: entry.sceneIndex,
          dialogueIndex: entry.dialogueIndex,
          offsetInDialogue: clamped - entry.startTime,
        };
      }
    }
    const last = this.timelineEntries[this.timelineEntries.length - 1];
    return last
      ? { sceneIndex: last.sceneIndex, dialogueIndex: last.dialogueIndex, offsetInDialogue: 0 }
      : { sceneIndex: 0, dialogueIndex: 0, offsetInDialogue: 0 };
  }
}
