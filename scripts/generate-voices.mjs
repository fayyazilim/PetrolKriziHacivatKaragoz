import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import { parseFile } from 'music-metadata';
import {
  CHARACTER_VOICE_PROFILES,
  ELEVENLABS_CONFIG,
  RETRY_CONFIG,
  SCENARIO_EXPECTATIONS,
  estimateCreditsForModel,
  filterVoiceSettingsForModel,
} from './voice-config.mjs';

/**
 * Hata mesajları veya loglardan gizli anahtarları temizler.
 * @param {string} text
 * @param {string[]} secrets
 * @returns {string}
 */
export function sanitizeSecrets(text, secrets = []) {
  let result = String(text ?? '');
  for (const secret of secrets) {
    if (secret && secret.length >= 4) {
      result = result.split(secret).join('***GIZLI_ANAHTAR***');
    }
  }
  return result;
}

/**
 * Ortam değişkenlerini doğrular ve yapılandırmayı döner.
 * @param {NodeJS.ProcessEnv} env
 */
export function validateEnv(env = process.env) {
  const required = ['ELEVENLABS_API_KEY', 'HACIVAT_VOICE_ID', 'KARAGOZ_VOICE_ID'];
  const missing = required.filter((key) => !env[key] || !String(env[key]).trim());

  const modelId = (env.ELEVENLABS_MODEL_ID && env.ELEVENLABS_MODEL_ID.trim())
    || ELEVENLABS_CONFIG.defaultModelId;

  return {
    valid: missing.length === 0,
    missing,
    apiKey: env.ELEVENLABS_API_KEY ? String(env.ELEVENLABS_API_KEY).trim() : '',
    voiceIds: {
      hacivat: env.HACIVAT_VOICE_ID ? String(env.HACIVAT_VOICE_ID).trim() : '',
      karagoz: env.KARAGOZ_VOICE_ID ? String(env.KARAGOZ_VOICE_ID).trim() : '',
    },
    modelId,
  };
}

/**
 * Metin için SHA-256 hash üretir.
 * @param {string} text
 * @returns {string}
 */
export function computeTextHash(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

/**
 * Ses dosyası yolunun assets/voices/ dizini içinde güvenli bir .mp3 yolu olduğunu doğrular.
 * @param {string} audioPath
 * @param {string} projectRoot
 * @returns {{ valid: boolean, resolvedPath: string | null, normalizedRelative: string | null, error?: string }}
 */
export function validateAudioPath(audioPath, projectRoot) {
  if (typeof audioPath !== 'string' || !audioPath.trim()) {
    return { valid: false, resolvedPath: null, normalizedRelative: null, error: 'Boş ses dosyası yolu.' };
  }

  const trimmed = audioPath.trim();
  if (path.isAbsolute(trimmed)) {
    return {
      valid: false,
      resolvedPath: null,
      normalizedRelative: null,
      error: `Mutlak dosya yoluna izin verilmiyor: ${trimmed}`,
    };
  }

  const voicesRoot = path.resolve(projectRoot, SCENARIO_EXPECTATIONS.voicesDir);
  const resolved = path.resolve(projectRoot, trimmed);
  const relativeToVoices = path.relative(voicesRoot, resolved);

  const isInsideVoices =
    relativeToVoices !== '' &&
    !relativeToVoices.startsWith('..') &&
    !path.isAbsolute(relativeToVoices);

  if (!isInsideVoices) {
    return {
      valid: false,
      resolvedPath: null,
      normalizedRelative: null,
      error: `Güvenlik ihlali: Dosya yolu assets/voices/ dizini dışına çıkamaz (${trimmed}).`,
    };
  }

  if (path.extname(resolved).toLowerCase() !== '.mp3') {
    return {
      valid: false,
      resolvedPath: null,
      normalizedRelative: null,
      error: `Geçersiz dosya uzantısı (yalnızca .mp3 desteklenir): ${trimmed}`,
    };
  }

  const normalizedRelative = path.relative(projectRoot, resolved).replace(/\\/g, '/');
  return { valid: true, resolvedPath: resolved, normalizedRelative };
}

/**
 * Buffer'ın HTML/JSON hata yanıtı değil, geçerli bir MP3 ses verisi olduğunu kontrol eder.
 * @param {Buffer} buffer
 * @returns {{ valid: boolean, reason?: string }}
 */
export function validateMp3Buffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 128) {
    return { valid: false, reason: 'Ses verisi çok küçük veya boş.' };
  }

  const headText = buffer.subarray(0, 64).toString('utf8').trimStart();
  if (
    headText.startsWith('{') ||
    headText.startsWith('[') ||
    headText.startsWith('<') ||
    headText.toLowerCase().startsWith('<!doctype')
  ) {
    return { valid: false, reason: 'API yanıtı ses yerine JSON/HTML hata içeriği döndürdü.' };
  }

  const hasId3 = buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33; // "ID3"
  const hasMpegSync = buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0;

  if (!hasId3 && !hasMpegSync) {
    return { valid: false, reason: 'Geçerli MP3 başlığı (ID3 veya MPEG frame sync) bulunamadı.' };
  }

  return { valid: true };
}

/**
 * Disk üzerindeki bir MP3 dosyasının varlığını ve geçerliliğini kontrol eder.
 * @param {string} filePath
 */
export async function inspectExistingMp3(filePath) {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile() || stat.size < 128) {
      return { exists: true, valid: false, fileSize: stat.size, reason: 'Dosya boş veya bozuk.' };
    }
    const handle = await fs.open(filePath, 'r');
    try {
      const head = Buffer.alloc(Math.min(512, stat.size));
      await handle.read(head, 0, head.length, 0);
      const check = validateMp3Buffer(head.length >= 128 ? head : Buffer.concat([head, Buffer.alloc(128 - head.length)]));
      if (!check.valid) {
        return { exists: true, valid: false, fileSize: stat.size, reason: check.reason };
      }
    } finally {
      await handle.close();
    }
    return { exists: true, valid: true, fileSize: stat.size };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { exists: false, valid: false, fileSize: 0, reason: 'Dosya mevcut değil.' };
    }
    return { exists: false, valid: false, fileSize: 0, reason: err.message };
  }
}

/**
 * MP3 dosyasının süresini saniye cinsinden okur.
 * @param {string} filePath
 * @returns {Promise<number | null>}
 */
export async function getMp3DurationSeconds(filePath) {
  try {
    const metadata = await parseFile(filePath, { duration: true });
    if (typeof metadata.format?.duration === 'number' && Number.isFinite(metadata.format.duration)) {
      return Number(metadata.format.duration.toFixed(3));
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * data/scenes.json dosyasını UTF-8 olarak okur ve şema/sayı doğrulaması yapar.
 * @param {string} projectRoot
 */
export async function loadAndValidateScenes(projectRoot) {
  const scenesFile = path.resolve(projectRoot, SCENARIO_EXPECTATIONS.scenesJsonPath);
  const errors = [];
  const warnings = [];

  let rawContent = '';
  try {
    rawContent = await fs.readFile(scenesFile, 'utf8');
  } catch (err) {
    errors.push(`scenes.json okunamadı (${SCENARIO_EXPECTATIONS.scenesJsonPath}): ${err.message}`);
    return { ok: false, errors, warnings, scenes: [], dialogues: [], stats: buildEmptyStats() };
  }

  if (!rawContent.trim()) {
    errors.push(
      `${SCENARIO_EXPECTATIONS.scenesJsonPath} dosyası boş. Beklenen ${SCENARIO_EXPECTATIONS.expectedSceneCount} sahne ve ${SCENARIO_EXPECTATIONS.expectedDialogueCount} replik bulunamadı.`,
    );
    return { ok: false, errors, warnings, scenes: [], dialogues: [], stats: buildEmptyStats() };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawContent);
  } catch (err) {
    errors.push(`scenes.json geçerli bir JSON değil: ${err.message}`);
    return { ok: false, errors, warnings, scenes: [], dialogues: [], stats: buildEmptyStats() };
  }

  if (!parsed || !Array.isArray(parsed.scenes)) {
    errors.push('scenes.json içinde "scenes" dizisi bulunamadı.');
    return { ok: false, errors, warnings, scenes: [], dialogues: [], stats: buildEmptyStats() };
  }

  const scenes = parsed.scenes;
  const dialogues = [];

  scenes.forEach((scene, sceneIdx) => {
    const sceneId = scene?.id ?? scene?.sceneId ?? `scene_${String(sceneIdx + 1).padStart(2, '0')}`;
    if (!Array.isArray(scene?.dialogues)) {
      errors.push(`Sahne ${sceneId} içinde "dialogues" dizisi eksik.`);
      return;
    }

    scene.dialogues.forEach((dlg, dlgIdx) => {
      const dlgId = dlg?.id ?? `dialogue_${dlgIdx + 1}`;
      const missingFields = [];
      for (const field of ['id', 'character', 'text', 'audio', 'animation']) {
        if (dlg?.[field] === undefined || dlg?.[field] === null || String(dlg[field]).trim() === '') {
          missingFields.push(field);
        }
      }

      if (missingFields.length > 0) {
        errors.push(`Sahne ${sceneId}, replik ${dlgId}: Eksik alanlar -> ${missingFields.join(', ')}`);
        return;
      }

      const characterKey = String(dlg.character).trim().toLowerCase();
      if (!CHARACTER_VOICE_PROFILES[characterKey]) {
        errors.push(
          `Sahne ${sceneId}, replik ${dlgId}: Tanımsız karakter "${dlg.character}". Beklenen: hacivat veya karagoz.`,
        );
        return;
      }

      const pathCheck = validateAudioPath(dlg.audio, projectRoot);
      if (!pathCheck.valid) {
        errors.push(`Sahne ${sceneId}, replik ${dlgId}: ${pathCheck.error}`);
        return;
      }

      const text = String(dlg.text).trim();
      dialogues.push({
        sceneIndex: sceneIdx + 1,
        sceneId,
        dialogueId: String(dlg.id),
        character: characterKey,
        text,
        textLength: text.length,
        textHash: computeTextHash(text),
        audio: pathCheck.normalizedRelative,
        resolvedAudioPath: pathCheck.resolvedPath,
        animation: String(dlg.animation),
      });
    });
  });

  const sceneCountMatch = scenes.length === SCENARIO_EXPECTATIONS.expectedSceneCount;
  const dialogueCountMatch = dialogues.length === SCENARIO_EXPECTATIONS.expectedDialogueCount;

  if (!sceneCountMatch) {
    errors.push(
      `Beklenen sahne sayısı ${SCENARIO_EXPECTATIONS.expectedSceneCount}, ancak ${scenes.length} sahne bulundu.`,
    );
  }
  if (!dialogueCountMatch) {
    errors.push(
      `Beklenen replik sayısı ${SCENARIO_EXPECTATIONS.expectedDialogueCount}, ancak ${dialogues.length} geçerli replik bulundu.`,
    );
  }

  const hacivatCount = dialogues.filter((d) => d.character === 'hacivat').length;
  const karagozCount = dialogues.filter((d) => d.character === 'karagoz').length;
  const totalCharacters = dialogues.reduce((acc, d) => acc + d.textLength, 0);

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    scenes,
    dialogues,
    stats: {
      sceneCount: scenes.length,
      dialogueCount: dialogues.length,
      hacivatCount,
      karagozCount,
      totalCharacters,
    },
  };
}

function buildEmptyStats() {
  return {
    sceneCount: 0,
    dialogueCount: 0,
    hacivatCount: 0,
    karagozCount: 0,
    totalCharacters: 0,
  };
}

/**
 * Mevcut manifest dosyasını okur.
 * @param {string} projectRoot
 */
export async function loadManifest(projectRoot) {
  const manifestFile = path.resolve(projectRoot, SCENARIO_EXPECTATIONS.manifestPath);
  try {
    const content = await fs.readFile(manifestFile, 'utf8');
    const parsed = JSON.parse(content);
    if (parsed && Array.isArray(parsed.items)) {
      return parsed;
    }
  } catch {
    // Manifest yoksa boş şablonla başla
  }
  return { generatedAt: null, modelId: null, items: [] };
}

/**
 * Manifest ve dosya durumlarını karşılaştırarak her replik için güncel durumu belirler.
 */
export async function analyzeDialogueStates(dialogues, envConfig, existingManifest) {
  const manifestMap = new Map();
  for (const item of existingManifest.items || []) {
    manifestMap.set(`${item.sceneId}::${item.dialogueId}`, item);
  }

  const analyzed = [];
  for (const dlg of dialogues) {
    const profile = CHARACTER_VOICE_PROFILES[dlg.character];
    const voiceId = envConfig.voiceIds[dlg.character] || '';
    const filteredSettings = filterVoiceSettingsForModel(profile.voiceSettings, envConfig.modelId);
    const fileInfo = await inspectExistingMp3(dlg.resolvedAudioPath);
    const prev = manifestMap.get(`${dlg.sceneId}::${dlg.dialogueId}`);

    let status = 'missing';
    let reason = 'Ses dosyası henüz oluşturulmamış.';

    if (fileInfo.exists && !fileInfo.valid) {
      status = 'invalid';
      reason = fileInfo.reason || 'Ses dosyası bozuk.';
    } else if (fileInfo.exists && fileInfo.valid) {
      if (prev) {
        const hashChanged = prev.textHash !== dlg.textHash;
        const voiceChanged = Boolean(voiceId && prev.voiceId && prev.voiceId !== voiceId);
        const modelChanged = Boolean(prev.model && prev.model !== envConfig.modelId);
        const settingsChanged =
          prev.voiceSettings &&
          JSON.stringify(prev.voiceSettings) !== JSON.stringify(filteredSettings);

        if (hashChanged || voiceChanged || modelChanged || settingsChanged) {
          status = 'outdated';
          reason = hashChanged
            ? 'Replik metni değişmiş.'
            : 'Ses ayarları, Voice ID veya model değişmiş.';
        } else if (prev.generationStatus === 'failed') {
          status = 'failed';
          reason = 'Önceki üretim başarısız olarak işaretlenmiş.';
        } else {
          status = 'ready';
          reason = 'Güncel ve geçerli MP3 mevcut.';
        }
      } else {
        status = 'ready';
        reason = 'Geçerli MP3 mevcut (manifest kaydı oluşturulacak).';
      }
    } else if (prev && prev.generationStatus === 'failed') {
      status = 'failed';
      reason = 'Önceki deneme başarısız olmuş ve dosya yok.';
    }

    analyzed.push({
      ...dlg,
      voiceId,
      voiceSettings: filteredSettings,
      modelId: envConfig.modelId,
      fileExists: fileInfo.exists,
      fileValid: fileInfo.valid,
      fileSize: fileInfo.fileSize,
      status,
      reason,
      previousManifest: prev || null,
    });
  }

  return analyzed;
}

/**
 * Retry-After başlığını milisaniyeye çevirir.
 * @param {string | null} headerValue
 * @returns {number | null}
 */
export function parseRetryAfterMs(headerValue) {
  if (!headerValue) return null;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, RETRY_CONFIG.maxDelayMs);
  }
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    return Math.min(Math.max(0, dateMs - Date.now()), RETRY_CONFIG.maxDelayMs);
  }
  return null;
}

/**
 * ElevenLabs hata yanıtını sınıflandırır.
 */
export function classifyHttpError(status, bodyText) {
  const lower = String(bodyText || '').toLowerCase();

  if (status === 401) {
    if (lower.includes('quota') || lower.includes('credit')) {
      return { code: 'INSUFFICIENT_CREDITS', retryable: false, message: 'Yetersiz kredi veya kota aşımı (HTTP 401).' };
    }
    return { code: 'INVALID_API_KEY', retryable: false, message: 'Geçersiz ElevenLabs API anahtarı (HTTP 401).' };
  }
  if (status === 402) {
    return { code: 'INSUFFICIENT_CREDITS', retryable: false, message: 'Yetersiz kredi / ödeme gerekli (HTTP 402).' };
  }
  if (status === 403) {
    return { code: 'PERMISSION_DENIED', retryable: false, message: 'API erişim izni reddedildi (HTTP 403).' };
  }
  if (status === 404 || (status === 422 && lower.includes('voice'))) {
    return { code: 'INVALID_VOICE_ID', retryable: false, message: `Geçersiz Voice ID veya bulunamayan kaynak (HTTP ${status}).` };
  }
  if (status === 429) {
    if (lower.includes('quota_exceeded') || lower.includes('insufficient')) {
      return { code: 'QUOTA_EXCEEDED', retryable: false, message: 'ElevenLabs aylık kota/kredi limiti doldu (HTTP 429).' };
    }
    return { code: 'RATE_LIMITED', retryable: true, message: 'Rate limit aşıldı, beklenip tekrar denenecek (HTTP 429).' };
  }
  if (RETRY_CONFIG.retryableStatusCodes.has(status)) {
    return { code: 'SERVER_ERROR', retryable: true, message: `ElevenLabs sunucu hatası (HTTP ${status}).` };
  }
  return { code: 'API_ERROR', retryable: false, message: `ElevenLabs API hatası (HTTP ${status}).` };
}

/**
 * Tek bir replik için ElevenLabs API çağrısı yapar, geçici dosyaya yazar, doğrular ve taşır.
 */
export async function synthesizeDialogue({
  dialogue,
  apiKey,
  fetchImpl = globalThis.fetch,
  sleepImpl = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  maxRetries = RETRY_CONFIG.maxRetries,
}) {
  const url = `${ELEVENLABS_CONFIG.baseUrl}/${encodeURIComponent(dialogue.voiceId)}?output_format=${ELEVENLABS_CONFIG.outputFormat}`;
  const payload = {
    text: dialogue.text,
    model_id: dialogue.modelId,
    voice_settings: dialogue.voiceSettings,
  };

  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ELEVENLABS_CONFIG.requestTimeoutMs);

    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        const classified = classifyHttpError(response.status, errBody);
        const error = new Error(sanitizeSecrets(classified.message, [apiKey]));
        error.code = classified.code;
        error.retryable = classified.retryable;

        if (classified.retryable && attempt < maxRetries) {
          const retryAfterHeader = response.headers?.get?.('retry-after') ?? null;
          const retryAfterMs = parseRetryAfterMs(retryAfterHeader);
          const backoffMs = Math.min(
            RETRY_CONFIG.baseDelayMs * 2 ** attempt,
            RETRY_CONFIG.maxDelayMs,
          );
          await sleepImpl(retryAfterMs ?? backoffMs);
          lastError = error;
          continue;
        }
        throw error;
      }

      const contentType = (response.headers?.get?.('content-type') || '').toLowerCase();
      if (contentType.includes('application/json') || contentType.includes('text/html')) {
        const error = new Error(`Beklenmeyen yanıt Content-Type: ${contentType}`);
        error.code = 'INVALID_RESPONSE_TYPE';
        error.retryable = false;
        throw error;
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const bufferCheck = validateMp3Buffer(buffer);
      if (!bufferCheck.valid) {
        const error = new Error(bufferCheck.reason);
        error.code = 'CORRUPT_AUDIO';
        error.retryable = false;
        throw error;
      }

      const dir = path.dirname(dialogue.resolvedAudioPath);
      await fs.mkdir(dir, { recursive: true });
      const tempPath = `${dialogue.resolvedAudioPath}.tmp.${process.pid}`;

      try {
        await fs.writeFile(tempPath, buffer);
        await fs.rename(tempPath, dialogue.resolvedAudioPath);
      } catch (ioErr) {
        await fs.unlink(tempPath).catch(() => {});
        throw ioErr;
      }

      const durationSeconds = await getMp3DurationSeconds(dialogue.resolvedAudioPath);
      return {
        success: true,
        fileSize: buffer.length,
        durationSeconds,
      };
    } catch (err) {
      clearTimeout(timer);
      const isNetworkOrTimeout =
        err?.name === 'AbortError' ||
        err?.code === 'ECONNRESET' ||
        err?.code === 'ENOTFOUND' ||
        err?.code === 'ETIMEDOUT' ||
        err?.message?.toLowerCase?.().includes('fetch failed');

      if ((err?.retryable || isNetworkOrTimeout) && attempt < maxRetries) {
        const backoffMs = Math.min(
          RETRY_CONFIG.baseDelayMs * 2 ** attempt,
          RETRY_CONFIG.maxDelayMs,
        );
        await sleepImpl(backoffMs);
        lastError = err;
        continue;
      }

      const wrapped = new Error(sanitizeSecrets(err?.message || 'Bilinmeyen hata', [apiKey]));
      wrapped.code = err?.code || (isNetworkOrTimeout ? 'NETWORK_ERROR' : 'UNKNOWN_ERROR');
      wrapped.fatal = ['INVALID_API_KEY', 'PERMISSION_DENIED', 'INSUFFICIENT_CREDITS', 'QUOTA_EXCEEDED'].includes(
        wrapped.code,
      );
      throw wrapped;
    }
  }

  throw lastError || new Error('Ses üretimi başarısız oldu.');
}

/**
 * Test modu için ilk Hacivat ve ilk Karagöz repliğini seçer.
 */
export function selectTestDialogues(analyzedDialogues) {
  const firstHacivat = analyzedDialogues.find((d) => d.character === 'hacivat');
  const firstKaragoz = analyzedDialogues.find((d) => d.character === 'karagoz');
  return [firstHacivat, firstKaragoz].filter(Boolean);
}

/**
 * Manifest ve rapor dosyalarını diske yazar.
 */
export async function writeManifestAndReport(projectRoot, analyzedDialogues, summary, modelId) {
  const manifestItems = [];
  for (const item of analyzedDialogues) {
    let durationSeconds = item.previousManifest?.durationSeconds ?? null;
    let fileSize = item.fileSize ?? 0;

    if (item.status === 'ready' || item.status === 'generated') {
      const info = await inspectExistingMp3(item.resolvedAudioPath);
      if (info.valid) {
        fileSize = info.fileSize;
        if (durationSeconds === null) {
          durationSeconds = await getMp3DurationSeconds(item.resolvedAudioPath);
        }
      }
    }

    manifestItems.push({
      sceneId: item.sceneId,
      dialogueId: item.dialogueId,
      character: item.character,
      audioPath: item.audio,
      durationSeconds,
      fileSize,
      textHash: item.textHash,
      voiceId: item.voiceId,
      model: modelId,
      voiceSettings: item.voiceSettings,
      generationStatus: item.status === 'ready' ? 'generated' : item.status,
      updatedAt: new Date().toISOString(),
    });
  }

  const manifestPath = path.resolve(projectRoot, SCENARIO_EXPECTATIONS.manifestPath);
  await fs.mkdir(path.dirname(manifestPath), { recursive: true });
  await fs.writeFile(
    manifestPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        modelId,
        totalItems: manifestItems.length,
        items: manifestItems,
      },
      null,
      2,
    ),
    'utf8',
  );

  const reportPath = path.resolve(projectRoot, SCENARIO_EXPECTATIONS.reportPath);
  await fs.writeFile(
    reportPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        ...summary,
      },
      null,
      2,
    ),
    'utf8',
  );
}

function parseCliArgs(argv) {
  const flags = new Set();
  let budget = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--budget' && argv[i + 1] !== undefined) {
      const parsed = Number(argv[i + 1]);
      if (Number.isFinite(parsed) && parsed >= 0) {
        budget = parsed;
      }
      i += 1;
    } else if (arg.startsWith('--')) {
      flags.add(arg);
    }
  }

  let mode = 'check';
  if (flags.has('--test')) mode = 'test';
  else if (flags.has('--generate')) mode = 'generate';
  else if (flags.has('--status')) mode = 'status';
  else if (flags.has('--retry')) mode = 'retry';
  else if (flags.has('--manifest')) mode = 'manifest';
  else if (flags.has('--check')) mode = 'check';

  return {
    mode,
    yes: flags.has('--yes'),
    forceOutdated: flags.has('--force-outdated'),
    budget,
  };
}

function printSummaryHeader(mode, envCheck, scenario, analyzed, modelId) {
  const missing = analyzed.filter((d) => d.status === 'missing');
  const invalid = analyzed.filter((d) => d.status === 'invalid');
  const outdated = analyzed.filter((d) => d.status === 'outdated');
  const failed = analyzed.filter((d) => d.status === 'failed');
  const ready = analyzed.filter((d) => d.status === 'ready');

  const pendingChars = [...missing, ...invalid, ...failed].reduce((s, d) => s + d.textLength, 0);
  const creditInfo = estimateCreditsForModel(pendingChars, modelId);

  console.log('\n=== Hacivat ve Karagöz – ElevenLabs Seslendirme Sistemi ===');
  console.log(`Çalışma Modu          : ${mode}`);
  console.log(`Model                 : ${modelId}`);
  console.log(`Ortam Değişkenleri    : ${envCheck.valid ? 'Tamam' : `Eksik (${envCheck.missing.join(', ')})`}`);
  console.log(`Sahne Sayısı          : ${scenario.stats.sceneCount} (Beklenen: ${SCENARIO_EXPECTATIONS.expectedSceneCount})`);
  console.log(`Replik Sayısı         : ${scenario.stats.dialogueCount} (Beklenen: ${SCENARIO_EXPECTATIONS.expectedDialogueCount})`);
  console.log(`Hacivat / Karagöz     : ${scenario.stats.hacivatCount} / ${scenario.stats.karagozCount}`);
  console.log(`Toplam Metin Karakter : ${scenario.stats.totalCharacters}`);
  console.log(`Mevcut Geçerli Dosya  : ${ready.length}`);
  console.log(`Eksik Dosya           : ${missing.length}`);
  console.log(`Geçersiz/Bozuk Dosya  : ${invalid.length}`);
  console.log(`Güncelliğini Yitirmiş : ${outdated.length}`);
  console.log(`Başarısız Kayıt       : ${failed.length}`);
  console.log(
    `Tahmini Kredi İhtiyacı: ~${creditInfo.estimatedCredits} kredi (Tahmini: ${creditInfo.creditsPerChar} kredi/karakter, ${pendingChars} eksik karakter)`,
  );

  if (scenario.errors.length > 0) {
    console.log('\n[DOĞRULAMA HATALARI]');
    for (const err of scenario.errors) {
      console.log(`  - ${err}`);
    }
  }

  return { missing, invalid, outdated, failed, ready, creditInfo, pendingChars };
}

async function askUserConfirmation(questionText) {
  const rl = readline.createInterface({ input, output });
  try {
    const answer = await rl.question(questionText);
    return ['e', 'evet', 'y', 'yes'].includes(answer.trim().toLowerCase());
  } finally {
    rl.close();
  }
}

async function askRemainingBudgetIfNeeded(currentBudget) {
  if (currentBudget !== null) return currentBudget;
  const rl = readline.createInterface({ input, output });
  try {
    const answer = await rl.question(
      'ElevenLabs panelindeki kalan kredi miktarını girin (sınırsız için Enter): ',
    );
    const trimmed = answer.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  } finally {
    rl.close();
  }
}

export async function runCli(argv = process.argv.slice(2), projectRoot = process.cwd()) {
  dotenv.config({ path: path.resolve(projectRoot, '.env') });
  const options = parseCliArgs(argv);
  const envCheck = validateEnv(process.env);
  const scenario = await loadAndValidateScenes(projectRoot);
  const existingManifest = await loadManifest(projectRoot);
  const analyzed = await analyzeDialogueStates(scenario.dialogues, envCheck, existingManifest);

  const summary = printSummaryHeader(options.mode, envCheck, scenario, analyzed, envCheck.modelId);

  if (options.mode === 'check' || options.mode === 'status') {
    if (options.mode === 'status' && analyzed.length > 0) {
      console.log('\n[DOSYA DURUMLARI]');
      for (const item of analyzed) {
        console.log(`  [${item.status.toUpperCase()}] ${item.audio} - ${item.reason}`);
      }
    }
    await writeManifestAndReport(
      projectRoot,
      analyzed,
      {
        mode: options.mode,
        envValid: envCheck.valid,
        scenarioValid: scenario.ok,
        stats: scenario.stats,
        estimatedCredits: summary.creditInfo.estimatedCredits,
        isCreditEstimate: true,
        errors: scenario.errors,
      },
      envCheck.modelId,
    );
    return scenario.ok && envCheck.valid ? 0 : 1;
  }

  if (options.mode === 'manifest') {
    await writeManifestAndReport(
      projectRoot,
      analyzed,
      {
        mode: 'manifest',
        scenarioValid: scenario.ok,
        stats: scenario.stats,
      },
      envCheck.modelId,
    );
    console.log('\nManifest ve rapor dosyası API çağrısı yapılmadan güncellendi.');
    return scenario.ok ? 0 : 1;
  }

  // API çağrısı gerektiren modlar: test, generate, retry
  if (!envCheck.valid) {
    console.error(`\n[DURDURULDU] Eksik ortam değişkenleri: ${envCheck.missing.join(', ')}`);
    return 1;
  }

  if (!scenario.ok) {
    console.error('\n[DURDURULDU] Senaryo doğrulama hataları nedeniyle ses üretimi başlatılmadı.');
    return 1;
  }

  let targets = [];
  if (options.mode === 'test') {
    targets = selectTestDialogues(analyzed).filter((d) => d.status !== 'ready');
    if (targets.length === 0) {
      console.log('\nTest modundaki ilk Hacivat ve ilk Karagöz replikleri zaten mevcut ve geçerli.');
      return 0;
    }
  } else if (options.mode === 'retry') {
    targets = analyzed.filter((d) => ['missing', 'invalid', 'failed'].includes(d.status));
  } else if (options.mode === 'generate') {
    targets = analyzed.filter((d) => {
      if (['missing', 'invalid', 'failed'].includes(d.status)) return true;
      if (d.status === 'outdated' && options.forceOutdated) return true;
      return false;
    });
  }

  if (targets.length === 0) {
    console.log('\nÜretilecek eksik veya hatalı ses dosyası bulunmuyor.');
    return 0;
  }

  const targetChars = targets.reduce((s, d) => s + d.textLength, 0);
  const targetCredits = estimateCreditsForModel(targetChars, envCheck.modelId);
  console.log(
    `\nİşlenecek replik sayısı: ${targets.length} | Tahmini kredi tüketimi: ~${targetCredits.estimatedCredits} kredi`,
  );

  const budget = options.yes ? options.budget : await askRemainingBudgetIfNeeded(options.budget);
  if (budget !== null && targetCredits.estimatedCredits > budget) {
    console.error(
      `\n[DURDURULDU] Tahmini kredi (${targetCredits.estimatedCredits}) belirlenen bütçeyi (${budget}) aşıyor.`,
    );
    return 1;
  }

  if (!options.yes) {
    const confirmed = await askUserConfirmation(
      `${targets.length} replik için ElevenLabs API üzerinden ses üretimi başlatılsın mı? (E/h): `,
    );
    if (!confirmed) {
      console.log('İşlem kullanıcı tarafından iptal edildi.');
      return 0;
    }
  }

  let completed = 0;
  let failedCount = 0;
  const skippedCount = analyzed.length - targets.length;
  let usedEstimatedCredits = 0;

  for (let i = 0; i < targets.length; i += 1) {
    const item = targets[i];
    const percent = Math.round(((i + 1) / targets.length) * 100);
    console.log(
      `\n[${percent}%] Sahne: ${item.sceneId} | Replik: ${item.dialogueId} | Karakter: ${item.character.toUpperCase()} | Dosya: ${item.audio}`,
    );

    try {
      const res = await synthesizeDialogue({
        dialogue: item,
        apiKey: envCheck.apiKey,
      });
      item.status = 'generated';
      item.fileSize = res.fileSize;
      completed += 1;
      usedEstimatedCredits += estimateCreditsForModel(item.textLength, envCheck.modelId).estimatedCredits;
      console.log(
        `  -> Başarılı (${res.fileSize} byte, ${res.durationSeconds ?? '?'} sn) | Tamamlanan: ${completed}/${targets.length} | Kalan: ${targets.length - i - 1} | Atlanan: ${skippedCount} | Başarısız: ${failedCount} | Tahmini kredi: ~${usedEstimatedCredits}`,
      );
    } catch (err) {
      item.status = 'failed';
      failedCount += 1;
      console.error(`  -> HATA: ${err.message}`);
      if (err.fatal) {
        console.error('\n[DURDURULDU] Kritik API/yetki/kredi hatası nedeniyle toplu üretim durduruldu.');
        break;
      }
    }
  }

  await writeManifestAndReport(
    projectRoot,
    analyzed,
    {
      mode: options.mode,
      completed,
      failed: failedCount,
      skipped: skippedCount,
      estimatedCreditsUsed: usedEstimatedCredits,
      isCreditEstimate: true,
    },
    envCheck.modelId,
  );

  return failedCount === 0 ? 0 : 1;
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  runCli().then((code) => {
    process.exitCode = code;
  });
}
