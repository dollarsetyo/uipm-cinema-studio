import {
  FilmProject,
  ProductionShotSpec,
  PromptAspectRatio,
  SceneSpec,
  StoryboardShot,
  VideoEngineCapability,
  VideoEngineTarget,
} from '../types/studio';
import {
  SOVEREIGN_ACCORD_CHARACTER_IDS,
  isCosmiconProject,
  resolveCharacterLockState,
} from './continuityEngine';

function getLockedSceneCast(project: FilmProject, scene: SceneSpec | undefined) {
  if (!scene) return [];
  const isCosmicon = isCosmiconProject(project);
  return project.characters.filter(
    (c) =>
      scene.characterIds.includes(c.id) &&
      resolveCharacterLockState(c).isLocked &&
      (!isCosmicon || !SOVEREIGN_ACCORD_CHARACTER_IDS.has(c.id))
  );
}

function getSceneReferencePlates(project: FilmProject, scene: SceneSpec | undefined) {
  if (!scene) return [];
  return project.referencePlates.filter((p) => {
    const matchesScene = p.sceneRef.includes(scene.sceneNumber) || p.sceneRef === 'All Scenes';
    if (!matchesScene) return false;
    if (p.category === 'Character Reference' && p.sceneRef === 'All Scenes') {
      const lowerTitle = p.title.toLowerCase();
      const belongsToAbsentCharacter = project.characters.some(
        (ch) => !scene.characterIds.includes(ch.id) && lowerTitle.includes(ch.name.toLowerCase())
      );
      if (belongsToAbsentCharacter) return false;
    }
    return true;
  });
}

export const PROMPT_ASPECT_RATIOS: PromptAspectRatio[] = [
  '9:16 Vertical',
  '16:9 Landscape',
  '2.39:1 Cinematic Anamorphic',
];

export const FINAL_DURATION_OPTIONS: { label: string; seconds: number }[] = [
  { label: '8 seconds', seconds: 8 },
  { label: '15 seconds', seconds: 15 },
  { label: '30 seconds', seconds: 30 },
  { label: '1 minute', seconds: 60 },
  { label: '2 minutes', seconds: 120 },
  { label: '5 minutes', seconds: 300 },
  { label: '10 minutes', seconds: 600 },
  { label: '20 minutes', seconds: 1200 },
  { label: '30 minutes', seconds: 1800 },
];

export const VIDEO_ENGINE_NOT_CONNECTED_BANNER = 'AIPORT_API_KEY NOT SET';
export const FREE_VIDEO_NOT_AVAILABLE_BANNER = 'FREE VIDEO GENERATION NOT AVAILABLE';
export const MINIMAX_CONNECTED_BANNER = 'MINIMAX CONNECTED';
export const VIDEO_ENGINE_CONNECTED_BANNER = 'KLING CONNECTED';
export const BIGMODEL_CONNECTED_BANNER = 'BIGMODEL CONNECTED';

export const DEFAULT_PRODUCTION_SPECS = {
  aspectRatio: '16:9 Landscape' as PromptAspectRatio,
  resolution: '720p' as const,
  frameRate: '24fps' as const,
  outputFormat: 'MP4' as const,
  engineId: 'AIport MiniMax H3 Multimodal' as VideoEngineCapability['id'],
};

export const VIDEO_ENGINE_REGISTRY: VideoEngineCapability[] = [
  {
    id: 'AIport MiniMax H3 Multimodal',
    providerId: 'aiport',
    tier: 'Standard',
    modelId: 'minimax-h3-multimodal',
    supportsTextToVideo: true,
    supportsNativeAudio: true,
    label: 'AIport · MiniMax H3 Multimodal (Standard)',
    apiStatus: 'AIPORT_API_KEY NOT SET',
    availabilityNote:
      'Standard Video Engine via AIport (minimax-h3-multimodal on POST https://aiport.id/v1/video/multimodal). Supports prompt-only or multimodal up to 9 image_urls, 4–15s clips (4–10s at 1080p) at 480p (Rp 370/s), 720p (Rp 463/s), or 1080p (Rp 925/s).',
    allowedShotDurationsSec: [4, 5, 6, 8, 10, 12, 15],
    maxSingleGenerationSec: 15,
    supportsEndingFrameReference: true,
    supportedAspectRatios: ['16:9 Landscape', '9:16 Vertical'],
    supportedResolutions: ['480p', '720p', '1080p'],
    estimatedCreditsPerSec: 0.025,
  },
  {
    id: 'Kling V3',
    providerId: 'kling',
    tier: 'Premium',
    modelId: 'kling-v3',
    supportsTextToVideo: true,
    supportsNativeAudio: true,
    label: 'Kling AI · Kling V3 (Premium)',
    apiStatus: 'KLING_API_KEY NOT SET',
    availabilityNote:
      'Premium Kling Open Platform generator (kling-v3 on api-singapore.klingai.com) supporting Text-to-Video, Image-to-Video, native audio (sound on/off), 5s/10s clips at 720p (std) or 1080p (pro).',
    allowedShotDurationsSec: [5, 10],
    maxSingleGenerationSec: 10,
    supportsEndingFrameReference: true,
    supportedAspectRatios: ['16:9 Landscape', '9:16 Vertical'],
    supportedResolutions: ['720p', '1080p'],
    estimatedCreditsPerSec: 0.084,
  },
  {
    id: 'Kling V2.6',
    providerId: 'kling',
    modelId: 'kling-v2-6',
    supportsTextToVideo: true,
    supportsNativeAudio: true,
    label: 'Kling AI · Kling V2.6 (Native Audio)',
    apiStatus: 'KLING_API_KEY NOT SET',
    availabilityNote:
      'Kling Open Platform kling-v2-6 supporting Text-to-Video, Image-to-Video, native synchronized audio (sound on/off), 5s/10s clips at 720p (std) or 1080p (pro).',
    allowedShotDurationsSec: [5, 10],
    maxSingleGenerationSec: 10,
    supportsEndingFrameReference: true,
    supportedAspectRatios: ['16:9 Landscape', '9:16 Vertical'],
    supportedResolutions: ['720p', '1080p'],
    estimatedCreditsPerSec: 0.07,
  },
  {
    id: 'Kling V2.5 Turbo',
    providerId: 'kling',
    modelId: 'kling-v2-5-turbo',
    supportsTextToVideo: true,
    supportsNativeAudio: false,
    label: 'Kling AI · Kling V2.5 Turbo (Fast)',
    apiStatus: 'KLING_API_KEY NOT SET',
    availabilityNote:
      'High-speed silent Kling model (kling-v2-5-turbo) supporting Text-to-Video & Image-to-Video, 5s/10s clips at 720p (std) or 1080p (pro). Native audio not supported on this model.',
    allowedShotDurationsSec: [5, 10],
    maxSingleGenerationSec: 10,
    supportsEndingFrameReference: true,
    supportedAspectRatios: ['16:9 Landscape', '9:16 Vertical'],
    supportedResolutions: ['720p', '1080p'],
    estimatedCreditsPerSec: 0.062,
  },
  {
    id: 'BigModel MiniMax H3',
    providerId: 'bigmodel',
    modelId: 'minimax-h3',
    isFallback: true,
    supportsTextToVideo: false,
    supportsNativeAudio: false,
    label: 'BigModel.io · MiniMax H3 (Fallback)',
    apiStatus: 'BIGMODEL_API_KEY NOT SET',
    availabilityNote:
      'Optional BigModel.io fallback (minimax-h3 on POST https://bigmodel.io/v1/videos) supporting Image-to-Video & up to 9 references, 5–15s clips at 480p ($0.02/s) or 720p ($0.03/s). Capped at USD 0.10.',
    allowedShotDurationsSec: [5, 6, 8, 10, 12, 15],
    maxSingleGenerationSec: 15,
    supportsEndingFrameReference: true,
    supportedAspectRatios: ['16:9 Landscape', '9:16 Vertical'],
    supportedResolutions: ['480p', '720p'],
    estimatedCreditsPerSec: 0.02,
  },
  {
    id: 'BigModel Grok Video 1.5',
    providerId: 'bigmodel',
    modelId: 'grok-imagine-video-1.5',
    isFallback: true,
    supportsTextToVideo: false,
    supportsNativeAudio: false,
    label: 'BigModel.io · Grok Imagine Video 1.5 (Fallback)',
    apiStatus: 'BIGMODEL_API_KEY NOT SET',
    availabilityNote:
      'Optional BigModel.io fallback (grok-imagine-video-1.5, $0.07/s at 480p/720p). Never used automatically; blocked if estimated cost exceeds the USD 0.10 balance cap.',
    allowedShotDurationsSec: [1, 4, 5, 6, 8, 10, 12, 15],
    maxSingleGenerationSec: 15,
    supportsEndingFrameReference: true,
    supportedAspectRatios: ['16:9 Landscape', '9:16 Vertical'],
    supportedResolutions: ['480p', '720p'],
    estimatedCreditsPerSec: 0.07,
  },
  {
    id: 'Google Veo',
    providerId: 'google_free_tier',
    label: 'Google Veo (Paid Tier Only)',
    apiStatus: 'Paid Only (Unavailable)',
    availabilityNote:
      'Legacy Veo preview endpoints (veo-3.1-*) were shut down in Gemini API and current Veo / Gemini Omni endpoints have no free tier. Requires billing; disabled in Free Tier Only mode.',
    allowedShotDurationsSec: [4, 5, 6, 8, 10],
    maxSingleGenerationSec: 10,
    supportsEndingFrameReference: true,
    supportedAspectRatios: ['16:9 Landscape', '9:16 Vertical', '2.39:1 Cinematic Anamorphic'],
    estimatedCreditsPerSec: 0,
  },
  {
    id: 'Gemini Omni',
    providerId: 'google_free_tier',
    label: 'Gemini Omni Flash (gemini-omni-1.2-flash)',
    apiStatus: 'Paid Only (Unavailable)',
    availabilityNote:
      'Official Google video generation & editing model (gemini-omni-1.2-flash). Paid API key required — returns 403/429 on free-tier keys; not called in Free Tier Only mode.',
    allowedShotDurationsSec: [5, 8, 10, 12, 15],
    maxSingleGenerationSec: 15,
    supportsEndingFrameReference: true,
    supportedAspectRatios: ['16:9 Landscape', '9:16 Vertical', '2.39:1 Cinematic Anamorphic'],
    estimatedCreditsPerSec: 0,
  },
  {
    id: 'Genie 4',
    providerId: 'google_free_tier',
    label: 'Genie 4 (models/genie-4 · Live World)',
    apiStatus: 'Paid Only (Unavailable)',
    availabilityNote:
      'Real-time 720p @ 24fps interactive WebRTC stream via Live Interactions API. Paid API key required and does not output downloadable MP4 files.',
    allowedShotDurationsSec: [4, 6, 8, 10],
    maxSingleGenerationSec: 10,
    supportsEndingFrameReference: false,
    supportedAspectRatios: ['16:9 Landscape'],
    estimatedCreditsPerSec: 0,
  },
  {
    id: 'Future API Connector',
    providerId: 'prompt_only',
    label: 'Universal Cinema Pipeline (Prompt Blueprint)',
    apiStatus: 'Prompt-Only Mode',
    availabilityNote:
      'Active free-tier UIPM Prompt Engine profile with full TXT/JSON production blueprint export and continuity-locked shot breakdown.',
    allowedShotDurationsSec: [5, 6, 8, 10, 15],
    maxSingleGenerationSec: 15,
    supportsEndingFrameReference: true,
    supportedAspectRatios: ['16:9 Landscape', '9:16 Vertical', '2.39:1 Cinematic Anamorphic'],
    estimatedCreditsPerSec: 0,
  },
];

export function resolveEngineStatusLabel(
  engineId: VideoEngineCapability['id'],
  apiStatus?: {
    minimax?: {
      hasApiKey?: boolean;
      keyVerified?: boolean;
      connectionState?: string;
      statusLabel?: string;
    };
    kling?: {
      hasApiKey?: boolean;
      keyVerified?: boolean;
      connectionState?: string;
      statusLabel?: string;
      authMode?: string;
    };
    bigmodel?: {
      hasApiKey?: boolean;
      keyVerified?: boolean;
      connectionState?: string;
      statusLabel?: string;
    };
    hasAiportKey?: boolean;
    hasKlingKey?: boolean;
    hasBigmodelKey?: boolean;
  } | null
): VideoEngineCapability['apiStatus'] {
  if (engineId === 'AIport MiniMax H3 Multimodal') {
    const m = apiStatus?.minimax;
    if (m?.connectionState === 'connected' && m.keyVerified) return 'MINIMAX CONNECTED';
    if (m?.connectionState === 'error') return 'MINIMAX AUTH ERROR';
    if (m?.hasApiKey || apiStatus?.hasAiportKey) return 'MINIMAX KEY UNTESTED';
    return 'AIPORT_API_KEY NOT SET';
  }
  if (engineId === 'Kling V3' || engineId === 'Kling V2.6' || engineId === 'Kling V2.5 Turbo') {
    const k = apiStatus?.kling;
    if (k?.connectionState === 'connected' && k.keyVerified) return 'KLING CONNECTED';
    if (k?.connectionState === 'error') return 'KLING AUTH ERROR';
    if (k?.hasApiKey || apiStatus?.hasKlingKey) return 'KLING KEY UNTESTED';
    return 'KLING_API_KEY NOT SET';
  }
  if (engineId === 'BigModel MiniMax H3' || engineId === 'BigModel Grok Video 1.5') {
    const b = apiStatus?.bigmodel;
    if (b?.connectionState === 'connected' && b.keyVerified) return 'BIGMODEL CONNECTED';
    if (b?.connectionState === 'error') return 'BIGMODEL AUTH ERROR';
    if (b?.hasApiKey || apiStatus?.hasBigmodelKey) return 'BIGMODEL KEY UNTESTED';
    return 'BIGMODEL_API_KEY NOT SET';
  }
  if (engineId === 'Future API Connector') {
    return 'Prompt-Only Mode';
  }
  return 'Paid Only (Unavailable)';
}

export function getEngineCapability(engineId: VideoEngineTarget): VideoEngineCapability {
  return (
    VIDEO_ENGINE_REGISTRY.find((e) => e.id === engineId) ?? VIDEO_ENGINE_REGISTRY[0]
  );
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface CompiledPromptResult {
  masterPrompt: string;
  negativePrompt: string;
  apiPayloadJson: string;
  estimatedCredits: number;
}

export function compileVideoPrompt(
  project: FilmProject,
  scene: SceneSpec,
  shot: StoryboardShot | undefined,
  engine: VideoEngineTarget,
  emphasis: 'Balanced Cinema' | 'Camera Rig Priority' | 'Character Lock Priority'
): CompiledPromptResult {
  const cast = getLockedSceneCast(project, scene);
  const lock = project.continuityLocks.find((l) => l.sceneId === scene.id);
  const beats = project.choreography.filter((b) => b.sceneId === scene.id);

  const castDescriptors = cast
    .map((c) => `${c.name} (${c.visualLockPrompt}; wearing ${c.wardrobeLock}; hair ${c.hairAndMakeupLock})`)
    .join('; ');

  const choreographyCue =
    beats.length > 0
      ? beats.map((b) => `${b.subject}: ${b.physicalAction} [Camera: ${b.cameraCounterMove}]`).join(' | ')
      : scene.synopsis;

  const shotFraming = shot
    ? `${shot.shotSize} (${shot.cameraAngle}, ${shot.lensMm} lens), ${shot.compositionSubject}. Camera motion: ${shot.cameraVector}`
    : `${scene.lensMm}, ${scene.cameraMovement}`;

  const continuityBlock = lock
    ? `Color temp ${lock.lightingKelvin}, atmosphere ${lock.weatherState}`
    : `Lighting ${scene.lightingKey}, atmosphere ${scene.atmosphere}`;

  const engineSuffix = `Photorealistic motion picture capture (${engine}), ${project.aspectRatio}, ${project.frameRate}, natural 180-degree shutter, ${scene.colorLut}.`;

  const orderedSegments =
    emphasis === 'Camera Rig Priority'
      ? [
          `[OPTICS & RIG] ${shotFraming} on ${scene.cameraBody}.`,
          `[SETTING] ${scene.slugline} — ${scene.location}.`,
          castDescriptors ? `[CAST LOCKS] ${castDescriptors}.` : '',
          `[ACTION] ${choreographyCue}.`,
          `[CONTINUITY] ${continuityBlock}.`,
          engineSuffix,
        ]
      : emphasis === 'Character Lock Priority'
      ? [
          castDescriptors ? `[CHARACTER CONTINUITY LOCK] ${castDescriptors}.` : '',
          `[ACTION & PERFORMANCE] ${choreographyCue}.`,
          `[SETTING & FRAMING] ${scene.slugline}; ${shotFraming}.`,
          `[LIGHTING & LUT] ${continuityBlock}.`,
          engineSuffix,
        ]
      : [
          `[SCENE] ${scene.slugline} (${scene.location}).`,
          `[SHOT & CAMERA] ${shotFraming}.`,
          castDescriptors ? `[CAST] ${castDescriptors}.` : '',
          `[CHOREOGRAPHY] ${choreographyCue}.`,
          `[LIGHTING & ATMOSPHERE] ${continuityBlock}.`,
          engineSuffix,
        ];

  const masterPrompt = orderedSegments.filter(Boolean).join(' ');
  const negativePrompt =
    'morphing faces, inconsistent wardrobe, changing hairstyle, missing props, extra limbs, neon cyberpunk glow, plastic skin texture, jittering camera, text watermark, split-screen frame, low-resolution compression artifacts';

  const duration = shot?.durationSec ?? scene.durationSec;
  const estimatedCredits = 0;

  const payload = {
    studio: 'UIPM CINEMATIC AI STUDIO',
    owner: 'Universal Institute of Professional Management',
    videoEngine: 'Google AI Studio (Free Tier Only — Free MP4 Video Unavailable)',
    targetEngine: engine,
    projectTitle: project.title,
    sceneNumber: scene.sceneNumber,
    shotCode: shot?.shotCode ?? 'MASTER',
    format: {
      aspectRatio: project.aspectRatio,
      frameRate: project.frameRate,
      durationSec: duration,
      outputFormat: 'MP4',
      cameraBody: scene.cameraBody,
      lensMm: shot?.lensMm ?? scene.lensMm,
    },
    prompts: {
      positive: masterPrompt,
      negative: negativePrompt,
    },
    continuityLock: lock ?? null,
    storageTarget: `uipm-vault://${project.id}/sc${scene.sceneNumber}-${shot?.shotCode ?? 'master'}.mp4`,
  };

  return {
    masterPrompt,
    negativePrompt,
    apiPayloadJson: JSON.stringify(payload, null, 2),
    estimatedCredits,
  };
}

export interface FullFilmProductionPlan {
  aspectRatio: PromptAspectRatio;
  engineSpec: VideoEngineCapability;
  targetFilmDurationSec: number;
  targetFilmDurationLabel: string;
  individualShotDurationSec: number;
  isFullFilmMode: boolean;
  totalRequiredShots: number;
  totalPlannedSeconds: number;
  estimatedCredits: number;
  estimatedStorageMb: number;
  masterNegativePrompt: string;
  shots: ProductionShotSpec[];
  autoAssemblyPipeline: {
    outputContainer: string;
    frameRate: string;
    lutNormalization: string;
    audioSyncTrackCount: number;
    stitchingMethod: string;
    qcRetryPolicy: string;
  };
  exportJson: string;
}

const SHOT_CADENCE_TEMPLATES = [
  { shotType: 'EWS Establishing', angle: 'High Angle', vector: 'Slow architectural push-in' },
  { shotType: 'MS Coverage', angle: 'Eye Level', vector: 'Measured Steadicam track' },
  { shotType: 'OTS Dialogue', angle: 'Eye Level', vector: 'Subtle rack focus across foreground shoulder' },
  { shotType: 'CU Reaction', angle: 'Eye Level', vector: 'Locked 85mm prime hold' },
  { shotType: 'Insert Prop Detail', angle: 'Low Angle', vector: 'Macro dolly glide across surface' },
];

export interface CinematicPromptTemplate {
  id: string;
  name: string;
  category: 'Genre & Atmosphere' | 'Kinetic & Sci-Fi' | 'Prestige Drama';
  summary: string;
  recommendedAspectRatio: PromptAspectRatio;
  recommendedEngineId: VideoEngineCapability['id'];
  recommendedShotDurationSec: number;
  recommendedEmphasis: 'Balanced Cinema' | 'Camera Rig Priority' | 'Character Lock Priority';
  cameraAndLensDirective: string;
  lightingAndGradeDirective: string;
  moodAndPacingDirective: string;
  negativePrompt: string;
}

export const CINEMATIC_PROMPT_TEMPLATES: CinematicPromptTemplate[] = [
  {
    id: 'atmospheric-horror',
    name: 'Atmospheric Horror',
    category: 'Genre & Atmosphere',
    summary:
      'Slow creeping tension, oppressive negative space, tungsten practicals against deep shadow, and unhurried dread.',
    recommendedAspectRatio: '2.39:1 Cinematic Anamorphic',
    recommendedEngineId: 'Google Veo',
    recommendedShotDurationSec: 8,
    recommendedEmphasis: 'Camera Rig Priority',
    cameraAndLensDirective:
      'Low-angle 28mm anamorphic prime, agonizingly slow creeping dolly push-in, shallow focus falloff into darkness, 180-degree shutter',
    lightingAndGradeDirective:
      'Single 2700K practical key light battling deep obsidian shadows, volumetric cold mist, damp architectural reflections, Kodak 5219 film grain',
    moodAndPacingDirective:
      'Unnerving stillness and dread, measured character micro-movements, lingering environmental tension with subtle creeping shadow drift',
    negativePrompt:
      'bright flat daylight, cheerful pastel palette, sitcom lighting, cartoon gore, jittering amateur handheld, morphing faces, lens flare glitter, text watermark',
  },
  {
    id: 'cyberpunk-action',
    name: 'Cyberpunk Action',
    category: 'Kinetic & Sci-Fi',
    summary:
      'High-kinetic choreography, wet asphalt reflections, anamorphic street lighting, and crisp kinetic tracking.',
    recommendedAspectRatio: '2.39:1 Cinematic Anamorphic',
    recommendedEngineId: 'Gemini Omni',
    recommendedShotDurationSec: 6,
    recommendedEmphasis: 'Camera Rig Priority',
    cameraAndLensDirective:
      'Dynamic 35mm anamorphic Steadicam whip-track, crisp 180-degree shutter motion clarity, low-slung parallax pursuit framing',
    lightingAndGradeDirective:
      'Rain-slicked wet concrete speculars, sodium-amber and cold steel-cyan practical rim lights, dense steam plumes, high-contrast metallic grade',
    moodAndPacingDirective:
      'Taut kinetic urgency, sharp physical recoil and momentum, continuous environmental particle motion across rain and exhaust',
    negativePrompt:
      'washed-out flat daylight, static tripod stiffness, plastic CGI skin, extra limbs, morphing weapons or props, low-bitrate smearing, text watermark',
  },
  {
    id: 'period-drama',
    name: 'Period Drama',
    category: 'Prestige Drama',
    summary:
      'Painterly natural window light, measured classical framing, rich tactile fabrics, and disciplined historical continuity.',
    recommendedAspectRatio: '16:9 Landscape',
    recommendedEngineId: 'Gemini Omni',
    recommendedShotDurationSec: 10,
    recommendedEmphasis: 'Character Lock Priority',
    cameraAndLensDirective:
      '50mm vintage spherical prime with subtle edge softness, classical tripod or gentle 6cm lateral dolly glide, natural eye-level poise',
    lightingAndGradeDirective:
      'Soft north-facing overcast window key paired with warm beeswax candlelight practicals, painterly chiaroscuro, rich oil-on-canvas tonal depth',
    moodAndPacingDirective:
      'Restrained emotional gravity, unhurried posture and fabric movement, authentic historical silence and subtle breath cadence',
    negativePrompt:
      'modern electronics, contemporary clothing, LED screens, plastic textures, modern architecture, neon lights, synthetic gloss, morphing faces, text watermark',
  },
  {
    id: 'neo-noir-thriller',
    name: 'Neo-Noir Thriller',
    category: 'Genre & Atmosphere',
    summary:
      'Venetian blind shadow geometry, rain-glazed windows, morally ambiguous framing, and razor-sharp silhouette contrast.',
    recommendedAspectRatio: '2.39:1 Cinematic Anamorphic',
    recommendedEngineId: 'Google Veo',
    recommendedShotDurationSec: 8,
    recommendedEmphasis: 'Balanced Cinema',
    cameraAndLensDirective:
      '40mm anamorphic prime with subtle 6-degree canted tension, controlled dolly arc past foreground architectural silhouettes',
    lightingAndGradeDirective:
      'Hard venetian-slat chiaroscuro bars, 3200K tungsten desk lamp vs 5600K rain-streaked blue night window, silver-halide contrast',
    moodAndPacingDirective:
      'Watchful paranoia, deliberate smoking or dossier-handling gestures, crisp shadow transitions across the subject face',
    negativePrompt:
      'flat high-key commercial lighting, oversaturated candy tones, chaotic camera shake, inconsistent wardrobe, missing props, text watermark',
  },
  {
    id: 'prestige-sci-fi',
    name: 'Prestige Sci-Fi',
    category: 'Kinetic & Sci-Fi',
    summary:
      'Monumental architectural scale, clean geometric lighting, tactile brushed-metal production design, and serene wonder.',
    recommendedAspectRatio: '2.39:1 Cinematic Anamorphic',
    recommendedEngineId: 'Gemini Omni',
    recommendedShotDurationSec: 10,
    recommendedEmphasis: 'Balanced Cinema',
    cameraAndLensDirective:
      '24mm large-format digital cinema wide prime, majestic crane-down reveal transitioning into locked symmetrical perspective',
    lightingAndGradeDirective:
      'Diffused overhead cold architectural lightstrips balanced with warm instrumentation glow, clean atmospheric haze, IMAX tonal range',
    moodAndPacingDirective:
      'Weighty monumental scale, calm deliberate human traversal against vast industrial geometry, crisp micro-surface realism',
    negativePrompt:
      'cheap retro-arcade neon clutter, rubbery spacesuits, flickering unstable HUD text, cartoonish explosions, morphing geometry, text watermark',
  },
  {
    id: 'intimate-indie-drama',
    name: 'Intimate Indie Drama',
    category: 'Prestige Drama',
    summary:
      'Close human proximity, natural practical ambient light, organic breathing camera sensitivity, and raw performance lock.',
    recommendedAspectRatio: '16:9 Landscape',
    recommendedEngineId: 'Google Veo',
    recommendedShotDurationSec: 8,
    recommendedEmphasis: 'Character Lock Priority',
    cameraAndLensDirective:
      '85mm portrait prime at T2.0 shallow depth of field, intimate shoulder-mounted subtle drift holding facial micro-expressions',
    lightingAndGradeDirective:
      'Natural golden-hour bounce and soft domestic practical lamps, gentle film halation, honest natural skin texture without retouching',
    moodAndPacingDirective:
      'Vulnerable emotional immediacy, quiet glances, unforced real-time cadence with authentic ambient stillness',
    negativePrompt:
      'airbrushed wax skin, glossy studio beauty lighting, dramatic action lens flares, exaggerated CGI motion, changing hairstyles, text watermark',
  },
];

export interface BasePromptDirectives {
  templateId?: string;
  templateName?: string;
  cameraAndLensDirective?: string;
  lightingAndGradeDirective?: string;
  moodAndPacingDirective?: string;
}

export function buildTemplateShotPrompt(params: {
  template: CinematicPromptTemplate;
  project: FilmProject;
  scene: SceneSpec;
  shot?: StoryboardShot;
  cameraDirective?: string;
  lightingDirective?: string;
  moodDirective?: string;
}): string {
  const { template, project, scene, shot, cameraDirective, lightingDirective, moodDirective } = params;
  const cast = getLockedSceneCast(project, scene);
  const castText =
    cast.length > 0
      ? cast
          .map((c) => {
            const lockState = resolveCharacterLockState(c);
            const lockTag = lockState.isLocked ? 'CONTINUITY LOCKED' : 'UNLOCKED';
            const portraitNote = c.portraitUrl
              ? 'match uploaded portrait reference face/features exactly'
              : 'preserve facial structure consistently';
            const propsNote = c.keyProps.length > 0 ? `; props: ${c.keyProps.join(', ')}` : '';
            const voiceNote =
              c.vocalCadence || c.psychologicalArc
                ? `; voice/personality: ${[c.vocalCadence, c.psychologicalArc].filter(Boolean).join(' — ')}`
                : '';
            return `${c.name} [${lockTag}] (${c.ageAndBuild}; ${c.visualLockPrompt}; ${portraitNote}; appearance/hair: ${c.hairAndMakeupLock}; wardrobe: ${c.wardrobeLock}${propsNote}${voiceNote})`;
          })
          .join('; ')
      : 'Environment and architectural storytelling';

  const shotDetail = shot
    ? `${shot.shotSize} (${shot.cameraAngle}, ${shot.lensMm}), ${shot.compositionSubject}`
    : `${scene.lensMm}, ${scene.synopsis}`;

  return [
    `[STYLE TEMPLATE: ${template.name}]`,
    `[SCENE] ${scene.slugline} — ${scene.location} (${scene.timeOfDay}). ${scene.synopsis}`,
    `[CAMERA & OPTICS] ${cameraDirective || template.cameraAndLensDirective}; Framing: ${shotDetail}.`,
    `[CAST LOCKS] ${castText}.`,
    `[LIGHTING & GRADE] ${lightingDirective || template.lightingAndGradeDirective}.`,
    `[MOOD & PACING] ${moodDirective || template.moodAndPacingDirective}.`,
  ].join(' ');
}

export function compileFullFilmProductionPlan(params: {
  project: FilmProject;
  aspectRatio: PromptAspectRatio;
  engineId: VideoEngineCapability['id'];
  targetFilmDurationSec: number;
  individualShotDurationSec: number;
  selectedSceneId: string;
  selectedShotId: string;
  emphasis: 'Balanced Cinema' | 'Camera Rig Priority' | 'Character Lock Priority';
  flaggedShotCodes?: Set<string>;
  promptOverrides?: Record<string, string>;
  negativePromptOverride?: string;
  baseDirectives?: BasePromptDirectives;
}): FullFilmProductionPlan {
  const {
    project,
    aspectRatio,
    engineId,
    targetFilmDurationSec,
    individualShotDurationSec,
    selectedSceneId,
    selectedShotId,
    emphasis,
    flaggedShotCodes = new Set(),
    promptOverrides = {},
    negativePromptOverride,
    baseDirectives,
  } = params;

  const engineSpec = getEngineCapability(engineId);
  const clampedShotSec = engineSpec.allowedShotDurationsSec.includes(individualShotDurationSec)
    ? individualShotDurationSec
    : engineSpec.allowedShotDurationsSec[0];

  const isFullFilmMode = targetFilmDurationSec > clampedShotSec;
  const totalRequiredShots = isFullFilmMode
    ? Math.max(1, Math.ceil(targetFilmDurationSec / clampedShotSec))
    : 1;

  const durationLabel =
    FINAL_DURATION_OPTIONS.find((d) => d.seconds === targetFilmDurationSec)?.label ??
    `${targetFilmDurationSec} seconds`;

  const scenesPool = project.scenes.length > 0 ? project.scenes : [];
  const primaryScene = scenesPool.find((s) => s.id === selectedSceneId) ?? scenesPool[0];

  const masterNegativePrompt =
    negativePromptOverride?.trim() ||
    'morphing faces, identity drift, altered wardrobe colors, changing hairstyle, disappearing props, inconsistent lighting Kelvin, extra limbs, CGI gloss, neon artifacts, text watermark, jump cuts';

  const shots: ProductionShotSpec[] = [];
  let cursorSec = 0;

  const sceneAssignments: number[] = Array.from({ length: totalRequiredShots }, (_, i) =>
    isFullFilmMode && scenesPool.length > 0
      ? Math.min(scenesPool.length - 1, Math.floor((i / totalRequiredShots) * scenesPool.length))
      : scenesPool.findIndex((s) => s.id === primaryScene?.id)
  );

  for (let i = 0; i < totalRequiredShots; i++) {
    const remainingSec = Math.max(1, targetFilmDurationSec - cursorSec);
    const clipSec = isFullFilmMode
      ? Math.min(clampedShotSec, remainingSec)
      : Math.min(clampedShotSec, targetFilmDurationSec);

    const sceneIndex = sceneAssignments[i] >= 0 ? sceneAssignments[i] : 0;
    const scene = isFullFilmMode ? scenesPool[sceneIndex] : primaryScene;
    const shotOrdinalInScene = sceneAssignments.slice(0, i).filter((idx) => idx === sceneIndex).length;
    const shotsAssignedToScene = sceneAssignments.filter((idx) => idx === sceneIndex).length;

    const sceneStoryboards = project.storyboards.filter((sb) => sb.sceneId === scene.id);
    const matchedStoryboard = !isFullFilmMode
      ? sceneStoryboards.find((sb) => sb.id === selectedShotId) ?? sceneStoryboards[0]
      : sceneStoryboards[shotOrdinalInScene % Math.max(1, sceneStoryboards.length)];

    const useStoryboardFraming =
      Boolean(matchedStoryboard) && (!isFullFilmMode || shotOrdinalInScene < sceneStoryboards.length);

    const cadence = SHOT_CADENCE_TEMPLATES[i % SHOT_CADENCE_TEMPLATES.length];
    const shotCode = isFullFilmMode
      ? `SC${scene.sceneNumber}-${String(i + 1).padStart(3, '0')}`
      : matchedStoryboard?.shotCode ?? `SC${scene.sceneNumber}-001`;

    const cast = getLockedSceneCast(project, scene);
    const lock = project.continuityLocks.find((l) => l.sceneId === scene.id);
    const sceneDialogue = project.dialogue.filter((d) => d.sceneId === scene.id);
    const sceneChoreography = project.choreography.filter((b) => b.sceneId === scene.id);
    const scenePlates = getSceneReferencePlates(project, scene);

    const assignedDialogue =
      sceneDialogue.length === 0
        ? []
        : shotsAssignedToScene <= 1
        ? sceneDialogue
        : sceneDialogue.filter((_, idx) => idx % shotsAssignedToScene === shotOrdinalInScene);

    const choreographyBeat =
      sceneChoreography.length > 0
        ? sceneChoreography[shotOrdinalInScene % sceneChoreography.length]
        : undefined;

    const characterLocks = cast.map((c) => {
      const lockState = resolveCharacterLockState(c);
      const voiceTraits = [
        c.vocalCadence ? `Vocal cadence: ${c.vocalCadence}` : '',
        c.psychologicalArc ? `Traits/Arc: ${c.psychologicalArc}` : '',
      ]
        .filter(Boolean)
        .join('; ');
      return {
        id: c.id,
        name: c.name,
        identityLock: `${c.ageAndBuild ? `${c.ageAndBuild}; ` : ''}${c.visualLockPrompt}${
          c.portraitUrl ? ' (match primary character portrait exactly)' : ''
        }`,
        wardrobeLock: `${c.wardrobeLock}${
          c.keyProps.length > 0 ? `; Key Props: ${c.keyProps.join(', ')}` : ''
        }`,
        hairstyleLock: c.hairAndMakeupLock,
        voicePersonalityLock: voiceTraits || undefined,
        keyProps: c.keyProps,
        isLocked: lockState.isLocked,
        hasPortrait: Boolean(c.portraitUrl),
      };
    });

    const propsList = Array.from(
      new Set([...scene.propsRequired, ...cast.flatMap((c) => c.keyProps)])
    );

    const lightingSpec = lock
      ? `${lock.lightingKelvin} (${lock.weatherState})`
      : `${scene.lightingKey} (${scene.atmosphere})`;

    const shotTimeStart = formatClock(cursorSec);
    const shotTimeEnd = formatClock(cursorSec + clipSec);

    const actionContinuity = choreographyBeat
      ? `[${shotTimeStart}–${shotTimeEnd}] ${choreographyBeat.subject}: ${choreographyBeat.physicalAction} [Camera: ${choreographyBeat.cameraCounterMove}]`
      : `[${shotTimeStart}–${shotTimeEnd}] ${matchedStoryboard?.compositionSubject ?? scene.synopsis}`;

    const prevShotCode = i > 0 ? shots[i - 1].shotCode : null;
    const endingFrameRef =
      i > 0 && engineSpec.supportsEndingFrameReference ? `${prevShotCode}_FINAL_FRAME` : null;

    const framingText =
      useStoryboardFraming && matchedStoryboard
        ? `${matchedStoryboard.shotSize} (${matchedStoryboard.cameraAngle}, ${matchedStoryboard.lensMm}), ${matchedStoryboard.compositionSubject}. Motion: ${matchedStoryboard.cameraVector}`
        : `${cadence.shotType} (${cadence.angle}, ${scene.lensMm}), ${scene.cameraMovement}, ${cadence.vector}`;

    const characterText = characterLocks
      .map(
        (c) =>
          `${c.name} [${c.isLocked ? 'CONTINUITY LOCKED' : 'UNLOCKED'} | Identity: ${c.identityLock}; Appearance: ${c.hairstyleLock}; Wardrobe & Props: ${c.wardrobeLock}${
            c.voicePersonalityLock ? `; Voice & Personality: ${c.voicePersonalityLock}` : ''
          }]`
      )
      .join('; ');

    const dialogueText =
      assignedDialogue.length > 0
        ? `Dialogue: ${assignedDialogue
            .map((d) => {
              const speaker = project.characters.find((c) => c.id === d.characterId)?.name ?? 'Cast';
              return `${speaker} ${d.parenthetical}: "${d.line}"`;
            })
            .join(' | ')}`
        : '';

    const cleanSupervisorNote = lock?.supervisorNote?.trim().replace(/\.+$/, '');
    const continuityAnchorText = endingFrameRef
      ? `Continue seamlessly from ending frame of ${prevShotCode}, preserving exact facial features, wardrobe folds, lighting Kelvin, and prop placement${
          cleanSupervisorNote ? ` — ${cleanSupervisorNote}` : ''
        }.`
      : `Establish visual baseline for Scene ${scene.sceneNumber}${
          cleanSupervisorNote ? ` — ${cleanSupervisorNote}` : ''
        }.`;

    const segments =
      emphasis === 'Camera Rig Priority'
        ? [
            `[CAMERA & ASPECT] ${aspectRatio}, ${scene.cameraBody}, ${framingText}.`,
            `[SCENE & LOCATION] ${scene.slugline} — ${scene.location}.`,
            characterText ? `[IDENTITY & WARDROBE LOCK] ${characterText}.` : '',
            `[ACTION & BLOCKING] ${actionContinuity}.`,
            dialogueText,
            `[CONTINUITY] ${lightingSpec}. Props: ${propsList.join(', ') || 'None'}. ${continuityAnchorText}`,
            `[ENGINE] Target ${engineSpec.label}, ${project.frameRate}, ${scene.colorLut}, ${shotTimeStart}–${shotTimeEnd} (${clipSec}s clip).`,
          ]
        : emphasis === 'Character Lock Priority'
        ? [
            characterText ? `[CHARACTER CONTINUITY] ${characterText}.` : '',
            `[PERFORMANCE & ACTION] ${actionContinuity}. ${dialogueText}`,
            `[LOCATION & FRAMING] ${scene.slugline}; ${aspectRatio}; ${framingText}.`,
            `[LIGHTING & PROPS] ${lightingSpec}. Props: ${propsList.join(', ') || 'None'}. ${continuityAnchorText}`,
            `[ENGINE] Target ${engineSpec.label}, ${scene.cameraBody}, ${project.frameRate}, ${shotTimeStart}–${shotTimeEnd} (${clipSec}s clip).`,
          ]
        : [
            `[SCENE] ${scene.slugline} (${scene.location}).`,
            `[FORMAT & OPTICS] ${aspectRatio}, ${scene.cameraBody}, ${framingText}.`,
            characterText ? `[CAST LOCKS] ${characterText}.` : '',
            `[ACTION] ${actionContinuity}.`,
            dialogueText,
            `[LIGHTING & CONTINUITY] ${lightingSpec}. Props: ${propsList.join(', ') || 'None'}. ${continuityAnchorText}`,
            `[ENGINE] Target ${engineSpec.label}, ${project.frameRate}, ${scene.colorLut}, ${shotTimeStart}–${shotTimeEnd} (${clipSec}s clip).`,
          ];

    const compiledPrompt = promptOverrides[shotCode] ?? segments.filter(Boolean).join(' ');

    shots.push({
      shotIndex: i + 1,
      shotCode,
      sceneId: scene.id,
      sceneNumber: scene.sceneNumber,
      slugline: scene.slugline,
      timecodeStart: shotTimeStart,
      timecodeEnd: shotTimeEnd,
      durationSec: clipSec,
      shotType:
        useStoryboardFraming && matchedStoryboard
          ? `${matchedStoryboard.shotCode} ${matchedStoryboard.shotSize}`
          : cadence.shotType,
      prompt: compiledPrompt,
      negativePrompt: masterNegativePrompt,
      continuityLocks: {
        characters: characterLocks,
        location: scene.location,
        lighting: lightingSpec,
        props: propsList,
        actionContinuity,
      },
      referenceImageIdentifiers: {
        characterPortraitIds: cast.filter((c) => c.portraitUrl).map((c) => c.id),
        referencePlateIds: scenePlates.map((p) => p.id),
        previousShotEndingFrameRef: endingFrameRef,
      },
      qcStatus: flaggedShotCodes.has(shotCode) ? 'Marked for Revision' : 'Prompt Ready',
    });

    cursorSec += clipSec;
  }

  const totalPlannedSeconds = cursorSec;
  const estimatedCredits = 0;
  const estimatedStorageMb = Math.round(totalPlannedSeconds * 18.5);

  const sceneBreakdown = scenesPool.map((scene) => {
    const sceneShots = shots.filter((s) => s.sceneId === scene.id);
    const lock = project.continuityLocks.find((l) => l.sceneId === scene.id);
    return {
      sceneId: scene.id,
      sceneNumber: scene.sceneNumber,
      slugline: scene.slugline,
      location: scene.location,
      timeOfDay: scene.timeOfDay,
      cameraBody: scene.cameraBody,
      lensMm: scene.lensMm,
      lightingKey: lock?.lightingKelvin ?? scene.lightingKey,
      continuityStatus: lock?.status ?? 'Review',
      supervisorNote: lock?.supervisorNote ?? '',
      assignedShotCount: sceneShots.length,
      allocatedSeconds: sceneShots.reduce((sum, s) => sum + s.durationSec, 0),
    };
  });

  const autoAssemblyPipeline = {
    outputContainer: `MP4 (H.264 / 24fps) · ${aspectRatio}`,
    frameRate: project.frameRate,
    lutNormalization: primaryScene?.colorLut ?? 'UIPM Sovereign Gold',
    audioSyncTrackCount: project.dialogue.length,
    stitchingMethod: engineSpec.supportsEndingFrameReference
      ? 'Ending-frame reference bridge + FFmpeg 24fps MP4 assembly'
      : 'Frame-accurate sequential MP4 timeline',
    qcRetryPolicy: 'Visual continuity lock verification across character, wardrobe, props, and lighting Kelvin',
  };

  const fullManifest = {
    schemaVersion: 'uipm-prompt-engine-v2',
    studio: 'UIPM CINEMATIC AI STUDIO',
    owner: 'Universal Institute of Professional Management',
    videoPipeline: {
      provider: 'Google AI Studio (Free Tier Only)',
      modelId: 'None (No Free-Tier MP4 Model)',
      freeVideoAvailable: false,
      outputFormat: 'MP4',
      frameRate: '24fps',
      internalPromptEngine: engineSpec.label,
    },
    project: {
      id: project.id,
      title: project.title,
      director: project.director,
      producer: project.producer,
      genre: project.genre,
      logline: project.logline,
    },
    settings: {
      aspectRatio,
      targetFormatProfile: {
        id: engineSpec.id,
        label: engineSpec.label,
        mode: engineSpec.apiStatus,
        maxSingleGenerationSec: engineSpec.maxSingleGenerationSec,
        supportsEndingFrameReference: engineSpec.supportsEndingFrameReference,
      },
      appliedTemplate: baseDirectives?.templateName ?? null,
      baseDirectives: baseDirectives ?? null,
      targetFilmDurationSec,
      targetFilmDurationLabel: durationLabel,
      individualShotDurationSec: clampedShotSec,
      shotDurationsSec: shots.map((s) => s.durationSec),
      productionMode: isFullFilmMode ? 'FULL_FILM_PROMPT_SEQUENCE' : 'SINGLE_SHOT_PROMPT',
    },
    generationRequirements: {
      totalRequiredShots,
      totalPlannedSeconds,
      shotDurationsSec: shots.map((s) => s.durationSec),
      externalCreditsConsumed: 0,
    },
    sceneBreakdown,
    continuityLocks: project.continuityLocks,
    negativePrompt: masterNegativePrompt,
    autoAssemblyPipeline,
    shots,
  };

  return {
    aspectRatio,
    engineSpec,
    targetFilmDurationSec,
    targetFilmDurationLabel: durationLabel,
    individualShotDurationSec: clampedShotSec,
    isFullFilmMode,
    totalRequiredShots,
    totalPlannedSeconds,
    estimatedCredits,
    estimatedStorageMb,
    masterNegativePrompt,
    shots,
    autoAssemblyPipeline,
    exportJson: JSON.stringify(fullManifest, null, 2),
  };
}

export interface DedicatedPromptReferenceItem {
  label: string;
  role: 'storyboard' | 'character' | 'plate';
  imageUrl: string;
}

export interface GeneratedVideoPromptPackage {
  id: string;
  generatedAt: string;
  projectTitle: string;
  shotCode: string;
  sceneNumber: string;
  slugline: string;
  engineLabel: string;
  aspectRatio: PromptAspectRatio;
  resolution: string;
  durationSec: number;
  targetFilmDurationLabel: string;
  isFullFilmMode: boolean;
  shotCount: number;
  emphasis: 'Balanced Cinema' | 'Camera Rig Priority' | 'Character Lock Priority';
  fullCinematicPrompt: string;
  negativePrompt: string;
  txtExportContent: string;
  productionDataJson: string;
  boundMetadata: {
    cameraRig: string;
    lightingSpec: string;
    continuityStatus: string;
    characterNames: string[];
    propsRequired: string[];
    storyboardSpec: string;
    references: DedicatedPromptReferenceItem[];
  };
}

export function compileDedicatedVideoPromptPackage(params: {
  project: FilmProject;
  plan: FullFilmProductionPlan;
  activeShot: ProductionShotSpec;
  resolution: string;
  emphasis: 'Balanced Cinema' | 'Camera Rig Priority' | 'Character Lock Priority';
  baseDirectives?: BasePromptDirectives;
}): GeneratedVideoPromptPackage {
  const { project, plan, activeShot, resolution, emphasis, baseDirectives } = params;
  const generatedAt = new Date().toISOString();

  const scene =
    project.scenes.find((s) => s.id === activeShot.sceneId) ??
    project.scenes[0];
  const sceneStoryboards = project.storyboards.filter(
    (sb) => sb.sceneId === (scene?.id ?? activeShot.sceneId)
  );
  const matchedStoryboard =
    sceneStoryboards.find((sb) => sb.shotCode === activeShot.shotCode) ??
    sceneStoryboards[0];
  const lock = project.continuityLocks.find(
    (l) => l.sceneId === (scene?.id ?? activeShot.sceneId)
  );
  const cast = getLockedSceneCast(project, scene);
  const sceneDialogue = scene
    ? project.dialogue.filter((d) => d.sceneId === scene.id)
    : [];
  const sceneChoreography = scene
    ? project.choreography.filter((b) => b.sceneId === scene.id)
    : [];
  const scenePlates = getSceneReferencePlates(project, scene);

  // Collect visual reference metadata without triggering any external image/video API
  const references: DedicatedPromptReferenceItem[] = [];
  const seenUrls = new Set<string>();
  if (matchedStoryboard?.imageUrl && !seenUrls.has(matchedStoryboard.imageUrl)) {
    seenUrls.add(matchedStoryboard.imageUrl);
    references.push({
      label: `Storyboard ${matchedStoryboard.shotCode} (${matchedStoryboard.shotSize}, ${matchedStoryboard.lensMm})`,
      role: 'storyboard',
      imageUrl: matchedStoryboard.imageUrl,
    });
  }
  for (const ch of cast) {
    if (ch.portraitUrl && !seenUrls.has(ch.portraitUrl)) {
      seenUrls.add(ch.portraitUrl);
      references.push({
        label: `Character Bible: ${ch.name} (${ch.role})`,
        role: 'character',
        imageUrl: ch.portraitUrl,
      });
    }
  }
  for (const plate of scenePlates) {
    if (plate.imageUrl && !seenUrls.has(plate.imageUrl)) {
      seenUrls.add(plate.imageUrl);
      references.push({
        label: `Plate: ${plate.title} (${plate.sceneRef})`,
        role: 'plate',
        imageUrl: plate.imageUrl,
      });
    }
  }

  const characterIdentitySection =
    cast.length > 0
      ? cast
          .map((c) => {
            const lockState = resolveCharacterLockState(c);
            return `${c.name} [${lockState.isLocked ? 'LOCKED' : 'UNLOCKED'} | ${
              c.portraitUrl ? 'PORTRAIT REF BOUND' : 'NO PORTRAIT'
            }] (${c.role}, ${c.ageAndBuild}) — Visual Identity Lock: ${c.visualLockPrompt}; Appearance/Hair Lock: ${c.hairAndMakeupLock}; Wardrobe Lock: ${c.wardrobeLock}${
              c.keyProps.length > 0 ? `; Key Props: ${c.keyProps.join(', ')}` : ''
            }; Voice & Cadence Lock: ${c.vocalCadence || 'Consistent'}; Personality/Traits: ${
              c.psychologicalArc || 'Consistent'
            }`;
          })
          .join(' | ')
      : 'No cast members assigned to this scene.';

  const storyboardSpec = matchedStoryboard
    ? `${matchedStoryboard.shotCode} · ${matchedStoryboard.shotSize} · ${matchedStoryboard.cameraAngle} · ${matchedStoryboard.lensMm} · ${matchedStoryboard.compositionSubject} (Motion: ${matchedStoryboard.cameraVector}; Notes: ${matchedStoryboard.framingNotes})`
    : `${scene?.lensMm ?? 'Anamorphic Prime'} · ${scene?.cameraMovement ?? 'Measured Dolly'}`;

  const cameraRig = scene
    ? `${scene.cameraBody} · ${matchedStoryboard?.lensMm ?? scene.lensMm} · ${matchedStoryboard?.cameraVector ?? scene.cameraMovement} · ${scene.colorLut}`
    : `${plan.aspectRatio} · ${project.frameRate}`;

  const lightingSpec = lock
    ? `${lock.lightingKelvin} · ${lock.weatherState}`
    : `${scene?.lightingKey ?? 'Cinematic Key'} · ${scene?.atmosphere ?? 'Natural haze'}`;

  const propsList = Array.from(
    new Set([...(scene?.propsRequired ?? []), ...cast.flatMap((c) => c.keyProps)])
  );

  const continuityDirectives = [
    `Lighting Kelvin: ${lock?.lightingKelvin ?? scene?.lightingKey ?? 'Consistent key'}`,
    `Atmosphere/Weather: ${lock?.weatherState ?? scene?.atmosphere ?? 'Consistent'}`,
    `Wardrobe Lock: ${lock?.wardrobeVerified ? 'Verified' : 'Verify against Character Bible'}`,
    `Props Lock (${propsList.join(', ') || 'None'}): ${lock?.propsVerified ? 'Verified' : 'Verify placement'}`,
    lock?.supervisorNote ? `Supervisor Note: ${lock.supervisorNote}` : '',
    activeShot.referenceImageIdentifiers.previousShotEndingFrameRef
      ? `Sequential Anchor: Continue seamlessly from ${activeShot.referenceImageIdentifiers.previousShotEndingFrameRef}`
      : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const choreographySummary =
    sceneChoreography.length > 0
      ? sceneChoreography
          .map(
            (b) =>
              `[${b.timecodeStart}–${b.timecodeEnd}] ${b.subject}: ${b.physicalAction} (Camera: ${b.cameraCounterMove})`
          )
          .join(' | ')
      : activeShot.continuityLocks.actionContinuity;

  const dialogueSummary =
    sceneDialogue.length > 0
      ? sceneDialogue
          .map((d) => {
            const speaker = project.characters.find((c) => c.id === d.characterId)?.name ?? 'Cast';
            return `${speaker} (${d.voiceDirection}): "${d.line}"`;
          })
          .join(' | ')
      : 'No dialogue in this shot (pure visual storytelling).';

  const shotDurationsBreakdown = plan.shots.map((s) => `${s.durationSec}s`).join(' + ');
  const shotTimingBreakdown = plan.shots
    .map((s) => `${s.shotCode} ${s.durationSec}s [${s.timecodeStart}–${s.timecodeEnd}]`)
    .join(', ');

  const sequenceAddon = plan.isFullFilmMode
    ? `\n\n[SEQUENTIAL MULTI-SHOT PLAN — ${plan.totalRequiredShots} SHOTS · ${plan.totalPlannedSeconds}s (${shotDurationsBreakdown})]\n` +
      plan.shots
        .map(
          (s) =>
            `• ${s.shotCode} (${s.timecodeStart}–${s.timecodeEnd}, ${s.durationSec}s) [${s.slugline}]: ${s.prompt}`
        )
        .join('\n')
    : '';

  const templateSection =
    baseDirectives?.templateName ||
    baseDirectives?.cameraAndLensDirective ||
    baseDirectives?.lightingAndGradeDirective ||
    baseDirectives?.moodAndPacingDirective
      ? `[CINEMATIC TEMPLATE & STYLE DIRECTIVES${
          baseDirectives.templateName ? `: ${baseDirectives.templateName}` : ''
        }] ${[
          baseDirectives.cameraAndLensDirective
            ? `Camera/Lens: ${baseDirectives.cameraAndLensDirective}`
            : '',
          baseDirectives.lightingAndGradeDirective
            ? `Lighting/Grade: ${baseDirectives.lightingAndGradeDirective}`
            : '',
          baseDirectives.moodAndPacingDirective
            ? `Mood/Pacing: ${baseDirectives.moodAndPacingDirective}`
            : '',
        ]
          .filter(Boolean)
          .join(' | ')}`
      : '';

  const fullCinematicPrompt = [
    `[PROJECT] ${project.title} (${project.genre}) · Dir. ${project.director} · Format: ${plan.aspectRatio}, ${project.frameRate}, ${resolution}, ${
      plan.isFullFilmMode
        ? `${plan.totalPlannedSeconds}s total (${plan.totalRequiredShots} shots: ${shotDurationsBreakdown})`
        : `${activeShot.durationSec}s single shot (${activeShot.timecodeStart}–${activeShot.timecodeEnd})`
    } · Preset: ${plan.engineSpec.label} (${emphasis}).`,
    templateSection,
    `[SCENE DESCRIPTION] ${scene?.slugline ?? activeShot.slugline} — ${scene?.location ?? activeShot.continuityLocks.location} (${scene?.timeOfDay ?? 'NIGHT'}). ${scene?.synopsis ?? ''}`,
    `[STORYBOARD & CAMERA] ${storyboardSpec} | Rig: ${cameraRig}.`,
    `[CHARACTER BIBLE & VISUAL IDENTITY LOCKS] ${characterIdentitySection}`,
    `[ACTION & DIALOGUE] ${choreographySummary} | Dialogue: ${dialogueSummary}`,
    `[CONTINUITY INSTRUCTIONS] ${continuityDirectives}.`,
    `[COMPILED SHOT PROMPT — ${activeShot.shotCode} (${activeShot.timecodeStart}–${activeShot.timecodeEnd}, ${activeShot.durationSec}s)] ${activeShot.prompt}`,
  ]
    .filter(Boolean)
    .join('\n\n')
    .concat(sequenceAddon);

  const negativePrompt = activeShot.negativePrompt || plan.masterNegativePrompt;

  const txtExportContent = [
    '========================================================================',
    'UIPM CINEMATIC AI STUDIO — INTERNAL PRODUCTION PROMPT SPECIFICATION',
    'Universal Institute of Professional Management (UIPM)',
    `Video Status: FREE VIDEO GENERATION NOT AVAILABLE (Google AI Studio Free Tier Only)`,
    `Generated At: ${generatedAt}`,
    '========================================================================',
    '',
    `PROJECT: ${project.title}`,
    `GENRE: ${project.genre} | DIRECTOR: ${project.director} | PRODUCER: ${project.producer}`,
    `LOGLINE: ${project.logline}`,
    baseDirectives?.templateName ? `TEMPLATE STRUCTURE: ${baseDirectives.templateName}` : '',
    '',
    '--- FORMAT & CAMERA SETTINGS ---',
    `Target Engine: ${plan.engineSpec.label}`,
    `Aspect Ratio: ${plan.aspectRatio}`,
    `Frame Rate: ${project.frameRate}`,
    `Target Resolution: ${resolution}`,
    `Output Format: MP4`,
    `Duration: ${
      plan.isFullFilmMode
        ? `${plan.totalPlannedSeconds} seconds (${plan.totalRequiredShots} sequential shots: ${shotTimingBreakdown})`
        : `${activeShot.durationSec} seconds (${activeShot.timecodeStart}–${activeShot.timecodeEnd})`
    }`,
    `Camera Rig: ${cameraRig}`,
    `Prompt Weighting: ${emphasis}`,
    baseDirectives?.cameraAndLensDirective ? `Camera/Lens Directive: ${baseDirectives.cameraAndLensDirective}` : '',
    baseDirectives?.lightingAndGradeDirective ? `Lighting & Grade Directive: ${baseDirectives.lightingAndGradeDirective}` : '',
    baseDirectives?.moodAndPacingDirective ? `Mood & Pacing Directive: ${baseDirectives.moodAndPacingDirective}` : '',
    '',
    '--- ACTIVE SCENE & STORYBOARD ---',
    `Scene: ${scene?.sceneNumber ?? activeShot.sceneNumber} — ${scene?.slugline ?? activeShot.slugline}`,
    `Storyboard Spec: ${storyboardSpec}`,
    '',
    '--- CHARACTER BIBLE & VISUAL IDENTITY LOCKS ---',
    characterIdentitySection,
    '',
    '--- CONTINUITY CONTROL ---',
    continuityDirectives,
    '',
    '--- MASTER CINEMATIC VIDEO PROMPT ---',
    fullCinematicPrompt,
    '',
    '--- NEGATIVE PROMPT GUARDRAILS ---',
    negativePrompt,
    '',
    '--- BOUND VISUAL REFERENCES ---',
    references.length > 0
      ? references.map((r, i) => `${i + 1}. [${r.role.toUpperCase()}] ${r.label} (${r.imageUrl})`).join('\n')
      : 'None attached.',
    '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  const productionData = {
    schemaVersion: 'uipm-google-free-tier-production-v1',
    videoEngine: 'Google AI Studio (Free Tier Only — Free Video Generation Not Available)',
    generatedAt,
    project: {
      id: project.id,
      title: project.title,
      genre: project.genre,
      director: project.director,
      producer: project.producer,
      aspectRatio: project.aspectRatio,
      frameRate: project.frameRate,
      logline: project.logline,
      synopsis: project.synopsis,
      directorialThesis: project.directorialThesis,
    },
    promptSettings: {
      targetFormatProfile: plan.engineSpec.id,
      aspectRatio: plan.aspectRatio,
      resolution,
      emphasis,
      appliedTemplate: baseDirectives?.templateName ?? null,
      baseDirectives: baseDirectives ?? null,
      targetFilmDurationSec: plan.targetFilmDurationSec,
      totalPlannedSeconds: plan.totalPlannedSeconds,
      individualShotDurationSec: plan.individualShotDurationSec,
      shotDurationsSec: plan.shots.map((s) => s.durationSec),
      isFullFilmMode: plan.isFullFilmMode,
      totalShots: plan.totalRequiredShots,
    },
    activeScene: scene ?? null,
    activeStoryboard: matchedStoryboard ?? null,
    continuityLock: lock ?? null,
    lockedCharacters: cast,
    dialogueCues: sceneDialogue,
    choreographyBeats: sceneChoreography,
    allScenes: project.scenes,
    allStoryboards: project.storyboards,
    allContinuityLocks: project.continuityLocks,
    allCharacters: project.characters,
    allDialogueCues: project.dialogue,
    allChoreographyBeats: project.choreography,
    boundReferences: references,
    generatedPrompt: {
      shotCode: activeShot.shotCode,
      fullCinematicPrompt,
      shotPrompt: activeShot.prompt,
      negativePrompt,
    },
    sequentialShots: plan.shots,
  };

  return {
    id: `prompt_${Date.now()}`,
    generatedAt,
    projectTitle: project.title,
    shotCode: activeShot.shotCode,
    sceneNumber: scene?.sceneNumber ?? activeShot.sceneNumber,
    slugline: scene?.slugline ?? activeShot.slugline,
    engineLabel: plan.engineSpec.label,
    aspectRatio: plan.aspectRatio,
    resolution,
    durationSec: plan.isFullFilmMode ? plan.totalPlannedSeconds : activeShot.durationSec,
    targetFilmDurationLabel: plan.targetFilmDurationLabel,
    isFullFilmMode: plan.isFullFilmMode,
    shotCount: plan.totalRequiredShots,
    emphasis,
    fullCinematicPrompt,
    negativePrompt,
    txtExportContent,
    productionDataJson: JSON.stringify(productionData, null, 2),
    boundMetadata: {
      cameraRig,
      lightingSpec,
      continuityStatus: lock?.status ?? 'Review',
      characterNames: cast.map((c) => c.name),
      propsRequired: propsList,
      storyboardSpec,
      references,
    },
  };
}
