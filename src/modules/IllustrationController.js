import gsap from 'gsap';

const ILLUSTRATION_LABELS = {
  'oil-barrel.png': 'Ham Petrol Varili',
  'oil-pump.png': 'Petrol Pompası',
  'refinery.png': 'Rafineri',
  'fuel-pump.png': 'Akaryakıt Pompası',
  'tanker.png': 'Petrol Tankeri',
  'truck.png': 'Lojistik Kamyonu',
  'factory.png': 'Sanayi Üretimi',
  'shopping-basket.png': 'Tüketici Sepeti',
  'wallet.png': 'Hanehalkı Bütçesi',
  'world-map.png': 'Küresel Piyasa',
  'turkey-map.png': 'Türkiye Ekonomisi',
  'solar-panel.png': 'Güneş Enerjisi',
  'wind-turbine.png': 'Rüzgâr Türbini',
  'electric-car.png': 'Elektrikli Otomobil',
};

/**
 * 14 ekonomik görseli sahneye özel koreografi ve SVG kavram diyagramlarıyla yönetir.
 */
export class IllustrationController {
  constructor(slotsEl, svgEl) {
    this.slotsEl = slotsEl;
    this.svgEl = svgEl;
    this.activeTweens = [];
  }

  clear() {
    for (const tween of this.activeTweens) {
      tween.kill();
    }
    this.activeTweens = [];
    this.slotsEl.innerHTML = '';
    this.svgEl.innerHTML = '';
  }

  setPaused(paused) {
    for (const tween of this.activeTweens) {
      paused ? tween.pause() : tween.resume();
    }
  }

  renderScene(scene) {
    this.clear();
    const illustrations = scene?.illustrations || [];

    illustrations.forEach((src, index) => {
      const fileName = src.split('/').pop();
      const wrap = document.createElement('div');
      wrap.className = 'econ-item';

      const img = document.createElement('img');
      img.src = `./${src.replace(/^\.\//, '')}`;
      img.alt = ILLUSTRATION_LABELS[fileName] || fileName;
      img.className = 'econ-img';
      img.draggable = false;

      const label = document.createElement('span');
      label.className = 'econ-label';
      label.textContent = ILLUSTRATION_LABELS[fileName] || '';

      wrap.appendChild(img);
      wrap.appendChild(label);
      this.slotsEl.appendChild(wrap);

      const enterTween = gsap.fromTo(
        wrap,
        { y: 26, opacity: 0, scale: 0.88 },
        {
          y: 0,
          opacity: 1,
          scale: 1,
          duration: 0.75,
          delay: index * 0.16,
          ease: 'back.out(1.4)',
        },
      );
      this.activeTweens.push(enterTween);

      const motionTween = this.createMotionForIllustration(fileName, wrap, index);
      if (motionTween) {
        this.activeTweens.push(motionTween);
      }
    });

    this.renderSceneDiagram(scene.id);
  }

  createMotionForIllustration(fileName, el, index) {
    if (fileName === 'tanker.png' || fileName === 'truck.png' || fileName === 'electric-car.png') {
      return gsap.to(el, {
        x: index % 2 === 0 ? 16 : -14,
        y: -4,
        duration: 2.2,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
    }
    if (fileName === 'oil-barrel.png' || fileName === 'oil-pump.png') {
      return gsap.to(el, {
        rotation: index % 2 === 0 ? 3 : -3,
        y: -6,
        duration: 1.8,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
    }
    if (fileName === 'wind-turbine.png' || fileName === 'solar-panel.png') {
      return gsap.to(el, {
        rotation: 2.2,
        y: -5,
        duration: 2.1,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
    }
    return gsap.to(el, {
      y: -7,
      duration: 2.0 + index * 0.25,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
    });
  }

  renderSceneDiagram(sceneId) {
    let markup = '';

    if (sceneId === 'scene_03') {
      markup = `
        <g opacity="0.9">
          <rect x="640" y="645" width="640" height="44" rx="22" fill="rgba(26,12,5,0.82)" stroke="#e6b85c" stroke-width="1.8"/>
          <text x="960" y="674" text-anchor="middle" fill="#f5d896" font-size="22" font-weight="700" font-family="Segoe UI, sans-serif">
            Arz ↓  +  Talep ↑   ⟹   Fiyat Baskısı ↑
          </text>
        </g>`;
    } else if (sceneId === 'scene_04') {
      markup = `
        <g opacity="0.92">
          <rect x="610" y="645" width="700" height="44" rx="22" fill="rgba(90,18,18,0.85)" stroke="#e6b85c" stroke-width="1.8"/>
          <text x="960" y="674" text-anchor="middle" fill="#fff4d6" font-size="21" font-weight="700" font-family="Segoe UI, sans-serif">
            1973 Ambargo &amp; 1979 Şok  ⟹  Stagflasyon (Durgunluk + Enflasyon)
          </text>
        </g>`;
    } else if (sceneId === 'scene_06') {
      markup = `
        <g opacity="0.88">
          <rect x="625" y="645" width="670" height="44" rx="22" fill="rgba(26,12,5,0.82)" stroke="#e6b85c" stroke-width="1.8"/>
          <text x="960" y="674" text-anchor="middle" fill="#f5d896" font-size="21" font-weight="700" font-family="Segoe UI, sans-serif">
            Akaryakıt ↑  ⟶  Nakliye ↑  ⟶  Üretim Maliyeti ↑
          </text>
          <circle cx="1115" cy="245" r="10" fill="rgba(230,220,205,0.45)" class="svg-smoke"/>
          <circle cx="1132" cy="215" r="14" fill="rgba(230,220,205,0.3)" class="svg-smoke"/>
        </g>`;
    } else if (sceneId === 'scene_07') {
      markup = `
        <g opacity="0.92">
          <rect x="630" y="645" width="660" height="44" rx="22" fill="rgba(90,18,18,0.85)" stroke="#e6b85c" stroke-width="1.8"/>
          <text x="960" y="674" text-anchor="middle" fill="#fff4d6" font-size="21" font-weight="700" font-family="Segoe UI, sans-serif">
            Maliyet Enflasyonu ↑   ⟹   Reel Alım Gücü ↓
          </text>
        </g>`;
    } else if (sceneId === 'scene_08') {
      markup = `
        <g opacity="0.9">
          <rect x="615" y="645" width="690" height="44" rx="22" fill="rgba(26,12,5,0.82)" stroke="#e6b85c" stroke-width="1.8"/>
          <text x="960" y="674" text-anchor="middle" fill="#f5d896" font-size="21" font-weight="700" font-family="Segoe UI, sans-serif">
            Enerji İthalatı ↑  ⟹  Dış Ticaret &amp; Cari Açık Baskısı ↑
          </text>
        </g>`;
    } else if (sceneId === 'scene_09') {
      markup = `
        <g opacity="0.92">
          <rect x="615" y="645" width="690" height="44" rx="22" fill="rgba(20,74,50,0.86)" stroke="#e6b85c" stroke-width="1.8"/>
          <text x="960" y="674" text-anchor="middle" fill="#e8fff3" font-size="21" font-weight="700" font-family="Segoe UI, sans-serif">
            Güneş + Rüzgâr + Elektrikli Araç  ⟹  Petrol Bağımlılığı ↓
          </text>
        </g>`;
    }

    this.svgEl.innerHTML = markup;
    const smokeEls = this.svgEl.querySelectorAll('.svg-smoke');
    if (smokeEls.length > 0) {
      const smokeTween = gsap.to(smokeEls, {
        y: -26,
        opacity: 0,
        duration: 1.8,
        stagger: 0.35,
        repeat: -1,
        ease: 'power1.out',
      });
      this.activeTweens.push(smokeTween);
    }
  }
}
