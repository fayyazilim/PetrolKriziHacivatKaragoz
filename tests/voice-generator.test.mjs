import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  analyzeDialogueStates,
  classifyHttpError,
  computeTextHash,
  loadAndValidateScenes,
  sanitizeSecrets,
  selectTestDialogues,
  synthesizeDialogue,
  validateAudioPath,
  validateEnv,
  validateMp3Buffer,
} from '../scripts/generate-voices.mjs';
import {
  CHARACTER_VOICE_PROFILES,
  estimateCreditsForModel,
  filterVoiceSettingsForModel,
} from '../scripts/voice-config.mjs';

function createFakeMp3Buffer(size = 512) {
  const buf = Buffer.alloc(size, 0xaa);
  // ID3v2 header
  buf[0] = 0x49;
  buf[1] = 0x44;
  buf[2] = 0x33;
  return buf;
}

function buildValid10x60Scenario() {
  const scenes = [];
  for (let s = 1; s <= 10; s += 1) {
    const dialogues = [];
    for (let d = 1; d <= 6; d += 1) {
      const character = d % 2 === 1 ? 'hacivat' : 'karagoz';
      const sPad = String(s).padStart(2, '0');
      const dPad = String(d).padStart(3, '0');
      dialogues.push({
        id: `s${sPad}_d${dPad}`,
        character,
        text: `Sahne ${s} replik ${d}: Petrol krizi ve küresel ekonomi üzerine Türkçe örnek metin (ğüşiöç).`,
        audio: `assets/voices/scene${sPad}_${dPad}_${character}.mp3`,
        animation: character === 'hacivat' ? 'talk_calm' : 'talk_energetic',
      });
    }
    scenes.push({ id: `scene_${String(s).padStart(2, '0')}`, dialogues });
  }
  return { scenes };
}

test('validateEnv eksik ve geçerli ortam değişkenlerini doğru kontrol eder', () => {
  const missing = validateEnv({});
  assert.equal(missing.valid, false);
  assert.deepEqual(missing.missing, ['ELEVENLABS_API_KEY', 'HACIVAT_VOICE_ID', 'KARAGOZ_VOICE_ID']);

  const ok = validateEnv({
    ELEVENLABS_API_KEY: 'sk_test_123456',
    HACIVAT_VOICE_ID: 'voice_hacivat',
    KARAGOZ_VOICE_ID: 'voice_karagoz',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.modelId, 'eleven_multilingual_v2');
});

test('filterVoiceSettingsForModel modelin desteklemediği parametreleri eler', () => {
  const raw = CHARACTER_VOICE_PROFILES.hacivat.voiceSettings;
  const v2 = filterVoiceSettingsForModel(raw, 'eleven_multilingual_v2');
  assert.equal(v2.style, 0.35);
  assert.equal(v2.speed, 0.95);

  const flash = filterVoiceSettingsForModel(raw, 'eleven_flash_v2_5');
  assert.equal('style' in flash, false);
  assert.equal(flash.stability, 0.65);
});

test('validateAudioPath assets/voices dışına çıkan ve .mp3 olmayan yolları engeller', () => {
  const root = path.resolve('C:/proj');
  const valid = validateAudioPath('assets/voices/scene01_001_hacivat.mp3', root);
  assert.equal(valid.valid, true);
  assert.equal(valid.normalizedRelative, 'assets/voices/scene01_001_hacivat.mp3');

  const traversal = validateAudioPath('assets/voices/../../secret.mp3', root);
  assert.equal(traversal.valid, false);

  const wrongDir = validateAudioPath('assets/music/theme.mp3', root);
  assert.equal(wrongDir.valid, false);

  const wrongExt = validateAudioPath('assets/voices/test.wav', root);
  assert.equal(wrongExt.valid, false);
});

test('validateMp3Buffer JSON/HTML hata yanıtlarını reddeder, MP3 başlığını kabul eder', () => {
  assert.equal(validateMp3Buffer(Buffer.from('{"detail":"error"}'.repeat(10))).valid, false);
  assert.equal(validateMp3Buffer(Buffer.from('<html><body>502</body></html>'.repeat(10))).valid, false);
  assert.equal(validateMp3Buffer(createFakeMp3Buffer()).valid, true);
});

test('estimateCreditsForModel tahmini kredi hesabını doğru yapar', () => {
  const est = estimateCreditsForModel(1250, 'eleven_multilingual_v2');
  assert.equal(est.estimatedCredits, 1250);
  assert.equal(est.isEstimate, true);
});

test('loadAndValidateScenes 10 sahne ve 60 replik doğrulamasını uygular', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'petrol-scenes-'));
  try {
    await fs.mkdir(path.join(tmpDir, 'data'), { recursive: true });
    await fs.writeFile(path.join(tmpDir, 'data', 'scenes.json'), '', 'utf8');
    const emptyRes = await loadAndValidateScenes(tmpDir);
    assert.equal(emptyRes.ok, false);

    const validData = buildValid10x60Scenario();
    await fs.writeFile(path.join(tmpDir, 'data', 'scenes.json'), JSON.stringify(validData), 'utf8');
    const okRes = await loadAndValidateScenes(tmpDir);
    assert.equal(okRes.ok, true);
    assert.equal(okRes.stats.sceneCount, 10);
    assert.equal(okRes.stats.dialogueCount, 60);
    assert.equal(okRes.stats.hacivatCount, 30);
    assert.equal(okRes.stats.karagozCount, 30);

    const testPair = selectTestDialogues(okRes.dialogues);
    assert.equal(testPair.length, 2);
    assert.equal(testPair[0].character, 'hacivat');
    assert.equal(testPair[1].character, 'karagoz');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('synthesizeDialogue mock API ile MP3 üretir, retry yapar ve hataları güvenle yönetir', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'petrol-tts-'));
  try {
    const targetPath = path.join(tmpDir, 'assets', 'voices', 'scene01_001_hacivat.mp3');
    const dialogue = {
      sceneId: 'scene_01',
      dialogueId: 's01_d001',
      character: 'hacivat',
      text: 'Merhaba Karagözüm!',
      textLength: 18,
      textHash: computeTextHash('Merhaba Karagözüm!'),
      audio: 'assets/voices/scene01_001_hacivat.mp3',
      resolvedAudioPath: targetPath,
      voiceId: 'voice_hacivat',
      modelId: 'eleven_multilingual_v2',
      voiceSettings: CHARACTER_VOICE_PROFILES.hacivat.voiceSettings,
    };

    // 1. Deneme: 429 Retry-After: 0, 2. Deneme: Başarılı MP3
    let calls = 0;
    const mockFetchRetrySuccess = async (_url, init) => {
      calls += 1;
      const body = JSON.parse(init.body);
      assert.equal(body.text, 'Merhaba Karagözüm!');
      assert.equal(init.headers['xi-api-key'], 'sk_secret_key_999');

      if (calls === 1) {
        return {
          ok: false,
          status: 429,
          headers: new Map([['retry-after', '0']]),
          text: async () => '{"detail":"rate_limit"}',
        };
      }
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'audio/mpeg']]),
        arrayBuffer: async () => createFakeMp3Buffer(512),
      };
    };

    const result = await synthesizeDialogue({
      dialogue,
      apiKey: 'sk_secret_key_999',
      fetchImpl: mockFetchRetrySuccess,
      sleepImpl: async () => {},
    });

    assert.equal(result.success, true);
    assert.equal(calls, 2);
    const saved = await fs.readFile(targetPath);
    assert.equal(saved.length, 512);

    // 401 Hatası: Retry yapmadan durmalı ve gizli anahtarı sızdırmamalı
    await assert.rejects(
      () =>
        synthesizeDialogue({
          dialogue,
          apiKey: 'sk_secret_key_999',
          fetchImpl: async () => ({
            ok: false,
            status: 401,
            headers: new Map(),
            text: async () => 'Invalid key sk_secret_key_999',
          }),
          sleepImpl: async () => {},
        }),
      (err) => err.code === 'INVALID_API_KEY' && err.fatal === true,
    );

    assert.equal(sanitizeSecrets('Hata: sk_secret_key_999', ['sk_secret_key_999']).includes('sk_secret_key_999'), false);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('analyzeDialogueStates mevcut, eksik, bozuk ve güncelliğini yitirmiş dosyaları ayırt eder', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'petrol-resume-'));
  try {
    const voicesDir = path.join(tmpDir, 'assets', 'voices');
    await fs.mkdir(voicesDir, { recursive: true });

    const readyPath = path.join(voicesDir, 'ready.mp3');
    const outdatedPath = path.join(voicesDir, 'outdated.mp3');
    const corruptPath = path.join(voicesDir, 'corrupt.mp3');

    await fs.writeFile(readyPath, createFakeMp3Buffer(256));
    await fs.writeFile(outdatedPath, createFakeMp3Buffer(256));
    await fs.writeFile(corruptPath, Buffer.from('{"error":"not mp3"}'.repeat(10)));

    const dialogues = [
      {
        sceneId: 'scene_01',
        dialogueId: 'd1',
        character: 'hacivat',
        text: 'Aynı metin',
        textLength: 10,
        textHash: computeTextHash('Aynı metin'),
        audio: 'assets/voices/ready.mp3',
        resolvedAudioPath: readyPath,
      },
      {
        sceneId: 'scene_01',
        dialogueId: 'd2',
        character: 'karagoz',
        text: 'Yeni metin',
        textLength: 10,
        textHash: computeTextHash('Yeni metin'),
        audio: 'assets/voices/outdated.mp3',
        resolvedAudioPath: outdatedPath,
      },
      {
        sceneId: 'scene_01',
        dialogueId: 'd3',
        character: 'hacivat',
        text: 'Bozuk',
        textLength: 5,
        textHash: computeTextHash('Bozuk'),
        audio: 'assets/voices/corrupt.mp3',
        resolvedAudioPath: corruptPath,
      },
      {
        sceneId: 'scene_01',
        dialogueId: 'd4',
        character: 'karagoz',
        text: 'Eksik',
        textLength: 5,
        textHash: computeTextHash('Eksik'),
        audio: 'assets/voices/missing.mp3',
        resolvedAudioPath: path.join(voicesDir, 'missing.mp3'),
      },
    ];

    const envConfig = {
      voiceIds: { hacivat: 'v_h', karagoz: 'v_k' },
      modelId: 'eleven_multilingual_v2',
    };

    const existingManifest = {
      items: [
        {
          sceneId: 'scene_01',
          dialogueId: 'd1',
          textHash: computeTextHash('Aynı metin'),
          voiceId: 'v_h',
          model: 'eleven_multilingual_v2',
          voiceSettings: CHARACTER_VOICE_PROFILES.hacivat.voiceSettings,
          generationStatus: 'generated',
        },
        {
          sceneId: 'scene_01',
          dialogueId: 'd2',
          textHash: computeTextHash('Eski metin'),
          voiceId: 'v_k',
          model: 'eleven_multilingual_v2',
          voiceSettings: CHARACTER_VOICE_PROFILES.karagoz.voiceSettings,
          generationStatus: 'generated',
        },
      ],
    };

    const states = await analyzeDialogueStates(dialogues, envConfig, existingManifest);
    assert.deepEqual(
      states.map((s) => s.status),
      ['ready', 'outdated', 'invalid', 'missing'],
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('classifyHttpError kota ve kredi hatalarını doğru sınıflandırır', () => {
  assert.equal(classifyHttpError(402, '').code, 'INSUFFICIENT_CREDITS');
  assert.equal(classifyHttpError(429, '{"detail":{"status":"quota_exceeded"}}').code, 'QUOTA_EXCEEDED');
  assert.equal(classifyHttpError(429, '{"detail":"too many requests"}').retryable, true);
});
