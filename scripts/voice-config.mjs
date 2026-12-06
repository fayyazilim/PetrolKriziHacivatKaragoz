/**
 * ElevenLabs seslendirme yapılandırma dosyası.
 * Karakter ses profilleri, model ayarları, kredi tahmin katsayıları ve
 * yeniden deneme (retry) politikaları burada merkezi olarak yönetilir.
 */

export const ELEVENLABS_CONFIG = {
  baseUrl: 'https://api.elevenlabs.io/v1/text-to-speech',
  outputFormat: 'mp3_44100_128',
  defaultModelId: 'eleven_multilingual_v2',
  requestTimeoutMs: 60_000,
};

export const RETRY_CONFIG = {
  maxRetries: 3,
  baseDelayMs: 1_500,
  maxDelayMs: 30_000,
  retryableStatusCodes: new Set([429, 500, 502, 503, 504]),
};

export const SCENARIO_EXPECTATIONS = {
  expectedSceneCount: 10,
  expectedDialogueCount: 60,
  scenesJsonPath: 'data/scenes.json',
  voicesDir: 'assets/voices',
  manifestPath: 'data/audio-manifest.json',
  reportPath: 'data/voice-generation-report.json',
};

/**
 * ElevenLabs modellerinin desteklediği voice_settings parametreleri ve
 * tahmini karakter başı kredi tüketimi.
 */
export const MODEL_CAPABILITIES = {
  eleven_multilingual_v2: {
    creditsPerChar: 1,
    supportedSettings: ['stability', 'similarity_boost', 'style', 'speed', 'use_speaker_boost'],
  },
  eleven_turbo_v2_5: {
    creditsPerChar: 0.5,
    supportedSettings: ['stability', 'similarity_boost', 'speed', 'use_speaker_boost'],
  },
  eleven_flash_v2_5: {
    creditsPerChar: 0.5,
    supportedSettings: ['stability', 'similarity_boost', 'speed', 'use_speaker_boost'],
  },
  eleven_v3: {
    creditsPerChar: 1,
    supportedSettings: ['stability', 'similarity_boost', 'use_speaker_boost'],
  },
};

/**
 * Karakter bazlı ses ayarları.
 * Ses tonunu değiştirmek için bu değerleri güncelleyebilirsiniz.
 */
export const CHARACTER_VOICE_PROFILES = {
  hacivat: {
    label: 'Hacivat',
    envVoiceIdKey: 'HACIVAT_VOICE_ID',
    description: 'Kibar, bilgili, tiyatral, anlaşılır ve kontrollü',
    voiceSettings: {
      stability: 0.65,
      similarity_boost: 0.75,
      style: 0.35,
      speed: 0.95,
      use_speaker_boost: true,
    },
  },
  karagoz: {
    label: 'Karagöz',
    envVoiceIdKey: 'KARAGOZ_VOICE_ID',
    description: 'Enerjik, mizahi, doğal, hafif çatallı ve günlük konuşma tarzında',
    voiceSettings: {
      stability: 0.40,
      similarity_boost: 0.75,
      style: 0.65,
      speed: 1.05,
      use_speaker_boost: true,
    },
  },
};

/**
 * Seçili modelin desteklemediği voice_settings parametrelerini eler.
 * @param {Record<string, unknown>} rawSettings
 * @param {string} modelId
 * @returns {Record<string, unknown>}
 */
export function filterVoiceSettingsForModel(rawSettings, modelId) {
  const capabilities = MODEL_CAPABILITIES[modelId] || MODEL_CAPABILITIES.eleven_multilingual_v2;
  const allowed = new Set(capabilities.supportedSettings);
  const filtered = {};

  for (const [key, value] of Object.entries(rawSettings)) {
    if (allowed.has(key) && value !== undefined) {
      filtered[key] = value;
    }
  }
  return filtered;
}

/**
 * Model bazlı tahmini kredi maliyetini hesaplar.
 * @param {number} characterCount
 * @param {string} modelId
 * @returns {{ estimatedCredits: number, creditsPerChar: number, isEstimate: boolean }}
 */
export function estimateCreditsForModel(characterCount, modelId) {
  const capabilities = MODEL_CAPABILITIES[modelId];
  const creditsPerChar = capabilities ? capabilities.creditsPerChar : 1;
  return {
    estimatedCredits: Math.ceil(characterCount * creditsPerChar),
    creditsPerChar,
    isEstimate: true,
  };
}
