import { AnimationEngine } from './src/modules/AnimationEngine.js';
import { AssetLoader } from './src/modules/AssetLoader.js';
import { AudioManager } from './src/modules/AudioManager.js';
import { CharacterController } from './src/modules/CharacterController.js';
import { IllustrationController } from './src/modules/IllustrationController.js';
import { PlaybackController } from './src/modules/PlaybackController.js';
import { RecordingMode } from './src/modules/RecordingMode.js';
import { SceneManager } from './src/modules/SceneManager.js';
import { SubtitleManager } from './src/modules/SubtitleManager.js';
import { TransitionManager } from './src/modules/TransitionManager.js';

async function bootstrap() {
  const dom = {
    stageViewport: document.getElementById('stage-viewport'),
    sceneBadge: document.getElementById('scene-badge'),
    sceneTitle: document.getElementById('scene-title'),
    illustrationSlots: document.getElementById('illustration-slots'),
    diagramSvg: document.getElementById('diagram-svg'),
    karagozWrap: document.getElementById('karagoz-wrap'),
    hacivatWrap: document.getElementById('hacivat-wrap'),
    subtitleBox: document.getElementById('subtitle-box'),
    subtitleSpeaker: document.getElementById('subtitle-speaker'),
    subtitleText: document.getElementById('subtitle-text'),
    curtainLeft: document.getElementById('curtain-left'),
    curtainRight: document.getElementById('curtain-right'),
    fadeOverlay: document.getElementById('fade-overlay'),
    openingOverlay: document.getElementById('opening-overlay'),
    closingOverlay: document.getElementById('closing-overlay'),
    closingTitle: document.getElementById('closing-title'),
    closingSubtitle: document.getElementById('closing-subtitle'),
    closingMeta: document.getElementById('closing-meta'),
    closingSourcesList: document.getElementById('closing-sources-list'),
    btnStartShow: document.getElementById('btn-start-show'),
    btnReplayShow: document.getElementById('btn-replay-show'),
    btnPlayPause: document.getElementById('btn-play-pause'),
    btnRestart: document.getElementById('btn-restart'),
    btnPrevScene: document.getElementById('btn-prev-scene'),
    btnNextScene: document.getElementById('btn-next-scene'),
    sceneSelect: document.getElementById('scene-select'),
    timelineSlider: document.getElementById('timeline-slider'),
    timeElapsed: document.getElementById('time-elapsed'),
    timeTotal: document.getElementById('time-total'),
    btnMute: document.getElementById('btn-mute'),
    volumeSlider: document.getElementById('volume-slider'),
    btnMusic: document.getElementById('btn-music'),
    btnSubtitles: document.getElementById('btn-subtitles'),
    btnFullscreen: document.getElementById('btn-fullscreen'),
    btnRecordMode: document.getElementById('btn-record-mode'),
    statusText: document.getElementById('status-text'),
  };

  const assetLoader = new AssetLoader();
  const { scenesData, manifestData, sourcesData } = await assetLoader.loadAllProjectData();

  const sceneManager = new SceneManager(scenesData, manifestData);
  const audioManager = new AudioManager();
  const characterController = new CharacterController(dom.karagozWrap, dom.hacivatWrap);
  const illustrationController = new IllustrationController(dom.illustrationSlots, dom.diagramSvg);
  const subtitleManager = new SubtitleManager(dom.subtitleBox, dom.subtitleSpeaker, dom.subtitleText);
  const transitionManager = new TransitionManager(dom.curtainLeft, dom.curtainRight, dom.fadeOverlay);

  let playbackController = null;

  const engine = new AnimationEngine({
    sceneManager,
    audioManager,
    characterController,
    illustrationController,
    subtitleManager,
    transitionManager,
    sourcesData,
    dom,
    onStateChange: (state) => {
      if (playbackController) {
        playbackController.updateUI(state);
      }
    },
  });

  const recordingMode = new RecordingMode(engine);
  playbackController = new PlaybackController({
    engine,
    sceneManager,
    audioManager,
    subtitleManager,
    recordingMode,
    dom,
  });

  // İlk 3 repliğin sesini arka planda hazırla
  for (let i = 0; i < Math.min(3, sceneManager.timelineEntries.length); i += 1) {
    audioManager.preloadAudio(sceneManager.timelineEntries[i].audio);
  }

  // Test ve hata ayıklama erişimi (gizli bilgi içermez)
  window.__PETROL_SHOW__ = {
    engine,
    sceneManager,
    audioManager,
    recordingMode,
    missingAssets: audioManager.getMissingAssetsReport(),
  };
}

bootstrap().catch((err) => {
  const statusEl = document.getElementById('status-text');
  if (statusEl) {
    statusEl.textContent = `Başlatma hatası: ${err.message}`;
  }
  console.error(err);
});
