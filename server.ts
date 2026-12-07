import dotenv from 'dotenv';
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const RENDER_ROOT = path.resolve(__dirname, '.uipm-renders');
const CLIPS_DIR = path.resolve(RENDER_ROOT, 'clips');
const FILMS_DIR = path.resolve(RENDER_ROOT, 'films');
const FRAMES_DIR = path.resolve(RENDER_ROOT, 'frames');
const PORTRAITS_DIR = path.resolve(RENDER_ROOT, 'portraits');
const STORYBOARDS_DIR = path.resolve(RENDER_ROOT, 'storyboards');
const MAX_PORTRAIT_BYTES = 15 * 1024 * 1024;
const MAX_STORYBOARD_IMAGE_BYTES = 20 * 1024 * 1024;
const GEMINI_STORY_MODEL_ID = 'gemini-4-hydrogen';
const GEMINI_API_ENDPOINT_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const AIPORT_IMAGE_PROVIDER_LABEL = 'AI Port (aiport.id)';
const AIPORT_IMAGE_MODELS_CACHE_TTL_MS = 5 * 60 * 1000;
const AIPORT_IMAGE_MODEL_ID_REGEX = /^[a-zA-Z0-9._:/-]{2,120}$/;

type StoryboardImageModelId = string;

interface StoryboardImageModelSpec {
  id: StoryboardImageModelId;
  label: string;
  provider: string;
  endpoint: string;
  requiresPaidBilling: boolean;
  usesAiportBalance: boolean;
  supportsImageSize: boolean;
  supportsImg2Img: boolean;
  requiresReferenceImage?: boolean;
  img2imgModelId?: string;
  supportedResolutions?: string[];
  supportedAspectRatios?: string[];
  priceIdr?: number | null;
  pricingSummary?: string;
  isLiveFromApi?: boolean;
  tierNote: string;
}

interface ObservedImageModelError {
  code: string;
  httpStatus: number;
  message: string;
  rawError?: string;
  observedAt: string;
}

const lastImageModelErrors = new Map<StoryboardImageModelId, ObservedImageModelError>();
const LEDGER_PATH = path.resolve(RENDER_ROOT, 'ledger.json');
const JOBS_PATH = path.resolve(RENDER_ROOT, 'jobs.json');
const CHARACTER_REGISTRY_PATH = path.resolve(RENDER_ROOT, 'character-continuity-registry.json');
const ASSET_IMAGES_DIR = path.resolve(__dirname, 'src', 'assets', 'images');
const PUBLIC_ASSETS_DIR = path.resolve(__dirname, 'public', 'assets');

const PROVIDER_LABEL = 'Google AI Studio (Free Tier Only)';
const FREE_VIDEO_UNAVAILABLE_LABEL = 'FREE VIDEO GENERATION NOT AVAILABLE';

const KLING_PROVIDER_LABEL = 'Kling AI';
const KLING_BASE_URL = (process.env.KLING_API_BASE_URL?.trim() || 'https://api-singapore.klingai.com').replace(/\/+$/, '');
const KLING_TEXT2VIDEO_ENDPOINT = `${KLING_BASE_URL}/v1/videos/text2video`;
const KLING_IMAGE2VIDEO_ENDPOINT = `${KLING_BASE_URL}/v1/videos/image2video`;
const KLING_COSTS_ENDPOINT = `${KLING_BASE_URL}/account/costs`;
const KLING_DEFAULT_MODEL_ID = 'kling-v3';
const KLING_SUPPORTED_RESOLUTIONS = ['720p', '1080p'] as const;
const KLING_SUPPORTED_ASPECT_RATIOS = ['16:9', '9:16'] as const;

type KlingModelId = 'kling-v3' | 'kling-v2-6' | 'kling-v2-5-turbo';

interface KlingModelSpec {
  id: KlingModelId;
  label: string;
  supportedResolutions: ('720p' | '1080p')[];
  allowedDurationsSec: number[];
  supportsNativeAudio: boolean;
  supportsTextToVideo: boolean;
  supportsImageToVideo: boolean;
  estimatedRatesPerSecUsd: {
    std: number;
    pro: number;
    stdAudio?: number;
    proAudio?: number;
  };
  estimatedUnitsPer5s: {
    std: number;
    pro: number;
    stdAudio?: number;
    proAudio?: number;
  };
}

const KLING_MODEL_CATALOG: Record<KlingModelId, KlingModelSpec> = {
  'kling-v3': {
    id: 'kling-v3',
    label: 'Kling AI · Kling V3',
    supportedResolutions: ['720p', '1080p'],
    allowedDurationsSec: [5, 10],
    supportsNativeAudio: true,
    supportsTextToVideo: true,
    supportsImageToVideo: true,
    estimatedRatesPerSecUsd: { std: 0.084, pro: 0.112, stdAudio: 0.112, proAudio: 0.14 },
    estimatedUnitsPer5s: { std: 3, pro: 4, stdAudio: 4, proAudio: 5 },
  },
  'kling-v2-6': {
    id: 'kling-v2-6',
    label: 'Kling AI · Kling V2.6',
    supportedResolutions: ['720p', '1080p'],
    allowedDurationsSec: [5, 10],
    supportsNativeAudio: true,
    supportsTextToVideo: true,
    supportsImageToVideo: true,
    estimatedRatesPerSecUsd: { std: 0.07, pro: 0.112, stdAudio: 0.098, proAudio: 0.14 },
    estimatedUnitsPer5s: { std: 2.5, pro: 4, stdAudio: 3.5, proAudio: 5 },
  },
  'kling-v2-5-turbo': {
    id: 'kling-v2-5-turbo',
    label: 'Kling AI · Kling V2.5 Turbo',
    supportedResolutions: ['720p', '1080p'],
    allowedDurationsSec: [5, 10],
    supportsNativeAudio: false,
    supportsTextToVideo: true,
    supportsImageToVideo: true,
    estimatedRatesPerSecUsd: { std: 0.062, pro: 0.098 },
    estimatedUnitsPer5s: { std: 2.2, pro: 3.5 },
  },
};

const BIGMODEL_PROVIDER_LABEL = 'BigModel.io';
const BIGMODEL_BASE_URL = 'https://bigmodel.io/v1';
const BIGMODEL_VIDEOS_ENDPOINT = `${BIGMODEL_BASE_URL}/videos`;
const BIGMODEL_MODELS_ENDPOINT = `${BIGMODEL_BASE_URL}/models?type=video`;
const BIGMODEL_USAGE_ENDPOINT = `${BIGMODEL_BASE_URL}/usage`;
const BIGMODEL_MINIMAX_MODEL_ID = 'minimax-h3';
const BIGMODEL_GROK_FALLBACK_MODEL_ID = 'grok-imagine-video-1.5';
const BIGMODEL_SUPPORTED_RESOLUTIONS = ['480p', '720p'] as const;
const BIGMODEL_SUPPORTED_ASPECT_RATIOS = ['16:9', '9:16'] as const;
const MAX_ALLOWED_BALANCE_USD = 0.10;

type BigModelModelId = typeof BIGMODEL_MINIMAX_MODEL_ID | typeof BIGMODEL_GROK_FALLBACK_MODEL_ID;

interface BigModelModelSpec {
  id: BigModelModelId;
  label: string;
  ratesPerSecUsd: Record<'480p' | '720p', number>;
  minDurationSec: number;
  maxDurationSec: number;
  defaultResolution: '480p' | '720p';
  maxReferenceImages: number;
  isFallback?: boolean;
}

const BIGMODEL_MODEL_CATALOG: Record<BigModelModelId, BigModelModelSpec> = {
  'minimax-h3': {
    id: 'minimax-h3',
    label: 'BigModel.io MiniMax H3',
    ratesPerSecUsd: { '480p': 0.02, '720p': 0.03 },
    minDurationSec: 5,
    maxDurationSec: 15,
    defaultResolution: '480p',
    maxReferenceImages: 9,
    isFallback: false,
  },
  'grok-imagine-video-1.5': {
    id: 'grok-imagine-video-1.5',
    label: 'BigModel.io Grok Imagine Video 1.5 (Manual Fallback)',
    ratesPerSecUsd: { '480p': 0.07, '720p': 0.07 },
    minDurationSec: 1,
    maxDurationSec: 15,
    defaultResolution: '480p',
    maxReferenceImages: 1,
    isFallback: true,
  },
};

const AIPORT_PROVIDER_LABEL = 'AIport · MiniMax H3 Multimodal';
const AIPORT_BASE_URL = (process.env.AIPORT_API_BASE_URL?.trim() || 'https://aiport.id').replace(/\/+$/, '');
const AIPORT_BALANCE_ENDPOINT = `${AIPORT_BASE_URL}/v1/balance`;
const AIPORT_MODELS_ENDPOINT = `${AIPORT_BASE_URL}/v1/models?modality=video`;
const AIPORT_IMAGE_MODELS_ENDPOINT = `${AIPORT_BASE_URL}/v1/models?modality=image`;
const AIPORT_IMAGE_GENERATE_ENDPOINT = `${AIPORT_BASE_URL}/v1/image/generate`;
const AIPORT_IMAGE_IMG2IMG_ENDPOINT = `${AIPORT_BASE_URL}/v1/image/img2img`;
const AIPORT_IMAGE_UPLOAD_ENDPOINT = `${AIPORT_BASE_URL}/v1/image/upload`;
const AIPORT_VIDEO_MULTIMODAL_ENDPOINT = `${AIPORT_BASE_URL}/v1/video/multimodal`;
const AIPORT_JOBS_ENDPOINT = `${AIPORT_BASE_URL}/v1/jobs`;
const AIPORT_MINIMAX_MODEL_ID = 'minimax-h3-multimodal';

const FALLBACK_AIPORT_IMAGE_MODELS: StoryboardImageModelSpec[] = [
  {
    id: 'nano-banana-2.1',
    label: 'Nano Banana 2.1',
    provider: AIPORT_IMAGE_PROVIDER_LABEL,
    endpoint: AIPORT_IMAGE_GENERATE_ENDPOINT,
    requiresPaidBilling: false,
    usesAiportBalance: true,
    supportsImageSize: false,
    supportsImg2Img: false,
    requiresReferenceImage: false,
    isLiveFromApi: false,
    tierNote: 'Billed from your AI Port IDR balance (AIPORT_API_KEY).',
  },
  {
    id: 'gpt-image-2',
    label: 'GPT Image 2',
    provider: AIPORT_IMAGE_PROVIDER_LABEL,
    endpoint: AIPORT_IMAGE_GENERATE_ENDPOINT,
    requiresPaidBilling: false,
    usesAiportBalance: true,
    supportsImageSize: false,
    supportsImg2Img: false,
    requiresReferenceImage: false,
    isLiveFromApi: false,
    tierNote: 'Billed from your AI Port IDR balance (AIPORT_API_KEY).',
  },
  {
    id: 'gpt-image-2.5-flare',
    label: 'GPT Image 2.5 Flare',
    provider: AIPORT_IMAGE_PROVIDER_LABEL,
    endpoint: AIPORT_IMAGE_GENERATE_ENDPOINT,
    requiresPaidBilling: false,
    usesAiportBalance: true,
    supportsImageSize: false,
    supportsImg2Img: false,
    requiresReferenceImage: false,
    isLiveFromApi: false,
    tierNote: 'Billed from your AI Port IDR balance (AIPORT_API_KEY).',
  },
  {
    id: 'gpt-image-2.5-sunburst',
    label: 'GPT Image 2.5 Sunburst',
    provider: AIPORT_IMAGE_PROVIDER_LABEL,
    endpoint: AIPORT_IMAGE_GENERATE_ENDPOINT,
    requiresPaidBilling: false,
    usesAiportBalance: true,
    supportsImageSize: false,
    supportsImg2Img: false,
    requiresReferenceImage: false,
    isLiveFromApi: false,
    tierNote: 'Billed from your AI Port IDR balance (AIPORT_API_KEY).',
  },
];

interface AiportImageModelsCatalogResult {
  source: 'live' | 'fallback';
  models: StoryboardImageModelSpec[];
  rawCount: number;
  checkedAt: string;
  error: {
    code: string;
    httpStatus: number;
    message: string;
    actionRequired?: string;
  } | null;
}

let aiportImageModelsCache: {
  expiresAtMs: number;
  result: AiportImageModelsCatalogResult;
} | null = null;
const AIPORT_SUPPORTED_RESOLUTIONS = ['480p', '720p', '1080p'] as const;
const AIPORT_SUPPORTED_ASPECT_RATIOS = ['16:9', '9:16'] as const;
const AIPORT_MIN_DURATION_SEC = 4;
const AIPORT_MAX_DURATION_SEC = 15;
const AIPORT_MAX_DURATION_1080P_SEC = 10;
const AIPORT_MAX_REFERENCE_IMAGES = 9;
const AIPORT_USD_TO_IDR = 18500;
const AIPORT_RATES_PER_SEC_IDR: Record<'480p' | '720p' | '1080p', number> = {
  '480p': 370,
  '720p': 463,
  '1080p': 925,
};

const MONTHLY_CREDIT_ALLOWANCE = 1000;
const MAX_CONCURRENT_JOBS = 3;

type VideoProviderId = 'aiport' | 'kling' | 'bigmodel' | 'google_free_tier';

type ConnectionState =
  | 'free_tier_unavailable'
  | 'prompt_only'
  | 'not_configured'
  | 'configured_untested'
  | 'connected'
  | 'error';

interface GoogleVideoModelAuditItem {
  model: string;
  label: string;
  capability: string;
  freeTierEligible: boolean;
  mp4DownloadSupported: boolean;
  tierRequirement: string;
  note: string;
}

const GOOGLE_VIDEO_MODEL_AUDIT: GoogleVideoModelAuditItem[] = [
  {
    model: 'gemini-omni-1.2-flash',
    label: 'Gemini Omni Flash (Veo / Veo Lite)',
    capability: 'Video generation, editing, and extension',
    freeTierEligible: false,
    mp4DownloadSupported: true,
    tierRequirement: 'Paid Tier Only (Billing Required)',
    note: 'Requires a paid Google AI Studio API key; returns 403/429 on free-tier keys.',
  },
  {
    model: 'genie-4',
    label: 'Genie 4 (Interactive World Model)',
    capability: 'Real-time 720p @ 24fps interactive WebRTC stream',
    freeTierEligible: false,
    mp4DownloadSupported: false,
    tierRequirement: 'Paid Tier Only (Billing Required)',
    note: 'Requires a paid API key via Live Interactions API and streams WebRTC rather than downloadable MP4 files.',
  },
  {
    model: 'veo-3.1-generate-preview / veo-3.1-fast-generate-preview / veo-3.1-lite-generate-preview',
    label: 'Legacy Veo 3.1 Preview Models',
    capability: 'Legacy MP4 video generation',
    freeTierEligible: false,
    mp4DownloadSupported: true,
    tierRequirement: 'Paid Tier Only (Deprecated / Shut Down in Gemini API)',
    note: 'Never eligible for the Gemini API free tier; preview endpoints were shut down and transitioned to Paid-only Gemini Omni Flash or Enterprise/Vertex AI.',
  },
  {
    model: 'gemini-4-hydrogen / gemini-3.1-flash-lite',
    label: 'Gemini 4 Hydrogen & Flash Lite',
    capability: 'Text, structured JSON, and multimodal input understanding',
    freeTierEligible: true,
    mp4DownloadSupported: false,
    tierRequirement: 'Free Tier Eligible',
    note: 'Supported on Google AI Studio free tier, but cannot synthesize or output MP4 video files.',
  },
];

interface VideoApiDiagnostics {
  model: string;
  sdkMethod: string;
  upstreamRequest: Record<string, unknown>;
  upstreamHttpStatus?: number;
  upstreamResponseBody?: unknown;
}

interface ApiErrorInfo {
  code: string;
  httpStatus?: number;
  message: string;
  rawError?: string;
  actionRequired?: string;
  diagnostics?: VideoApiDiagnostics;
}

interface UsageEvent {
  id: string;
  timestamp: string;
  type: 'video_generation' | 'film_assembly' | 'connection_test' | 'generation_error';
  projectId: string;
  shotCode?: string;
  engine: string;
  model: string;
  durationSec: number;
  resolution?: string;
  creditsCharged: number;
  status: 'success' | 'failed';
  detail: string;
  tokenUsage?: {
    totalInputTokens?: number;
    totalOutputTokens?: number;
    totalTokens?: number;
  };
}

interface RenderedVideoClip {
  id: string;
  projectId: string;
  sceneId: string;
  shotCode: string;
  provider?: VideoProviderId;
  engine: string;
  model: string;
  generationMode?: 'text2video' | 'image2video' | 'multimodal';
  audioEnabled?: boolean;
  aspectRatio: string;
  resolution: string;
  frameRate: string;
  durationSec: number;
  prompt: string;
  interactionId: string;
  createdAt: string;
  fileSizeBytes: number;
  creditsCharged: number;
  estimatedCostIdr?: number | null;
  creditsUsedIdr?: number | null;
  estimatedCostUsd?: number | null;
  costUsd?: number | null;
  estimatedUnits?: number | null;
  unitsCharged?: number | null;
  videoUrl?: string | null;
  streamUrl: string;
  downloadUrl: string;
  endFrameUrl: string | null;
  referenceCount: number;
  previousClipId: string | null;
}

interface AssembledFilm {
  id: string;
  projectId: string;
  title: string;
  aspectRatio: string;
  clipIds: string[];
  shotCodes: string[];
  totalDurationSec: number;
  fileSizeBytes: number;
  createdAt: string;
  streamUrl: string;
  downloadUrl: string;
}

interface LedgerState {
  creditsConsumed: number;
  totalClipsGenerated: number;
  totalFilmsAssembled: number;
  totalSecondsRendered: number;
  totalFailedRequests: number;
  clips: RenderedVideoClip[];
  films: AssembledFilm[];
  events: UsageEvent[];
}

interface VideoJob {
  id: string;
  projectId: string;
  sceneId: string;
  shotCode: string;
  provider: VideoProviderId;
  engine: string;
  model: string;
  generationMode?: 'text2video' | 'image2video' | 'multimodal';
  audioEnabled?: boolean;
  aspectRatio: string;
  resolution: string;
  durationSec: number;
  status: 'queued' | 'in_progress' | 'completed' | 'failed';
  progressPhase: string;
  progressPercent?: number;
  interactionId: string | null;
  apiStatus: string | null;
  estimatedCostIdr?: number | null;
  creditsUsedIdr?: number | null;
  refunded?: boolean;
  estimatedCostUsd?: number | null;
  costUsd?: number | null;
  estimatedUnits?: number | null;
  unitsCharged?: number | null;
  videoUrl?: string | null;
  startedAt: string;
  updatedAt: string;
  elapsedSec: number;
  error: ApiErrorInfo | null;
  clip: RenderedVideoClip | null;
  prompt?: string;
  previousClipId?: string | null;
  referenceCount?: number;
  lastPolledAtMs?: number;
  downloading?: boolean;
}

function serializeJob(job: VideoJob) {
  const defaultPercent =
    job.status === 'completed' || job.status === 'failed'
      ? 100
      : job.status === 'queued'
      ? 15
      : Math.min(92, Math.max(25, Math.round(25 + (job.elapsedSec / Math.max(30, job.durationSec * 8)) * 65)));

  return {
    id: job.id,
    projectId: job.projectId,
    sceneId: job.sceneId,
    shotCode: job.shotCode,
    provider: job.provider,
    engine: job.engine,
    model: job.model,
    generationMode: job.generationMode ?? 'image2video',
    audioEnabled: Boolean(job.audioEnabled),
    aspectRatio: job.aspectRatio,
    resolution: job.resolution,
    durationSec: job.durationSec,
    status: job.status,
    progressPhase: job.progressPhase,
    progressPercent:
      typeof job.progressPercent === 'number' && Number.isFinite(job.progressPercent)
        ? Math.max(0, Math.min(100, Math.round(job.progressPercent)))
        : defaultPercent,
    interactionId: job.interactionId,
    apiStatus: job.apiStatus,
    estimatedCostIdr: job.estimatedCostIdr ?? null,
    creditsUsedIdr: job.creditsUsedIdr ?? null,
    refunded: Boolean(job.refunded),
    estimatedCostUsd: job.estimatedCostUsd ?? null,
    costUsd: job.costUsd ?? null,
    estimatedUnits: job.estimatedUnits ?? null,
    unitsCharged: job.unitsCharged ?? null,
    videoUrl: job.videoUrl ?? null,
    startedAt: job.startedAt,
    updatedAt: job.updatedAt,
    elapsedSec: job.elapsedSec,
    error: job.error,
    clip: job.clip,
  };
}

function refreshEnvFromDotenv(): void {
  for (const envFile of ['.env.local', '.env']) {
    const envPath = path.resolve(__dirname, envFile);
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath, override: false, quiet: true });
    }
  }
}

function sanitizeSafeErrorMessage(message: string): string {
  return message
    .replace(/Bearer\s+[A-Za-z0-9._\-~+/=]+/gi, 'Bearer [REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_\-]{8,}/g, '[REDACTED]')
    .replace(/\bAIza[0-9A-Za-z_\-]{12,}/g, '[REDACTED]');
}

interface SecretScopeInspection {
  inProcessEnv: boolean;
  inDotenvFile: boolean;
  inDotenvLocalFile: boolean;
  isPlaceholder: boolean;
  effectiveSource: 'process.env' | '.env.local' | '.env' | 'none';
}

function readDotenvKeyPresence(
  filePath: string,
  keyName: string,
  placeholders: string[]
): { present: boolean; isPlaceholder: boolean } {
  try {
    if (!fs.existsSync(filePath)) {
      return { present: false, isPlaceholder: false };
    }
    const parsed = dotenv.parse(fs.readFileSync(filePath, 'utf8'));
    const val = normalizeEnvSecret(parsed[keyName]);
    if (!val) {
      return { present: false, isPlaceholder: false };
    }
    return {
      present: true,
      isPlaceholder: isPlaceholderSecret(val, placeholders),
    };
  } catch {
    return { present: false, isPlaceholder: false };
  }
}

function inspectSecretEnvScope(keyName: string, placeholders: string[]): SecretScopeInspection {
  const preRefreshRaw = normalizeEnvSecret(process.env[keyName]);
  const inProcessEnvBeforeDotenv = preRefreshRaw.length > 0;
  const preRefreshValid =
    inProcessEnvBeforeDotenv && !isPlaceholderSecret(preRefreshRaw, placeholders);

  refreshEnvFromDotenv();

  const postRefreshRaw = normalizeEnvSecret(process.env[keyName]);
  const inProcessEnv = postRefreshRaw.length > 0;
  const procPlaceholder = inProcessEnv ? isPlaceholderSecret(postRefreshRaw, placeholders) : false;

  const dotenvLocalStatus = readDotenvKeyPresence(
    path.resolve(__dirname, '.env.local'),
    keyName,
    placeholders
  );
  const dotenvStatus = readDotenvKeyPresence(
    path.resolve(__dirname, '.env'),
    keyName,
    placeholders
  );

  const isPlaceholder =
    procPlaceholder ||
    (!inProcessEnv && dotenvLocalStatus.isPlaceholder) ||
    (!inProcessEnv && !dotenvLocalStatus.present && dotenvStatus.isPlaceholder);

  let effectiveSource: SecretScopeInspection['effectiveSource'] = 'none';
  if (preRefreshValid) {
    effectiveSource = 'process.env';
  } else if (dotenvLocalStatus.present && !dotenvLocalStatus.isPlaceholder) {
    effectiveSource = '.env.local';
  } else if (dotenvStatus.present && !dotenvStatus.isPlaceholder) {
    effectiveSource = '.env';
  } else if (inProcessEnv && !procPlaceholder) {
    effectiveSource = 'process.env';
  }

  return {
    inProcessEnv,
    inDotenvFile: dotenvStatus.present,
    inDotenvLocalFile: dotenvLocalStatus.present,
    isPlaceholder,
    effectiveSource,
  };
}

function getGeminiApiKey(): string | null {
  const current = normalizeEnvSecret(process.env.GEMINI_API_KEY);
  if (!current || isPlaceholderSecret(current, ['MY_GEMINI_API_KEY'])) {
    refreshEnvFromDotenv();
  }
  const raw = normalizeEnvSecret(process.env.GEMINI_API_KEY);
  if (isPlaceholderSecret(raw, ['MY_GEMINI_API_KEY'])) {
    return null;
  }
  return raw;
}

function getBigModelApiKey(): string | null {
  const current = normalizeEnvSecret(process.env.BIGMODEL_API_KEY);
  if (!current || isPlaceholderSecret(current, ['MY_BIGMODEL_API_KEY'])) {
    refreshEnvFromDotenv();
  }
  const raw = normalizeEnvSecret(process.env.BIGMODEL_API_KEY);
  if (isPlaceholderSecret(raw, ['MY_BIGMODEL_API_KEY'])) {
    return null;
  }
  return raw;
}

function normalizeEnvSecret(val: string | undefined): string {
  const trimmed = (val || '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isPlaceholderSecret(val: string, placeholders: string[]): boolean {
  const normalized = val.trim();
  if (!normalized) return true;
  return placeholders.includes(normalized);
}

function getKlingApiKey(): string | null {
  const current = normalizeEnvSecret(process.env.KLING_API_KEY);
  if (!current || isPlaceholderSecret(current, ['MY_KLING_API_KEY', 'MY_KLING_ACCESS_KEY'])) {
    refreshEnvFromDotenv();
  }
  const raw = normalizeEnvSecret(process.env.KLING_API_KEY);
  if (isPlaceholderSecret(raw, ['MY_KLING_API_KEY', 'MY_KLING_ACCESS_KEY'])) {
    return null;
  }
  return raw;
}

function getAiportApiKey(): string | null {
  const current = normalizeEnvSecret(process.env.AIPORT_API_KEY);
  if (!current || isPlaceholderSecret(current, ['MY_AIPORT_API_KEY'])) {
    refreshEnvFromDotenv();
  }
  const raw = normalizeEnvSecret(process.env.AIPORT_API_KEY);
  if (isPlaceholderSecret(raw, ['MY_AIPORT_API_KEY'])) {
    return null;
  }
  return raw;
}

const jobs = new Map<string, VideoJob>();

let activeProvider: VideoProviderId = 'aiport';
let activeKlingModelId: KlingModelId = KLING_DEFAULT_MODEL_ID;
let activeBigModelModelId: BigModelModelId = BIGMODEL_MINIMAX_MODEL_ID;
let bigmodelLiveBalanceUsd: number | null = null;

let aiportKeyVerified = false;
let aiportTestedAt: string | null = null;
let aiportLastError: ApiErrorInfo | null = null;
let aiportBalanceIdr: number | null = null;
let aiportLowBalanceThresholdIdr: number | null = null;

let keyVerified = false;
let testedAt: string | null = null;
let lastError: ApiErrorInfo | null = null;

let klingKeyVerified = false;
let klingTestedAt: string | null = null;
let klingLastError: ApiErrorInfo | null = null;

let bigmodelKeyVerified = false;
let bigmodelTestedAt: string | null = null;
let bigmodelLastError: ApiErrorInfo | null = null;

let ffmpegAvailable = false;

let ledger: LedgerState = {
  creditsConsumed: 0,
  totalClipsGenerated: 0,
  totalFilmsAssembled: 0,
  totalSecondsRendered: 0,
  totalFailedRequests: 0,
  clips: [],
  films: [],
  events: [],
};

async function ensureDirectories(): Promise<void> {
  await fsp.mkdir(CLIPS_DIR, { recursive: true });
  await fsp.mkdir(FILMS_DIR, { recursive: true });
  await fsp.mkdir(FRAMES_DIR, { recursive: true });
  await fsp.mkdir(PORTRAITS_DIR, { recursive: true });
  await fsp.mkdir(STORYBOARDS_DIR, { recursive: true });
}

async function loadLedger(): Promise<void> {
  try {
    const raw = await fsp.readFile(LEDGER_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LedgerState>;
    ledger = {
      creditsConsumed: Number(parsed.creditsConsumed) || 0,
      totalClipsGenerated: Number(parsed.totalClipsGenerated) || 0,
      totalFilmsAssembled: Number(parsed.totalFilmsAssembled) || 0,
      totalSecondsRendered: Number(parsed.totalSecondsRendered) || 0,
      totalFailedRequests: Number(parsed.totalFailedRequests) || 0,
      clips: Array.isArray(parsed.clips) ? parsed.clips : [],
      films: Array.isArray(parsed.films) ? parsed.films : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
    };
  } catch {
    await saveLedger();
  }
}

async function saveLedger(): Promise<void> {
  await fsp.writeFile(LEDGER_PATH, JSON.stringify(ledger, null, 2), 'utf8');
}

async function loadJobs(): Promise<void> {
  try {
    const raw = await fsp.readFile(JOBS_PATH, 'utf8');
    const parsed = JSON.parse(raw) as VideoJob[];
    if (Array.isArray(parsed)) {
      for (const job of parsed) {
        if (job && typeof job.id === 'string') {
          jobs.set(job.id, { ...job, downloading: false });
        }
      }
    }
  } catch {
    // No saved jobs yet
  }
}

async function saveJobs(): Promise<void> {
  const list = Array.from(jobs.values())
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, 50)
    .map(({ downloading: _downloading, ...rest }) => rest);
  await fsp.writeFile(JOBS_PATH, JSON.stringify(list, null, 2), 'utf8');
}

interface PersistedCharacterLockState {
  isLocked: boolean;
  identityLocked: boolean;
  appearanceLocked: boolean;
  wardrobeLocked: boolean;
  voicePersonalityLocked: boolean;
  lockedAt?: string;
  lastUnlockedAt?: string;
}

interface PersistedCharacterRecord {
  id: string;
  name: string;
  role: string;
  ageAndBuild: string;
  portraitUrl?: string;
  visualLockPrompt: string;
  wardrobeLock: string;
  hairAndMakeupLock: string;
  vocalCadence: string;
  psychologicalArc: string;
  keyProps: string[];
  continuityLock: PersistedCharacterLockState;
  updatedAt: string;
}

const characterRegistry = new Map<string, PersistedCharacterRecord>();

const CANONICAL_CHARACTER_SEED: PersistedCharacterRecord[] = [
  {
    id: 'char-elena',
    name: 'Dr. Elena Vance',
    role: 'Lead — Chief Diplomatic Strategist',
    ageAndBuild: '42, composed posture, sharp observant gaze',
    portraitUrl: '/src/assets/images/char_elena_vance_1796021708537.jpg',
    visualLockPrompt:
      '42-year-old woman with auburn-brunette shoulder-length hair, composed porcelain complexion, subtle Rembrandt warm key lighting',
    wardrobeLock:
      'Tailored midnight-navy double-breasted wool coat with small brushed gold diplomatic lapel crest',
    hairAndMakeupLock: 'Clean side-parted auburn hair, minimal natural matte finish, zero flyaways',
    vocalCadence: 'Measured baritone-alto, deliberate 0.6s pauses before decisive nouns',
    psychologicalArc: 'Moves from institutional deference to sovereign moral authority.',
    keyProps: ['Brass Fountain Pen', 'Encrypted Diplomatic Folio'],
    continuityLock: {
      isLocked: true,
      identityLocked: true,
      appearanceLocked: true,
      wardrobeLocked: true,
      voicePersonalityLocked: true,
      lockedAt: '2026-01-01T00:00:00.000Z',
    },
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'char-thorne',
    name: 'Marcus Thorne',
    role: 'Co-Lead — Director of Protocol Security',
    ageAndBuild: '50, silver-templed hair, rigid military bearing',
    portraitUrl: '/src/assets/images/char_marcus_thorne_1796021708631.jpg',
    visualLockPrompt:
      '50-year-old man with silver-flecked dark hair, weathered brow, charcoal three-piece suit over navy shirt and tie',
    wardrobeLock:
      'Charcoal wool three-piece suit, dark navy silk tie, brushed silver signet ring on left hand',
    hairAndMakeupLock: 'Neatly combed silver-gray temples, faint evening stubble',
    vocalCadence: 'Low, clipped, economical phrasing with minimal inflection',
    psychologicalArc: 'Shifts from guarding secrets to entrusting the truth to Elena.',
    keyProps: ['Classified Leather Dossier', 'Mechanical Chronograph Watch'],
    continuityLock: {
      isLocked: true,
      identityLocked: true,
      appearanceLocked: true,
      wardrobeLocked: true,
      voicePersonalityLocked: true,
      lockedAt: '2026-01-01T00:00:00.000Z',
    },
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'char-kael',
    name: 'Ambassador Julian Kael',
    role: 'Antagonist — Senior Trade Envoy',
    ageAndBuild: '58, tall, silver-bearded, aristocratic poise',
    visualLockPrompt:
      '58-year-old silver-bearded diplomat in bespoke black overcoat with subtle gold pocket square, crisp studio rim light',
    wardrobeLock: 'Obsidian cashmere overcoat over midnight tuxedo jacket, gold cufflinks',
    hairAndMakeupLock: 'Trimmed silver beard, swept-back hair',
    vocalCadence: 'Velvet diplomatic cadence, unhurried, condescending warmth',
    psychologicalArc: 'Unravels quietly when his procedural alibi fails.',
    keyProps: ['Wax Seal Stamp', 'Ivory Letter Opener'],
    continuityLock: {
      isLocked: true,
      identityLocked: true,
      appearanceLocked: true,
      wardrobeLocked: true,
      voicePersonalityLocked: true,
      lockedAt: '2026-01-01T00:00:00.000Z',
    },
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function sanitizeSafePortraitUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith('/api/assets/portraits/')) {
    const fileName = trimmed.slice('/api/assets/portraits/'.length).split('?')[0];
    if (!isSafePortraitFilename(fileName)) return undefined;
    const resolved = resolveConfinedFile(PORTRAITS_DIR, fileName);
    if (!resolved || !fs.existsSync(resolved)) return undefined;
    return `/api/assets/portraits/${fileName}`;
  }

  if (trimmed.startsWith('/src/assets/images/')) {
    const relName = trimmed.slice('/src/assets/images/'.length).split('?')[0];
    const resolved = resolveConfinedFile(ASSET_IMAGES_DIR, relName);
    if (!resolved || !fs.existsSync(resolved)) return undefined;
    return `/src/assets/images/${relName}`;
  }

  if (trimmed.startsWith('/assets/')) {
    const relName = trimmed.slice('/assets/'.length).split('?')[0];
    const resolved = resolveConfinedFile(PUBLIC_ASSETS_DIR, relName);
    if (!resolved || !fs.existsSync(resolved)) return undefined;
    return `/assets/${relName}`;
  }

  return undefined;
}

function normalizePersistedLock(
  lockInput?: Partial<PersistedCharacterLockState> | null
): PersistedCharacterLockState {
  const isLocked = lockInput?.isLocked !== false;
  return {
    isLocked,
    identityLocked: lockInput?.identityLocked ?? isLocked,
    appearanceLocked: lockInput?.appearanceLocked ?? isLocked,
    wardrobeLocked: lockInput?.wardrobeLocked ?? isLocked,
    voicePersonalityLocked: lockInput?.voicePersonalityLocked ?? isLocked,
    ...(typeof lockInput?.lockedAt === 'string' ? { lockedAt: lockInput.lockedAt } : {}),
    ...(typeof lockInput?.lastUnlockedAt === 'string'
      ? { lastUnlockedAt: lockInput.lastUnlockedAt }
      : {}),
  };
}

function sanitizeCharacterRecordInput(
  id: string,
  input: Record<string, unknown>,
  fallback?: PersistedCharacterRecord
): PersistedCharacterRecord {
  const cleanStr = (val: unknown, fb = '', maxLen = 1200) =>
    typeof val === 'string' && val.trim() ? val.trim().slice(0, maxLen) : fb;
  const cleanProps = Array.isArray(input.keyProps)
    ? input.keyProps
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim().slice(0, 120))
        .slice(0, 20)
    : fallback?.keyProps ?? [];

  const explicitPortraitProvided = Object.prototype.hasOwnProperty.call(input, 'portraitUrl');
  const portraitUrl = explicitPortraitProvided
    ? sanitizeSafePortraitUrl(input.portraitUrl)
    : fallback?.portraitUrl;

  const lockInput =
    input.continuityLock && typeof input.continuityLock === 'object'
      ? (input.continuityLock as Partial<PersistedCharacterLockState>)
      : fallback?.continuityLock;

  return {
    id,
    name: cleanStr(input.name, fallback?.name ?? 'Unnamed Character', 160),
    role: cleanStr(input.role, fallback?.role ?? 'Supporting Principal', 160),
    ageAndBuild: cleanStr(input.ageAndBuild, fallback?.ageAndBuild ?? 'Adult, poised bearing', 240),
    ...(portraitUrl ? { portraitUrl } : {}),
    visualLockPrompt: cleanStr(
      input.visualLockPrompt,
      fallback?.visualLockPrompt ?? 'Cinematic studio portrait, realistic skin detail, Rembrandt lighting',
      1200
    ),
    wardrobeLock: cleanStr(input.wardrobeLock, fallback?.wardrobeLock ?? 'Tailored dark navy attire', 1200),
    hairAndMakeupLock: cleanStr(
      input.hairAndMakeupLock,
      fallback?.hairAndMakeupLock ?? 'Natural matte finish, clean grooming',
      600
    ),
    vocalCadence: cleanStr(
      input.vocalCadence,
      fallback?.vocalCadence ?? 'Measured conversational pacing',
      600
    ),
    psychologicalArc: cleanStr(
      input.psychologicalArc,
      fallback?.psychologicalArc ?? 'Consistent dramatic arc and behavioral restraint.',
      800
    ),
    keyProps: cleanProps,
    continuityLock: normalizePersistedLock(lockInput),
    updatedAt: new Date().toISOString(),
  };
}

const KAEL_KNOWN_PORTRAIT_FILE = 'portrait_1796316975999_bht1cw.png';
const COSMICON_EXCLUSIVE_PORTRAIT_URLS = new Set([
  '/api/assets/portraits/portrait_1796325853077_x0fiau.jpg',
]);

function isCosmiconRegistryRecord(rec: Pick<PersistedCharacterRecord, 'id' | 'name'>): boolean {
  return rec.id === 'char-1796325857503' || /^cosmicon$/i.test(rec.name.trim());
}

function isPortraitAssignedToOtherCharacter(portraitUrl: string, targetCharacterId: string): PersistedCharacterRecord | undefined {
  if (!portraitUrl.startsWith('/api/assets/portraits/')) return undefined;
  for (const rec of characterRegistry.values()) {
    if (rec.id !== targetCharacterId && rec.portraitUrl === portraitUrl) {
      return rec;
    }
  }
  return undefined;
}

async function detectExistingKaelPortraitUrl(): Promise<string | undefined> {
  // ONLY bind Kael's own known saved portrait file if it exists on disk and is not assigned to another character.
  // Never fall back to picking an arbitrary portrait from PORTRAITS_DIR (prevents cross-assigning COSMICON's sheet).
  const knownPath = resolveConfinedFile(PORTRAITS_DIR, KAEL_KNOWN_PORTRAIT_FILE);
  if (!knownPath || !fs.existsSync(knownPath)) {
    return undefined;
  }
  const candidateUrl = `/api/assets/portraits/${KAEL_KNOWN_PORTRAIT_FILE}`;
  if (COSMICON_EXCLUSIVE_PORTRAIT_URLS.has(candidateUrl)) {
    return undefined;
  }
  const otherOwner = isPortraitAssignedToOtherCharacter(candidateUrl, 'char-kael');
  if (otherOwner) {
    return undefined;
  }
  return candidateUrl;
}

async function repairCharacterPortraitCrossAssignments(): Promise<boolean> {
  let repaired = false;
  const cosmiconUrls = new Set<string>(COSMICON_EXCLUSIVE_PORTRAIT_URLS);
  const nonKaelUploadedOwners = new Map<string, string>();

  for (const rec of characterRegistry.values()) {
    if (rec.portraitUrl && isCosmiconRegistryRecord(rec)) {
      cosmiconUrls.add(rec.portraitUrl);
      nonKaelUploadedOwners.set(rec.portraitUrl, rec.id);
    }
  }
  for (const rec of characterRegistry.values()) {
    if (
      rec.id !== 'char-kael' &&
      rec.portraitUrl &&
      rec.portraitUrl.startsWith('/api/assets/portraits/') &&
      !nonKaelUploadedOwners.has(rec.portraitUrl)
    ) {
      nonKaelUploadedOwners.set(rec.portraitUrl, rec.id);
    }
  }

  for (const [id, rec] of characterRegistry.entries()) {
    if (isCosmiconRegistryRecord(rec)) continue;

    // Ensure Elena & Thorne preserve their canonical portraits
    if (id === 'char-elena' && (!rec.portraitUrl || cosmiconUrls.has(rec.portraitUrl))) {
      characterRegistry.set(id, {
        ...rec,
        portraitUrl: '/src/assets/images/char_elena_vance_1796021708537.jpg',
      });
      repaired = true;
      continue;
    }
    if (id === 'char-thorne' && (!rec.portraitUrl || cosmiconUrls.has(rec.portraitUrl))) {
      characterRegistry.set(id, {
        ...rec,
        portraitUrl: '/src/assets/images/char_marcus_thorne_1796021708631.jpg',
      });
      repaired = true;
      continue;
    }

    if (!rec.portraitUrl) continue;
    const owner = nonKaelUploadedOwners.get(rec.portraitUrl);
    const isCrossAssigned =
      cosmiconUrls.has(rec.portraitUrl) || (owner !== undefined && owner !== id);

    if (isCrossAssigned) {
      const next: PersistedCharacterRecord = { ...rec };
      if (id === 'char-kael') {
        const ownKael = await detectExistingKaelPortraitUrl();
        if (ownKael && !cosmiconUrls.has(ownKael)) {
          next.portraitUrl = ownKael;
        } else {
          delete next.portraitUrl;
        }
      } else {
        delete next.portraitUrl;
      }
      characterRegistry.set(id, next);
      repaired = true;
    }
  }

  return repaired;
}

async function saveCharacterRegistry(): Promise<void> {
  const records = Array.from(characterRegistry.values());
  await fsp.writeFile(CHARACTER_REGISTRY_PATH, JSON.stringify(records, null, 2), 'utf8');
}

async function loadCharacterRegistry(): Promise<void> {
  characterRegistry.clear();
  let needsSave = false;

  try {
    const raw = await fsp.readFile(CHARACTER_REGISTRY_PATH, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          const id = typeof rec.id === 'string' ? rec.id.trim() : '';
          if (id && isSafeId(id)) {
            characterRegistry.set(id, sanitizeCharacterRecordInput(id, rec));
          }
        }
      }
    }
  } catch {
    needsSave = true;
  }

  // Repair any previously cross-assigned portrait mappings before verifying canonical entries
  if (await repairCharacterPortraitCrossAssignments()) {
    needsSave = true;
  }

  // Non-destructively ensure the 3 canonical characters exist and retain their own saved portraits
  for (const canonical of CANONICAL_CHARACTER_SEED) {
    const existing = characterRegistry.get(canonical.id);
    if (!existing) {
      let portraitUrl = canonical.portraitUrl;
      if (canonical.id === 'char-kael' && !portraitUrl) {
        portraitUrl = await detectExistingKaelPortraitUrl();
      }
      characterRegistry.set(canonical.id, {
        ...canonical,
        ...(portraitUrl ? { portraitUrl } : {}),
      });
      needsSave = true;
    } else if (canonical.id === 'char-kael' && !existing.portraitUrl) {
      const detected = await detectExistingKaelPortraitUrl();
      if (detected) {
        characterRegistry.set(canonical.id, { ...existing, portraitUrl: detected });
        needsSave = true;
      }
    }
  }

  if (needsSave) {
    await saveCharacterRegistry();
  }
}

async function detectFfmpeg(): Promise<void> {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 3000 });
    ffmpegAvailable = true;
  } catch {
    ffmpegAvailable = false;
  }
}

function isAiportAuthFailureCode(code?: string): boolean {
  return (
    code === 'MISSING_API_KEY' ||
    code === 'PROVIDER_AUTH_ERROR' ||
    code === 'AIPORT_HTML_RESPONSE' ||
    code === 'AIPORT_NETWORK_ERROR'
  );
}

function resolveAiportConnectionState(): ConnectionState {
  if (!getAiportApiKey()) return 'not_configured';
  if (aiportLastError && (isAiportAuthFailureCode(aiportLastError.code) || !aiportKeyVerified)) {
    return 'error';
  }
  return aiportKeyVerified ? 'connected' : 'configured_untested';
}

function resolveAiportStatusLabel(): string {
  if (!getAiportApiKey()) return 'AIPORT_API_KEY NOT SET';
  if (aiportLastError && (isAiportAuthFailureCode(aiportLastError.code) || !aiportKeyVerified)) {
    return 'MINIMAX AUTH ERROR';
  }
  if (aiportKeyVerified) return 'MINIMAX CONNECTED';
  return 'MINIMAX KEY UNTESTED';
}

function isKlingAuthFailureCode(code?: string): boolean {
  return (
    code === 'MISSING_API_KEY' ||
    code === 'PROVIDER_AUTH_ERROR' ||
    code === 'KLING_HTML_RESPONSE' ||
    code === 'KLING_NETWORK_ERROR'
  );
}

function resolveKlingConnectionState(): ConnectionState {
  if (!getKlingApiKey()) return 'not_configured';
  if (klingLastError && (isKlingAuthFailureCode(klingLastError.code) || !klingKeyVerified)) {
    return 'error';
  }
  return klingKeyVerified ? 'connected' : 'configured_untested';
}

function resolveKlingStatusLabel(): string {
  if (!getKlingApiKey()) return 'KLING_API_KEY NOT SET';
  if (klingLastError && (isKlingAuthFailureCode(klingLastError.code) || !klingKeyVerified)) {
    return 'KLING AUTH ERROR';
  }
  if (klingKeyVerified) return 'KLING CONNECTED';
  return 'KLING KEY UNTESTED';
}

function resolveBigModelConnectionState(): ConnectionState {
  if (!getBigModelApiKey()) return 'not_configured';
  if (bigmodelLastError) return 'error';
  return bigmodelKeyVerified ? 'connected' : 'configured_untested';
}

function resolveBigModelStatusLabel(): string {
  if (!getBigModelApiKey()) return 'BIGMODEL_API_KEY NOT SET';
  if (bigmodelLastError) return 'BIGMODEL AUTH ERROR';
  if (bigmodelKeyVerified) return 'BIGMODEL CONNECTED';
  return 'BIGMODEL KEY UNTESTED';
}

function resolveConnectionState(): ConnectionState {
  if (activeProvider === 'aiport') {
    return resolveAiportConnectionState();
  }
  if (activeProvider === 'kling') {
    return resolveKlingConnectionState();
  }
  if (activeProvider === 'bigmodel') {
    return resolveBigModelConnectionState();
  }
  return getGeminiApiKey() ? 'free_tier_unavailable' : 'not_configured';
}

function isSafeId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{3,80}$/.test(id);
}

function resolveConfinedFile(baseDir: string, fileName: string): string | null {
  const resolved = path.resolve(baseDir, fileName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

function isSafePortraitFilename(fileName: string): boolean {
  return /^portrait_[a-zA-Z0-9_-]{3,80}\.(jpg|jpeg|png|webp)$/.test(fileName);
}

function isSafeStoryboardFilename(fileName: string): boolean {
  return /^sb_[a-zA-Z0-9_-]{3,120}\.(jpg|jpeg|png|webp)$/.test(fileName);
}

async function loadConfinedLocalImageBytes(
  rawUrl: string
): Promise<{ buffer: Buffer; mimeType: string; fileName: string } | null> {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/api/assets/portraits/')) {
    const fileName = trimmed.slice('/api/assets/portraits/'.length).split('?')[0];
    if (!isSafePortraitFilename(fileName)) return null;
    const resolved = resolveConfinedFile(PORTRAITS_DIR, fileName);
    if (!resolved || !fs.existsSync(resolved)) return null;
    return { buffer: await fsp.readFile(resolved), mimeType: inferImageMime(resolved), fileName };
  }

  if (trimmed.startsWith('/api/assets/storyboards/')) {
    const fileName = trimmed.slice('/api/assets/storyboards/'.length).split('?')[0];
    if (!isSafeStoryboardFilename(fileName)) return null;
    const resolved = resolveConfinedFile(STORYBOARDS_DIR, fileName);
    if (!resolved || !fs.existsSync(resolved)) return null;
    return { buffer: await fsp.readFile(resolved), mimeType: inferImageMime(resolved), fileName };
  }

  if (trimmed.startsWith('/src/assets/images/')) {
    const relName = trimmed.slice('/src/assets/images/'.length).split('?')[0];
    const resolved = resolveConfinedFile(ASSET_IMAGES_DIR, relName);
    if (!resolved || !fs.existsSync(resolved)) return null;
    return {
      buffer: await fsp.readFile(resolved),
      mimeType: inferImageMime(resolved),
      fileName: path.basename(resolved),
    };
  }

  if (trimmed.startsWith('/assets/')) {
    const relName = trimmed.slice('/assets/'.length).split('?')[0];
    const resolved = resolveConfinedFile(PUBLIC_ASSETS_DIR, relName);
    if (!resolved || !fs.existsSync(resolved)) return null;
    return {
      buffer: await fsp.readFile(resolved),
      mimeType: inferImageMime(resolved),
      fileName: path.basename(resolved),
    };
  }

  return null;
}

function detectPortraitFormatFromBytes(
  buffer: Buffer
): { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' } | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

async function probeVideoDuration(clipPath: string, fallbackSec: number): Promise<number> {
  if (!ffmpegAvailable) return fallbackSec;
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        clipPath,
      ],
      { timeout: 5000 }
    );
    const parsed = parseFloat(stdout.trim());
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 10) / 10 : fallbackSec;
  } catch {
    return fallbackSec;
  }
}

async function probeHasAudio(clipPath: string): Promise<boolean> {
  if (!ffmpegAvailable) return false;
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', clipPath],
      { timeout: 5000 }
    );
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

async function streamVideoFile(
  req: express.Request,
  res: express.Response,
  filePath: string,
  downloadFilename?: string
): Promise<void> {
  try {
    const stat = await fsp.stat(filePath);
    if (downloadFilename) {
      res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(stat.size));
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start >= stat.size || end >= stat.size) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunkSize),
        'Content-Type': 'video/mp4',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': String(stat.size),
        'Accept-Ranges': 'bytes',
        'Content-Type': 'video/mp4',
      });
      fs.createReadStream(filePath).pipe(res);
    }
  } catch {
    res.status(404).json({ error: 'Video file not found on disk.' });
  }
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
    return true;
  }
  const m172 = /^172\.(\d{1,3})\./.exec(host);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
    return true;
  }
  return false;
}

function inferImageMime(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

async function resolveFirstFrameImageInput(rawInput: string): Promise<string> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('First-frame image input is empty.');
  }

  if (trimmed.startsWith('data:image/')) {
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
      throw new Error('First-frame data URL must be a base64-encoded PNG, JPEG, or WebP image.');
    }
    if (trimmed.length > 14 * 1024 * 1024) {
      throw new Error('First-frame image exceeds the 10 MB payload limit.');
    }
    return trimmed.replace(/\s+/g, '');
  }

  if (trimmed.startsWith('/src/assets/images/')) {
    const relName = trimmed.slice('/src/assets/images/'.length);
    const resolved = resolveConfinedFile(ASSET_IMAGES_DIR, relName);
    if (!resolved || !fs.existsSync(resolved)) {
      throw new Error(`Storyboard or character image not found: ${relName}`);
    }
    const buf = await fsp.readFile(resolved);
    return `data:${inferImageMime(resolved)};base64,${buf.toString('base64')}`;
  }

  if (trimmed.startsWith('/assets/')) {
    const relName = trimmed.slice('/assets/'.length);
    const resolved = resolveConfinedFile(PUBLIC_ASSETS_DIR, relName);
    if (!resolved || !fs.existsSync(resolved)) {
      throw new Error(`Studio asset image not found: ${relName}`);
    }
    const buf = await fsp.readFile(resolved);
    return `data:${inferImageMime(resolved)};base64,${buf.toString('base64')}`;
  }

  if (trimmed.startsWith('/api/videos/frames/')) {
    const clipId = trimmed.slice('/api/videos/frames/'.length).split('?')[0];
    if (!isSafeId(clipId)) {
      throw new Error('Invalid ending frame reference identifier.');
    }
    const framePath = resolveConfinedFile(FRAMES_DIR, `${clipId}-end.jpg`);
    if (!framePath || !fs.existsSync(framePath)) {
      throw new Error(`Ending frame for clip ${clipId} was not found on disk.`);
    }
    const buf = await fsp.readFile(framePath);
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  }

  if (trimmed.startsWith('/api/assets/portraits/')) {
    const fileName = trimmed.slice('/api/assets/portraits/'.length).split('?')[0];
    if (!isSafePortraitFilename(fileName)) {
      throw new Error('Invalid character portrait file reference.');
    }
    const portraitPath = resolveConfinedFile(PORTRAITS_DIR, fileName);
    if (!portraitPath || !fs.existsSync(portraitPath)) {
      throw new Error(`Uploaded character portrait ${fileName} was not found on disk.`);
    }
    const buf = await fsp.readFile(portraitPath);
    return `data:${inferImageMime(portraitPath)};base64,${buf.toString('base64')}`;
  }

  if (trimmed.startsWith('/api/assets/storyboards/')) {
    const fileName = trimmed.slice('/api/assets/storyboards/'.length).split('?')[0];
    if (!isSafeStoryboardFilename(fileName)) {
      throw new Error('Invalid storyboard image file reference.');
    }
    const sbPath = resolveConfinedFile(STORYBOARDS_DIR, fileName);
    if (!sbPath || !fs.existsSync(sbPath)) {
      throw new Error(`Generated storyboard image ${fileName} was not found on disk.`);
    }
    const buf = await fsp.readFile(sbPath);
    return `data:${inferImageMime(sbPath)};base64,${buf.toString('base64')}`;
  }

  if (trimmed.startsWith('https://')) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('Invalid HTTPS first-frame image URL.');
    }
    if (parsed.protocol !== 'https:' || isPrivateOrLocalHostname(parsed.hostname)) {
      throw new Error('First-frame image URL must be a public HTTPS address.');
    }
    return parsed.toString();
  }

  throw new Error(
    'Unsupported first-frame image source. Use a project storyboard/character asset, previous shot end frame, data URL, or public HTTPS URL.'
  );
}

function mapAspectRatioForBigModel(raw: string): '16:9' | '9:16' | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized === '16:9' || normalized.includes('16:9 landscape')) return '16:9';
  if (normalized === '9:16' || normalized.includes('9:16 vertical')) return '9:16';
  return null;
}

function isHtmlPayload(contentType: string, rawText: string): boolean {
  const ct = contentType.toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml+xml')) {
    return true;
  }
  const trimmed = rawText.trimStart();
  return /^<!doctype\b/i.test(trimmed) || /^<html[\s>]/i.test(trimmed);
}

function summarizeHtmlPayload(rawHtml: string): string {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(rawHtml);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
  const stripped = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const preview = stripped.slice(0, 220);
  if (title && preview && !preview.toLowerCase().includes(title.toLowerCase())) {
    return `${title} — ${preview}`;
  }
  return title || preview || 'HTML error page returned';
}

interface ParsedUpstreamResponse {
  httpStatus: number;
  contentType: string;
  isHtml: boolean;
  isJson: boolean;
  data: unknown;
  rawSnippet: string;
}

async function readUpstreamResponse(res: Response): Promise<ParsedUpstreamResponse> {
  const contentType = (res.headers.get('content-type') || '').trim();
  const rawText = await res.text();
  const html = isHtmlPayload(contentType, rawText);

  if (html) {
    const summary = summarizeHtmlPayload(rawText);
    return {
      httpStatus: res.status,
      contentType,
      isHtml: true,
      isJson: false,
      data: { htmlSummary: summary },
      rawSnippet: summary,
    };
  }

  if (!rawText.trim()) {
    return {
      httpStatus: res.status,
      contentType,
      isHtml: false,
      isJson: false,
      data: null,
      rawSnippet: '',
    };
  }

  try {
    const parsed = JSON.parse(rawText) as unknown;
    return {
      httpStatus: res.status,
      contentType,
      isHtml: false,
      isJson: true,
      data: parsed,
      rawSnippet: rawText.slice(0, 400),
    };
  } catch {
    return {
      httpStatus: res.status,
      contentType,
      isHtml: false,
      isJson: false,
      data: rawText.slice(0, 400),
      rawSnippet: rawText.slice(0, 400),
    };
  }
}

function extractBigModelErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === 'object') {
    const obj = body as Record<string, unknown>;
    if (typeof obj.htmlSummary === 'string' && obj.htmlSummary.trim()) return obj.htmlSummary.trim();
    if (obj.error && typeof obj.error === 'object') {
      const errObj = obj.error as Record<string, unknown>;
      if (typeof errObj.message === 'string' && errObj.message.trim()) return errObj.message.trim();
      if (typeof errObj.detail === 'string' && errObj.detail.trim()) return errObj.detail.trim();
    }
    if (typeof obj.error === 'string' && obj.error.trim()) return obj.error.trim();
    if (typeof obj.message === 'string' && obj.message.trim()) return obj.message.trim();
    if (typeof obj.detail === 'string' && obj.detail.trim()) return obj.detail.trim();
  }
  if (typeof body === 'string' && body.trim()) return body.trim().slice(0, 400);
  return fallback;
}

function mapBigModelError(
  httpStatus: number,
  responseBody: unknown,
  fallbackMessage: string,
  diagnostics?: VideoApiDiagnostics,
  parsedMeta?: { isHtml?: boolean; contentType?: string; endpointUrl?: string }
): ApiErrorInfo {
  if (parsedMeta?.isHtml) {
    const htmlSummary = extractBigModelErrorMessage(responseBody, fallbackMessage);
    const effectiveStatus = httpStatus === 200 ? 502 : httpStatus || 502;
    return {
      code: 'BIGMODEL_HTML_RESPONSE',
      httpStatus: effectiveStatus,
      message: `BigModel.io returned an HTML page instead of JSON (HTTP ${httpStatus}, Content-Type: ${
        parsedMeta.contentType || 'text/html'
      }): ${htmlSummary}`,
      actionRequired: `Verify the BigModel.io endpoint (${
        parsedMeta.endpointUrl || BIGMODEL_VIDEOS_ENDPOINT
      }) and retry. HTML responses usually indicate an upstream gateway error or invalid URL path.`,
      diagnostics,
    };
  }

  const message = extractBigModelErrorMessage(responseBody, fallbackMessage);
  const rawCode =
    responseBody &&
    typeof responseBody === 'object' &&
    (responseBody as Record<string, unknown>).error &&
    typeof (responseBody as Record<string, unknown>).error === 'object'
      ? String(((responseBody as Record<string, unknown>).error as Record<string, unknown>).code ?? '')
      : '';
  const rawType =
    responseBody &&
    typeof responseBody === 'object' &&
    (responseBody as Record<string, unknown>).error &&
    typeof (responseBody as Record<string, unknown>).error === 'object'
      ? String(((responseBody as Record<string, unknown>).error as Record<string, unknown>).type ?? '')
      : '';
  const combined = `${rawCode} ${rawType} ${message}`.toLowerCase();

  if (
    httpStatus === 402 ||
    /insufficient_balance|insufficient|balance|credit|payment required|top up|recharge|billing|exceeded your current quota/.test(
      combined
    )
  ) {
    return {
      code: 'INSUFFICIENT_BALANCE',
      httpStatus: httpStatus === 402 ? 402 : httpStatus || 402,
      message: `BigModel.io insufficient balance: ${message}`,
      actionRequired:
        'Check your BigModel.io account balance or API spending limit on bigmodel.io and add funds before retrying video generation.',
      diagnostics,
    };
  }

  if (httpStatus === 401 || httpStatus === 403) {
    return {
      code: 'PROVIDER_AUTH_ERROR',
      httpStatus,
      message: `BigModel.io authentication failed: ${message}`,
      actionRequired:
        'Verify BIGMODEL_API_KEY in AI Studio Settings > Secrets is valid, enabled, and authorized for BigModel.io video models.',
      diagnostics,
    };
  }

  if (httpStatus === 429) {
    return {
      code: 'PROVIDER_RATE_LIMIT',
      httpStatus,
      message: `BigModel.io rate limit reached: ${message}`,
      actionRequired: 'Wait a moment for BigModel.io rate limits to reset before submitting another render.',
      diagnostics,
    };
  }

  if (httpStatus === 400 || httpStatus === 422) {
    const activeSpec = BIGMODEL_MODEL_CATALOG[
      (diagnostics?.model as BigModelModelId) in BIGMODEL_MODEL_CATALOG
        ? (diagnostics?.model as BigModelModelId)
        : BIGMODEL_MINIMAX_MODEL_ID
    ];
    return {
      code: 'BIGMODEL_VALIDATION_ERROR',
      httpStatus,
      message: `BigModel.io rejected request parameters: ${message}`,
      actionRequired: `Verify prompt text, first-frame image, duration (${activeSpec.minDurationSec}–${activeSpec.maxDurationSec}s for ${activeSpec.id}), resolution (480p or 720p), and aspect ratio (16:9 or 9:16).`,
      diagnostics,
    };
  }

  return {
    code: 'BIGMODEL_PROVIDER_ERROR',
    httpStatus: httpStatus || 502,
    message: `BigModel.io provider error: ${message}`,
    actionRequired: 'Inspect API Diagnostics for upstream details and retry.',
    diagnostics,
  };
}

function resolveRequestedBigModelModel(input: {
  model?: unknown;
  engine?: unknown;
}): BigModelModelSpec {
  const rawModel = typeof input.model === 'string' ? input.model.trim().toLowerCase() : '';
  const rawEngine = typeof input.engine === 'string' ? input.engine.trim().toLowerCase() : '';

  if (
    rawModel === BIGMODEL_GROK_FALLBACK_MODEL_ID ||
    rawEngine === 'bigmodel grok video 1.5' ||
    rawEngine.includes('grok')
  ) {
    return BIGMODEL_MODEL_CATALOG[BIGMODEL_GROK_FALLBACK_MODEL_ID];
  }

  if (rawModel === BIGMODEL_MINIMAX_MODEL_ID || rawEngine.includes('minimax')) {
    return BIGMODEL_MODEL_CATALOG[BIGMODEL_MINIMAX_MODEL_ID];
  }

  // Always default to MiniMax H3; never automatically switch to Grok fallback
  return BIGMODEL_MODEL_CATALOG[BIGMODEL_MINIMAX_MODEL_ID];
}

function computeLocalEstimatedCostUsd(
  modelSpec: BigModelModelSpec,
  resolution: '480p' | '720p',
  durationSec: number
): number {
  const rate = modelSpec.ratesPerSecUsd[resolution] ?? modelSpec.ratesPerSecUsd['480p'];
  return Number((rate * durationSec).toFixed(4));
}

async function fetchBigModelUsage(apiKey: string): Promise<{
  ok: boolean;
  remainingUsd: number | null;
  parsed: ParsedUpstreamResponse;
}> {
  const res = await fetch(BIGMODEL_USAGE_ENDPOINT, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });
  const parsed = await readUpstreamResponse(res);
  if (!res.ok || parsed.isHtml || !parsed.isJson) {
    return { ok: false, remainingUsd: null, parsed };
  }
  const obj = (parsed.data && typeof parsed.data === 'object' ? parsed.data : {}) as Record<
    string,
    unknown
  >;
  const rawRemaining =
    typeof obj.remaining === 'number'
      ? obj.remaining
      : typeof obj.balance === 'number'
      ? obj.balance
      : null;
  const remainingUsd =
    rawRemaining !== null && Number.isFinite(rawRemaining)
      ? Number(rawRemaining.toFixed(4))
      : null;
  if (remainingUsd !== null) {
    bigmodelLiveBalanceUsd = remainingUsd;
  }
  return { ok: true, remainingUsd, parsed };
}

interface PreGenerationCostCheckResult {
  allowed: boolean;
  estimatedCostUsd: number;
  ratePerSecUsd: number;
  availableBalanceUsd: number;
  liveBalanceUsd: number | null;
  error?: ApiErrorInfo;
}

async function runBigModelPreGenerationCostCheck(params: {
  apiKey: string;
  modelSpec: BigModelModelSpec;
  resolution: '480p' | '720p';
  durationSec: number;
  upstreamPayload?: Record<string, unknown>;
  sanitizedRequestPreview?: Record<string, unknown>;
  verifyUpstream: boolean;
}): Promise<PreGenerationCostCheckResult> {
  const {
    apiKey,
    modelSpec,
    resolution,
    durationSec,
    upstreamPayload,
    sanitizedRequestPreview,
    verifyUpstream,
  } = params;

  const ratePerSecUsd = modelSpec.ratesPerSecUsd[resolution] ?? modelSpec.ratesPerSecUsd['480p'];
  const localEstimatedCostUsd = computeLocalEstimatedCostUsd(modelSpec, resolution, durationSec);

  // Strict Hard Gate #1: NEVER allow any request whose estimated cost exceeds USD 0.10
  if (localEstimatedCostUsd > MAX_ALLOWED_BALANCE_USD + 1e-9) {
    return {
      allowed: false,
      estimatedCostUsd: localEstimatedCostUsd,
      ratePerSecUsd,
      availableBalanceUsd: MAX_ALLOWED_BALANCE_USD,
      liveBalanceUsd: bigmodelLiveBalanceUsd,
      error: {
        code: 'COST_EXCEEDS_BALANCE_CAP',
        httpStatus: 402,
        message: `Blocked before dispatch: estimated cost $${localEstimatedCostUsd.toFixed(
          2
        )} USD (${durationSec}s × $${ratePerSecUsd.toFixed(2)}/s on ${modelSpec.id} @ ${resolution}) exceeds the $${MAX_ALLOWED_BALANCE_USD.toFixed(
          2
        )} USD available balance limit.`,
        actionRequired:
          'Keep duration at 5s and resolution at 480p on minimax-h3 ($0.10 USD total) to stay within the $0.10 USD spending cap. Auto top-up is disabled.',
        diagnostics: {
          model: modelSpec.id,
          sdkMethod: 'Pre-Flight Cost Guard (Blocked Locally — $0 Charged)',
          upstreamRequest: sanitizedRequestPreview ?? {
            model: modelSpec.id,
            resolution,
            seconds: durationSec,
          },
          upstreamHttpStatus: 402,
          upstreamResponseBody: {
            estimatedCostUsd: localEstimatedCostUsd,
            maxAllowedBalanceUsd: MAX_ALLOWED_BALANCE_USD,
            blockedBeforeNetworkCall: true,
          },
        },
      },
    };
  }

  if (!verifyUpstream) {
    return {
      allowed: true,
      estimatedCostUsd: localEstimatedCostUsd,
      ratePerSecUsd,
      availableBalanceUsd: MAX_ALLOWED_BALANCE_USD,
      liveBalanceUsd: bigmodelLiveBalanceUsd,
    };
  }

  // Non-billable usage check: GET /v1/usage
  let usageResult: Awaited<ReturnType<typeof fetchBigModelUsage>>;
  try {
    usageResult = await fetchBigModelUsage(apiKey);
  } catch (err) {
    return {
      allowed: false,
      estimatedCostUsd: localEstimatedCostUsd,
      ratePerSecUsd,
      availableBalanceUsd: MAX_ALLOWED_BALANCE_USD,
      liveBalanceUsd: bigmodelLiveBalanceUsd,
      error: {
        code: 'BIGMODEL_NETWORK_ERROR',
        httpStatus: 502,
        message: `Unable to verify BigModel.io account balance before generation: ${
          err instanceof Error ? err.message : 'Network error'
        }`,
        actionRequired: 'Check outbound connectivity to bigmodel.io and retry.',
      },
    };
  }

  if (!usageResult.ok) {
    return {
      allowed: false,
      estimatedCostUsd: localEstimatedCostUsd,
      ratePerSecUsd,
      availableBalanceUsd: MAX_ALLOWED_BALANCE_USD,
      liveBalanceUsd: bigmodelLiveBalanceUsd,
      error: mapBigModelError(
        usageResult.parsed.httpStatus,
        usageResult.parsed.data,
        `BigModel.io balance pre-check failed (HTTP ${usageResult.parsed.httpStatus}).`,
        {
          model: modelSpec.id,
          sdkMethod: `GET ${BIGMODEL_USAGE_ENDPOINT}`,
          upstreamRequest: sanitizedRequestPreview ?? {},
          upstreamHttpStatus: usageResult.parsed.httpStatus,
          upstreamResponseBody: usageResult.parsed.data,
        },
        {
          isHtml: usageResult.parsed.isHtml,
          contentType: usageResult.parsed.contentType,
          endpointUrl: BIGMODEL_USAGE_ENDPOINT,
        }
      ),
    };
  }

  const effectiveBalanceCap =
    usageResult.remainingUsd !== null
      ? Math.min(MAX_ALLOWED_BALANCE_USD, usageResult.remainingUsd)
      : MAX_ALLOWED_BALANCE_USD;

  if (localEstimatedCostUsd > effectiveBalanceCap + 1e-9) {
    return {
      allowed: false,
      estimatedCostUsd: localEstimatedCostUsd,
      ratePerSecUsd,
      availableBalanceUsd: effectiveBalanceCap,
      liveBalanceUsd: usageResult.remainingUsd,
      error: {
        code: 'INSUFFICIENT_BALANCE',
        httpStatus: 402,
        message: `Blocked before generation: estimated cost $${localEstimatedCostUsd.toFixed(
          2
        )} USD exceeds available balance ($${effectiveBalanceCap.toFixed(2)} USD).`,
        actionRequired:
          'Reduce clip duration/resolution or add funds manually on bigmodel.io. Auto top-up is disabled.',
        diagnostics: {
          model: modelSpec.id,
          sdkMethod: `GET ${BIGMODEL_USAGE_ENDPOINT}`,
          upstreamRequest: sanitizedRequestPreview ?? {},
          upstreamHttpStatus: usageResult.parsed.httpStatus,
          upstreamResponseBody: usageResult.parsed.data,
        },
      },
    };
  }

  // Non-billable upstream dry-run quote check: POST /v1/videos { ..., dry_run: true }
  if (upstreamPayload) {
    try {
      const quoteRes = await fetch(BIGMODEL_VIDEOS_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...upstreamPayload, dry_run: true }),
      });
      const parsedQuote = await readUpstreamResponse(quoteRes);
      if (!quoteRes.ok || parsedQuote.isHtml || !parsedQuote.isJson) {
        return {
          allowed: false,
          estimatedCostUsd: localEstimatedCostUsd,
          ratePerSecUsd,
          availableBalanceUsd: effectiveBalanceCap,
          liveBalanceUsd: usageResult.remainingUsd,
          error: mapBigModelError(
            quoteRes.status,
            parsedQuote.data,
            `BigModel.io pre-flight cost quote failed (HTTP ${quoteRes.status}).`,
            {
              model: modelSpec.id,
              sdkMethod: `POST ${BIGMODEL_VIDEOS_ENDPOINT} (dry_run=true)`,
              upstreamRequest: sanitizedRequestPreview ?? {},
              upstreamHttpStatus: quoteRes.status,
              upstreamResponseBody: parsedQuote.data,
            },
            {
              isHtml: parsedQuote.isHtml,
              contentType: parsedQuote.contentType,
              endpointUrl: BIGMODEL_VIDEOS_ENDPOINT,
            }
          ),
        };
      }

      const quoteObj = (
        parsedQuote.data && typeof parsedQuote.data === 'object' ? parsedQuote.data : {}
      ) as Record<string, unknown>;
      const quoteCost =
        typeof quoteObj.estimated_cost_usd === 'number' && Number.isFinite(quoteObj.estimated_cost_usd)
          ? Number(quoteObj.estimated_cost_usd.toFixed(4))
          : localEstimatedCostUsd;

      if (quoteCost > effectiveBalanceCap + 1e-9 || quoteCost > MAX_ALLOWED_BALANCE_USD + 1e-9) {
        return {
          allowed: false,
          estimatedCostUsd: quoteCost,
          ratePerSecUsd,
          availableBalanceUsd: effectiveBalanceCap,
          liveBalanceUsd: usageResult.remainingUsd,
          error: {
            code: 'COST_EXCEEDS_BALANCE_CAP',
            httpStatus: 402,
            message: `Blocked after dry-run quote: BigModel.io quoted $${quoteCost.toFixed(
              2
            )} USD, which exceeds the $${effectiveBalanceCap.toFixed(2)} USD balance cap.`,
            actionRequired:
              'Lower duration to 5s at 480p on minimax-h3 ($0.10 USD). No video task was created and $0 was charged.',
            diagnostics: {
              model: modelSpec.id,
              sdkMethod: `POST ${BIGMODEL_VIDEOS_ENDPOINT} (dry_run=true)`,
              upstreamRequest: sanitizedRequestPreview ?? {},
              upstreamHttpStatus: quoteRes.status,
              upstreamResponseBody: parsedQuote.data,
            },
          },
        };
      }

      return {
        allowed: true,
        estimatedCostUsd: quoteCost,
        ratePerSecUsd,
        availableBalanceUsd: effectiveBalanceCap,
        liveBalanceUsd: usageResult.remainingUsd,
      };
    } catch (err) {
      return {
        allowed: false,
        estimatedCostUsd: localEstimatedCostUsd,
        ratePerSecUsd,
        availableBalanceUsd: effectiveBalanceCap,
        liveBalanceUsd: usageResult.remainingUsd,
        error: {
          code: 'BIGMODEL_NETWORK_ERROR',
          httpStatus: 502,
          message: `Pre-flight dry-run quote request failed: ${
            err instanceof Error ? err.message : 'Network error'
          }`,
          actionRequired: 'Verify outbound connectivity to bigmodel.io and retry.',
        },
      };
    }
  }

  return {
    allowed: true,
    estimatedCostUsd: localEstimatedCostUsd,
    ratePerSecUsd,
    availableBalanceUsd: effectiveBalanceCap,
    liveBalanceUsd: usageResult.remainingUsd,
  };
}

async function extractEndingFrame(clipPath: string, clipId: string): Promise<string | null> {
  if (!ffmpegAvailable) return null;
  const framePath = resolveConfinedFile(FRAMES_DIR, `${clipId}-end.jpg`);
  if (!framePath) return null;
  try {
    await execFileAsync(
      'ffmpeg',
      ['-y', '-sseof', '-0.1', '-i', clipPath, '-frames:v', '1', '-q:v', '2', framePath],
      { timeout: 15000 }
    );
    if (fs.existsSync(framePath)) {
      return `/api/videos/frames/${clipId}`;
    }
  } catch {
    // Ending frame extraction is optional
  }
  return null;
}

function validateSafeHttpsUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' || isPrivateOrLocalHostname(parsed.hostname)) {
    throw new Error(`Blocked unsafe upstream URL host: ${parsed.hostname}`);
  }
  return parsed;
}

async function fetchBigModelMediaWithSafeRedirects(
  initialUrl: string,
  apiKey: string,
  sendAuthOnInitial: boolean
): Promise<{ res: Response; finalUrl: string }> {
  let currentUrl = validateSafeHttpsUrl(initialUrl);
  const initialOrigin = currentUrl.origin;

  for (let hop = 0; hop < 5; hop++) {
    const headers: Record<string, string> = {};
    if (sendAuthOnInitial && (hop === 0 || currentUrl.origin === initialOrigin)) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetch(currentUrl.toString(), {
      method: 'GET',
      headers,
      redirect: 'manual',
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        throw new Error(`Upstream redirect (${res.status}) missing Location header.`);
      }
      const nextUrl = new URL(location, currentUrl);
      currentUrl = validateSafeHttpsUrl(nextUrl.toString());
      continue;
    }

    return { res, finalUrl: currentUrl.toString() };
  }

  throw new Error('Too many redirects while downloading MP4 from BigModel.io.');
}

async function downloadBigModelVideo(
  job: VideoJob,
  taskId: string,
  apiKey: string,
  outputUrl?: string | null
): Promise<void> {
  if (job.downloading || job.status === 'completed') return;
  job.downloading = true;

  const contentEndpoint = `${BIGMODEL_VIDEOS_ENDPOINT}/${encodeURIComponent(taskId)}/content`;
  let targetUrl = contentEndpoint;
  let sendAuth = true;

  if (outputUrl && typeof outputUrl === 'string' && outputUrl.trim().startsWith('https://')) {
    try {
      const validated = validateSafeHttpsUrl(outputUrl.trim());
      targetUrl = validated.toString();
      sendAuth = validated.origin === new URL(BIGMODEL_VIDEOS_ENDPOINT).origin;
      job.videoUrl = targetUrl;
    } catch {
      targetUrl = contentEndpoint;
      sendAuth = true;
    }
  }

  try {
    job.progressPhase = 'Downloading rendered MP4 from BigModel.io...';
    job.progressPercent = 94;
    job.updatedAt = new Date().toISOString();

    let { res, finalUrl } = await fetchBigModelMediaWithSafeRedirects(targetUrl, apiKey, sendAuth);

    if (!res.ok && targetUrl !== contentEndpoint) {
      ({ res, finalUrl } = await fetchBigModelMediaWithSafeRedirects(contentEndpoint, apiKey, true));
    }

    if (!res.ok) {
      const parsedResp = await readUpstreamResponse(res);
      const errInfo = mapBigModelError(
        res.status,
        parsedResp.data,
        `Failed to download MP4 (${res.status})`,
        {
          model: job.model,
          sdkMethod: `GET ${finalUrl}`,
          upstreamRequest: { taskId },
          upstreamHttpStatus: res.status,
          upstreamResponseBody: parsedResp.data,
        },
        { isHtml: parsedResp.isHtml, contentType: parsedResp.contentType, endpointUrl: finalUrl }
      );
      job.status = 'failed';
      job.progressPhase = 'MP4 retrieval failed';
      job.progressPercent = 100;
      job.error = errInfo;
      job.updatedAt = new Date().toISOString();
      bigmodelLastError = errInfo;

      ledger.totalFailedRequests += 1;
      ledger.events.unshift({
        id: `evt_${Date.now()}`,
        timestamp: job.updatedAt,
        type: 'generation_error',
        projectId: job.projectId,
        shotCode: job.shotCode,
        engine: BIGMODEL_PROVIDER_LABEL,
        model: job.model,
        durationSec: 0,
        resolution: job.resolution,
        creditsCharged: 0,
        status: 'failed',
        detail: `${errInfo.code}: ${errInfo.message}`,
      });
      ledger.events = ledger.events.slice(0, 60);
      await saveLedger();
      await saveJobs();
      return;
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (
      contentType.includes('application/json') ||
      contentType.includes('text/html') ||
      contentType.startsWith('text/')
    ) {
      const textBody = await res.text();
      const summary = isHtmlPayload(contentType, textBody)
        ? summarizeHtmlPayload(textBody)
        : textBody.slice(0, 240);
      throw new Error(`BigModel.io returned non-video content (${contentType || 'unknown'}): ${summary}`);
    }

    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.length < 1024) {
      throw new Error('BigModel.io returned an empty or invalid MP4 payload.');
    }

    const headText = buffer.subarray(0, 64).toString('utf8').trimStart();
    if (/^<!doctype\b/i.test(headText) || /^<html[\s>]/i.test(headText)) {
      throw new Error('BigModel.io returned an HTML page instead of binary MP4 data.');
    }

    const clipId = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const clipPath = resolveConfinedFile(CLIPS_DIR, `${clipId}.mp4`);
    if (!clipPath) {
      throw new Error('Invalid output clip path.');
    }

    await fsp.writeFile(clipPath, buffer);
    try {
      await verifyMp4BinarySignature(buffer, clipPath);
    } catch (verifyErr) {
      await fsp.unlink(clipPath).catch(() => {});
      throw verifyErr;
    }

    const stat = await fsp.stat(clipPath);
    const actualDuration = await probeVideoDuration(clipPath, job.durationSec);
    const endFrameUrl = await extractEndingFrame(clipPath, clipId);

    const resolvedVideoUrl =
      job.videoUrl ||
      (outputUrl && typeof outputUrl === 'string' && outputUrl.trim().startsWith('https://')
        ? outputUrl.trim()
        : null) ||
      finalUrl;

    const clip: RenderedVideoClip = {
      id: clipId,
      projectId: job.projectId,
      sceneId: job.sceneId,
      shotCode: job.shotCode,
      provider: 'bigmodel',
      engine: job.engine,
      model: job.model,
      generationMode: 'image2video',
      audioEnabled: false,
      aspectRatio: job.aspectRatio,
      resolution: job.resolution,
      frameRate: '24fps',
      durationSec: actualDuration,
      prompt: job.prompt || '',
      interactionId: taskId,
      createdAt: new Date().toISOString(),
      fileSizeBytes: stat.size,
      creditsCharged: job.costUsd ?? job.estimatedCostUsd ?? 0,
      estimatedCostUsd: job.estimatedCostUsd ?? null,
      costUsd: job.costUsd ?? null,
      videoUrl: resolvedVideoUrl,
      streamUrl: `/api/videos/clips/${clipId}/stream`,
      downloadUrl: `/api/videos/clips/${clipId}/download`,
      endFrameUrl,
      referenceCount: job.referenceCount ?? 0,
      previousClipId: job.previousClipId ?? null,
    };

    job.status = 'completed';
    job.apiStatus = 'succeeded';
    job.videoUrl = resolvedVideoUrl;
    job.progressPhase = 'MP4 archived and ready for playback';
    job.progressPercent = 100;
    job.clip = clip;
    job.error = null;
    job.updatedAt = clip.createdAt;
    job.elapsedSec = Math.max(
      1,
      Math.round((Date.parse(job.updatedAt) - Date.parse(job.startedAt)) / 1000)
    );
    bigmodelLastError = null;

    ledger.totalClipsGenerated += 1;
    ledger.totalSecondsRendered = Math.round((ledger.totalSecondsRendered + actualDuration) * 10) / 10;
    ledger.clips.unshift(clip);
    ledger.events.unshift({
      id: `evt_${Date.now()}`,
      timestamp: clip.createdAt,
      type: 'video_generation',
      projectId: job.projectId,
      shotCode: job.shotCode,
      engine: BIGMODEL_PROVIDER_LABEL,
      model: job.model,
      durationSec: actualDuration,
      resolution: job.resolution,
      creditsCharged: job.costUsd ?? job.estimatedCostUsd ?? 0,
      status: 'success',
      detail: `Rendered ${actualDuration}s ${job.resolution} MP4 for Shot ${job.shotCode} via BigModel.io (${job.model}).`,
    });
    ledger.events = ledger.events.slice(0, 60);
    await saveLedger();
    await saveJobs();
  } catch (err) {
    const errInfo: ApiErrorInfo = {
      code: 'MP4_RETRIEVAL_FAILED',
      httpStatus: 502,
      message: err instanceof Error ? err.message : 'Unable to save MP4 video from BigModel.io.',
      actionRequired: 'Check network connectivity and retry fetching the completed task.',
    };
    job.status = 'failed';
    job.progressPhase = 'MP4 retrieval failed';
    job.progressPercent = 100;
    job.error = errInfo;
    job.updatedAt = new Date().toISOString();
    await saveJobs();
  } finally {
    job.downloading = false;
  }
}

async function syncBigModelJob(job: VideoJob, force = false): Promise<VideoJob> {
  if (job.provider !== 'bigmodel') return job;
  if (job.status === 'completed' || job.status === 'failed') return job;
  if (!job.interactionId || job.downloading) return job;

  const nowMs = Date.now();
  if (!force && job.lastPolledAtMs && nowMs - job.lastPolledAtMs < 3000) {
    job.elapsedSec = Math.max(0, Math.round((nowMs - Date.parse(job.startedAt)) / 1000));
    return job;
  }

  const apiKey = getBigModelApiKey();
  if (!apiKey) {
    job.status = 'failed';
    job.progressPhase = 'Missing BIGMODEL_API_KEY';
    job.progressPercent = 100;
    job.error = {
      code: 'MISSING_API_KEY',
      httpStatus: 400,
      message: 'BIGMODEL_API_KEY is not configured on the server.',
      actionRequired: 'Add BIGMODEL_API_KEY in AI Studio Settings > Secrets.',
    };
    job.updatedAt = new Date().toISOString();
    await saveJobs();
    return job;
  }

  job.lastPolledAtMs = nowMs;
  job.elapsedSec = Math.max(0, Math.round((nowMs - Date.parse(job.startedAt)) / 1000));
  const statusUrl = `${BIGMODEL_VIDEOS_ENDPOINT}/${encodeURIComponent(job.interactionId)}`;

  try {
    const res = await fetch(statusUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });

    const parsedResp = await readUpstreamResponse(res);

    if (!res.ok || parsedResp.isHtml || !parsedResp.isJson) {
      const errInfo = mapBigModelError(
        res.status,
        parsedResp.data,
        parsedResp.isHtml
          ? `BigModel.io status endpoint returned HTML (${res.status})`
          : `Status poll failed (${res.status})`,
        {
          model: job.model,
          sdkMethod: `GET ${statusUrl}`,
          upstreamRequest: { taskId: job.interactionId },
          upstreamHttpStatus: res.status,
          upstreamResponseBody: parsedResp.data,
        },
        { isHtml: parsedResp.isHtml, contentType: parsedResp.contentType, endpointUrl: statusUrl }
      );
      if (
        res.status === 401 ||
        res.status === 402 ||
        res.status === 403 ||
        res.status === 404 ||
        parsedResp.isHtml
      ) {
        job.status = 'failed';
        job.progressPhase = 'Task failed';
        job.progressPercent = 100;
        job.error = errInfo;
        job.updatedAt = new Date().toISOString();
        bigmodelLastError = errInfo;
        await saveJobs();
      }
      return job;
    }

    const body = (parsedResp.data && typeof parsedResp.data === 'object' ? parsedResp.data : {}) as Record<
      string,
      unknown
    >;
    const rawStatus = String(body.status || body.state || '').toLowerCase();
    job.apiStatus = rawStatus || job.apiStatus;
    job.updatedAt = new Date().toISOString();

    if (typeof body.estimated_cost_usd === 'number' && Number.isFinite(body.estimated_cost_usd)) {
      job.estimatedCostUsd = Number(body.estimated_cost_usd.toFixed(4));
    }
    if (typeof body.cost_usd === 'number' && Number.isFinite(body.cost_usd)) {
      job.costUsd = Number(body.cost_usd.toFixed(4));
    }

    const outputObj =
      body.output && typeof body.output === 'object' ? (body.output as Record<string, unknown>) : null;
    const outputUrl =
      (outputObj && typeof outputObj.url === 'string' ? outputObj.url : null) ||
      (typeof body.video_url === 'string' ? body.video_url : null);
    if (outputUrl && outputUrl.trim().startsWith('https://')) {
      job.videoUrl = outputUrl.trim();
    }

    if (typeof body.progress === 'number' && Number.isFinite(body.progress)) {
      job.progressPercent = Math.max(0, Math.min(95, body.progress <= 1 ? body.progress * 100 : body.progress));
    }

    if (rawStatus === 'succeeded' || rawStatus === 'completed') {
      await downloadBigModelVideo(job, job.interactionId, apiKey, outputUrl);
      return job;
    }

    if (rawStatus === 'failed' || rawStatus === 'canceled' || rawStatus === 'cancelled' || rawStatus === 'error') {
      const errInfo = mapBigModelError(
        422,
        body.error ? { error: body.error } : body,
        `BigModel.io task ${rawStatus || 'failed'}.`,
        {
          model: job.model,
          sdkMethod: `GET ${statusUrl}`,
          upstreamRequest: { taskId: job.interactionId },
          upstreamHttpStatus: res.status,
          upstreamResponseBody: parsedResp.data,
        }
      );
      job.status = 'failed';
      job.progressPhase = `Task ${rawStatus || 'failed'}`;
      job.progressPercent = 100;
      job.error = errInfo;
      bigmodelLastError = errInfo;
      ledger.totalFailedRequests += 1;
      ledger.events.unshift({
        id: `evt_${Date.now()}`,
        timestamp: job.updatedAt,
        type: 'generation_error',
        projectId: job.projectId,
        shotCode: job.shotCode,
        engine: BIGMODEL_PROVIDER_LABEL,
        model: job.model,
        durationSec: 0,
        resolution: job.resolution,
        creditsCharged: 0,
        status: 'failed',
        detail: `${errInfo.code}: ${errInfo.message}`,
      });
      ledger.events = ledger.events.slice(0, 60);
      await saveLedger();
      await saveJobs();
      return job;
    }

    if (rawStatus === 'queued' || rawStatus === 'pending' || rawStatus === 'submitted') {
      job.status = 'queued';
      job.progressPhase = `Queued on BigModel.io (${job.model})...`;
    } else {
      job.status = 'in_progress';
      job.progressPhase = `Generating MP4 on BigModel.io (${job.model})...`;
    }
    await saveJobs();
    return job;
  } catch (err) {
    job.updatedAt = new Date().toISOString();
    job.progressPhase = `Waiting on BigModel.io (${err instanceof Error ? err.message : 'network retry'})`;
    return job;
  }
}

function extractKlingErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === 'object') {
    const obj = body as Record<string, unknown>;
    if (typeof obj.htmlSummary === 'string' && obj.htmlSummary.trim()) return obj.htmlSummary.trim();
    if (typeof obj.message === 'string' && obj.message.trim()) return obj.message.trim();
    if (typeof obj.msg === 'string' && obj.msg.trim()) return obj.msg.trim();
    if (obj.error && typeof obj.error === 'object') {
      const errObj = obj.error as Record<string, unknown>;
      if (typeof errObj.message === 'string' && errObj.message.trim()) return errObj.message.trim();
    }
  }
  if (typeof body === 'string' && body.trim()) return body.trim().slice(0, 400);
  return fallback;
}

function mapKlingError(
  httpStatus: number,
  responseBody: unknown,
  fallbackMessage: string,
  diagnostics?: VideoApiDiagnostics,
  parsedMeta?: { isHtml?: boolean; contentType?: string; endpointUrl?: string }
): ApiErrorInfo {
  if (parsedMeta?.isHtml) {
    const htmlSummary = extractKlingErrorMessage(responseBody, fallbackMessage);
    const effectiveStatus = httpStatus === 200 ? 502 : httpStatus || 502;
    return {
      code: 'KLING_HTML_RESPONSE',
      httpStatus: effectiveStatus,
      message: `Kling AI returned an HTML page instead of JSON (HTTP ${httpStatus}, Content-Type: ${
        parsedMeta.contentType || 'text/html'
      }): ${htmlSummary}`,
      actionRequired: `Verify the Kling AI Open Platform gateway (${parsedMeta.endpointUrl || KLING_BASE_URL}) and retry.`,
      diagnostics,
    };
  }

  const obj = responseBody && typeof responseBody === 'object' ? (responseBody as Record<string, unknown>) : {};
  const klingCode = typeof obj.code === 'number' ? obj.code : Number(obj.code);
  const message = extractKlingErrorMessage(responseBody, fallbackMessage);
  const combined = `${Number.isFinite(klingCode) ? klingCode : ''} ${message}`.toLowerCase();

  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    (Number.isFinite(klingCode) && klingCode >= 1000 && klingCode <= 1004)
  ) {
    return {
      code: 'PROVIDER_AUTH_ERROR',
      httpStatus: httpStatus >= 400 ? httpStatus : 401,
      message: `Kling AI authentication failed${Number.isFinite(klingCode) ? ` (code ${klingCode})` : ''}: ${message}`,
      actionRequired:
        'Verify your Kling AI API Key (KLING_API_KEY) in AI Studio Settings > Secrets is valid and authorized for Bearer token authentication.',
      diagnostics,
    };
  }

  if (
    httpStatus === 402 ||
    klingCode === 1100 ||
    klingCode === 1101 ||
    klingCode === 1102 ||
    /balance|arrears|resource pack|insufficient|credit|expired/.test(combined)
  ) {
    return {
      code: 'INSUFFICIENT_BALANCE',
      httpStatus: httpStatus === 402 ? 402 : httpStatus || 402,
      message: `Kling AI account balance or resource pack error${Number.isFinite(klingCode) ? ` (code ${klingCode})` : ''}: ${message}`,
      actionRequired:
        'Check your Kling AI Open Platform resource pack balance and billing status on klingai.com before retrying.',
      diagnostics,
    };
  }

  if (klingCode === 1103) {
    return {
      code: 'KLING_MODEL_UNAUTHORIZED',
      httpStatus: 403,
      message: `Kling AI account does not have permission for this model or feature (code 1103): ${message}`,
      actionRequired: 'Verify your Kling AI resource pack covers the selected model or switch to Kling V2.6 / BigModel.io.',
      diagnostics,
    };
  }

  if (
    httpStatus === 429 ||
    klingCode === 1302 ||
    klingCode === 1303 ||
    klingCode === 1304
  ) {
    return {
      code: 'PROVIDER_RATE_LIMIT',
      httpStatus: 429,
      message: `Kling AI rate or concurrency limit reached${Number.isFinite(klingCode) ? ` (code ${klingCode})` : ''}: ${message}`,
      actionRequired: 'Wait for active Kling AI tasks to complete or reduce concurrency before retrying.',
      diagnostics,
    };
  }

  if (
    httpStatus === 400 ||
    httpStatus === 422 ||
    (Number.isFinite(klingCode) && klingCode >= 1200 && klingCode <= 1203)
  ) {
    return {
      code: 'KLING_VALIDATION_ERROR',
      httpStatus: httpStatus >= 400 ? httpStatus : 400,
      message: `Kling AI rejected request parameters${Number.isFinite(klingCode) ? ` (code ${klingCode})` : ''}: ${message}`,
      actionRequired: 'Verify prompt text, image input (raw base64 or HTTPS URL), resolution (720p/1080p), and duration (5s or 10s).',
      diagnostics,
    };
  }

  return {
    code: 'KLING_PROVIDER_ERROR',
    httpStatus: httpStatus >= 400 ? httpStatus : 502,
    message: `Kling AI provider error${Number.isFinite(klingCode) ? ` (code ${klingCode})` : ''}: ${message}`,
    actionRequired: 'Inspect API Diagnostics for upstream Kling AI response details and retry.',
    diagnostics,
  };
}

function resolveRequestedKlingModel(input: {
  model?: unknown;
  engine?: unknown;
}): KlingModelSpec {
  const rawModel = typeof input.model === 'string' ? input.model.trim().toLowerCase() : '';
  const rawEngine = typeof input.engine === 'string' ? input.engine.trim().toLowerCase() : '';

  if (rawModel === 'kling-v2-5-turbo' || rawEngine.includes('2.5')) {
    return KLING_MODEL_CATALOG['kling-v2-5-turbo'];
  }
  if (rawModel === 'kling-v2-6' || rawEngine.includes('2.6')) {
    return KLING_MODEL_CATALOG['kling-v2-6'];
  }
  if (rawModel === 'kling-v3' || rawEngine.includes('v3')) {
    return KLING_MODEL_CATALOG['kling-v3'];
  }
  return KLING_MODEL_CATALOG[KLING_DEFAULT_MODEL_ID];
}

function mapAspectRatioForKling(raw: string): '16:9' | '9:16' | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized === '16:9' || normalized.includes('16:9 landscape')) return '16:9';
  if (normalized === '9:16' || normalized.includes('9:16 vertical')) return '9:16';
  return null;
}

function mapKlingResolutionToMode(resolution: string): 'std' | 'pro' | null {
  const norm = resolution.trim().toLowerCase();
  if (norm === '720p' || norm === 'std') return 'std';
  if (norm === '1080p' || norm === 'pro') return 'pro';
  return null;
}

function computeKlingEstimate(
  modelSpec: KlingModelSpec,
  resolution: '720p' | '1080p',
  durationSec: number,
  sound: 'on' | 'off'
): {
  mode: 'std' | 'pro';
  audioEnabled: boolean;
  ratePerSecUsd: number;
  estimatedCostUsd: number;
  estimatedUnits: number;
} {
  const mode = resolution === '1080p' ? 'pro' : 'std';
  const audioEnabled = modelSpec.supportsNativeAudio && sound === 'on';
  const durationMultiplier = durationSec / 5;

  let ratePerSecUsd = mode === 'pro' ? modelSpec.estimatedRatesPerSecUsd.pro : modelSpec.estimatedRatesPerSecUsd.std;
  let units5s = mode === 'pro' ? modelSpec.estimatedUnitsPer5s.pro : modelSpec.estimatedUnitsPer5s.std;

  if (audioEnabled) {
    if (mode === 'pro' && typeof modelSpec.estimatedRatesPerSecUsd.proAudio === 'number') {
      ratePerSecUsd = modelSpec.estimatedRatesPerSecUsd.proAudio;
    } else if (mode === 'std' && typeof modelSpec.estimatedRatesPerSecUsd.stdAudio === 'number') {
      ratePerSecUsd = modelSpec.estimatedRatesPerSecUsd.stdAudio;
    }
    if (mode === 'pro' && typeof modelSpec.estimatedUnitsPer5s.proAudio === 'number') {
      units5s = modelSpec.estimatedUnitsPer5s.proAudio;
    } else if (mode === 'std' && typeof modelSpec.estimatedUnitsPer5s.stdAudio === 'number') {
      units5s = modelSpec.estimatedUnitsPer5s.stdAudio;
    }
  }

  return {
    mode,
    audioEnabled,
    ratePerSecUsd,
    estimatedCostUsd: Number((ratePerSecUsd * durationSec).toFixed(4)),
    estimatedUnits: Number((units5s * durationMultiplier).toFixed(2)),
  };
}

function toKlingImageInput(resolvedInput: string): string {
  // Kling image2video accepts HTTPS URLs or raw Base64 WITHOUT the data:image/...;base64, prefix
  if (resolvedInput.startsWith('data:')) {
    const commaIdx = resolvedInput.indexOf(',');
    if (commaIdx > 0) {
      return resolvedInput.slice(commaIdx + 1).replace(/\s+/g, '');
    }
  }
  return resolvedInput;
}

async function verifyMp4BinarySignature(buffer: Buffer, clipPath: string): Promise<void> {
  if (buffer.length < 1024) {
    throw new Error('Downloaded video file is too small to be a valid MP4.');
  }
  const headText = buffer.subarray(0, 64).toString('utf8').trimStart();
  if (/^<!doctype\b/i.test(headText) || /^<html[\s>]/i.test(headText) || headText.startsWith('{')) {
    throw new Error('Provider returned non-video text/HTML payload instead of binary MP4 data.');
  }
  const hasFtypAtom = buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  if (hasFtypAtom) {
    return;
  }
  if (ffmpegAvailable) {
    try {
      const { stdout } = await execFileAsync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'format=format_name', '-of', 'default=noprint_wrappers=1:nokey=1', clipPath],
        { timeout: 5000 }
      );
      const formatName = stdout.trim().toLowerCase();
      if (formatName.includes('mp4') || formatName.includes('mov')) {
        return;
      }
    } catch {
      // Fall through to throw
    }
  }
  throw new Error('Downloaded video file failed MP4 binary verification (missing ftyp container header).');
}

async function downloadKlingVideo(
  job: VideoJob,
  taskId: string,
  outputUrl: string
): Promise<void> {
  if (job.downloading || job.status === 'completed') return;
  job.downloading = true;

  try {
    job.progressPhase = 'Downloading and verifying MP4 from Kling AI...';
    job.progressPercent = 94;
    job.updatedAt = new Date().toISOString();

    const validatedUrl = validateSafeHttpsUrl(outputUrl.trim());
    let currentUrl = validatedUrl;
    let res: Response | null = null;
    for (let hop = 0; hop < 5; hop++) {
      res = await fetch(currentUrl.toString(), { method: 'GET', redirect: 'manual' });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new Error(`Kling CDN redirect (${res.status}) missing Location header.`);
        currentUrl = validateSafeHttpsUrl(new URL(loc, currentUrl).toString());
        continue;
      }
      break;
    }

    if (!res || !res.ok) {
      throw new Error(`Failed to download Kling MP4 (HTTP ${res?.status ?? 502}).`);
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (
      contentType.includes('application/json') ||
      contentType.includes('text/html') ||
      contentType.startsWith('text/')
    ) {
      const textBody = await res.text();
      const summary = isHtmlPayload(contentType, textBody)
        ? summarizeHtmlPayload(textBody)
        : textBody.slice(0, 240);
      throw new Error(`Kling CDN returned non-video content (${contentType || 'unknown'}): ${summary}`);
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    const clipId = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const clipPath = resolveConfinedFile(CLIPS_DIR, `${clipId}.mp4`);
    if (!clipPath) {
      throw new Error('Invalid output clip path.');
    }

    await fsp.writeFile(clipPath, buffer);
    try {
      await verifyMp4BinarySignature(buffer, clipPath);
    } catch (verifyErr) {
      await fsp.unlink(clipPath).catch(() => {});
      throw verifyErr;
    }

    const stat = await fsp.stat(clipPath);
    const actualDuration = await probeVideoDuration(clipPath, job.durationSec);
    const detectedAudio = await probeHasAudio(clipPath);
    const endFrameUrl = await extractEndingFrame(clipPath, clipId);

    const clip: RenderedVideoClip = {
      id: clipId,
      projectId: job.projectId,
      sceneId: job.sceneId,
      shotCode: job.shotCode,
      provider: 'kling',
      engine: job.engine,
      model: job.model,
      generationMode: job.generationMode ?? 'image2video',
      audioEnabled: detectedAudio || Boolean(job.audioEnabled),
      aspectRatio: job.aspectRatio,
      resolution: job.resolution,
      frameRate: '24fps',
      durationSec: actualDuration,
      prompt: job.prompt || '',
      interactionId: taskId,
      createdAt: new Date().toISOString(),
      fileSizeBytes: stat.size,
      creditsCharged: job.costUsd ?? job.estimatedCostUsd ?? 0,
      estimatedCostUsd: job.estimatedCostUsd ?? null,
      costUsd: job.costUsd ?? null,
      estimatedUnits: job.estimatedUnits ?? null,
      unitsCharged: job.unitsCharged ?? null,
      videoUrl: outputUrl.trim(),
      streamUrl: `/api/videos/clips/${clipId}/stream`,
      downloadUrl: `/api/videos/clips/${clipId}/download`,
      endFrameUrl,
      referenceCount: job.referenceCount ?? 0,
      previousClipId: job.previousClipId ?? null,
    };

    job.status = 'completed';
    job.apiStatus = 'succeed';
    job.videoUrl = outputUrl.trim();
    job.progressPhase = 'Verified MP4 archived and ready for playback';
    job.progressPercent = 100;
    job.clip = clip;
    job.error = null;
    job.updatedAt = clip.createdAt;
    job.elapsedSec = Math.max(
      1,
      Math.round((Date.parse(job.updatedAt) - Date.parse(job.startedAt)) / 1000)
    );
    klingLastError = null;

    ledger.totalClipsGenerated += 1;
    ledger.totalSecondsRendered = Math.round((ledger.totalSecondsRendered + actualDuration) * 10) / 10;
    ledger.clips.unshift(clip);
    ledger.events.unshift({
      id: `evt_${Date.now()}`,
      timestamp: clip.createdAt,
      type: 'video_generation',
      projectId: job.projectId,
      shotCode: job.shotCode,
      engine: KLING_PROVIDER_LABEL,
      model: job.model,
      durationSec: actualDuration,
      resolution: job.resolution,
      creditsCharged: job.unitsCharged ?? job.estimatedUnits ?? 0,
      status: 'success',
      detail: `Verified & archived ${actualDuration}s ${job.resolution} MP4 for Shot ${job.shotCode} via Kling AI (${job.model}, ${
        clip.audioEnabled ? 'native audio' : 'silent'
      }).`,
    });
    ledger.events = ledger.events.slice(0, 60);
    await saveLedger();
    await saveJobs();
  } catch (err) {
    const errInfo: ApiErrorInfo = {
      code: 'MP4_RETRIEVAL_FAILED',
      httpStatus: 502,
      message: err instanceof Error ? err.message : 'Unable to verify and archive Kling AI MP4 video.',
      actionRequired: 'Check network connectivity and retry fetching the completed Kling task.',
    };
    job.status = 'failed';
    job.progressPhase = 'MP4 verification failed';
    job.progressPercent = 100;
    job.error = errInfo;
    job.updatedAt = new Date().toISOString();
    ledger.totalFailedRequests += 1;
    ledger.events.unshift({
      id: `evt_${Date.now()}`,
      timestamp: job.updatedAt,
      type: 'generation_error',
      projectId: job.projectId,
      shotCode: job.shotCode,
      engine: KLING_PROVIDER_LABEL,
      model: job.model,
      durationSec: 0,
      resolution: job.resolution,
      creditsCharged: 0,
      status: 'failed',
      detail: `${errInfo.code}: ${errInfo.message}`,
    });
    ledger.events = ledger.events.slice(0, 60);
    await saveLedger();
    await saveJobs();
  } finally {
    job.downloading = false;
  }
}

async function syncKlingJob(job: VideoJob, force = false): Promise<VideoJob> {
  if (job.provider !== 'kling') return job;
  if (job.status === 'completed' || job.status === 'failed') return job;
  if (!job.interactionId || job.downloading) return job;

  const nowMs = Date.now();
  if (!force && job.lastPolledAtMs && nowMs - job.lastPolledAtMs < 3000) {
    job.elapsedSec = Math.max(0, Math.round((nowMs - Date.parse(job.startedAt)) / 1000));
    return job;
  }

  const apiKey = getKlingApiKey();
  if (!apiKey) {
    job.status = 'failed';
    job.progressPhase = 'Missing KLING_API_KEY';
    job.progressPercent = 100;
    job.error = {
      code: 'MISSING_API_KEY',
      httpStatus: 400,
      message: 'KLING_API_KEY is not configured on the backend server.',
      actionRequired: 'Add KLING_API_KEY in AI Studio Settings > Secrets.',
    };
    klingKeyVerified = false;
    klingLastError = job.error;
    job.updatedAt = new Date().toISOString();
    await saveJobs();
    return job;
  }

  job.lastPolledAtMs = nowMs;
  job.elapsedSec = Math.max(0, Math.round((nowMs - Date.parse(job.startedAt)) / 1000));
  const endpointBase =
    job.generationMode === 'text2video' ? KLING_TEXT2VIDEO_ENDPOINT : KLING_IMAGE2VIDEO_ENDPOINT;
  const statusUrl = `${endpointBase}/${encodeURIComponent(job.interactionId)}`;

  try {
    const res = await fetch(statusUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
    });

    const parsedResp = await readUpstreamResponse(res);
    const body = (parsedResp.data && typeof parsedResp.data === 'object' ? parsedResp.data : {}) as Record<
      string,
      unknown
    >;
    const klingCode = typeof body.code === 'number' ? body.code : Number(body.code);

    if (!res.ok || parsedResp.isHtml || !parsedResp.isJson || klingCode !== 0) {
      const errInfo = mapKlingError(
        res.status,
        parsedResp.data,
        parsedResp.isHtml
          ? `Kling AI status endpoint returned HTML (${res.status})`
          : `Kling AI task poll failed (${res.status})`,
        {
          model: job.model,
          sdkMethod: `GET ${statusUrl}`,
          upstreamRequest: { taskId: job.interactionId },
          upstreamHttpStatus: res.status,
          upstreamResponseBody: parsedResp.data,
        },
        { isHtml: parsedResp.isHtml, contentType: parsedResp.contentType, endpointUrl: statusUrl }
      );
      if (
        res.status === 401 ||
        res.status === 402 ||
        res.status === 403 ||
        res.status === 404 ||
        parsedResp.isHtml ||
        (Number.isFinite(klingCode) && klingCode >= 1000 && klingCode <= 1203)
      ) {
        job.status = 'failed';
        job.progressPhase = 'Kling task poll failed';
        job.progressPercent = 100;
        job.error = errInfo;
        job.updatedAt = new Date().toISOString();
        if (isKlingAuthFailureCode(errInfo.code)) {
          klingKeyVerified = false;
          klingLastError = errInfo;
        }
        await saveJobs();
      }
      return job;
    }

    const dataObj = (body.data && typeof body.data === 'object' ? body.data : {}) as Record<string, unknown>;
    const rawStatus = String(dataObj.task_status || '').toLowerCase();
    job.apiStatus = rawStatus || job.apiStatus;
    job.updatedAt = new Date().toISOString();

    if (dataObj.final_unit_deduction !== undefined && dataObj.final_unit_deduction !== null) {
      const parsedUnits = Number(dataObj.final_unit_deduction);
      if (Number.isFinite(parsedUnits)) {
        job.unitsCharged = Number(parsedUnits.toFixed(2));
      }
    }

    const taskResult =
      dataObj.task_result && typeof dataObj.task_result === 'object'
        ? (dataObj.task_result as Record<string, unknown>)
        : null;
    const videosArr = taskResult && Array.isArray(taskResult.videos) ? taskResult.videos : [];
    const firstVideo =
      videosArr[0] && typeof videosArr[0] === 'object' ? (videosArr[0] as Record<string, unknown>) : null;
    const outputUrl = firstVideo && typeof firstVideo.url === 'string' ? firstVideo.url.trim() : null;

    if (outputUrl && outputUrl.startsWith('https://')) {
      job.videoUrl = outputUrl;
    }

    if (rawStatus === 'succeed') {
      if (!outputUrl || !outputUrl.startsWith('https://')) {
        const errInfo: ApiErrorInfo = {
          code: 'KLING_EMPTY_VIDEO_RESULT',
          httpStatus: 502,
          message: 'Kling AI marked the task as succeed, but did not return a downloadable MP4 URL.',
          diagnostics: {
            model: job.model,
            sdkMethod: `GET ${statusUrl}`,
            upstreamRequest: { taskId: job.interactionId },
            upstreamHttpStatus: res.status,
            upstreamResponseBody: parsedResp.data,
          },
        };
        job.status = 'failed';
        job.progressPhase = 'Missing MP4 URL from Kling AI';
        job.progressPercent = 100;
        job.error = errInfo;
        await saveJobs();
        return job;
      }
      await downloadKlingVideo(job, job.interactionId, outputUrl);
      return job;
    }

    if (rawStatus === 'failed') {
      const statusMsg =
        typeof dataObj.task_status_msg === 'string' && dataObj.task_status_msg.trim()
          ? dataObj.task_status_msg.trim()
          : 'Kling AI reported task failure.';
      const errInfo = mapKlingError(
        422,
        { message: statusMsg, code: body.code },
        statusMsg,
        {
          model: job.model,
          sdkMethod: `GET ${statusUrl}`,
          upstreamRequest: { taskId: job.interactionId },
          upstreamHttpStatus: res.status,
          upstreamResponseBody: parsedResp.data,
        }
      );
      job.status = 'failed';
      job.progressPhase = 'Kling generation failed';
      job.progressPercent = 100;
      job.error = errInfo;
      ledger.totalFailedRequests += 1;
      ledger.events.unshift({
        id: `evt_${Date.now()}`,
        timestamp: job.updatedAt,
        type: 'generation_error',
        projectId: job.projectId,
        shotCode: job.shotCode,
        engine: KLING_PROVIDER_LABEL,
        model: job.model,
        durationSec: 0,
        resolution: job.resolution,
        creditsCharged: 0,
        status: 'failed',
        detail: `${errInfo.code}: ${errInfo.message}`,
      });
      ledger.events = ledger.events.slice(0, 60);
      await saveLedger();
      await saveJobs();
      return job;
    }

    if (rawStatus === 'submitted') {
      job.status = 'queued';
      job.progressPhase = `Queued on Kling AI (${job.model})...`;
      job.progressPercent = Math.max(job.progressPercent ?? 15, 20);
    } else {
      job.status = 'in_progress';
      job.progressPhase = `Generating MP4 on Kling AI (${job.model})...`;
      job.progressPercent = Math.min(90, Math.max(35, 35 + Math.round(job.elapsedSec * 1.2)));
    }
    await saveJobs();
    return job;
  } catch (err) {
    job.updatedAt = new Date().toISOString();
    job.progressPhase = `Waiting on Kling AI (${err instanceof Error ? err.message : 'network retry'})`;
    return job;
  }
}

function mapAspectRatioForAiport(raw: string): '16:9' | '9:16' | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized === '16:9' || normalized.includes('16:9 landscape')) return '16:9';
  if (normalized === '9:16' || normalized.includes('9:16 vertical')) return '9:16';
  return null;
}

function computeAiportEstimate(
  resolution: '480p' | '720p' | '1080p',
  durationSec: number
): {
  ratePerSecIdr: number;
  ratePerSecUsd: number;
  estimatedCostIdr: number;
  estimatedCostUsd: number;
} {
  const ratePerSecIdr = AIPORT_RATES_PER_SEC_IDR[resolution];
  const estimatedCostIdr = Math.round(ratePerSecIdr * durationSec);
  const ratePerSecUsd = Number((ratePerSecIdr / AIPORT_USD_TO_IDR).toFixed(4));
  const estimatedCostUsd = Number((estimatedCostIdr / AIPORT_USD_TO_IDR).toFixed(4));
  return {
    ratePerSecIdr,
    ratePerSecUsd,
    estimatedCostIdr,
    estimatedCostUsd,
  };
}

function extractAiportErrorFields(body: unknown, fallback: string): {
  message: string;
  code: string;
  type: string;
} {
  if (body && typeof body === 'object') {
    const obj = body as Record<string, unknown>;
    if (typeof obj.htmlSummary === 'string' && obj.htmlSummary.trim()) {
      return { message: obj.htmlSummary.trim(), code: '', type: '' };
    }
    if (obj.error && typeof obj.error === 'object') {
      const errObj = obj.error as Record<string, unknown>;
      return {
        message:
          (typeof errObj.message === 'string' && errObj.message.trim()) ||
          (typeof obj.message === 'string' && obj.message.trim()) ||
          fallback,
        code: typeof errObj.code === 'string' ? errObj.code.trim() : '',
        type: typeof errObj.type === 'string' ? errObj.type.trim() : '',
      };
    }
    const msg =
      (typeof obj.error === 'string' && obj.error.trim()) ||
      (typeof obj.message === 'string' && obj.message.trim()) ||
      (typeof obj.error_message === 'string' && obj.error_message.trim()) ||
      (typeof obj.detail === 'string' && obj.detail.trim()) ||
      fallback;
    const code = typeof obj.error_code === 'string' ? obj.error_code.trim() : '';
    return { message: msg, code, type: '' };
  }
  if (typeof body === 'string' && body.trim()) {
    return { message: body.trim().slice(0, 400), code: '', type: '' };
  }
  return { message: fallback, code: '', type: '' };
}

function mapAiportError(
  httpStatus: number,
  responseBody: unknown,
  fallbackMessage: string,
  diagnostics?: VideoApiDiagnostics,
  parsedMeta?: { isHtml?: boolean; contentType?: string; endpointUrl?: string }
): ApiErrorInfo {
  if (parsedMeta?.isHtml) {
    const { message: htmlSummary } = extractAiportErrorFields(responseBody, fallbackMessage);
    const effectiveStatus = httpStatus === 200 ? 502 : httpStatus || 502;
    return {
      code: 'AIPORT_HTML_RESPONSE',
      httpStatus: effectiveStatus,
      message: `AIport returned an HTML page instead of JSON (HTTP ${httpStatus}, Content-Type: ${
        parsedMeta.contentType || 'text/html'
      }): ${htmlSummary}`,
      actionRequired: `Verify the AIport endpoint (${parsedMeta.endpointUrl || AIPORT_BASE_URL}) and retry.`,
      diagnostics,
    };
  }

  const { message, code: upstreamCode, type: upstreamType } = extractAiportErrorFields(
    responseBody,
    fallbackMessage
  );
  const combined = `${upstreamCode} ${upstreamType} ${message}`.toLowerCase();

  if (
    httpStatus === 401 ||
    upstreamCode === 'unauthorized' ||
    upstreamCode === 'api_key_expired'
  ) {
    return {
      code: 'PROVIDER_AUTH_ERROR',
      httpStatus: 401,
      message: `AIport authentication failed${upstreamCode ? ` (${upstreamCode})` : ''}: ${message}`,
      actionRequired:
        'Verify AIPORT_API_KEY in AI Studio Settings > Secrets is valid, active, and not expired.',
      diagnostics,
    };
  }

  if (
    httpStatus === 403 &&
    (upstreamCode === 'modality_not_allowed' || combined.includes('modality'))
  ) {
    return {
      code: 'AIPORT_MODALITY_NOT_ALLOWED',
      httpStatus: 403,
      message: `AIport API key does not have video modality access (${upstreamCode || 'forbidden'}): ${message}`,
      actionRequired:
        'Enable Video modality permissions for your AIPORT_API_KEY in the AIport dashboard.',
      diagnostics,
    };
  }

  if (httpStatus === 403 || upstreamCode === 'forbidden') {
    return {
      code: 'PROVIDER_AUTH_ERROR',
      httpStatus: 403,
      message: `AIport access forbidden${upstreamCode ? ` (${upstreamCode})` : ''}: ${message}`,
      actionRequired: 'Verify AIPORT_API_KEY permissions in AIport dashboard.',
      diagnostics,
    };
  }

  if (httpStatus === 402 || upstreamCode === 'insufficient_balance' || /insufficient.*balance|saldo/.test(combined)) {
    return {
      code: 'INSUFFICIENT_BALANCE',
      httpStatus: 402,
      message: `AIport insufficient balance: ${message}`,
      actionRequired: 'Top up your IDR balance on aiport.id before generating video clips.',
      diagnostics,
    };
  }

  if (
    httpStatus === 429 ||
    upstreamCode === 'spend_cap_exceeded' ||
    upstreamCode === 'insufficient_quota'
  ) {
    return {
      code: 'PROVIDER_RATE_LIMIT',
      httpStatus: 429,
      message: `AIport rate limit or spend cap reached${upstreamCode ? ` (${upstreamCode})` : ''}: ${message}`,
      actionRequired: 'Wait for AIport rate limits to reset or check your monthly spend cap on aiport.id.',
      diagnostics,
    };
  }

  if (httpStatus === 400 || httpStatus === 422 || upstreamCode === 'invalid_request') {
    return {
      code: 'AIPORT_VALIDATION_ERROR',
      httpStatus: httpStatus >= 400 ? httpStatus : 400,
      message: `AIport rejected request parameters: ${message}`,
      actionRequired:
        'Ensure model=minimax-h3-multimodal, resolution (480p/720p/1080p), duration (4–15s, max 10s at 1080p), ratio (16:9 or 9:16), and up to 9 image_urls.',
      diagnostics,
    };
  }

  return {
    code: 'AIPORT_PROVIDER_ERROR',
    httpStatus: httpStatus >= 400 ? httpStatus : 502,
    message: `AIport provider error: ${message}`,
    actionRequired: 'Inspect API Diagnostics for upstream AIport response details and retry.',
    diagnostics,
  };
}

async function resolveAiportImageUrl(rawInput: string, apiKey: string): Promise<string> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Reference image input is empty.');
  }

  // Public HTTPS URLs can be sent directly in image_urls
  if (trimmed.startsWith('https://')) {
    const validated = validateSafeHttpsUrl(trimmed);
    return validated.toString();
  }

  // Local studio assets or base64 data URLs must be uploaded to AIport /v1/image/upload
  let buffer: Buffer;
  let mime = 'image/jpeg';
  let filename = 'reference.jpg';

  if (trimmed.startsWith('data:image/')) {
    const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(trimmed);
    if (!match) {
      throw new Error('Reference data URL must be a base64-encoded PNG, JPEG, or WebP image.');
    }
    mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    filename = `reference.${ext}`;
    buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  } else if (trimmed.startsWith('/src/assets/images/')) {
    const relName = trimmed.slice('/src/assets/images/'.length);
    const resolved = resolveConfinedFile(ASSET_IMAGES_DIR, relName);
    if (!resolved || !fs.existsSync(resolved)) {
      throw new Error(`Storyboard or character image not found: ${relName}`);
    }
    mime = inferImageMime(resolved);
    filename = path.basename(resolved);
    buffer = await fsp.readFile(resolved);
  } else if (trimmed.startsWith('/assets/')) {
    const relName = trimmed.slice('/assets/'.length);
    const resolved = resolveConfinedFile(PUBLIC_ASSETS_DIR, relName);
    if (!resolved || !fs.existsSync(resolved)) {
      throw new Error(`Studio asset image not found: ${relName}`);
    }
    mime = inferImageMime(resolved);
    filename = path.basename(resolved);
    buffer = await fsp.readFile(resolved);
  } else if (trimmed.startsWith('/api/videos/frames/')) {
    const clipId = trimmed.slice('/api/videos/frames/'.length).split('?')[0];
    if (!isSafeId(clipId)) {
      throw new Error('Invalid ending frame reference identifier.');
    }
    const framePath = resolveConfinedFile(FRAMES_DIR, `${clipId}-end.jpg`);
    if (!framePath || !fs.existsSync(framePath)) {
      throw new Error(`Ending frame for clip ${clipId} was not found on disk.`);
    }
    mime = 'image/jpeg';
    filename = `${clipId}-end.jpg`;
    buffer = await fsp.readFile(framePath);
  } else if (trimmed.startsWith('/api/assets/portraits/')) {
    const fileName = trimmed.slice('/api/assets/portraits/'.length).split('?')[0];
    if (!isSafePortraitFilename(fileName)) {
      throw new Error('Invalid character portrait file reference.');
    }
    const portraitPath = resolveConfinedFile(PORTRAITS_DIR, fileName);
    if (!portraitPath || !fs.existsSync(portraitPath)) {
      throw new Error(`Uploaded character portrait ${fileName} was not found on disk.`);
    }
    mime = inferImageMime(portraitPath);
    filename = fileName;
    buffer = await fsp.readFile(portraitPath);
  } else if (trimmed.startsWith('/api/assets/storyboards/')) {
    const fileName = trimmed.slice('/api/assets/storyboards/'.length).split('?')[0];
    if (!isSafeStoryboardFilename(fileName)) {
      throw new Error('Invalid storyboard image file reference.');
    }
    const sbPath = resolveConfinedFile(STORYBOARDS_DIR, fileName);
    if (!sbPath || !fs.existsSync(sbPath)) {
      throw new Error(`Generated storyboard image ${fileName} was not found on disk.`);
    }
    mime = inferImageMime(sbPath);
    filename = fileName;
    buffer = await fsp.readFile(sbPath);
  } else {
    throw new Error(
      'Unsupported reference image source. Use a project storyboard/character asset, previous shot end frame, data URL, or public HTTPS URL.'
    );
  }

  if (buffer.length > 30 * 1024 * 1024) {
    throw new Error('Reference image exceeds AIport 30 MB upload limit.');
  }

  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(buffer)], { type: mime }), filename);

  const uploadRes = await fetch(AIPORT_IMAGE_UPLOAD_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
  });

  const parsedResp = await readUpstreamResponse(uploadRes);
  if (!uploadRes.ok || parsedResp.isHtml || !parsedResp.isJson) {
    const errInfo = mapAiportError(
      uploadRes.status,
      parsedResp.data,
      `AIport image upload failed (HTTP ${uploadRes.status}).`,
      undefined,
      { isHtml: parsedResp.isHtml, contentType: parsedResp.contentType, endpointUrl: AIPORT_IMAGE_UPLOAD_ENDPOINT }
    );
    throw new Error(errInfo.message);
  }

  const dataObj = (parsedResp.data && typeof parsedResp.data === 'object' ? parsedResp.data : {}) as Record<
    string,
    unknown
  >;
  const uploadedUrl = typeof dataObj.url === 'string' ? dataObj.url.trim() : '';
  if (!uploadedUrl.startsWith('https://')) {
    throw new Error('AIport image upload succeeded but did not return a valid HTTPS URL.');
  }
  return validateSafeHttpsUrl(uploadedUrl).toString();
}

async function fetchAiportBalance(apiKey: string): Promise<{
  ok: boolean;
  balanceIdr: number | null;
  lowBalanceThresholdIdr: number | null;
  parsed: ParsedUpstreamResponse;
}> {
  const res = await fetch(AIPORT_BALANCE_ENDPOINT, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });
  const parsed = await readUpstreamResponse(res);
  if (!res.ok || parsed.isHtml || !parsed.isJson) {
    return {
      ok: false,
      balanceIdr: null,
      lowBalanceThresholdIdr: null,
      parsed,
    };
  }
  const obj = (parsed.data && typeof parsed.data === 'object' ? parsed.data : {}) as Record<
    string,
    unknown
  >;
  const balanceIdr =
    typeof obj.balance === 'number' && Number.isFinite(obj.balance)
      ? obj.balance
      : null;
  const lowBalanceThresholdIdr =
    typeof obj.low_balance_threshold === 'number' && Number.isFinite(obj.low_balance_threshold)
      ? obj.low_balance_threshold
      : null;

  if (balanceIdr !== null) aiportBalanceIdr = balanceIdr;
  if (lowBalanceThresholdIdr !== null) aiportLowBalanceThresholdIdr = lowBalanceThresholdIdr;

  return {
    ok: true,
    balanceIdr,
    lowBalanceThresholdIdr,
    parsed,
  };
}

function mapAiportImageError(
  httpStatus: number,
  responseBody: unknown,
  fallbackMessage: string,
  diagnostics?: VideoApiDiagnostics,
  parsedMeta?: { isHtml?: boolean; contentType?: string; endpointUrl?: string }
): { status: number; error: ApiErrorInfo } {
  const base = mapAiportError(httpStatus, responseBody, fallbackMessage, diagnostics, parsedMeta);
  const rawStr =
    typeof responseBody === 'string'
      ? responseBody.slice(0, 600)
      : responseBody !== undefined && responseBody !== null
      ? JSON.stringify(responseBody).slice(0, 600)
      : undefined;

  if (base.code === 'AIPORT_MODALITY_NOT_ALLOWED') {
    return {
      status: toProxySafeApiErrorStatus(403),
      error: {
        ...base,
        message: base.message.replace(/\bvideo modality\b/i, 'image modality'),
        actionRequired:
          'Enable Image modality permissions for your AIPORT_API_KEY in the AI Port dashboard (aiport.id), then retry failed storyboard frames.',
        rawError: rawStr,
      },
    };
  }
  if (base.code === 'INSUFFICIENT_BALANCE') {
    return {
      status: 402,
      error: {
        ...base,
        actionRequired:
          'Top up your IDR balance on aiport.id, then click "Resume Failed & Pending" to generate only missing storyboard frames.',
        rawError: rawStr,
      },
    };
  }
  if (base.code === 'PROVIDER_RATE_LIMIT') {
    return {
      status: 429,
      error: {
        ...base,
        actionRequired:
          'Wait briefly for AI Port rate limits to reset or check your monthly spend cap on aiport.id. No automatic retries were sent — click "Resume Failed & Pending" when ready.',
        rawError: rawStr,
      },
    };
  }
  if (base.code === 'AIPORT_VALIDATION_ERROR') {
    return {
      status: 400,
      error: {
        ...base,
        actionRequired:
          'Verify the selected AI Port storyboard image model, aspect ratio, and resolution in the model selector, then retry this shot.',
        rawError: rawStr,
      },
    };
  }
  const effectiveHttp = base.httpStatus ?? (httpStatus >= 400 ? httpStatus : 502);
  return {
    status: toProxySafeApiErrorStatus(effectiveHttp),
    error: {
      ...base,
      rawError: rawStr,
    },
  };
}

function formatIdrShort(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function toPositiveFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return null;
}

const AIPORT_NON_PRICE_KEY_REGEX =
  /multiplier|factor|ratio|discount|tax|min_|max_|version|count|limit|seconds|duration|tokens|peak|off_peak|currency|unit$|usd|markup|margin|rate_limit/i;

function parseAiportPricing(raw: Record<string, unknown>): {
  priceIdr: number | null;
  pricingSummary?: string;
} {
  const directKeys = [
    'price_idr',
    'price_per_image_idr',
    'per_image_idr',
    'cost_idr',
    'unit_price_idr',
    'base_price_idr',
    'credits_idr',
    'price_per_image',
    'per_image',
    'price',
    'credits',
    'cost',
  ];
  let directNum: number | null = null;
  for (const key of directKeys) {
    const num = toPositiveFiniteNumber(raw[key]);
    if (num !== null) {
      directNum = num;
      break;
    }
  }

  const pricingObj =
    raw.pricing && typeof raw.pricing === 'object' && !Array.isArray(raw.pricing)
      ? (raw.pricing as Record<string, unknown>)
      : null;

  if (pricingObj) {
    const flatKeys = [
      'per_image_idr',
      'price_per_image_idr',
      'per_unit_idr',
      'unit_price_idr',
      'base_price_idr',
      'per_request_idr',
      'per_generation_idr',
      'amount_idr',
      'price_idr',
      'cost_idr',
      'idr',
      'per_image',
      'price_per_image',
      'per_generation',
      'per_request',
      'per_unit',
      'base_price',
      'flat',
      'price',
      'image',
      'default',
    ];
    for (const key of flatKeys) {
      const flat = toPositiveFiniteNumber(pricingObj[key]);
      if (flat !== null) {
        return { priceIdr: flat, pricingSummary: `${formatIdrShort(flat)}/image` };
      }
    }

    const tierPairs: Array<[string, number]> = [];
    const nestedContainerKeys = ['resolutions', 'by_resolution', 'sizes', 'quality', 'tiers', 'rates', 'variants'];
    const collectPairsFromMap = (mapObj: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(mapObj)) {
        if (AIPORT_NON_PRICE_KEY_REGEX.test(k)) continue;
        const n = toPositiveFiniteNumber(v);
        if (n !== null) {
          tierPairs.push([k, n]);
        } else if (v && typeof v === 'object' && !Array.isArray(v)) {
          const sub = v as Record<string, unknown>;
          const subVal =
            toPositiveFiniteNumber(sub.idr) ??
            toPositiveFiniteNumber(sub.price_idr) ??
            toPositiveFiniteNumber(sub.per_image_idr) ??
            toPositiveFiniteNumber(sub.cost_idr) ??
            toPositiveFiniteNumber(sub.price) ??
            toPositiveFiniteNumber(sub.per_image) ??
            toPositiveFiniteNumber(sub.cost);
          if (subVal !== null) {
            tierPairs.push([k, subVal]);
          }
        }
      }
    };

    for (const containerKey of nestedContainerKeys) {
      const container = pricingObj[containerKey];
      if (container && typeof container === 'object' && !Array.isArray(container)) {
        collectPairsFromMap(container as Record<string, unknown>);
      }
    }
    if (tierPairs.length === 0) {
      collectPairsFromMap(pricingObj);
    }

    if (tierPairs.length > 0) {
      const sorted = [...tierPairs].sort((a, b) => a[1] - b[1]);
      const formatTierKey = (key: string) =>
        key
          .replace(/_idr$/i, '')
          .replace(/_/g, ' ')
          .toUpperCase();
      const summary =
        tierPairs.length === 1
          ? `${formatIdrShort(sorted[0][1])}/${formatTierKey(sorted[0][0]).toLowerCase()}`
          : tierPairs
              .slice(0, 3)
              .map(([k, v]) => `${formatTierKey(k)}: ${formatIdrShort(v)}`)
              .join(' · ');
      return { priceIdr: sorted[0][1], pricingSummary: summary };
    }
  }

  if (directNum !== null) {
    return { priceIdr: directNum, pricingSummary: `${formatIdrShort(directNum)}/image` };
  }
  return { priceIdr: null };
}

function formatAiportModelDisplayName(rawName: string): string {
  const cleaned = rawName.trim();
  if (!cleaned) return cleaned;
  // Normalize lowercase/sentence-case upstream titles like "Gpt image 2.5 flare"
  if (/^gpt[\s-]/i.test(cleaned)) {
    return cleaned
      .replace(/[-_]+/g, ' ')
      .split(/\s+/)
      .map((word) => {
        if (/^gpt$/i.test(word)) return 'GPT';
        if (/^\d/.test(word)) return word;
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }
  return cleaned;
}

function normalizeAiportStringArray(val: unknown): string[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const cleaned = val
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());
  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizeAiportImageModelEntry(raw: unknown): StoryboardImageModelSpec | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (!id || !AIPORT_IMAGE_MODEL_ID_REGEX.test(id)) return null;

  const modality = String(obj.modality || obj.category || obj.type || '').toLowerCase();
  // Skip explicitly non-image items if the endpoint returned mixed modalities
  if (
    modality &&
    (modality === 'video' || modality === 'text' || modality === 'audio' || modality === 'chat')
  ) {
    return null;
  }

  const rawEndpoint = String(obj.endpoint || obj.path || obj.route || '').trim();
  const idLower = id.toLowerCase();
  const taskLower = String(obj.task || obj.subtype || obj.sub_type || obj.mode || '').toLowerCase();
  const isImg2ImgEndpoint =
    rawEndpoint.includes('/img2img') ||
    idLower.includes('img2img') ||
    idLower.includes('image-to-image') ||
    idLower.endsWith('-edit') ||
    taskLower.includes('img2img') ||
    taskLower.includes('edit');

  let endpoint = isImg2ImgEndpoint ? AIPORT_IMAGE_IMG2IMG_ENDPOINT : AIPORT_IMAGE_GENERATE_ENDPOINT;
  if (rawEndpoint.startsWith('/v1/image/')) {
    endpoint = `${AIPORT_BASE_URL}${rawEndpoint}`;
  } else if (rawEndpoint.startsWith(`${AIPORT_BASE_URL}/v1/image/`)) {
    endpoint = rawEndpoint;
  }

  const rawDisplayName =
    (typeof obj.display_name === 'string' && obj.display_name.trim()) ||
    (typeof obj.name === 'string' && obj.name.trim()) ||
    (typeof obj.label === 'string' && obj.label.trim()) ||
    id;
  const displayName = formatAiportModelDisplayName(rawDisplayName);

  const paramsObj =
    obj.parameters && typeof obj.parameters === 'object' && !Array.isArray(obj.parameters)
      ? (obj.parameters as Record<string, unknown>)
      : null;
  const capsObj =
    obj.capabilities && typeof obj.capabilities === 'object' && !Array.isArray(obj.capabilities)
      ? (obj.capabilities as Record<string, unknown>)
      : null;

  const supportedResolutions =
    normalizeAiportStringArray(obj.supported_resolutions) ??
    normalizeAiportStringArray(obj.resolutions) ??
    normalizeAiportStringArray(paramsObj?.resolutions) ??
    normalizeAiportStringArray(capsObj?.resolutions);

  const supportedAspectRatios =
    normalizeAiportStringArray(obj.supported_aspect_ratios) ??
    normalizeAiportStringArray(obj.aspect_ratios) ??
    normalizeAiportStringArray(paramsObj?.aspect_ratios) ??
    normalizeAiportStringArray(capsObj?.aspect_ratios);

  const { priceIdr, pricingSummary } = parseAiportPricing(obj);
  const supportsImageSize = Boolean(supportedResolutions && supportedResolutions.length > 0);

  const modeNote = isImg2ImgEndpoint
    ? 'Image-to-Image model (requires reference portrait or prior frame).'
    : 'Billed from your AI Port IDR balance (AIPORT_API_KEY).';

  return {
    id,
    label: displayName,
    provider: AIPORT_IMAGE_PROVIDER_LABEL,
    endpoint,
    requiresPaidBilling: false,
    usesAiportBalance: true,
    supportsImageSize,
    supportsImg2Img: isImg2ImgEndpoint || Boolean(obj.supports_images || capsObj?.img2img),
    requiresReferenceImage: isImg2ImgEndpoint,
    supportedResolutions,
    supportedAspectRatios,
    priceIdr,
    pricingSummary,
    isLiveFromApi: true,
    tierNote: pricingSummary ? `${pricingSummary} · ${modeNote}` : modeNote,
  };
}

async function getAiportImageModelsCatalog(options?: {
  forceRefresh?: boolean;
}): Promise<AiportImageModelsCatalogResult> {
  const now = Date.now();
  if (
    !options?.forceRefresh &&
    aiportImageModelsCache &&
    now < aiportImageModelsCache.expiresAtMs
  ) {
    return aiportImageModelsCache.result;
  }

  const checkedAt = new Date().toISOString();
  const apiKey = getAiportApiKey();
  if (!apiKey) {
    return {
      source: 'fallback',
      models: FALLBACK_AIPORT_IMAGE_MODELS,
      rawCount: 0,
      checkedAt,
      error: {
        code: 'MISSING_AIPORT_API_KEY',
        httpStatus: 400,
        message: 'AIPORT_API_KEY is not configured on the backend server.',
        actionRequired: 'Add AIPORT_API_KEY in AI Studio Settings > Secrets.',
      },
    };
  }

  try {
    const res = await fetch(AIPORT_IMAGE_MODELS_ENDPOINT, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
    });
    const parsed = await readUpstreamResponse(res);

    if (!res.ok || parsed.isHtml || !parsed.isJson) {
      const mapped = mapAiportImageError(
        res.status,
        parsed.data,
        `Failed to fetch AI Port image models (HTTP ${res.status}).`,
        {
          model: 'catalog',
          sdkMethod: `GET ${AIPORT_IMAGE_MODELS_ENDPOINT}`,
          upstreamRequest: { modality: 'image', endpoint: AIPORT_IMAGE_MODELS_ENDPOINT },
          upstreamHttpStatus: res.status,
        },
        {
          isHtml: parsed.isHtml,
          contentType: parsed.contentType,
          endpointUrl: AIPORT_IMAGE_MODELS_ENDPOINT,
        }
      );
      const fallbackResult: AiportImageModelsCatalogResult = {
        source: 'fallback',
        models: FALLBACK_AIPORT_IMAGE_MODELS,
        rawCount: 0,
        checkedAt,
        error: {
          code: mapped.error.code,
          httpStatus: mapped.error.httpStatus ?? mapped.status,
          message: mapped.error.message,
          actionRequired: mapped.error.actionRequired,
        },
      };
      // Short cache on transient error so user can recover quickly
      aiportImageModelsCache = { expiresAtMs: now + 30_000, result: fallbackResult };
      return fallbackResult;
    }

    const payload = parsed.data;
    const rawList: unknown[] = Array.isArray(payload)
      ? payload
      : payload && typeof payload === 'object'
      ? Array.isArray((payload as { data?: unknown[] }).data)
        ? (payload as { data: unknown[] }).data
        : Array.isArray((payload as { models?: unknown[] }).models)
        ? (payload as { models: unknown[] }).models
        : []
      : [];

    const deduped = new Map<string, StoryboardImageModelSpec>();
    for (const item of rawList) {
      const spec = normalizeAiportImageModelEntry(item);
      if (spec && !deduped.has(spec.id)) {
        deduped.set(spec.id, spec);
      }
    }

    const normalized = Array.from(deduped.values());
    if (normalized.length === 0) {
      const fallbackResult: AiportImageModelsCatalogResult = {
        source: 'fallback',
        models: FALLBACK_AIPORT_IMAGE_MODELS,
        rawCount: rawList.length,
        checkedAt,
        error: null,
      };
      aiportImageModelsCache = { expiresAtMs: now + 60_000, result: fallbackResult };
      return fallbackResult;
    }

    // Link companion *-img2img models to their base text-to-image models when present
    const byId = new Map(normalized.map((m) => [m.id, m]));
    for (const spec of normalized) {
      if (!spec.requiresReferenceImage) {
        const companion =
          byId.get(`${spec.id}-img2img`) ?? byId.get(`${spec.id}-edit`) ?? undefined;
        if (companion) {
          spec.img2imgModelId = companion.id;
          spec.supportsImg2Img = true;
        }
      }
    }

    // Place text-to-image models first (best default for shots with or without portraits), then img2img-only models
    normalized.sort((a, b) => {
      const aReq = a.requiresReferenceImage ? 1 : 0;
      const bReq = b.requiresReferenceImage ? 1 : 0;
      if (aReq !== bReq) return aReq - bReq;
      return 0;
    });

    const liveResult: AiportImageModelsCatalogResult = {
      source: 'live',
      models: normalized,
      rawCount: rawList.length,
      checkedAt,
      error: null,
    };
    aiportImageModelsCache = {
      expiresAtMs: now + AIPORT_IMAGE_MODELS_CACHE_TTL_MS,
      result: liveResult,
    };
    return liveResult;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || 'Network error');
    const fallbackResult: AiportImageModelsCatalogResult = {
      source: 'fallback',
      models: FALLBACK_AIPORT_IMAGE_MODELS,
      rawCount: 0,
      checkedAt,
      error: {
        code: 'AIPORT_NETWORK_ERROR',
        httpStatus: 502,
        message: `Could not fetch AI Port image models (${AIPORT_IMAGE_MODELS_ENDPOINT}): ${msg}`,
        actionRequired: 'Verify outbound access to aiport.id and retry.',
      },
    };
    aiportImageModelsCache = { expiresAtMs: now + 30_000, result: fallbackResult };
    return fallbackResult;
  }
}

function resolveDefaultAiportImageModel(
  models: StoryboardImageModelSpec[],
  quality: 'standard' | 'high' | 'ultra'
): StoryboardImageModelSpec {
  const pool = models.length > 0 ? models : FALLBACK_AIPORT_IMAGE_MODELS;
  const envOverride = process.env.AIPORT_STORYBOARD_IMAGE_MODEL?.trim();
  if (envOverride) {
    const match = pool.find((m) => m.id === envOverride);
    if (match) return match;
  }
  const t2iPool = pool.filter((m) => !m.requiresReferenceImage);
  const candidates = t2iPool.length > 0 ? t2iPool : pool;

  if (quality === 'high' || quality === 'ultra') {
    const proMatch = candidates.find((m) =>
      /pro|2\.5|2\.1|gpt-image|ultra|max/i.test(m.id)
    );
    if (proMatch) return proMatch;
    return candidates[Math.min(1, candidates.length - 1)];
  }
  const fastMatch = candidates.find((m) =>
    /nano-banana|lite|flash|fast|schnell|turbo/i.test(m.id)
  );
  return fastMatch ?? candidates[0];
}

function extractAiportImageResult(body: Record<string, unknown>): {
  imageUrl: string | null;
  imageBase64: string | null;
} {
  const tryUrl = (val: unknown): string | null =>
    typeof val === 'string' && val.trim().startsWith('https://') ? val.trim() : null;

  const resultUrls = Array.isArray(body.result_urls) ? body.result_urls : [];
  for (const u of resultUrls) {
    const ok = tryUrl(u);
    if (ok) return { imageUrl: ok, imageBase64: null };
  }

  const direct =
    tryUrl(body.result_url) ||
    tryUrl(body.output_url) ||
    tryUrl(body.image_url) ||
    tryUrl(body.url);
  if (direct) return { imageUrl: direct, imageBase64: null };

  if (body.result && typeof body.result === 'object' && !Array.isArray(body.result)) {
    const resObj = body.result as Record<string, unknown>;
    const nested =
      tryUrl(resObj.url) ||
      tryUrl(resObj.image_url) ||
      tryUrl(resObj.result_url) ||
      (Array.isArray(resObj.urls) ? tryUrl(resObj.urls[0]) : null);
    if (nested) return { imageUrl: nested, imageBase64: null };
  }

  const imagesArr = Array.isArray(body.images) ? body.images : [];
  if (imagesArr.length > 0) {
    const first = imagesArr[0];
    const fromStr = tryUrl(first);
    if (fromStr) return { imageUrl: fromStr, imageBase64: null };
    if (first && typeof first === 'object' && !Array.isArray(first)) {
      const fObj = first as Record<string, unknown>;
      const fromObj = tryUrl(fObj.url);
      if (fromObj) return { imageUrl: fromObj, imageBase64: null };
      if (typeof fObj.b64_json === 'string' && fObj.b64_json.trim()) {
        return { imageUrl: null, imageBase64: fObj.b64_json.trim() };
      }
    }
  }

  const dataArr = Array.isArray(body.data) ? body.data : [];
  if (dataArr.length > 0 && dataArr[0] && typeof dataArr[0] === 'object') {
    const first = dataArr[0] as Record<string, unknown>;
    const fromObj = tryUrl(first.url);
    if (fromObj) return { imageUrl: fromObj, imageBase64: null };
    if (typeof first.b64_json === 'string' && first.b64_json.trim()) {
      return { imageUrl: null, imageBase64: first.b64_json.trim() };
    }
  }

  if (typeof body.b64_json === 'string' && body.b64_json.trim()) {
    return { imageUrl: null, imageBase64: body.b64_json.trim() };
  }

  return { imageUrl: null, imageBase64: null };
}

async function downloadAiportImageBytes(
  outputUrl: string,
  signal?: AbortSignal
): Promise<Buffer> {
  let currentUrl = validateSafeHttpsUrl(outputUrl.trim());
  let res: Response | null = null;
  for (let hop = 0; hop < 5; hop += 1) {
    res = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal,
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) {
        throw new Error(`AI Port CDN redirect (${res.status}) missing Location header.`);
      }
      currentUrl = validateSafeHttpsUrl(new URL(loc, currentUrl).toString());
      continue;
    }
    break;
  }

  if (!res || !res.ok) {
    throw new Error(`Failed to download generated image from AI Port CDN (HTTP ${res?.status ?? 502}).`);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (
    contentType.includes('application/json') ||
    contentType.includes('text/html') ||
    contentType.startsWith('text/')
  ) {
    const textBody = await res.text();
    const summary = isHtmlPayload(contentType, textBody)
      ? summarizeHtmlPayload(textBody)
      : textBody.slice(0, 240);
    throw new Error(
      `AI Port CDN returned non-image content (${contentType || 'unknown'}): ${summary}`
    );
  }

  const contentLength = Number(res.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_STORYBOARD_IMAGE_BYTES) {
    throw new Error(`Generated image exceeds ${MAX_STORYBOARD_IMAGE_BYTES} byte limit.`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length === 0 || buffer.length > MAX_STORYBOARD_IMAGE_BYTES) {
    throw new Error(`Downloaded storyboard image has invalid size (${buffer.length} bytes).`);
  }
  return buffer;
}

async function downloadAiportVideo(
  job: VideoJob,
  aiportJobId: string,
  outputUrl: string
): Promise<void> {
  if (job.downloading || job.status === 'completed') return;
  job.downloading = true;

  try {
    job.progressPhase = 'Downloading and verifying MP4 from AIport CDN...';
    job.progressPercent = 94;
    job.updatedAt = new Date().toISOString();

    let currentUrl = validateSafeHttpsUrl(outputUrl.trim());
    let res: Response | null = null;
    for (let hop = 0; hop < 5; hop++) {
      res = await fetch(currentUrl.toString(), { method: 'GET', redirect: 'manual' });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new Error(`AIport CDN redirect (${res.status}) missing Location header.`);
        currentUrl = validateSafeHttpsUrl(new URL(loc, currentUrl).toString());
        continue;
      }
      break;
    }

    if (!res || !res.ok) {
      throw new Error(`Failed to download AIport MP4 (HTTP ${res?.status ?? 502}).`);
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (
      contentType.includes('application/json') ||
      contentType.includes('text/html') ||
      contentType.startsWith('text/')
    ) {
      const textBody = await res.text();
      const summary = isHtmlPayload(contentType, textBody)
        ? summarizeHtmlPayload(textBody)
        : textBody.slice(0, 240);
      throw new Error(`AIport CDN returned non-video content (${contentType || 'unknown'}): ${summary}`);
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    const clipId = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const clipPath = resolveConfinedFile(CLIPS_DIR, `${clipId}.mp4`);
    if (!clipPath) {
      throw new Error('Invalid output clip path.');
    }

    await fsp.writeFile(clipPath, buffer);
    try {
      await verifyMp4BinarySignature(buffer, clipPath);
    } catch (verifyErr) {
      await fsp.unlink(clipPath).catch(() => {});
      throw verifyErr;
    }

    const stat = await fsp.stat(clipPath);
    const actualDuration = await probeVideoDuration(clipPath, job.durationSec);
    const detectedAudio = await probeHasAudio(clipPath);
    const endFrameUrl = await extractEndingFrame(clipPath, clipId);

    const chargedIdr = job.creditsUsedIdr ?? job.estimatedCostIdr ?? 0;
    const chargedUsd =
      job.costUsd ??
      (chargedIdr > 0 ? Number((chargedIdr / AIPORT_USD_TO_IDR).toFixed(4)) : job.estimatedCostUsd ?? 0);

    const clip: RenderedVideoClip = {
      id: clipId,
      projectId: job.projectId,
      sceneId: job.sceneId,
      shotCode: job.shotCode,
      provider: 'aiport',
      engine: job.engine,
      model: job.model,
      generationMode: job.generationMode ?? 'multimodal',
      audioEnabled: detectedAudio || Boolean(job.audioEnabled),
      aspectRatio: job.aspectRatio,
      resolution: job.resolution,
      frameRate: '24fps',
      durationSec: actualDuration,
      prompt: job.prompt || '',
      interactionId: aiportJobId,
      createdAt: new Date().toISOString(),
      fileSizeBytes: stat.size,
      creditsCharged: chargedIdr,
      estimatedCostIdr: job.estimatedCostIdr ?? null,
      creditsUsedIdr: job.creditsUsedIdr ?? null,
      estimatedCostUsd: job.estimatedCostUsd ?? null,
      costUsd: chargedUsd,
      videoUrl: outputUrl.trim(),
      streamUrl: `/api/videos/clips/${clipId}/stream`,
      downloadUrl: `/api/videos/clips/${clipId}/download`,
      endFrameUrl,
      referenceCount: job.referenceCount ?? 0,
      previousClipId: job.previousClipId ?? null,
    };

    job.status = 'completed';
    job.apiStatus = 'done';
    job.videoUrl = outputUrl.trim();
    job.progressPhase = 'Verified MP4 archived and ready for playback';
    job.progressPercent = 100;
    job.clip = clip;
    job.error = null;
    job.updatedAt = clip.createdAt;
    job.elapsedSec = Math.max(
      1,
      Math.round((Date.parse(job.updatedAt) - Date.parse(job.startedAt)) / 1000)
    );
    aiportLastError = null;

    ledger.totalClipsGenerated += 1;
    ledger.totalSecondsRendered = Math.round((ledger.totalSecondsRendered + actualDuration) * 10) / 10;
    ledger.clips.unshift(clip);
    ledger.events.unshift({
      id: `evt_${Date.now()}`,
      timestamp: clip.createdAt,
      type: 'video_generation',
      projectId: job.projectId,
      shotCode: job.shotCode,
      engine: AIPORT_PROVIDER_LABEL,
      model: job.model,
      durationSec: actualDuration,
      resolution: job.resolution,
      creditsCharged: chargedIdr,
      status: 'success',
      detail: `Verified & archived ${actualDuration}s ${job.resolution} MP4 for Shot ${job.shotCode} via AIport (${job.model}).`,
    });
    ledger.events = ledger.events.slice(0, 60);
    await saveLedger();
    await saveJobs();
  } catch (err) {
    const errInfo: ApiErrorInfo = {
      code: 'MP4_RETRIEVAL_FAILED',
      httpStatus: 502,
      message: err instanceof Error ? err.message : 'Unable to verify and archive AIport MP4 video.',
      actionRequired: 'Check network connectivity and retry fetching the completed AIport job.',
    };
    job.status = 'failed';
    job.progressPhase = 'MP4 verification failed';
    job.progressPercent = 100;
    job.error = errInfo;
    job.updatedAt = new Date().toISOString();
    ledger.totalFailedRequests += 1;
    ledger.events.unshift({
      id: `evt_${Date.now()}`,
      timestamp: job.updatedAt,
      type: 'generation_error',
      projectId: job.projectId,
      shotCode: job.shotCode,
      engine: AIPORT_PROVIDER_LABEL,
      model: job.model,
      durationSec: 0,
      resolution: job.resolution,
      creditsCharged: 0,
      status: 'failed',
      detail: `${errInfo.code}: ${errInfo.message}`,
    });
    ledger.events = ledger.events.slice(0, 60);
    await saveLedger();
    await saveJobs();
  } finally {
    job.downloading = false;
  }
}

async function syncAiportJob(job: VideoJob, force = false): Promise<VideoJob> {
  if (job.provider !== 'aiport') return job;
  if (job.status === 'completed' || job.status === 'failed') return job;
  if (!job.interactionId || job.downloading) return job;

  const nowMs = Date.now();
  if (!force && job.lastPolledAtMs && nowMs - job.lastPolledAtMs < 3000) {
    job.elapsedSec = Math.max(0, Math.round((nowMs - Date.parse(job.startedAt)) / 1000));
    return job;
  }

  const apiKey = getAiportApiKey();
  if (!apiKey) {
    job.status = 'failed';
    job.progressPhase = 'Missing AIPORT_API_KEY';
    job.progressPercent = 100;
    job.error = {
      code: 'MISSING_API_KEY',
      httpStatus: 400,
      message: 'AIPORT_API_KEY is not configured on the backend server.',
      actionRequired: 'Add AIPORT_API_KEY in AI Studio Settings > Secrets.',
    };
    aiportKeyVerified = false;
    aiportLastError = job.error;
    job.updatedAt = new Date().toISOString();
    await saveJobs();
    return job;
  }

  job.lastPolledAtMs = nowMs;
  job.elapsedSec = Math.max(0, Math.round((nowMs - Date.parse(job.startedAt)) / 1000));
  const statusUrl = `${AIPORT_JOBS_ENDPOINT}/${encodeURIComponent(job.interactionId)}`;

  try {
    const res = await fetch(statusUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });

    const parsedResp = await readUpstreamResponse(res);

    if (!res.ok || parsedResp.isHtml || !parsedResp.isJson) {
      const errInfo = mapAiportError(
        res.status,
        parsedResp.data,
        parsedResp.isHtml
          ? `AIport job endpoint returned HTML (${res.status})`
          : `AIport job poll failed (${res.status})`,
        {
          model: job.model,
          sdkMethod: `GET ${statusUrl}`,
          upstreamRequest: { job_id: job.interactionId },
          upstreamHttpStatus: res.status,
          upstreamResponseBody: parsedResp.data,
        },
        { isHtml: parsedResp.isHtml, contentType: parsedResp.contentType, endpointUrl: statusUrl }
      );
      if (
        res.status === 401 ||
        res.status === 402 ||
        res.status === 403 ||
        res.status === 404 ||
        parsedResp.isHtml
      ) {
        job.status = 'failed';
        job.progressPhase = 'AIport job poll failed';
        job.progressPercent = 100;
        job.error = errInfo;
        job.updatedAt = new Date().toISOString();
        if (isAiportAuthFailureCode(errInfo.code)) {
          aiportKeyVerified = false;
          aiportLastError = errInfo;
        }
        await saveJobs();
      }
      return job;
    }

    const body = (parsedResp.data && typeof parsedResp.data === 'object' ? parsedResp.data : {}) as Record<
      string,
      unknown
    >;
    const rawStatus = String(body.status || '').toLowerCase();
    job.apiStatus = rawStatus || job.apiStatus;
    job.updatedAt = new Date().toISOString();

    if (typeof body.credits_used === 'number' && Number.isFinite(body.credits_used)) {
      job.creditsUsedIdr = body.credits_used;
      job.costUsd = Number((body.credits_used / AIPORT_USD_TO_IDR).toFixed(4));
    }
    if (typeof body.refunded === 'boolean') {
      job.refunded = body.refunded;
    }

    const resultUrlsArr = Array.isArray(body.result_urls) ? body.result_urls : [];
    const firstResultUrl =
      (typeof resultUrlsArr[0] === 'string' && resultUrlsArr[0].trim()) ||
      (typeof body.result_url === 'string' && body.result_url.trim()) ||
      null;

    if (firstResultUrl && firstResultUrl.startsWith('https://')) {
      job.videoUrl = firstResultUrl;
    }

    if (rawStatus === 'done') {
      if (!firstResultUrl || !firstResultUrl.startsWith('https://')) {
        const errInfo: ApiErrorInfo = {
          code: 'AIPORT_EMPTY_VIDEO_RESULT',
          httpStatus: 502,
          message: 'AIport marked the job as done, but did not return a downloadable MP4 result_url.',
          diagnostics: {
            model: job.model,
            sdkMethod: `GET ${statusUrl}`,
            upstreamRequest: { job_id: job.interactionId },
            upstreamHttpStatus: res.status,
            upstreamResponseBody: parsedResp.data,
          },
        };
        job.status = 'failed';
        job.progressPhase = 'Missing MP4 URL from AIport';
        job.progressPercent = 100;
        job.error = errInfo;
        await saveJobs();
        return job;
      }
      await downloadAiportVideo(job, job.interactionId, firstResultUrl);
      return job;
    }

    if (rawStatus === 'failed') {
      const errorMsg =
        typeof body.error_message === 'string' && body.error_message.trim()
          ? body.error_message.trim()
          : 'AIport reported video job failure.';
      const errInfo = mapAiportError(
        422,
        { error_message: errorMsg, error_code: body.error_code },
        job.refunded ? `${errorMsg} (Credits auto-refunded)` : errorMsg,
        {
          model: job.model,
          sdkMethod: `GET ${statusUrl}`,
          upstreamRequest: { job_id: job.interactionId },
          upstreamHttpStatus: res.status,
          upstreamResponseBody: parsedResp.data,
        }
      );
      job.status = 'failed';
      job.progressPhase = 'AIport generation failed';
      job.progressPercent = 100;
      job.error = errInfo;
      ledger.totalFailedRequests += 1;
      ledger.events.unshift({
        id: `evt_${Date.now()}`,
        timestamp: job.updatedAt,
        type: 'generation_error',
        projectId: job.projectId,
        shotCode: job.shotCode,
        engine: AIPORT_PROVIDER_LABEL,
        model: job.model,
        durationSec: 0,
        resolution: job.resolution,
        creditsCharged: 0,
        status: 'failed',
        detail: `${errInfo.code}: ${errInfo.message}`,
      });
      ledger.events = ledger.events.slice(0, 60);
      await saveLedger();
      await saveJobs();
      return job;
    }

    if (rawStatus === 'pending') {
      job.status = 'queued';
      job.progressPhase = `Queued on AIport (${job.model})...`;
      job.progressPercent = Math.max(job.progressPercent ?? 15, 20);
    } else {
      job.status = 'in_progress';
      job.progressPhase = `Generating MP4 on AIport (${job.model})...`;
      job.progressPercent = Math.min(90, Math.max(35, 35 + Math.round(job.elapsedSec * 1.4)));
    }
    await saveJobs();
    return job;
  } catch (err) {
    job.updatedAt = new Date().toISOString();
    job.progressPhase = `Waiting on AIport (${err instanceof Error ? err.message : 'network retry'})`;
    return job;
  }
}

async function syncJobByProvider(job: VideoJob, force = false): Promise<VideoJob> {
  if (job.provider === 'aiport') {
    return syncAiportJob(job, force);
  }
  if (job.provider === 'kling') {
    return syncKlingJob(job, force);
  }
  return syncBigModelJob(job, force);
}

async function verifyAiportConfiguration(options?: {
  recordLedgerEvent?: boolean;
}): Promise<{
  ok: boolean;
  hasApiKey: boolean;
  keyVerified: boolean;
  statusLabel: string;
  connectionState: ConnectionState;
  testedAt: string;
  balanceIdr: number | null;
  lowBalanceThresholdIdr: number | null;
  hasMultimodalModel: boolean;
  error: ApiErrorInfo | null;
}> {
  const apiKey = getAiportApiKey();
  const checkedAt = new Date().toISOString();
  aiportTestedAt = checkedAt;

  if (!apiKey) {
    aiportKeyVerified = false;
    aiportLastError = {
      code: 'MISSING_API_KEY',
      httpStatus: 400,
      message: 'AIPORT_API_KEY is not configured on the backend server.',
      actionRequired:
        'Add your AIport API key as AIPORT_API_KEY in AI Studio Settings > Secrets (backend only).',
    };
    return {
      ok: false,
      hasApiKey: false,
      keyVerified: false,
      statusLabel: 'AIPORT_API_KEY NOT SET',
      connectionState: 'not_configured',
      testedAt: checkedAt,
      balanceIdr: null,
      lowBalanceThresholdIdr: null,
      hasMultimodalModel: false,
      error: aiportLastError,
    };
  }

  try {
    // Strictly non-billable verification: GET /v1/balance (+ optional /v1/models?modality=video)
    const balanceCheck = await fetchAiportBalance(apiKey);
    if (!balanceCheck.ok) {
      aiportKeyVerified = false;
      aiportLastError = mapAiportError(
        balanceCheck.parsed.httpStatus,
        balanceCheck.parsed.data,
        `AIport verification returned HTTP ${balanceCheck.parsed.httpStatus}.`,
        {
          model: AIPORT_MINIMAX_MODEL_ID,
          sdkMethod: `GET ${AIPORT_BALANCE_ENDPOINT}`,
          upstreamRequest: {},
          upstreamHttpStatus: balanceCheck.parsed.httpStatus,
          upstreamResponseBody: balanceCheck.parsed.data,
        },
        {
          isHtml: balanceCheck.parsed.isHtml,
          contentType: balanceCheck.parsed.contentType,
          endpointUrl: AIPORT_BALANCE_ENDPOINT,
        }
      );

      if (options?.recordLedgerEvent) {
        ledger.events.unshift({
          id: `evt_${Date.now()}`,
          timestamp: checkedAt,
          type: 'connection_test',
          projectId: 'studio',
          engine: AIPORT_PROVIDER_LABEL,
          model: AIPORT_MINIMAX_MODEL_ID,
          durationSec: 0,
          creditsCharged: 0,
          status: 'failed',
          detail: `${aiportLastError.code}: ${aiportLastError.message}`,
        });
        ledger.events = ledger.events.slice(0, 60);
        await saveLedger();
      }

      return {
        ok: false,
        hasApiKey: true,
        keyVerified: false,
        statusLabel: 'MINIMAX AUTH ERROR',
        connectionState: 'error',
        testedAt: checkedAt,
        balanceIdr: null,
        lowBalanceThresholdIdr: null,
        hasMultimodalModel: false,
        error: aiportLastError,
      };
    }

    let hasMultimodalModel = false;
    try {
      const modelsRes = await fetch(AIPORT_MODELS_ENDPOINT, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      });
      const modelsParsed = await readUpstreamResponse(modelsRes);
      if (modelsRes.status === 403) {
        aiportKeyVerified = false;
        aiportLastError = mapAiportError(
          403,
          modelsParsed.data,
          'AIport API key does not have video modality permission.',
          {
            model: AIPORT_MINIMAX_MODEL_ID,
            sdkMethod: `GET ${AIPORT_MODELS_ENDPOINT}`,
            upstreamRequest: { modality: 'video' },
            upstreamHttpStatus: 403,
            upstreamResponseBody: modelsParsed.data,
          }
        );
        return {
          ok: false,
          hasApiKey: true,
          keyVerified: false,
          statusLabel: 'MINIMAX AUTH ERROR',
          connectionState: 'error',
          testedAt: checkedAt,
          balanceIdr: balanceCheck.balanceIdr,
          lowBalanceThresholdIdr: balanceCheck.lowBalanceThresholdIdr,
          hasMultimodalModel: false,
          error: aiportLastError,
        };
      }
      if (modelsRes.ok && modelsParsed.isJson && modelsParsed.data && typeof modelsParsed.data === 'object') {
        const mObj = modelsParsed.data as { data?: Array<{ id?: string }>; models?: Array<{ id?: string }> };
        const list = Array.isArray(mObj.data) ? mObj.data : Array.isArray(mObj.models) ? mObj.models : [];
        hasMultimodalModel = list.some((item) => item && item.id === AIPORT_MINIMAX_MODEL_ID);
      }
    } catch {
      // Optional model catalog check
    }

    aiportKeyVerified = true;
    aiportLastError = null;
    if (options?.recordLedgerEvent) {
      ledger.events.unshift({
        id: `evt_${Date.now()}`,
        timestamp: checkedAt,
        type: 'connection_test',
        projectId: 'studio',
        engine: AIPORT_PROVIDER_LABEL,
        model: AIPORT_MINIMAX_MODEL_ID,
        durationSec: 0,
        creditsCharged: 0,
        status: 'success',
        detail: `Verified AIPORT_API_KEY via non-billable /v1/balance check${
          balanceCheck.balanceIdr !== null
            ? ` (Balance: Rp ${balanceCheck.balanceIdr.toLocaleString('en-US')})`
            : ''
        }. ${hasMultimodalModel ? 'Confirmed minimax-h3-multimodal active.' : 'Ready for minimax-h3-multimodal.'}`,
      });
      ledger.events = ledger.events.slice(0, 60);
      await saveLedger();
    }

    return {
      ok: true,
      hasApiKey: true,
      keyVerified: true,
      statusLabel: 'MINIMAX CONNECTED',
      connectionState: 'connected',
      testedAt: checkedAt,
      balanceIdr: balanceCheck.balanceIdr,
      lowBalanceThresholdIdr: balanceCheck.lowBalanceThresholdIdr,
      hasMultimodalModel,
      error: null,
    };
  } catch (err) {
    aiportKeyVerified = false;
    const message = err instanceof Error ? err.message : 'Unable to reach AIport.';
    aiportLastError = {
      code: 'AIPORT_NETWORK_ERROR',
      httpStatus: 502,
      message: `Could not reach AIport API (${AIPORT_BASE_URL}): ${message}`,
      actionRequired: `Verify outbound network access to ${AIPORT_BASE_URL} and retry.`,
    };
    return {
      ok: false,
      hasApiKey: true,
      keyVerified: false,
      statusLabel: 'MINIMAX AUTH ERROR',
      connectionState: 'error',
      testedAt: checkedAt,
      balanceIdr: null,
      lowBalanceThresholdIdr: null,
      hasMultimodalModel: false,
      error: aiportLastError,
    };
  }
}

function toProxySafeApiErrorStatus(rawStatus: number): number {
  // The hosting nginx proxy runs with `proxy_intercept_errors on` and replaces
  // HTTP 403 -> /forbidden.html and HTTP 502/503/504 -> /warmup.html ("Starting Server...").
  // Mapping those status lines for backend JSON errors preserves real JSON bodies while
  // keeping the original upstream HTTP status inside error.httpStatus / diagnostics.
  if (rawStatus === 403) return 400;
  if (rawStatus === 502 || rawStatus === 503 || rawStatus === 504) return 500;
  if (rawStatus >= 400 && rawStatus < 600) return rawStatus;
  return 500;
}

function parseGeminiJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fall through to fence/brace extraction
  }

  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(stripped) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fall through to outermost object extraction
  }

  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const candidate = stripped.slice(firstBrace, lastBrace + 1);
    const parsed = JSON.parse(candidate) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  }

  throw new Error('Gemini response was not a valid JSON object.');
}

async function bootstrap(): Promise<void> {
  const bootStartedAt = Date.now();
  console.log('[UIPM Server] Initializing backend services...');

  await ensureDirectories();
  await loadLedger();
  await loadJobs();
  await loadCharacterRegistry();
  await detectFfmpeg();

  // Safe non-billable startup configuration check when AIPORT_API_KEY is present in process.env
  if (getAiportApiKey()) {
    void verifyAiportConfiguration({ recordLedgerEvent: false });
  }

  const app = express();
  app.use(express.json({ limit: '60mb' }));

  // Ensure every /api/* route sets safe headers and logs requests/failures without logging secrets or bodies
  app.use('/api', (req, res, next) => {
    const reqStartedAt = Date.now();
    const isAssetStream = req.path.startsWith('/assets/') || req.path.includes('/stream') || req.path.includes('/download');
    if (!isAssetStream) {
      res.setHeader('Cache-Control', 'no-store');
    }
    res.on('finish', () => {
      const elapsedMs = Date.now() - reqStartedAt;
      const shouldLog =
        req.path.startsWith('/special-mode/') ||
        req.path === '/health' ||
        res.statusCode >= 400;
      if (shouldLog) {
        console.log(
          `[UIPM API] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${elapsedMs}ms)`
        );
      }
    });
    next();
  });

  // Backend readiness health endpoint (must be registered before all SPA/static middleware)
  app.get('/api/health', (_req, res) => {
    res.status(200).type('application/json').json({
      status: 'ready',
      service: 'UIPM CINEMATIC AI STUDIO',
    });
  });

  // 0. Safe non-billable backend secret & provider configuration check (never exposes secret values)
  app.get('/api/video/config-check', async (req, res) => {
    const shouldVerify = req.query.verify === '1' || req.query.verify === 'true';
    if (shouldVerify && getAiportApiKey()) {
      await verifyAiportConfiguration({ recordLedgerEvent: false });
    }
    const aiportScope = inspectSecretEnvScope('AIPORT_API_KEY', ['MY_AIPORT_API_KEY']);
    const klingScope = inspectSecretEnvScope('KLING_API_KEY', ['MY_KLING_API_KEY', 'MY_KLING_ACCESS_KEY']);
    const bigmodelScope = inspectSecretEnvScope('BIGMODEL_API_KEY', ['MY_BIGMODEL_API_KEY']);
    const geminiScope = inspectSecretEnvScope('GEMINI_API_KEY', ['MY_GEMINI_API_KEY']);

    const hasAiportKey = Boolean(getAiportApiKey());
    const hasKlingKey = Boolean(getKlingApiKey());
    const hasBigmodelKey = Boolean(getBigModelApiKey());
    const hasGeminiKey = Boolean(getGeminiApiKey());

    const dotenvFileExists = fs.existsSync(path.resolve(__dirname, '.env'));
    const dotenvLocalFileExists = fs.existsSync(path.resolve(__dirname, '.env.local'));
    const envExamplePath = path.resolve(__dirname, '.env.example');
    const dotenvExampleExists = fs.existsSync(envExamplePath);
    let aiportKeyDeclaredInEnvExample = false;
    if (dotenvExampleExists) {
      try {
        const parsedExample = dotenv.parse(fs.readFileSync(envExamplePath, 'utf8'));
        aiportKeyDeclaredInEnvExample = Object.prototype.hasOwnProperty.call(
          parsedExample,
          'AIPORT_API_KEY'
        );
      } catch {
        aiportKeyDeclaredInEnvExample = false;
      }
    }

    res.json({
      ok: true,
      checkedAt: new Date().toISOString(),
      nonBillableCheck: true,
      envScope: {
        runtimeScope: 'backend_process_env',
        primaryProvider: 'aiport',
        dotenvFileExists,
        dotenvLocalFileExists,
        dotenvExampleExists,
        aiportKeyDeclaredInEnvExample,
        keyNamePresence: {
          AIPORT_API_KEY: aiportScope.inProcessEnv,
          AIPORT_API_BASE_URL: Boolean(process.env.AIPORT_API_BASE_URL?.trim()),
          MINIMAX_API_KEY: Boolean(process.env.MINIMAX_API_KEY?.trim()),
          KLING_API_KEY: klingScope.inProcessEnv,
          BIGMODEL_API_KEY: bigmodelScope.inProcessEnv,
          GEMINI_API_KEY: geminiScope.inProcessEnv,
        },
      },
      secrets: {
        AIPORT_API_KEY: {
          configured: hasAiportKey,
          verified: hasAiportKey && aiportKeyVerified,
          statusLabel: resolveAiportStatusLabel(),
          connectionState: resolveAiportConnectionState(),
          testedAt: aiportTestedAt,
          scope: aiportScope,
          error: !hasAiportKey
            ? 'AIPORT_API_KEY is not configured on the backend server.'
            : aiportLastError
            ? sanitizeSafeErrorMessage(aiportLastError.message)
            : null,
        },
        KLING_API_KEY: {
          configured: hasKlingKey,
          verified: hasKlingKey && klingKeyVerified,
          statusLabel: resolveKlingStatusLabel(),
          connectionState: resolveKlingConnectionState(),
          testedAt: klingTestedAt,
          scope: klingScope,
        },
        BIGMODEL_API_KEY: {
          configured: hasBigmodelKey,
          verified: hasBigmodelKey && bigmodelKeyVerified,
          statusLabel: resolveBigModelStatusLabel(),
          connectionState: resolveBigModelConnectionState(),
          testedAt: bigmodelTestedAt,
          scope: bigmodelScope,
        },
        GEMINI_API_KEY: {
          configured: hasGeminiKey,
          statusLabel: hasGeminiKey ? 'Configured (Free Tier Text)' : 'Not Set',
          scope: geminiScope,
        },
      },
    });
  });

  // 1. Video Engine Status (AIport MiniMax Standard + Kling AI Premium + BigModel.io Fallback + Google Free Tier)
  app.get('/api/video/status', (_req, res) => {
    const hasGeminiKey = Boolean(getGeminiApiKey());
    const hasBigmodelKey = Boolean(getBigModelApiKey());
    const hasKlingKey = Boolean(getKlingApiKey());
    const hasAiportKey = Boolean(getAiportApiKey());

    const aiportState = resolveAiportConnectionState();
    const minimaxStatusLabel = resolveAiportStatusLabel();
    const klingState = resolveKlingConnectionState();
    const klingStatusLabel = resolveKlingStatusLabel();
    const bigmodelState = resolveBigModelConnectionState();
    const bigmodelStatusLabel = resolveBigModelStatusLabel();

    const activeKlingSpec = KLING_MODEL_CATALOG[activeKlingModelId];
    const activeBigModelSpec = BIGMODEL_MODEL_CATALOG[activeBigModelModelId];
    const remainingCredits = Math.max(0, MONTHLY_CREDIT_ALLOWANCE - ledger.creditsConsumed);
    const activeJobsCount = Array.from(jobs.values()).filter(
      (j) => j.status === 'queued' || j.status === 'in_progress'
    ).length;

    const isAiportActive = activeProvider === 'aiport';
    const isKlingActive = activeProvider === 'kling';
    const isBigModelActive = activeProvider === 'bigmodel';
    const currentState = resolveConnectionState();

    const activeLimits = isAiportActive
      ? {
          minDurationSec: AIPORT_MIN_DURATION_SEC,
          maxDurationSec: AIPORT_MAX_DURATION_SEC,
          maxChainDurationSec: AIPORT_MAX_DURATION_SEC,
          maxReferenceImages: AIPORT_MAX_REFERENCE_IMAGES,
          defaultFrameRate: 24,
          defaultResolution: '720p',
          defaultAspectRatio: '16:9 Landscape',
          outputFormat: 'MP4',
          supportedResolutions: [...AIPORT_SUPPORTED_RESOLUTIONS],
          supportedAspectRatios: [...AIPORT_SUPPORTED_ASPECT_RATIOS],
          maxConcurrentJobs: MAX_CONCURRENT_JOBS,
        }
      : isKlingActive
      ? {
          minDurationSec: 5,
          maxDurationSec: 10,
          maxChainDurationSec: 10,
          maxReferenceImages: 1,
          defaultFrameRate: 24,
          defaultResolution: '720p',
          defaultAspectRatio: '16:9 Landscape',
          outputFormat: 'MP4',
          supportedResolutions: [...activeKlingSpec.supportedResolutions],
          supportedAspectRatios: [...KLING_SUPPORTED_ASPECT_RATIOS],
          maxConcurrentJobs: MAX_CONCURRENT_JOBS,
        }
      : {
          minDurationSec: activeBigModelSpec.minDurationSec,
          maxDurationSec: activeBigModelSpec.maxDurationSec,
          maxChainDurationSec: activeBigModelSpec.maxDurationSec,
          maxReferenceImages: activeBigModelSpec.maxReferenceImages,
          defaultFrameRate: 24,
          defaultResolution: activeBigModelSpec.defaultResolution,
          defaultAspectRatio: '16:9 Landscape',
          outputFormat: 'MP4',
          supportedResolutions: [...BIGMODEL_SUPPORTED_RESOLUTIONS],
          supportedAspectRatios: [...BIGMODEL_SUPPORTED_ASPECT_RATIOS],
          maxConcurrentJobs: MAX_CONCURRENT_JOBS,
        };

    const aiportReady =
      hasAiportKey &&
      (!aiportLastError || (!isAiportAuthFailureCode(aiportLastError.code) && aiportKeyVerified));
    const aiportVerifiedStrict = hasAiportKey && aiportKeyVerified;

    const klingReady =
      hasKlingKey &&
      (!klingLastError || (!isKlingAuthFailureCode(klingLastError.code) && klingKeyVerified));
    const klingVerifiedStrict = hasKlingKey && klingKeyVerified;

    res.json({
      promptOnlyMode: !isAiportActive && !isKlingActive && !isBigModelActive,
      freeVideoAvailable: false,
      videoGenerationAvailable: isAiportActive
        ? aiportReady
        : isKlingActive
        ? klingReady
        : isBigModelActive
        ? hasBigmodelKey
        : false,
      activeProvider,
      keyVerified: isAiportActive
        ? aiportVerifiedStrict
        : isKlingActive
        ? klingVerifiedStrict
        : isBigModelActive
        ? hasBigmodelKey && bigmodelKeyVerified
        : hasGeminiKey && keyVerified,
      statusLabel: isAiportActive
        ? minimaxStatusLabel
        : isKlingActive
        ? klingStatusLabel
        : isBigModelActive
        ? bigmodelStatusLabel
        : FREE_VIDEO_UNAVAILABLE_LABEL,
      minimaxStatusLabel,
      klingStatusLabel,
      bigmodelStatusLabel,
      provider: isAiportActive
        ? AIPORT_PROVIDER_LABEL
        : isKlingActive
        ? KLING_PROVIDER_LABEL
        : isBigModelActive
        ? BIGMODEL_PROVIDER_LABEL
        : PROVIDER_LABEL,
      baseUrl: isAiportActive
        ? AIPORT_BASE_URL
        : isKlingActive
        ? KLING_BASE_URL
        : isBigModelActive
        ? BIGMODEL_VIDEOS_ENDPOINT
        : undefined,
      requiredEnvVars: [
        'AIPORT_API_KEY (AIport MiniMax H3 Multimodal Standard — Backend Secret)',
        'KLING_API_KEY (Kling AI Premium Bearer API Key — Backend Secret)',
        'BIGMODEL_API_KEY (BigModel.io Fallback — Backend Secret)',
        'GEMINI_API_KEY (Google AI Studio Free Tier)',
      ],
      hasApiKey: isAiportActive
        ? hasAiportKey
        : isKlingActive
        ? hasKlingKey
        : isBigModelActive
        ? hasBigmodelKey
        : hasGeminiKey,
      hasAiportKey,
      hasKlingKey,
      hasBigmodelKey,
      hasGeminiKey,
      connectionState: currentState,
      testedAt: isAiportActive
        ? aiportTestedAt
        : isKlingActive
        ? klingTestedAt
        : isBigModelActive
        ? bigmodelTestedAt
        : testedAt,
      lastError: isAiportActive
        ? aiportLastError
        : isKlingActive
        ? klingLastError
        : isBigModelActive
        ? hasBigmodelKey
          ? bigmodelLastError
          : null
        : hasGeminiKey
        ? lastError
        : null,
      model: isAiportActive
        ? AIPORT_MINIMAX_MODEL_ID
        : isKlingActive
        ? activeKlingSpec.id
        : isBigModelActive
        ? activeBigModelSpec.id
        : 'None (No Free-Tier MP4 Model)',
      minimax: {
        id: 'aiport',
        tier: 'Standard',
        label: AIPORT_PROVIDER_LABEL,
        model: AIPORT_MINIMAX_MODEL_ID,
        endpoint: AIPORT_VIDEO_MULTIMODAL_ENDPOINT,
        hasApiKey: hasAiportKey,
        authMode: hasAiportKey ? 'bearer_api_key' : 'missing',
        keyVerified: aiportVerifiedStrict,
        connectionState: aiportState,
        statusLabel: minimaxStatusLabel,
        testedAt: aiportTestedAt,
        lastError: aiportLastError,
        balanceIdr: aiportBalanceIdr,
        lowBalanceThresholdIdr: aiportLowBalanceThresholdIdr,
        supportedResolutions: [...AIPORT_SUPPORTED_RESOLUTIONS],
        supportedAspectRatios: ['16:9 Landscape', '9:16 Vertical'],
        minDurationSec: AIPORT_MIN_DURATION_SEC,
        maxDurationSec: AIPORT_MAX_DURATION_SEC,
        maxDuration1080pSec: AIPORT_MAX_DURATION_1080P_SEC,
        maxReferenceImages: AIPORT_MAX_REFERENCE_IMAGES,
        supportsTextToVideo: true,
        supportsImageToVideo: true,
        supportsNativeAudio: true,
        ratesPerSecIdr: AIPORT_RATES_PER_SEC_IDR,
      },
      kling: {
        id: 'kling',
        tier: 'Premium',
        label: KLING_PROVIDER_LABEL,
        model: activeKlingSpec.id,
        endpoint: KLING_BASE_URL,
        hasApiKey: hasKlingKey,
        authMode: hasKlingKey ? 'bearer_api_key' : 'missing',
        keyVerified: klingVerifiedStrict,
        connectionState: klingState,
        statusLabel: klingStatusLabel,
        testedAt: klingTestedAt,
        lastError: klingLastError,
        supportedResolutions: [...activeKlingSpec.supportedResolutions],
        supportedAspectRatios: ['16:9 Landscape', '9:16 Vertical'],
        minDurationSec: 5,
        maxDurationSec: 10,
        supportsTextToVideo: activeKlingSpec.supportsTextToVideo,
        supportsImageToVideo: activeKlingSpec.supportsImageToVideo,
        supportsNativeAudio: activeKlingSpec.supportsNativeAudio,
        pricing: KLING_MODEL_CATALOG,
      },
      bigmodel: {
        id: 'bigmodel',
        label: BIGMODEL_PROVIDER_LABEL,
        model: activeBigModelSpec.id,
        fallbackModel: BIGMODEL_GROK_FALLBACK_MODEL_ID,
        endpoint: BIGMODEL_VIDEOS_ENDPOINT,
        hasApiKey: hasBigmodelKey,
        keyVerified: hasBigmodelKey && bigmodelKeyVerified,
        connectionState: bigmodelState,
        statusLabel: bigmodelStatusLabel,
        testedAt: bigmodelTestedAt,
        lastError: hasBigmodelKey ? bigmodelLastError : null,
        supportedResolutions: [...BIGMODEL_SUPPORTED_RESOLUTIONS],
        supportedAspectRatios: ['16:9 Landscape', '9:16 Vertical'],
        minDurationSec: activeBigModelSpec.minDurationSec,
        maxDurationSec: activeBigModelSpec.maxDurationSec,
        supportsImageToVideo: true,
        maxAllowedBalanceUsd: MAX_ALLOWED_BALANCE_USD,
        liveBalanceUsd: bigmodelLiveBalanceUsd,
        pricing: BIGMODEL_MODEL_CATALOG,
      },
      modelAudit: GOOGLE_VIDEO_MODEL_AUDIT,
      ffmpegAvailable,
      activeJobsCount,
      limits: activeLimits,
      ledger: {
        monthlyCreditAllowance: MONTHLY_CREDIT_ALLOWANCE,
        creditsConsumed: ledger.creditsConsumed,
        remainingCredits,
        totalClipsGenerated: ledger.totalClipsGenerated,
        totalFilmsAssembled: ledger.totalFilmsAssembled,
        totalSecondsRendered: ledger.totalSecondsRendered,
        totalFailedRequests: ledger.totalFailedRequests,
        recentEvents: ledger.events.slice(0, 20),
      },
    });
  });

  // 1b. Switch configured active video provider and optional model
  app.post('/api/video/provider', (req, res) => {
    const body = req.body as { provider?: string; model?: string };
    const requested = String(body?.provider || '').trim();
    if (
      requested !== 'aiport' &&
      requested !== 'kling' &&
      requested !== 'bigmodel' &&
      requested !== 'google_free_tier'
    ) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_PROVIDER',
          httpStatus: 400,
          message: 'Supported providers are "aiport", "kling", "bigmodel", and "google_free_tier".',
        },
      });
      return;
    }
    activeProvider = requested;
    if (requested === 'kling' && typeof body?.model === 'string' && body.model.trim()) {
      const m = body.model.trim() as KlingModelId;
      if (m in KLING_MODEL_CATALOG) {
        activeKlingModelId = m;
      }
    }
    if (requested === 'bigmodel' && typeof body?.model === 'string' && body.model.trim()) {
      const m = body.model.trim();
      if (m === BIGMODEL_MINIMAX_MODEL_ID || m === BIGMODEL_GROK_FALLBACK_MODEL_ID) {
        activeBigModelModelId = m;
      }
    }
    res.json({
      ok: true,
      activeProvider,
      model:
        activeProvider === 'aiport'
          ? AIPORT_MINIMAX_MODEL_ID
          : activeProvider === 'kling'
          ? activeKlingModelId
          : activeProvider === 'bigmodel'
          ? activeBigModelModelId
          : 'None (No Free-Tier MP4 Model)',
    });
  });

  // 1c. Non-billable pre-flight cost estimate & check (never creates a task or spends credits)
  app.post('/api/video/estimate', async (req, res) => {
    const body = req.body as {
      provider?: string;
      model?: string;
      engine?: string;
      resolution?: string;
      durationSec?: number;
      sound?: 'on' | 'off';
      verifyUpstream?: boolean;
    };

    const rawProvider = String(body?.provider || '').trim().toLowerCase();
    const rawEngine = String(body?.engine || '').trim().toLowerCase();
    const rawModel = String(body?.model || '').trim().toLowerCase();

    const isAiport =
      rawProvider === 'aiport' ||
      rawModel === AIPORT_MINIMAX_MODEL_ID ||
      rawEngine.includes('aiport') ||
      rawEngine.includes('multimodal') ||
      (!rawProvider &&
        !rawEngine.includes('kling') &&
        !rawModel.startsWith('kling-') &&
        !rawEngine.includes('bigmodel') &&
        !rawEngine.includes('grok') &&
        activeProvider === 'aiport');

    if (isAiport) {
      const rawRes = String(body?.resolution || '720p').trim().toLowerCase();
      const safeResolution: '480p' | '720p' | '1080p' =
        rawRes === '480p' ? '480p' : rawRes === '1080p' ? '1080p' : '720p';
      const rawDuration = Math.round(Number(body?.durationSec) || 6);
      const maxForRes =
        safeResolution === '1080p' ? AIPORT_MAX_DURATION_1080P_SEC : AIPORT_MAX_DURATION_SEC;
      const durationValid = rawDuration >= AIPORT_MIN_DURATION_SEC && rawDuration <= maxForRes;
      const clampedDuration = Math.max(AIPORT_MIN_DURATION_SEC, Math.min(maxForRes, rawDuration));
      const est = computeAiportEstimate(safeResolution, clampedDuration);

      let liveBalanceIdr = aiportBalanceIdr;
      let upstreamReason: string | undefined;
      if (body?.verifyUpstream && getAiportApiKey()) {
        try {
          const bal = await fetchAiportBalance(getAiportApiKey()!);
          if (bal.ok) {
            liveBalanceIdr = bal.balanceIdr;
          } else {
            upstreamReason = extractAiportErrorFields(
              bal.parsed.data,
              `AIport balance check returned HTTP ${bal.parsed.httpStatus}.`
            ).message;
          }
        } catch {
          // Optional upstream balance refresh
        }
      }

      const withinBalance =
        liveBalanceIdr === null ? true : est.estimatedCostIdr <= liveBalanceIdr;
      const reason = !durationValid
        ? safeResolution === '1080p'
          ? `AIport MiniMax H3 Multimodal supports 4–10s at 1080p (requested ${rawDuration}s).`
          : `AIport MiniMax H3 Multimodal supports 4–15s at ${safeResolution} (requested ${rawDuration}s).`
        : !withinBalance && liveBalanceIdr !== null
        ? `Estimated cost Rp ${est.estimatedCostIdr.toLocaleString('en-US')} exceeds AIport balance (Rp ${liveBalanceIdr.toLocaleString('en-US')}).`
        : upstreamReason;

      res.json({
        ok: true,
        provider: 'aiport',
        model: AIPORT_MINIMAX_MODEL_ID,
        modelLabel: AIPORT_PROVIDER_LABEL,
        isFallback: false,
        resolution: safeResolution,
        durationSec: rawDuration,
        ratePerSecUsd: est.ratePerSecUsd,
        estimatedCostUsd: est.estimatedCostUsd,
        ratePerSecIdr: est.ratePerSecIdr,
        estimatedCostIdr: est.estimatedCostIdr,
        balanceIdr: liveBalanceIdr,
        estimatedUnits: null,
        supportsNativeAudio: true,
        audioEnabled: true,
        maxAllowedBalanceUsd: null,
        availableBalanceUsd:
          liveBalanceIdr !== null ? Number((liveBalanceIdr / AIPORT_USD_TO_IDR).toFixed(4)) : null,
        liveBalanceUsd:
          liveBalanceIdr !== null ? Number((liveBalanceIdr / AIPORT_USD_TO_IDR).toFixed(4)) : null,
        withinBudget: durationValid && withinBalance,
        ...(reason ? { reason } : {}),
      });
      return;
    }

    const isKling =
      rawProvider === 'kling' ||
      (!rawProvider &&
        (rawEngine.includes('kling') || rawModel.startsWith('kling-') || activeProvider === 'kling')) &&
      !rawEngine.includes('bigmodel') &&
      !rawEngine.includes('minimax') &&
      !rawEngine.includes('grok');

    if (isKling) {
      const modelSpec = resolveRequestedKlingModel({
        model: body?.model,
        engine: body?.engine,
      });
      const rawRes = String(body?.resolution || '720p').trim().toLowerCase();
      const safeResolution: '720p' | '1080p' = rawRes === '1080p' || rawRes === 'pro' ? '1080p' : '720p';
      const rawDuration = Math.round(Number(body?.durationSec) || 5);
      const durationValid = modelSpec.allowedDurationsSec.includes(rawDuration);
      const sound: 'on' | 'off' = body?.sound === 'on' ? 'on' : 'off';
      const est = computeKlingEstimate(modelSpec, safeResolution, durationValid ? rawDuration : 5, sound);

      res.json({
        ok: true,
        provider: 'kling',
        model: modelSpec.id,
        modelLabel: modelSpec.label,
        isFallback: false,
        resolution: safeResolution,
        durationSec: rawDuration,
        ratePerSecUsd: est.ratePerSecUsd,
        estimatedCostUsd: est.estimatedCostUsd,
        estimatedUnits: est.estimatedUnits,
        supportsNativeAudio: modelSpec.supportsNativeAudio,
        audioEnabled: est.audioEnabled,
        maxAllowedBalanceUsd: null,
        availableBalanceUsd: null,
        liveBalanceUsd: null,
        withinBudget: durationValid,
        ...(!durationValid
          ? {
              reason: `Kling AI supports ${modelSpec.allowedDurationsSec.join('s or ')}s durations (requested ${rawDuration}s).`,
            }
          : {}),
      });
      return;
    }

    const modelSpec = resolveRequestedBigModelModel({
      model: body?.model,
      engine: body?.engine,
    });
    const rawRes = String(body?.resolution || modelSpec.defaultResolution).trim().toLowerCase();
    const safeResolution: '480p' | '720p' = rawRes === '720p' ? '720p' : '480p';
    const rawDuration = Math.round(Number(body?.durationSec) || modelSpec.minDurationSec);
    const ratePerSecUsd = modelSpec.ratesPerSecUsd[safeResolution];
    const estimatedCostUsd = computeLocalEstimatedCostUsd(modelSpec, safeResolution, rawDuration);
    const durationValid =
      rawDuration >= modelSpec.minDurationSec && rawDuration <= modelSpec.maxDurationSec;

    let liveBalanceUsd = bigmodelLiveBalanceUsd;
    let availableBalanceUsd = MAX_ALLOWED_BALANCE_USD;
    let upstreamReason: string | undefined;

    if (body?.verifyUpstream && getBigModelApiKey() && estimatedCostUsd <= MAX_ALLOWED_BALANCE_USD + 1e-9) {
      try {
        const usage = await fetchBigModelUsage(getBigModelApiKey()!);
        if (usage.ok && usage.remainingUsd !== null) {
          liveBalanceUsd = usage.remainingUsd;
          availableBalanceUsd = Math.min(MAX_ALLOWED_BALANCE_USD, usage.remainingUsd);
        } else if (!usage.ok) {
          upstreamReason = extractBigModelErrorMessage(
            usage.parsed.data,
            `Balance check returned HTTP ${usage.parsed.httpStatus}.`
          );
        }
      } catch {
        // Keep local cap if upstream usage is unreachable
      }
    }

    const withinBudget =
      durationValid && estimatedCostUsd <= availableBalanceUsd + 1e-9;

    const reason = !durationValid
      ? `Duration ${rawDuration}s is outside ${modelSpec.id} limits (${modelSpec.minDurationSec}–${modelSpec.maxDurationSec}s).`
      : estimatedCostUsd > MAX_ALLOWED_BALANCE_USD + 1e-9
      ? `Estimated cost $${estimatedCostUsd.toFixed(2)} USD exceeds the $${MAX_ALLOWED_BALANCE_USD.toFixed(2)} USD balance cap.`
      : estimatedCostUsd > availableBalanceUsd + 1e-9
      ? `Estimated cost $${estimatedCostUsd.toFixed(2)} USD exceeds available balance ($${availableBalanceUsd.toFixed(2)} USD).`
      : upstreamReason;

    res.json({
      ok: true,
      provider: 'bigmodel',
      model: modelSpec.id,
      modelLabel: modelSpec.label,
      isFallback: Boolean(modelSpec.isFallback),
      resolution: safeResolution,
      durationSec: rawDuration,
      ratePerSecUsd,
      estimatedCostUsd,
      estimatedUnits: null,
      supportsNativeAudio: false,
      audioEnabled: false,
      maxAllowedBalanceUsd: MAX_ALLOWED_BALANCE_USD,
      availableBalanceUsd,
      liveBalanceUsd,
      withinBudget,
      ...(reason ? { reason } : {}),
    });
  });

  // 2. Non-billable provider key verification (never triggers paid video generation)
  app.post('/api/video/test-connection', async (req, res) => {
    const reqBody = req.body as { provider?: string; model?: string };
    const requestedProvider = String(reqBody?.provider || activeProvider).trim();

    if (requestedProvider === 'aiport') {
      const check = await verifyAiportConfiguration({ recordLedgerEvent: true });
      if (!check.ok) {
        const status = check.error?.httpStatus || (check.hasApiKey ? 502 : 400);
        const safeMessage = sanitizeSafeErrorMessage(
          check.error?.message || 'AIPORT_API_KEY is not configured on the backend server.'
        );
        res.status(status).json({
          ok: false,
          configured: check.hasApiKey,
          provider: AIPORT_PROVIDER_LABEL,
          model: AIPORT_MINIMAX_MODEL_ID,
          keyVerified: false,
          statusLabel: check.statusLabel,
          connectionState: check.connectionState,
          error: {
            code: check.error?.code || 'MISSING_API_KEY',
            httpStatus: status,
            message: safeMessage,
            ...(check.error?.actionRequired
              ? { actionRequired: check.error.actionRequired }
              : {}),
          },
        });
        return;
      }

      res.json({
        ok: true,
        configured: true,
        provider: AIPORT_PROVIDER_LABEL,
        model: AIPORT_MINIMAX_MODEL_ID,
        keyVerified: true,
        balanceIdr: check.balanceIdr,
        lowBalanceThresholdIdr: check.lowBalanceThresholdIdr,
        statusLabel: 'MINIMAX CONNECTED',
        connectionState: 'connected',
        testedAt: check.testedAt,
      });
      return;
    }

    if (requestedProvider === 'kling') {
      const targetSpec = reqBody?.model
        ? resolveRequestedKlingModel({ model: reqBody.model })
        : KLING_MODEL_CATALOG[activeKlingModelId];
      const apiKey = getKlingApiKey();
      klingTestedAt = new Date().toISOString();

      if (!apiKey) {
        klingKeyVerified = false;
        klingLastError = {
          code: 'MISSING_API_KEY',
          httpStatus: 400,
          message: 'KLING_API_KEY is not configured on the backend server.',
          actionRequired: 'Add your Kling AI API key as KLING_API_KEY in AI Studio Settings > Secrets (backend only).',
        };
        res.status(400).json({
          ok: false,
          provider: KLING_PROVIDER_LABEL,
          model: targetSpec.id,
          freeVideoAvailable: false,
          videoGenerationAvailable: false,
          hasApiKey: false,
          authMode: 'missing',
          keyVerified: false,
          statusLabel: 'KLING_API_KEY NOT SET',
          connectionState: 'not_configured',
          error: klingLastError,
        });
        return;
      }

      const verifyUrl = `${KLING_TEXT2VIDEO_ENDPOINT}?pageNum=1&pageSize=1`;
      try {
        const checkRes = await fetch(verifyUrl, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
        });
        const parsedResp = await readUpstreamResponse(checkRes);
        const body = (parsedResp.data && typeof parsedResp.data === 'object' ? parsedResp.data : {}) as Record<
          string,
          unknown
        >;
        const klingCode = typeof body.code === 'number' ? body.code : Number(body.code);

        if (!checkRes.ok || parsedResp.isHtml || !parsedResp.isJson || klingCode !== 0) {
          klingKeyVerified = false;
          klingLastError = mapKlingError(
            checkRes.status,
            parsedResp.data,
            `Kling AI verification returned HTTP ${checkRes.status}.`,
            {
              model: targetSpec.id,
              sdkMethod: `GET ${verifyUrl}`,
              upstreamRequest: { pageNum: 1, pageSize: 1 },
              upstreamHttpStatus: checkRes.status,
              upstreamResponseBody: parsedResp.data,
            },
            {
              isHtml: parsedResp.isHtml,
              contentType: parsedResp.contentType,
              endpointUrl: verifyUrl,
            }
          );
          ledger.events.unshift({
            id: `evt_${Date.now()}`,
            timestamp: klingTestedAt,
            type: 'connection_test',
            projectId: 'studio',
            engine: KLING_PROVIDER_LABEL,
            model: targetSpec.id,
            durationSec: 0,
            creditsCharged: 0,
            status: 'failed',
            detail: `${klingLastError.code}: ${klingLastError.message}`,
          });
          ledger.events = ledger.events.slice(0, 60);
          await saveLedger();

          res.status(klingLastError.httpStatus || 502).json({
            ok: false,
            provider: KLING_PROVIDER_LABEL,
            model: targetSpec.id,
            videoGenerationAvailable: false,
            hasApiKey: true,
            authMode: 'bearer_api_key',
            keyVerified: false,
            statusLabel: 'KLING AUTH ERROR',
            connectionState: 'error',
            error: klingLastError,
          });
          return;
        }

        // Optional non-billable resource pack quota query
        try {
          const endMs = Date.now();
          const startMs = endMs - 30 * 24 * 60 * 60 * 1000;
          await fetch(`${KLING_COSTS_ENDPOINT}?start_time=${startMs}&end_time=${endMs}`, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
          });
        } catch {
          // Account costs check is informational only
        }

        klingKeyVerified = true;
        klingLastError = null;
        ledger.events.unshift({
          id: `evt_${Date.now()}`,
          timestamp: klingTestedAt,
          type: 'connection_test',
          projectId: 'studio',
          engine: KLING_PROVIDER_LABEL,
          model: targetSpec.id,
          durationSec: 0,
          creditsCharged: 0,
          status: 'success',
          detail: `Verified KLING_API_KEY Bearer authentication via non-billable ${KLING_BASE_URL} check (HTTP ${checkRes.status}, code 0). Ready for ${targetSpec.id}.`,
        });
        ledger.events = ledger.events.slice(0, 60);
        await saveLedger();

        res.json({
          ok: true,
          provider: KLING_PROVIDER_LABEL,
          model: targetSpec.id,
          freeVideoAvailable: false,
          videoGenerationAvailable: true,
          hasApiKey: true,
          authMode: 'bearer_api_key',
          keyVerified: true,
          statusLabel: 'KLING CONNECTED',
          connectionState: 'connected',
          testedAt: klingTestedAt,
        });
        return;
      } catch (err) {
        klingKeyVerified = false;
        const message = err instanceof Error ? err.message : 'Unable to reach Kling AI.';
        klingLastError = {
          code: 'KLING_NETWORK_ERROR',
          httpStatus: 502,
          message: `Could not reach Kling AI Open Platform gateway: ${message}`,
          actionRequired: `Verify outbound network access to ${KLING_BASE_URL} and retry.`,
        };
        res.status(502).json({
          ok: false,
          provider: KLING_PROVIDER_LABEL,
          model: targetSpec.id,
          videoGenerationAvailable: false,
          keyVerified: false,
          statusLabel: 'KLING AUTH ERROR',
          connectionState: 'error',
          error: klingLastError,
        });
        return;
      }
    }

    if (requestedProvider === 'bigmodel') {
      const targetSpec = reqBody?.model || reqBody?.provider
        ? resolveRequestedBigModelModel({ model: reqBody?.model })
        : BIGMODEL_MODEL_CATALOG[activeBigModelModelId];
      const apiKey = getBigModelApiKey();
      bigmodelTestedAt = new Date().toISOString();

      if (!apiKey) {
        bigmodelKeyVerified = false;
        bigmodelLastError = {
          code: 'MISSING_API_KEY',
          httpStatus: 400,
          message: 'BIGMODEL_API_KEY is not configured on the server.',
          actionRequired:
            'Add your BigModel.io API key as BIGMODEL_API_KEY in AI Studio Settings > Secrets (backend only).',
        };
        res.status(400).json({
          ok: false,
          provider: BIGMODEL_PROVIDER_LABEL,
          model: targetSpec.id,
          freeVideoAvailable: false,
          videoGenerationAvailable: false,
          keyVerified: false,
          statusLabel: 'BIGMODEL_API_KEY NOT SET',
          connectionState: 'not_configured',
          error: bigmodelLastError,
        });
        return;
      }

      try {
        // Free read-only video model list check — never invokes POST /v1/videos
        const checkRes = await fetch(BIGMODEL_MODELS_ENDPOINT, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
        });

        const parsedResp = await readUpstreamResponse(checkRes);

        if (!checkRes.ok || parsedResp.isHtml || !parsedResp.isJson) {
          bigmodelKeyVerified = false;
          bigmodelLastError = mapBigModelError(
            checkRes.status,
            parsedResp.data,
            `BigModel.io verification returned HTTP ${checkRes.status}.`,
            {
              model: targetSpec.id,
              sdkMethod: `GET ${BIGMODEL_MODELS_ENDPOINT}`,
              upstreamRequest: { type: 'video' },
              upstreamHttpStatus: checkRes.status,
              upstreamResponseBody: parsedResp.data,
            },
            {
              isHtml: parsedResp.isHtml,
              contentType: parsedResp.contentType,
              endpointUrl: BIGMODEL_MODELS_ENDPOINT,
            }
          );
          ledger.events.unshift({
            id: `evt_${Date.now()}`,
            timestamp: bigmodelTestedAt,
            type: 'connection_test',
            projectId: 'studio',
            engine: BIGMODEL_PROVIDER_LABEL,
            model: targetSpec.id,
            durationSec: 0,
            creditsCharged: 0,
            status: 'failed',
            detail: `${bigmodelLastError.code}: ${bigmodelLastError.message}`,
          });
          ledger.events = ledger.events.slice(0, 60);
          await saveLedger();

          res.status(bigmodelLastError.httpStatus || 502).json({
            ok: false,
            provider: BIGMODEL_PROVIDER_LABEL,
            model: targetSpec.id,
            videoGenerationAvailable: false,
            keyVerified: false,
            statusLabel: 'BIGMODEL AUTH ERROR',
            connectionState: 'error',
            error: bigmodelLastError,
          });
          return;
        }

        const modelsObj = (
          parsedResp.data && typeof parsedResp.data === 'object' ? parsedResp.data : {}
        ) as { data?: Array<{ id?: string }> };
        const hasTargetModel =
          Array.isArray(modelsObj.data) &&
          modelsObj.data.some((m) => m && m.id === targetSpec.id);

        // Non-billable usage check to inspect live balance when key is valid
        try {
          await fetchBigModelUsage(apiKey);
        } catch {
          // Optional balance refresh
        }

        bigmodelKeyVerified = true;
        bigmodelLastError = null;
        ledger.events.unshift({
          id: `evt_${Date.now()}`,
          timestamp: bigmodelTestedAt,
          type: 'connection_test',
          projectId: 'studio',
          engine: BIGMODEL_PROVIDER_LABEL,
          model: targetSpec.id,
          durationSec: 0,
          creditsCharged: 0,
          status: 'success',
          detail: hasTargetModel
            ? `Verified BIGMODEL_API_KEY configuration (non-billable check, HTTP ${checkRes.status}). Confirmed ${targetSpec.id} is active.`
            : `Verified BIGMODEL_API_KEY configuration (non-billable check, HTTP ${checkRes.status}). Ready for ${targetSpec.id}.`,
        });
        ledger.events = ledger.events.slice(0, 60);
        await saveLedger();

        res.json({
          ok: true,
          provider: BIGMODEL_PROVIDER_LABEL,
          model: targetSpec.id,
          freeVideoAvailable: false,
          videoGenerationAvailable: true,
          keyVerified: true,
          liveBalanceUsd: bigmodelLiveBalanceUsd,
          statusLabel: 'BIGMODEL CONNECTED',
          connectionState: 'connected',
          testedAt: bigmodelTestedAt,
        });
        return;
      } catch (err) {
        bigmodelKeyVerified = false;
        const message = err instanceof Error ? err.message : 'Unable to reach BigModel.io.';
        bigmodelLastError = {
          code: 'BIGMODEL_NETWORK_ERROR',
          httpStatus: 502,
          message: `Could not reach BigModel.io metadata endpoint: ${message}`,
          actionRequired:
            'BIGMODEL_API_KEY is set on the server. Confirm outbound network access to bigmodel.io.',
        };
        res.status(502).json({
          ok: false,
          provider: BIGMODEL_PROVIDER_LABEL,
          model: targetSpec.id,
          videoGenerationAvailable: false,
          keyVerified: false,
          statusLabel: 'BIGMODEL AUTH ERROR',
          connectionState: 'error',
          error: bigmodelLastError,
        });
        return;
      }
    }

    // Google AI Studio Free Tier Only key verification
    const apiKey = getGeminiApiKey();

    if (!apiKey) {
      keyVerified = false;
      testedAt = new Date().toISOString();
      lastError = {
        code: 'MISSING_API_KEY',
        httpStatus: 400,
        message: 'FREE VIDEO GENERATION NOT AVAILABLE — GEMINI_API_KEY is not configured on the server.',
        actionRequired:
          'Add your free-tier Google AI Studio GEMINI_API_KEY in AI Studio Settings > Secrets. Note: Google AI Studio free tier does not include any MP4 video-generation model.',
      };
      res.status(400).json({
        ok: false,
        freeVideoAvailable: false,
        keyVerified: false,
        statusLabel: FREE_VIDEO_UNAVAILABLE_LABEL,
        connectionState: 'not_configured',
        error: lastError,
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const page = await ai.models.list({ config: { pageSize: 5 } });
      const listedModels: string[] = [];
      for await (const m of page) {
        if (m.name) listedModels.push(m.name);
        if (listedModels.length >= 5) break;
      }

      keyVerified = true;
      testedAt = new Date().toISOString();
      lastError = null;

      ledger.events.unshift({
        id: `evt_${Date.now()}`,
        timestamp: testedAt,
        type: 'connection_test',
        projectId: 'studio',
        engine: PROVIDER_LABEL,
        model: 'Free-Tier Metadata Check',
        durationSec: 0,
        creditsCharged: 0,
        status: 'success',
        detail: `Verified free-tier Google AI Studio key (${listedModels.length} models listed). Free MP4 video generation unavailable.`,
      });
      ledger.events = ledger.events.slice(0, 60);
      await saveLedger();

      res.json({
        ok: true,
        freeVideoAvailable: false,
        keyVerified: true,
        statusLabel: FREE_VIDEO_UNAVAILABLE_LABEL,
        connectionState: 'free_tier_unavailable',
        testedAt,
        model: 'None (No Free-Tier MP4 Model)',
        provider: PROVIDER_LABEL,
        listedModels,
        modelAudit: GOOGLE_VIDEO_MODEL_AUDIT,
      });
    } catch (err) {
      keyVerified = false;
      testedAt = new Date().toISOString();
      const message = err instanceof Error ? err.message : 'Unable to verify Google AI Studio API key.';
      lastError = {
        code: 'GOOGLE_KEY_CHECK_FAILED',
        httpStatus: 401,
        message,
        actionRequired:
          'Verify your free-tier Google AI Studio GEMINI_API_KEY in Settings > Secrets. Note: even with a valid free-tier key, FREE VIDEO GENERATION NOT AVAILABLE.',
      };
      ledger.events.unshift({
        id: `evt_${Date.now()}`,
        timestamp: testedAt,
        type: 'connection_test',
        projectId: 'studio',
        engine: PROVIDER_LABEL,
        model: 'Free-Tier Metadata Check',
        durationSec: 0,
        creditsCharged: 0,
        status: 'failed',
        detail: `Google AI Studio key verification failed: ${message}`,
      });
      ledger.events = ledger.events.slice(0, 60);
      await saveLedger();

      res.status(401).json({
        ok: false,
        freeVideoAvailable: false,
        keyVerified: false,
        statusLabel: FREE_VIDEO_UNAVAILABLE_LABEL,
        connectionState: 'error',
        error: lastError,
      });
    }
  });

  // 3. Video Generation: AIport MiniMax H3 Multimodal (Standard) + Kling AI (Premium) + BigModel.io fallback OR Google Free Tier guard
  app.post('/api/video/generate', async (req, res) => {
    const body = req.body as {
      provider?: string;
      model?: string;
      projectId?: string;
      sceneId?: string;
      shotCode?: string;
      engine?: string;
      prompt?: string;
      negativePrompt?: string;
      aspectRatio?: string;
      durationSec?: number;
      resolution?: string;
      generationMode?: 'text2video' | 'image2video' | 'multimodal';
      sound?: 'on' | 'off';
      firstFrameImage?: string | null;
      referenceImages?: Array<{
        label?: string;
        role?: string;
        pathOrDataUrl?: string;
      }>;
      characterIds?: string[];
      previousClipId?: string | null;
    };

    const projectId = String(body.projectId || '').trim();
    const sceneId = String(body.sceneId || '').trim();
    const shotCode = String(body.shotCode || 'SHOT-01').trim();
    const engine = String(body.engine || 'AIport MiniMax H3 Multimodal').trim();
    let prompt = String(body.prompt || '').trim();
    const aspectRatio = String(body.aspectRatio || '16:9 Landscape').trim();
    const resolution = String(body.resolution || '720p').trim().toLowerCase();

    if (!projectId || !sceneId || !prompt) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_REQUEST',
          httpStatus: 400,
          message: 'projectId, sceneId, and Video Prompt are required.',
        },
      });
      return;
    }

    // Automatically resolve any locked characters referenced by ID from the permanent server registry
    const hasExplicitCharacterIds = Array.isArray(body.characterIds);
    const requestedCharacterIds = Array.isArray(body.characterIds)
      ? body.characterIds
          .filter((cid): cid is string => typeof cid === 'string' && isSafeId(cid.trim()))
          .map((cid) => cid.trim())
      : [];
    const registryCharacters = requestedCharacterIds
      .map((cid) => characterRegistry.get(cid))
      .filter((c): c is PersistedCharacterRecord => Boolean(c));

    // Only scan prompt by character name when the caller omitted characterIds completely
    if (!hasExplicitCharacterIds && registryCharacters.length === 0) {
      for (const rec of characterRegistry.values()) {
        if (rec.continuityLock.isLocked && prompt.includes(rec.name)) {
          registryCharacters.push(rec);
        }
      }
    }

    const injectedServerCharacterNotes: string[] = [];
    for (const rec of registryCharacters) {
      if (!rec.continuityLock.isLocked) continue;
      const alreadyHasSpecs =
        prompt.includes(rec.name) &&
        (prompt.includes(rec.visualLockPrompt) || prompt.includes(rec.wardrobeLock));
      if (!alreadyHasSpecs) {
        injectedServerCharacterNotes.push(
          `${rec.name} [CONTINUITY LOCKED | Identity: ${rec.ageAndBuild}; ${rec.visualLockPrompt}${
            rec.portraitUrl ? ' (match primary character portrait exactly)' : ''
          }; Appearance: ${rec.hairAndMakeupLock}; Wardrobe & Props: ${rec.wardrobeLock}${
            rec.keyProps.length > 0 ? `; Key Props: ${rec.keyProps.join(', ')}` : ''
          }; Voice & Personality: Vocal cadence: ${rec.vocalCadence}; Traits/Arc: ${rec.psychologicalArc}]`
        );
      }
    }
    if (injectedServerCharacterNotes.length > 0) {
      prompt = `${prompt}\n\n[LOCKED CHARACTER CONTINUITY — SERVER VERIFIED] ${injectedServerCharacterNotes.join('; ')}`;
    }

    const reqProvider = String(body.provider || '').trim().toLowerCase();
    const lowerEngine = engine.toLowerCase();
    const lowerModel = String(body.model || '').trim().toLowerCase();

    const useAiport =
      reqProvider === 'aiport' ||
      (!reqProvider &&
        (engine === 'AIport MiniMax H3 Multimodal' ||
          lowerModel === AIPORT_MINIMAX_MODEL_ID ||
          lowerEngine.includes('aiport') ||
          lowerEngine.includes('multimodal') ||
          (lowerEngine.includes('minimax') && !lowerEngine.includes('bigmodel'))));

    const useBigModel =
      !useAiport &&
      (reqProvider === 'bigmodel' ||
        (!reqProvider &&
          (engine === 'BigModel MiniMax H3' ||
            engine === 'BigModel Grok Video 1.5' ||
            lowerEngine.includes('bigmodel') ||
            lowerEngine.includes('grok'))));

    const useKling =
      !useAiport &&
      !useBigModel &&
      (reqProvider === 'kling' ||
        (!reqProvider && (lowerEngine.includes('kling') || lowerModel.startsWith('kling-'))));

    if (!useAiport && !useKling && !useBigModel) {
      const errInfo: ApiErrorInfo = {
        code: 'FREE_VIDEO_NOT_AVAILABLE',
        httpStatus: 403,
        message:
          'FREE VIDEO GENERATION NOT AVAILABLE — No Google AI Studio model can generate downloadable MP4 files under the free tier. Select AIport MiniMax H3 (Standard) or Kling AI (Premium) to render real MP4 clips.',
        actionRequired:
          'Switch Video Provider to AIport MiniMax H3 (Standard) or Kling AI (Premium) and configure your backend API secret, or export your compiled Video Prompt.',
        diagnostics: {
          model: 'None (Google AI Studio Free Tier Only)',
          sdkMethod: 'Blocked — No Free-Tier Google Video Endpoint',
          upstreamRequest: {
            projectId,
            sceneId,
            shotCode,
            requestedProfile: engine,
            aspectRatio,
            resolution,
            durationSec: Number(body.durationSec) || 6,
            promptPreview: prompt.slice(0, 180),
            referenceCount: Array.isArray(body.referenceImages) ? body.referenceImages.length : 0,
          },
          upstreamHttpStatus: 403,
          upstreamResponseBody: {
            freeVideoAvailable: false,
            statusLabel: FREE_VIDEO_UNAVAILABLE_LABEL,
            modelAudit: GOOGLE_VIDEO_MODEL_AUDIT,
          },
        },
      };

      lastError = errInfo;
      ledger.events.unshift({
        id: `evt_${Date.now()}`,
        timestamp: new Date().toISOString(),
        type: 'generation_error',
        projectId,
        shotCode,
        engine: PROVIDER_LABEL,
        model: engine,
        durationSec: 0,
        resolution,
        creditsCharged: 0,
        status: 'failed',
        detail: `${FREE_VIDEO_UNAVAILABLE_LABEL} — Blocked paid Google video request for Shot ${shotCode} (Free Tier Only).`,
      });
      ledger.events = ledger.events.slice(0, 60);
      await saveLedger();

      res.status(403).json({
        ok: false,
        freeVideoAvailable: false,
        statusLabel: FREE_VIDEO_UNAVAILABLE_LABEL,
        error: errInfo,
      });
      return;
    }

    const activeCount = Array.from(jobs.values()).filter(
      (j) => j.status === 'queued' || j.status === 'in_progress'
    ).length;
    if (activeCount >= MAX_CONCURRENT_JOBS) {
      res.status(429).json({
        ok: false,
        error: {
          code: 'CONCURRENT_JOB_LIMIT',
          httpStatus: 429,
          message: `Maximum concurrent render limit (${MAX_CONCURRENT_JOBS}) reached.`,
          actionRequired: 'Wait for an active render job in the queue to complete.',
        },
      });
      return;
    }

    // ── BRANCH A0: AIPORT MINIMAX H3 MULTIMODAL (STANDARD ENGINE) ──────────
    if (useAiport) {
      if (!AIPORT_SUPPORTED_RESOLUTIONS.includes(resolution as '480p' | '720p' | '1080p')) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'UNSUPPORTED_RESOLUTION',
            httpStatus: 400,
            message: `Resolution "${resolution}" is not supported by AIport ${AIPORT_MINIMAX_MODEL_ID}.`,
            actionRequired: 'Select 480p, 720p, or 1080p when rendering with AIport MiniMax H3 Multimodal.',
          },
        });
        return;
      }
      const safeAiportRes = resolution as '480p' | '720p' | '1080p';
      const maxForRes =
        safeAiportRes === '1080p' ? AIPORT_MAX_DURATION_1080P_SEC : AIPORT_MAX_DURATION_SEC;
      const durationSec = Math.round(Number(body.durationSec) || 6);

      if (durationSec < AIPORT_MIN_DURATION_SEC || durationSec > maxForRes) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'UNSUPPORTED_DURATION',
            httpStatus: 400,
            message:
              safeAiportRes === '1080p'
                ? `Duration ${durationSec}s is outside AIport ${AIPORT_MINIMAX_MODEL_ID} 1080p limits (4–10 seconds).`
                : `Duration ${durationSec}s is outside AIport ${AIPORT_MINIMAX_MODEL_ID} limits (4–15 seconds).`,
            actionRequired:
              safeAiportRes === '1080p'
                ? 'Choose a clip duration between 4 and 10 seconds at 1080p, or select 720p/480p for up to 15 seconds.'
                : 'Choose a clip duration between 4 and 15 seconds.',
          },
        });
        return;
      }

      const mappedRatio = mapAspectRatioForAiport(aspectRatio);
      if (!mappedRatio) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'UNSUPPORTED_ASPECT_RATIO',
            httpStatus: 400,
            message: `Aspect ratio "${aspectRatio}" is not natively supported by AIport ${AIPORT_MINIMAX_MODEL_ID}.`,
            actionRequired: 'Select 16:9 Landscape or 9:16 Vertical when rendering with MiniMax H3 Multimodal.',
          },
        });
        return;
      }

      const apiKey = getAiportApiKey();
      if (!apiKey) {
        const errInfo: ApiErrorInfo = {
          code: 'MISSING_API_KEY',
          httpStatus: 400,
          message: 'AIPORT_API_KEY is not configured on the backend server.',
          actionRequired:
            'Add AIPORT_API_KEY in AI Studio Settings > Secrets. The key stays strictly on the backend and is never exposed to the browser.',
        };
        aiportKeyVerified = false;
        aiportLastError = errInfo;
        res.status(400).json({ ok: false, error: errInfo });
        return;
      }

      // Collect up to 9 optional image references when multimodal/image mode is active
      // Always prioritize permanent server-registered locked character portraits alongside storyboard refs
      const uploadedImageUrls: string[] = [];
      if (body.generationMode !== 'text2video') {
        const rawCandidates: string[] = [];
        const seenRaw = new Set<string>();
        const pushCandidate = (val?: string | null) => {
          const trimmed = typeof val === 'string' ? val.trim() : '';
          if (!trimmed || seenRaw.has(trimmed) || rawCandidates.length >= AIPORT_MAX_REFERENCE_IMAGES) {
            return;
          }
          seenRaw.add(trimmed);
          rawCandidates.push(trimmed);
        };

        pushCandidate(body.firstFrameImage);
        if (Array.isArray(body.referenceImages)) {
          for (const item of body.referenceImages) {
            pushCandidate(item?.pathOrDataUrl);
          }
        }
        // Automatic permanent portrait injection for any locked character in the scene
        for (const rec of registryCharacters) {
          if (rec.continuityLock.isLocked && rec.portraitUrl) {
            pushCandidate(rec.portraitUrl);
          }
        }

        for (let i = 0; i < rawCandidates.length; i++) {
          try {
            const hostedUrl = await resolveAiportImageUrl(rawCandidates[i], apiKey);
            uploadedImageUrls.push(hostedUrl);
          } catch (err) {
            // If primary first-frame image fails, surface a clear error; auxiliary refs skip if non-critical
            if (i === 0 && body.firstFrameImage) {
              res.status(400).json({
                ok: false,
                error: {
                  code: 'INVALID_REFERENCE_IMAGE',
                  httpStatus: 400,
                  message: err instanceof Error ? err.message : 'Unable to upload reference image to AIport.',
                  actionRequired: 'Select a valid storyboard frame, character portrait, or public HTTPS image URL.',
                },
              });
              return;
            }
          }
        }
      }

      const estimate = computeAiportEstimate(safeAiportRes, durationSec);
      const combinedPrompt =
        body.negativePrompt && String(body.negativePrompt).trim()
          ? `${prompt}\n\nAvoid: ${String(body.negativePrompt).trim()}`
          : prompt;

      const upstreamPayload: Record<string, unknown> = {
        model: AIPORT_MINIMAX_MODEL_ID,
        prompt: combinedPrompt,
        resolution: safeAiportRes,
        duration: durationSec,
        ratio: mappedRatio,
        ...(uploadedImageUrls.length > 0 ? { image_urls: uploadedImageUrls } : {}),
      };

      const sanitizedRequestPreview = {
        model: AIPORT_MINIMAX_MODEL_ID,
        resolution: safeAiportRes,
        duration: durationSec,
        ratio: mappedRatio,
        imageUrlsCount: uploadedImageUrls.length,
        injectedRegistryCharacters: registryCharacters.filter((c) => c.continuityLock.isLocked).map((c) => c.name),
        promptPreview: prompt.slice(0, 180),
      };

      const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      try {
        const upstreamRes = await fetch(AIPORT_VIDEO_MULTIMODAL_ENDPOINT, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(upstreamPayload),
        });

        const parsedResp = await readUpstreamResponse(upstreamRes);

        if (!upstreamRes.ok || parsedResp.isHtml || !parsedResp.isJson) {
          const errInfo = mapAiportError(
            upstreamRes.status,
            parsedResp.data,
            parsedResp.isHtml
              ? `AIport returned an HTML error page (${upstreamRes.status}).`
              : `AIport rejected video generation (${upstreamRes.status}).`,
            {
              model: AIPORT_MINIMAX_MODEL_ID,
              sdkMethod: `POST ${AIPORT_VIDEO_MULTIMODAL_ENDPOINT}`,
              upstreamRequest: sanitizedRequestPreview,
              upstreamHttpStatus: upstreamRes.status,
              upstreamResponseBody: parsedResp.data,
            },
            {
              isHtml: parsedResp.isHtml,
              contentType: parsedResp.contentType,
              endpointUrl: AIPORT_VIDEO_MULTIMODAL_ENDPOINT,
            }
          );
          if (isAiportAuthFailureCode(errInfo.code)) {
            aiportKeyVerified = false;
            aiportLastError = errInfo;
          } else {
            aiportKeyVerified = true;
            aiportLastError = null;
          }
          ledger.totalFailedRequests += 1;
          ledger.events.unshift({
            id: `evt_${Date.now()}`,
            timestamp: new Date().toISOString(),
            type: 'generation_error',
            projectId,
            shotCode,
            engine: AIPORT_PROVIDER_LABEL,
            model: AIPORT_MINIMAX_MODEL_ID,
            durationSec: 0,
            resolution: safeAiportRes,
            creditsCharged: 0,
            status: 'failed',
            detail: `${errInfo.code}: ${errInfo.message}`,
          });
          ledger.events = ledger.events.slice(0, 60);
          await saveLedger();
          res.status(errInfo.httpStatus || 502).json({ ok: false, error: errInfo });
          return;
        }

        const respObj = (
          parsedResp.data && typeof parsedResp.data === 'object' ? parsedResp.data : {}
        ) as Record<string, unknown>;
        const aiportJobId = String(respObj.job_id || '').trim();
        if (!aiportJobId) {
          const errInfo: ApiErrorInfo = {
            code: 'AIPORT_INVALID_RESPONSE',
            httpStatus: 502,
            message: 'AIport accepted the request but did not return job_id.',
            diagnostics: {
              model: AIPORT_MINIMAX_MODEL_ID,
              sdkMethod: `POST ${AIPORT_VIDEO_MULTIMODAL_ENDPOINT}`,
              upstreamRequest: sanitizedRequestPreview,
              upstreamHttpStatus: upstreamRes.status,
              upstreamResponseBody: parsedResp.data,
            },
          };
          aiportLastError = errInfo;
          res.status(502).json({ ok: false, error: errInfo });
          return;
        }

        const nowIso = new Date().toISOString();
        const upstreamStatus = String(respObj.status || 'pending').toLowerCase();
        const initialJobStatus: VideoJob['status'] =
          upstreamStatus === 'processing' ? 'in_progress' : 'queued';

        const job: VideoJob = {
          id: jobId,
          projectId,
          sceneId,
          shotCode,
          provider: 'aiport',
          engine: 'AIport MiniMax H3 Multimodal',
          model: AIPORT_MINIMAX_MODEL_ID,
          generationMode: uploadedImageUrls.length > 0 ? 'multimodal' : 'text2video',
          audioEnabled: true,
          aspectRatio,
          resolution: safeAiportRes,
          durationSec,
          status: initialJobStatus,
          progressPhase: `Submitted ${uploadedImageUrls.length > 0 ? 'multimodal' : 'text-to-video'} job to AIport (${AIPORT_MINIMAX_MODEL_ID})...`,
          progressPercent: initialJobStatus === 'in_progress' ? 30 : 15,
          interactionId: aiportJobId,
          apiStatus: upstreamStatus,
          estimatedCostIdr: estimate.estimatedCostIdr,
          creditsUsedIdr: null,
          refunded: false,
          estimatedCostUsd: estimate.estimatedCostUsd,
          costUsd: null,
          estimatedUnits: null,
          unitsCharged: null,
          videoUrl: null,
          startedAt: nowIso,
          updatedAt: nowIso,
          elapsedSec: 0,
          error: null,
          clip: null,
          prompt,
          previousClipId: body.previousClipId ?? null,
          referenceCount: uploadedImageUrls.length,
          lastPolledAtMs: Date.now(),
        };

        jobs.set(job.id, job);
        aiportKeyVerified = true;
        aiportLastError = null;
        await saveJobs();

        res.status(202).json({
          ok: true,
          job: serializeJob(job),
        });
        return;
      } catch (err) {
        const errInfo: ApiErrorInfo = {
          code: 'AIPORT_NETWORK_ERROR',
          httpStatus: 502,
          message: `Unable to connect to AIport: ${err instanceof Error ? err.message : 'Network error'}`,
          actionRequired: `Verify server connectivity to ${AIPORT_BASE_URL} and retry.`,
        };
        aiportLastError = errInfo;
        res.status(502).json({ ok: false, error: errInfo });
        return;
      }
    }

    // ── BRANCH A: KLING AI OPEN PLATFORM (PREMIUM ENGINE) ──────────────────
    if (useKling) {
      const modelSpec = resolveRequestedKlingModel({ model: body.model, engine });
      const durationSec = Math.round(Number(body.durationSec) || 5);
      if (!modelSpec.allowedDurationsSec.includes(durationSec)) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'UNSUPPORTED_DURATION',
            httpStatus: 400,
            message: `Duration ${durationSec}s is not supported by Kling AI ${modelSpec.id}. Allowed durations: ${modelSpec.allowedDurationsSec.join('s, ')}s.`,
            actionRequired: 'Choose 5s or 10s duration for Kling AI video generation.',
          },
        });
        return;
      }

      const klingMode = mapKlingResolutionToMode(resolution);
      if (!klingMode) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'UNSUPPORTED_RESOLUTION',
            httpStatus: 400,
            message: `Resolution "${resolution}" is not supported by Kling AI ${modelSpec.id}.`,
            actionRequired: 'Select 720p (std) or 1080p (pro) when rendering with Kling AI.',
          },
        });
        return;
      }
      const safeKlingRes: '720p' | '1080p' = klingMode === 'pro' ? '1080p' : '720p';

      const mappedAspectRatio = mapAspectRatioForKling(aspectRatio);
      if (!mappedAspectRatio) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'UNSUPPORTED_ASPECT_RATIO',
            httpStatus: 400,
            message: `Aspect ratio "${aspectRatio}" is not natively supported by Kling AI ${modelSpec.id}.`,
            actionRequired: 'Select 16:9 Landscape or 9:16 Vertical when rendering with Kling AI.',
          },
        });
        return;
      }

      const apiKey = getKlingApiKey();
      if (!apiKey) {
        const errInfo: ApiErrorInfo = {
          code: 'MISSING_API_KEY',
          httpStatus: 400,
          message: 'KLING_API_KEY is not configured on the backend server.',
          actionRequired:
            'Add KLING_API_KEY in AI Studio Settings > Secrets. The key stays strictly on the backend and is never exposed to the browser.',
        };
        klingKeyVerified = false;
        klingLastError = errInfo;
        res.status(400).json({ ok: false, error: errInfo });
        return;
      }

      const rawFirstFrame =
        typeof body.firstFrameImage === 'string' && body.firstFrameImage.trim()
          ? body.firstFrameImage.trim()
          : '';
      const generationMode: 'text2video' | 'image2video' =
        body.generationMode === 'text2video'
          ? 'text2video'
          : body.generationMode === 'image2video'
          ? 'image2video'
          : rawFirstFrame
          ? 'image2video'
          : 'text2video';

      let klingImagePayload: string | null = null;
      if (generationMode === 'image2video') {
        const candidateImage =
          rawFirstFrame ||
          (Array.isArray(body.referenceImages) && typeof body.referenceImages[0]?.pathOrDataUrl === 'string'
            ? body.referenceImages[0].pathOrDataUrl.trim()
            : '');
        if (!candidateImage) {
          res.status(400).json({
            ok: false,
            error: {
              code: 'FIRST_FRAME_IMAGE_REQUIRED',
              httpStatus: 400,
              message: 'Kling AI Image-to-Video mode requires a first-frame image.',
              actionRequired: 'Select a storyboard frame or character image, or switch Kling mode to Text-to-Video.',
            },
          });
          return;
        }
        try {
          const resolvedImg = await resolveFirstFrameImageInput(candidateImage);
          klingImagePayload = toKlingImageInput(resolvedImg);
        } catch (err) {
          res.status(400).json({
            ok: false,
            error: {
              code: 'INVALID_FIRST_FRAME_IMAGE',
              httpStatus: 400,
              message: err instanceof Error ? err.message : 'Unable to load first-frame image.',
              actionRequired: 'Select a valid storyboard frame, character portrait, or public HTTPS image URL.',
            },
          });
          return;
        }
      }

      const requestedSound: 'on' | 'off' = body.sound === 'on' ? 'on' : 'off';
      const estimate = computeKlingEstimate(modelSpec, safeKlingRes, durationSec, requestedSound);
      const endpointUrl =
        generationMode === 'text2video' ? KLING_TEXT2VIDEO_ENDPOINT : KLING_IMAGE2VIDEO_ENDPOINT;

      const upstreamPayload: Record<string, unknown> = {
        model_name: modelSpec.id,
        prompt: prompt.slice(0, 2500),
        ...(body.negativePrompt && String(body.negativePrompt).trim()
          ? { negative_prompt: String(body.negativePrompt).trim().slice(0, 2500) }
          : {}),
        mode: estimate.mode,
        duration: String(durationSec),
        ...(generationMode === 'text2video' ? { aspect_ratio: mappedAspectRatio } : {}),
        ...(generationMode === 'image2video' && klingImagePayload ? { image: klingImagePayload } : {}),
        ...(modelSpec.supportsNativeAudio ? { sound: estimate.audioEnabled ? 'on' : 'off' } : {}),
      };

      const sanitizedRequestPreview = {
        model_name: modelSpec.id,
        generationMode,
        mode: estimate.mode,
        resolution: safeKlingRes,
        duration: String(durationSec),
        ...(generationMode === 'text2video' ? { aspect_ratio: mappedAspectRatio } : { hasImage: true }),
        ...(modelSpec.supportsNativeAudio ? { sound: estimate.audioEnabled ? 'on' : 'off' } : {}),
        promptPreview: prompt.slice(0, 180),
      };

      const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      try {
        const upstreamRes = await fetch(endpointUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(upstreamPayload),
        });

        const parsedResp = await readUpstreamResponse(upstreamRes);
        const respObj = (
          parsedResp.data && typeof parsedResp.data === 'object' ? parsedResp.data : {}
        ) as Record<string, unknown>;
        const klingCode = typeof respObj.code === 'number' ? respObj.code : Number(respObj.code);

        if (
          !upstreamRes.ok ||
          parsedResp.isHtml ||
          !parsedResp.isJson ||
          klingCode !== 0
        ) {
          const errInfo = mapKlingError(
            upstreamRes.status,
            parsedResp.data,
            parsedResp.isHtml
              ? `Kling AI returned an HTML error page (${upstreamRes.status}).`
              : `Kling AI rejected video generation (${upstreamRes.status}).`,
            {
              model: modelSpec.id,
              sdkMethod: `POST ${endpointUrl}`,
              upstreamRequest: sanitizedRequestPreview,
              upstreamHttpStatus: upstreamRes.status,
              upstreamResponseBody: parsedResp.data,
            },
            {
              isHtml: parsedResp.isHtml,
              contentType: parsedResp.contentType,
              endpointUrl,
            }
          );
          if (isKlingAuthFailureCode(errInfo.code)) {
            klingKeyVerified = false;
            klingLastError = errInfo;
          } else {
            klingKeyVerified = true;
            klingLastError = null;
          }
          ledger.totalFailedRequests += 1;
          ledger.events.unshift({
            id: `evt_${Date.now()}`,
            timestamp: new Date().toISOString(),
            type: 'generation_error',
            projectId,
            shotCode,
            engine: KLING_PROVIDER_LABEL,
            model: modelSpec.id,
            durationSec: 0,
            resolution: safeKlingRes,
            creditsCharged: 0,
            status: 'failed',
            detail: `${errInfo.code}: ${errInfo.message}`,
          });
          ledger.events = ledger.events.slice(0, 60);
          await saveLedger();
          res.status(errInfo.httpStatus || 502).json({ ok: false, error: errInfo });
          return;
        }

        const dataObj =
          respObj.data && typeof respObj.data === 'object' ? (respObj.data as Record<string, unknown>) : {};
        const taskId = String(dataObj.task_id || '').trim();
        if (!taskId) {
          const errInfo: ApiErrorInfo = {
            code: 'KLING_INVALID_RESPONSE',
            httpStatus: 502,
            message: 'Kling AI accepted the request but did not return data.task_id.',
            diagnostics: {
              model: modelSpec.id,
              sdkMethod: `POST ${endpointUrl}`,
              upstreamRequest: sanitizedRequestPreview,
              upstreamHttpStatus: upstreamRes.status,
              upstreamResponseBody: parsedResp.data,
            },
          };
          klingLastError = errInfo;
          res.status(502).json({ ok: false, error: errInfo });
          return;
        }

        const nowIso = new Date().toISOString();
        const upstreamStatus = String(dataObj.task_status || 'submitted').toLowerCase();
        const initialJobStatus: VideoJob['status'] =
          upstreamStatus === 'processing' ? 'in_progress' : 'queued';

        const job: VideoJob = {
          id: jobId,
          projectId,
          sceneId,
          shotCode,
          provider: 'kling',
          engine: modelSpec.label,
          model: modelSpec.id,
          generationMode,
          audioEnabled: estimate.audioEnabled,
          aspectRatio,
          resolution: safeKlingRes,
          durationSec,
          status: initialJobStatus,
          progressPhase: `Submitted ${generationMode} task to Kling AI (${modelSpec.id})...`,
          progressPercent: initialJobStatus === 'in_progress' ? 30 : 15,
          interactionId: taskId,
          apiStatus: upstreamStatus,
          estimatedCostUsd: estimate.estimatedCostUsd,
          costUsd: null,
          estimatedUnits: estimate.estimatedUnits,
          unitsCharged: null,
          videoUrl: null,
          startedAt: nowIso,
          updatedAt: nowIso,
          elapsedSec: 0,
          error: null,
          clip: null,
          prompt,
          previousClipId: body.previousClipId ?? null,
          referenceCount: generationMode === 'image2video' ? 1 : 0,
          lastPolledAtMs: Date.now(),
        };

        jobs.set(job.id, job);
        klingKeyVerified = true;
        klingLastError = null;
        await saveJobs();

        res.status(202).json({
          ok: true,
          job: serializeJob(job),
        });
        return;
      } catch (err) {
        const errInfo: ApiErrorInfo = {
          code: 'KLING_NETWORK_ERROR',
          httpStatus: 502,
          message: `Unable to connect to Kling AI: ${err instanceof Error ? err.message : 'Network error'}`,
          actionRequired: `Verify server connectivity to ${KLING_BASE_URL} and retry.`,
        };
        klingLastError = errInfo;
        res.status(502).json({ ok: false, error: errInfo });
        return;
      }
    }

    // ── BRANCH B: BIGMODEL.IO FALLBACK ──────────────────────────────────────
    const modelSpec = resolveRequestedBigModelModel({ model: body.model, engine });
    const durationSec = Math.round(Number(body.durationSec) || modelSpec.minDurationSec);
    const bigmodelResolution = String(body.resolution || '480p').trim().toLowerCase();

    // Validate duration, resolution, and aspect ratio for the explicitly selected BigModel model
    if (durationSec < modelSpec.minDurationSec || durationSec > modelSpec.maxDurationSec) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'UNSUPPORTED_DURATION',
          httpStatus: 400,
          message: `Duration ${durationSec}s is outside BigModel.io ${modelSpec.id} limits (${modelSpec.minDurationSec}–${modelSpec.maxDurationSec} seconds).`,
          actionRequired: `Choose a clip duration between ${modelSpec.minDurationSec} and ${modelSpec.maxDurationSec} seconds.`,
        },
      });
      return;
    }

    if (!BIGMODEL_SUPPORTED_RESOLUTIONS.includes(bigmodelResolution as '480p' | '720p')) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'UNSUPPORTED_RESOLUTION',
          httpStatus: 400,
          message: `Resolution "${bigmodelResolution}" is not supported by BigModel.io ${modelSpec.id}.`,
          actionRequired: `Select 480p or 720p for BigModel.io ${modelSpec.id}.`,
        },
      });
      return;
    }

    const mappedAspectRatio = mapAspectRatioForBigModel(aspectRatio);
    if (!mappedAspectRatio) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'UNSUPPORTED_ASPECT_RATIO',
          httpStatus: 400,
          message: `Aspect ratio "${aspectRatio}" is not natively supported by ${modelSpec.id}.`,
          actionRequired: 'Select 16:9 Landscape or 9:16 Vertical when rendering with BigModel.io.',
        },
      });
      return;
    }

    const safeResolution = bigmodelResolution as '480p' | '720p';

    // Strict Gate #1 BEFORE checking network/upstream: block immediately if estimated cost > $0.10 USD
    const localCostGate = await runBigModelPreGenerationCostCheck({
      apiKey: getBigModelApiKey() || '',
      modelSpec,
      resolution: safeResolution,
      durationSec,
      sanitizedRequestPreview: {
        model: modelSpec.id,
        seconds: durationSec,
        resolution: safeResolution,
        aspect_ratio: mappedAspectRatio,
      },
      verifyUpstream: false,
    });

    if (!localCostGate.allowed && localCostGate.error) {
      bigmodelLastError = localCostGate.error;
      ledger.totalFailedRequests += 1;
      ledger.events.unshift({
        id: `evt_${Date.now()}`,
        timestamp: new Date().toISOString(),
        type: 'generation_error',
        projectId,
        shotCode,
        engine: BIGMODEL_PROVIDER_LABEL,
        model: modelSpec.id,
        durationSec: 0,
        resolution: safeResolution,
        creditsCharged: 0,
        status: 'failed',
        detail: `${localCostGate.error.code}: ${localCostGate.error.message}`,
      });
      ledger.events = ledger.events.slice(0, 60);
      await saveLedger();
      res.status(localCostGate.error.httpStatus || 402).json({
        ok: false,
        estimatedCostUsd: localCostGate.estimatedCostUsd,
        availableBalanceUsd: localCostGate.availableBalanceUsd,
        error: localCostGate.error,
      });
      return;
    }

    const apiKey = getBigModelApiKey();
    if (!apiKey) {
      const errInfo: ApiErrorInfo = {
        code: 'MISSING_API_KEY',
        httpStatus: 400,
        message: 'BIGMODEL_API_KEY is not configured on the backend server.',
        actionRequired:
          'Add BIGMODEL_API_KEY in AI Studio Settings > Secrets. The key stays strictly on the backend and is never exposed to the browser.',
      };
      bigmodelLastError = errInfo;
      res.status(400).json({ ok: false, error: errInfo });
      return;
    }

    // Resolve first-frame image (Image-to-Video)
    let resolvedFirstFrame = '';
    const rawFirstFrame =
      typeof body.firstFrameImage === 'string' && body.firstFrameImage.trim()
        ? body.firstFrameImage.trim()
        : Array.isArray(body.referenceImages) && typeof body.referenceImages[0]?.pathOrDataUrl === 'string'
        ? body.referenceImages[0].pathOrDataUrl.trim()
        : '';

    if (!rawFirstFrame) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'FIRST_FRAME_IMAGE_REQUIRED',
          httpStatus: 400,
          message: `BigModel.io ${modelSpec.id} requires a first-frame image (\`image\`) for Image-to-Video generation.`,
          actionRequired:
            'Select a storyboard frame, character portrait, reference plate, or previous shot ending frame in the First-Frame Image selector.',
        },
      });
      return;
    }

    try {
      resolvedFirstFrame = await resolveFirstFrameImageInput(rawFirstFrame);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_FIRST_FRAME_IMAGE',
          httpStatus: 400,
          message: err instanceof Error ? err.message : 'Unable to load first-frame image.',
          actionRequired: 'Select a valid storyboard frame, character portrait, or public HTTPS image URL.',
        },
      });
      return;
    }

    // Optional reference_images for minimax-h3 (up to 9 total images including `image`)
    const resolvedExtraRefs: string[] = [];
    if (modelSpec.id === BIGMODEL_MINIMAX_MODEL_ID && Array.isArray(body.referenceImages)) {
      const seenRaw = new Set<string>([rawFirstFrame]);
      for (const item of body.referenceImages) {
        if (resolvedExtraRefs.length >= 8) break;
        const candidate = typeof item?.pathOrDataUrl === 'string' ? item.pathOrDataUrl.trim() : '';
        if (!candidate || seenRaw.has(candidate)) continue;
        seenRaw.add(candidate);
        try {
          const resolved = await resolveFirstFrameImageInput(candidate);
          if (resolved && resolved !== resolvedFirstFrame) {
            resolvedExtraRefs.push(resolved);
          }
        } catch {
          // Skip optional unresolvable auxiliary reference
        }
      }
    }

    const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const upstreamPayload: Record<string, unknown> = {
      model: modelSpec.id,
      prompt: body.negativePrompt
        ? `${prompt}\n\nAvoid: ${String(body.negativePrompt).trim()}`
        : prompt,
      image: resolvedFirstFrame,
      seconds: durationSec,
      resolution: safeResolution,
      aspect_ratio: mappedAspectRatio,
      ...(resolvedExtraRefs.length > 0 ? { reference_images: resolvedExtraRefs } : {}),
    };

    const sanitizedRequestPreview = {
      model: modelSpec.id,
      seconds: durationSec,
      resolution: safeResolution,
      aspect_ratio: mappedAspectRatio,
      hasFirstFrameImage: true,
      referenceImagesCount: resolvedExtraRefs.length,
      promptPreview: prompt.slice(0, 180),
    };

    // Strict Gate #2 BEFORE paid POST /v1/videos: verify account usage + non-billable dry_run quote <= $0.10 USD
    const upstreamCostCheck = await runBigModelPreGenerationCostCheck({
      apiKey,
      modelSpec,
      resolution: safeResolution,
      durationSec,
      upstreamPayload,
      sanitizedRequestPreview,
      verifyUpstream: true,
    });

    if (!upstreamCostCheck.allowed && upstreamCostCheck.error) {
      bigmodelLastError = upstreamCostCheck.error;
      ledger.totalFailedRequests += 1;
      ledger.events.unshift({
        id: `evt_${Date.now()}`,
        timestamp: new Date().toISOString(),
        type: 'generation_error',
        projectId,
        shotCode,
        engine: BIGMODEL_PROVIDER_LABEL,
        model: modelSpec.id,
        durationSec: 0,
        resolution: safeResolution,
        creditsCharged: 0,
        status: 'failed',
        detail: `${upstreamCostCheck.error.code}: ${upstreamCostCheck.error.message}`,
      });
      ledger.events = ledger.events.slice(0, 60);
      await saveLedger();
      res.status(upstreamCostCheck.error.httpStatus || 402).json({
        ok: false,
        estimatedCostUsd: upstreamCostCheck.estimatedCostUsd,
        availableBalanceUsd: upstreamCostCheck.availableBalanceUsd,
        liveBalanceUsd: upstreamCostCheck.liveBalanceUsd,
        error: upstreamCostCheck.error,
      });
      return;
    }

    try {
      const upstreamRes = await fetch(BIGMODEL_VIDEOS_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': jobId,
        },
        body: JSON.stringify(upstreamPayload),
      });

      const parsedResp = await readUpstreamResponse(upstreamRes);

      if (!upstreamRes.ok || parsedResp.isHtml || !parsedResp.isJson) {
        const errInfo = mapBigModelError(
          upstreamRes.status,
          parsedResp.data,
          parsedResp.isHtml
            ? `BigModel.io returned an HTML error page (${upstreamRes.status}).`
            : `BigModel.io rejected video generation (${upstreamRes.status}).`,
          {
            model: modelSpec.id,
            sdkMethod: `POST ${BIGMODEL_VIDEOS_ENDPOINT}`,
            upstreamRequest: sanitizedRequestPreview,
            upstreamHttpStatus: upstreamRes.status,
            upstreamResponseBody: parsedResp.data,
          },
          {
            isHtml: parsedResp.isHtml,
            contentType: parsedResp.contentType,
            endpointUrl: BIGMODEL_VIDEOS_ENDPOINT,
          }
        );
        bigmodelLastError = errInfo;
        ledger.totalFailedRequests += 1;
        ledger.events.unshift({
          id: `evt_${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: 'generation_error',
          projectId,
          shotCode,
          engine: BIGMODEL_PROVIDER_LABEL,
          model: modelSpec.id,
          durationSec: 0,
          resolution: safeResolution,
          creditsCharged: 0,
          status: 'failed',
          detail: `${errInfo.code}: ${errInfo.message}`,
        });
        ledger.events = ledger.events.slice(0, 60);
        await saveLedger();

        res.status(errInfo.httpStatus || 502).json({
          ok: false,
          error: errInfo,
        });
        return;
      }

      const respObj = (
        parsedResp.data && typeof parsedResp.data === 'object' ? parsedResp.data : {}
      ) as Record<string, unknown>;
      const taskId = String(respObj.id || respObj.task_id || '').trim();
      if (!taskId) {
        const errInfo: ApiErrorInfo = {
          code: 'BIGMODEL_INVALID_RESPONSE',
          httpStatus: 502,
          message: 'BigModel.io accepted the request but did not return a task ID.',
          diagnostics: {
            model: modelSpec.id,
            sdkMethod: `POST ${BIGMODEL_VIDEOS_ENDPOINT}`,
            upstreamRequest: sanitizedRequestPreview,
            upstreamHttpStatus: upstreamRes.status,
            upstreamResponseBody: parsedResp.data,
          },
        };
        bigmodelLastError = errInfo;
        res.status(502).json({ ok: false, error: errInfo });
        return;
      }

      const nowIso = new Date().toISOString();
      const upstreamStatus = String(respObj.status || 'queued').toLowerCase();
      const initialJobStatus: VideoJob['status'] =
        upstreamStatus === 'in_progress' || upstreamStatus === 'processing' || upstreamStatus === 'running'
          ? 'in_progress'
          : 'queued';

      const reportedEstimatedCost =
        typeof respObj.estimated_cost_usd === 'number' && Number.isFinite(respObj.estimated_cost_usd)
          ? Number(respObj.estimated_cost_usd.toFixed(4))
          : upstreamCostCheck.estimatedCostUsd;
      const reportedCostUsd =
        typeof respObj.cost_usd === 'number' && Number.isFinite(respObj.cost_usd)
          ? Number(respObj.cost_usd.toFixed(4))
          : null;

      const job: VideoJob = {
        id: jobId,
        projectId,
        sceneId,
        shotCode,
        provider: 'bigmodel',
        engine: modelSpec.label,
        model: modelSpec.id,
        generationMode: 'image2video',
        audioEnabled: false,
        aspectRatio,
        resolution: safeResolution,
        durationSec,
        status: initialJobStatus,
        progressPhase: `Submitted image-to-video task to BigModel.io (${modelSpec.id})...`,
        progressPercent: initialJobStatus === 'in_progress' ? 30 : 15,
        interactionId: taskId,
        apiStatus: upstreamStatus,
        estimatedCostUsd: reportedEstimatedCost,
        costUsd: reportedCostUsd,
        videoUrl: null,
        startedAt: nowIso,
        updatedAt: nowIso,
        elapsedSec: 0,
        error: null,
        clip: null,
        prompt,
        previousClipId: body.previousClipId ?? null,
        referenceCount: 1 + resolvedExtraRefs.length,
        lastPolledAtMs: Date.now(),
      };

      jobs.set(job.id, job);
      bigmodelKeyVerified = true;
      bigmodelLastError = null;
      await saveJobs();

      res.status(202).json({
        ok: true,
        job: serializeJob(job),
      });
    } catch (err) {
      const errInfo: ApiErrorInfo = {
        code: 'BIGMODEL_NETWORK_ERROR',
        httpStatus: 502,
        message: `Unable to connect to BigModel.io: ${err instanceof Error ? err.message : 'Network error'}`,
        actionRequired: 'Verify server network connectivity to bigmodel.io and retry.',
      };
      bigmodelLastError = errInfo;
      res.status(502).json({ ok: false, error: errInfo });
    }
  });

  // 4. List render queue jobs (syncs active Kling / BigModel tasks when sync=1)
  app.get('/api/video/jobs', async (req, res) => {
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId.trim() : '';
    const forceSync = req.query.sync === '1' || req.query.sync === 'true';
    let matchedJobs = Array.from(jobs.values());
    if (projectId) {
      matchedJobs = matchedJobs.filter((j) => j.projectId === projectId);
    }

    if (forceSync) {
      await Promise.all(
        matchedJobs
          .filter((j) => j.status === 'queued' || j.status === 'in_progress')
          .map((j) => syncJobByProvider(j, false))
      );
    }

    matchedJobs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    res.json({
      jobs: matchedJobs.slice(0, 30).map((j) => serializeJob(j)),
    });
  });

  // 4b. Poll single job status (syncs Kling / BigModel task state & downloads MP4 on completion)
  app.get('/api/video/jobs/:jobId', async (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Video generation job not found.' });
      return;
    }

    await syncJobByProvider(job, false);

    res.json({
      job: serializeJob(job),
    });
  });

  // 5. List rendered clips & assembled films for a project
  app.get('/api/video/media/:projectId', async (req, res) => {
    const { projectId } = req.params;
    const validClips: RenderedVideoClip[] = [];
    for (const c of ledger.clips) {
      if (c.projectId !== projectId) continue;
      const p = resolveConfinedFile(CLIPS_DIR, `${c.id}.mp4`);
      if (p && fs.existsSync(p)) {
        validClips.push(c);
      }
    }

    const validFilms: AssembledFilm[] = [];
    for (const f of ledger.films) {
      if (f.projectId !== projectId) continue;
      const p = resolveConfinedFile(FILMS_DIR, `${f.id}.mp4`);
      if (p && fs.existsSync(p)) {
        validFilms.push(f);
      }
    }

    res.json({ clips: validClips, films: validFilms });
  });

  // 6. Stream / download rendered clip MP4
  app.get('/api/videos/clips/:clipId/stream', async (req, res) => {
    if (!isSafeId(req.params.clipId)) {
      res.status(400).json({ error: 'Invalid clip identifier.' });
      return;
    }
    const filePath = resolveConfinedFile(CLIPS_DIR, `${req.params.clipId}.mp4`);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    await streamVideoFile(req, res, filePath);
  });

  app.get('/api/videos/clips/:clipId/download', async (req, res) => {
    if (!isSafeId(req.params.clipId)) {
      res.status(400).json({ error: 'Invalid clip identifier.' });
      return;
    }
    const clip = ledger.clips.find((c) => c.id === req.params.clipId);
    const filePath = resolveConfinedFile(CLIPS_DIR, `${req.params.clipId}.mp4`);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    const safeShot = (clip?.shotCode || req.params.clipId).replace(/[^a-zA-Z0-9_-]/g, '_');
    await streamVideoFile(req, res, filePath, `uipm-${safeShot}.mp4`);
  });

  // 7. Serve extracted ending frame JPEG
  app.get('/api/videos/frames/:clipId', async (req, res) => {
    if (!isSafeId(req.params.clipId)) {
      res.status(400).json({ error: 'Invalid frame identifier.' });
      return;
    }
    const framePath = resolveConfinedFile(FRAMES_DIR, `${req.params.clipId}-end.jpg`);
    if (!framePath || !fs.existsSync(framePath)) {
      res.status(404).json({ error: 'Ending frame not found.' });
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    fs.createReadStream(framePath).pipe(res);
  });

  // 7b. Character Portrait upload, static serve, and deletion (persisted to .uipm-renders/portraits)
  app.post('/api/portraits/upload', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        dataUrl?: unknown;
      };
      const rawDataUrl = typeof body.dataUrl === 'string' ? body.dataUrl.trim() : '';
      const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(rawDataUrl);
      if (!match) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'INVALID_PORTRAIT_FORMAT',
            httpStatus: 400,
            message: 'Portrait must be a valid JPG, JPEG, PNG, or WEBP image.',
          },
        });
        return;
      }

      const rawMime = match[1].toLowerCase();
      const declaredMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');

      if (buffer.length === 0) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'EMPTY_PORTRAIT_FILE',
            httpStatus: 400,
            message: 'Uploaded portrait image is empty.',
          },
        });
        return;
      }

      if (buffer.length > MAX_PORTRAIT_BYTES) {
        res.status(413).json({
          ok: false,
          error: {
            code: 'PORTRAIT_TOO_LARGE',
            httpStatus: 413,
            message: 'Portrait image exceeds the 15 MB maximum upload size.',
          },
        });
        return;
      }

      const detected = detectPortraitFormatFromBytes(buffer);
      if (!detected || detected.mime !== declaredMime) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'INVALID_PORTRAIT_SIGNATURE',
            httpStatus: 400,
            message: 'Uploaded file contents do not match a valid JPG, PNG, or WEBP image.',
          },
        });
        return;
      }

      await fsp.mkdir(PORTRAITS_DIR, { recursive: true });
      const safeFileName = `portrait_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${detected.ext}`;
      const targetPath = resolveConfinedFile(PORTRAITS_DIR, safeFileName);
      if (!targetPath) {
        res.status(500).json({
          ok: false,
          error: {
            code: 'PORTRAIT_STORAGE_ERROR',
            httpStatus: 500,
            message: 'Failed to resolve portrait storage path.',
          },
        });
        return;
      }

      await fsp.writeFile(targetPath, buffer);

      res.status(201).json({
        ok: true,
        portraitUrl: `/api/assets/portraits/${safeFileName}`,
        fileName: safeFileName,
        mimeType: detected.mime,
        fileSizeBytes: buffer.length,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: {
          code: 'PORTRAIT_UPLOAD_FAILED',
          httpStatus: 500,
          message: err instanceof Error ? err.message : 'Unable to save character portrait.',
        },
      });
    }
  });

  app.get('/api/assets/portraits/:fileName', async (req, res) => {
    const fileName = String(req.params.fileName || '');
    if (!isSafePortraitFilename(fileName)) {
      res.status(400).json({ error: 'Invalid portrait filename.' });
      return;
    }
    const portraitPath = resolveConfinedFile(PORTRAITS_DIR, fileName);
    if (!portraitPath || !fs.existsSync(portraitPath)) {
      res.status(404).json({ error: 'Character portrait not found.' });
      return;
    }
    res.setHeader('Content-Type', inferImageMime(portraitPath));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    fs.createReadStream(portraitPath).pipe(res);
  });

  app.delete('/api/portraits/:fileName', async (req, res) => {
    const fileName = String(req.params.fileName || '');
    if (!isSafePortraitFilename(fileName)) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_PORTRAIT_FILENAME',
          httpStatus: 400,
          message: 'Invalid portrait filename.',
        },
      });
      return;
    }
    const portraitPath = resolveConfinedFile(PORTRAITS_DIR, fileName);
    if (portraitPath && fs.existsSync(portraitPath)) {
      await fsp.unlink(portraitPath);
    }
    res.json({ ok: true });
  });

  // 7c. Permanent Character Continuity Registry (persists across refresh, logout/login, new projects, browser restarts)
  app.get('/api/characters/continuity-registry', (_req, res) => {
    res.json({
      ok: true,
      storageFile: 'character-continuity-registry.json',
      characters: Array.from(characterRegistry.values()),
    });
  });

  app.put('/api/characters/continuity-registry/:characterId', async (req, res) => {
    const characterId = String(req.params.characterId || '').trim();
    if (!isSafeId(characterId)) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_CHARACTER_ID',
          httpStatus: 400,
          message: 'Invalid character identifier.',
        },
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      action?: 'unlock' | 'save_and_lock' | 'create' | 'attach_portrait';
      confirmOverwrite?: boolean;
      character?: Record<string, unknown>;
    };

    const action = body.action || 'save_and_lock';
    const existing = characterRegistry.get(characterId);
    const nowIso = new Date().toISOString();

    if (action === 'unlock') {
      if (!existing) {
        const charInput = body.character && typeof body.character === 'object' ? body.character : {};
        const created = sanitizeCharacterRecordInput(characterId, charInput);
        created.continuityLock = {
          isLocked: false,
          identityLocked: false,
          appearanceLocked: false,
          wardrobeLocked: false,
          voicePersonalityLocked: false,
          lockedAt: created.continuityLock.lockedAt,
          lastUnlockedAt: nowIso,
        };
        characterRegistry.set(characterId, created);
        await saveCharacterRegistry();
        res.json({ ok: true, character: created });
        return;
      }

      const unlocked: PersistedCharacterRecord = {
        ...existing,
        continuityLock: {
          isLocked: false,
          identityLocked: false,
          appearanceLocked: false,
          wardrobeLocked: false,
          voicePersonalityLocked: false,
          lockedAt: existing.continuityLock.lockedAt,
          lastUnlockedAt: nowIso,
        },
        updatedAt: nowIso,
      };
      characterRegistry.set(characterId, unlocked);
      await saveCharacterRegistry();
      res.json({ ok: true, character: unlocked });
      return;
    }

    if (action === 'attach_portrait') {
      const charInput = body.character && typeof body.character === 'object' ? body.character : {};
      const safePortrait = sanitizeSafePortraitUrl(charInput.portraitUrl);
      if (!safePortrait) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'INVALID_PORTRAIT_REFERENCE',
            httpStatus: 400,
            message: 'A valid saved portrait file reference is required.',
          },
        });
        return;
      }
      const conflictingOwner = isPortraitAssignedToOtherCharacter(safePortrait, characterId);
      if (conflictingOwner) {
        res.status(409).json({
          ok: false,
          error: {
            code: 'PORTRAIT_ALREADY_ASSIGNED',
            httpStatus: 409,
            message: `That portrait asset is already exclusively assigned to ${conflictingOwner.name}. Upload a separate portrait file for this character.`,
          },
        });
        return;
      }
      if (existing && existing.portraitUrl && existing.continuityLock.isLocked && body.confirmOverwrite !== true) {
        res.status(403).json({
          ok: false,
          error: {
            code: 'CHARACTER_LOCKED',
            httpStatus: 403,
            message: 'Character portrait is LOCKED. Unlock continuity and confirm before replacing.',
          },
        });
        return;
      }
      const base = existing ?? sanitizeCharacterRecordInput(characterId, charInput);
      const updated: PersistedCharacterRecord = {
        ...base,
        portraitUrl: safePortrait,
        continuityLock: {
          isLocked: true,
          identityLocked: true,
          appearanceLocked: true,
          wardrobeLocked: true,
          voicePersonalityLocked: true,
          lockedAt: nowIso,
          lastUnlockedAt: base.continuityLock.lastUnlockedAt,
        },
        updatedAt: nowIso,
      };
      characterRegistry.set(characterId, updated);
      await saveCharacterRegistry();
      res.json({ ok: true, character: updated });
      return;
    }

    // save_and_lock or create
    const charInput = body.character && typeof body.character === 'object' ? body.character : {};
    if (existing && body.confirmOverwrite !== true) {
      res.status(409).json({
        ok: false,
        error: {
          code: 'CONFIRMATION_REQUIRED',
          httpStatus: 409,
          message: 'Explicit user confirmation is required before overwriting an existing character record.',
        },
      });
      return;
    }

    const updated = sanitizeCharacterRecordInput(characterId, charInput, existing);
    if (updated.portraitUrl) {
      const conflictingOwner = isPortraitAssignedToOtherCharacter(updated.portraitUrl, characterId);
      if (conflictingOwner) {
        res.status(409).json({
          ok: false,
          error: {
            code: 'PORTRAIT_ALREADY_ASSIGNED',
            httpStatus: 409,
            message: `That portrait asset is already exclusively assigned to ${conflictingOwner.name}.`,
          },
        });
        return;
      }
    }
    updated.continuityLock = {
      isLocked: true,
      identityLocked: true,
      appearanceLocked: true,
      wardrobeLocked: true,
      voicePersonalityLocked: true,
      lockedAt: nowIso,
      lastUnlockedAt: existing?.continuityLock.lastUnlockedAt,
    };
    characterRegistry.set(characterId, updated);
    await saveCharacterRegistry();
    res.status(existing ? 200 : 201).json({ ok: true, character: updated });
  });

  app.delete('/api/characters/continuity-registry/:characterId', async (req, res) => {
    const characterId = String(req.params.characterId || '').trim();
    if (!isSafeId(characterId)) {
      res.status(400).json({ ok: false, error: { code: 'INVALID_CHARACTER_ID', httpStatus: 400, message: 'Invalid character ID.' } });
      return;
    }
    const existing = characterRegistry.get(characterId);
    if (!existing) {
      res.json({ ok: true });
      return;
    }
    if (existing.continuityLock.isLocked) {
      res.status(403).json({
        ok: false,
        error: {
          code: 'CHARACTER_LOCKED',
          httpStatus: 403,
          message: 'Cannot delete a LOCKED character from permanent storage. Unlock continuity first.',
        },
      });
      return;
    }
    characterRegistry.delete(characterId);
    await saveCharacterRegistry();
    res.json({ ok: true });
  });

  // 8. Assemble multiple rendered MP4 clips into a continuous 24fps MP4 film
  app.post('/api/video/assemble', async (req, res) => {
    if (!ffmpegAvailable) {
      res.status(503).json({
        error: 'ffmpeg is not available on the server to assemble MP4 streams.',
      });
      return;
    }

    const { projectId, title, clipIds, aspectRatio } = req.body as {
      projectId?: string;
      title?: string;
      clipIds?: string[];
      aspectRatio?: string;
    };

    if (!projectId || !Array.isArray(clipIds) || clipIds.length < 2) {
      res.status(400).json({
        error: 'Provide projectId and at least 2 completed clipIds to assemble a film.',
      });
      return;
    }

    const selectedClips: RenderedVideoClip[] = [];
    const clipPaths: string[] = [];

    for (const cid of clipIds) {
      if (typeof cid !== 'string' || !isSafeId(cid)) {
        res.status(400).json({ error: `Invalid clipId: ${String(cid)}` });
        return;
      }
      const clipRecord = ledger.clips.find((c) => c.id === cid && c.projectId === projectId);
      const clipPath = resolveConfinedFile(CLIPS_DIR, `${cid}.mp4`);
      if (!clipRecord || !clipPath || !fs.existsSync(clipPath)) {
        res.status(404).json({ error: `Rendered MP4 clip ${cid} was not found.` });
        return;
      }
      selectedClips.push(clipRecord);
      clipPaths.push(clipPath);
    }

    const filmId = `film_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const filmPath = resolveConfinedFile(FILMS_DIR, `${filmId}.mp4`);
    if (!filmPath) {
      res.status(500).json({ error: 'Invalid output film path.' });
      return;
    }

    const isVertical = String(aspectRatio || selectedClips[0].aspectRatio).includes('9:16');
    const targetW = isVertical ? 720 : 1280;
    const targetH = isVertical ? 1280 : 720;

    try {
      const audioFlags = await Promise.all(clipPaths.map((p) => probeHasAudio(p)));
      const allHaveAudio = audioFlags.every(Boolean);

      const args: string[] = ['-y'];
      for (const p of clipPaths) {
        args.push('-i', p);
      }

      const filterParts: string[] = [];
      const concatInputs: string[] = [];

      for (let i = 0; i < clipPaths.length; i++) {
        filterParts.push(
          `[${i}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24,format=yuv420p[v${i}]`
        );
        if (allHaveAudio) {
          filterParts.push(
            `[${i}:a]aformat=sample_rates=48000:channel_layouts=stereo[a${i}]`
          );
          concatInputs.push(`[v${i}][a${i}]`);
        } else {
          concatInputs.push(`[v${i}]`);
        }
      }

      const concatFilter = allHaveAudio
        ? `${concatInputs.join('')}concat=n=${clipPaths.length}:v=1:a=1[outv][outa]`
        : `${concatInputs.join('')}concat=n=${clipPaths.length}:v=1:a=0[outv]`;
      filterParts.push(concatFilter);

      args.push('-filter_complex', filterParts.join(';'));
      args.push('-map', '[outv]');
      if (allHaveAudio) {
        args.push('-map', '[outa]', '-c:a', 'aac', '-b:a', '192k');
      } else {
        args.push('-an');
      }
      args.push('-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-movflags', '+faststart', filmPath);

      await execFileAsync('ffmpeg', args, { timeout: 120000 });

      const stat = await fsp.stat(filmPath);
      const totalDuration = await probeVideoDuration(
        filmPath,
        selectedClips.reduce((sum, c) => sum + c.durationSec, 0)
      );

      const film: AssembledFilm = {
        id: filmId,
        projectId,
        title: (title || 'UIPM Assembled Film').trim(),
        aspectRatio: String(aspectRatio || selectedClips[0].aspectRatio),
        clipIds: selectedClips.map((c) => c.id),
        shotCodes: selectedClips.map((c) => c.shotCode),
        totalDurationSec: totalDuration,
        fileSizeBytes: stat.size,
        createdAt: new Date().toISOString(),
        streamUrl: `/api/videos/films/${filmId}/stream`,
        downloadUrl: `/api/videos/films/${filmId}/download`,
      };

      ledger.totalFilmsAssembled += 1;
      ledger.films.unshift(film);
      ledger.events.unshift({
        id: `evt_${Date.now()}`,
        timestamp: film.createdAt,
        type: 'film_assembly',
        projectId,
        engine: 'FFmpeg Master Assembly',
        model: 'H.264 / MP4 (24fps)',
        durationSec: totalDuration,
        creditsCharged: 0,
        status: 'success',
        detail: `Assembled ${selectedClips.length} sequential shots (${film.shotCodes.join(', ')}) into ${totalDuration}s master MP4.`,
      });
      ledger.events = ledger.events.slice(0, 60);
      await saveLedger();

      res.json({ film });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to assemble sequential MP4 film.',
      });
    }
  });

  // 9. Stream / download assembled master film
  app.get('/api/videos/films/:filmId/stream', async (req, res) => {
    if (!isSafeId(req.params.filmId)) {
      res.status(400).json({ error: 'Invalid film identifier.' });
      return;
    }
    const filePath = resolveConfinedFile(FILMS_DIR, `${req.params.filmId}.mp4`);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    await streamVideoFile(req, res, filePath);
  });

  app.get('/api/videos/films/:filmId/download', async (req, res) => {
    if (!isSafeId(req.params.filmId)) {
      res.status(400).json({ error: 'Invalid film identifier.' });
      return;
    }
    const film = ledger.films.find((f) => f.id === req.params.filmId);
    const filePath = resolveConfinedFile(FILMS_DIR, `${req.params.filmId}.mp4`);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    const safeTitle = (film?.title || 'uipm-assembled-film')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    await streamVideoFile(req, res, filePath, `${safeTitle}.mp4`);
  });

  // 10. Delete rendered clip or assembled film
  app.delete('/api/video/clips/:clipId', async (req, res) => {
    if (!isSafeId(req.params.clipId)) {
      res.status(400).json({ error: 'Invalid clipId.' });
      return;
    }
    const clipPath = resolveConfinedFile(CLIPS_DIR, `${req.params.clipId}.mp4`);
    const framePath = resolveConfinedFile(FRAMES_DIR, `${req.params.clipId}-end.jpg`);
    if (clipPath && fs.existsSync(clipPath)) await fsp.unlink(clipPath);
    if (framePath && fs.existsSync(framePath)) await fsp.unlink(framePath);
    ledger.clips = ledger.clips.filter((c) => c.id !== req.params.clipId);
    await saveLedger();
    res.json({ ok: true });
  });

  app.delete('/api/video/films/:filmId', async (req, res) => {
    if (!isSafeId(req.params.filmId)) {
      res.status(400).json({ error: 'Invalid filmId.' });
      return;
    }
    const filmPath = resolveConfinedFile(FILMS_DIR, `${req.params.filmId}.mp4`);
    if (filmPath && fs.existsSync(filmPath)) await fsp.unlink(filmPath);
    ledger.films = ledger.films.filter((f) => f.id !== req.params.filmId);
    await saveLedger();
    res.json({ ok: true });
  });

  // 11. Special Mode — Serve persisted generated storyboard images
  app.get('/api/assets/storyboards/:fileName', async (req, res) => {
    const fileName = String(req.params.fileName || '');
    if (!isSafeStoryboardFilename(fileName)) {
      res.status(400).json({ error: 'Invalid storyboard image filename.' });
      return;
    }
    const sbPath = resolveConfinedFile(STORYBOARDS_DIR, fileName);
    if (!sbPath || !fs.existsSync(sbPath)) {
      res.status(404).json({ error: 'Storyboard image not found.' });
      return;
    }
    res.setHeader('Content-Type', inferImageMime(sbPath));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    fs.createReadStream(sbPath).pipe(res);
  });

  // 12. Special Mode — Non-billable capabilities status (Gemini = text/script only; AI Port = images + MiniMax H3 video)
  app.get('/api/special-mode/capabilities', async (_req, res) => {
    const hasGeminiKey = Boolean(getGeminiApiKey());
    const hasAiportKey = Boolean(getAiportApiKey());
    const catalog = await getAiportImageModelsCatalog();
    const defaultStd = resolveDefaultAiportImageModel(catalog.models, 'standard');
    const defaultHigh = resolveDefaultAiportImageModel(catalog.models, 'high');

    res.json({
      ok: true,
      hasGeminiKey,
      hasAiportKey,
      aiportVerified: aiportKeyVerified,
      aiportBalanceIdr,
      aiportLowBalanceThresholdIdr,
      imageProvider: 'aiport',
      imageModelsSource: catalog.source,
      imageModelsError: catalog.error,
      ffmpegAvailable,
      maxConcurrentJobs: MAX_CONCURRENT_JOBS,
      models: {
        storyBreakdown: GEMINI_STORY_MODEL_ID,
        continuityAudit: GEMINI_STORY_MODEL_ID,
        storyboardImageStandard: defaultStd.id,
        storyboardImageHigh: defaultHigh.id,
        defaultStoryboardImage: defaultStd.id,
        videoEngine: AIPORT_MINIMAX_MODEL_ID,
      },
      imageApiEndpoint: '/api/special-mode/storyboard-image',
      supportedImageModels: catalog.models,
      aiportRatesPerSecIdr: AIPORT_RATES_PER_SEC_IDR,
      aiportUsdToIdr: AIPORT_USD_TO_IDR,
    });
  });

  // 12a. Special Mode — Non-billable AI Port image models catalog (GET /v1/models?modality=image)
  app.get('/api/special-mode/image-models', async (req, res) => {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const apiKey = getAiportApiKey();
    const catalog = await getAiportImageModelsCatalog({ forceRefresh });
    if (apiKey && (forceRefresh || aiportBalanceIdr === null)) {
      await fetchAiportBalance(apiKey).catch(() => undefined);
    }
    const defaultSpec = resolveDefaultAiportImageModel(catalog.models, 'standard');
    res.json({
      ok: true,
      provider: AIPORT_IMAGE_PROVIDER_LABEL,
      hasAiportKey: Boolean(apiKey),
      source: catalog.source,
      defaultModel: defaultSpec.id,
      balanceIdr: aiportBalanceIdr,
      lowBalanceThresholdIdr: aiportLowBalanceThresholdIdr,
      models: catalog.models,
      rawCount: catalog.rawCount,
      error: catalog.error,
      checkedAt: catalog.checkedAt,
    });
  });

  // 12b. Special Mode — Non-billable AI Port storyboard image model & balance check (never generates an image, never calls Gemini)
  app.get('/api/special-mode/image-model-status', async (req, res) => {
    const requestedModel = typeof req.query.model === 'string' ? req.query.model.trim() : '';
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const apiKey = getAiportApiKey();
    const hasGeminiKey = Boolean(getGeminiApiKey());
    const catalog = await getAiportImageModelsCatalog({ forceRefresh });

    const spec = requestedModel
      ? catalog.models.find((m) => m.id === requestedModel) ?? null
      : resolveDefaultAiportImageModel(catalog.models, 'standard');

    if (!spec) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_IMAGE_MODEL',
          httpStatus: 400,
          message: `Unsupported AI Port storyboard image model "${requestedModel.slice(0, 80)}".`,
          actionRequired: `Select an available AI Port image model: ${catalog.models
            .slice(0, 8)
            .map((m) => m.id)
            .join(', ')}.`,
        },
      });
      return;
    }

    const checkedAt = new Date().toISOString();
    const lastObservedError = lastImageModelErrors.get(spec.id) ?? null;

    if (!apiKey) {
      res.json({
        ok: true,
        hasGeminiKey,
        hasAiportKey: false,
        balanceIdr: null,
        lowBalanceThresholdIdr: null,
        model: spec.id,
        label: spec.label,
        provider: AIPORT_IMAGE_PROVIDER_LABEL,
        endpoint: spec.endpoint,
        apiRoute: '/api/special-mode/storyboard-image',
        requiresPaidBilling: false,
        usesAiportBalance: true,
        supportsImageSize: spec.supportsImageSize,
        supportsImg2Img: spec.supportsImg2Img,
        requiresReferenceImage: spec.requiresReferenceImage,
        pricingSummary: spec.pricingSummary,
        modelsSource: catalog.source,
        tierNote: spec.tierNote,
        metadataAccessible: false,
        imageModalityAllowed: false,
        supportsGenerateContent: false,
        nonBillableCheck: true,
        billingCheckNote:
          'AIPORT_API_KEY is not configured on the backend server. Add your AI Port API key in AI Studio Settings > Secrets to generate storyboard images.',
        lastObservedError,
        checkedAt,
        supportedModels: catalog.models,
      });
      return;
    }

    const balanceCheck = await fetchAiportBalance(apiKey).catch(() => null);
    const balanceIdr = balanceCheck?.ok ? balanceCheck.balanceIdr : aiportBalanceIdr;
    const lowThreshold = balanceCheck?.ok
      ? balanceCheck.lowBalanceThresholdIdr
      : aiportLowBalanceThresholdIdr;

    const modalityBlocked = catalog.error?.code === 'AIPORT_MODALITY_NOT_ALLOWED';
    const metadataAccessible = catalog.source === 'live' && !catalog.error;
    const balanceText =
      balanceIdr !== null && balanceIdr !== undefined
        ? `Current AI Port balance: ${formatIdrShort(balanceIdr)}.`
        : 'AI Port balance could not be retrieved right now.';

    let billingCheckNote: string;
    if (modalityBlocked) {
      billingCheckNote = `${catalog.error?.message} ${catalog.error?.actionRequired || ''} ${balanceText}`;
    } else if (catalog.error) {
      billingCheckNote = `${catalog.error.message} ${balanceText}`;
    } else if (lastObservedError) {
      billingCheckNote = `Model "${spec.id}" is listed in your live AI Port catalog (${spec.endpoint}). ${balanceText} Note: last image attempt failed with HTTP ${lastObservedError.httpStatus} (${lastObservedError.code}).`;
    } else {
      billingCheckNote = `Ready on AI Port (${spec.endpoint}). ${balanceText}${
        spec.pricingSummary ? ` Estimated rate: ${spec.pricingSummary}.` : ''
      } GEMINI_API_KEY is used for text/script/prompt generation only.`;
    }

    res.json({
      ok: true,
      hasGeminiKey,
      hasAiportKey: true,
      balanceIdr,
      lowBalanceThresholdIdr: lowThreshold,
      model: spec.id,
      label: spec.label,
      displayName: spec.label,
      provider: AIPORT_IMAGE_PROVIDER_LABEL,
      endpoint: spec.endpoint,
      apiRoute: '/api/special-mode/storyboard-image',
      requiresPaidBilling: false,
      usesAiportBalance: true,
      supportsImageSize: spec.supportsImageSize,
      supportsImg2Img: spec.supportsImg2Img,
      requiresReferenceImage: spec.requiresReferenceImage,
      pricingSummary: spec.pricingSummary,
      modelsSource: catalog.source,
      tierNote: spec.tierNote,
      metadataAccessible,
      imageModalityAllowed: !modalityBlocked,
      supportsGenerateContent: metadataAccessible,
      nonBillableCheck: true,
      billingCheckNote,
      metadataError: catalog.error ?? undefined,
      lastObservedError,
      checkedAt,
      supportedModels: catalog.models,
    });
  });

  // 12c. Special Mode — Non-billable inventory of actual saved storyboard image files on disk
  app.get('/api/special-mode/storyboards/:projectId', async (req, res) => {
    const rawProjectId = String(req.params.projectId || '');
    const safeProjectId = rawProjectId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    if (!safeProjectId) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_PROJECT_ID',
          httpStatus: 400,
          message: 'A valid projectId is required to inspect saved storyboard images.',
        },
      });
      return;
    }

    try {
      const prefix = `sb_${safeProjectId}_`;
      const entries = await fsp.readdir(STORYBOARDS_DIR).catch(() => [] as string[]);
      const verifiedUrls: string[] = [];
      for (const name of entries) {
        if (!name.startsWith(prefix) || !isSafeStoryboardFilename(name)) continue;
        const fullPath = resolveConfinedFile(STORYBOARDS_DIR, name);
        if (!fullPath) continue;
        const stat = await fsp.stat(fullPath).catch(() => null);
        if (stat && stat.isFile() && stat.size > 0) {
          verifiedUrls.push(`/api/assets/storyboards/${name}`);
        }
      }
      res.json({
        ok: true,
        projectId: safeProjectId,
        files: verifiedUrls,
      });
    } catch {
      res.json({
        ok: true,
        projectId: safeProjectId,
        files: [],
      });
    }
  });

  const classifyGeminiError = (
    err: unknown,
    modelId: string,
    sdkMethod: string,
    isImageModel = false
  ): { status: number; error: ApiErrorInfo } => {
    const rawMsg = err instanceof Error ? err.message : String(err || 'Gemini API error');
    const lower = rawMsg.toLowerCase();
    const statusProp =
      err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : undefined;

    if (statusProp === 401 || statusProp === 403 || lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
      const upstreamStatus = statusProp === 401 ? 401 : 403;
      return {
        status: toProxySafeApiErrorStatus(upstreamStatus),
        error: {
          code: isImageModel ? 'GEMINI_IMAGE_AUTH_OR_TIER_ERROR' : 'GEMINI_AUTH_ERROR',
          httpStatus: upstreamStatus,
          message: isImageModel
            ? `Storyboard image model "${modelId}" was rejected by Gemini API (${rawMsg.slice(0, 260)}).`
            : `Gemini API rejected credentials for "${modelId}" (${rawMsg.slice(0, 260)}).`,
          actionRequired: 'Verify your GEMINI_API_KEY in AI Studio Settings > Secrets.',
          rawError: rawMsg.slice(0, 600),
          diagnostics: {
            model: modelId,
            sdkMethod,
            upstreamRequest: {},
            upstreamHttpStatus: upstreamStatus,
          },
        },
      };
    }

    if (statusProp === 429 || lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('rate limit')) {
      const isZeroOrFreeTierLimit =
        /limit:\s*0\b/i.test(rawMsg) ||
        lower.includes('free_tier') ||
        lower.includes('free tier') ||
        lower.includes('billing') ||
        lower.includes('exceeded your current quota');
      const upstreamEndpoint = `${GEMINI_API_ENDPOINT_BASE}/models/${modelId}:generateContent`;
      return {
        status: 429,
        error: {
          code: isImageModel ? 'GEMINI_IMAGE_QUOTA_EXCEEDED' : 'GEMINI_QUOTA_EXCEEDED',
          httpStatus: 429,
          message: isImageModel
            ? isZeroOrFreeTierLimit
              ? `Gemini image generation quota or billing limit reached for "${modelId}" (free-tier image quota is 0 or billing limit exhausted).`
              : `Gemini image generation quota or rate limit reached for "${modelId}".`
            : `Gemini API rate limit or quota reached for "${modelId}".`,
          actionRequired: isImageModel
            ? 'All Gemini image models require a billing-enabled GEMINI_API_KEY in AI Studio Settings > Secrets. No automatic retries were sent. Attach a paid API key (or wait for quota reset), optionally switch image model in the selector, then click "Resume Failed & Pending" to generate only missing frames.'
            : 'Wait briefly and retry, or check your Gemini quota in Settings > Secrets.',
          rawError: rawMsg.slice(0, 600),
          diagnostics: {
            model: modelId,
            sdkMethod,
            upstreamRequest: { endpoint: upstreamEndpoint },
            upstreamHttpStatus: 429,
          },
        },
      };
    }

    if (statusProp === 404 || lower.includes('not_found') || lower.includes('not found')) {
      return {
        status: 404,
        error: {
          code: 'GEMINI_MODEL_NOT_FOUND',
          httpStatus: 404,
          message: `Gemini model "${modelId}" is currently unavailable or unsupported for this key.`,
          actionRequired: 'Check model availability in your Google AI Studio project and try again.',
          rawError: rawMsg.slice(0, 600),
          diagnostics: {
            model: modelId,
            sdkMethod,
            upstreamRequest: {},
            upstreamHttpStatus: 404,
          },
        },
      };
    }

    const upstreamStatus =
      statusProp && statusProp >= 400 && statusProp < 600 ? statusProp : 502;
    const isTransient =
      upstreamStatus === 502 ||
      upstreamStatus === 503 ||
      upstreamStatus === 504 ||
      lower.includes('unavailable') ||
      lower.includes('overloaded') ||
      lower.includes('timeout');

    return {
      status: toProxySafeApiErrorStatus(upstreamStatus),
      error: {
        code: isImageModel
          ? 'STORYBOARD_IMAGE_UNAVAILABLE'
          : isTransient
          ? 'GEMINI_UPSTREAM_UNAVAILABLE'
          : 'GEMINI_GENERATION_FAILED',
        httpStatus: upstreamStatus,
        message: rawMsg.slice(0, 360) || 'Gemini request failed.',
        actionRequired: isTransient
          ? 'Gemini returned a temporary upstream error. Wait a few seconds and retry.'
          : 'Retry the operation or check API Diagnostics.',
        rawError: rawMsg.slice(0, 600),
        diagnostics: {
          model: modelId,
          sdkMethod,
          upstreamRequest: {},
          upstreamHttpStatus: upstreamStatus,
        },
      },
    };
  };

  // 13. Special Mode — Automatic Story Development & Screenplay Breakdown (Server-Side Gemini)
  app.post('/api/special-mode/story-breakdown', async (req, res) => {
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'MISSING_GEMINI_API_KEY',
          httpStatus: 400,
          message: 'GEMINI_API_KEY is not configured on the backend server.',
          actionRequired: 'Add GEMINI_API_KEY in AI Studio Settings > Secrets to run automated story development.',
        },
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      title?: string;
      story?: string;
      genre?: string;
      targetRuntimeSec?: number;
      aspectRatio?: string;
      resolution?: string;
      videoQuality?: string;
      defaultShotDurationSec?: number;
      cameraBody?: string;
      characterRefNames?: string[];
    };

    const title = String(body.title || '').trim().slice(0, 160);
    const story = String(body.story || '').trim().slice(0, 35000);
    const genre = String(body.genre || 'Cinematic Drama').trim().slice(0, 120);
    const aspectRatio = String(body.aspectRatio || '16:9 Landscape').trim();
    const resolution = String(body.resolution || '720p').trim().toLowerCase();
    const maxShotSec = resolution === '1080p' ? AIPORT_MAX_DURATION_1080P_SEC : AIPORT_MAX_DURATION_SEC;
    const rawDefaultShot = Math.round(Number(body.defaultShotDurationSec) || 6);
    const defaultShotDurationSec = Math.max(AIPORT_MIN_DURATION_SEC, Math.min(maxShotSec, rawDefaultShot));
    const targetRuntimeSec = Math.max(8, Math.min(600, Math.round(Number(body.targetRuntimeSec) || 30)));
    const cameraBody = String(body.cameraBody || 'ARRI Alexa 65').trim().slice(0, 80);
    const characterRefNames = Array.isArray(body.characterRefNames)
      ? body.characterRefNames
          .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
          .map((n) => n.trim().slice(0, 80))
          .slice(0, 12)
      : [];

    if (!title || story.length < 30) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_STORY_INPUT',
          httpStatus: 400,
          message: 'Please provide a Film Title and a complete Story / Script (at least 30 characters).',
        },
      });
      return;
    }

    const approxTotalShots = Math.max(2, Math.min(36, Math.round(targetRuntimeSec / defaultShotDurationSec)));
    const approxScenes = Math.max(1, Math.min(18, Math.max(1, Math.round(approxTotalShots / 2))));

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemInstruction = [
      'You are an executive film director, screenwriter, and continuity supervisor for UIPM CINEMATIC AI STUDIO.',
      'Analyze the provided complete story and produce a strictly faithful, production-ready structured cinematic breakdown.',
      'CRITICAL NARRATIVE RULES:',
      '1. Preserve the original story narrative logic strictly. Do NOT invent unrelated scenes, characters, locations, supernatural powers, or actions.',
      '2. Every scene and shot MUST follow strict chronological sequence with smooth physical, spatial, wardrobe, prop, and time-of-day continuity.',
      '3. Character positions and physical actions must progress logically from shot to shot without teleportation, unexplained costume changes, or contradictory motions.',
      `4. Target approximately ${approxScenes} sequential scene(s) and ${approxTotalShots} total shot(s) adding up close to ${targetRuntimeSec} seconds. Each shot durationSec MUST be an integer between ${AIPORT_MIN_DURATION_SEC} and ${maxShotSec} seconds (optimized for AIport MiniMax H3 Multimodal).`,
      '5. Scene numbers must be two-digit zero-padded strings ("01", "02", "03"...). Shot codes must be sequential per scene ("01A", "01B", "02A"...).',
      '6. Every character in the story must have rich, locked visual descriptions (age, build, face & identity, hairstyle, exact wardrobe, key props, vocal cadence, personality) so storyboard image generation and MiniMax H3 video generation preserve consistent identity.',
      '7. Each shot videoPrompt must describe the EXACT concrete camera motion and physical action to animate from its storyboard frame, naming only characters actually present in that shot.',
      characterRefNames.length > 0
        ? `8. The user provided reference portraits for these character names — match these exact character names when they appear in the story: ${characterRefNames.join(', ')}.`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const userPrompt = [
      `FILM TITLE: ${title}`,
      `GENRE: ${genre}`,
      `TARGET RUNTIME: ${targetRuntimeSec} seconds (~${approxTotalShots} shots at ~${defaultShotDurationSec}s/shot, valid range ${AIPORT_MIN_DURATION_SEC}-${maxShotSec}s)`,
      `ASPECT RATIO: ${aspectRatio}`,
      `RESOLUTION: ${resolution} @ 24fps MP4`,
      `PRIMARY CAMERA SYSTEM: ${cameraBody}`,
      '',
      '--- COMPLETE STORY / FULL SCRIPT ---',
      story,
    ].join('\n');

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        logline: { type: Type.STRING, description: 'One-sentence theatrical logline faithful to the story.' },
        synopsis: { type: Type.STRING, description: 'Concise complete film synopsis preserving exact story events.' },
        directorialThesis: { type: Type.STRING, description: 'Visual direction, optical tone, lighting palette, and pacing strategy.' },
        threeActStructure: {
          type: Type.ARRAY,
          description: 'Exactly three or more structured beats spanning Act I — Setup, Act II — Confrontation, and Act III — Resolution.',
          items: {
            type: Type.OBJECT,
            properties: {
              act: { type: Type.STRING, description: 'Must be "Act I", "Act II", or "Act III".' },
              title: { type: Type.STRING },
              beatType: { type: Type.STRING, description: 'e.g., Act I — Setup, Act II — Confrontation, Act III — Resolution' },
              summary: { type: Type.STRING },
              emotionalTone: { type: Type.STRING },
              linkedSceneNumbers: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['act', 'title', 'beatType', 'summary', 'emotionalTone', 'linkedSceneNumbers'],
          },
        },
        characters: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              role: { type: Type.STRING },
              ageAndBuild: { type: Type.STRING },
              visualLockPrompt: { type: Type.STRING, description: 'Detailed facial structure, skin tone, eyes, distinctive features.' },
              hairAndMakeupLock: { type: Type.STRING, description: 'Exact hairstyle, hair color, facial hair, grooming.' },
              wardrobeLock: { type: Type.STRING, description: 'Exact costume, fabrics, colors, footwear, accessories.' },
              keyProps: { type: Type.ARRAY, items: { type: Type.STRING } },
              vocalCadence: { type: Type.STRING },
              psychologicalArc: { type: Type.STRING, description: 'Personality, temperament, and arc in the story.' },
            },
            required: [
              'name',
              'role',
              'ageAndBuild',
              'visualLockPrompt',
              'hairAndMakeupLock',
              'wardrobeLock',
              'keyProps',
              'vocalCadence',
              'psychologicalArc',
            ],
          },
        },
        scenes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              sceneNumber: { type: Type.STRING, description: 'Two-digit sequential string like "01", "02".' },
              intExt: { type: Type.STRING, description: 'One of "INT.", "EXT.", "INT./EXT."' },
              location: { type: Type.STRING },
              timeOfDay: { type: Type.STRING, description: 'One of "DAWN", "DAY", "BLUE HOUR", "DUSK", "NIGHT"' },
              slugline: { type: Type.STRING },
              synopsis: { type: Type.STRING },
              dramaticAction: { type: Type.STRING },
              characterNames: { type: Type.ARRAY, items: { type: Type.STRING } },
              durationSec: { type: Type.INTEGER },
              transitionOut: { type: Type.STRING, description: 'One of "Cut", "Dissolve 24f", "L-Cut", "Smash Cut"' },
              cameraBody: { type: Type.STRING },
              lensMm: { type: Type.STRING },
              cameraMovement: { type: Type.STRING },
              lightingKey: { type: Type.STRING },
              lightingKelvin: { type: Type.STRING },
              colorLut: { type: Type.STRING },
              atmosphere: { type: Type.STRING },
              weatherState: { type: Type.STRING },
              propsRequired: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'sceneNumber',
              'intExt',
              'location',
              'timeOfDay',
              'slugline',
              'synopsis',
              'dramaticAction',
              'characterNames',
              'durationSec',
              'transitionOut',
              'lensMm',
              'cameraMovement',
              'lightingKey',
              'atmosphere',
              'propsRequired',
            ],
          },
        },
        shots: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              sceneNumber: { type: Type.STRING },
              shotCode: { type: Type.STRING, description: 'Sequential shot code like "01A", "01B", "02A".' },
              shotSize: { type: Type.STRING, description: 'One of "EWS", "WS", "MS", "MCU", "CU", "ECU", "OTS"' },
              cameraAngle: { type: Type.STRING, description: 'One of "Eye Level", "Low Angle", "High Angle", "Dutch 8°", "Overhead"' },
              lensMm: { type: Type.STRING },
              cameraMovement: { type: Type.STRING },
              compositionSubject: { type: Type.STRING, description: 'Exact visual framing and background details for storyboard.' },
              characterPositions: { type: Type.STRING, description: 'Left/center/right screen positions, gaze direction, and posture.' },
              physicalAction: { type: Type.STRING, description: 'Exact physical action occurring during this shot.' },
              framingNotes: { type: Type.STRING },
              durationSec: { type: Type.INTEGER },
              characterNames: { type: Type.ARRAY, items: { type: Type.STRING } },
              videoPrompt: { type: Type.STRING, description: 'Concrete prompt describing how to animate this exact storyboard shot in MiniMax H3.' },
            },
            required: [
              'sceneNumber',
              'shotCode',
              'shotSize',
              'cameraAngle',
              'lensMm',
              'cameraMovement',
              'compositionSubject',
              'characterPositions',
              'physicalAction',
              'durationSec',
              'characterNames',
              'videoPrompt',
            ],
          },
        },
      },
      required: ['logline', 'synopsis', 'directorialThesis', 'threeActStructure', 'characters', 'scenes', 'shots'],
    };

    res.type('application/json');
    const breakdownStartedAt = Date.now();
    console.log(
      `[UIPM SpecialMode] story-breakdown start | titleChars=${title.length} storyChars=${story.length} runtimeSec=${targetRuntimeSec} res=${resolution} aspect="${aspectRatio}" targetScenes=~${approxScenes} targetShots=~${approxTotalShots} model=${GEMINI_STORY_MODEL_ID}`
    );

    const GEMINI_BREAKDOWN_TIMEOUT_MS = 180_000;
    const abortController = new AbortController();
    const timeoutHandle = setTimeout(() => {
      abortController.abort(new Error(`Story breakdown exceeded ${GEMINI_BREAKDOWN_TIMEOUT_MS / 1000}s server timeout.`));
    }, GEMINI_BREAKDOWN_TIMEOUT_MS);

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_STORY_MODEL_ID,
        contents: userPrompt,
        config: {
          systemInstruction: `${systemInstruction}\n9. Keep every string field vivid, specific, and concise (1–2 sentences max per field) so full multi-scene JSON responds reliably.`,
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          abortSignal: abortController.signal,
        },
      });
      clearTimeout(timeoutHandle);

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        console.warn('[UIPM SpecialMode] story-breakdown failed: empty Gemini response');
        res.status(500).json({
          ok: false,
          error: {
            code: 'EMPTY_GEMINI_RESPONSE',
            httpStatus: 500,
            message: 'Gemini returned an empty screenplay breakdown.',
            actionRequired: 'Retry generating the storyboard breakdown.',
          },
        });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = parseGeminiJsonObject(rawText);
      } catch (parseErr) {
        console.warn(
          `[UIPM SpecialMode] story-breakdown JSON parse error (${rawText.length} chars): ${
            parseErr instanceof Error ? parseErr.message : 'invalid JSON'
          }`
        );
        res.status(500).json({
          ok: false,
          error: {
            code: 'INVALID_BREAKDOWN_JSON',
            httpStatus: 500,
            message: 'Gemini returned malformed JSON for the screenplay breakdown.',
            actionRequired: 'Retry generating the storyboard breakdown (or reduce target runtime slightly for very long scripts).',
          },
        });
        return;
      }

      const synopsis = typeof parsed.synopsis === 'string' ? parsed.synopsis.trim() : '';
      const logline =
        typeof parsed.logline === 'string' && parsed.logline.trim()
          ? parsed.logline.trim()
          : synopsis.slice(0, 180) || `${title} — cinematic production.`;
      const directorialThesis =
        typeof parsed.directorialThesis === 'string' ? parsed.directorialThesis.trim() : '';
      const threeActArr = Array.isArray(parsed.threeActStructure) ? parsed.threeActStructure : [];
      const charactersArr = Array.isArray(parsed.characters) ? parsed.characters : [];
      const scenesArr = Array.isArray(parsed.scenes) ? parsed.scenes : [];
      const rawShotsArr = Array.isArray(parsed.shots) ? parsed.shots : [];

      if (!synopsis || scenesArr.length === 0 || rawShotsArr.length === 0) {
        console.warn(
          `[UIPM SpecialMode] story-breakdown incomplete | hasSynopsis=${Boolean(synopsis)} chars=${charactersArr.length} scenes=${scenesArr.length} shots=${rawShotsArr.length}`
        );
        res.status(500).json({
          ok: false,
          error: {
            code: 'INCOMPLETE_BREAKDOWN',
            httpStatus: 500,
            message: 'Gemini response did not include a complete synopsis, scenes, and shots.',
            actionRequired: 'Expand your story detail slightly and retry.',
          },
        });
        return;
      }

      // Normalize shots so every shot carries a non-empty production videoPrompt
      const normalizedShots = rawShotsArr.map((item, idx) => {
        const sh = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const compositionSubject = String(sh.compositionSubject || '').trim();
        const physicalAction = String(sh.physicalAction || '').trim();
        const videoPrompt =
          String(sh.videoPrompt || '').trim() ||
          [physicalAction, compositionSubject].filter(Boolean).join('. ') ||
          `Cinematic motion shot ${idx + 1} for ${title}.`;
        return {
          ...sh,
          sceneNumber: String(sh.sceneNumber || '01').trim(),
          shotCode: String(sh.shotCode || `01${String.fromCharCode(65 + (idx % 26))}`).trim(),
          compositionSubject: compositionSubject || videoPrompt,
          physicalAction: physicalAction || compositionSubject || videoPrompt,
          durationSec: Math.max(
            AIPORT_MIN_DURATION_SEC,
            Math.min(maxShotSec, Math.round(Number(sh.durationSec) || defaultShotDurationSec))
          ),
          videoPrompt,
        };
      });

      const productionPrompts = normalizedShots.map((sh) => ({
        sceneNumber: sh.sceneNumber,
        shotCode: sh.shotCode,
        durationSec: sh.durationSec,
        prompt: sh.videoPrompt,
      }));

      const validatedBreakdown = {
        ...parsed,
        logline,
        synopsis,
        directorialThesis,
        threeActStructure: threeActArr,
        characters: charactersArr,
        scenes: scenesArr,
        shots: normalizedShots,
        productionPrompts,
      };

      console.log(
        `[UIPM SpecialMode] story-breakdown success (${Date.now() - breakdownStartedAt}ms) | beats=${threeActArr.length} chars=${charactersArr.length} scenes=${scenesArr.length} shots=${normalizedShots.length}`
      );

      res.status(200).json({
        ok: true,
        model: GEMINI_STORY_MODEL_ID,
        breakdown: validatedBreakdown,
      });
    } catch (err) {
      clearTimeout(timeoutHandle);
      if (abortController.signal.aborted) {
        console.error(
          `[UIPM SpecialMode] story-breakdown timed out after ${Date.now() - breakdownStartedAt}ms`
        );
        res.status(500).json({
          ok: false,
          error: {
            code: 'GEMINI_REQUEST_TIMEOUT',
            httpStatus: 504,
            message: 'Gemini screenplay breakdown took too long to respond and was stopped before the gateway timed out.',
            actionRequired: 'Try reducing the target runtime slightly or splitting very long screenplays, then retry.',
          },
        });
        return;
      }
      const classified = classifyGeminiError(
        err,
        GEMINI_STORY_MODEL_ID,
        'ai.models.generateContent (structured JSON)',
        false
      );
      console.error(
        `[UIPM SpecialMode] story-breakdown error (${Date.now() - breakdownStartedAt}ms) | status=${classified.status} code=${classified.error.code} msg="${classified.error.message}"`
      );
      res.status(classified.status).json({ ok: false, error: classified.error });
    }
  });

  // 14. Special Mode — Storyboard Image Generation (Server-Side via AI Port / AIPORT_API_KEY — never calls Gemini)
  app.post('/api/special-mode/storyboard-image', async (req, res) => {
    const apiKey = getAiportApiKey();
    if (!apiKey) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'MISSING_AIPORT_API_KEY',
          httpStatus: 400,
          message:
            'AIPORT_API_KEY is not configured on the backend server. Storyboard image could not be generated.',
          actionRequired:
            'Configure AIPORT_API_KEY in AI Studio Settings > Secrets to generate storyboard images using your AI Port balance. Your script and shot data remain preserved.',
        },
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      projectId?: string;
      shotCode?: string;
      sceneNumber?: string;
      aspectRatio?: string;
      videoQuality?: 'standard' | 'high' | 'ultra';
      imageModel?: string;
      prompt?: string;
      referenceImageUrls?: string[];
    };

    const projectId =
      String(body.projectId || 'proj')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 40) || 'proj';
    const shotCode =
      String(body.shotCode || '01A')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 24) || '01A';
    const prompt = String(body.prompt || '').trim().slice(0, 4000);
    const quality =
      body.videoQuality === 'high' || body.videoQuality === 'ultra' ? body.videoQuality : 'standard';
    const rawRatio = String(body.aspectRatio || '16:9 Landscape').toLowerCase();
    const mappedImageRatio: '16:9' | '9:16' | '1:1' = rawRatio.includes('9:16')
      ? '9:16'
      : rawRatio.includes('1:1')
      ? '1:1'
      : '16:9';
    const anamorphicCue = rawRatio.includes('2.39')
      ? ' Compose with theatrical 2.39:1 cinematic anamorphic widescreen framing.'
      : '';

    const catalog = await getAiportImageModelsCatalog();
    const requestedModel = typeof body.imageModel === 'string' ? body.imageModel.trim() : '';
    const imageModelSpec = requestedModel
      ? catalog.models.find((m) => m.id === requestedModel) ?? null
      : resolveDefaultAiportImageModel(catalog.models, quality);

    if (!imageModelSpec) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_IMAGE_MODEL',
          httpStatus: 400,
          message: `Unsupported AI Port storyboard image model "${requestedModel.slice(0, 80)}". No upstream request was sent.`,
          actionRequired: `Select an available AI Port image model from the dropdown: ${catalog.models
            .slice(0, 8)
            .map((m) => m.id)
            .join(', ')}.`,
        },
      });
      return;
    }

    if (!prompt) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'MISSING_STORYBOARD_PROMPT',
          httpStatus: 400,
          message: 'A visual shot description prompt is required to generate a storyboard image.',
        },
      });
      return;
    }

    const refUrls = Array.isArray(body.referenceImageUrls)
      ? body.referenceImageUrls
          .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
          .slice(0, 4)
      : [];

    // Decide whether to call /v1/image/img2img or /v1/image/generate
    const shouldTryUploadRefs =
      refUrls.length > 0 &&
      Boolean(imageModelSpec.requiresReferenceImage || imageModelSpec.img2imgModelId);

    const uploadedRefUrls: string[] = [];
    if (shouldTryUploadRefs) {
      for (const refUrl of refUrls) {
        try {
          const uploaded = await resolveAiportImageUrl(refUrl, apiKey);
          if (uploaded.startsWith('https://')) {
            uploadedRefUrls.push(uploaded);
          }
        } catch (uploadErr) {
          console.warn(
            `[UIPM SpecialMode] optional ref image upload skipped | shot=${shotCode} reason=${
              uploadErr instanceof Error ? uploadErr.message.slice(0, 120) : 'error'
            }`
          );
        }
      }
    }

    if (imageModelSpec.requiresReferenceImage && uploadedRefUrls.length === 0) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'MISSING_REFERENCE_IMAGES',
          httpStatus: 400,
          message: `Model "${imageModelSpec.id}" is an image-to-image model and requires at least one character portrait or prior storyboard frame.`,
          actionRequired:
            'Upload a character reference portrait in Step 1/Character Bible, or pick a text-to-image AI Port model from the Storyboard Image Model dropdown.',
        },
      });
      return;
    }

    const useImg2Img =
      uploadedRefUrls.length > 0 &&
      (Boolean(imageModelSpec.requiresReferenceImage) || Boolean(imageModelSpec.img2imgModelId));
    const effectiveModelId =
      useImg2Img && !imageModelSpec.requiresReferenceImage && imageModelSpec.img2imgModelId
        ? imageModelSpec.img2imgModelId
        : imageModelSpec.id;
    const effectiveEndpoint = useImg2Img
      ? AIPORT_IMAGE_IMG2IMG_ENDPOINT
      : imageModelSpec.endpoint || AIPORT_IMAGE_GENERATE_ENDPOINT;

    // Pick a compatible resolution tier if the model declares supported_resolutions
    let chosenResolution: string | undefined;
    if (imageModelSpec.supportedResolutions && imageModelSpec.supportedResolutions.length > 0) {
      const lowerRes = imageModelSpec.supportedResolutions.map((r) => r.toLowerCase());
      const preferred =
        quality === 'ultra' ? ['2k', '1k'] : quality === 'high' ? ['1k', '2k'] : ['1k', '512', '2k'];
      for (const p of preferred) {
        const idx = lowerRes.findIndex((r) => r === p);
        if (idx >= 0) {
          chosenResolution = imageModelSpec.supportedResolutions[idx];
          break;
        }
      }
      if (!chosenResolution) {
        chosenResolution = imageModelSpec.supportedResolutions[0];
      }
    }

    const finalPrompt = `${prompt}${anamorphicCue} Photorealistic live-action cinematic film still, consistent character facial features, wardrobe, hairstyle, location, props, lighting temperature, and screen blocking. No text overlays, no watermarks, no split panels, no storyboard borders.`;

    const upstreamPayload: Record<string, unknown> = {
      model: effectiveModelId,
      prompt: finalPrompt,
      aspect_ratio: mappedImageRatio,
      ...(chosenResolution ? { resolution: chosenResolution } : {}),
      ...(useImg2Img ? { images: uploadedRefUrls } : {}),
    };

    const controller = new AbortController();
    const overallTimeout = setTimeout(() => controller.abort(), 165_000);
    const onResponseClose = () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    };
    res.on('close', onResponseClose);

    try {
      // Single-attempt paid request — NEVER silently retry failed paid requests
      const submitRes = await fetch(effectiveEndpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(upstreamPayload),
        signal: controller.signal,
      });

      const parsedSubmit = await readUpstreamResponse(submitRes);

      if (!submitRes.ok || parsedSubmit.isHtml || !parsedSubmit.isJson) {
        const mapped = mapAiportImageError(
          submitRes.status,
          parsedSubmit.data,
          `AI Port storyboard image request failed (HTTP ${submitRes.status}).`,
          {
            model: effectiveModelId,
            sdkMethod: `POST ${effectiveEndpoint}`,
            upstreamRequest: {
              endpoint: effectiveEndpoint,
              model: effectiveModelId,
              aspect_ratio: mappedImageRatio,
              ...(chosenResolution ? { resolution: chosenResolution } : {}),
              referenceCount: uploadedRefUrls.length,
            },
            upstreamHttpStatus: submitRes.status,
          },
          {
            isHtml: parsedSubmit.isHtml,
            contentType: parsedSubmit.contentType,
            endpointUrl: effectiveEndpoint,
          }
        );
        lastImageModelErrors.set(imageModelSpec.id, {
          code: mapped.error.code,
          httpStatus: mapped.error.httpStatus ?? mapped.status,
          message: mapped.error.message,
          rawError: mapped.error.rawError,
          observedAt: new Date().toISOString(),
        });
        console.error(
          `[UIPM SpecialMode] aiport storyboard-image submit error | shot=${shotCode} model=${effectiveModelId} status=${mapped.status} code=${mapped.error.code}`
        );
        res.status(mapped.status).json({ ok: false, error: mapped.error });
        return;
      }

      const submitObj = (
        parsedSubmit.data && typeof parsedSubmit.data === 'object' ? parsedSubmit.data : {}
      ) as Record<string, unknown>;

      let jobId =
        (typeof submitObj.job_id === 'string' && submitObj.job_id.trim()) ||
        (typeof submitObj.id === 'string' && submitObj.id.trim()) ||
        undefined;
      let creditsUsedIdr: number | null =
        typeof submitObj.credits_used === 'number' && Number.isFinite(submitObj.credits_used)
          ? submitObj.credits_used
          : null;

      let { imageUrl: resultImageUrl, imageBase64: resultImageBase64 } =
        extractAiportImageResult(submitObj);

      // If AI Port queued an async job, poll GET /v1/jobs/{job_id} until done/failed
      if (!resultImageUrl && !resultImageBase64) {
        if (!jobId) {
          const errInfo: ApiErrorInfo = {
            code: 'AIPORT_EMPTY_IMAGE_RESPONSE',
            httpStatus: 502,
            message: `AI Port model "${effectiveModelId}" returned neither an image URL nor a job_id for shot ${shotCode}.`,
            actionRequired: 'Check AI Port status or try another image model from the dropdown.',
            rawError: JSON.stringify(submitObj).slice(0, 600),
            diagnostics: {
              model: effectiveModelId,
              sdkMethod: `POST ${effectiveEndpoint}`,
              upstreamRequest: { endpoint: effectiveEndpoint },
              upstreamHttpStatus: submitRes.status,
            },
          };
          lastImageModelErrors.set(imageModelSpec.id, {
            code: errInfo.code,
            httpStatus: 502,
            message: errInfo.message,
            rawError: errInfo.rawError,
            observedAt: new Date().toISOString(),
          });
          res.status(500).json({ ok: false, error: errInfo });
          return;
        }

        const pollStartMs = Date.now();
        const maxPollMs = 150_000;
        const jobUrl = `${AIPORT_JOBS_ENDPOINT}/${encodeURIComponent(jobId)}`;

        while (!resultImageUrl && !resultImageBase64) {
          if (controller.signal.aborted) {
            throw new Error('Storyboard image polling aborted before completion.');
          }
          if (Date.now() - pollStartMs > maxPollMs) {
            const timeoutErr: ApiErrorInfo = {
              code: 'AIPORT_IMAGE_TIMEOUT',
              httpStatus: 504,
              message: `AI Port image job ${jobId} for shot ${shotCode} timed out after ${Math.round(
                maxPollMs / 1000
              )}s.`,
              actionRequired:
                'Click "Retry Image" for this shot or choose a faster AI Port image model.',
              diagnostics: {
                model: effectiveModelId,
                sdkMethod: `GET ${jobUrl}`,
                upstreamRequest: { endpoint: jobUrl, job_id: jobId },
                upstreamHttpStatus: 504,
              },
            };
            lastImageModelErrors.set(imageModelSpec.id, {
              code: timeoutErr.code,
              httpStatus: 504,
              message: timeoutErr.message,
              observedAt: new Date().toISOString(),
            });
            res.status(500).json({ ok: false, error: timeoutErr });
            return;
          }

          await new Promise<void>((resolve, reject) => {
            const t = setTimeout(resolve, 2000);
            controller.signal.addEventListener(
              'abort',
              () => {
                clearTimeout(t);
                reject(new Error('Aborted'));
              },
              { once: true }
            );
          });

          const pollRes = await fetch(jobUrl, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              Accept: 'application/json',
            },
            signal: controller.signal,
          });
          const parsedPoll = await readUpstreamResponse(pollRes);

          if (!pollRes.ok || parsedPoll.isHtml || !parsedPoll.isJson) {
            if (pollRes.status === 401 || pollRes.status === 402 || pollRes.status === 403 || pollRes.status === 404) {
              const mapped = mapAiportImageError(
                pollRes.status,
                parsedPoll.data,
                `AI Port job poll failed (HTTP ${pollRes.status}).`,
                {
                  model: effectiveModelId,
                  sdkMethod: `GET ${jobUrl}`,
                  upstreamRequest: { endpoint: jobUrl, job_id: jobId },
                  upstreamHttpStatus: pollRes.status,
                },
                {
                  isHtml: parsedPoll.isHtml,
                  contentType: parsedPoll.contentType,
                  endpointUrl: jobUrl,
                }
              );
              lastImageModelErrors.set(imageModelSpec.id, {
                code: mapped.error.code,
                httpStatus: mapped.error.httpStatus ?? mapped.status,
                message: mapped.error.message,
                rawError: mapped.error.rawError,
                observedAt: new Date().toISOString(),
              });
              res.status(mapped.status).json({ ok: false, error: mapped.error });
              return;
            }
            // Wait for next poll cycle on transient 5xx from status read (never re-submits POST)
            continue;
          }

          const pollObj = (
            parsedPoll.data && typeof parsedPoll.data === 'object' ? parsedPoll.data : {}
          ) as Record<string, unknown>;
          const rawStatus = String(pollObj.status || '').toLowerCase();

          if (typeof pollObj.credits_used === 'number' && Number.isFinite(pollObj.credits_used)) {
            creditsUsedIdr = pollObj.credits_used;
          }

          if (rawStatus === 'done' || rawStatus === 'completed' || rawStatus === 'succeeded') {
            const extracted = extractAiportImageResult(pollObj);
            resultImageUrl = extracted.imageUrl;
            resultImageBase64 = extracted.imageBase64;
            if (!resultImageUrl && !resultImageBase64) {
              const emptyErr: ApiErrorInfo = {
                code: 'AIPORT_EMPTY_IMAGE_RESULT',
                httpStatus: 502,
                message: `AI Port marked image job ${jobId} as ${rawStatus}, but returned no downloadable image URL.`,
                actionRequired: 'Retry this shot or try another AI Port image model.',
                rawError: JSON.stringify(pollObj).slice(0, 600),
                diagnostics: {
                  model: effectiveModelId,
                  sdkMethod: `GET ${jobUrl}`,
                  upstreamRequest: { endpoint: jobUrl, job_id: jobId },
                  upstreamHttpStatus: pollRes.status,
                },
              };
              lastImageModelErrors.set(imageModelSpec.id, {
                code: emptyErr.code,
                httpStatus: 502,
                message: emptyErr.message,
                rawError: emptyErr.rawError,
                observedAt: new Date().toISOString(),
              });
              res.status(500).json({ ok: false, error: emptyErr });
              return;
            }
            break;
          }

          if (rawStatus === 'failed' || rawStatus === 'error' || rawStatus === 'cancelled') {
            const refundedNote = pollObj.refunded === true ? ' (credits auto-refunded by AI Port)' : '';
            const upstreamMsg =
              (typeof pollObj.error_message === 'string' && pollObj.error_message.trim()) ||
              (typeof pollObj.message === 'string' && pollObj.message.trim()) ||
              (pollObj.error &&
                typeof pollObj.error === 'object' &&
                typeof (pollObj.error as { message?: unknown }).message === 'string' &&
                String((pollObj.error as { message: string }).message).trim()) ||
              `AI Port image job ${jobId} failed.`;
            const mapped = mapAiportImageError(
              422,
              {
                error_message: `${upstreamMsg}${refundedNote}`,
                error_code: pollObj.error_code,
              },
              `${upstreamMsg}${refundedNote}`,
              {
                model: effectiveModelId,
                sdkMethod: `GET ${jobUrl}`,
                upstreamRequest: { endpoint: jobUrl, job_id: jobId },
                upstreamHttpStatus: 422,
              }
            );
            lastImageModelErrors.set(imageModelSpec.id, {
              code: mapped.error.code,
              httpStatus: mapped.error.httpStatus ?? mapped.status,
              message: mapped.error.message,
              rawError: mapped.error.rawError,
              observedAt: new Date().toISOString(),
            });
            console.error(
              `[UIPM SpecialMode] aiport storyboard-image job failed | shot=${shotCode} model=${effectiveModelId} job=${jobId} code=${mapped.error.code}`
            );
            res.status(mapped.status).json({ ok: false, error: mapped.error });
            return;
          }
        }
      }

      const buffer = resultImageBase64
        ? Buffer.from(resultImageBase64, 'base64')
        : await downloadAiportImageBytes(resultImageUrl!, controller.signal);

      if (buffer.length === 0 || buffer.length > MAX_STORYBOARD_IMAGE_BYTES) {
        res.status(500).json({
          ok: false,
          error: {
            code: 'INVALID_GENERATED_IMAGE_SIZE',
            httpStatus: 500,
            message: `Generated storyboard image for shot ${shotCode} has invalid size (${buffer.length} bytes).`,
          },
        });
        return;
      }

      const detected = detectPortraitFormatFromBytes(buffer);
      if (!detected) {
        res.status(500).json({
          ok: false,
          error: {
            code: 'UNRECOGNIZED_IMAGE_FORMAT',
            httpStatus: 500,
            message: `Downloaded AI Port image for shot ${shotCode} was not a valid PNG, JPEG, or WebP image.`,
          },
        });
        return;
      }

      await fsp.mkdir(STORYBOARDS_DIR, { recursive: true });
      const rand = Math.random().toString(36).slice(2, 8);
      const safeFileName = `sb_${projectId}_${shotCode}_${Date.now()}_${rand}.${detected.ext}`;
      if (!isSafeStoryboardFilename(safeFileName)) {
        res.status(500).json({
          ok: false,
          error: {
            code: 'STORYBOARD_FILENAME_ERROR',
            httpStatus: 500,
            message: 'Unable to construct safe storyboard filename.',
          },
        });
        return;
      }

      const targetPath = resolveConfinedFile(STORYBOARDS_DIR, safeFileName);
      if (!targetPath) {
        res.status(500).json({
          ok: false,
          error: {
            code: 'STORYBOARD_STORAGE_ERROR',
            httpStatus: 500,
            message: 'Failed to resolve confined storyboard storage path.',
          },
        });
        return;
      }

      await fsp.writeFile(targetPath, buffer);
      const writtenStat = await fsp.stat(targetPath).catch(() => null);
      if (
        !writtenStat ||
        !writtenStat.isFile() ||
        writtenStat.size !== buffer.length ||
        writtenStat.size <= 0
      ) {
        await fsp.unlink(targetPath).catch(() => undefined);
        res.status(500).json({
          ok: false,
          error: {
            code: 'STORYBOARD_WRITE_VERIFICATION_FAILED',
            httpStatus: 500,
            message: `Storyboard image file for shot ${shotCode} could not be verified on disk after writing.`,
          },
        });
        return;
      }

      lastImageModelErrors.delete(imageModelSpec.id);
      aiportKeyVerified = true;

      // Best-effort non-billable balance refresh so the UI stays current
      const updatedBal = await fetchAiportBalance(apiKey).catch(() => null);
      const latestBalanceIdr = updatedBal?.ok ? updatedBal.balanceIdr : aiportBalanceIdr;

      res.status(201).json({
        ok: true,
        provider: 'aiport',
        imageUrl: `/api/assets/storyboards/${safeFileName}`,
        fileName: safeFileName,
        mimeType: detected.mime,
        fileSizeBytes: writtenStat.size,
        model: effectiveModelId,
        endpoint: effectiveEndpoint,
        jobId,
        creditsUsedIdr,
        balanceIdr: latestBalanceIdr,
      });
    } catch (err) {
      if (res.writableEnded) return;
      const msg = err instanceof Error ? err.message : String(err || 'AI Port image request error');
      const isAbort = controller.signal.aborted || msg.toLowerCase().includes('abort');
      const errInfo: ApiErrorInfo = {
        code: isAbort ? 'AIPORT_IMAGE_ABORTED' : 'AIPORT_NETWORK_ERROR',
        httpStatus: isAbort ? 499 : 502,
        message: isAbort
          ? `Storyboard image generation for shot ${shotCode} was cancelled or timed out.`
          : `AI Port storyboard image request failed: ${msg}`,
        actionRequired:
          'Verify network connectivity to aiport.id and retry this shot when ready. No automatic retries were sent.',
        rawError: msg.slice(0, 600),
        diagnostics: {
          model: effectiveModelId,
          sdkMethod: `POST ${effectiveEndpoint}`,
          upstreamRequest: { endpoint: effectiveEndpoint },
        },
      };
      lastImageModelErrors.set(imageModelSpec.id, {
        code: errInfo.code,
        httpStatus: errInfo.httpStatus ?? 500,
        message: errInfo.message,
        rawError: errInfo.rawError,
        observedAt: new Date().toISOString(),
      });
      console.error(
        `[UIPM SpecialMode] aiport storyboard-image error | shot=${shotCode} model=${effectiveModelId} code=${errInfo.code}`
      );
      res.status(500).json({ ok: false, error: errInfo });
    } finally {
      clearTimeout(overallTimeout);
      res.off('close', onResponseClose);
    }
  });

  // 15. Special Mode — Comprehensive Continuity Control Inspection (Deterministic + Gemini)
  app.post('/api/special-mode/continuity-audit', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      story?: string;
      characters?: Array<Record<string, unknown>>;
      scenes?: Array<Record<string, unknown>>;
      shots?: Array<Record<string, unknown>>;
      useAiReview?: boolean;
    };

    const story = String(body.story || '').trim().slice(0, 20000);
    const characters = Array.isArray(body.characters) ? body.characters : [];
    const scenes = Array.isArray(body.scenes) ? body.scenes : [];
    const shots = Array.isArray(body.shots) ? body.shots : [];

    type AuditFinding = {
      id: string;
      severity: 'Verified' | 'Review' | 'Conflict';
      category:
        | 'Wardrobe'
        | 'Lighting'
        | 'Props'
        | 'Dialogue'
        | 'Camera Spec'
        | 'Appearance'
        | 'Location'
        | 'Action'
        | 'Position'
        | 'Transition'
        | 'Narrative';
      sceneNumber: string;
      title: string;
      detail: string;
    };

    const findings: AuditFinding[] = [];

    // Deterministic structural checks
    const scenesById = new Map<string, Record<string, unknown>>();
    scenes.forEach((sc, idx) => {
      const sid = String(sc.id || '');
      const snum = String(sc.sceneNumber || String(idx + 1).padStart(2, '0'));
      scenesById.set(sid, sc);

      const sceneShots = shots.filter((sh) => String(sh.sceneId || '') === sid);
      if (sceneShots.length === 0) {
        findings.push({
          id: `det-noshots-${snum}`,
          severity: 'Conflict',
          category: 'Narrative',
          sceneNumber: snum,
          title: `Scene ${snum} has no storyboard shots`,
          detail: 'Every scripted scene requires at least one sequential storyboard shot before video generation.',
        });
      } else {
        const missingImages = sceneShots.filter((sh) => !String(sh.imageUrl || '').trim()).length;
        if (missingImages > 0) {
          findings.push({
            id: `det-missing-img-${snum}`,
            severity: 'Review',
            category: 'Appearance',
            sceneNumber: snum,
            title: `Scene ${snum}: ${missingImages} of ${sceneShots.length} shot image(s) missing`,
            detail: 'Generate or retry the missing storyboard images so AIport MiniMax H3 receives a visual frame reference for every shot.',
          });
        } else {
          findings.push({
            id: `det-img-ok-${snum}`,
            severity: 'Verified',
            category: 'Appearance',
            sceneNumber: snum,
            title: `Scene ${snum}: All ${sceneShots.length} storyboard visual reference(s) saved`,
            detail: 'Persistent storyboard frames are ready to bind into AIport MiniMax H3 Multimodal.',
          });
        }
      }

      if (idx > 0) {
        const prev = scenes[idx - 1];
        const prevTime = String(prev.timeOfDay || '');
        const currTime = String(sc.timeOfDay || '');
        const prevLoc = String(prev.location || '');
        const currLoc = String(sc.location || '');
        const transition = String(prev.transitionOut || 'Cut');
        if (prevTime && currTime && prevTime !== currTime && transition === 'Cut' && prevLoc === currLoc) {
          findings.push({
            id: `det-time-${snum}`,
            severity: 'Review',
            category: 'Transition',
            sceneNumber: snum,
            title: `Time-of-day shift (${prevTime} → ${currTime}) on hard Cut in same location`,
            detail: `Consider a Dissolve or L-Cut between Scene ${String(prev.sceneNumber || idx)} and Scene ${snum} for smoother temporal continuity.`,
          });
        } else {
          findings.push({
            id: `det-trans-ok-${snum}`,
            severity: 'Verified',
            category: 'Transition',
            sceneNumber: snum,
            title: `Transition into Scene ${snum} (${transition}) verified`,
            detail: `${prevLoc || 'Prior scene'} → ${currLoc || 'Current scene'} (${currTime || 'consistent time'}).`,
          });
        }
      }
    });

    characters.forEach((ch, idx) => {
      const cname = String(ch.name || `Character ${idx + 1}`);
      const hasWardrobe = Boolean(String(ch.wardrobeLock || '').trim());
      const hasIdentity = Boolean(String(ch.visualLockPrompt || '').trim());
      const hasHair = Boolean(String(ch.hairAndMakeupLock || '').trim());
      if (!hasWardrobe || !hasIdentity || !hasHair) {
        findings.push({
          id: `det-char-${idx}`,
          severity: 'Review',
          category: 'Wardrobe',
          sceneNumber: 'Bible',
          title: `${cname} missing locked appearance or wardrobe detail`,
          detail: 'Complete face identity, hairstyle, and wardrobe lock fields in Character Bible.',
        });
      } else {
        findings.push({
          id: `det-char-ok-${idx}`,
          severity: 'Verified',
          category: 'Wardrobe',
          sceneNumber: 'Bible',
          title: `${cname} identity, hair & wardrobe continuity LOCKED`,
          detail: `${String(ch.wardrobeLock).slice(0, 110)}`,
        });
      }
    });

    let source: 'gemini' | 'deterministic' = 'deterministic';
    let warning: string | undefined;
    const apiKey = getGeminiApiKey();

    if (body.useAiReview !== false && apiKey && scenes.length > 0 && shots.length > 0) {
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const auditSchema = {
          type: Type.OBJECT,
          properties: {
            findings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  severity: { type: Type.STRING, description: 'One of "Verified", "Review", "Conflict"' },
                  category: {
                    type: Type.STRING,
                    description:
                      'One of "Appearance", "Wardrobe", "Location", "Props", "Action", "Position", "Camera Spec", "Lighting", "Transition", "Narrative"',
                  },
                  sceneNumber: { type: Type.STRING },
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                },
                required: ['severity', 'category', 'sceneNumber', 'title', 'detail'],
              },
            },
          },
          required: ['findings'],
        };

        const compactPayload = {
          storyExcerpt: story.slice(0, 6000),
          characters: characters.map((c) => ({
            name: c.name,
            identity: c.visualLockPrompt,
            hair: c.hairAndMakeupLock,
            wardrobe: c.wardrobeLock,
            props: c.keyProps,
          })),
          scenes: scenes.map((s) => ({
            sceneNumber: s.sceneNumber,
            slugline: s.slugline,
            location: s.location,
            timeOfDay: s.timeOfDay,
            transitionOut: s.transitionOut,
            props: s.propsRequired,
            synopsis: s.synopsis,
          })),
          shots: shots.map((sh) => ({
            shotCode: sh.shotCode,
            sceneNumber: scenesById.get(String(sh.sceneId || ''))?.sceneNumber ?? '01',
            shotSize: sh.shotSize,
            cameraAngle: sh.cameraAngle,
            cameraVector: sh.cameraVector,
            composition: sh.compositionSubject,
            positions: sh.characterPositions,
            action: sh.physicalAction,
            durationSec: sh.durationSec,
          })),
        };

        const response = await ai.models.generateContent({
          model: GEMINI_STORY_MODEL_ID,
          contents: `Inspect this storyboard sequence for continuity before video generation:\n${JSON.stringify(compactPayload)}`,
          config: {
            systemInstruction:
              'You are a strict Hollywood film continuity supervisor. Inspect the storyboard sequence against the original story for: character appearance consistency, wardrobe consistency, location consistency (flag teleportation without transition), prop continuity, physical action continuity (flag abrupt flying, fighting, or contradictory postures not established by the story), character position continuity (180-degree rule & screen direction), camera direction, time-of-day continuity, scene transitions, and narrative logic. Return 5 to 12 concise findings labeled "Verified", "Review", or "Conflict".',
            responseMimeType: 'application/json',
            responseSchema: auditSchema,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          findings?: Array<{
            severity?: string;
            category?: string;
            sceneNumber?: string;
            title?: string;
            detail?: string;
          }>;
        };

        const validCategories = new Set([
          'Wardrobe',
          'Lighting',
          'Props',
          'Dialogue',
          'Camera Spec',
          'Appearance',
          'Location',
          'Action',
          'Position',
          'Transition',
          'Narrative',
        ]);

        if (Array.isArray(parsed.findings) && parsed.findings.length > 0) {
          parsed.findings.slice(0, 16).forEach((item, i) => {
            const sev: AuditFinding['severity'] =
              item.severity === 'Conflict'
                ? 'Conflict'
                : item.severity === 'Review'
                ? 'Review'
                : 'Verified';
            const cat = (validCategories.has(String(item.category || ''))
              ? item.category
              : 'Narrative') as AuditFinding['category'];
            findings.push({
              id: `ai-cont-${i}-${Date.now()}`,
              severity: sev,
              category: cat,
              sceneNumber: String(item.sceneNumber || '01').slice(0, 12),
              title: String(item.title || 'Continuity check').slice(0, 160),
              detail: String(item.detail || '').slice(0, 400),
            });
          });
          source = 'gemini';
        }
      } catch (err) {
        warning = `AI narrative inspection unavailable (${
          err instanceof Error ? err.message.slice(0, 140) : 'upstream error'
        }); deterministic continuity checks completed.`;
      }
    }

    const total = findings.length;
    const score = findings.reduce(
      (sum, f) => sum + (f.severity === 'Verified' ? 1 : f.severity === 'Review' ? 0.5 : 0),
      0
    );
    const healthPercent = total === 0 ? 100 : Math.round((score / total) * 100);

    res.json({
      ok: true,
      source,
      healthPercent,
      findings,
      ...(warning ? { warning } : {}),
    });
  });

  // Guarantee /api/* never falls through to Vite SPA HTML or Express HTML error pages
  app.use('/api', (req, res) => {
    res.status(404).type('application/json').json({
      ok: false,
      error: {
        code: 'API_ROUTE_NOT_FOUND',
        httpStatus: 404,
        message: `Unknown backend API endpoint: ${req.method} ${req.originalUrl}`,
      },
    });
  });

  app.use(
    (
      err: Error & { status?: number; type?: string },
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!req.originalUrl.startsWith('/api')) {
        next(err);
        return;
      }
      const rawStatus = typeof err.status === 'number' ? err.status : 500;
      const safeStatus = toProxySafeApiErrorStatus(rawStatus);
      const code =
        err.type === 'entity.too.large'
          ? 'PAYLOAD_TOO_LARGE'
          : err.type === 'entity.parse.failed'
          ? 'INVALID_JSON_BODY'
          : 'SERVER_ERROR';
      console.error(
        `[UIPM API ERROR] ${req.method} ${req.originalUrl} -> ${safeStatus} (raw=${rawStatus}) code=${code} msg="${err.message || 'Unexpected backend API error.'}"`
      );
      res.status(safeStatus).type('application/json').json({
        ok: false,
        error: {
          code,
          httpStatus: rawStatus,
          message: err.message || 'Unexpected backend API error.',
        },
      });
    }
  );

  // Mount Vite middleware in dev (non-blocking relative to API route readiness), or serve static dist in production
  if (process.env.NODE_ENV !== 'production') {
    let viteMiddlewareHandler: express.RequestHandler | null = null;
    const viteInitPromise = (async () => {
      const viteStartedAt = Date.now();
      const { createServer: createViteServer } = await import('vite');
      const disableClientHmrSocketPlugin = {
        name: 'uipm:disable-client-hmr-socket',
        enforce: 'post' as const,
        transform(code: string, id: string) {
          const cleanId = id.split('?')[0].replace(/\\/g, '/');
          if (!cleanId.endsWith('/vite/dist/client/client.mjs')) {
            return null;
          }
          const startMarker = 'const transport = normalizeModuleRunnerTransport((() => {';
          const endMarker = 'let willUnload = false;';
          const startIdx = code.indexOf(startMarker);
          const endIdx = startIdx >= 0 ? code.indexOf(endMarker, startIdx) : -1;
          if (startIdx < 0 || endIdx < 0) {
            return null;
          }
          const noopTransport =
            'const transport = normalizeModuleRunnerTransport({\n' +
            '\tasync connect() {},\n' +
            '\tasync disconnect() {},\n' +
            '\tsend() {}\n' +
            '});\n';
          return {
            code: code.slice(0, startIdx) + noopTransport + code.slice(endIdx),
            map: null,
          };
        },
      };
      const vite = await createViteServer({
        plugins: [disableClientHmrSocketPlugin],
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
          watch: null,
        },
        appType: 'spa',
      });
      viteMiddlewareHandler = vite.middlewares as unknown as express.RequestHandler;
      console.log(`[UIPM Server] Vite dev middleware ready (${Date.now() - viteStartedAt}ms)`);
    })();

    viteInitPromise.catch((err) => {
      console.error('[UIPM Server] Failed to initialize Vite dev middleware:', err);
    });

    app.use((req, res, next) => {
      if (req.originalUrl.startsWith('/api')) {
        res.status(404).type('application/json').json({
          ok: false,
          error: {
            code: 'API_ROUTE_NOT_FOUND',
            httpStatus: 404,
            message: `Unknown backend API endpoint: ${req.method} ${req.originalUrl}`,
          },
        });
        return;
      }
      if (viteMiddlewareHandler) {
        viteMiddlewareHandler(req, res, next);
        return;
      }
      void viteInitPromise
        .then(() => {
          if (viteMiddlewareHandler) {
            viteMiddlewareHandler(req, res, next);
          } else {
            next(new Error('Frontend middleware unavailable.'));
          }
        })
        .catch(next);
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.originalUrl.startsWith('/api')) {
        res.status(404).type('application/json').json({
          ok: false,
          error: {
            code: 'API_ROUTE_NOT_FOUND',
            httpStatus: 404,
            message: `Unknown backend API endpoint: ${req.method} ${req.originalUrl}`,
          },
        });
        return;
      }
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[UIPM Server] UIPM Cinematic AI Studio listening on http://0.0.0.0:${PORT} (ready in ${
        Date.now() - bootStartedAt
      }ms, mode=${process.env.NODE_ENV || 'development'})`
    );
    console.log(
      `[UIPM Server] Special Mode JSON endpoints active: GET /api/health, GET /api/special-mode/capabilities, POST /api/special-mode/story-breakdown, POST /api/special-mode/storyboard-image, POST /api/special-mode/continuity-audit | hasGeminiKey=${Boolean(
        getGeminiApiKey()
      )} hasAiportKey=${Boolean(getAiportApiKey())} ffmpeg=${ffmpegAvailable}`
    );
  });

  // Align Node HTTP timeouts above nginx reverse-proxy windows to prevent premature 502/504 resets
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;
  httpServer.requestTimeout = 310_000;
}

process.on('unhandledRejection', (reason) => {
  console.error(
    '[UIPM Server] Unhandled promise rejection:',
    reason instanceof Error ? reason.message : String(reason)
  );
});

bootstrap().catch((err) => {
  console.error('[UIPM Server] Fatal bootstrap failure:', err);
  process.exit(1);
});
