/**
 * Görsel ve veri varlıklarını önceden yükler.
 */
export class AssetLoader {
  constructor() {
    this.imageCache = new Map();
  }

  async loadJson(url) {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`JSON yüklenemedi (${url}): HTTP ${response.status}`);
    }
    return response.json();
  }

  preloadImage(src) {
    if (this.imageCache.has(src)) {
      return Promise.resolve(this.imageCache.get(src));
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.imageCache.set(src, img);
        resolve(img);
      };
      img.onerror = () => {
        resolve(null);
      };
      img.src = `./${src.replace(/^\.\//, '')}`;
    });
  }

  async loadAllProjectData() {
    const [scenesData, manifestData, sourcesData] = await Promise.all([
      this.loadJson('./data/scenes.json'),
      this.loadJson('./data/audio-manifest.json'),
      this.loadJson('./data/sources.json'),
    ]);

    const imagePaths = new Set([
      'assets/backgrounds/stage.png',
      'assets/characters/hacivat.png',
      'assets/characters/karagoz.png',
    ]);

    for (const scene of scenesData.scenes || []) {
      if (scene.background) imagePaths.add(scene.background);
      for (const ch of scene.characters || []) imagePaths.add(ch);
      for (const ill of scene.illustrations || []) imagePaths.add(ill);
    }

    await Promise.all([...imagePaths].map((p) => this.preloadImage(p)));

    return { scenesData, manifestData, sourcesData };
  }
}
