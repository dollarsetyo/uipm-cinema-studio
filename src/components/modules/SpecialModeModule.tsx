import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Video,
  XCircle,
} from 'lucide-react';
import {
  AspectRatioSpec,
  AssembledFilm,
  CharacterProfile,
  ChoreographyBeat,
  ContinuityFinding,
  ContinuityLock,
  FilmProject,
  ModuleId,
  PromptAspectRatio,
  RenderedVideoClip,
  SceneSpec,
  SpecialModeBatchMode,
  SpecialModeCharacterRef,
  SpecialModeImageModelId,
  SpecialModeState,
  SpecialModeStep,
  SpecialModeVideoQuality,
  StoryBeat,
  StoryboardShot,
  VideoApiStatusResponse,
  VideoGenerationJob,
} from '../../types/studio';
import {
  assembleFilm,
  deleteCharacterPortrait,
  fetchProjectMedia,
  fetchSpecialModeCapabilities,
  fetchSpecialModeImageModels,
  fetchSpecialModeImageModelStatus,
  fetchSpecialModeStoryboardAssets,
  fetchVideoJobs,
  generateSpecialModeStoryboardImage,
  generateSpecialModeStoryBreakdown,
  pollVideoJob,
  ReferenceImagePayload,
  runSpecialModeContinuityAudit,
  saveAndLockCharacterContinuity,
  SpecialModeBreakdownData,
  SpecialModeCapabilitiesResponse,
  SpecialModeImageModelInfo,
  SpecialModeImageModelStatusResponse,
  startVideoGeneration,
  uploadCharacterPortrait,
  VideoApiRequestError,
  waitForBackendReady,
} from '../../services/videoApi';
import { createDefaultCharacterLockState } from '../../utils/continuityEngine';

interface SpecialModeModuleProps {
  project: FilmProject;
  onUpdateProject: (updated: FilmProject) => void;
  onCreateProject: (created: FilmProject) => void;
  onNavigate: (moduleId: ModuleId) => void;
  onOpenPlatformModal: () => void;
  videoStatus?: VideoApiStatusResponse | null;
  onRefreshVideoStatus: () => Promise<void> | void;
  onRegistryRefresh: () => Promise<void> | void;
}

const DEFAULT_RATES_IDR: Record<'480p' | '720p' | '1080p', number> = {
  '480p': 370,
  '720p': 463,
  '1080p': 925,
};
const DEFAULT_USD_TO_IDR = 18500;
const SEED_PROJECT_IDS = new Set(['proj-sovereign-accord', 'proj-meridian-zero']);

const DEFAULT_IMAGE_MODELS: SpecialModeImageModelInfo[] = [
  {
    id: 'nano-banana-2.1',
    label: 'Nano Banana 2.1',
    provider: 'AI Port (aiport.id)',
    endpoint: 'https://aiport.id/v1/image/generate',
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
    provider: 'AI Port (aiport.id)',
    endpoint: 'https://aiport.id/v1/image/generate',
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
    provider: 'AI Port (aiport.id)',
    endpoint: 'https://aiport.id/v1/image/generate',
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
    provider: 'AI Port (aiport.id)',
    endpoint: 'https://aiport.id/v1/image/generate',
    requiresPaidBilling: false,
    usesAiportBalance: true,
    supportsImageSize: false,
    supportsImg2Img: false,
    requiresReferenceImage: false,
    isLiveFromApi: false,
    tierNote: 'Billed from your AI Port IDR balance (AIPORT_API_KEY).',
  },
];

function isLegacyGeminiImageModelId(value: unknown): boolean {
  return typeof value === 'string' && /^gemini-/i.test(value.trim());
}

function isValidImageModelId(value: unknown): value is SpecialModeImageModelId {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || isLegacyGeminiImageModelId(trimmed)) return false;
  return /^[a-zA-Z0-9._:/-]{2,120}$/.test(trimmed);
}

function defaultImageModelForQuality(
  _quality?: SpecialModeVideoQuality,
  models?: SpecialModeImageModelInfo[],
  preferredDefault?: string
): SpecialModeImageModelId {
  const catalog = models && models.length > 0 ? models : DEFAULT_IMAGE_MODELS;
  if (preferredDefault && isValidImageModelId(preferredDefault)) {
    const matched = catalog.find((m) => m.id === preferredDefault);
    if (matched) return matched.id;
  }
  const t2i = catalog.find((m) => !m.requiresReferenceImage);
  return t2i?.id ?? catalog[0]?.id ?? 'nano-banana-2.1';
}

interface StoryboardBannerErrorState {
  title?: string;
  message: string;
  actionRequired?: string;
  code?: string;
  httpStatus?: number;
  model?: string;
  endpoint?: string;
  rawError?: string;
  stoppedAfterShot?: string;
  skippedCount?: number;
  isQuotaOrBilling?: boolean;
}

const GENRE_OPTIONS = [
  'Cinematic Drama',
  'Action / Sci-Fi',
  'Geopolitical Thriller',
  'Sci-Fi Noir / Investigation',
  'Mystery / Suspense',
  'Historical Epic',
  'Fantasy Adventure',
  'Documentary Drama',
  'Horror / Psychological',
];

const CAMERA_BODIES = [
  'ARRI Alexa 65',
  'RED V-Raptor 8K VV',
  'Sony Venice 2',
  'Panavision Millennium DXL2',
];

const STEPS: { step: SpecialModeStep; label: string; short: string }[] = [
  { step: 1, label: 'STEP 1 — ENTER STORY', short: 'Enter Story' },
  { step: 2, label: 'STEP 2 — GENERATE FULL STORYBOARD', short: 'Full Storyboard' },
  { step: 3, label: 'STEP 3 — REVIEW & APPROVE', short: 'Review & Approve' },
  { step: 4, label: 'STEP 4 — GENERATE VIDEO', short: 'Generate Video' },
  { step: 5, label: 'STEP 5 — FINAL FILM', short: 'Final Film' },
];

function mapProjectAspectToPromptAspect(ratio: AspectRatioSpec): PromptAspectRatio {
  if (ratio === '9:16 Vertical') return '9:16 Vertical';
  if (ratio === '2.39:1 Anamorphic') return '2.39:1 Cinematic Anamorphic';
  return '16:9 Landscape';
}

function mapPromptAspectToProjectAspect(ratio: PromptAspectRatio): AspectRatioSpec {
  if (ratio === '9:16 Vertical') return '9:16 Vertical';
  if (ratio === '2.39:1 Cinematic Anamorphic') return '2.39:1 Anamorphic';
  return '16:9 UHD';
}

function mapPromptAspectToAiportAspect(ratio: PromptAspectRatio): '9:16 Vertical' | '16:9 Landscape' {
  return ratio === '9:16 Vertical' ? '9:16 Vertical' : '16:9 Landscape';
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function formatIdr(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function formatDurationClock(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatBytesMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function clampShotDuration(durationSec: number, resolution: '480p' | '720p' | '1080p'): number {
  const maxSec = resolution === '1080p' ? 10 : 15;
  const parsed = Math.round(Number(durationSec) || 6);
  return Math.max(4, Math.min(maxSec, parsed));
}

function normalizeIntExt(raw: string): SceneSpec['intExt'] {
  const upper = raw.trim().toUpperCase();
  if (upper.includes('INT') && upper.includes('EXT')) return 'INT./EXT.';
  if (upper.startsWith('EXT')) return 'EXT.';
  return 'INT.';
}

function normalizeTimeOfDay(raw: string): SceneSpec['timeOfDay'] {
  const upper = raw.trim().toUpperCase();
  if (upper.includes('BLUE')) return 'BLUE HOUR';
  if (upper.includes('DAWN')) return 'DAWN';
  if (upper.includes('DUSK') || upper.includes('SUNSET')) return 'DUSK';
  if (upper.includes('NIGHT')) return 'NIGHT';
  return 'DAY';
}

function normalizeTransition(raw: string): SceneSpec['transitionOut'] {
  const lower = raw.trim().toLowerCase();
  if (lower.includes('dissolve')) return 'Dissolve 24f';
  if (lower.includes('l-cut') || lower.includes('l cut')) return 'L-Cut';
  if (lower.includes('smash')) return 'Smash Cut';
  return 'Cut';
}

function normalizeShotSize(raw: string): StoryboardShot['shotSize'] {
  const upper = raw.trim().toUpperCase();
  if (upper === 'EWS' || upper.includes('EXTREME WIDE')) return 'EWS';
  if (upper === 'WS' || upper === 'WIDE') return 'WS';
  if (upper === 'ECU' || upper.includes('EXTREME CLOSE')) return 'ECU';
  if (upper === 'MCU' || upper.includes('MEDIUM CLOSE')) return 'MCU';
  if (upper === 'CU' || upper.includes('CLOSE')) return 'CU';
  if (upper === 'OTS' || upper.includes('OVER THE SHOULDER')) return 'OTS';
  return 'MS';
}

function normalizeCameraAngle(raw: string): StoryboardShot['cameraAngle'] {
  const lower = raw.trim().toLowerCase();
  if (lower.includes('low')) return 'Low Angle';
  if (lower.includes('high')) return 'High Angle';
  if (lower.includes('dutch')) return 'Dutch 8°';
  if (lower.includes('overhead') || lower.includes('bird') || lower.includes('top')) return 'Overhead';
  return 'Eye Level';
}

function normalizeAct(raw: string, fallbackIndex: number): StoryBeat['act'] {
  const lower = raw.trim().toLowerCase();
  if (lower.includes('iii') || lower.includes('3')) return 'Act III';
  if (lower.includes('ii') || lower.includes('2')) return 'Act II';
  if (lower.includes('i') || lower.includes('1')) return 'Act I';
  if (fallbackIndex === 0) return 'Act I';
  if (fallbackIndex === 1) return 'Act II';
  return 'Act III';
}

function getSpecialModeState(project: FilmProject): SpecialModeState {
  const existing = project.specialMode;
  return {
    activeStep: existing?.activeStep ?? 1,
    storyText: existing?.storyText ?? '',
    targetRuntimeSec: existing?.targetRuntimeSec ?? 36,
    aspectRatio: existing?.aspectRatio ?? mapProjectAspectToPromptAspect(project.aspectRatio),
    resolution: existing?.resolution ?? '720p',
    videoQuality: existing?.videoQuality ?? 'standard',
    storyboardImageModel: isValidImageModelId(existing?.storyboardImageModel)
      ? existing.storyboardImageModel
      : undefined,
    defaultShotDurationSec: existing?.defaultShotDurationSec ?? 6,
    soundEnabled: existing?.soundEnabled ?? true,
    characterRefs: Array.isArray(existing?.characterRefs) ? existing.characterRefs : [],
    storyboardGeneratedAt: existing?.storyboardGeneratedAt,
    storyboardCompleted: Boolean(existing?.storyboardCompleted),
    storyboardApproved: Boolean(existing?.storyboardApproved),
    storyboardApprovedAt: existing?.storyboardApprovedAt,
    continuityFindings: Array.isArray(existing?.continuityFindings) ? existing.continuityFindings : [],
    continuityHealthPercent: existing?.continuityHealthPercent,
    continuityCheckedAt: existing?.continuityCheckedAt,
    continuitySource: existing?.continuitySource,
    continuityWarning: existing?.continuityWarning,
    batchMode: existing?.batchMode ?? 'all',
    selectedSceneIds: Array.isArray(existing?.selectedSceneIds) ? existing.selectedSceneIds : [],
    shotJobIds: existing?.shotJobIds ? { ...existing.shotJobIds } : {},
    shotClipIds: existing?.shotClipIds ? { ...existing.shotClipIds } : {},
    shotErrors: existing?.shotErrors ? { ...existing.shotErrors } : {},
    shotCreditsIdr: existing?.shotCreditsIdr ? { ...existing.shotCreditsIdr } : {},
    lastAssembledClipKey: existing?.lastAssembledClipKey,
    finalFilm: existing?.finalFilm ?? null,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function extractErrorDetails(err: unknown): {
  message: string;
  actionRequired?: string;
  code?: string;
  status?: number;
  rawError?: string;
  model?: string;
  endpoint?: string;
} {
  if (err instanceof VideoApiRequestError) {
    const upstreamReq = err.info.diagnostics?.upstreamRequest as
      | Record<string, unknown>
      | undefined;
    const endpoint =
      upstreamReq && typeof upstreamReq.endpoint === 'string'
        ? upstreamReq.endpoint
        : undefined;
    return {
      message: err.info.message || err.message,
      actionRequired: err.info.actionRequired,
      code: err.info.code,
      status: err.info.httpStatus ?? err.status,
      rawError: err.info.rawError,
      model: err.info.diagnostics?.model,
      endpoint,
    };
  }
  if (err instanceof Error) {
    return { message: err.message };
  }
  return { message: String(err || 'Unexpected error occurred.') };
}

function isBalanceOrQuotaImageError(
  code?: string,
  status?: number,
  message?: string,
  rawError?: string
): boolean {
  if (
    status === 402 ||
    status === 429 ||
    code === 'INSUFFICIENT_BALANCE' ||
    code === 'PROVIDER_RATE_LIMIT' ||
    code === 'AIPORT_RATE_LIMIT' ||
    code === 'SPEND_CAP_REACHED' ||
    code === 'GEMINI_IMAGE_QUOTA_EXCEEDED'
  ) {
    return true;
  }
  const combined = `${message || ''} ${rawError || ''}`;
  return /insufficient balance|insufficient_balance|saldo|quota|spend cap|billing|rate limit|too many requests/i.test(
    combined
  );
}

function isFatalStoryboardImageError(
  code?: string,
  status?: number,
  message?: string,
  rawError?: string
): boolean {
  return (
    isBalanceOrQuotaImageError(code, status, message, rawError) ||
    status === 401 ||
    status === 403 ||
    code === 'MISSING_AIPORT_API_KEY' ||
    code === 'AIPORT_AUTH_ERROR' ||
    code === 'PROVIDER_AUTH_ERROR' ||
    code === 'AIPORT_MODALITY_NOT_ALLOWED' ||
    code === 'INVALID_IMAGE_MODEL' ||
    code === 'MISSING_REFERENCE_IMAGES'
  );
}

function isFatalAiportBatchError(code?: string, status?: number, message?: string): boolean {
  const lower = (message || '').toLowerCase();
  return (
    status === 401 ||
    status === 402 ||
    status === 403 ||
    code === 'MISSING_AIPORT_API_KEY' ||
    code === 'INSUFFICIENT_BALANCE' ||
    code === 'AIPORT_AUTH_ERROR' ||
    lower.includes('insufficient balance') ||
    lower.includes('unauthorized') ||
    lower.includes('invalid api key')
  );
}

function buildStoryboardImagePrompt(
  shot: StoryboardShot,
  scene: SceneSpec,
  sceneCharacters: CharacterProfile[],
  filmTitle: string,
  genre: string
): string {
  const castBlock =
    sceneCharacters.length > 0
      ? sceneCharacters
          .map(
            (c) =>
              `${c.name} (${c.ageAndBuild}; face: ${c.visualLockPrompt}; hair: ${c.hairAndMakeupLock}; wardrobe: ${c.wardrobeLock}${
                c.keyProps.length > 0 ? `; props: ${c.keyProps.join(', ')}` : ''
              })`
          )
          .join(' | ')
      : 'No foreground named characters.';

  return [
    `Film: "${filmTitle}" (${genre}).`,
    `Scene ${scene.sceneNumber}: ${scene.slugline} — ${scene.intExt} ${scene.location}, ${scene.timeOfDay}.`,
    `Shot ${shot.shotCode}: ${shot.shotSize}, ${shot.cameraAngle}, ${shot.lensMm} lens on ${scene.cameraBody}.`,
    `Composition & setting: ${shot.compositionSubject}.`,
    shot.characterPositions ? `Character screen positions & blocking: ${shot.characterPositions}.` : '',
    shot.physicalAction ? `Exact moment of physical action: ${shot.physicalAction}.` : '',
    shot.framingNotes ? `Framing notes: ${shot.framingNotes}.` : '',
    `Characters present (ONLY these characters): ${castBlock}`,
    `Lighting & atmosphere: ${scene.lightingKey}; ${scene.atmosphere}; color grade: ${scene.colorLut}.`,
    scene.propsRequired.length > 0 ? `Key scene props: ${scene.propsRequired.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function buildVideoAnimationPrompt(
  shot: StoryboardShot,
  scene: SceneSpec,
  sceneCharacters: CharacterProfile[],
  aspectRatio: PromptAspectRatio
): string {
  const castLine =
    sceneCharacters.length > 0
      ? sceneCharacters
          .map(
            (c) =>
              `${c.name} wearing ${c.wardrobeLock} (${c.hairAndMakeupLock}, consistent face identity)`
          )
          .join('; ')
      : '';

  const baseMotion = (shot.videoPrompt || '').trim() || `${shot.physicalAction || shot.compositionSubject}`;

  return [
    baseMotion,
    `Shot framing: ${shot.shotSize}, ${shot.cameraAngle}, ${shot.lensMm}, camera motion: ${shot.cameraVector || scene.cameraMovement}.`,
    shot.characterPositions ? `Blocking continuity: ${shot.characterPositions}.` : '',
    castLine ? `Locked scene cast ONLY: ${castLine}.` : '',
    `Setting & lighting: ${scene.slugline}, ${scene.lightingKey}, ${scene.atmosphere}.`,
    aspectRatio === '2.39:1 Cinematic Anamorphic'
      ? 'Theatrical 2.39:1 anamorphic widescreen optical feel, realistic film grain, natural physics, preserve exact opening storyboard frame composition and character identities.'
      : 'Live-action photorealistic cinematography, natural physics, preserve exact opening storyboard frame composition and character identities.',
  ]
    .filter(Boolean)
    .join(' ');
}

function convertBreakdownToProject(params: {
  baseProject: FilmProject;
  createNew: boolean;
  title: string;
  genre: string;
  cameraBody: string;
  breakdown: SpecialModeBreakdownData;
  smState: SpecialModeState;
}): { nextProject: FilmProject; newCharacters: CharacterProfile[] } {
  const { baseProject, createNew, title, genre, cameraBody, breakdown, smState } = params;
  const now = Date.now();
  const projectId = createNew ? `proj-sm-${now}` : baseProject.id;
  const usedPortraitUrls = new Set<string>();

  // 1. Build auto-locked Character Bible records
  const characters: CharacterProfile[] = (breakdown.characters || []).map((ch, idx) => {
    const cleanName = String(ch.name || `Character ${idx + 1}`).trim();
    const norm = normalizeName(cleanName);

    // Match an uploaded character reference exclusively (never share a portrait URL across two characters)
    const matchedRef = smState.characterRefs.find((ref) => {
      if (!ref.portraitUrl || usedPortraitUrls.has(ref.portraitUrl)) return false;
      const refNorm = normalizeName(ref.characterName);
      if (!refNorm) return false;
      return refNorm === norm || norm.includes(refNorm) || refNorm.includes(norm);
    });

    if (matchedRef) {
      usedPortraitUrls.add(matchedRef.portraitUrl);
    }

    const existingSameChar = !createNew
      ? baseProject.characters.find((ec) => normalizeName(ec.name) === norm)
      : undefined;

    const existingPortrait =
      !matchedRef &&
      existingSameChar?.portraitUrl &&
      !usedPortraitUrls.has(existingSameChar.portraitUrl)
        ? existingSameChar.portraitUrl
        : undefined;

    if (existingPortrait) {
      usedPortraitUrls.add(existingPortrait);
    }

    const slug = norm.replace(/\s+/g, '-').slice(0, 24) || `char-${idx + 1}`;
    return {
      id: existingSameChar?.id ?? `char-sm-${now}-${idx + 1}-${slug}`,
      name: cleanName,
      role: String(ch.role || 'Supporting Cast').trim(),
      ageAndBuild: String(ch.ageAndBuild || 'Adult, consistent proportions').trim(),
      ...(matchedRef?.portraitUrl
        ? { portraitUrl: matchedRef.portraitUrl }
        : existingPortrait
        ? { portraitUrl: existingPortrait }
        : {}),
      visualLockPrompt: String(ch.visualLockPrompt || '').trim(),
      hairAndMakeupLock: String(ch.hairAndMakeupLock || '').trim(),
      wardrobeLock: String(ch.wardrobeLock || '').trim(),
      vocalCadence: String(ch.vocalCadence || 'Measured cinematic delivery').trim(),
      psychologicalArc: String(ch.psychologicalArc || '').trim(),
      keyProps: Array.isArray(ch.keyProps)
        ? ch.keyProps.map((p) => String(p || '').trim()).filter(Boolean)
        : [],
      continuityLock: createDefaultCharacterLockState(),
    };
  });

  const findCharacterIdByName = (name: string): string | null => {
    const norm = normalizeName(name);
    if (!norm) return null;
    const exact = characters.find((c) => normalizeName(c.name) === norm);
    if (exact) return exact.id;
    const partial = characters.find((c) => {
      const cn = normalizeName(c.name);
      return cn.includes(norm) || norm.includes(cn);
    });
    return partial?.id ?? null;
  };

  // 2. Build sequential SceneSpec records
  const sceneIdByNumber = new Map<string, string>();
  const rawScenes = Array.isArray(breakdown.scenes) ? breakdown.scenes : [];
  const scenes: SceneSpec[] = rawScenes.map((sc, idx) => {
    const sceneNumber = String(idx + 1).padStart(2, '0');
    const rawNumKey = String(sc.sceneNumber || sceneNumber).trim();
    const id = `sc-sm-${now}-${sceneNumber}`;
    sceneIdByNumber.set(sceneNumber, id);
    sceneIdByNumber.set(rawNumKey, id);
    sceneIdByNumber.set(String(Number(rawNumKey) || idx + 1), id);

    const intExt = normalizeIntExt(String(sc.intExt || 'INT.'));
    const location = String(sc.location || 'Primary Set').trim();
    const timeOfDay = normalizeTimeOfDay(String(sc.timeOfDay || 'DAY'));
    const slugline =
      String(sc.slugline || '').trim() || `${intExt} ${location.toUpperCase()} - ${timeOfDay}`;

    const sceneCharIds = Array.from(
      new Set(
        (Array.isArray(sc.characterNames) ? sc.characterNames : [])
          .map((n) => findCharacterIdByName(String(n || '')))
          .filter((cid): cid is string => Boolean(cid))
      )
    );

    const combinedSynopsis = [
      String(sc.synopsis || '').trim(),
      sc.dramaticAction &&
      String(sc.dramaticAction).trim() &&
      !String(sc.synopsis || '')
        .toLowerCase()
        .includes(String(sc.dramaticAction).trim().slice(0, 32).toLowerCase())
        ? String(sc.dramaticAction).trim()
        : '',
    ]
      .filter(Boolean)
      .join(' ');

    return {
      id,
      sceneNumber,
      slugline,
      intExt,
      location,
      timeOfDay,
      synopsis: combinedSynopsis || location,
      cameraBody: String(sc.cameraBody || cameraBody).trim() || cameraBody,
      lensMm: String(sc.lensMm || '35mm').trim(),
      cameraMovement: String(sc.cameraMovement || 'Measured Dolly').trim(),
      lightingKey: String(sc.lightingKey || 'Motivated cinematic key light').trim(),
      colorLut: String(sc.colorLut || 'UIPM Theatrical Neutral 2383').trim(),
      atmosphere: String(sc.atmosphere || 'Natural cinematic depth').trim(),
      durationSec: Math.max(4, Math.round(Number(sc.durationSec) || smState.defaultShotDurationSec)),
      transitionOut: normalizeTransition(String(sc.transitionOut || 'Cut')),
      characterIds: sceneCharIds,
      propsRequired: Array.isArray(sc.propsRequired)
        ? sc.propsRequired.map((p) => String(p || '').trim()).filter(Boolean)
        : [],
    };
  });

  // 3. Build sequential StoryboardShot records
  const rawShots = Array.isArray(breakdown.shots) ? breakdown.shots : [];
  const shotCountByScene = new Map<string, number>();
  const storyboards: StoryboardShot[] = rawShots.map((sh, idx) => {
    const rawNum = String(sh.sceneNumber || '01').trim();
    const padded = rawNum.padStart(2, '0');
    const sceneId =
      sceneIdByNumber.get(rawNum) ??
      sceneIdByNumber.get(padded) ??
      sceneIdByNumber.get(String(Number(rawNum) || 1)) ??
      scenes[0]?.id ??
      `sc-sm-${now}-01`;

    const parentScene = scenes.find((s) => s.id === sceneId) ?? scenes[0];
    const seqInScene = (shotCountByScene.get(sceneId) ?? 0) + 1;
    shotCountByScene.set(sceneId, seqInScene);
    const letter = String.fromCharCode(64 + ((seqInScene - 1) % 26) + 1);
    const fallbackCode = `${parentScene?.sceneNumber ?? '01'}${letter}`;
    const shotCode = String(sh.shotCode || fallbackCode)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '') || fallbackCode;

    // Also ensure any shot-named character exists in parent scene cast
    if (parentScene && Array.isArray(sh.characterNames)) {
      for (const cname of sh.characterNames) {
        const cid = findCharacterIdByName(String(cname || ''));
        if (cid && !parentScene.characterIds.includes(cid)) {
          parentScene.characterIds.push(cid);
        }
      }
    }

    return {
      id: `sb-sm-${now}-${idx + 1}-${shotCode}`,
      sceneId,
      shotCode,
      shotSize: normalizeShotSize(String(sh.shotSize || 'MS')),
      cameraAngle: normalizeCameraAngle(String(sh.cameraAngle || 'Eye Level')),
      lensMm: String(sh.lensMm || parentScene?.lensMm || '35mm').trim(),
      durationSec: clampShotDuration(Number(sh.durationSec) || smState.defaultShotDurationSec, smState.resolution),
      compositionSubject: String(sh.compositionSubject || parentScene?.synopsis || '').trim(),
      cameraVector: String(sh.cameraMovement || parentScene?.cameraMovement || 'Static locked tripod').trim(),
      framingNotes: String(sh.framingNotes || '').trim(),
      characterPositions: String(sh.characterPositions || '').trim(),
      physicalAction: String(sh.physicalAction || '').trim(),
      videoPrompt: String(sh.videoPrompt || sh.physicalAction || sh.compositionSubject || '').trim(),
      approvalStatus: 'pending',
    };
  });

  // Sort shots strictly by parent scene order, then original order
  const sceneOrderIndex = new Map(scenes.map((s, i) => [s.id, i]));
  storyboards.sort((a, b) => {
    const sa = sceneOrderIndex.get(a.sceneId) ?? 999;
    const sb = sceneOrderIndex.get(b.sceneId) ?? 999;
    if (sa !== sb) return sa - sb;
    return a.shotCode.localeCompare(b.shotCode, undefined, { numeric: true });
  });

  // Recalculate each scene duration from its actual shots
  for (const sc of scenes) {
    const scShots = storyboards.filter((sh) => sh.sceneId === sc.id);
    if (scShots.length > 0) {
      sc.durationSec = scShots.reduce((sum, sh) => sum + sh.durationSec, 0);
    }
  }

  // 4. Three-Act Story Beats
  const rawBeats = Array.isArray(breakdown.threeActStructure) ? breakdown.threeActStructure : [];
  const totalSec = storyboards.reduce((sum, s) => sum + s.durationSec, 0);
  const storyBeats: StoryBeat[] = rawBeats.map((b, idx) => {
    const linkedIds = Array.from(
      new Set(
        (Array.isArray(b.linkedSceneNumbers) ? b.linkedSceneNumbers : [])
          .map((n) => {
            const s = String(n || '').trim();
            return sceneIdByNumber.get(s) ?? sceneIdByNumber.get(s.padStart(2, '0'));
          })
          .filter((sid): sid is string => Boolean(sid))
      )
    );
    return {
      id: `beat-sm-${now}-${idx + 1}`,
      act: normalizeAct(String(b.act || ''), idx),
      title: String(b.title || `Beat ${idx + 1}`).trim(),
      beatType: String(b.beatType || 'Narrative Beat').trim(),
      summary: String(b.summary || '').trim(),
      emotionalTone: String(b.emotionalTone || 'Cinematic').trim(),
      targetMinutes: Math.max(0.1, Number(((totalSec / Math.max(1, rawBeats.length)) / 60).toFixed(1))),
      linkedSceneIds: linkedIds,
    };
  });

  // 5. Continuity Locks per scene
  const continuityLocks: ContinuityLock[] = scenes.map((sc, idx) => {
    const rawSc = rawScenes[idx];
    return {
      id: `cont-sm-${now}-${sc.sceneNumber}`,
      sceneId: sc.id,
      wardrobeVerified: true,
      propsVerified: sc.propsRequired.length > 0,
      lightingKelvin: String(rawSc?.lightingKelvin || (sc.timeOfDay === 'NIGHT' ? '3600K' : '5600K')).trim(),
      weatherState: String(rawSc?.weatherState || sc.atmosphere || 'Consistent').trim(),
      supervisorNote: `Auto-structured from Special Mode story breakdown (${sc.transitionOut} out).`,
      status: 'Review',
    };
  });

  // 6. Action Choreography beats derived from shots
  let cursorSec = 0;
  const choreography: ChoreographyBeat[] = storyboards.map((sh, idx) => {
    const startTc = formatDurationClock(cursorSec);
    cursorSec += sh.durationSec;
    const endTc = formatDurationClock(cursorSec);
    return {
      id: `chr-sm-${now}-${idx + 1}`,
      sceneId: sh.sceneId,
      timecodeStart: startTc,
      timecodeEnd: endTc,
      subject: `Shot ${sh.shotCode}`,
      physicalAction: sh.physicalAction || sh.compositionSubject,
      cameraCounterMove: sh.cameraVector,
      intensity: 'Measured',
      safetyAndVfxNote: sh.characterPositions || 'Maintain screen direction and locked blocking.',
      stageOrigin: { x: 25 + ((idx * 11) % 35), y: 50 },
      stageTarget: { x: 55 + ((idx * 9) % 30), y: 45 },
    };
  });

  const targetRuntimeMin = Math.max(1, Math.round(totalSec / 60));

  const nextSpecialMode: SpecialModeState = {
    ...smState,
    activeStep: 2,
    storyboardGeneratedAt: new Date().toISOString(),
    storyboardCompleted: false,
    storyboardApproved: false,
    storyboardApprovedAt: undefined,
    continuityFindings: [],
    continuityHealthPercent: undefined,
    continuityCheckedAt: undefined,
    continuitySource: undefined,
    continuityWarning: undefined,
    selectedSceneIds: scenes.map((s) => s.id),
    shotJobIds: {},
    shotClipIds: {},
    shotErrors: {},
    shotCreditsIdr: {},
    lastAssembledClipKey: undefined,
    finalFilm: null,
  };

  const nextProject: FilmProject = {
    id: projectId,
    title,
    genre,
    director: createNew ? 'UIPM Studio Director' : baseProject.director || 'UIPM Studio Director',
    producer: createNew ? 'UIPM Film Division' : baseProject.producer || 'UIPM Film Division',
    aspectRatio: mapPromptAspectToProjectAspect(smState.aspectRatio),
    frameRate: '24fps',
    targetRuntimeMin,
    videoProvider: 'aiport',
    videoEngine: 'AIport MiniMax H3 Multimodal',
    heroStillUrl: createNew ? '' : baseProject.heroStillUrl,
    logline: String(breakdown.logline || '').trim() || `${title} — cinematic production.`,
    synopsis: String(breakdown.synopsis || '').trim(),
    directorialThesis: String(breakdown.directorialThesis || '').trim(),
    storyBeats,
    characters,
    scenes,
    storyboards,
    dialogue: createNew ? [] : baseProject.dialogue,
    choreography,
    continuityLocks,
    queuedPrompts: [
      {
        id: `q-sm-${now}`,
        createdAt: new Date().toISOString(),
        projectId,
        sceneId: scenes[0]?.id ?? '',
        shotId: storyboards[0]?.id ?? '',
        shotCode: storyboards[0]?.shotCode ?? '01A',
        engine: 'AIport MiniMax H3 Multimodal',
        aspectRatio: smState.aspectRatio,
        durationSec: storyboards[0]?.durationSec ?? smState.defaultShotDurationSec,
        targetFilmDurationSec: totalSec,
        totalShots: storyboards.length,
        productionMode: 'Full Film Production',
        masterPrompt: storyboards[0]?.videoPrompt || breakdown.synopsis || title,
        negativePrompt: 'inconsistent face, wardrobe drift, text overlay, watermark, distorted hands',
        estimatedCredits: Math.round(totalSec * DEFAULT_RATES_IDR[smState.resolution]),
        cloudDestinationUri: `local://uipm-renders/${projectId}`,
        dispatchState: 'Draft Saved',
      },
    ],
    referencePlates: createNew ? [] : baseProject.referencePlates,
    specialMode: nextSpecialMode,
  };

  return { nextProject, newCharacters: characters };
}

export const SpecialModeModule: React.FC<SpecialModeModuleProps> = ({
  project,
  onUpdateProject,
  onCreateProject,
  onNavigate,
  onOpenPlatformModal,
  videoStatus,
  onRefreshVideoStatus,
  onRegistryRefresh,
}) => {
  const projectRef = useRef<FilmProject>(project);
  projectRef.current = project;

  const sm = useMemo(() => getSpecialModeState(project), [project]);

  // Step 1 local form state synced cleanly per project switch
  const [titleInput, setTitleInput] = useState(
    SEED_PROJECT_IDS.has(project.id) && !project.specialMode?.storyText ? '' : project.title
  );
  const [genreInput, setGenreInput] = useState(project.genre || 'Cinematic Drama');
  const [storyInput, setStoryInput] = useState(sm.storyText);
  const [targetRuntimeSec, setTargetRuntimeSec] = useState(sm.targetRuntimeSec);
  const [aspectRatio, setAspectRatio] = useState<PromptAspectRatio>(sm.aspectRatio);
  const [resolution, setResolution] = useState<'480p' | '720p' | '1080p'>(sm.resolution);
  const [videoQuality, setVideoQuality] = useState<SpecialModeVideoQuality>(sm.videoQuality);
  const [storyboardImageModel, setStoryboardImageModel] = useState<SpecialModeImageModelId>(
    sm.storyboardImageModel ?? defaultImageModelForQuality(sm.videoQuality)
  );
  const [defaultShotDurationSec, setDefaultShotDurationSec] = useState(sm.defaultShotDurationSec);
  const [cameraBody, setCameraBody] = useState(
    project.scenes[0]?.cameraBody || 'ARRI Alexa 65'
  );
  const [soundEnabled, setSoundEnabled] = useState(sm.soundEnabled);
  const [projectTargetMode, setProjectTargetMode] = useState<'new' | 'update'>(
    SEED_PROJECT_IDS.has(project.id) ? 'new' : 'update'
  );
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Sync form controls when switching active project
  const lastSyncedProjectIdRef = useRef(project.id);
  useEffect(() => {
    if (lastSyncedProjectIdRef.current !== project.id) {
      lastSyncedProjectIdRef.current = project.id;
      const nextSm = getSpecialModeState(project);
      setTitleInput(
        SEED_PROJECT_IDS.has(project.id) && !project.specialMode?.storyText ? '' : project.title
      );
      setGenreInput(project.genre || 'Cinematic Drama');
      setStoryInput(nextSm.storyText);
      setTargetRuntimeSec(nextSm.targetRuntimeSec);
      setAspectRatio(nextSm.aspectRatio);
      setResolution(nextSm.resolution);
      setVideoQuality(nextSm.videoQuality);
      setStoryboardImageModel(
        nextSm.storyboardImageModel ?? defaultImageModelForQuality(nextSm.videoQuality)
      );
      setDefaultShotDurationSec(nextSm.defaultShotDurationSec);
      setCameraBody(project.scenes[0]?.cameraBody || 'ARRI Alexa 65');
      setSoundEnabled(nextSm.soundEnabled);
      setProjectTargetMode(SEED_PROJECT_IDS.has(project.id) ? 'new' : 'update');
      setBreakdownError(null);
      setStoryboardBannerError(null);
      setImageModelStatus(null);
      setImageModelCheckError(null);
      setShowRawImageError(false);
      setBatchBannerError(null);
      setAssemblyError(null);
    }
  }, [project]);

  // Backend readiness state & capabilities (non-billable)
  const [backendReadiness, setBackendReadiness] = useState<'checking' | 'warming' | 'ready' | 'error'>('checking');
  const [backendStatusNote, setBackendStatusNote] = useState<string>('Checking backend server...');
  const [capabilities, setCapabilities] = useState<SpecialModeCapabilitiesResponse | null>(null);
  const [serverClips, setServerClips] = useState<RenderedVideoClip[]>([]);
  const [serverFilms, setServerFilms] = useState<AssembledFilm[]>([]);
  const [serverJobs, setServerJobs] = useState<VideoGenerationJob[]>([]);
  const [isSyncingMedia, setIsSyncingMedia] = useState(false);

  // Upload state for character reference images
  const [uploadingRef, setUploadingRef] = useState(false);
  const [refUploadError, setRefUploadError] = useState<string | null>(null);
  const refFileInputRef = useRef<HTMLInputElement | null>(null);

  // Step 2: Breakdown & Storyboard image generation state
  const [isGeneratingBreakdown, setIsGeneratingBreakdown] = useState(false);
  const [breakdownProgressMessage, setBreakdownProgressMessage] = useState<string>('');
  const [isGeneratingImages, setIsGeneratingImages] = useState(false);
  const [activeImageShotCode, setActiveImageShotCode] = useState<string | null>(null);
  const [retryingShotId, setRetryingShotId] = useState<string | null>(null);
  const [breakdownError, setBreakdownError] = useState<{
    message: string;
    actionRequired?: string;
  } | null>(null);
  const [storyboardBannerError, setStoryboardBannerError] =
    useState<StoryboardBannerErrorState | null>(null);
  const [showRawImageError, setShowRawImageError] = useState(false);
  const [imageModelStatus, setImageModelStatus] =
    useState<SpecialModeImageModelStatusResponse | null>(null);
  const [isCheckingImageModel, setIsCheckingImageModel] = useState(false);
  const [isRefreshingImageModels, setIsRefreshingImageModels] = useState(false);
  const [imageModelCheckError, setImageModelCheckError] = useState<string | null>(null);
  const [showStructureDrawer, setShowStructureDrawer] = useState(false);
  const lastVerifiedAssetsKeyRef = useRef<string>('');

  // Step 3: Continuity audit state
  const [isRunningAudit, setIsRunningAudit] = useState(false);
  const [auditFilter, setAuditFilter] = useState<'all' | 'Conflict' | 'Review' | 'Verified'>('all');
  const [editingPromptShotId, setEditingPromptShotId] = useState<string | null>(null);

  // Step 4: Sequential video batch queue state
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchPaused, setBatchPaused] = useState(false);
  const [activeVideoShotId, setActiveVideoShotId] = useState<string | null>(null);
  const [activeVideoPhase, setActiveVideoPhase] = useState<string>('');
  const [batchBannerError, setBatchBannerError] = useState<{
    message: string;
    actionRequired?: string;
  } | null>(null);
  const [batchSuccessNote, setBatchSuccessNote] = useState<string | null>(null);

  // Step 5: Film assembly state
  const [isAssembling, setIsAssembling] = useState(false);
  const [assemblyError, setAssemblyError] = useState<string | null>(null);

  // Abort & dedupe refs for safe async control
  const mountedRef = useRef(true);
  const storyBreakdownInFlightRef = useRef(false);
  const storyboardAbortRef = useRef(false);
  const videoAbortRef = useRef(false);
  const autoAuditTriggeredForRef = useRef<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      storyboardAbortRef.current = true;
      videoAbortRef.current = true;
    };
  }, []);

  const commitProject = useCallback(
    (nextProject: FilmProject) => {
      projectRef.current = nextProject;
      onUpdateProject(nextProject);
    },
    [onUpdateProject]
  );

  const patchSpecialMode = useCallback(
    (patch: Partial<SpecialModeState>) => {
      const curr = projectRef.current;
      const currSm = getSpecialModeState(curr);
      commitProject({
        ...curr,
        specialMode: {
          ...currSm,
          ...patch,
        },
      });
    },
    [commitProject]
  );

  const setActiveStep = useCallback(
    (step: SpecialModeStep) => {
      patchSpecialMode({ activeStep: step });
    },
    [patchSpecialMode]
  );

  // Probe GET /api/health until ready, then load non-billable capabilities
  const checkServerReadiness = useCallback(async (signal?: AbortSignal) => {
    setBackendReadiness('checking');
    setBackendStatusNote('Connecting to backend server...');
    try {
      await waitForBackendReady({
        maxAttempts: 12,
        initialDelayMs: 1000,
        maxDelayMs: 3000,
        signal,
        onAttempt: (attempt, total) => {
          if (!mountedRef.current) return;
          setBackendReadiness('warming');
          setBackendStatusNote(
            `Backend server is starting up — waiting for ready signal (${attempt}/${total})...`
          );
        },
      });
      if (!mountedRef.current || signal?.aborted) return;
      setBackendReadiness('ready');
      setBackendStatusNote('');
      try {
        const cap = await fetchSpecialModeCapabilities();
        if (mountedRef.current && !signal?.aborted) {
          setCapabilities(cap);
        }
      } catch {
        // Fallback to default pricing/model display constants
      }
    } catch (err) {
      if (!mountedRef.current || signal?.aborted) return;
      setBackendReadiness('error');
      setBackendStatusNote(
        extractErrorDetails(err).message || 'Backend server is still starting. Click retry.'
      );
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void checkServerReadiness(controller.signal);
    return () => {
      controller.abort();
    };
  }, [checkServerReadiness]);

  // Sync existing jobs & clips for current project (non-billable local/status check)
  const syncProjectMediaAndJobs = useCallback(
    async (syncUpstream = false): Promise<{
      jobs: VideoGenerationJob[];
      clips: RenderedVideoClip[];
      films: AssembledFilm[];
    }> => {
      const curr = projectRef.current;
      setIsSyncingMedia(true);
      try {
        const [jobs, media] = await Promise.all([
          fetchVideoJobs(curr.id, syncUpstream),
          fetchProjectMedia(curr.id),
        ]);
        if (!mountedRef.current) return { jobs, clips: media.clips, films: media.films };

        setServerJobs(jobs);
        setServerClips(media.clips);
        setServerFilms(media.films);

        // Hydrate any completed clips / active job IDs into project.specialMode
        const currLatest = projectRef.current;
        if (currLatest.id === curr.id && currLatest.storyboards.length > 0) {
          const currSm = getSpecialModeState(currLatest);
          const nextClipIds = { ...currSm.shotClipIds };
          const nextJobIds = { ...currSm.shotJobIds };
          const nextCredits = { ...currSm.shotCreditsIdr };
          const nextErrors = { ...currSm.shotErrors };
          let changed = false;

          for (const shot of currLatest.storyboards) {
            const matchingClips = media.clips.filter(
              (c) => c.sceneId === shot.sceneId && c.shotCode.toUpperCase() === shot.shotCode.toUpperCase()
            );
            const latestClip = matchingClips.sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            )[0];
            if (latestClip && nextClipIds[shot.id] !== latestClip.id) {
              nextClipIds[shot.id] = latestClip.id;
              if (typeof latestClip.creditsUsedIdr === 'number') {
                nextCredits[shot.id] = latestClip.creditsUsedIdr;
              }
              delete nextErrors[shot.id];
              changed = true;
            }

            const matchingJobs = jobs.filter(
              (j) => j.sceneId === shot.sceneId && j.shotCode.toUpperCase() === shot.shotCode.toUpperCase()
            );
            const latestJob = matchingJobs.sort(
              (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
            )[0];
            if (latestJob) {
              if (nextJobIds[shot.id] !== latestJob.id) {
                nextJobIds[shot.id] = latestJob.id;
                changed = true;
              }
              if (
                latestJob.status === 'completed' &&
                typeof latestJob.creditsUsedIdr === 'number' &&
                nextCredits[shot.id] !== latestJob.creditsUsedIdr
              ) {
                nextCredits[shot.id] = latestJob.creditsUsedIdr;
                changed = true;
              }
            }
          }

          const latestFilm = media.films
            .slice()
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
          const updatedFilm =
            currSm.finalFilm && media.films.some((f) => f.id === currSm.finalFilm?.id)
              ? currSm.finalFilm
              : latestFilm ?? currSm.finalFilm ?? null;

          if (updatedFilm?.id !== currSm.finalFilm?.id) {
            changed = true;
          }

          if (changed) {
            commitProject({
              ...currLatest,
              specialMode: {
                ...currSm,
                shotClipIds: nextClipIds,
                shotJobIds: nextJobIds,
                shotCreditsIdr: nextCredits,
                shotErrors: nextErrors,
                finalFilm: updatedFilm,
              },
            });
          }
        }

        return { jobs, clips: media.clips, films: media.films };
      } catch {
        return { jobs: [], clips: [], films: [] };
      } finally {
        if (mountedRef.current) setIsSyncingMedia(false);
      }
    },
    [commitProject]
  );

  useEffect(() => {
    if (sm.activeStep === 4 || sm.activeStep === 5) {
      void syncProjectMediaAndJobs(false);
    }
  }, [project.id, sm.activeStep, syncProjectMediaAndJobs]);

  // Derived rates & metrics
  const ratesIdr = capabilities?.aiportRatesPerSecIdr ?? DEFAULT_RATES_IDR;
  const usdToIdr = capabilities?.aiportUsdToIdr ?? DEFAULT_USD_TO_IDR;
  const maxShotSecForRes = resolution === '1080p' ? 10 : 15;
  const effectiveDefaultShotSec = Math.max(4, Math.min(maxShotSecForRes, defaultShotDurationSec));
  const estimatedStep1Shots = Math.max(
    2,
    Math.min(36, Math.round(targetRuntimeSec / effectiveDefaultShotSec))
  );
  const estimatedStep1CostIdr = targetRuntimeSec * ratesIdr[resolution];
  const estimatedStep1CostUsd = estimatedStep1CostIdr / usdToIdr;

  const availableImageModels = useMemo(() => {
    const live = capabilities?.supportedImageModels?.filter((m) => isValidImageModelId(m.id));
    return live && live.length > 0 ? live : DEFAULT_IMAGE_MODELS;
  }, [capabilities?.supportedImageModels]);

  const effectiveAiportBalanceIdr = useMemo(() => {
    if (typeof capabilities?.aiportBalanceIdr === 'number') {
      return capabilities.aiportBalanceIdr;
    }
    if (typeof videoStatus?.minimax?.balanceIdr === 'number') {
      return videoStatus.minimax.balanceIdr;
    }
    return null;
  }, [capabilities?.aiportBalanceIdr, videoStatus?.minimax?.balanceIdr]);

  // Auto-migrate any saved legacy Gemini model ID or unavailable ID once AI Port catalog loads
  useEffect(() => {
    if (availableImageModels.length === 0) return;
    const isSelectedInCatalog =
      isValidImageModelId(storyboardImageModel) &&
      availableImageModels.some((m) => m.id === storyboardImageModel);
    if (!isSelectedInCatalog) {
      const migrated = defaultImageModelForQuality(
        videoQuality,
        availableImageModels,
        capabilities?.models?.defaultStoryboardImage
      );
      setStoryboardImageModel(migrated);
      const rawStored = projectRef.current.specialMode?.storyboardImageModel;
      if (rawStored && (isLegacyGeminiImageModelId(rawStored) || !availableImageModels.some((m) => m.id === rawStored))) {
        patchSpecialMode({ storyboardImageModel: migrated });
      }
    }
  }, [
    availableImageModels,
    capabilities?.models?.defaultStoryboardImage,
    patchSpecialMode,
    storyboardImageModel,
    videoQuality,
  ]);

  const activeImageModelSpec = useMemo(() => {
    return (
      availableImageModels.find((m) => m.id === storyboardImageModel) ?? availableImageModels[0]
    );
  }, [availableImageModels, storyboardImageModel]);

  const hasBreakdown = project.scenes.length > 0 && project.storyboards.length > 0;
  const shotsWithImages = project.storyboards.filter((s) => Boolean(s.imageUrl)).length;
  const shotsWithImageErrors = project.storyboards.filter(
    (s) => Boolean(s.imageError) && !s.imageUrl
  ).length;
  const pendingImageShots = Math.max(
    0,
    project.storyboards.length - shotsWithImages - shotsWithImageErrors
  );
  const allShotsHaveImages = hasBreakdown && shotsWithImages === project.storyboards.length;
  const totalShotsDurationSec = project.storyboards.reduce((acc, s) => acc + s.durationSec, 0);

  // Ordered shots grouped by scene
  const scenesWithShots = useMemo(() => {
    return project.scenes.map((scene) => ({
      scene,
      shots: project.storyboards.filter((sh) => sh.sceneId === scene.id),
      cast: project.characters.filter((c) => scene.characterIds.includes(c.id)),
    }));
  }, [project.scenes, project.storyboards, project.characters]);

  // Step 4 batch scene selection
  const targetScenesForBatch = useMemo(() => {
    if (sm.batchMode === 'first5') return project.scenes.slice(0, 5);
    if (sm.batchMode === 'next5') return project.scenes.slice(5, 10);
    if (sm.batchMode === 'selected') {
      const selectedSet = new Set(sm.selectedSceneIds);
      return project.scenes.filter((s) => selectedSet.has(s.id));
    }
    return project.scenes;
  }, [project.scenes, sm.batchMode, sm.selectedSceneIds]);

  const targetShotsForBatch = useMemo(() => {
    const allowedIds = new Set(targetScenesForBatch.map((s) => s.id));
    return project.storyboards.filter((sh) => allowedIds.has(sh.sceneId));
  }, [project.storyboards, targetScenesForBatch]);

  const clipMapById = useMemo(() => {
    const m = new Map<string, RenderedVideoClip>();
    for (const c of serverClips) m.set(c.id, c);
    return m;
  }, [serverClips]);

  const findCompletedClipForShot = useCallback(
    (shot: StoryboardShot, clipsList: RenderedVideoClip[], clipIdsRecord: Record<string, string>) => {
      const recordedId = clipIdsRecord[shot.id];
      if (recordedId) {
        const hit = clipsList.find((c) => c.id === recordedId);
        if (hit) return hit;
      }
      const matches = clipsList.filter(
        (c) => c.sceneId === shot.sceneId && c.shotCode.toUpperCase() === shot.shotCode.toUpperCase()
      );
      if (matches.length === 0) return null;
      return matches.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )[0];
    },
    []
  );

  // Ordered completed clips across the full project for Step 5
  const orderedCompletedClips = useMemo(() => {
    const list: { shot: StoryboardShot; scene: SceneSpec; clip: RenderedVideoClip }[] = [];
    for (const group of scenesWithShots) {
      for (const shot of group.shots) {
        const clip = findCompletedClipForShot(shot, serverClips, sm.shotClipIds);
        if (clip) {
          list.push({ shot, scene: group.scene, clip });
        }
      }
    }
    return list;
  }, [scenesWithShots, serverClips, sm.shotClipIds, findCompletedClipForShot]);

  const batchCompletedCount = targetShotsForBatch.filter((sh) =>
    Boolean(sm.shotClipIds[sh.id] || findCompletedClipForShot(sh, serverClips, sm.shotClipIds))
  ).length;
  const batchFailedCount = targetShotsForBatch.filter(
    (sh) => Boolean(sm.shotErrors[sh.id]) && !sm.shotClipIds[sh.id]
  ).length;
  const batchRemainingShots = targetShotsForBatch.filter(
    (sh) => !sm.shotClipIds[sh.id] && !findCompletedClipForShot(sh, serverClips, sm.shotClipIds)
  );
  const batchTotalDurationSec = targetShotsForBatch.reduce((acc, s) => acc + s.durationSec, 0);
  const batchRemainingDurationSec = batchRemainingShots.reduce((acc, s) => acc + s.durationSec, 0);
  const activeResRateIdr = ratesIdr[sm.resolution] ?? DEFAULT_RATES_IDR['720p'];
  const batchEstRemainingIdr = batchRemainingDurationSec * activeResRateIdr;
  const batchEstRemainingUsd = batchEstRemainingIdr / usdToIdr;
  const actualCreditsUsedIdr = Object.values(sm.shotCreditsIdr).reduce((acc, v) => acc + (Number(v) || 0), 0);

  // Character Reference Upload (server-side persistent URL — never base64 in localStorage)
  const handleUploadCharacterRef = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setRefUploadError(null);
    setUploadingRef(true);
    try {
      const uploaded: SpecialModeCharacterRef[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        const res = await uploadCharacterPortrait(file);
        const inferredName = file.name
          .replace(/\.[^/.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .replace(/\b\w/g, (ch) => ch.toUpperCase())
          .trim()
          .slice(0, 60);
        uploaded.push({
          id: `smref-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          characterName: inferredName || 'Character Reference',
          portraitUrl: res.portraitUrl,
          fileName: res.fileName,
        });
      }
      if (!mountedRef.current) return;
      const currSm = getSpecialModeState(projectRef.current);
      patchSpecialMode({
        characterRefs: [...currSm.characterRefs, ...uploaded].slice(0, 12),
      });
    } catch (err) {
      if (mountedRef.current) {
        setRefUploadError(extractErrorDetails(err).message);
      }
    } finally {
      if (mountedRef.current) {
        setUploadingRef(false);
        if (refFileInputRef.current) refFileInputRef.current.value = '';
      }
    }
  };

  const handleRenameCharacterRef = (refId: string, name: string) => {
    const currSm = getSpecialModeState(projectRef.current);
    patchSpecialMode({
      characterRefs: currSm.characterRefs.map((r) =>
        r.id === refId ? { ...r, characterName: name } : r
      ),
    });
  };

  const handleRemoveCharacterRef = async (refItem: SpecialModeCharacterRef) => {
    const curr = projectRef.current;
    const isBoundToLockedChar = curr.characters.some((c) => c.portraitUrl === refItem.portraitUrl);
    if (!isBoundToLockedChar) {
      await deleteCharacterPortrait(refItem.portraitUrl).catch(() => {});
    }
    const currSm = getSpecialModeState(projectRef.current);
    patchSpecialMode({
      characterRefs: currSm.characterRefs.filter((r) => r.id !== refItem.id),
    });
  };

  // Run continuity audit (Step 3)
  const executeContinuityAudit = useCallback(
    async (useAiReview = true) => {
      const curr = projectRef.current;
      if (curr.scenes.length === 0 || curr.storyboards.length === 0) return;
      setIsRunningAudit(true);
      try {
        const currSm = getSpecialModeState(curr);
        const result = await runSpecialModeContinuityAudit({
          story: currSm.storyText || curr.synopsis || curr.logline,
          characters: curr.characters.map((c) => ({
            id: c.id,
            name: c.name,
            role: c.role,
            ageAndBuild: c.ageAndBuild,
            visualLockPrompt: c.visualLockPrompt,
            hairAndMakeupLock: c.hairAndMakeupLock,
            wardrobeLock: c.wardrobeLock,
            keyProps: c.keyProps,
            hasPortrait: Boolean(c.portraitUrl),
          })),
          scenes: curr.scenes.map((s) => ({
            id: s.id,
            sceneNumber: s.sceneNumber,
            slugline: s.slugline,
            intExt: s.intExt,
            location: s.location,
            timeOfDay: s.timeOfDay,
            synopsis: s.synopsis,
            transitionOut: s.transitionOut,
            lightingKey: s.lightingKey,
            atmosphere: s.atmosphere,
            characterIds: s.characterIds,
            propsRequired: s.propsRequired,
            durationSec: s.durationSec,
          })),
          shots: curr.storyboards.map((sh) => ({
            id: sh.id,
            sceneId: sh.sceneId,
            shotCode: sh.shotCode,
            shotSize: sh.shotSize,
            cameraAngle: sh.cameraAngle,
            lensMm: sh.lensMm,
            cameraVector: sh.cameraVector,
            compositionSubject: sh.compositionSubject,
            characterPositions: sh.characterPositions,
            physicalAction: sh.physicalAction,
            durationSec: sh.durationSec,
            imageUrl: sh.imageUrl || '',
          })),
          useAiReview,
        });
        if (!mountedRef.current) return;
        const latest = projectRef.current;
        const latestSm = getSpecialModeState(latest);
        commitProject({
          ...latest,
          specialMode: {
            ...latestSm,
            continuityFindings: result.findings,
            continuityHealthPercent: result.healthPercent,
            continuityCheckedAt: new Date().toISOString(),
            continuitySource: result.source,
            continuityWarning: result.warning,
          },
        });
      } catch (err) {
        if (mountedRef.current) {
          patchSpecialMode({
            continuityWarning: extractErrorDetails(err).message,
          });
        }
      } finally {
        if (mountedRef.current) setIsRunningAudit(false);
      }
    },
    [commitProject, patchSpecialMode]
  );

  // Auto-run continuity audit once when entering Step 3 with fresh storyboard
  useEffect(() => {
    if (
      sm.activeStep === 3 &&
      hasBreakdown &&
      !sm.continuityCheckedAt &&
      !isRunningAudit &&
      autoAuditTriggeredForRef.current !== `${project.id}:${sm.storyboardGeneratedAt ?? ''}`
    ) {
      autoAuditTriggeredForRef.current = `${project.id}:${sm.storyboardGeneratedAt ?? ''}`;
      void executeContinuityAudit(Boolean(capabilities?.hasGeminiKey));
    }
  }, [
    sm.activeStep,
    sm.continuityCheckedAt,
    sm.storyboardGeneratedAt,
    hasBreakdown,
    isRunningAudit,
    project.id,
    capabilities?.hasGeminiKey,
    executeContinuityAudit,
  ]);

  // Verify saved storyboard image files actually exist on server disk (non-billable)
  useEffect(() => {
    if (
      (sm.activeStep !== 2 && sm.activeStep !== 3) ||
      !hasBreakdown ||
      backendReadiness !== 'ready' ||
      isGeneratingImages
    ) {
      return;
    }
    const serverStoryboardUrls = project.storyboards
      .map((s) => s.imageUrl)
      .filter((u): u is string => Boolean(u && u.startsWith('/api/assets/storyboards/')));

    if (serverStoryboardUrls.length === 0) return;

    const verifyKey = `${project.id}:${serverStoryboardUrls.join('|')}`;
    if (lastVerifiedAssetsKeyRef.current === verifyKey) return;
    lastVerifiedAssetsKeyRef.current = verifyKey;

    let cancelled = false;
    void fetchSpecialModeStoryboardAssets(project.id)
      .then((res) => {
        if (cancelled || !mountedRef.current || !res?.ok) return;
        const existingSet = new Set(res.files);
        const latest = projectRef.current;
        if (latest.id !== project.id) return;
        const missingCount = latest.storyboards.filter(
          (s) =>
            s.imageUrl &&
            s.imageUrl.startsWith('/api/assets/storyboards/') &&
            !existingSet.has(s.imageUrl)
        ).length;
        if (missingCount === 0) return;

        const nextStoryboards = latest.storyboards.map((s) => {
          if (
            s.imageUrl &&
            s.imageUrl.startsWith('/api/assets/storyboards/') &&
            !existingSet.has(s.imageUrl)
          ) {
            return {
              ...s,
              imageUrl: undefined,
              imageError:
                'Saved image asset was not found on server disk. Regenerate this shot when image quota is available.',
              imageErrorCode: 'MISSING_IMAGE_ASSET',
              imageErrorStatus: 404,
            };
          }
          return s;
        });
        const latestSm = getSpecialModeState(latest);
        commitProject({
          ...latest,
          storyboards: nextStoryboards,
          specialMode: {
            ...latestSm,
            storyboardCompleted: false,
            storyboardApproved: false,
          },
        });
      })
      .catch(() => {
        // Non-fatal check failure; img onError still guards individual cards
      });

    return () => {
      cancelled = true;
    };
  }, [
    sm.activeStep,
    hasBreakdown,
    backendReadiness,
    isGeneratingImages,
    project.id,
    project.storyboards,
    commitProject,
  ]);

  const handleSelectImageModel = useCallback(
    (nextModel: SpecialModeImageModelId) => {
      setStoryboardImageModel(nextModel);
      setImageModelStatus(null);
      setImageModelCheckError(null);
      patchSpecialMode({ storyboardImageModel: nextModel });
    },
    [patchSpecialMode]
  );

  const handleRefreshImageModels = useCallback(async () => {
    setIsRefreshingImageModels(true);
    setImageModelCheckError(null);
    try {
      const res = await fetchSpecialModeImageModels(true);
      if (!mountedRef.current) return;
      setCapabilities((prev) =>
        prev
          ? {
              ...prev,
              hasAiportKey: res.hasAiportKey,
              aiportBalanceIdr: res.balanceIdr,
              aiportLowBalanceThresholdIdr: res.lowBalanceThresholdIdr,
              imageProvider: 'aiport',
              imageModelsSource: res.source,
              imageModelsError: res.error ?? null,
              supportedImageModels: res.models,
              models: {
                ...prev.models,
                defaultStoryboardImage: res.defaultModel,
              },
            }
          : prev
      );
      if (res.models.length > 0 && !res.models.some((m) => m.id === storyboardImageModel)) {
        const nextModel = defaultImageModelForQuality(videoQuality, res.models, res.defaultModel);
        setStoryboardImageModel(nextModel);
        patchSpecialMode({ storyboardImageModel: nextModel });
      }
    } catch (err) {
      if (mountedRef.current) {
        const details = extractErrorDetails(err);
        setImageModelCheckError(details.message);
      }
    } finally {
      if (mountedRef.current) {
        setIsRefreshingImageModels(false);
      }
    }
  }, [patchSpecialMode, storyboardImageModel, videoQuality]);

  const handleCheckImageModelStatus = useCallback(
    async (modelOverride?: SpecialModeImageModelId) => {
      const targetModel = modelOverride ?? activeImageModelSpec.id;
      setIsCheckingImageModel(true);
      setImageModelCheckError(null);
      try {
        const res = await fetchSpecialModeImageModelStatus(targetModel);
        if (mountedRef.current) {
          setImageModelStatus(res);
          if (typeof res.balanceIdr === 'number' || (res.supportedModels && res.supportedModels.length > 0)) {
            setCapabilities((prev) =>
              prev
                ? {
                    ...prev,
                    aiportBalanceIdr:
                      typeof res.balanceIdr === 'number' ? res.balanceIdr : prev.aiportBalanceIdr,
                    aiportLowBalanceThresholdIdr:
                      typeof res.lowBalanceThresholdIdr === 'number'
                        ? res.lowBalanceThresholdIdr
                        : prev.aiportLowBalanceThresholdIdr,
                    imageModelsSource: res.modelsSource ?? prev.imageModelsSource,
                    supportedImageModels:
                      res.supportedModels && res.supportedModels.length > 0
                        ? res.supportedModels
                        : prev.supportedImageModels,
                  }
                : prev
            );
          }
        }
      } catch (err) {
        if (mountedRef.current) {
          const details = extractErrorDetails(err);
          setImageModelCheckError(details.message);
        }
      } finally {
        if (mountedRef.current) {
          setIsCheckingImageModel(false);
        }
      }
    },
    [activeImageModelSpec.id]
  );

  const handleBrokenShotImage = useCallback(
    (shotId: string) => {
      const latest = projectRef.current;
      const target = latest.storyboards.find((s) => s.id === shotId);
      if (!target || !target.imageUrl) return;
      const nextStoryboards = latest.storyboards.map((s) =>
        s.id === shotId
          ? {
              ...s,
              imageUrl: undefined,
              imageError: 'Image asset failed to load or is missing on disk.',
              imageErrorCode: 'MISSING_IMAGE_ASSET',
              imageErrorStatus: 404,
            }
          : s
      );
      const latestSm = getSpecialModeState(latest);
      commitProject({
        ...latest,
        storyboards: nextStoryboards,
        specialMode: {
          ...latestSm,
          storyboardCompleted: false,
          storyboardApproved: false,
        },
      });
    },
    [commitProject]
  );

  // Generate storyboard image for a single shot (single attempt — never silently retries)
  const generateSingleShotImage = useCallback(
    async (
      targetShotId: string,
      options?: {
        qualityOverride?: SpecialModeVideoQuality;
        imageModelOverride?: SpecialModeImageModelId;
        forceRegenerate?: boolean;
      }
    ): Promise<{
      ok: boolean;
      skippedAlreadySaved?: boolean;
      fatal?: boolean;
      isQuotaOrBilling?: boolean;
      shotCode?: string;
      error?: StoryboardBannerErrorState;
    }> => {
      const curr = projectRef.current;
      const currSm = getSpecialModeState(curr);
      const shot = curr.storyboards.find((s) => s.id === targetShotId);
      if (!shot) return { ok: false };

      // Preserve already generated images during batch/resume unless user explicitly requested regenerate
      if (!options?.forceRegenerate && shot.imageUrl) {
        return { ok: true, skippedAlreadySaved: true, shotCode: shot.shotCode };
      }

      const scene = curr.scenes.find((s) => s.id === shot.sceneId);
      if (!scene) return { ok: false, shotCode: shot.shotCode };

      const effectiveQuality = options?.qualityOverride ?? currSm.videoQuality;
      const requestedModel = options?.imageModelOverride ?? currSm.storyboardImageModel;
      const matchedModelSpec =
        requestedModel && isValidImageModelId(requestedModel)
          ? availableImageModels.find((m) => m.id === requestedModel)
          : undefined;
      const modelSpec = matchedModelSpec ?? activeImageModelSpec;
      const effectiveImageModel: SpecialModeImageModelId = modelSpec.id;

      const sceneCharacters = curr.characters.filter((c) => scene.characterIds.includes(c.id));
      const referenceImageUrls: string[] = [];

      // Attach locked character portrait references for THIS scene only
      for (const ch of sceneCharacters) {
        if (
          ch.portraitUrl &&
          (ch.portraitUrl.startsWith('/api/assets/') || ch.portraitUrl.startsWith('/src/assets/'))
        ) {
          referenceImageUrls.push(ch.portraitUrl);
        }
        if (referenceImageUrls.length >= 3) break;
      }

      // Attach previous same-scene storyboard image for frame-to-frame visual continuity
      const sameSceneShots = curr.storyboards.filter((s) => s.sceneId === scene.id);
      const idxInScene = sameSceneShots.findIndex((s) => s.id === shot.id);
      if (idxInScene > 0) {
        const prevImg = sameSceneShots[idxInScene - 1]?.imageUrl;
        if (prevImg && prevImg.startsWith('/api/assets/storyboards/')) {
          referenceImageUrls.push(prevImg);
        }
      }

      const visualPrompt = buildStoryboardImagePrompt(
        shot,
        scene,
        sceneCharacters,
        curr.title,
        curr.genre
      );

      try {
        const res = await generateSpecialModeStoryboardImage({
          projectId: curr.id,
          shotCode: shot.shotCode,
          sceneNumber: scene.sceneNumber,
          aspectRatio: currSm.aspectRatio,
          videoQuality: effectiveQuality,
          imageModel: effectiveImageModel,
          prompt: visualPrompt,
          referenceImageUrls: referenceImageUrls.slice(0, 4),
        });

        // Never claim an image was generated unless backend verified a real non-empty saved asset URL
        if (!res?.ok || !res.imageUrl || !res.fileSizeBytes || res.fileSizeBytes <= 0) {
          throw new VideoApiRequestError(500, {
            code: 'STORYBOARD_NO_IMAGE_ASSET',
            httpStatus: 500,
            message: `No verified storyboard image asset was saved for shot ${shot.shotCode}.`,
            actionRequired: 'Check server storage and AI Port balance before resuming.',
            diagnostics: {
              model: effectiveImageModel,
              sdkMethod: 'POST /v1/image/generate',
              upstreamRequest: { endpoint: modelSpec.endpoint },
            },
          });
        }

        if (!mountedRef.current) return { ok: true, shotCode: shot.shotCode };

        if (typeof res.balanceIdr === 'number') {
          const nextBalance = res.balanceIdr;
          setCapabilities((prev) =>
            prev ? { ...prev, aiportBalanceIdr: nextBalance } : prev
          );
        }
        void onRefreshVideoStatus();

        const latest = projectRef.current;
        const nextStoryboards = latest.storyboards.map((s) =>
          s.id === shot.id
            ? {
                ...s,
                imageUrl: res.imageUrl,
                imageModel: res.model || effectiveImageModel,
                imageError: undefined,
                imageErrorCode: undefined,
                imageErrorStatus: undefined,
              }
            : s
        );
        const completedAll =
          nextStoryboards.length > 0 && nextStoryboards.every((s) => Boolean(s.imageUrl));
        const latestSm = getSpecialModeState(latest);

        commitProject({
          ...latest,
          heroStillUrl: latest.heroStillUrl || res.imageUrl,
          storyboards: nextStoryboards,
          specialMode: {
            ...latestSm,
            storyboardImageModel: effectiveImageModel,
            storyboardCompleted: completedAll,
          },
        });
        return { ok: true, shotCode: shot.shotCode };
      } catch (err) {
        const details = extractErrorDetails(err);
        const quotaOrBilling = isBalanceOrQuotaImageError(
          details.code,
          details.status,
          details.message,
          details.rawError
        );
        const fatal = isFatalStoryboardImageError(
          details.code,
          details.status,
          details.message,
          details.rawError
        );
        const resolvedModel = details.model || effectiveImageModel;
        const resolvedEndpoint = details.endpoint || modelSpec.endpoint;
        const errorTitle =
          details.code === 'INSUFFICIENT_BALANCE' || details.status === 402
            ? 'AI Port Balance Insufficient'
            : details.code === 'AIPORT_MODALITY_NOT_ALLOWED'
            ? 'AI Port Image Modality Disabled'
            : details.code === 'MISSING_AIPORT_API_KEY' ||
              details.code === 'AIPORT_AUTH_ERROR' ||
              details.status === 401
            ? 'AI Port API Key Issue'
            : quotaOrBilling
            ? 'AI Port Rate Limit / Spend Cap Reached'
            : 'Storyboard Image Generation Failed';

        if (mountedRef.current) {
          const latest = projectRef.current;
          const nextStoryboards = latest.storyboards.map((s) =>
            s.id === shot.id
              ? {
                  ...s,
                  imageUrl: s.imageUrl, // Never overwrite an existing verified image if a manual Regenerate fails
                  imageModel: resolvedModel,
                  imageError: details.message,
                  imageErrorCode: details.code,
                  imageErrorStatus: details.status,
                }
              : s
          );
          const latestSm = getSpecialModeState(latest);
          const completedAll =
            nextStoryboards.length > 0 && nextStoryboards.every((s) => Boolean(s.imageUrl));
          commitProject({
            ...latest,
            storyboards: nextStoryboards,
            specialMode: {
              ...latestSm,
              storyboardCompleted: completedAll,
            },
          });
        }
        return {
          ok: false,
          fatal,
          isQuotaOrBilling: quotaOrBilling,
          shotCode: shot.shotCode,
          error: {
            title: errorTitle,
            message: details.message,
            actionRequired: details.actionRequired,
            code: details.code,
            httpStatus: details.status,
            model: resolvedModel,
            endpoint: resolvedEndpoint,
            rawError: details.rawError,
            stoppedAfterShot: shot.shotCode,
            isQuotaOrBilling: quotaOrBilling,
          },
        };
      }
    },
    [activeImageModelSpec, availableImageModels, commitProject, onRefreshVideoStatus]
  );

  // Sequential storyboard image loop for failed/pending shots ONLY (stops immediately on quota/billing/auth errors; zero automatic retries)
  const runSequentialStoryboardImages = useCallback(
    async (
      shotIds: string[],
      options?: {
        qualityOverride?: SpecialModeVideoQuality;
        imageModelOverride?: SpecialModeImageModelId;
      }
    ) => {
      // Strictly skip any shot that already has a verified imageUrl so resume never regenerates successful images
      const pendingQueue = shotIds.filter((sid) => {
        const s = projectRef.current.storyboards.find((x) => x.id === sid);
        return Boolean(s && !s.imageUrl);
      });
      if (pendingQueue.length === 0) return;

      storyboardAbortRef.current = false;
      setIsGeneratingImages(true);
      setStoryboardBannerError(null);
      setShowRawImageError(false);

      let firstError: StoryboardBannerErrorState | null = null;
      let failedCount = 0;

      try {
        for (let idx = 0; idx < pendingQueue.length; idx += 1) {
          if (storyboardAbortRef.current || !mountedRef.current) break;
          const sid = pendingQueue[idx];
          const shot = projectRef.current.storyboards.find((s) => s.id === sid);
          if (!shot || shot.imageUrl) continue;
          setActiveImageShotCode(shot.shotCode);

          const res = await generateSingleShotImage(sid, {
            qualityOverride: options?.qualityOverride,
            imageModelOverride: options?.imageModelOverride,
            forceRegenerate: false,
          });
          if (!res.ok) {
            failedCount += 1;
            if (!firstError && res.error) firstError = res.error;
            if (res.fatal) {
              const skippedCount = Math.max(0, pendingQueue.length - (idx + 1));
              setStoryboardBannerError({
                ...(res.error ?? {
                  message: 'Storyboard image generation unavailable.',
                }),
                title: res.error?.title
                  ? `${res.error.title} — Batch Stopped`
                  : res.isQuotaOrBilling
                  ? 'AI Port Balance / Rate Limit Reached — Batch Stopped'
                  : 'Storyboard Image Generation Stopped',
                stoppedAfterShot: shot.shotCode,
                skippedCount,
                isQuotaOrBilling: res.isQuotaOrBilling,
              });
              break;
            }
          }
        }

        if (mountedRef.current && failedCount > 0 && firstError) {
          const fallbackError = firstError;
          setStoryboardBannerError((prev) =>
            prev ?? {
              ...fallbackError,
              title: `${failedCount} Storyboard Image(s) Could Not Be Generated`,
            }
          );
        }
      } finally {
        if (mountedRef.current) {
          setIsGeneratingImages(false);
          setActiveImageShotCode(null);
        }
      }
    },
    [generateSingleShotImage]
  );

  // STEP 1 Main Action: GENERATE FULL STORYBOARD
  const handleGenerateFullStoryboard = async () => {
    if (storyBreakdownInFlightRef.current || isGeneratingBreakdown || isGeneratingImages) {
      return;
    }

    const cleanTitle = titleInput.trim();
    const cleanStory = storyInput.trim();
    if (!cleanTitle || cleanStory.length < 30) {
      setBreakdownError({
        message: 'Please enter a Film Title and a complete Story / Full Script (at least 30 characters).',
      });
      return;
    }

    storyBreakdownInFlightRef.current = true;
    setBreakdownError(null);
    setStoryboardBannerError(null);
    setIsGeneratingBreakdown(true);
    setBreakdownProgressMessage('Verifying backend server readiness...');

    const curr = projectRef.current;
    const currSm = getSpecialModeState(curr);
    const updatedSmInput: SpecialModeState = {
      ...currSm,
      storyText: cleanStory,
      targetRuntimeSec,
      aspectRatio,
      resolution,
      videoQuality,
      storyboardImageModel,
      defaultShotDurationSec: effectiveDefaultShotSec,
      soundEnabled,
    };

    try {
      const res = await generateSpecialModeStoryBreakdown(
        {
          title: cleanTitle,
          story: cleanStory,
          genre: genreInput,
          targetRuntimeSec,
          aspectRatio,
          resolution,
          videoQuality,
          defaultShotDurationSec: effectiveDefaultShotSec,
          cameraBody,
          characterRefNames: updatedSmInput.characterRefs
            .map((r) => r.characterName.trim())
            .filter(Boolean),
        },
        {
          onStatusChange: (msg) => {
            if (!mountedRef.current) return;
            setBreakdownProgressMessage(msg);
            if (msg.toLowerCase().includes('starting')) {
              setBackendReadiness('warming');
            } else if (msg.toLowerCase().includes('analyzing')) {
              setBackendReadiness('ready');
              setBackendStatusNote('');
            }
          },
        }
      );

      if (!mountedRef.current) return;
      setBackendReadiness('ready');
      setBackendStatusNote('');

      const createNew = projectTargetMode === 'new';
      const { nextProject, newCharacters } = convertBreakdownToProject({
        baseProject: curr,
        createNew,
        title: cleanTitle,
        genre: genreInput,
        cameraBody,
        breakdown: res.breakdown,
        smState: updatedSmInput,
      });

      projectRef.current = nextProject;
      lastSyncedProjectIdRef.current = nextProject.id;
      if (createNew) {
        onCreateProject(nextProject);
        setProjectTargetMode('update');
      } else {
        onUpdateProject(nextProject);
      }

      // Persist newly created locked character profiles to permanent server registry non-blockingly
      void Promise.allSettled(
        newCharacters.map((ch) => saveAndLockCharacterContinuity(ch, false))
      ).then(() => {
        void onRegistryRefresh();
      });

      setIsGeneratingBreakdown(false);
      setBreakdownProgressMessage('');
      storyBreakdownInFlightRef.current = false;

      // Begin sequential storyboard image generation (halting immediately on quota/billing error)
      const allShotIds = nextProject.storyboards.map((s) => s.id);
      await runSequentialStoryboardImages(allShotIds, {
        qualityOverride: videoQuality,
        imageModelOverride: storyboardImageModel,
      });
    } catch (err) {
      storyBreakdownInFlightRef.current = false;
      if (mountedRef.current) {
        const details = extractErrorDetails(err);
        if (details.code === 'BACKEND_NOT_READY') {
          setBackendReadiness('error');
          setBackendStatusNote(details.message);
        }
        setBreakdownError({
          message: details.message,
          actionRequired: details.actionRequired,
        });
        setIsGeneratingBreakdown(false);
        setBreakdownProgressMessage('');
      }
    }
  };

  const handleRetrySingleShotImage = async (shotId: string) => {
    setRetryingShotId(shotId);
    setStoryboardBannerError(null);
    setShowRawImageError(false);
    const res = await generateSingleShotImage(shotId, {
      imageModelOverride: storyboardImageModel,
      forceRegenerate: true,
    });
    if (mountedRef.current) {
      if (!res.ok && res.error) {
        setStoryboardBannerError(res.error);
      }
      setRetryingShotId(null);
    }
  };

  const handleSetShotApproval = (shotId: string, status: 'pending' | 'approved' | 'revision') => {
    const curr = projectRef.current;
    const nextBoards = curr.storyboards.map((s) =>
      s.id === shotId ? { ...s, approvalStatus: status } : s
    );
    const currSm = getSpecialModeState(curr);
    commitProject({
      ...curr,
      storyboards: nextBoards,
      specialMode: {
        ...currSm,
        storyboardApproved: status === 'approved' ? currSm.storyboardApproved : false,
      },
    });
  };

  const handleUpdateShotVideoPrompt = (shotId: string, prompt: string) => {
    const curr = projectRef.current;
    commitProject({
      ...curr,
      storyboards: curr.storyboards.map((s) =>
        s.id === shotId ? { ...s, videoPrompt: prompt } : s
      ),
    });
  };

  const handleApproveAllShots = () => {
    const curr = projectRef.current;
    commitProject({
      ...curr,
      storyboards: curr.storyboards.map((s) => ({ ...s, approvalStatus: 'approved' })),
    });
  };

  const handleApproveStoryboardGate = () => {
    if (!allShotsHaveImages) return;
    const curr = projectRef.current;
    const currSm = getSpecialModeState(curr);
    commitProject({
      ...curr,
      storyboards: curr.storyboards.map((s) =>
        s.approvalStatus === 'revision' ? s : { ...s, approvalStatus: 'approved' }
      ),
      specialMode: {
        ...currSm,
        storyboardApproved: true,
        storyboardApprovedAt: new Date().toISOString(),
        activeStep: 4,
      },
    });
  };

  // Assemble Final Film (FFmpeg backend — strictly >= 2 clips)
  const executeFinalFilmAssembly = useCallback(
    async (explicitClipIds?: string[]): Promise<AssembledFilm | null> => {
      const curr = projectRef.current;
      const currSm = getSpecialModeState(curr);
      let clipIds = explicitClipIds;

      if (!clipIds) {
        const media = await fetchProjectMedia(curr.id);
        if (mountedRef.current) {
          setServerClips(media.clips);
          setServerFilms(media.films);
        }
        const ordered: string[] = [];
        for (const sc of curr.scenes) {
          const scShots = curr.storyboards.filter((sh) => sh.sceneId === sc.id);
          for (const sh of scShots) {
            const clip = findCompletedClipForShot(sh, media.clips, currSm.shotClipIds);
            if (clip) ordered.push(clip.id);
          }
        }
        clipIds = ordered;
      }

      if (clipIds.length < 2) {
        setAssemblyError(
          'At least 2 completed MP4 clips are required before FFmpeg final film assembly.'
        );
        return null;
      }

      setIsAssembling(true);
      setAssemblyError(null);
      try {
        const film = await assembleFilm({
          projectId: curr.id,
          title: `${curr.title} — Final Cut`,
          clipIds,
          aspectRatio: mapPromptAspectToAiportAspect(currSm.aspectRatio),
        });
        if (!mountedRef.current) return film;

        const clipKey = clipIds.join(',');
        const latest = projectRef.current;
        const latestSm = getSpecialModeState(latest);
        commitProject({
          ...latest,
          specialMode: {
            ...latestSm,
            finalFilm: film,
            lastAssembledClipKey: clipKey,
          },
        });
        setServerFilms((prev) => [film, ...prev.filter((f) => f.id !== film.id)]);
        return film;
      } catch (err) {
        if (mountedRef.current) {
          setAssemblyError(extractErrorDetails(err).message);
        }
        return null;
      } finally {
        if (mountedRef.current) setIsAssembling(false);
      }
    },
    [commitProject, findCompletedClipForShot]
  );

  // STEP 4: Sequential controlled video queue (AIport MiniMax H3 Multimodal)
  const runSequentialVideoQueue = useCallback(
    async (shotIdsToProcess: string[]) => {
      const initial = projectRef.current;
      const initialSm = getSpecialModeState(initial);
      if (!initialSm.storyboardApproved) {
        setBatchBannerError({
          message: 'Please review and approve the storyboard in Step 3 before starting paid video generation.',
        });
        return;
      }
      if (shotIdsToProcess.length === 0) return;

      videoAbortRef.current = false;
      setIsBatchRunning(true);
      setBatchPaused(false);
      setBatchBannerError(null);
      setBatchSuccessNote(null);

      const maxConcurrent = capabilities?.maxConcurrentJobs ?? videoStatus?.limits.maxConcurrentJobs ?? 3;
      const maxRefs = videoStatus?.minimax?.maxReferenceImages ?? videoStatus?.limits.maxReferenceImages ?? 7;

      let completedInRun = 0;
      let failedInRun = 0;

      try {
        for (const shotId of shotIdsToProcess) {
          if (videoAbortRef.current || !mountedRef.current) {
            setBatchPaused(true);
            break;
          }

          const curr = projectRef.current;
          const currSm = getSpecialModeState(curr);
          const shot = curr.storyboards.find((s) => s.id === shotId);
          const scene = shot ? curr.scenes.find((s) => s.id === shot.sceneId) : undefined;
          if (!shot || !scene) continue;

          setActiveVideoShotId(shot.id);
          setActiveVideoPhase('Checking existing server jobs & clips to prevent duplicate billing...');

          // 1. Always verify against live server jobs & media BEFORE dispatching
          const { jobs: freshJobs, clips: freshClips } = await syncProjectMediaAndJobs(true);
          if (videoAbortRef.current || !mountedRef.current) {
            setBatchPaused(true);
            break;
          }

          // Skip if already completed on server
          const alreadyClip = findCompletedClipForShot(shot, freshClips, getSpecialModeState(projectRef.current).shotClipIds);
          if (alreadyClip) {
            completedInRun += 1;
            continue;
          }

          // Check if an active (queued / in_progress) job already exists for this exact shot
          let activeJob: VideoGenerationJob | null =
            freshJobs.find(
              (j) =>
                j.sceneId === shot.sceneId &&
                j.shotCode.toUpperCase() === shot.shotCode.toUpperCase() &&
                (j.status === 'queued' || j.status === 'in_progress')
            ) ?? null;

          // If not already active, wait if server is at MAX_CONCURRENT_JOBS
          if (!activeJob) {
            let currentActiveCount = freshJobs.filter(
              (j) => j.status === 'queued' || j.status === 'in_progress'
            ).length;
            let waitGuard = 0;
            while (currentActiveCount >= maxConcurrent && waitGuard < 60) {
              if (videoAbortRef.current || !mountedRef.current) break;
              setActiveVideoPhase(
                `Waiting for render slot (${currentActiveCount}/${maxConcurrent} active)...`
              );
              await sleep(5000);
              const recheck = await fetchVideoJobs(curr.id, true).catch(() => []);
              currentActiveCount = recheck.filter(
                (j) => j.status === 'queued' || j.status === 'in_progress'
              ).length;
              waitGuard += 1;
            }
            if (videoAbortRef.current || !mountedRef.current) {
              setBatchPaused(true);
              break;
            }

            // Build reference images: storyboard frame + locked scene character portraits ONLY
            const sceneCharacters = curr.characters.filter((c) => scene.characterIds.includes(c.id));
            const referenceImages: ReferenceImagePayload[] = [];
            if (shot.imageUrl) {
              referenceImages.push({
                label: `Storyboard ${shot.shotCode}`,
                role: 'storyboard',
                pathOrDataUrl: shot.imageUrl,
              });
            }
            for (const ch of sceneCharacters) {
              if (ch.portraitUrl && referenceImages.length < maxRefs) {
                referenceImages.push({
                  label: ch.name,
                  role: 'character',
                  pathOrDataUrl: ch.portraitUrl,
                });
              }
            }

            // Optional previous same-scene clip ending frame for tighter continuity
            const sameSceneShots = curr.storyboards.filter((s) => s.sceneId === scene.id);
            const idxInScene = sameSceneShots.findIndex((s) => s.id === shot.id);
            let previousClipId: string | null = null;
            if (idxInScene > 0) {
              const prevShot = sameSceneShots[idxInScene - 1];
              const prevClip = findCompletedClipForShot(prevShot, freshClips, currSm.shotClipIds);
              if (prevClip) {
                previousClipId = prevClip.id;
                if (prevClip.endFrameUrl && referenceImages.length < maxRefs) {
                  referenceImages.push({
                    label: `Prev End Frame ${prevShot.shotCode}`,
                    role: 'previous_frame',
                    pathOrDataUrl: prevClip.endFrameUrl,
                  });
                }
              }
            }

            const prompt = buildVideoAnimationPrompt(shot, scene, sceneCharacters, currSm.aspectRatio);
            const safeDuration = clampShotDuration(shot.durationSec, currSm.resolution);

            setActiveVideoPhase(`Submitting shot ${shot.shotCode} to AIport MiniMax H3 Multimodal...`);
            try {
              activeJob = await startVideoGeneration({
                provider: 'aiport',
                model: 'minimax-h3-multimodal',
                projectId: curr.id,
                sceneId: scene.id,
                shotCode: shot.shotCode,
                engine: 'AIport MiniMax H3 Multimodal',
                prompt,
                negativePrompt:
                  'inconsistent character face, costume drift, text overlay, watermark, abrupt jump cut, distorted anatomy',
                aspectRatio: mapPromptAspectToAiportAspect(currSm.aspectRatio),
                durationSec: safeDuration,
                resolution: currSm.resolution,
                frameRate: 24,
                generationMode: 'multimodal',
                sound: currSm.soundEnabled ? 'on' : 'off',
                firstFrameImage: shot.imageUrl || null,
                referenceImages,
                characterIds: sceneCharacters.map((c) => c.id),
                previousClipId,
                continuitySummary: `Scene ${scene.sceneNumber} (${scene.slugline}) · Shot ${shot.shotCode} · ${sceneCharacters
                  .map((c) => c.name)
                  .join(', ')}`,
              });

              if (mountedRef.current) {
                const latest = projectRef.current;
                const latestSm = getSpecialModeState(latest);
                const nextErrors = { ...latestSm.shotErrors };
                delete nextErrors[shot.id];
                commitProject({
                  ...latest,
                  specialMode: {
                    ...latestSm,
                    shotJobIds: { ...latestSm.shotJobIds, [shot.id]: activeJob.id },
                    shotErrors: nextErrors,
                  },
                });
              }
            } catch (err) {
              const details = extractErrorDetails(err);
              failedInRun += 1;
              if (mountedRef.current) {
                const latest = projectRef.current;
                const latestSm = getSpecialModeState(latest);
                commitProject({
                  ...latest,
                  specialMode: {
                    ...latestSm,
                    shotErrors: { ...latestSm.shotErrors, [shot.id]: details.message },
                  },
                });
                if (isFatalAiportBatchError(details.code, details.status, details.message)) {
                  setBatchBannerError({
                    message: `Batch paused on shot ${shot.shotCode}: ${details.message}`,
                    actionRequired: details.actionRequired,
                  });
                  setBatchPaused(true);
                  break;
                }
              }
              continue;
            }
          }

          // 2. Poll the active job sequentially until completed or failed
          let polled = activeJob;
          let pollAttempts = 0;
          while (
            polled &&
            (polled.status === 'queued' || polled.status === 'in_progress') &&
            pollAttempts < 180
          ) {
            if (videoAbortRef.current || !mountedRef.current) {
              setBatchPaused(true);
              break;
            }
            const pct = typeof polled.progressPercent === 'number' ? ` (${Math.round(polled.progressPercent)}%)` : '';
            setActiveVideoPhase(
              `${polled.progressPhase || polled.status}${pct} · ${polled.elapsedSec || 0}s elapsed`
            );
            await sleep(4000);
            if (videoAbortRef.current || !mountedRef.current) {
              setBatchPaused(true);
              break;
            }
            try {
              polled = await pollVideoJob(polled.id);
            } catch {
              // Transient polling failure; retry next cycle
            }
            pollAttempts += 1;
          }

          if (videoAbortRef.current || !mountedRef.current) {
            setBatchPaused(true);
            break;
          }

          if (polled?.status === 'completed' && polled.clip) {
            completedInRun += 1;
            const clip = polled.clip;
            setServerClips((prev) => [clip, ...prev.filter((c) => c.id !== clip.id)]);
            const latest = projectRef.current;
            const latestSm = getSpecialModeState(latest);
            const nextErrors = { ...latestSm.shotErrors };
            delete nextErrors[shot.id];
            const nextCredits = { ...latestSm.shotCreditsIdr };
            if (typeof polled.creditsUsedIdr === 'number') {
              nextCredits[shot.id] = polled.creditsUsedIdr;
            } else if (typeof clip.creditsUsedIdr === 'number') {
              nextCredits[shot.id] = clip.creditsUsedIdr;
            }
            commitProject({
              ...latest,
              specialMode: {
                ...latestSm,
                shotJobIds: { ...latestSm.shotJobIds, [shot.id]: polled.id },
                shotClipIds: { ...latestSm.shotClipIds, [shot.id]: clip.id },
                shotCreditsIdr: nextCredits,
                shotErrors: nextErrors,
              },
            });
          } else if (polled?.status === 'failed') {
            failedInRun += 1;
            const msg = polled.error?.message || 'AIport MiniMax H3 job failed.';
            const latest = projectRef.current;
            const latestSm = getSpecialModeState(latest);
            commitProject({
              ...latest,
              specialMode: {
                ...latestSm,
                shotJobIds: { ...latestSm.shotJobIds, [shot.id]: polled.id },
                shotErrors: { ...latestSm.shotErrors, [shot.id]: msg },
              },
            });
          }
        }

        // Refresh server state & auto-assemble when >= 2 ordered clips exist and batch finished cleanly
        if (mountedRef.current) {
          const synced = await syncProjectMediaAndJobs(false);
          void onRefreshVideoStatus();

          const latest = projectRef.current;
          const latestSm = getSpecialModeState(latest);
          const orderedIds: string[] = [];
          for (const sc of latest.scenes) {
            const scShots = latest.storyboards.filter((sh) => sh.sceneId === sc.id);
            for (const sh of scShots) {
              const clip = findCompletedClipForShot(sh, synced.clips, latestSm.shotClipIds);
              if (clip) orderedIds.push(clip.id);
            }
          }

          if (
            !videoAbortRef.current &&
            failedInRun === 0 &&
            orderedIds.length >= 2 &&
            orderedIds.join(',') !== latestSm.lastAssembledClipKey &&
            (capabilities?.ffmpegAvailable ?? videoStatus?.ffmpegAvailable ?? true)
          ) {
            setActiveVideoPhase('Auto-assembling final film with FFmpeg...');
            const assembled = await executeFinalFilmAssembly(orderedIds);
            if (assembled && mountedRef.current) {
              setBatchSuccessNote(
                `Batch finished (${completedInRun} shot(s) completed) and automatically assembled into a ${assembled.totalDurationSec}s Final Film MP4.`
              );
            }
          } else if (!videoAbortRef.current && completedInRun > 0) {
            setBatchSuccessNote(
              `Batch finished: ${completedInRun} completed${failedInRun > 0 ? `, ${failedInRun} failed` : ''}.`
            );
          }
        }
      } finally {
        if (mountedRef.current) {
          setIsBatchRunning(false);
          setActiveVideoShotId(null);
          setActiveVideoPhase('');
        }
      }
    },
    [
      capabilities?.ffmpegAvailable,
      capabilities?.maxConcurrentJobs,
      commitProject,
      executeFinalFilmAssembly,
      findCompletedClipForShot,
      onRefreshVideoStatus,
      syncProjectMediaAndJobs,
      videoStatus?.ffmpegAvailable,
      videoStatus?.limits.maxConcurrentJobs,
      videoStatus?.limits.maxReferenceImages,
      videoStatus?.minimax?.maxReferenceImages,
    ]
  );

  const handleToggleSceneCheckbox = (sceneId: string) => {
    const currSet = new Set(sm.selectedSceneIds);
    if (currSet.has(sceneId)) {
      currSet.delete(sceneId);
    } else {
      currSet.add(sceneId);
    }
    patchSpecialMode({ selectedSceneIds: Array.from(currSet) });
  };

  const batchButtonLabel =
    sm.batchMode === 'all'
      ? 'GENERATE ALL SCENES'
      : sm.batchMode === 'first5'
      ? 'GENERATE FIRST 5 SCENES'
      : sm.batchMode === 'next5'
      ? 'GENERATE NEXT 5 SCENES'
      : 'GENERATE SELECTED SCENES';

  const minimaxVerified = videoStatus?.minimax?.keyVerified === true;
  const minimaxLabel =
    videoStatus?.minimaxStatusLabel ??
    (minimaxVerified
      ? 'MINIMAX CONNECTED'
      : videoStatus?.hasAiportKey
      ? 'MINIMAX KEY UNTESTED'
      : 'AIPORT_API_KEY NOT SET');

  const filteredFindings = useMemo(() => {
    if (auditFilter === 'all') return sm.continuityFindings;
    return sm.continuityFindings.filter((f) => f.severity === auditFilter);
  }, [sm.continuityFindings, auditFilter]);

  const conflictCount = sm.continuityFindings.filter((f) => f.severity === 'Conflict').length;
  const reviewCount = sm.continuityFindings.filter((f) => f.severity === 'Review').length;
  const verifiedCount = sm.continuityFindings.filter((f) => f.severity === 'Verified').length;

  const activeFinalFilm: AssembledFilm | null = useMemo(() => {
    if (sm.finalFilm) {
      const liveMatch = serverFilms.find((f) => f.id === sm.finalFilm?.id);
      if (liveMatch) return liveMatch;
      return sm.finalFilm;
    }
    return serverFilms[0] ?? null;
  }, [sm.finalFilm, serverFilms]);

  const isBusy = isGeneratingBreakdown || isGeneratingImages || isBatchRunning || isAssembling;
  const currentVideoShot = activeVideoShotId
    ? project.storyboards.find((s) => s.id === activeVideoShotId) ?? null
    : null;
  const currentVideoScene = currentVideoShot
    ? project.scenes.find((s) => s.id === currentVideoShot.sceneId) ?? null
    : null;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rounded-xl bg-gradient-to-br from-[#0F1B33] via-[#0B1324] to-[#080E1B] border border-[#D4AF37]/30 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-semibold tracking-[0.2em] uppercase text-[#E8C96D]">
                <Sparkles className="w-3.5 h-3.5" />
                SPECIAL MODE
              </span>
              <span className="text-[#6F7E97]">·</span>
              <span className="text-[#A7B4C9]">Primary Engine: AIport MiniMax H3 Multimodal</span>
              <span className="text-[#6F7E97]">·</span>
              <span className="text-[#A7B4C9] font-mono">
                {project.title}
              </span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F4F1EA]">
              INSTANT CINEMATIC PRODUCTION
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenPlatformModal}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-[#A7B4C9] bg-[#080E1B] border border-white/10 hover:border-[#D4AF37]/40 hover:text-[#F4F1EA] transition-colors cursor-pointer"
            >
              API Setup · {minimaxLabel}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-white/10 hover:border-[#D4AF37]/50 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to PRO MODE Dashboard</span>
            </button>
          </div>
        </div>

        {/* 5-Step Workflow Stepper */}
        <nav
          aria-label="Special Mode Production Steps"
          className="mt-5 pt-5 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2"
        >
          {STEPS.map((item) => {
            const isCurrent = sm.activeStep === item.step;
            const isCompleted =
              (item.step === 1 && hasBreakdown) ||
              (item.step === 2 && allShotsHaveImages) ||
              (item.step === 3 && sm.storyboardApproved) ||
              (item.step === 4 && hasBreakdown && orderedCompletedClips.length === project.storyboards.length) ||
              (item.step === 5 && Boolean(activeFinalFilm));
            const isDisabled =
              (item.step > 1 && !hasBreakdown) ||
              (isGeneratingBreakdown && item.step !== 1);

            return (
              <button
                key={item.step}
                type="button"
                disabled={isDisabled}
                onClick={() => setActiveStep(item.step)}
                className={`text-left px-3.5 py-2.5 rounded-lg border transition-all ${
                  isCurrent
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#F4F1EA]'
                    : isCompleted
                    ? 'bg-[#080E1B] border-emerald-500/35 text-[#D8E2F0] hover:border-[#D4AF37]/50'
                    : 'bg-[#080E1B]/70 border-white/8 text-[#A7B4C9] hover:border-white/20'
                } ${isDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono tracking-wider uppercase">
                  <span className={isCurrent ? 'text-[#E8C96D] font-semibold' : 'text-[#6F7E97]'}>
                    STEP {item.step}
                  </span>
                  {isCompleted && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  {item.step === 4 && !sm.storyboardApproved && hasBreakdown && (
                    <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                  )}
                </div>
                <div className="mt-0.5 text-xs font-semibold truncate">{item.short}</div>
              </button>
            );
          })}
        </nav>
      </section>

      {/* ==================== STEP 1 — ENTER STORY ==================== */}
      {sm.activeStep === 1 && (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-8 bg-[#0B1324] border border-white/10 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-widest text-[#E8C96D]">
                  STEP 1 — ENTER STORY
                </div>
                <h3 className="mt-1 font-display text-lg font-semibold text-[#F4F1EA]">
                  Complete Story or Full Screenplay
                </h3>
              </div>
              <span className="text-xs text-[#6F7E97] font-mono tabular-nums">
                {storyInput.trim() ? storyInput.trim().split(/\s+/).length : 0} words · {storyInput.length.toLocaleString()} chars
              </span>
            </div>

            {breakdownError && (
              <div className="p-4 rounded-lg bg-red-950/50 border border-red-500/40 text-xs space-y-1">
                <div className="flex items-center gap-2 font-semibold text-red-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Story Breakdown Error</span>
                </div>
                <p className="text-red-200/90 leading-relaxed">{breakdownError.message}</p>
                {breakdownError.actionRequired && (
                  <p className="text-[#E8C96D] pt-1">{breakdownError.actionRequired}</p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="sm-film-title" className="block text-xs font-medium text-[#C7D2E3]">
                  Film Title
                </label>
                <input
                  id="sm-film-title"
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="e.g., The Last Envoy of Jakarta"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#080E1B] border border-white/12 text-sm text-[#F4F1EA] placeholder:text-[#5B6880] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sm-genre" className="block text-xs font-medium text-[#C7D2E3]">
                  Genre
                </label>
                <select
                  id="sm-genre"
                  value={genreInput}
                  onChange={(e) => setGenreInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#080E1B] border border-white/12 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37]"
                >
                  {GENRE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sm-story-script" className="block text-xs font-medium text-[#C7D2E3]">
                Complete Story / Full Script
              </label>
              <textarea
                id="sm-story-script"
                value={storyInput}
                onChange={(e) => setStoryInput(e.target.value)}
                rows={13}
                placeholder="Write or paste your complete story, treatment, or full script here. Gemini will automatically structure the synopsis, three-act beats, locked Character Bible, sequential scene breakdown, shot-by-shot storyboard frames, and continuity audit—strictly faithful to your narrative."
                className="w-full min-h-[280px] px-4 py-3 rounded-lg bg-[#080E1B] border border-white/12 text-sm text-[#F4F1EA] placeholder:text-[#5B6880] leading-relaxed focus:outline-none focus:border-[#D4AF37] resize-y"
              />
            </div>

            {/* Optional Character Reference Images */}
            <div className="space-y-3 pt-2 border-t border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-[#F4F1EA]">
                    Optional Character Reference Images
                  </h4>
                  <p className="text-[11px] text-[#6F7E97]">
                    Upload JPG, PNG, or WebP portraits. Label each with the exact character name in your story to bind automatic continuity locks.
                  </p>
                </div>
                <div>
                  <input
                    ref={refFileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    multiple
                    onChange={(e) => void handleUploadCharacterRef(e.target.files)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingRef}
                    onClick={() => refFileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium text-[#E8C96D] bg-[#142038] border border-[#D4AF37]/30 hover:border-[#D4AF37]/70 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {uploadingRef ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingRef ? 'Uploading...' : 'Add Reference Image'}</span>
                  </button>
                </div>
              </div>

              {refUploadError && (
                <div className="text-xs text-red-300 bg-red-950/40 border border-red-500/30 rounded-lg px-3 py-2">
                  {refUploadError}
                </div>
              )}

              {sm.characterRefs.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {sm.characterRefs.map((refItem) => (
                    <div
                      key={refItem.id}
                      className="flex items-center gap-3 p-2.5 rounded-lg bg-[#080E1B] border border-white/10"
                    >
                      <img
                        src={refItem.portraitUrl}
                        alt={refItem.characterName}
                        className="w-12 h-12 rounded-md object-cover shrink-0 border border-white/10"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <input
                          type="text"
                          value={refItem.characterName}
                          onChange={(e) => handleRenameCharacterRef(refItem.id, e.target.value)}
                          placeholder="Character name"
                          className="w-full px-2 py-1 rounded bg-[#0B1324] border border-white/10 text-xs text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37]"
                        />
                        <div className="text-[10px] text-[#6F7E97] font-mono truncate">
                          Stored on server
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRemoveCharacterRef(refItem)}
                        title="Remove reference image"
                        className="p-1.5 text-[#6F7E97] hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Production Settings & Main CTA */}
          <div className="xl:col-span-4 space-y-5">
            <div className="bg-[#0B1324] border border-white/10 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-semibold text-[#F4F1EA] border-b border-white/10 pb-3">
                Film Format &amp; Quality
              </h3>

              {/* Target Runtime */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="sm-runtime" className="font-medium text-[#C7D2E3]">
                    Target Runtime (seconds)
                  </label>
                  <span className="font-mono text-[#E8C96D] tabular-nums">
                    {formatDurationClock(targetRuntimeSec)} ({targetRuntimeSec}s)
                  </span>
                </div>
                <input
                  id="sm-runtime"
                  type="number"
                  min={12}
                  max={300}
                  step={6}
                  value={targetRuntimeSec}
                  onChange={(e) =>
                    setTargetRuntimeSec(Math.max(12, Math.min(300, Number(e.target.value) || 36)))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-sm text-[#F4F1EA] font-mono tabular-nums focus:outline-none focus:border-[#D4AF37]"
                />
                <div className="grid grid-cols-6 gap-1.5 pt-1">
                  {[24, 36, 60, 90, 120, 180].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setTargetRuntimeSec(sec)}
                      className={`py-1 rounded text-[11px] font-mono tabular-nums border transition-colors cursor-pointer ${
                        targetRuntimeSec === sec
                          ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#E8C96D]'
                          : 'bg-[#080E1B] border-white/10 text-[#A7B4C9] hover:border-white/25'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              {/* Aspect Ratio */}
              <div className="space-y-1.5">
                <label htmlFor="sm-aspect" className="block text-xs font-medium text-[#C7D2E3]">
                  Aspect Ratio
                </label>
                <select
                  id="sm-aspect"
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as PromptAspectRatio)}
                  className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="16:9 Landscape">16:9 Landscape (Widescreen)</option>
                  <option value="9:16 Vertical">9:16 Vertical (Social / Mobile)</option>
                  <option value="2.39:1 Cinematic Anamorphic">2.39:1 Cinematic Anamorphic</option>
                </select>
                {aspectRatio === '2.39:1 Cinematic Anamorphic' && (
                  <p className="text-[11px] text-[#6F7E97]">
                    Rendered with anamorphic framing inside 16:9 native AIport MiniMax H3 output.
                  </p>
                )}
              </div>

              {/* Resolution */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#C7D2E3]">Resolution</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['480p', '720p', '1080p'] as const).map((resOpt) => (
                    <button
                      key={resOpt}
                      type="button"
                      onClick={() => {
                        setResolution(resOpt);
                        if (resOpt === '1080p' && defaultShotDurationSec > 10) {
                          setDefaultShotDurationSec(10);
                        }
                      }}
                      className={`py-2 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                        resolution === resOpt
                          ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#E8C96D]'
                          : 'bg-[#080E1B] border-white/10 text-[#A7B4C9] hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-mono font-semibold">{resOpt}</div>
                      <div className="text-[10px] text-[#6F7E97] font-mono tabular-nums">
                        {formatIdr(ratesIdr[resOpt])}/s
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Video Quality */}
              <div className="space-y-1.5">
                <label htmlFor="sm-quality" className="block text-xs font-medium text-[#C7D2E3]">
                  Video &amp; Storyboard Quality
                </label>
                <select
                  id="sm-quality"
                  value={videoQuality}
                  onChange={(e) => {
                    const nextQ = e.target.value as SpecialModeVideoQuality;
                    setVideoQuality(nextQ);
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="standard">Standard (Fast Storyboard · MiniMax H3)</option>
                  <option value="high">High (High-Detail Storyboard · MiniMax H3)</option>
                  <option value="ultra">Ultra (Master Storyboard · MiniMax H3)</option>
                </select>
              </div>

              {/* Storyboard Image Model Selector (AI Port balance; video stays on MiniMax H3) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="sm-image-model-step1"
                    className="block text-xs font-medium text-[#C7D2E3]"
                  >
                    Storyboard Image Model
                  </label>
                  {effectiveAiportBalanceIdr !== null && (
                    <span className="text-[11px] font-mono text-[#E8C96D] tabular-nums">
                      Balance: {formatIdr(effectiveAiportBalanceIdr)}
                    </span>
                  )}
                </div>
                <select
                  id="sm-image-model-step1"
                  value={activeImageModelSpec.id}
                  onChange={(e) =>
                    handleSelectImageModel(e.target.value as SpecialModeImageModelId)
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37]"
                >
                  {availableImageModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                      {m.pricingSummary ? ` · ${m.pricingSummary}` : ''}
                      {m.requiresReferenceImage ? ' · img2img' : ''}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-[#8E9EB8] leading-snug">
                  Storyboard images &amp; MiniMax H3 video use your AI Port balance (AIPORT_API_KEY). GEMINI_API_KEY is used for text, script, and prompt generation only.
                </p>
              </div>

              {/* Collapsible Advanced Settings */}
              <div className="pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="w-full flex items-center justify-between text-xs font-medium text-[#A7B4C9] hover:text-[#F4F1EA] cursor-pointer"
                >
                  <span>Advanced Production Settings</span>
                  {showAdvanced ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>

                {showAdvanced && (
                  <div className="mt-3 space-y-3 pt-3 border-t border-white/8">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="sm-shot-len" className="text-[#C7D2E3]">
                          Default Shot Duration
                        </label>
                        <span className="font-mono text-[#E8C96D] tabular-nums">
                          {effectiveDefaultShotSec}s (max {maxShotSecForRes}s)
                        </span>
                      </div>
                      <input
                        id="sm-shot-len"
                        type="range"
                        min={4}
                        max={maxShotSecForRes}
                        value={effectiveDefaultShotSec}
                        onChange={(e) => setDefaultShotDurationSec(Number(e.target.value))}
                        className="w-full accent-[#D4AF37]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="sm-camera" className="block text-xs text-[#C7D2E3]">
                        Camera Body
                      </label>
                      <select
                        id="sm-camera"
                        value={cameraBody}
                        onChange={(e) => setCameraBody(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37]"
                      >
                        {CAMERA_BODIES.map((cb) => (
                          <option key={cb} value={cb}>
                            {cb}
                          </option>
                        ))}
                      </select>
                    </div>

                    <label className="flex items-center justify-between text-xs text-[#C7D2E3] cursor-pointer">
                      <span>MiniMax H3 Native Audio</span>
                      <input
                        type="checkbox"
                        checked={soundEnabled}
                        onChange={(e) => setSoundEnabled(e.target.checked)}
                        className="accent-[#D4AF37] w-4 h-4"
                      />
                    </label>

                    <div className="space-y-1.5">
                      <span className="block text-xs text-[#C7D2E3]">Project Destination</span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setProjectTargetMode('new')}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                            projectTargetMode === 'new'
                              ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#E8C96D]'
                              : 'bg-[#080E1B] border-white/10 text-[#A7B4C9]'
                          }`}
                        >
                          New Film Project
                        </button>
                        <button
                          type="button"
                          onClick={() => setProjectTargetMode('update')}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                            projectTargetMode === 'update'
                              ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#E8C96D]'
                              : 'bg-[#080E1B] border-white/10 text-[#A7B4C9]'
                          }`}
                        >
                          Update Active
                        </button>
                      </div>
                      <p className="text-[10px] text-[#6F7E97]">
                        {projectTargetMode === 'new'
                          ? 'Keeps existing projects intact and creates a dedicated new production.'
                          : `Replaces scenes and shots inside "${project.title}".`}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Pre-run estimate (zero paid video calls yet) */}
              <div className="p-3.5 rounded-lg bg-[#080E1B] border border-white/8 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between text-[#A7B4C9]">
                  <span>Estimated Shots</span>
                  <span className="font-mono text-[#F4F1EA] tabular-nums">
                    ~{estimatedStep1Shots} shots · ~{effectiveDefaultShotSec}s each
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#A7B4C9]">
                  <span>Est. Video Batch (Step 4)</span>
                  <span className="font-mono text-[#E8C96D] tabular-nums">
                    {formatIdr(estimatedStep1CostIdr)} (~${estimatedStep1CostUsd.toFixed(2)})
                  </span>
                </div>
                <p className="text-[10px] text-[#6F7E97] pt-1 border-t border-white/8">
                  No paid video generation runs until you review and approve the storyboard in Step 3.
                </p>
              </div>

              {(backendReadiness === 'checking' || backendReadiness === 'warming') && !isGeneratingBreakdown && (
                <div className="p-3 rounded-lg bg-amber-950/35 border border-amber-500/35 text-[11px] text-amber-200 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>{backendStatusNote || 'Waiting for backend server to become ready...'}</span>
                </div>
              )}

              {backendReadiness === 'error' && !isGeneratingBreakdown && (
                <div className="p-3 rounded-lg bg-red-950/40 border border-red-500/40 text-[11px] text-red-200 flex items-center justify-between gap-2">
                  <span>{backendStatusNote || 'Backend server is still starting.'}</span>
                  <button
                    type="button"
                    onClick={() => void checkServerReadiness()}
                    className="text-[#E8C96D] font-semibold hover:underline shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={
                  isGeneratingBreakdown ||
                  isGeneratingImages ||
                  backendReadiness === 'checking' ||
                  backendReadiness === 'warming'
                }
                onClick={() => void handleGenerateFullStoryboard()}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-lg text-xs font-bold tracking-[0.08em] uppercase text-[#060911] bg-gradient-to-r from-[#F0D680] via-[#D4AF37] to-[#B99221] hover:brightness-110 transition-all shadow-lg shadow-[#D4AF37]/15 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isGeneratingBreakdown ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {breakdownProgressMessage.toLowerCase().includes('starting') ||
                      breakdownProgressMessage.toLowerCase().includes('readiness')
                        ? 'WAITING FOR SERVER...'
                        : 'ANALYZING STORY...'}
                    </span>
                  </>
                ) : backendReadiness === 'checking' || backendReadiness === 'warming' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>STARTING SERVER...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>GENERATE FULL STORYBOARD</span>
                  </>
                )}
              </button>

              {isGeneratingBreakdown && breakdownProgressMessage && (
                <p className="text-[11px] text-[#E8C96D] text-center leading-snug">
                  {breakdownProgressMessage}
                </p>
              )}

              {hasBreakdown && (
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-[#E8C96D] bg-[#142038] border border-[#D4AF37]/25 hover:border-[#D4AF37]/60 cursor-pointer"
                >
                  <span>Resume Current Storyboard ({project.storyboards.length} shots)</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ==================== STEP 2 — GENERATE FULL STORYBOARD ==================== */}
      {sm.activeStep === 2 && (
        <section className="space-y-6">
          {/* Status & Action Bar */}
          <div className="bg-[#0B1324] border border-white/10 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-widest text-[#E8C96D]">
                STEP 2 — GENERATE FULL STORYBOARD
              </div>
              <h3 className="font-display text-lg font-semibold text-[#F4F1EA]">
                {project.scenes.length} Scenes · {project.storyboards.length} Sequential Shots · {totalShotsDurationSec}s Total
              </h3>
              <div className="text-xs text-[#A7B4C9] font-mono tabular-nums">
                Storyboard frames: {shotsWithImages}/{project.storyboards.length} saved
                {shotsWithImageErrors > 0 ? ` · ${shotsWithImageErrors} failed` : ''}
                {pendingImageShots > 0 ? ` · ${pendingImageShots} pending` : ''}
                {isGeneratingImages && activeImageShotCode
                  ? ` · Rendering shot ${activeImageShotCode} (${storyboardImageModel})...`
                  : ''}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowStructureDrawer((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-[#C7D2E3] bg-[#080E1B] border border-white/12 hover:border-[#D4AF37]/40 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>{showStructureDrawer ? 'Hide Story & Cast' : 'Story Structure & Cast'}</span>
              </button>

              {isGeneratingImages ? (
                <button
                  type="button"
                  onClick={() => {
                    storyboardAbortRef.current = true;
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-amber-200 bg-amber-950/60 border border-amber-500/40 hover:bg-amber-900/60 cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Stop Image Run</span>
                </button>
              ) : (
                shotsWithImages < project.storyboards.length && (
                  <button
                    type="button"
                    onClick={() => {
                      const missingIds = project.storyboards
                        .filter((s) => !s.imageUrl)
                        .map((s) => s.id);
                      void runSequentialStoryboardImages(missingIds, {
                        imageModelOverride: storyboardImageModel,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-[#E8C96D] bg-[#142038] border border-[#D4AF37]/40 hover:border-[#D4AF37] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>
                      {shotsWithImageErrors > 0
                        ? `Resume Failed & Pending (${project.storyboards.length - shotsWithImages})`
                        : `Generate Pending Images (${project.storyboards.length - shotsWithImages})`}
                    </span>
                  </button>
                )
              )}

              <button
                type="button"
                disabled={isGeneratingImages || !hasBreakdown}
                onClick={() => setActiveStep(3)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 cursor-pointer disabled:opacity-50"
              >
                <span>Review &amp; Approve</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Image Model Configuration & Non-Billable AI Port Status Bar (keeps MiniMax H3 video untouched) */}
          <div className="bg-[#0B1324] border border-white/10 rounded-xl px-5 py-3.5 space-y-2.5">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 text-xs flex-wrap">
                <label
                  htmlFor="sm-image-model-step2"
                  className="font-medium text-[#C7D2E3] shrink-0"
                >
                  Storyboard Image Model (AI Port):
                </label>
                <select
                  id="sm-image-model-step2"
                  disabled={isGeneratingImages || isRefreshingImageModels}
                  value={activeImageModelSpec.id}
                  onChange={(e) =>
                    handleSelectImageModel(e.target.value as SpecialModeImageModelId)
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37] disabled:opacity-50 max-w-full"
                >
                  {availableImageModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id} — {m.label}
                      {m.pricingSummary ? ` (${m.pricingSummary})` : ''}
                      {m.requiresReferenceImage ? ' [img2img]' : ''}
                    </option>
                  ))}
                </select>
                {effectiveAiportBalanceIdr !== null && (
                  <span className="text-[11px] font-mono text-[#E8C96D] tabular-nums">
                    AI Port Balance: {formatIdr(effectiveAiportBalanceIdr)}
                  </span>
                )}
                <span className="text-[11px] font-mono text-[#8E9EB8]">
                  Catalog: {capabilities?.imageModelsSource === 'live' ? `live (${availableImageModels.length})` : `fallback (${availableImageModels.length})`} · Video: MiniMax H3
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0 self-start lg:self-auto">
                <button
                  type="button"
                  disabled={isRefreshingImageModels || isGeneratingImages}
                  onClick={() => void handleRefreshImageModels()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#C7D2E3] bg-[#080E1B] border border-white/12 hover:border-[#D4AF37]/50 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#D4AF37] ${isRefreshingImageModels ? 'animate-spin' : ''}`}
                  />
                  <span>{isRefreshingImageModels ? 'Refreshing...' : 'Refresh Models'}</span>
                </button>
                <button
                  type="button"
                  disabled={isCheckingImageModel || isGeneratingImages}
                  onClick={() => void handleCheckImageModelStatus()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#C7D2E3] bg-[#080E1B] border border-white/12 hover:border-[#D4AF37]/50 cursor-pointer disabled:opacity-50"
                >
                  {isCheckingImageModel ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                  )}
                  <span>
                    {isCheckingImageModel ? 'Checking...' : 'Check Status (Free)'}
                  </span>
                </button>
              </div>
            </div>

            <div className="text-[11px] text-[#8E9EB8] font-mono break-all">
              Endpoint: {activeImageModelSpec.endpoint} · {activeImageModelSpec.tierNote}
              {activeImageModelSpec.supportsImg2Img && activeImageModelSpec.img2imgModelId
                ? ` · Auto reference img2img via ${activeImageModelSpec.img2imgModelId}`
                : activeImageModelSpec.requiresReferenceImage
                ? ' · Requires character/previous-shot reference image'
                : ''}
              {shotsWithImages > 0
                ? ` · Resume keeps ${shotsWithImages} saved frame(s) untouched.`
                : ''}
            </div>

            {capabilities?.imageModelsError && (
              <div className="text-[11px] text-amber-200 bg-amber-950/35 border border-amber-500/40 rounded-lg px-3 py-2 space-y-0.5">
                <div className="font-mono text-amber-300">
                  AI Port image catalog notice ({capabilities.imageModelsError.code} · HTTP {capabilities.imageModelsError.httpStatus})
                </div>
                <p className="leading-snug">{capabilities.imageModelsError.message}</p>
                {capabilities.imageModelsError.actionRequired && (
                  <p className="text-[#E8C96D] leading-snug">
                    {capabilities.imageModelsError.actionRequired}
                  </p>
                )}
              </div>
            )}

            {imageModelCheckError && (
              <div className="text-[11px] text-red-300 bg-red-950/35 border border-red-500/35 rounded-lg px-3 py-2">
                AI Port status check failed: {imageModelCheckError}
              </div>
            )}

            {imageModelStatus && (
              <div
                className={`text-[11px] rounded-lg px-3 py-2 border space-y-1 ${
                  imageModelStatus.imageModalityAllowed === false
                    ? 'bg-red-950/35 border-red-500/40 text-red-100'
                    : imageModelStatus.lastObservedError
                    ? 'bg-amber-950/35 border-amber-500/40 text-amber-100'
                    : imageModelStatus.metadataAccessible && imageModelStatus.hasAiportKey
                    ? 'bg-[#080E1B] border-white/12 text-[#C7D2E3]'
                    : 'bg-red-950/35 border-red-500/40 text-red-100'
                }`}
              >
                <div className="font-mono text-[#E8C96D]">
                  Non-billable AI Port check · Model: {imageModelStatus.model} · AIPORT_API_KEY:{' '}
                  {imageModelStatus.hasAiportKey ? 'configured' : 'missing'} · Catalog:{' '}
                  {imageModelStatus.metadataAccessible ? imageModelStatus.modelsSource || 'live' : 'fallback'}
                  {typeof imageModelStatus.balanceIdr === 'number'
                    ? ` · Balance: ${formatIdr(imageModelStatus.balanceIdr)}`
                    : ''}
                  {imageModelStatus.imageModalityAllowed === false ? ' · Image modality: disabled' : ''}
                  {' · GEMINI_API_KEY: text/script only'}
                </div>
                <p className="leading-snug">{imageModelStatus.billingCheckNote}</p>
                {imageModelStatus.metadataError && (
                  <p className="font-mono text-[10px] text-amber-300">
                    Catalog status: HTTP {imageModelStatus.metadataError.httpStatus} ({imageModelStatus.metadataError.code}) — {imageModelStatus.metadataError.message}
                  </p>
                )}
                {imageModelStatus.lastObservedError && (
                  <p className="font-mono text-[10px] text-red-300">
                    Last image request failure: HTTP {imageModelStatus.lastObservedError.httpStatus} ({imageModelStatus.lastObservedError.code}) — {imageModelStatus.lastObservedError.message}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Progress Bar while generating storyboard frames */}
          {isGeneratingImages && (
            <div className="bg-[#0B1324] border border-[#D4AF37]/35 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 text-[#E8C96D] font-medium">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    Generating storyboard frame for shot {activeImageShotCode ?? '...'} via {storyboardImageModel} (single attempt, no auto-retry)
                  </span>
                </span>
                <span className="font-mono text-[#F4F1EA] tabular-nums">
                  {shotsWithImages} / {project.storyboards.length}
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#080E1B] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#D4AF37] to-[#F0D680] transition-all duration-300"
                  style={{
                    width: `${Math.round(
                      (shotsWithImages / Math.max(1, project.storyboards.length)) * 100
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Explicit Error Banner when image generation fails — preserves script/shot data */}
          {storyboardBannerError && (
            <div className="p-4 rounded-xl bg-red-950/50 border border-red-500/45 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 font-semibold text-red-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {storyboardBannerError.title ||
                      'Storyboard Image Generation Incomplete — Script & Shot Data Preserved'}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-emerald-300">
                  All {project.scenes.length} scenes &amp; {project.storyboards.length} shots preserved
                  {shotsWithImages > 0 ? ` · ${shotsWithImages} saved image(s) kept` : ''}
                </span>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-red-200/90 border-y border-red-500/20 py-1.5">
                {storyboardBannerError.model && (
                  <span>Model: {storyboardBannerError.model}</span>
                )}
                {storyboardBannerError.httpStatus && (
                  <span>HTTP: {storyboardBannerError.httpStatus}</span>
                )}
                {storyboardBannerError.code && <span>Code: {storyboardBannerError.code}</span>}
                {storyboardBannerError.stoppedAfterShot && (
                  <span>Stopped at shot: {storyboardBannerError.stoppedAfterShot}</span>
                )}
                {typeof storyboardBannerError.skippedCount === 'number' &&
                  storyboardBannerError.skippedCount > 0 && (
                    <span>
                      Skipped {storyboardBannerError.skippedCount} remaining shot(s) (no automatic retries sent)
                    </span>
                  )}
              </div>

              <p className="text-red-100/95 leading-relaxed">{storyboardBannerError.message}</p>
              {storyboardBannerError.actionRequired && (
                <p className="text-[#E8C96D] leading-relaxed">
                  {storyboardBannerError.actionRequired}
                </p>
              )}

              {(storyboardBannerError.rawError || storyboardBannerError.endpoint) && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowRawImageError((v) => !v)}
                    className="text-[11px] font-mono text-red-200/80 hover:text-red-100 underline cursor-pointer"
                  >
                    {showRawImageError ? 'Hide technical error detail' : 'Show technical error detail'}
                  </button>
                  {showRawImageError && (
                    <div className="mt-2 p-2.5 rounded-lg bg-[#060911]/80 border border-red-500/25 font-mono text-[10px] text-red-200/85 space-y-1 break-all">
                      {storyboardBannerError.endpoint && (
                        <div>Upstream endpoint: {storyboardBannerError.endpoint}</div>
                      )}
                      {storyboardBannerError.rawError && (
                        <div>Upstream error: {storyboardBannerError.rawError}</div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Collapsible Story Synopsis, Three-Act Structure & Auto-Locked Character Bible */}
          {showStructureDrawer && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <div className="xl:col-span-7 bg-[#0B1324] border border-white/10 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-[#F4F1EA]">
                    Synopsis &amp; Three-Act Structure
                  </h4>
                  <button
                    type="button"
                    onClick={() => onNavigate('story')}
                    className="text-xs text-[#E8C96D] hover:underline cursor-pointer"
                  >
                    Open in Story Development
                  </button>
                </div>
                <p className="text-xs text-[#C7D2E3] leading-relaxed">{project.synopsis}</p>
                {project.directorialThesis && (
                  <p className="text-[11px] text-[#A7B4C9] italic border-l-2 border-[#D4AF37]/50 pl-3">
                    {project.directorialThesis}
                  </p>
                )}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                  {(['Act I', 'Act II', 'Act III'] as const).map((actName) => {
                    const beats = project.storyBeats.filter((b) => b.act === actName);
                    return (
                      <div
                        key={actName}
                        className="p-3 rounded-lg bg-[#080E1B] border border-white/8 space-y-2"
                      >
                        <div className="text-[11px] font-mono font-semibold text-[#E8C96D]">
                          {actName} —{' '}
                          {actName === 'Act I'
                            ? 'Setup'
                            : actName === 'Act II'
                            ? 'Confrontation'
                            : 'Resolution'}
                        </div>
                        {beats.map((b) => (
                          <div key={b.id} className="space-y-0.5 text-[11px]">
                            <div className="font-medium text-[#F4F1EA]">{b.title}</div>
                            <p className="text-[#8E9EB8] leading-snug">{b.summary}</p>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="xl:col-span-5 bg-[#0B1324] border border-white/10 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-[#F4F1EA] inline-flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#D4AF37]" />
                    <span>Auto-Locked Character Bible ({project.characters.length})</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => onNavigate('characters')}
                    className="text-xs text-[#E8C96D] hover:underline cursor-pointer"
                  >
                    Open Bible
                  </button>
                </div>
                <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
                  {project.characters.map((ch) => (
                    <div
                      key={ch.id}
                      className="flex items-start gap-3 p-3 rounded-lg bg-[#080E1B] border border-white/8"
                    >
                      {ch.portraitUrl ? (
                        <img
                          key={`${ch.id}:${ch.portraitUrl}`}
                          src={ch.portraitUrl}
                          alt={ch.name}
                          className="w-11 h-11 rounded-md object-cover shrink-0 border border-[#D4AF37]/30"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-md bg-[#142038] border border-white/10 flex items-center justify-center text-xs font-display text-[#E8C96D] shrink-0">
                          {ch.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 space-y-0.5 text-[11px]">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-[#F4F1EA] truncate">{ch.name}</span>
                          <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
                        </div>
                        <div className="text-[#E8C96D]">{ch.role} · {ch.ageAndBuild}</div>
                        <p className="text-[#8E9EB8] line-clamp-2">{ch.wardrobeLock}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Sequential Storyboard Grid Grouped by Scene */}
          <div className="space-y-6">
            {scenesWithShots.map(({ scene, shots, cast }) => (
              <div
                key={scene.id}
                className="bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-3.5 bg-[#080E1B] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-[#E8C96D]">
                        SCENE {scene.sceneNumber}
                      </span>
                      <span className="font-semibold text-[#F4F1EA]">{scene.slugline}</span>
                      <span className="text-[#6F7E97]">·</span>
                      <span className="font-mono text-[#A7B4C9] tabular-nums">
                        {shots.length} shot(s) · {scene.durationSec}s
                      </span>
                      <span className="text-[#6F7E97]">·</span>
                      <span className="text-[#A7B4C9]">Out: {scene.transitionOut}</span>
                    </div>
                    <div className="text-[11px] text-[#8E9EB8]">
                      Cast: {cast.length > 0 ? cast.map((c) => c.name).join(', ') : 'None assigned'} · Lighting: {scene.lightingKey}
                    </div>
                  </div>
                </div>

                <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {shots.map((shot) => {
                    const isThisLoading =
                      retryingShotId === shot.id ||
                      (isGeneratingImages && activeImageShotCode === shot.shotCode);
                    const approval = shot.approvalStatus ?? 'pending';

                    return (
                      <article
                        key={shot.id}
                        className="rounded-lg bg-[#080E1B] border border-white/10 overflow-hidden flex flex-col justify-between"
                      >
                        <div>
                          {/* Visual Frame Area */}
                          <div
                            className={`relative w-full bg-[#060911] border-b border-white/8 overflow-hidden ${
                              sm.aspectRatio === '9:16 Vertical'
                                ? 'aspect-[9/16] max-h-[340px]'
                                : 'aspect-video'
                            }`}
                          >
                            {shot.imageUrl ? (
                              <img
                                src={shot.imageUrl}
                                alt={`Scene ${scene.sceneNumber} Shot ${shot.shotCode}`}
                                onError={() => handleBrokenShotImage(shot.id)}
                                className="w-full h-full object-cover"
                              />
                            ) : isThisLoading ? (
                              <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center">
                                <Loader2 className="w-6 h-6 text-[#D4AF37] animate-spin" />
                                <span className="text-xs text-[#E8C96D] font-medium">
                                  Generating frame {shot.shotCode}...
                                </span>
                              </div>
                            ) : shot.imageError ? (
                              <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-4 text-center bg-red-950/20">
                                <AlertTriangle className="w-5 h-5 text-red-400" />
                                <span className="text-[11px] font-semibold text-red-300">
                                  {shot.imageErrorCode === 'GEMINI_IMAGE_QUOTA_EXCEEDED' ||
                                  isLegacyGeminiImageModelId(shot.imageModel)
                                    ? 'Previous Quota Error — Retry with AI Port'
                                    : shot.imageErrorStatus === 402 ||
                                      shot.imageErrorCode === 'INSUFFICIENT_BALANCE'
                                    ? 'Insufficient Balance (402)'
                                    : shot.imageErrorStatus === 403 ||
                                      shot.imageErrorCode === 'AIPORT_MODALITY_NOT_ALLOWED'
                                    ? 'Image Modality Disabled (403)'
                                    : shot.imageErrorStatus === 429 ||
                                      shot.imageErrorCode === 'PROVIDER_RATE_LIMIT'
                                    ? 'Rate Limit / Spend Cap (429)'
                                    : shot.imageErrorCode === 'MISSING_IMAGE_ASSET'
                                    ? 'Image Asset Missing'
                                    : 'Image Generation Failed'}
                                </span>
                                {shot.imageModel && (
                                  <span className="text-[10px] font-mono text-red-200/70">
                                    {shot.imageModel}
                                  </span>
                                )}
                                <p className="text-[10px] text-red-200/80 line-clamp-3">
                                  {shot.imageError}
                                </p>
                              </div>
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-4 text-center">
                                <ImageIcon className="w-5 h-5 text-[#5B6880]" />
                                <span className="text-[11px] text-[#6F7E97]">
                                  Pending — not generated yet
                                </span>
                              </div>
                            )}

                            <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#060911]/85 border border-[#D4AF37]/40 text-[11px] font-mono font-semibold text-[#E8C96D]">
                              {shot.shotCode}
                            </div>
                            <div className="absolute top-2 right-2 px-2 py-0.5 rounded bg-[#060911]/85 border border-white/15 text-[10px] font-mono text-[#F4F1EA] tabular-nums">
                              {shot.durationSec}s
                            </div>
                          </div>

                          {/* Shot Metadata */}
                          <div className="p-3.5 space-y-2 text-xs">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-mono text-[#A7B4C9]">
                                {shot.shotSize} · {shot.cameraAngle} · {shot.lensMm}
                              </span>
                              <span
                                className={`font-medium capitalize ${
                                  approval === 'approved'
                                    ? 'text-emerald-400'
                                    : approval === 'revision'
                                    ? 'text-amber-400'
                                    : 'text-[#8E9EB8]'
                                }`}
                              >
                                {approval}
                              </span>
                            </div>

                            <p className="text-[#F4F1EA] leading-relaxed text-[12px]">
                              {shot.compositionSubject}
                            </p>

                            {shot.physicalAction && (
                              <p className="text-[11px] text-[#A7B4C9] leading-snug">
                                <span className="text-[#6F7E97]">Action:</span> {shot.physicalAction}
                              </p>
                            )}
                            {shot.characterPositions && (
                              <p className="text-[11px] text-[#8E9EB8] leading-snug">
                                <span className="text-[#6F7E97]">Blocking:</span>{' '}
                                {shot.characterPositions}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="px-3.5 py-2.5 border-t border-white/8 flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#6F7E97] truncate">{shot.cameraVector}</span>
                          <button
                            type="button"
                            disabled={isThisLoading || isGeneratingImages}
                            onClick={() => void handleRetrySingleShotImage(shot.id)}
                            className="inline-flex items-center gap-1 text-[#E8C96D] hover:underline shrink-0 cursor-pointer disabled:opacity-45"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>{shot.imageUrl ? 'Regenerate' : 'Retry Image'}</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ==================== STEP 3 — REVIEW & APPROVE ==================== */}
      {sm.activeStep === 3 && (
        <section className="space-y-6">
          {/* Approval Gate Summary */}
          <div className="bg-[#0B1324] border border-[#D4AF37]/30 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-widest text-[#E8C96D]">
                STEP 3 — REVIEW &amp; APPROVE
              </div>
              <h3 className="font-display text-lg font-semibold text-[#F4F1EA]">
                Continuity Audit &amp; Storyboard Approval Gate
              </h3>
              <p className="text-xs text-[#A7B4C9]">
                Verify character appearance, wardrobe, locations, props, positions, physical actions, camera direction, and transitions before unlocking paid AIport MiniMax H3 video generation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={isRunningAudit}
                onClick={() => void executeContinuityAudit(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-white/12 hover:border-[#D4AF37]/50 cursor-pointer disabled:opacity-50"
              >
                {isRunningAudit ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                )}
                <span>{isRunningAudit ? 'Auditing...' : 'Re-Run Continuity Audit'}</span>
              </button>

              {sm.storyboardApproved ? (
                <button
                  type="button"
                  onClick={() => setActiveStep(4)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold text-[#060911] bg-gradient-to-r from-emerald-300 to-emerald-400 hover:brightness-105 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Approved — Open Video Generator</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!allShotsHaveImages}
                  onClick={handleApproveStoryboardGate}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold text-[#060911] bg-gradient-to-r from-[#F0D680] via-[#D4AF37] to-[#B99221] hover:brightness-110 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Check className="w-4 h-4" />
                  <span>Approve Storyboard &amp; Continue</span>
                </button>
              )}
            </div>
          </div>

          {!allShotsHaveImages && (
            <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {project.storyboards.length - shotsWithImages} of {project.storyboards.length}{' '}
                  storyboard image(s) are still missing. Every shot requires a generated visual reference before approving storyboard completion.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveStep(2)}
                className="text-[#E8C96D] font-semibold hover:underline cursor-pointer"
              >
                Return to Step 2 — Generate Missing Images
              </button>
            </div>
          )}

          {/* Continuity Audit Results */}
          <div className="bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div className="font-semibold text-[#F4F1EA] inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
                  <span>Continuity Health:</span>
                  <span className="font-mono text-[#E8C96D] tabular-nums">
                    {typeof sm.continuityHealthPercent === 'number'
                      ? `${sm.continuityHealthPercent}%`
                      : 'Pending'}
                  </span>
                </div>
                <span className="text-emerald-400 font-mono tabular-nums">
                  {verifiedCount} Verified
                </span>
                <span className="text-amber-400 font-mono tabular-nums">
                  {reviewCount} Review
                </span>
                <span className="text-red-400 font-mono tabular-nums">
                  {conflictCount} Conflict
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-[11px]">
                {(['all', 'Conflict', 'Review', 'Verified'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setAuditFilter(tab)}
                    className={`px-2.5 py-1 rounded border cursor-pointer ${
                      auditFilter === tab
                        ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#E8C96D]'
                        : 'bg-[#080E1B] border-white/10 text-[#A7B4C9]'
                    }`}
                  >
                    {tab === 'all' ? 'All' : tab}
                  </button>
                ))}
              </div>
            </div>

            {sm.continuityWarning && (
              <div className="px-5 py-2.5 bg-amber-950/30 border-b border-amber-500/25 text-[11px] text-amber-200">
                Audit note: {sm.continuityWarning}
              </div>
            )}

            <div className="divide-y divide-white/8 max-h-[360px] overflow-y-auto">
              {filteredFindings.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#6F7E97]">
                  {isRunningAudit
                    ? 'Running continuity inspection across scenes, shots, and locked characters...'
                    : 'No findings match this filter.'}
                </div>
              ) : (
                filteredFindings.map((f: ContinuityFinding) => (
                  <div key={f.id} className="px-5 py-3 flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="text-[11px] font-mono text-[#8E9EB8]">
                        {f.sceneNumber === 'Bible' ? 'Character Bible' : `Scene ${f.sceneNumber}`} · {f.category}
                      </div>
                      <div className="text-xs font-medium text-[#F4F1EA]">{f.title}</div>
                      <p className="text-[11px] text-[#A7B4C9] leading-relaxed">{f.detail}</p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        f.severity === 'Verified'
                          ? 'text-emerald-400'
                          : f.severity === 'Review'
                          ? 'text-amber-400'
                          : 'text-red-400'
                      }`}
                    >
                      {f.severity}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Per-Shot Approval & Video Prompt Review */}
          <div className="bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
              <h4 className="text-sm font-semibold text-[#F4F1EA]">
                Shot Approval &amp; Animation Prompt Inspection ({project.storyboards.length} shots)
              </h4>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={handleApproveAllShots}
                  className="text-[#E8C96D] font-medium hover:underline cursor-pointer"
                >
                  Mark All Approved
                </button>
                {sm.storyboardApproved && (
                  <button
                    type="button"
                    onClick={() => patchSpecialMode({ storyboardApproved: false })}
                    className="text-[#A7B4C9] hover:text-red-300 cursor-pointer"
                  >
                    Revoke Approval
                  </button>
                )}
              </div>
            </div>

            <div className="divide-y divide-white/8">
              {scenesWithShots.map(({ scene, shots }) =>
                shots.map((shot) => {
                  const status = shot.approvalStatus ?? 'pending';
                  const isEditing = editingPromptShotId === shot.id;
                  return (
                    <div
                      key={shot.id}
                      className="p-4 flex flex-col md:flex-row md:items-start gap-4"
                    >
                      <div className="w-full md:w-44 aspect-video rounded-md overflow-hidden bg-[#060911] border border-white/10 shrink-0">
                        {shot.imageUrl ? (
                          <img
                            src={shot.imageUrl}
                            alt={`Shot ${shot.shotCode}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px] text-red-300 p-2 text-center">
                            Missing storyboard image
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#E8C96D]">
                            SC-{scene.sceneNumber} / {shot.shotCode}
                          </span>
                          <span className="text-[#A7B4C9] font-mono">
                            {shot.shotSize} · {shot.cameraAngle} · {shot.durationSec}s
                          </span>
                        </div>
                        <p className="text-[#F4F1EA]">{shot.compositionSubject}</p>
                        {isEditing ? (
                          <div className="space-y-1.5 pt-1">
                            <textarea
                              rows={3}
                              value={shot.videoPrompt || ''}
                              onChange={(e) => handleUpdateShotVideoPrompt(shot.id, e.target.value)}
                              className="w-full px-3 py-2 rounded bg-[#080E1B] border border-[#D4AF37]/50 text-xs text-[#F4F1EA] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setEditingPromptShotId(null)}
                              className="text-[11px] text-[#E8C96D] hover:underline cursor-pointer"
                            >
                              Done editing motion prompt
                            </button>
                          </div>
                        ) : (
                          <p className="text-[11px] text-[#8E9EB8]">
                            <span className="text-[#6F7E97]">Motion prompt:</span>{' '}
                            {shot.videoPrompt || shot.physicalAction}{' '}
                            <button
                              type="button"
                              onClick={() => setEditingPromptShotId(shot.id)}
                              className="ml-1 text-[#E8C96D] hover:underline cursor-pointer"
                            >
                              Edit
                            </button>
                          </p>
                        )}
                      </div>

                      <div className="flex md:flex-col items-center md:items-end gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSetShotApproval(shot.id, 'approved')}
                          className={`px-3 py-1.5 rounded text-[11px] font-semibold border cursor-pointer ${
                            status === 'approved'
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                              : 'bg-[#080E1B] border-white/12 text-[#A7B4C9] hover:border-emerald-400/50'
                          }`}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetShotApproval(shot.id, 'revision')}
                          className={`px-3 py-1.5 rounded text-[11px] font-medium border cursor-pointer ${
                            status === 'revision'
                              ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                              : 'bg-[#080E1B] border-white/12 text-[#A7B4C9] hover:border-amber-400/50'
                          }`}
                        >
                          Revision
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>
      )}

      {/* ==================== STEP 4 — GENERATE VIDEO ==================== */}
      {sm.activeStep === 4 && (
        <section className="space-y-6">
          {!sm.storyboardApproved && (
            <div className="p-5 rounded-xl bg-amber-950/40 border border-amber-500/45 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 text-xs">
                <div className="flex items-center gap-2 font-semibold text-amber-200">
                  <Lock className="w-4 h-4" />
                  <span>Storyboard Approval Required Before Video Generation</span>
                </div>
                <p className="text-amber-100/80">
                  To protect your AIport MiniMax H3 credits, paid video rendering is locked until you approve the completed storyboard in Step 3.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveStep(3)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] cursor-pointer"
              >
                Go to Step 3 — Review &amp; Approve
              </button>
            </div>
          )}

          {/* Engine & Batch Controls */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-7 bg-[#0B1324] border border-white/10 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-widest text-[#E8C96D]">
                    STEP 4 — GENERATE VIDEO
                  </div>
                  <h3 className="mt-1 font-display text-lg font-semibold text-[#F4F1EA]">
                    Controlled Batch Video Queue
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-[#A7B4C9]">
                  minimax-h3-multimodal · {sm.resolution} · {mapPromptAspectToAiportAspect(sm.aspectRatio)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    {
                      id: 'all',
                      title: 'GENERATE ALL SCENES',
                      sub: `${project.scenes.length} scene(s) · full production`,
                      disabled: false,
                    },
                    {
                      id: 'first5',
                      title: 'GENERATE FIRST 5 SCENES',
                      sub: `Scenes 01–${String(Math.min(5, project.scenes.length)).padStart(2, '0')}`,
                      disabled: false,
                    },
                    {
                      id: 'next5',
                      title: 'GENERATE NEXT 5 SCENES',
                      sub:
                        project.scenes.length > 5
                          ? `Scenes 06–${String(Math.min(10, project.scenes.length)).padStart(2, '0')}`
                          : 'Requires > 5 scenes',
                      disabled: project.scenes.length <= 5,
                    },
                    {
                      id: 'selected',
                      title: 'GENERATE SELECTED SCENES',
                      sub: `${sm.selectedSceneIds.length} selected`,
                      disabled: false,
                    },
                  ] as { id: SpecialModeBatchMode; title: string; sub: string; disabled: boolean }[]
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    disabled={mode.disabled || isBatchRunning}
                    onClick={() => patchSpecialMode({ batchMode: mode.id })}
                    className={`text-left p-3.5 rounded-lg border transition-all ${
                      sm.batchMode === mode.id
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#F4F1EA]'
                        : 'bg-[#080E1B] border-white/10 text-[#C7D2E3] hover:border-white/25'
                    } ${mode.disabled || isBatchRunning ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <div className="text-xs font-bold tracking-wide">{mode.title}</div>
                    <div className="mt-0.5 text-[11px] text-[#8E9EB8] font-mono">{mode.sub}</div>
                  </button>
                ))}
              </div>

              {sm.batchMode === 'selected' && (
                <div className="p-3.5 rounded-lg bg-[#080E1B] border border-white/10 space-y-2 max-h-[220px] overflow-y-auto">
                  <div className="flex items-center justify-between text-[11px] text-[#A7B4C9] pb-1 border-b border-white/8">
                    <span>Select scenes to include in this batch:</span>
                    <button
                      type="button"
                      onClick={() =>
                        patchSpecialMode({
                          selectedSceneIds:
                            sm.selectedSceneIds.length === project.scenes.length
                              ? []
                              : project.scenes.map((s) => s.id),
                        })
                      }
                      className="text-[#E8C96D] hover:underline cursor-pointer"
                    >
                      {sm.selectedSceneIds.length === project.scenes.length
                        ? 'Clear all'
                        : 'Select all'}
                    </button>
                  </div>
                  {scenesWithShots.map(({ scene, shots }) => {
                    const checked = sm.selectedSceneIds.includes(scene.id);
                    const doneInScene = shots.filter((sh) =>
                      Boolean(sm.shotClipIds[sh.id] || findCompletedClipForShot(sh, serverClips, sm.shotClipIds))
                    ).length;
                    return (
                      <label
                        key={scene.id}
                        className="flex items-center justify-between gap-3 py-1 text-xs cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isBatchRunning}
                            onChange={() => handleToggleSceneCheckbox(scene.id)}
                            className="accent-[#D4AF37]"
                          />
                          <span className="font-mono text-[#E8C96D]">SC-{scene.sceneNumber}</span>
                          <span className="text-[#F4F1EA] truncate">{scene.slugline}</span>
                        </span>
                        <span className="font-mono text-[11px] text-[#8E9EB8] tabular-nums shrink-0">
                          {doneInScene}/{shots.length} done · {scene.durationSec}s
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="text-[11px] text-[#8E9EB8] leading-relaxed bg-[#080E1B] border border-white/8 rounded-lg p-3">
                Queue safety: shots submit sequentially <strong className="text-[#F4F1EA]">1 at a time</strong> via AIport MiniMax H3 Multimodal using each shot&apos;s generated storyboard image and only that scene&apos;s locked character portraits. Every dispatch checks live server jobs first so completed or in-progress shots are never billed twice.
              </div>
            </div>

            {/* Cost & Progress Control Panel */}
            <div className="xl:col-span-5 bg-[#0B1324] border border-white/10 rounded-xl p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <h4 className="text-sm font-semibold text-[#F4F1EA]">Batch Estimate &amp; Credits</h4>
                  <button
                    type="button"
                    disabled={isSyncingMedia}
                    onClick={() => void syncProjectMediaAndJobs(true)}
                    className="inline-flex items-center gap-1 text-[11px] text-[#E8C96D] hover:underline cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${isSyncingMedia ? 'animate-spin' : ''}`} />
                    <span>Sync Jobs</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-[#080E1B] border border-white/8">
                    <div className="text-[11px] text-[#8E9EB8]">Target Shots</div>
                    <div className="mt-1 font-display text-xl font-bold text-[#F4F1EA] tabular-nums">
                      {targetShotsForBatch.length}
                    </div>
                    <div className="text-[10px] text-[#6F7E97] font-mono tabular-nums">
                      {batchCompletedCount} done · {batchRemainingShots.length} left
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#080E1B] border border-white/8">
                    <div className="text-[11px] text-[#8E9EB8]">Failed Shots</div>
                    <div
                      className={`mt-1 font-display text-xl font-bold tabular-nums ${
                        batchFailedCount > 0 ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {batchFailedCount}
                    </div>
                    <div className="text-[10px] text-[#6F7E97] font-mono tabular-nums">
                      {batchTotalDurationSec}s total batch
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs bg-[#080E1B] border border-white/8 rounded-lg p-3.5">
                  <div className="flex items-center justify-between text-[#A7B4C9]">
                    <span>Est. Remaining Cost ({batchRemainingDurationSec}s)</span>
                    <span className="font-mono font-semibold text-[#E8C96D] tabular-nums">
                      {formatIdr(batchEstRemainingIdr)} (~${batchEstRemainingUsd.toFixed(2)})
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#A7B4C9]">
                    <span>Actual Credits Used</span>
                    <span className="font-mono text-[#F4F1EA] tabular-nums">
                      {formatIdr(actualCreditsUsedIdr)}
                    </span>
                  </div>
                  {typeof videoStatus?.minimax?.balanceIdr === 'number' && (
                    <div className="flex items-center justify-between text-[#A7B4C9]">
                      <span>AIport Live Balance</span>
                      <span className="font-mono text-emerald-400 tabular-nums">
                        {formatIdr(videoStatus.minimax.balanceIdr)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Overall Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#A7B4C9]">Batch Completion</span>
                    <span className="font-mono text-[#F4F1EA] tabular-nums">
                      {targetShotsForBatch.length > 0
                        ? Math.round((batchCompletedCount / targetShotsForBatch.length) * 100)
                        : 0}
                      % ({batchCompletedCount}/{targetShotsForBatch.length})
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#080E1B] overflow-hidden border border-white/8">
                    <div
                      className="h-full bg-gradient-to-r from-[#D4AF37] to-emerald-400 transition-all duration-300"
                      style={{
                        width: `${
                          targetShotsForBatch.length > 0
                            ? Math.round((batchCompletedCount / targetShotsForBatch.length) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  {isBatchRunning && currentVideoShot && (
                    <div className="text-[11px] text-[#E8C96D] flex items-center gap-1.5 pt-1">
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span className="truncate">
                        Scene {currentVideoScene?.sceneNumber ?? '--'} · Shot{' '}
                        {currentVideoShot.shotCode}: {activeVideoPhase}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                {isBatchRunning ? (
                  <button
                    type="button"
                    onClick={() => {
                      videoAbortRef.current = true;
                      setActiveVideoPhase('Pausing after current check...');
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-lg text-xs font-bold uppercase tracking-wider text-amber-100 bg-amber-950/70 border border-amber-500/50 hover:bg-amber-900/70 cursor-pointer"
                  >
                    <Pause className="w-4 h-4" />
                    <span>Pause Remaining Shots</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={
                      !sm.storyboardApproved ||
                      batchRemainingShots.length === 0 ||
                      isAssembling
                    }
                    onClick={() =>
                      void runSequentialVideoQueue(batchRemainingShots.map((s) => s.id))
                    }
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-lg text-xs font-bold uppercase tracking-wider text-[#060911] bg-gradient-to-r from-[#F0D680] via-[#D4AF37] to-[#B99221] hover:brightness-110 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Play className="w-4 h-4" />
                    <span>
                      {batchPaused && batchRemainingShots.length > 0
                        ? `RESUME REMAINING (${batchRemainingShots.length} SHOTS)`
                        : batchRemainingShots.length === 0 && targetShotsForBatch.length > 0
                        ? 'ALL BATCH SHOTS COMPLETED'
                        : batchButtonLabel}
                    </span>
                  </button>
                )}

                {orderedCompletedClips.length >= 1 && (
                  <button
                    type="button"
                    onClick={() => setActiveStep(5)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-[#D4AF37]/30 hover:border-[#D4AF37]/70 cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>
                      Proceed to Step 5 — Final Film ({orderedCompletedClips.length} clip
                      {orderedCompletedClips.length === 1 ? '' : 's'})
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {batchBannerError && (
            <div className="p-4 rounded-xl bg-red-950/50 border border-red-500/45 text-xs space-y-1">
              <div className="flex items-center gap-2 font-semibold text-red-300">
                <XCircle className="w-4 h-4 shrink-0" />
                <span>Video Queue Notice</span>
              </div>
              <p className="text-red-100/90">{batchBannerError.message}</p>
              {batchBannerError.actionRequired && (
                <p className="text-[#E8C96D]">{batchBannerError.actionRequired}</p>
              )}
            </div>
          )}

          {batchSuccessNote && (
            <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-xs flex flex-wrap items-center justify-between gap-3">
              <span className="text-emerald-200 font-medium inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>{batchSuccessNote}</span>
              </span>
              <button
                type="button"
                onClick={() => setActiveStep(5)}
                className="text-[#E8C96D] font-semibold hover:underline cursor-pointer"
              >
                Open Final Film →
              </button>
            </div>
          )}

          {/* Shot Render Status Table */}
          <div className="bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between text-xs">
              <span className="font-semibold text-[#F4F1EA]">
                Sequential Shot Queue ({targetShotsForBatch.length} shots in selected batch)
              </span>
              <span className="text-[#6F7E97] font-mono tabular-nums">
                {orderedCompletedClips.length}/{project.storyboards.length} total project clips completed
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#080E1B] text-[#A7B4C9] border-b border-white/8">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Scene / Shot</th>
                    <th className="py-2.5 px-4 font-medium">Visual Action</th>
                    <th className="py-2.5 px-4 font-medium text-right">Duration</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Credits</th>
                    <th className="py-2.5 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {targetShotsForBatch.map((shot) => {
                    const scene = project.scenes.find((s) => s.id === shot.sceneId);
                    const clip =
                      (sm.shotClipIds[shot.id] ? clipMapById.get(sm.shotClipIds[shot.id]) : undefined) ??
                      findCompletedClipForShot(shot, serverClips, sm.shotClipIds);
                    const activeServerJob = serverJobs.find(
                      (j) =>
                        j.sceneId === shot.sceneId &&
                        j.shotCode.toUpperCase() === shot.shotCode.toUpperCase() &&
                        (j.status === 'queued' || j.status === 'in_progress')
                    );
                    const errText = sm.shotErrors[shot.id];
                    const isRendering = activeVideoShotId === shot.id || Boolean(activeServerJob);
                    const isDone = Boolean(clip || sm.shotClipIds[shot.id]);
                    const credits = sm.shotCreditsIdr[shot.id] ?? clip?.creditsUsedIdr;

                    return (
                      <tr key={shot.id} className="hover:bg-white/[0.02]">
                        <td className="py-3 px-4 font-mono whitespace-nowrap">
                          <span className="text-[#E8C96D] font-semibold">
                            SC-{scene?.sceneNumber ?? '--'}
                          </span>{' '}
                          <span className="text-[#F4F1EA]">{shot.shotCode}</span>
                        </td>
                        <td className="py-3 px-4 max-w-[340px]">
                          <div className="text-[#F4F1EA] truncate">{shot.compositionSubject}</div>
                          {errText && !isDone && (
                            <div className="text-[10px] text-red-300 mt-0.5 truncate" title={errText}>
                              {errText}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#C7D2E3]">
                          {shot.durationSec}s
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {isDone ? (
                            <span className="text-emerald-400 font-medium">Completed</span>
                          ) : isRendering ? (
                            <span className="inline-flex items-center gap-1.5 text-[#E8C96D] font-medium">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>Rendering</span>
                            </span>
                          ) : errText ? (
                            <span className="text-red-400 font-medium">Failed</span>
                          ) : (
                            <span className="text-[#6F7E97]">Queued</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#A7B4C9]">
                          {typeof credits === 'number' ? formatIdr(credits) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isDone && clip ? (
                            <a
                              href={clip.downloadUrl}
                              download
                              className="text-[#E8C96D] hover:underline text-[11px]"
                            >
                              Download Clip
                            </a>
                          ) : errText && !isBatchRunning && sm.storyboardApproved ? (
                            <button
                              type="button"
                              onClick={() => void runSequentialVideoQueue([shot.id])}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:underline cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Retry Shot</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#5B6880]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* ==================== STEP 5 — FINAL FILM ==================== */}
      {sm.activeStep === 5 && (
        <section className="space-y-6">
          <div className="bg-[#0B1324] border border-white/10 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-widest text-[#E8C96D]">
                STEP 5 — FINAL FILM
              </div>
              <h3 className="font-display text-xl font-semibold text-[#F4F1EA]">
                Automatic Final Film Assembly (FFmpeg)
              </h3>
              <p className="text-xs text-[#A7B4C9]">
                {orderedCompletedClips.length} of {project.storyboards.length} sequential shot clips ready for theatrical MP4 concatenation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-white/15 hover:border-[#D4AF37]/60 cursor-pointer"
              >
                <Video className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Open Video Library</span>
              </button>

              <button
                type="button"
                disabled={orderedCompletedClips.length < 2 || isAssembling || isBusy}
                onClick={() =>
                  void executeFinalFilmAssembly(orderedCompletedClips.map((item) => item.clip.id))
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold text-[#060911] bg-gradient-to-r from-[#F0D680] via-[#D4AF37] to-[#B99221] hover:brightness-110 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {isAssembling ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Assembling MP4...</span>
                  </>
                ) : (
                  <>
                    <Clapperboard className="w-3.5 h-3.5" />
                    <span>
                      {activeFinalFilm ? 'Re-Assemble Final Film' : 'Assemble Final Film MP4'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          {assemblyError && (
            <div className="p-4 rounded-xl bg-red-950/50 border border-red-500/45 text-xs text-red-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{assemblyError}</span>
            </div>
          )}

          {orderedCompletedClips.length < 2 && !activeFinalFilm ? (
            <div className="bg-[#0B1324] border border-white/10 rounded-xl p-10 text-center space-y-3">
              <Film className="w-10 h-10 text-[#D4AF37]/70 mx-auto" />
              <h4 className="font-display text-lg text-[#F4F1EA]">
                At Least 2 Completed Clips Required for Assembly
              </h4>
              <p className="text-xs text-[#A7B4C9] max-w-md mx-auto leading-relaxed">
                You currently have {orderedCompletedClips.length} completed shot clip
                {orderedCompletedClips.length === 1 ? '' : 's'}. Generate at least 2 sequential clips in Step 4 and Special Mode will assemble them automatically with FFmpeg.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setActiveStep(4)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#E8C96D] bg-[#142038] border border-[#D4AF37]/35 hover:border-[#D4AF37] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Return to Step 4 — Generate Video</span>
                </button>
              </div>
            </div>
          ) : activeFinalFilm ? (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-8 bg-[#0B1324] border border-[#D4AF37]/30 rounded-xl overflow-hidden">
                <video
                  key={activeFinalFilm.id}
                  controls
                  playsInline
                  src={activeFinalFilm.streamUrl}
                  className="w-full aspect-video bg-black"
                />
              </div>

              <div className="xl:col-span-4 bg-[#0B1324] border border-white/10 rounded-xl p-6 flex flex-col justify-between space-y-5">
                <div className="space-y-4">
                  <div>
                    <div className="text-[11px] font-mono uppercase text-emerald-400">
                      Master MP4 Ready
                    </div>
                    <h4 className="mt-1 font-display text-lg font-bold text-[#F4F1EA]">
                      {activeFinalFilm.title}
                    </h4>
                  </div>

                  <div className="space-y-2 text-xs bg-[#080E1B] border border-white/8 rounded-lg p-4">
                    <div className="flex justify-between text-[#A7B4C9]">
                      <span>Total Duration</span>
                      <span className="font-mono text-[#F4F1EA] tabular-nums">
                        {formatDurationClock(activeFinalFilm.totalDurationSec)} (
                        {activeFinalFilm.totalDurationSec}s)
                      </span>
                    </div>
                    <div className="flex justify-between text-[#A7B4C9]">
                      <span>Completed Clips</span>
                      <span className="font-mono text-[#F4F1EA] tabular-nums">
                        {activeFinalFilm.clipIds.length} shot(s)
                      </span>
                    </div>
                    <div className="flex justify-between text-[#A7B4C9]">
                      <span>Aspect Ratio</span>
                      <span className="font-mono text-[#F4F1EA]">{activeFinalFilm.aspectRatio}</span>
                    </div>
                    <div className="flex justify-between text-[#A7B4C9]">
                      <span>File Size</span>
                      <span className="font-mono text-[#F4F1EA] tabular-nums">
                        {formatBytesMb(activeFinalFilm.fileSizeBytes)}
                      </span>
                    </div>
                  </div>

                  {activeFinalFilm.shotCodes.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] text-[#8E9EB8]">Assembled Shot Sequence</div>
                      <div className="text-[11px] font-mono text-[#E8C96D] leading-relaxed">
                        {activeFinalFilm.shotCodes.join(' → ')}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  <a
                    href={activeFinalFilm.downloadUrl}
                    download
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-xs font-bold uppercase tracking-wider text-[#060911] bg-gradient-to-r from-[#F0D680] via-[#D4AF37] to-[#B99221] hover:brightness-110"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download MP4</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => onNavigate('library')}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-white/12 hover:border-[#D4AF37]/50 cursor-pointer"
                  >
                    <span>Open Video Library</span>
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Ordered Completed Clip Strip */}
          {orderedCompletedClips.length > 0 && (
            <div className="bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/10 text-xs font-semibold text-[#F4F1EA]">
                Ordered Completed Clips ({orderedCompletedClips.length})
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {orderedCompletedClips.map(({ scene, shot, clip }, idx) => (
                  <div
                    key={clip.id}
                    className="p-3 rounded-lg bg-[#080E1B] border border-white/10 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-[#E8C96D] font-semibold">
                        #{idx + 1} · SC-{scene.sceneNumber} / {shot.shotCode}
                      </span>
                      <span className="text-[#A7B4C9] tabular-nums">{clip.durationSec}s</span>
                    </div>
                    <video
                      controls
                      preload="metadata"
                      src={clip.streamUrl}
                      className="w-full aspect-video rounded bg-black"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
