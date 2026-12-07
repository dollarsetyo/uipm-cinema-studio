import {
  AssembledFilm,
  CharacterProfile,
  ContinuityFinding,
  RenderedVideoClip,
  SpecialModeImageModelId,
  SpecialModeVideoQuality,
  VideoApiErrorInfo,
  VideoApiStatusResponse,
  VideoGenerationJob,
  VideoProviderId,
} from '../types/studio';

export interface ReferenceImagePayload {
  label: string;
  role: 'storyboard' | 'character' | 'plate' | 'previous_frame';
  pathOrDataUrl: string;
}

export interface GenerateVideoRequest {
  provider?: VideoProviderId;
  model?: string;
  projectId: string;
  sceneId: string;
  shotCode: string;
  engine: string;
  prompt: string;
  negativePrompt?: string;
  aspectRatio: string;
  durationSec: number;
  resolution: '480p' | '720p' | '1080p' | '4k';
  frameRate?: number;
  generationMode?: 'text2video' | 'image2video' | 'multimodal';
  sound?: 'on' | 'off';
  firstFrameImage?: string | null;
  referenceImages: ReferenceImagePayload[];
  characterIds?: string[];
  previousClipId?: string | null;
  continuitySummary?: string;
}

export interface VideoCostEstimateResponse {
  ok: boolean;
  provider?: VideoProviderId;
  model: string;
  modelLabel: string;
  isFallback: boolean;
  resolution: string;
  durationSec: number;
  ratePerSecUsd: number;
  estimatedCostUsd: number;
  ratePerSecIdr?: number | null;
  estimatedCostIdr?: number | null;
  balanceIdr?: number | null;
  estimatedUnits?: number | null;
  supportsNativeAudio?: boolean;
  audioEnabled?: boolean;
  maxAllowedBalanceUsd: number | null;
  availableBalanceUsd: number | null;
  liveBalanceUsd: number | null;
  withinBudget: boolean;
  reason?: string;
}

export class VideoApiRequestError extends Error {
  info: VideoApiErrorInfo;
  status: number;
  rawResponseBody: unknown;

  constructor(status: number, info: VideoApiErrorInfo, rawResponseBody?: unknown) {
    super(info.message);
    this.status = status;
    this.info = info;
    this.rawResponseBody = rawResponseBody ?? { error: info };
  }
}

function isHtmlResponse(contentType: string, rawText: string): boolean {
  const ct = contentType.toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml+xml')) {
    return true;
  }
  const trimmed = rawText.trimStart();
  return /^<!doctype\b/i.test(trimmed) || /^<html[\s>]/i.test(trimmed);
}

function summarizeHtmlText(rawHtml: string): string {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(rawHtml);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
  const stripped = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const preview = stripped.slice(0, 200);
  if (title && preview && !preview.toLowerCase().includes(title.toLowerCase())) {
    return `${title} — ${preview}`;
  }
  return title || preview || 'HTML document returned instead of JSON';
}

async function readSafeJsonResponse<T>(
  res: Response,
  endpoint: string,
  options?: { allowErrorPayload?: boolean }
): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').trim();
  const rawText = await res.text();

  if (isHtmlResponse(contentType, rawText)) {
    const htmlSummary = summarizeHtmlText(rawText);
    const diagnosticPayload = {
      endpoint,
      httpStatus: res.status,
      contentType: contentType || 'text/html',
      htmlSummary,
    };
    throw new VideoApiRequestError(
      res.status,
      {
        code: 'HTML_RESPONSE_RECEIVED',
        httpStatus: res.status,
        message: `Backend endpoint ${endpoint} returned an HTML page instead of JSON (HTTP ${res.status}, Content-Type: ${
          contentType || 'text/html'
        }): ${htmlSummary}`,
        actionRequired:
          'Ensure the Express backend server is running and serving /api/* JSON routes cleanly (not falling back to index.html or an HTML gateway error page).',
        rawError: htmlSummary,
      },
      diagnosticPayload
    );
  }

  let data: unknown = null;
  if (rawText.trim()) {
    try {
      data = JSON.parse(rawText) as unknown;
    } catch {
      const snippet = rawText.slice(0, 240);
      throw new VideoApiRequestError(
        res.status,
        {
          code: 'INVALID_JSON_RESPONSE',
          httpStatus: res.status,
          message: `Endpoint ${endpoint} returned non-JSON response (HTTP ${res.status}, Content-Type: ${
            contentType || 'unknown'
          }).`,
          actionRequired: 'Inspect API Diagnostics for the response snippet and verify the backend server state.',
          rawError: snippet,
        },
        { endpoint, httpStatus: res.status, contentType, snippet }
      );
    }
  }

  const obj = (data && typeof data === 'object' ? data : null) as {
    error?: VideoApiErrorInfo | string;
  } | null;

  if (!res.ok) {
    if (options?.allowErrorPayload && obj && obj.error && typeof obj.error === 'object') {
      return data as T;
    }
    if (obj?.error && typeof obj.error === 'object') {
      throw new VideoApiRequestError(res.status, obj.error, data);
    }
    throw new VideoApiRequestError(
      res.status,
      {
        code: `HTTP_${res.status}`,
        httpStatus: res.status,
        message:
          typeof obj?.error === 'string'
            ? obj.error
            : `Server returned HTTP ${res.status} (${res.statusText || 'Error'}) from ${endpoint}`,
        rawError: rawText.slice(0, 300) || res.statusText,
      },
      data ?? { endpoint, status: res.status, statusText: res.statusText }
    );
  }

  return (data ?? {}) as T;
}

export interface SecretScopeDiagnostic {
  inProcessEnv: boolean;
  inDotenvFile: boolean;
  inDotenvLocalFile: boolean;
  isPlaceholder: boolean;
  effectiveSource: 'process.env' | '.env.local' | '.env' | 'none';
}

export interface VideoConfigCheckEnvScope {
  runtimeScope: string;
  primaryProvider: string;
  dotenvFileExists: boolean;
  dotenvLocalFileExists: boolean;
  dotenvExampleExists: boolean;
  aiportKeyDeclaredInEnvExample: boolean;
  keyNamePresence: {
    AIPORT_API_KEY: boolean;
    AIPORT_API_BASE_URL: boolean;
    MINIMAX_API_KEY: boolean;
    KLING_API_KEY: boolean;
    BIGMODEL_API_KEY: boolean;
    GEMINI_API_KEY: boolean;
  };
}

export interface VideoConfigCheckResponse {
  ok: boolean;
  checkedAt: string;
  nonBillableCheck: boolean;
  envScope?: VideoConfigCheckEnvScope;
  secrets: {
    AIPORT_API_KEY: {
      configured: boolean;
      verified: boolean;
      statusLabel: string;
      connectionState: VideoApiStatusResponse['connectionState'];
      testedAt: string | null;
      scope?: SecretScopeDiagnostic;
      error?: string | null;
    };
    KLING_API_KEY: {
      configured: boolean;
      verified: boolean;
      statusLabel: string;
      connectionState: VideoApiStatusResponse['connectionState'];
      testedAt: string | null;
      scope?: SecretScopeDiagnostic;
    };
    BIGMODEL_API_KEY: {
      configured: boolean;
      verified: boolean;
      statusLabel: string;
      connectionState: VideoApiStatusResponse['connectionState'];
      testedAt: string | null;
      scope?: SecretScopeDiagnostic;
    };
    GEMINI_API_KEY: {
      configured: boolean;
      statusLabel: string;
      scope?: SecretScopeDiagnostic;
    };
  };
}

export interface VideoEnvDiagnosticReport {
  checkedAt: string;
  trigger: string;
  clientIsolated: boolean;
  backendScopeChecked: string;
  aiportConfigured: boolean;
  aiportVerified: boolean;
  statusLabel: string;
  effectiveSource: SecretScopeDiagnostic['effectiveSource'];
  keyNamePresence: VideoConfigCheckEnvScope['keyNamePresence'] | null;
  scopeFlags: SecretScopeDiagnostic | null;
  dotenvExampleDeclared: boolean;
  diagnosisSummary: string;
}

export async function diagnoseVideoEnvAccess(options?: {
  verify?: boolean;
  trigger?: string;
}): Promise<VideoEnvDiagnosticReport> {
  const trigger = options?.trigger || 'manual';
  const clientEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, unknown>)
      : {};
  const clientLeaksAiport = Object.keys(clientEnv).some((key) =>
    key.toUpperCase().includes('AIPORT')
  );
  const clientIsolated = !clientLeaksAiport;

  const config = await fetchVideoConfigCheck(Boolean(options?.verify));
  const aiport = config.secrets.AIPORT_API_KEY;
  const scope = aiport.scope ?? null;
  const envScope = config.envScope ?? null;

  let diagnosisSummary = '';
  if (aiport.configured && aiport.verified) {
    diagnosisSummary = `Backend detected AIPORT_API_KEY in ${scope?.effectiveSource ?? 'process.env'} and verified AIport /v1/balance (non-billable).`;
  } else if (aiport.configured) {
    diagnosisSummary = `Backend detected AIPORT_API_KEY in ${scope?.effectiveSource ?? 'process.env'}, pending verification (${aiport.statusLabel}).`;
  } else if (scope?.isPlaceholder) {
    diagnosisSummary =
      'Backend found placeholder value MY_AIPORT_API_KEY instead of a real secret in process.env.';
  } else {
    diagnosisSummary =
      'Backend checked process.env, .env.local, and .env scopes; AIPORT_API_KEY is absent from the running server process environment (while GEMINI_API_KEY presence=' +
      String(Boolean(envScope?.keyNamePresence.GEMINI_API_KEY)) +
      '). Re-save AIPORT_API_KEY in AI Studio Settings > Secrets and restart the preview runtime.';
  }

  const report: VideoEnvDiagnosticReport = {
    checkedAt: config.checkedAt,
    trigger,
    clientIsolated,
    backendScopeChecked: envScope?.runtimeScope ?? 'backend_process_env',
    aiportConfigured: aiport.configured,
    aiportVerified: aiport.verified,
    statusLabel: aiport.statusLabel,
    effectiveSource: scope?.effectiveSource ?? 'none',
    keyNamePresence: envScope?.keyNamePresence ?? null,
    scopeFlags: scope,
    dotenvExampleDeclared: Boolean(envScope?.aiportKeyDeclaredInEnvExample),
    diagnosisSummary,
  };

  if (typeof console !== 'undefined') {
    const label = `[UIPM Video Env Diagnostics] (${trigger}) — ${aiport.statusLabel}`;
    const hasGroup = typeof console.groupCollapsed === 'function';
    if (hasGroup) {
      console.groupCollapsed(label);
    } else {
      console.info(label);
    }
    console.info('1. Client isolation:', {
      clientReadsSecretsDirectly: false,
      clientIsolated,
      proxyEndpoint: '/api/video/config-check',
    });
    console.info('2. Backend process.env scope:', {
      runtimeScope: report.backendScopeChecked,
      dotenvExampleDeclared: report.dotenvExampleDeclared,
      dotenvFileExists: Boolean(envScope?.dotenvFileExists),
      dotenvLocalFileExists: Boolean(envScope?.dotenvLocalFileExists),
      keyNamePresence: report.keyNamePresence,
    });
    console.info('3. AIPORT_API_KEY resolution:', {
      configured: report.aiportConfigured,
      verified: report.aiportVerified,
      effectiveSource: report.effectiveSource,
      scopeFlags: report.scopeFlags,
    });
    if (!report.aiportConfigured) {
      console.warn('4. Diagnosis:', report.diagnosisSummary);
    } else {
      console.info('4. Diagnosis:', report.diagnosisSummary);
    }
    if (hasGroup && typeof console.groupEnd === 'function') {
      console.groupEnd();
    }
  }

  return report;
}

export async function fetchVideoConfigCheck(verify = false): Promise<VideoConfigCheckResponse> {
  const endpoint = verify ? '/api/video/config-check?verify=1' : '/api/video/config-check';
  const res = await fetch(endpoint);
  return readSafeJsonResponse<VideoConfigCheckResponse>(res, endpoint);
}

export async function fetchVideoApiStatus(): Promise<VideoApiStatusResponse> {
  const endpoint = '/api/video/status';
  const res = await fetch(endpoint);
  return readSafeJsonResponse<VideoApiStatusResponse>(res, endpoint);
}

export async function setVideoProvider(provider: VideoProviderId, model?: string): Promise<void> {
  const endpoint = '/api/video/provider';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(model ? { provider, model } : { provider }),
  });
  await readSafeJsonResponse<{ ok: boolean }>(res, endpoint);
}

export async function estimateVideoCost(params: {
  provider?: VideoProviderId;
  model?: string;
  engine?: string;
  resolution: string;
  durationSec: number;
  sound?: 'on' | 'off';
  verifyUpstream?: boolean;
}): Promise<VideoCostEstimateResponse> {
  const endpoint = '/api/video/estimate';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return readSafeJsonResponse<VideoCostEstimateResponse>(res, endpoint);
}

export async function testVideoApiConnection(
  provider?: VideoProviderId,
  model?: string
): Promise<{
  ok: boolean;
  configured?: boolean;
  connectionState: VideoApiStatusResponse['connectionState'];
  freeVideoAvailable?: boolean;
  videoGenerationAvailable?: boolean;
  keyVerified?: boolean;
  statusLabel?: string;
  testedAt?: string;
  model?: string;
  provider?: string;
  liveBalanceUsd?: number | null;
  balanceIdr?: number | null;
  lowBalanceThresholdIdr?: number | null;
  error?: VideoApiErrorInfo;
}> {
  void diagnoseVideoEnvAccess({
    verify: false,
    trigger: `testVideoApiConnection(${provider ?? 'default'})`,
  }).catch(() => {});

  const endpoint = '/api/video/test-connection';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(provider ? { provider } : {}),
      ...(model ? { model } : {}),
    }),
  });

  return readSafeJsonResponse(res, endpoint, { allowErrorPayload: true });
}

export async function startVideoGeneration(
  payload: GenerateVideoRequest
): Promise<VideoGenerationJob> {
  const endpoint = '/api/video/generate';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await readSafeJsonResponse<{ ok: boolean; job: VideoGenerationJob }>(res, endpoint);
  return data.job;
}

export async function fetchVideoJobs(
  projectId?: string,
  sync?: boolean
): Promise<VideoGenerationJob[]> {
  const params = new URLSearchParams();
  if (projectId) params.set('projectId', projectId);
  if (sync) params.set('sync', '1');
  const qs = params.toString();
  const endpoint = `/api/video/jobs${qs ? `?${qs}` : ''}`;
  const res = await fetch(endpoint);
  const data = await readSafeJsonResponse<{ jobs: VideoGenerationJob[] }>(res, endpoint);
  return Array.isArray(data.jobs) ? data.jobs : [];
}

export async function pollVideoJob(jobId: string): Promise<VideoGenerationJob> {
  const endpoint = `/api/video/jobs/${encodeURIComponent(jobId)}`;
  const res = await fetch(endpoint);
  const data = await readSafeJsonResponse<{ job: VideoGenerationJob }>(res, endpoint);
  return data.job;
}

export async function fetchProjectMedia(projectId: string): Promise<{
  clips: RenderedVideoClip[];
  films: AssembledFilm[];
}> {
  const endpoint = `/api/video/media/${encodeURIComponent(projectId)}`;
  const res = await fetch(endpoint);
  return readSafeJsonResponse<{ clips: RenderedVideoClip[]; films: AssembledFilm[] }>(res, endpoint);
}

export async function assembleFilm(params: {
  projectId: string;
  title: string;
  clipIds: string[];
  aspectRatio: string;
}): Promise<AssembledFilm> {
  const endpoint = '/api/video/assemble';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await readSafeJsonResponse<{ film: AssembledFilm }>(res, endpoint);
  return data.film;
}

export async function deleteRenderedClip(clipId: string): Promise<void> {
  const endpoint = `/api/video/clips/${encodeURIComponent(clipId)}`;
  const res = await fetch(endpoint, {
    method: 'DELETE',
  });
  await readSafeJsonResponse<{ ok: boolean }>(res, endpoint);
}

export async function deleteAssembledFilm(filmId: string): Promise<void> {
  const endpoint = `/api/video/films/${encodeURIComponent(filmId)}`;
  const res = await fetch(endpoint, {
    method: 'DELETE',
  });
  await readSafeJsonResponse<{ ok: boolean }>(res, endpoint);
}

export interface PortraitUploadResponse {
  ok: boolean;
  portraitUrl: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
}

const ALLOWED_PORTRAIT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_PORTRAIT_EXTENSIONS = /\.(jpg|jpeg|png|webp)$/i;
const MAX_PORTRAIT_UPLOAD_BYTES = 15 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read selected portrait image file.'));
      }
    };
    reader.onerror = () => {
      reject(new Error('Unable to read the selected portrait file from disk.'));
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadCharacterPortrait(file: File): Promise<PortraitUploadResponse> {
  const normalizedMime = file.type.trim().toLowerCase();
  const hasValidMime = normalizedMime ? ALLOWED_PORTRAIT_MIME_TYPES.has(normalizedMime) : false;
  const hasValidExt = ALLOWED_PORTRAIT_EXTENSIONS.test(file.name);

  if (!hasValidMime && !hasValidExt) {
    throw new Error('Unsupported file format. Please select a JPG, JPEG, PNG, or WEBP image.');
  }

  if (file.size <= 0) {
    throw new Error('Selected portrait image file is empty.');
  }

  if (file.size > MAX_PORTRAIT_UPLOAD_BYTES) {
    throw new Error('Selected portrait image exceeds the 15 MB limit.');
  }

  let dataUrl = await readFileAsDataUrl(file);
  if (dataUrl.startsWith('data:application/octet-stream;base64,') && hasValidExt) {
    const ext = file.name.split('.').pop()?.toLowerCase();
    const inferredMime =
      ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    dataUrl = `data:${inferredMime};base64,${dataUrl.slice('data:application/octet-stream;base64,'.length)}`;
  }

  const endpoint = '/api/portraits/upload';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl }),
  });

  return readSafeJsonResponse<PortraitUploadResponse>(res, endpoint);
}

export async function deleteCharacterPortrait(portraitUrl: string): Promise<void> {
  const prefix = '/api/assets/portraits/';
  if (!portraitUrl.startsWith(prefix)) return;
  const fileName = portraitUrl.slice(prefix.length).split('?')[0];
  if (!fileName) return;
  const endpoint = `/api/portraits/${encodeURIComponent(fileName)}`;
  const res = await fetch(endpoint, {
    method: 'DELETE',
  });
  await readSafeJsonResponse<{ ok: boolean }>(res, endpoint);
}

export async function fetchCharacterContinuityRegistry(): Promise<CharacterProfile[]> {
  const endpoint = '/api/characters/continuity-registry';
  const res = await fetch(endpoint);
  const data = await readSafeJsonResponse<{ ok: boolean; characters: CharacterProfile[] }>(
    res,
    endpoint
  );
  return Array.isArray(data.characters) ? data.characters : [];
}

export async function unlockCharacterContinuity(
  character: CharacterProfile
): Promise<CharacterProfile> {
  const endpoint = `/api/characters/continuity-registry/${encodeURIComponent(character.id)}`;
  const res = await fetch(endpoint, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'unlock',
      character,
    }),
  });
  const data = await readSafeJsonResponse<{ ok: boolean; character: CharacterProfile }>(
    res,
    endpoint
  );
  return data.character;
}

export async function saveAndLockCharacterContinuity(
  character: CharacterProfile,
  confirmOverwrite: boolean
): Promise<CharacterProfile> {
  const endpoint = `/api/characters/continuity-registry/${encodeURIComponent(character.id)}`;
  const res = await fetch(endpoint, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'save_and_lock',
      confirmOverwrite,
      character,
    }),
  });
  const data = await readSafeJsonResponse<{ ok: boolean; character: CharacterProfile }>(
    res,
    endpoint
  );
  return data.character;
}

export async function attachCharacterPortraitContinuity(
  character: CharacterProfile,
  portraitUrl: string,
  confirmOverwrite: boolean
): Promise<CharacterProfile> {
  const endpoint = `/api/characters/continuity-registry/${encodeURIComponent(character.id)}`;
  const res = await fetch(endpoint, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'attach_portrait',
      confirmOverwrite,
      character: { ...character, portraitUrl },
    }),
  });
  const data = await readSafeJsonResponse<{ ok: boolean; character: CharacterProfile }>(
    res,
    endpoint
  );
  return data.character;
}

export async function deleteCharacterContinuityRecord(characterId: string): Promise<void> {
  const endpoint = `/api/characters/continuity-registry/${encodeURIComponent(characterId)}`;
  const res = await fetch(endpoint, {
    method: 'DELETE',
  });
  await readSafeJsonResponse<{ ok: boolean }>(res, endpoint);
}

// --- Special Mode — Instant Cinematic Production API ---

export interface SpecialModeImageModelInfo {
  id: SpecialModeImageModelId;
  label: string;
  provider: string;
  endpoint: string;
  requiresPaidBilling: boolean;
  usesAiportBalance?: boolean;
  supportsImageSize: boolean;
  supportsImg2Img?: boolean;
  requiresReferenceImage?: boolean;
  img2imgModelId?: string;
  supportedResolutions?: string[];
  supportedAspectRatios?: string[];
  priceIdr?: number | null;
  pricingSummary?: string;
  isLiveFromApi?: boolean;
  tierNote: string;
}

export interface SpecialModeImageModelsResponse {
  ok: boolean;
  provider: string;
  hasAiportKey: boolean;
  source: 'live' | 'fallback';
  defaultModel: SpecialModeImageModelId;
  balanceIdr: number | null;
  lowBalanceThresholdIdr: number | null;
  models: SpecialModeImageModelInfo[];
  rawCount?: number;
  error?: {
    code: string;
    httpStatus: number;
    message: string;
    actionRequired?: string;
  } | null;
  checkedAt: string;
}

export interface SpecialModeImageModelStatusResponse {
  ok: boolean;
  hasGeminiKey: boolean;
  hasAiportKey?: boolean;
  balanceIdr?: number | null;
  lowBalanceThresholdIdr?: number | null;
  model: SpecialModeImageModelId;
  label: string;
  displayName?: string;
  provider: string;
  endpoint: string;
  apiRoute: string;
  requiresPaidBilling: boolean;
  usesAiportBalance?: boolean;
  supportsImageSize: boolean;
  supportsImg2Img?: boolean;
  requiresReferenceImage?: boolean;
  pricingSummary?: string;
  modelsSource?: 'live' | 'fallback';
  tierNote: string;
  metadataAccessible: boolean;
  imageModalityAllowed?: boolean;
  supportsGenerateContent: boolean;
  supportedActions?: string[];
  nonBillableCheck: boolean;
  billingCheckNote: string;
  metadataError?: {
    code: string;
    httpStatus: number;
    message: string;
    actionRequired?: string;
  };
  lastObservedError: {
    code: string;
    httpStatus: number;
    message: string;
    rawError?: string;
    observedAt: string;
  } | null;
  checkedAt: string;
  supportedModels: SpecialModeImageModelInfo[];
}

export interface SpecialModeStoryboardAssetsResponse {
  ok: boolean;
  projectId: string;
  files: string[];
}

export interface SpecialModeCapabilitiesResponse {
  ok: boolean;
  hasGeminiKey: boolean;
  hasAiportKey: boolean;
  aiportVerified: boolean;
  aiportBalanceIdr?: number | null;
  aiportLowBalanceThresholdIdr?: number | null;
  imageProvider?: 'aiport';
  imageModelsSource?: 'live' | 'fallback';
  imageModelsError?: {
    code: string;
    httpStatus: number;
    message: string;
    actionRequired?: string;
  } | null;
  ffmpegAvailable: boolean;
  maxConcurrentJobs: number;
  models: {
    storyBreakdown: string;
    continuityAudit: string;
    storyboardImageStandard: string;
    storyboardImageHigh: string;
    storyboardImagePro?: string;
    defaultStoryboardImage?: SpecialModeImageModelId;
    videoEngine: string;
  };
  imageApiEndpoint?: string;
  supportedImageModels?: SpecialModeImageModelInfo[];
  aiportRatesPerSecIdr: Record<'480p' | '720p' | '1080p', number>;
  aiportUsdToIdr: number;
}

export interface SpecialModeStoryBreakdownPayload {
  title: string;
  story: string;
  genre: string;
  targetRuntimeSec: number;
  aspectRatio: string;
  resolution: '480p' | '720p' | '1080p';
  videoQuality: SpecialModeVideoQuality;
  defaultShotDurationSec: number;
  cameraBody: string;
  characterRefNames?: string[];
}

export interface SpecialModeBreakdownBeat {
  act: 'Act I' | 'Act II' | 'Act III' | string;
  title: string;
  beatType: string;
  summary: string;
  emotionalTone: string;
  linkedSceneNumbers: string[];
}

export interface SpecialModeBreakdownCharacter {
  name: string;
  role: string;
  ageAndBuild: string;
  visualLockPrompt: string;
  hairAndMakeupLock: string;
  wardrobeLock: string;
  keyProps: string[];
  vocalCadence: string;
  psychologicalArc: string;
}

export interface SpecialModeBreakdownScene {
  sceneNumber: string;
  intExt: string;
  location: string;
  timeOfDay: string;
  slugline: string;
  synopsis: string;
  dramaticAction: string;
  characterNames: string[];
  durationSec: number;
  transitionOut: string;
  cameraBody?: string;
  lensMm: string;
  cameraMovement: string;
  lightingKey: string;
  lightingKelvin?: string;
  colorLut?: string;
  atmosphere: string;
  weatherState?: string;
  propsRequired: string[];
}

export interface SpecialModeBreakdownShot {
  sceneNumber: string;
  shotCode: string;
  shotSize: string;
  cameraAngle: string;
  lensMm: string;
  cameraMovement: string;
  compositionSubject: string;
  characterPositions: string;
  physicalAction: string;
  framingNotes?: string;
  durationSec: number;
  characterNames: string[];
  videoPrompt: string;
}

export interface SpecialModeProductionPrompt {
  sceneNumber: string;
  shotCode: string;
  durationSec: number;
  prompt: string;
}

export interface SpecialModeBreakdownData {
  logline: string;
  synopsis: string;
  directorialThesis: string;
  threeActStructure: SpecialModeBreakdownBeat[];
  characters: SpecialModeBreakdownCharacter[];
  scenes: SpecialModeBreakdownScene[];
  shots: SpecialModeBreakdownShot[];
  productionPrompts?: SpecialModeProductionPrompt[];
}

export interface SpecialModeStoryBreakdownResponse {
  ok: boolean;
  model: string;
  breakdown: SpecialModeBreakdownData;
}

export interface SpecialModeStoryboardImagePayload {
  projectId: string;
  shotCode: string;
  sceneNumber: string;
  aspectRatio: string;
  videoQuality: SpecialModeVideoQuality;
  imageModel?: SpecialModeImageModelId;
  prompt: string;
  referenceImageUrls?: string[];
}

export interface SpecialModeStoryboardImageResponse {
  ok: boolean;
  provider?: 'aiport';
  imageUrl: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  model: string;
  endpoint?: string;
  jobId?: string;
  creditsUsedIdr?: number | null;
  balanceIdr?: number | null;
}

export interface SpecialModeContinuityAuditPayload {
  story: string;
  characters: Array<Record<string, unknown>>;
  scenes: Array<Record<string, unknown>>;
  shots: Array<Record<string, unknown>>;
  useAiReview?: boolean;
}

export interface SpecialModeContinuityAuditResponse {
  ok: boolean;
  source: 'gemini' | 'deterministic';
  healthPercent: number;
  findings: ContinuityFinding[];
  warning?: string;
}

export interface BackendHealthResponse {
  status: 'ready' | string;
  service: string;
}

/**
 * Resolves a backend API endpoint against an explicit VITE_API_BASE_URL (when deployed split-origin)
 * or the active same-origin Express backend URL so requests never drift to relative sub-paths.
 */
export function resolveApiUrl(endpoint: string): string {
  const normalizedPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const rawBase =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String((import.meta.env as Record<string, unknown>).VITE_API_BASE_URL ?? '').trim()
      : '';

  if (rawBase && /^https?:\/\//i.test(rawBase)) {
    return `${rawBase.replace(/\/+$/, '')}${normalizedPath}`;
  }
  if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
    return `${window.location.origin}${normalizedPath}`;
  }
  return normalizedPath;
}

export function isTransientServerStartupError(err: unknown): boolean {
  if (err instanceof VideoApiRequestError) {
    if (err.info.code === 'HTML_RESPONSE_RECEIVED') {
      const combined = `${err.info.message} ${err.info.rawError ?? ''}`.toLowerCase();
      return (
        combined.includes('starting server') ||
        combined.includes('warming up') ||
        combined.includes('please wait') ||
        err.status === 200 ||
        err.status === 502 ||
        err.status === 503 ||
        err.status === 504
      );
    }
    return err.status === 502 || err.status === 503 || err.status === 504;
  }
  if (err instanceof TypeError) {
    return true;
  }
  if (err instanceof Error && /failed to fetch|networkerror|load failed/i.test(err.message)) {
    return true;
  }
  return false;
}

function delayMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function checkBackendHealth(options?: {
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{ ready: boolean; health?: BackendHealthResponse; reason?: string }> {
  const endpoint = '/api/health';
  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? 5000;
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  const forwardAbort = () => controller.abort();
  options?.signal?.addEventListener('abort', forwardAbort, { once: true });

  try {
    const res = await fetch(resolveApiUrl(endpoint), {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const data = await readSafeJsonResponse<BackendHealthResponse>(res, endpoint);
    if (data && data.status === 'ready') {
      return { ready: true, health: data };
    }
    return { ready: false, reason: 'Backend health endpoint did not report status "ready".' };
  } catch (err) {
    if (options?.signal?.aborted) {
      throw err;
    }
    if (isTransientServerStartupError(err)) {
      return { ready: false, reason: 'Backend server is starting up...' };
    }
    return {
      ready: false,
      reason: err instanceof Error ? err.message : 'Unable to reach backend server.',
    };
  } finally {
    window.clearTimeout(timeoutId);
    options?.signal?.removeEventListener('abort', forwardAbort);
  }
}

export async function waitForBackendReady(options?: {
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  signal?: AbortSignal;
  onAttempt?: (attempt: number, maxAttempts: number, reason: string) => void;
}): Promise<BackendHealthResponse> {
  const maxAttempts = options?.maxAttempts ?? 12;
  const initialDelay = options?.initialDelayMs ?? 1000;
  const maxDelay = options?.maxDelayMs ?? 3000;
  let lastReason = 'Backend server is still starting up.';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const result = await checkBackendHealth({ timeoutMs: 5000, signal: options?.signal });
    if (result.ready && result.health) {
      return result.health;
    }
    lastReason = result.reason || lastReason;
    options?.onAttempt?.(attempt, maxAttempts, lastReason);
    if (attempt < maxAttempts) {
      const backoff = Math.min(maxDelay, Math.round(initialDelay * (1 + (attempt - 1) * 0.35)));
      await delayMs(backoff, options?.signal);
    }
  }

  throw new VideoApiRequestError(503, {
    code: 'BACKEND_NOT_READY',
    httpStatus: 503,
    message: `Backend server did not finish starting after ${maxAttempts} health checks (${lastReason}).`,
    actionRequired: 'Wait a few seconds for the preview server to finish booting, then click retry.',
  });
}

export async function fetchSpecialModeCapabilities(): Promise<SpecialModeCapabilitiesResponse> {
  const endpoint = '/api/special-mode/capabilities';
  const res = await fetch(resolveApiUrl(endpoint), {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  return readSafeJsonResponse<SpecialModeCapabilitiesResponse>(res, endpoint);
}

let activeStoryBreakdownRequest: Promise<SpecialModeStoryBreakdownResponse> | null = null;

export async function generateSpecialModeStoryBreakdown(
  payload: SpecialModeStoryBreakdownPayload,
  options?: {
    onStatusChange?: (message: string) => void;
    signal?: AbortSignal;
  }
): Promise<SpecialModeStoryBreakdownResponse> {
  // Prevent duplicate simultaneous screenplay-generation requests
  if (activeStoryBreakdownRequest) {
    return activeStoryBreakdownRequest;
  }

  const run = (async (): Promise<SpecialModeStoryBreakdownResponse> => {
    const endpoint = '/api/special-mode/story-breakdown';
    const maxStartupRetries = 2;

    for (let attempt = 0; attempt <= maxStartupRetries; attempt += 1) {
      options?.onStatusChange?.(
        attempt === 0
          ? 'Verifying backend server readiness...'
          : `Backend restarted — waiting for readiness (retry ${attempt}/${maxStartupRetries})...`
      );
      await waitForBackendReady({
        maxAttempts: 12,
        initialDelayMs: 1000,
        maxDelayMs: 3000,
        signal: options?.signal,
        onAttempt: (checkNum, total) => {
          options?.onStatusChange?.(
            `Starting backend server... checking readiness (${checkNum}/${total})`
          );
        },
      });

      options?.onStatusChange?.('Analyzing complete story and building structured screenplay...');

      try {
        const res = await fetch(resolveApiUrl(endpoint), {
          method: 'POST',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
          signal: options?.signal,
        });
        const data = await readSafeJsonResponse<SpecialModeStoryBreakdownResponse>(res, endpoint);
        if (
          !data?.ok ||
          !data.breakdown ||
          !Array.isArray(data.breakdown.scenes) ||
          data.breakdown.scenes.length === 0 ||
          !Array.isArray(data.breakdown.shots) ||
          data.breakdown.shots.length === 0
        ) {
          throw new VideoApiRequestError(500, {
            code: 'INVALID_BREAKDOWN_RESPONSE',
            httpStatus: 500,
            message: 'Backend returned an incomplete screenplay breakdown JSON payload.',
            actionRequired: 'Retry generating the storyboard breakdown.',
          });
        }
        return data;
      } catch (err) {
        if (options?.signal?.aborted) {
          throw err;
        }
        if (attempt < maxStartupRetries && isTransientServerStartupError(err)) {
          options?.onStatusChange?.(
            'Server was still starting up. Waiting for backend ready signal before retrying...'
          );
          await delayMs(1500, options?.signal);
          continue;
        }
        throw err;
      }
    }

    throw new VideoApiRequestError(500, {
      code: 'STORY_BREAKDOWN_RETRY_EXHAUSTED',
      httpStatus: 500,
      message: 'Story breakdown failed while waiting for the backend server to become ready.',
      actionRequired: 'Wait a moment and try again.',
    });
  })();

  activeStoryBreakdownRequest = run;
  try {
    return await run;
  } finally {
    if (activeStoryBreakdownRequest === run) {
      activeStoryBreakdownRequest = null;
    }
  }
}

export async function fetchSpecialModeImageModels(
  forceRefresh = false
): Promise<SpecialModeImageModelsResponse> {
  const qs = forceRefresh ? '?refresh=1' : '';
  const endpoint = `/api/special-mode/image-models${qs}`;
  const res = await fetch(resolveApiUrl(endpoint), {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  return readSafeJsonResponse<SpecialModeImageModelsResponse>(res, endpoint);
}

export async function fetchSpecialModeImageModelStatus(
  model?: SpecialModeImageModelId
): Promise<SpecialModeImageModelStatusResponse> {
  const qs = model ? `?model=${encodeURIComponent(model)}` : '';
  const endpoint = `/api/special-mode/image-model-status${qs}`;
  const res = await fetch(resolveApiUrl(endpoint), {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  return readSafeJsonResponse<SpecialModeImageModelStatusResponse>(res, endpoint);
}

export async function fetchSpecialModeStoryboardAssets(
  projectId: string
): Promise<SpecialModeStoryboardAssetsResponse> {
  const safeId = encodeURIComponent(projectId.trim());
  const endpoint = `/api/special-mode/storyboards/${safeId}`;
  const res = await fetch(resolveApiUrl(endpoint), {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  return readSafeJsonResponse<SpecialModeStoryboardAssetsResponse>(res, endpoint);
}

// Single-attempt paid image generation request: never silently retry failed paid requests.
export async function generateSpecialModeStoryboardImage(
  payload: SpecialModeStoryboardImagePayload
): Promise<SpecialModeStoryboardImageResponse> {
  const endpoint = '/api/special-mode/storyboard-image';
  const res = await fetch(resolveApiUrl(endpoint), {
    method: 'POST',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  return readSafeJsonResponse<SpecialModeStoryboardImageResponse>(res, endpoint);
}

export async function runSpecialModeContinuityAudit(
  payload: SpecialModeContinuityAuditPayload
): Promise<SpecialModeContinuityAuditResponse> {
  const endpoint = '/api/special-mode/continuity-audit';
  await waitForBackendReady({ maxAttempts: 8, initialDelayMs: 1000, maxDelayMs: 2500 });
  const res = await fetch(resolveApiUrl(endpoint), {
    method: 'POST',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  return readSafeJsonResponse<SpecialModeContinuityAuditResponse>(res, endpoint);
}
