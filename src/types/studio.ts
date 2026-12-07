export type ModuleId =
  | 'dashboard'
  | 'special'
  | 'story'
  | 'characters'
  | 'scenes'
  | 'storyboard'
  | 'dialogue'
  | 'choreography'
  | 'continuity'
  | 'prompts'
  | 'timeline'
  | 'library';

export type AspectRatioSpec = '2.39:1 Anamorphic' | '1.85:1 Theatrical' | '16:9 UHD' | '9:16 Vertical';
export type FrameRateSpec = '24fps' | '23.976fps' | '30fps' | '48fps HFR';

export interface StoryBeat {
  id: string;
  act: 'Act I' | 'Act II' | 'Act III';
  title: string;
  beatType: string;
  summary: string;
  emotionalTone: string;
  targetMinutes: number;
  linkedSceneIds: string[];
}

export interface CharacterContinuityLockState {
  isLocked: boolean;
  identityLocked: boolean;
  appearanceLocked: boolean;
  wardrobeLocked: boolean;
  voicePersonalityLocked: boolean;
  lockedAt?: string;
  lastUnlockedAt?: string;
}

export interface CharacterProfile {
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
  continuityLock?: CharacterContinuityLockState;
}

export interface SceneSpec {
  id: string;
  sceneNumber: string;
  slugline: string;
  intExt: 'INT.' | 'EXT.' | 'INT./EXT.';
  location: string;
  timeOfDay: 'NIGHT' | 'BLUE HOUR' | 'DAY' | 'DAWN' | 'DUSK';
  synopsis: string;
  cameraBody: string;
  lensMm: string;
  cameraMovement: string;
  lightingKey: string;
  colorLut: string;
  atmosphere: string;
  durationSec: number;
  transitionOut: 'Cut' | 'Dissolve 24f' | 'L-Cut' | 'Smash Cut';
  characterIds: string[];
  propsRequired: string[];
}

export interface StoryboardShot {
  id: string;
  sceneId: string;
  shotCode: string;
  shotSize: 'EWS' | 'WS' | 'MS' | 'MCU' | 'CU' | 'ECU' | 'OTS';
  cameraAngle: 'Eye Level' | 'Low Angle' | 'High Angle' | 'Dutch 8°' | 'Overhead';
  lensMm: string;
  durationSec: number;
  imageUrl?: string;
  compositionSubject: string;
  cameraVector: string;
  framingNotes: string;
  characterPositions?: string;
  physicalAction?: string;
  videoPrompt?: string;
  approvalStatus?: 'pending' | 'approved' | 'revision';
  imageError?: string;
  imageErrorCode?: string;
  imageErrorStatus?: number;
  imageModel?: string;
}

export interface DialogueLine {
  id: string;
  sceneId: string;
  characterId: string;
  parenthetical: string;
  line: string;
  subtext: string;
  pauseAfterSec: number;
  voiceDirection: string;
}

export interface ChoreographyBeat {
  id: string;
  sceneId: string;
  timecodeStart: string;
  timecodeEnd: string;
  subject: string;
  physicalAction: string;
  cameraCounterMove: string;
  intensity: 'Subtle' | 'Measured' | 'Dynamic' | 'High-Kinetic';
  safetyAndVfxNote: string;
  stageOrigin: { x: number; y: number };
  stageTarget: { x: number; y: number };
}

export interface ContinuityLock {
  id: string;
  sceneId: string;
  wardrobeVerified: boolean;
  propsVerified: boolean;
  lightingKelvin: string;
  weatherState: string;
  supervisorNote: string;
  status: 'Verified' | 'Review' | 'Conflict';
}

export type VideoEngineTarget =
  | 'AIport MiniMax H3 Multimodal'
  | 'Kling V3'
  | 'Kling V2.6'
  | 'Kling V2.5 Turbo'
  | 'BigModel MiniMax H3'
  | 'BigModel Grok Video 1.5'
  | 'Google Veo'
  | 'Gemini Omni'
  | 'Genie 4'
  | 'Seedance 2.5'
  | 'Future API Connector'
  | 'Veo / Gemini Omni'
  | 'Runway Gen-4 Cinema'
  | 'Kling Pro 2.0'
  | 'Sora Studio'
  | 'Universal Cinema JSON';

export type VideoProviderId = 'aiport' | 'kling' | 'bigmodel' | 'google_free_tier';

export type PromptAspectRatio =
  | '9:16 Vertical'
  | '16:9 Landscape'
  | '2.39:1 Cinematic Anamorphic';

export type VideoApiConnectionState =
  | 'free_tier_unavailable'
  | 'prompt_only'
  | 'not_configured'
  | 'configured_untested'
  | 'connected'
  | 'error';

export interface VideoApiDiagnostics {
  model: string;
  sdkMethod: string;
  upstreamRequest: Record<string, unknown>;
  upstreamHttpStatus?: number;
  upstreamResponseBody?: unknown;
}

export interface VideoApiErrorInfo {
  code: string;
  httpStatus?: number;
  message: string;
  rawError?: string;
  actionRequired?: string;
  diagnostics?: VideoApiDiagnostics;
}

export interface UsageEvent {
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

export interface GoogleVideoModelAuditItem {
  model: string;
  label: string;
  capability: string;
  freeTierEligible: boolean;
  mp4DownloadSupported: boolean;
  tierRequirement: string;
  note: string;
}

export interface BigModelModelPricingSpec {
  id: string;
  label: string;
  ratesPerSecUsd: Record<string, number>;
  minDurationSec: number;
  maxDurationSec: number;
  defaultResolution: string;
  isFallback?: boolean;
}

export interface KlingModelPricingSpec {
  id: string;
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

export interface AiportProviderStatus {
  id: 'aiport';
  tier: 'Standard';
  label: string;
  model: string;
  endpoint: string;
  hasApiKey: boolean;
  authMode?: 'missing' | 'bearer_api_key';
  keyVerified: boolean;
  connectionState: VideoApiConnectionState;
  statusLabel: string;
  testedAt: string | null;
  lastError: VideoApiErrorInfo | null;
  balanceIdr?: number | null;
  lowBalanceThresholdIdr?: number | null;
  supportedResolutions: string[];
  supportedAspectRatios: string[];
  minDurationSec: number;
  maxDurationSec: number;
  maxDuration1080pSec: number;
  maxReferenceImages: number;
  supportsTextToVideo: boolean;
  supportsImageToVideo: boolean;
  supportsNativeAudio: boolean;
  ratesPerSecIdr: Record<'480p' | '720p' | '1080p', number>;
}

export interface KlingProviderStatus {
  id: 'kling';
  tier?: 'Premium';
  label: string;
  model: string;
  endpoint: string;
  hasApiKey: boolean;
  authMode?: 'missing' | 'bearer_api_key';
  keyVerified: boolean;
  connectionState: VideoApiConnectionState;
  statusLabel: string;
  testedAt: string | null;
  lastError: VideoApiErrorInfo | null;
  supportedResolutions: string[];
  supportedAspectRatios: string[];
  minDurationSec: number;
  maxDurationSec: number;
  supportsTextToVideo: boolean;
  supportsImageToVideo: boolean;
  supportsNativeAudio: boolean;
  pricing?: Record<string, KlingModelPricingSpec>;
}

export interface BigModelProviderStatus {
  id: 'bigmodel';
  label: string;
  model: string;
  fallbackModel?: string;
  endpoint: string;
  hasApiKey: boolean;
  keyVerified: boolean;
  connectionState: VideoApiConnectionState;
  statusLabel?: string;
  testedAt: string | null;
  lastError: VideoApiErrorInfo | null;
  supportedResolutions: string[];
  supportedAspectRatios: string[];
  minDurationSec: number;
  maxDurationSec: number;
  supportsImageToVideo: boolean;
  maxAllowedBalanceUsd: number;
  liveBalanceUsd?: number | null;
  pricing?: Record<string, BigModelModelPricingSpec>;
}

export interface VideoApiStatusResponse {
  promptOnlyMode?: boolean;
  freeVideoAvailable?: boolean;
  videoGenerationAvailable?: boolean;
  activeProvider?: VideoProviderId;
  keyVerified?: boolean;
  statusLabel?: string;
  minimaxStatusLabel?: string;
  klingStatusLabel?: string;
  bigmodelStatusLabel?: string;
  provider?: string;
  baseUrl?: string;
  requiredEnvVars?: string[];
  hasApiKey: boolean;
  hasAiportKey?: boolean;
  hasKlingKey?: boolean;
  hasBigmodelKey?: boolean;
  hasGeminiKey?: boolean;
  connectionState: VideoApiConnectionState;
  testedAt: string | null;
  lastError: VideoApiErrorInfo | null;
  model: string;
  minimax?: AiportProviderStatus;
  kling?: KlingProviderStatus;
  bigmodel?: BigModelProviderStatus;
  modelAudit?: GoogleVideoModelAuditItem[];
  ffmpegAvailable: boolean;
  activeJobsCount: number;
  limits: {
    minDurationSec: number;
    maxDurationSec: number;
    maxChainDurationSec: number;
    maxReferenceImages: number;
    defaultFrameRate?: number;
    defaultResolution?: string;
    defaultAspectRatio?: string;
    outputFormat?: string;
    supportedResolutions: string[];
    supportedAspectRatios: string[];
    maxConcurrentJobs: number;
  };
  ledger: {
    monthlyCreditAllowance: number;
    creditsConsumed: number;
    remainingCredits: number;
    totalClipsGenerated: number;
    totalFilmsAssembled: number;
    totalSecondsRendered: number;
    totalFailedRequests: number;
    recentEvents: UsageEvent[];
  };
}

export interface RenderedVideoClip {
  id: string;
  projectId: string;
  sceneId: string;
  shotCode: string;
  provider?: VideoProviderId;
  engine: string;
  model: string;
  generationMode?: 'text2video' | 'image2video';
  audioEnabled?: boolean;
  aspectRatio: string;
  resolution: string;
  frameRate?: string;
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

export interface AssembledFilm {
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

export interface VideoGenerationJob {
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
  error: VideoApiErrorInfo | null;
  clip: RenderedVideoClip | null;
}

export interface VideoEngineCapability {
  id:
    | 'AIport MiniMax H3 Multimodal'
    | 'Kling V3'
    | 'Kling V2.6'
    | 'Kling V2.5 Turbo'
    | 'BigModel MiniMax H3'
    | 'BigModel Grok Video 1.5'
    | 'Google Veo'
    | 'Gemini Omni'
    | 'Genie 4'
    | 'Future API Connector';
  providerId: VideoProviderId | 'prompt_only';
  tier?: 'Standard' | 'Premium' | 'Fallback' | 'Unavailable' | 'Blueprint';
  label: string;
  modelId?: string;
  isFallback?: boolean;
  supportsTextToVideo?: boolean;
  supportsNativeAudio?: boolean;
  apiStatus:
    | 'MINIMAX CONNECTED'
    | 'AIPORT_API_KEY NOT SET'
    | 'MINIMAX KEY UNTESTED'
    | 'MINIMAX AUTH ERROR'
    | 'KLING CONNECTED'
    | 'KLING_API_KEY NOT SET'
    | 'KLING KEY UNTESTED'
    | 'KLING AUTH ERROR'
    | 'BIGMODEL CONNECTED'
    | 'BIGMODEL_API_KEY NOT SET'
    | 'BIGMODEL KEY UNTESTED'
    | 'BIGMODEL AUTH ERROR'
    | 'BigModel.io Ready'
    | 'API Key Required'
    | 'Prompt-Only Mode'
    | 'Paid Only (Unavailable)'
    | 'Not Connected'
    | 'Key Untested'
    | 'Connected'
    | 'Error';
  availabilityNote: string;
  allowedShotDurationsSec: number[];
  maxSingleGenerationSec: number;
  supportsEndingFrameReference: boolean;
  supportedAspectRatios: PromptAspectRatio[];
  supportedResolutions?: ('480p' | '720p' | '1080p' | '4k')[];
  estimatedCreditsPerSec: number;
}

export interface ProductionShotSpec {
  shotIndex: number;
  shotCode: string;
  sceneId: string;
  sceneNumber: string;
  slugline: string;
  timecodeStart: string;
  timecodeEnd: string;
  durationSec: number;
  shotType: string;
  prompt: string;
  negativePrompt: string;
  continuityLocks: {
    characters: {
      id: string;
      name: string;
      identityLock: string;
      wardrobeLock: string;
      hairstyleLock: string;
      voicePersonalityLock?: string;
      keyProps?: string[];
      isLocked?: boolean;
      hasPortrait?: boolean;
    }[];
    location: string;
    lighting: string;
    props: string[];
    actionContinuity: string;
  };
  referenceImageIdentifiers: {
    characterPortraitIds: string[];
    referencePlateIds: string[];
    previousShotEndingFrameRef: string | null;
  };
  qcStatus: 'Prompt Ready' | 'Marked for Revision' | 'Pending API Render' | 'Marked for Regeneration';
}

export interface QueuedPromptPackage {
  id: string;
  createdAt: string;
  projectId: string;
  sceneId: string;
  shotId: string;
  shotCode: string;
  engine: VideoEngineTarget;
  aspectRatio: AspectRatioSpec | PromptAspectRatio;
  durationSec: number;
  targetFilmDurationSec?: number;
  totalShots?: number;
  productionMode?: 'Single Shot' | 'Full Film Production';
  masterPrompt: string;
  negativePrompt: string;
  estimatedCredits: number;
  cloudDestinationUri: string;
  dispatchState: 'Prompt-Only Mode (Ready)' | 'Awaiting Video API Connection' | 'Draft Saved';
}

export interface StudioReferencePlate {
  id: string;
  title: string;
  category: 'Key Still' | 'Storyboard Plate' | 'Character Reference';
  sceneRef: string;
  resolution: string;
  imageUrl: string;
  notes: string;
}

export type SpecialModeVideoQuality = 'standard' | 'high' | 'ultra';
export type SpecialModeImageModelId = string;
export type SpecialModeBatchMode = 'all' | 'first5' | 'next5' | 'selected';
export type SpecialModeStep = 1 | 2 | 3 | 4 | 5;

export interface SpecialModeCharacterRef {
  id: string;
  characterName: string;
  portraitUrl: string;
  fileName: string;
}

export interface SpecialModeState {
  activeStep: SpecialModeStep;
  storyText: string;
  targetRuntimeSec: number;
  aspectRatio: PromptAspectRatio;
  resolution: '480p' | '720p' | '1080p';
  videoQuality: SpecialModeVideoQuality;
  storyboardImageModel?: SpecialModeImageModelId;
  defaultShotDurationSec: number;
  soundEnabled: boolean;
  characterRefs: SpecialModeCharacterRef[];
  storyboardGeneratedAt?: string;
  storyboardCompleted: boolean;
  storyboardApproved: boolean;
  storyboardApprovedAt?: string;
  continuityFindings: ContinuityFinding[];
  continuityHealthPercent?: number;
  continuityCheckedAt?: string;
  continuitySource?: 'gemini' | 'deterministic';
  continuityWarning?: string;
  batchMode: SpecialModeBatchMode;
  selectedSceneIds: string[];
  shotJobIds: Record<string, string>;
  shotClipIds: Record<string, string>;
  shotErrors: Record<string, string>;
  shotCreditsIdr: Record<string, number>;
  lastAssembledClipKey?: string;
  finalFilm?: AssembledFilm | null;
}

export interface FilmProject {
  id: string;
  title: string;
  genre: string;
  director: string;
  producer: string;
  aspectRatio: AspectRatioSpec;
  frameRate: FrameRateSpec;
  targetRuntimeMin: number;
  videoProvider?: 'aiport' | 'kling' | 'bigmodel';
  videoEngine?: VideoEngineCapability['id'];
  heroStillUrl: string;
  logline: string;
  synopsis: string;
  directorialThesis: string;
  storyBeats: StoryBeat[];
  characters: CharacterProfile[];
  scenes: SceneSpec[];
  storyboards: StoryboardShot[];
  dialogue: DialogueLine[];
  choreography: ChoreographyBeat[];
  continuityLocks: ContinuityLock[];
  queuedPrompts: QueuedPromptPackage[];
  referencePlates: StudioReferencePlate[];
  specialMode?: SpecialModeState;
}

export interface ContinuityFinding {
  id: string;
  severity: 'Conflict' | 'Review' | 'Verified';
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
}
