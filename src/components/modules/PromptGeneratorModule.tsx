import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Check,
  Download,
  Send,
  Film,
  Layers,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Play,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Clapperboard,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  LayoutTemplate,
  FileText,
  FileJson,
  Volume2,
  VolumeX,
  Lock,
  Unlock,
} from 'lucide-react';
import {
  AssembledFilm,
  FilmProject,
  ProductionShotSpec,
  PromptAspectRatio,
  QueuedPromptPackage,
  RenderedVideoClip,
  VideoApiErrorInfo,
  VideoApiStatusResponse,
  VideoEngineCapability,
  VideoGenerationJob,
} from '../../types/studio';
import {
  BIGMODEL_CONNECTED_BANNER,
  BasePromptDirectives,
  CINEMATIC_PROMPT_TEMPLATES,
  CinematicPromptTemplate,
  DEFAULT_PRODUCTION_SPECS,
  FINAL_DURATION_OPTIONS,
  MINIMAX_CONNECTED_BANNER,
  PROMPT_ASPECT_RATIOS,
  VIDEO_ENGINE_CONNECTED_BANNER,
  VIDEO_ENGINE_NOT_CONNECTED_BANNER,
  VIDEO_ENGINE_REGISTRY,
  GeneratedVideoPromptPackage,
  buildTemplateShotPrompt,
  compileDedicatedVideoPromptPackage,
  compileFullFilmProductionPlan,
  getEngineCapability,
  resolveEngineStatusLabel,
} from '../../utils/promptCompiler';
import {
  ReferenceImagePayload,
  VideoApiRequestError,
  VideoCostEstimateResponse,
  assembleFilm,
  estimateVideoCost,
  fetchProjectMedia,
  fetchVideoApiStatus,
  pollVideoJob,
  setVideoProvider,
  startVideoGeneration,
  testVideoApiConnection,
} from '../../services/videoApi';

interface PromptGeneratorModuleProps {
  project: FilmProject;
  onUpdateProject: (updated: FilmProject) => void;
  onNavigateLibrary: () => void;
  onRefreshVideoStatus?: () => Promise<void> | void;
}

interface BoundRefItem {
  label: string;
  role: 'storyboard' | 'character' | 'plate';
  imageUrl: string;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PromptGeneratorModule: React.FC<PromptGeneratorModuleProps> = ({
  project,
  onUpdateProject,
  onNavigateLibrary,
  onRefreshVideoStatus,
}) => {
  const initialProvider: 'aiport' | 'kling' | 'bigmodel' = project.videoProvider ?? 'aiport';
  const initialEngineId: VideoEngineCapability['id'] =
    project.videoEngine ??
    (initialProvider === 'kling'
      ? 'Kling V3'
      : initialProvider === 'bigmodel'
      ? 'BigModel MiniMax H3'
      : DEFAULT_PRODUCTION_SPECS.engineId);
  const initialEngineCap = getEngineCapability(initialEngineId);
  const initialResolution: '480p' | '720p' | '1080p' | '4k' =
    initialEngineCap.providerId === 'bigmodel' ? '480p' : '720p';

  // Default video production specs: 16:9 Landscape, 720p, 24fps, MP4, AIport MiniMax H3 Multimodal (Standard)
  const [aspectRatio, setAspectRatio] = useState<PromptAspectRatio>(DEFAULT_PRODUCTION_SPECS.aspectRatio);
  const [engineId, setEngineId] = useState<VideoEngineCapability['id']>(initialEngineId);
  const [resolution, setResolution] = useState<'480p' | '720p' | '1080p' | '4k'>(initialResolution);
  const [generationMode, setGenerationMode] = useState<'text2video' | 'image2video' | 'multimodal'>(
    initialEngineCap.providerId === 'aiport' ? 'multimodal' : 'image2video'
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    initialEngineCap.supportsNativeAudio ?? true
  );
  const [switchingProvider, setSwitchingProvider] = useState<boolean>(false);
  const [targetFilmDurationSec, setTargetFilmDurationSec] = useState<number>(() => {
    const sceneTotal = project.scenes.reduce((sum, s) => sum + s.durationSec, 0);
    return sceneTotal === 15 ? 15 : 15;
  });
  const [individualShotDurationSec, setIndividualShotDurationSec] = useState<number>(5);

  const [sceneId, setSceneId] = useState<string>(project.scenes[0]?.id ?? '');
  const sceneShots = project.storyboards.filter((s) => s.sceneId === sceneId);
  const [shotId, setShotId] = useState<string>(sceneShots[0]?.id ?? '');
  const [emphasis, setEmphasis] = useState<
    'Balanced Cinema' | 'Camera Rig Priority' | 'Character Lock Priority'
  >('Balanced Cinema');

  const [activeShotIndex, setActiveShotIndex] = useState<number>(0);
  const [flaggedShotCodes, setFlaggedShotCodes] = useState<Set<string>>(() => new Set());
  const [promptOverrides, setPromptOverrides] = useState<Record<string, string>>({});
  const [negativePromptOverride, setNegativePromptOverride] = useState<string>('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [templateCategoryFilter, setTemplateCategoryFilter] = useState<
    'All' | CinematicPromptTemplate['category']
  >('All');
  const [cameraDirective, setCameraDirective] = useState<string>('');
  const [lightingDirective, setLightingDirective] = useState<string>('');
  const [moodDirective, setMoodDirective] = useState<string>('');
  const [templateAppliedNotice, setTemplateAppliedNotice] = useState<string | null>(null);
  const [rightPaneTab, setRightPaneTab] = useState<'shot' | 'blueprint' | 'json'>('shot');
  const [showInternalPromptEngine, setShowInternalPromptEngine] = useState<boolean>(false);

  // Video Provider & Render state (Kling AI primary default + BigModel.io optional fallback + Google Free Tier)
  const [apiStatus, setApiStatus] = useState<VideoApiStatusResponse | null>(null);
  const [costEstimate, setCostEstimate] = useState<VideoCostEstimateResponse | null>(null);
  const [testingConnection, setTestingConnection] = useState<boolean>(false);
  const [testConnectionNotice, setTestConnectionNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [activeJob, setActiveJob] = useState<VideoGenerationJob | null>(null);
  const [renderedClips, setRenderedClips] = useState<RenderedVideoClip[]>([]);
  const [assembledFilms, setAssembledFilms] = useState<AssembledFilm[]>([]);
  const [selectedClipForPreview, setSelectedClipForPreview] = useState<RenderedVideoClip | null>(null);
  const [chainPreviousClipId, setChainPreviousClipId] = useState<string>('');
  const [firstFrameSelection, setFirstFrameSelection] = useState<string>('auto');
  const [generationError, setGenerationError] = useState<VideoApiErrorInfo | null>(null);
  const [diagnosticRawPayload, setDiagnosticRawPayload] = useState<unknown>(null);
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const [assemblingFilm, setAssemblingFilm] = useState<boolean>(false);
  const [assemblyError, setAssemblyError] = useState<string | null>(null);
  const [latestAssembledFilm, setLatestAssembledFilm] = useState<AssembledFilm | null>(null);

  // Internal compiled blueprint state
  const [internalCompiledPackage, setInternalCompiledPackage] =
    useState<GeneratedVideoPromptPackage | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedNegative, setCopiedNegative] = useState(false);
  const [copiedShotOnly, setCopiedShotOnly] = useState(false);
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);

  const videoStageRef = useRef<HTMLDivElement>(null);
  const pollTimerRef = useRef<number | null>(null);

  const currentEngine = getEngineCapability(engineId);
  const selectedTemplate = useMemo(
    () => CINEMATIC_PROMPT_TEMPLATES.find((t) => t.id === selectedTemplateId) ?? null,
    [selectedTemplateId]
  );

  const activeBaseDirectives: BasePromptDirectives | undefined = useMemo(() => {
    if (!selectedTemplate && !cameraDirective && !lightingDirective && !moodDirective) {
      return undefined;
    }
    return {
      templateId: selectedTemplate?.id,
      templateName: selectedTemplate?.name,
      cameraAndLensDirective: cameraDirective.trim() || undefined,
      lightingAndGradeDirective: lightingDirective.trim() || undefined,
      moodAndPacingDirective: moodDirective.trim() || undefined,
    };
  }, [selectedTemplate, cameraDirective, lightingDirective, moodDirective]);

  const plan = useMemo(
    () =>
      compileFullFilmProductionPlan({
        project,
        aspectRatio,
        engineId,
        targetFilmDurationSec,
        individualShotDurationSec,
        selectedSceneId: sceneId,
        selectedShotId: shotId,
        emphasis,
        flaggedShotCodes,
        promptOverrides,
        negativePromptOverride,
        baseDirectives: activeBaseDirectives,
      }),
    [
      project,
      aspectRatio,
      engineId,
      targetFilmDurationSec,
      individualShotDurationSec,
      sceneId,
      shotId,
      emphasis,
      flaggedShotCodes,
      promptOverrides,
      negativePromptOverride,
      activeBaseDirectives,
    ]
  );

  const activeShot = plan.shots[activeShotIndex] ?? plan.shots[0];

  const refreshStatusAndMedia = async () => {
    try {
      const [statusData, mediaData] = await Promise.all([
        fetchVideoApiStatus(),
        fetchProjectMedia(project.id),
      ]);
      setApiStatus(statusData);
      setRenderedClips(mediaData.clips);
      setAssembledFilms(mediaData.films);
      if (mediaData.clips.length > 0 && !selectedClipForPreview) {
        setSelectedClipForPreview(mediaData.clips[0]);
      }
      if (mediaData.films.length > 0 && !latestAssembledFilm) {
        setLatestAssembledFilm(mediaData.films[0]);
      }
    } catch {
      // Handled gracefully when status is unavailable
    }
  };

  useEffect(() => {
    const desiredProvider = project.videoProvider ?? 'aiport';
    const desiredEngine =
      project.videoEngine ??
      (desiredProvider === 'kling'
        ? 'Kling V3'
        : desiredProvider === 'bigmodel'
        ? 'BigModel MiniMax H3'
        : 'AIport MiniMax H3 Multimodal');
    const desiredCap = getEngineCapability(desiredEngine);
    void setVideoProvider(desiredProvider, desiredCap.modelId)
      .catch(() => {})
      .finally(() => {
        void refreshStatusAndMedia();
      });
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  // Keep internal Prompt Engine compiled behind the scenes for active shot
  useEffect(() => {
    if (!activeShot) return;
    const compiled = compileDedicatedVideoPromptPackage({
      project,
      plan,
      activeShot,
      resolution,
      emphasis,
      baseDirectives: activeBaseDirectives,
    });
    setInternalCompiledPackage(compiled);
  }, [project, plan, activeShot, resolution, emphasis, activeBaseDirectives]);

  // Non-billable pre-flight cost estimate synced with backend pricing
  useEffect(() => {
    if (
      (currentEngine.providerId !== 'aiport' &&
        currentEngine.providerId !== 'kling' &&
        currentEngine.providerId !== 'bigmodel') ||
      !activeShot
    ) {
      setCostEstimate(null);
      return;
    }
    let cancelled = false;
    estimateVideoCost({
      provider: currentEngine.providerId,
      model: currentEngine.modelId,
      engine: engineId,
      resolution,
      durationSec: activeShot.durationSec,
      sound: currentEngine.supportsNativeAudio && soundEnabled ? 'on' : 'off',
      verifyUpstream: false,
    })
      .then((res) => {
        if (!cancelled) setCostEstimate(res);
      })
      .catch(() => {
        // Keep local deterministic estimate fallback
      });
    return () => {
      cancelled = true;
    };
  }, [
    currentEngine.providerId,
    currentEngine.modelId,
    currentEngine.supportsNativeAudio,
    engineId,
    resolution,
    soundEnabled,
    activeShot?.durationSec,
  ]);

  const handleSwitchProvider = async (nextProvider: 'aiport' | 'kling' | 'bigmodel') => {
    if (switchingProvider) return;
    const targetEngineId: VideoEngineCapability['id'] =
      nextProvider === 'aiport'
        ? 'AIport MiniMax H3 Multimodal'
        : nextProvider === 'kling'
        ? currentEngine.providerId === 'kling'
          ? engineId
          : 'Kling V3'
        : currentEngine.providerId === 'bigmodel'
        ? engineId
        : 'BigModel MiniMax H3';
    const nextCap = getEngineCapability(targetEngineId);

    setSwitchingProvider(true);
    setEngineId(targetEngineId);
    const nextRes =
      nextCap.supportedResolutions && !nextCap.supportedResolutions.includes(resolution)
        ? nextCap.supportedResolutions[0]
        : resolution;
    if (nextRes !== resolution) {
      setResolution(nextRes);
    }

    let nextDur = individualShotDurationSec;
    if (!nextCap.allowedShotDurationsSec.includes(nextDur)) {
      nextDur = nextCap.allowedShotDurationsSec[0];
    }
    if (nextProvider === 'aiport' && nextRes === '1080p' && nextDur > 10) {
      nextDur = 10;
    }
    if (nextDur !== individualShotDurationSec) {
      setIndividualShotDurationSec(nextDur);
    }

    if (!nextCap.supportedAspectRatios.includes(aspectRatio)) {
      setAspectRatio(nextCap.supportedAspectRatios[0]);
    }
    if (nextProvider === 'aiport') {
      setGenerationMode('multimodal');
      setSoundEnabled(true);
    } else if (nextProvider === 'bigmodel') {
      setGenerationMode('image2video');
      setSoundEnabled(false);
    } else {
      setGenerationMode('image2video');
      setSoundEnabled(Boolean(nextCap.supportsNativeAudio));
    }
    setActiveShotIndex(0);
    setQueuedNotice(null);
    setGenerationError(null);
    setTestConnectionNotice(null);

    onUpdateProject({
      ...project,
      videoProvider: nextProvider,
      videoEngine: targetEngineId,
    });

    try {
      await setVideoProvider(nextProvider, nextCap.modelId);
      await refreshStatusAndMedia();
      await onRefreshVideoStatus?.();
    } catch {
      // Non-fatal if offline; local project state is already updated
    } finally {
      setSwitchingProvider(false);
    }
  };

  const handleEngineChange = (nextEngineId: VideoEngineCapability['id']) => {
    setEngineId(nextEngineId);
    const nextCap = getEngineCapability(nextEngineId);
    const nextRes =
      nextCap.supportedResolutions && !nextCap.supportedResolutions.includes(resolution)
        ? nextCap.supportedResolutions[0]
        : resolution;
    if (nextRes !== resolution) {
      setResolution(nextRes);
    }

    let nextDur = individualShotDurationSec;
    if (!nextCap.allowedShotDurationsSec.includes(nextDur)) {
      nextDur = nextCap.allowedShotDurationsSec[0];
    }
    if (nextCap.providerId === 'aiport' && nextRes === '1080p' && nextDur > 10) {
      nextDur = 10;
    }
    if (nextDur !== individualShotDurationSec) {
      setIndividualShotDurationSec(nextDur);
    }

    if (!nextCap.supportedAspectRatios.includes(aspectRatio)) {
      setAspectRatio(nextCap.supportedAspectRatios[0]);
    }
    if (nextCap.providerId === 'aiport') {
      setGenerationMode('multimodal');
      setSoundEnabled(true);
      onUpdateProject({
        ...project,
        videoProvider: 'aiport',
        videoEngine: nextEngineId,
      });
    } else if (nextCap.providerId === 'kling') {
      setGenerationMode('image2video');
      setSoundEnabled(Boolean(nextCap.supportsNativeAudio));
      onUpdateProject({
        ...project,
        videoProvider: 'kling',
        videoEngine: nextEngineId,
      });
    } else if (nextCap.providerId === 'bigmodel') {
      setGenerationMode('image2video');
      setSoundEnabled(false);
      onUpdateProject({
        ...project,
        videoProvider: 'bigmodel',
        videoEngine: nextEngineId,
      });
    }
    if (
      nextCap.providerId === 'aiport' ||
      nextCap.providerId === 'kling' ||
      nextCap.providerId === 'bigmodel' ||
      nextCap.providerId === 'google_free_tier'
    ) {
      void setVideoProvider(nextCap.providerId, nextCap.modelId)
        .then(async () => {
          await refreshStatusAndMedia();
          await onRefreshVideoStatus?.();
        })
        .catch(() => {});
    }
    setActiveShotIndex(0);
    setQueuedNotice(null);
    setGenerationError(null);
    setTestConnectionNotice(null);
  };

  const handleApplyTemplate = (template: CinematicPromptTemplate) => {
    const targetScene =
      project.scenes.find((s) => s.id === (activeShot?.sceneId ?? sceneId)) ?? project.scenes[0];
    const targetStoryboard =
      project.storyboards.find((sb) => sb.id === shotId) ??
      project.storyboards.find((sb) => sb.sceneId === targetScene?.id);
    const targetShotCode = activeShot?.shotCode ?? `SC${targetScene?.sceneNumber ?? '01'}-001`;

    setSelectedTemplateId(template.id);
    setCameraDirective(template.cameraAndLensDirective);
    setLightingDirective(template.lightingAndGradeDirective);
    setMoodDirective(template.moodAndPacingDirective);
    setNegativePromptOverride(template.negativePrompt);

    if (targetScene) {
      const populatedPrompt = buildTemplateShotPrompt({
        template,
        project,
        scene: targetScene,
        shot: targetStoryboard,
      });
      setPromptOverrides((prev) => ({
        ...prev,
        [targetShotCode]: populatedPrompt,
      }));
    }

    setRightPaneTab('shot');
    setTemplateAppliedNotice(
      `Applied "${template.name}" cinematic template to internal Prompt Engine directives.`
    );
  };

  const handleClearTemplate = () => {
    const targetShotCode = activeShot?.shotCode;
    setSelectedTemplateId(null);
    setCameraDirective('');
    setLightingDirective('');
    setMoodDirective('');
    setNegativePromptOverride('');
    if (targetShotCode) {
      setPromptOverrides((prev) => {
        const next = { ...prev };
        delete next[targetShotCode];
        return next;
      });
    }
    setTemplateAppliedNotice(null);
  };

  const collectReferencesForShot = (shot: ProductionShotSpec): BoundRefItem[] => {
    const refs: BoundRefItem[] = [];
    const seenUrls = new Set<string>();

    const sceneStoryboards = project.storyboards.filter((sb) => sb.sceneId === shot.sceneId);
    const matchingStoryboard =
      sceneStoryboards.find((sb) => sb.shotCode === shot.shotCode) ??
      sceneStoryboards.find((sb) => sb.id === shotId) ??
      sceneStoryboards[0];

    if (matchingStoryboard?.imageUrl && !seenUrls.has(matchingStoryboard.imageUrl)) {
      seenUrls.add(matchingStoryboard.imageUrl);
      refs.push({
        label: `Storyboard ${matchingStoryboard.shotCode} (${matchingStoryboard.shotSize}, ${matchingStoryboard.lensMm})`,
        role: 'storyboard',
        imageUrl: matchingStoryboard.imageUrl,
      });
    }

    for (const charId of shot.referenceImageIdentifiers.characterPortraitIds) {
      const char = project.characters.find((c) => c.id === charId);
      if (char?.portraitUrl && !seenUrls.has(char.portraitUrl)) {
        seenUrls.add(char.portraitUrl);
        refs.push({
          label: `Character: ${char.name} (${char.wardrobeLock})`,
          role: 'character',
          imageUrl: char.portraitUrl,
        });
      }
    }

    for (const plateId of shot.referenceImageIdentifiers.referencePlateIds) {
      const plate = project.referencePlates.find((p) => p.id === plateId);
      if (plate?.imageUrl && !seenUrls.has(plate.imageUrl)) {
        seenUrls.add(plate.imageUrl);
        refs.push({
          label: `Plate: ${plate.title} (${plate.sceneRef})`,
          role: 'plate',
          imageUrl: plate.imageUrl,
        });
      }
    }

    return refs.slice(0, currentEngine.providerId === 'aiport' ? 9 : 6);
  };

  const activeShotRefs = useMemo(
    () => (activeShot ? collectReferencesForShot(activeShot) : []),
    [activeShot, project, shotId, currentEngine.providerId]
  );

  const chainedPrevClip = useMemo(
    () => (chainPreviousClipId ? renderedClips.find((c) => c.id === chainPreviousClipId) : undefined),
    [chainPreviousClipId, renderedClips]
  );

  const resolvedFirstFrameItem = useMemo(() => {
    if (firstFrameSelection === 'none') return null;
    if (firstFrameSelection !== 'auto') {
      const matched = activeShotRefs.find((r) => r.imageUrl === firstFrameSelection);
      if (matched) return matched;
    }
    if (chainedPrevClip?.endFrameUrl) {
      return {
        label: `Previous Shot ${chainedPrevClip.shotCode} Ending Frame`,
        role: 'storyboard' as const,
        imageUrl: chainedPrevClip.endFrameUrl,
      };
    }
    return activeShotRefs[0] ?? null;
  }, [firstFrameSelection, activeShotRefs, chainedPrevClip]);

  const handleTestConnection = async () => {
    setTestingConnection(true);
    setGenerationError(null);
    setTestConnectionNotice(null);
    setDiagnosticRawPayload(null);
    const providerToCheck =
      currentEngine.providerId === 'aiport'
        ? 'aiport'
        : currentEngine.providerId === 'kling'
        ? 'kling'
        : currentEngine.providerId === 'bigmodel'
        ? 'bigmodel'
        : 'google_free_tier';
    try {
      const result = await testVideoApiConnection(providerToCheck, currentEngine.modelId);
      if (result.ok) {
        if (providerToCheck === 'aiport' && result.keyVerified) {
          setTestConnectionNotice({
            ok: true,
            text: `MINIMAX CONNECTED — Verified AIPORT_API_KEY via non-billable /v1/balance check${
              typeof result.balanceIdr === 'number'
                ? ` (Balance: Rp ${result.balanceIdr.toLocaleString('en-US')})`
                : ''
            } for model ${result.model || 'minimax-h3-multimodal'}.`,
          });
        } else if (providerToCheck === 'kling' && result.keyVerified) {
          setTestConnectionNotice({
            ok: true,
            text: `KLING CONNECTED — Verified KLING_API_KEY via Bearer authentication against Kling Open Platform (non-billable check, model ${result.model || activeKlingId}).`,
          });
        } else if (providerToCheck === 'bigmodel' && result.keyVerified) {
          setTestConnectionNotice({
            ok: true,
            text: `BIGMODEL CONNECTED — Verified BIGMODEL_API_KEY on backend (non-billable check, model ${result.model || activeBigModelId}).`,
          });
        } else {
          setTestConnectionNotice({
            ok: false,
            text:
              result.statusLabel ||
              'FREE VIDEO GENERATION NOT AVAILABLE — No free-tier Google MP4 model.',
          });
        }
      } else if (result.error) {
        setGenerationError(result.error);
        setDiagnosticRawPayload(result.error.diagnostics ?? result);
      }
      await refreshStatusAndMedia();
      await onRefreshVideoStatus?.();
    } catch (err) {
      if (err instanceof VideoApiRequestError) {
        setGenerationError(err.info);
        setDiagnosticRawPayload(err.rawResponseBody);
      } else {
        setGenerationError({
          code: 'CONNECTION_TEST_FAILED',
          message: err instanceof Error ? err.message : 'Unable to reach video backend.',
        });
      }
    } finally {
      setTestingConnection(false);
    }
  };

  const startPollingJob = (jobId: string) => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
    }
    pollTimerRef.current = window.setInterval(() => {
      void (async () => {
        try {
          const updatedJob = await pollVideoJob(jobId);
          setActiveJob(updatedJob);
          if (updatedJob.status === 'completed') {
            if (pollTimerRef.current !== null) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            if (updatedJob.clip) {
              setSelectedClipForPreview(updatedJob.clip);
            }
            await refreshStatusAndMedia();
          } else if (updatedJob.status === 'failed') {
            if (pollTimerRef.current !== null) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            if (updatedJob.error) {
              setGenerationError(updatedJob.error);
              setDiagnosticRawPayload(updatedJob.error.diagnostics ?? updatedJob.error);
            }
            await refreshStatusAndMedia();
          }
        } catch (err) {
          if (pollTimerRef.current !== null) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          if (err instanceof VideoApiRequestError) {
            setGenerationError(err.info);
            setDiagnosticRawPayload(err.rawResponseBody);
          }
        }
      })();
    }, 2500);
  };

  // Main Action: GENERATE VIDEO (runs internal Prompt Engine behind the scenes, then dispatches to selected provider)
  const handleGenerateVideo = async () => {
    if (!activeShot) return;

    setGenerationError(null);
    setDiagnosticRawPayload(null);
    setQueuedNotice(null);

    // 1. Run internal Prompt Engine behind the scenes
    const compiled = compileDedicatedVideoPromptPackage({
      project,
      plan,
      activeShot,
      resolution,
      emphasis,
      baseDirectives: activeBaseDirectives,
    });
    setInternalCompiledPackage(compiled);

    // 2. Collect bound reference images + optional previous clip ending frame + explicit first-frame image
    const referencePayload: ReferenceImagePayload[] = [];
    const prevClip = chainedPrevClip;

    if (prevClip?.endFrameUrl) {
      referencePayload.push({
        label: `Previous Shot ${prevClip.shotCode} Ending Frame`,
        role: 'previous_frame',
        pathOrDataUrl: prevClip.endFrameUrl,
      });
    }

    const maxRefs = currentEngine.providerId === 'aiport' ? 9 : 6;
    for (const ref of activeShotRefs) {
      if (referencePayload.length >= maxRefs) break;
      referencePayload.push({
        label: ref.label,
        role: ref.role,
        pathOrDataUrl: ref.imageUrl,
      });
    }

    const charLockSummary =
      activeShot.continuityLocks.characters.length > 0
        ? `Characters: ${activeShot.continuityLocks.characters
            .map(
              (c) =>
                `${c.name} [${c.isLocked !== false ? 'LOCKED' : 'UNLOCKED'}${
                  c.hasPortrait ? ' + Portrait Ref' : ''
                }]`
            )
            .join(', ')}`
        : 'Characters: None';

    const continuitySummary = [
      charLockSummary,
      `Location: ${activeShot.continuityLocks.location}`,
      `Lighting: ${activeShot.continuityLocks.lighting}`,
      `Props: ${activeShot.continuityLocks.props.join(', ') || 'None'}`,
      `Action: ${activeShot.continuityLocks.actionContinuity}`,
    ].join(' | ');

    if (exceedsBalanceCap) {
      setGenerationError({
        code: 'COST_EXCEEDS_BALANCE_CAP',
        httpStatus: 402,
        message: `Blocked before dispatch: estimated cost $${estimatedCostUsd.toFixed(
          2
        )} USD exceeds the $${availableCapUsd.toFixed(
          2
        )} USD available balance cap. Set Clip Length to 5s and MP4 Resolution to 480p on minimax-h3 ($0.10 USD).`,
        actionRequired:
          'Select MiniMax H3 (minimax-h3) at 480p and 5s/clip ($0.10 USD) to stay within the USD 0.10 balance limit.',
      });
      return;
    }

    const effectiveMode: 'text2video' | 'image2video' | 'multimodal' =
      currentEngine.providerId === 'aiport'
        ? generationMode === 'text2video'
          ? 'text2video'
          : 'multimodal'
        : currentEngine.providerId === 'kling'
        ? generationMode === 'text2video'
          ? 'text2video'
          : 'image2video'
        : 'image2video';

    if (currentEngine.providerId === 'kling' && effectiveMode === 'image2video' && !resolvedFirstFrameItem) {
      setGenerationError({
        code: 'KLING_IMAGE_REQUIRED',
        httpStatus: 400,
        message:
          'Image-to-Video mode requires a first-frame image. Select a storyboard/character reference frame or switch mode to Text-to-Video.',
        actionRequired: 'Choose a First-Frame image source or select Text-to-Video mode.',
      });
      return;
    }

    const includeReferences =
      effectiveMode === 'text2video' ? [] : referencePayload;
    const resolvedFirstFrameForDispatch =
      effectiveMode === 'text2video' ? null : resolvedFirstFrameItem?.imageUrl ?? null;

    try {
      const job = await startVideoGeneration({
        provider:
          currentEngine.providerId === 'aiport'
            ? 'aiport'
            : currentEngine.providerId === 'kling'
            ? 'kling'
            : currentEngine.providerId === 'bigmodel'
            ? 'bigmodel'
            : 'google_free_tier',
        model: currentEngine.modelId,
        projectId: project.id,
        sceneId: activeShot.sceneId,
        shotCode: activeShot.shotCode,
        engine: engineId,
        prompt: activeShot.prompt,
        negativePrompt: compiled.negativePrompt,
        aspectRatio,
        durationSec: activeShot.durationSec,
        resolution,
        frameRate: 24,
        generationMode: effectiveMode,
        sound:
          (currentEngine.providerId === 'kling' || currentEngine.providerId === 'aiport') &&
          currentEngine.supportsNativeAudio &&
          soundEnabled
            ? 'on'
            : 'off',
        firstFrameImage: resolvedFirstFrameForDispatch,
        referenceImages: includeReferences,
        characterIds: activeShot.continuityLocks.characters.map((c) => c.id),
        previousClipId: prevClip?.id ?? null,
        continuitySummary,
      });

      setActiveJob(job);
      startPollingJob(job.id);
      setTimeout(() => {
        videoStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 40);
    } catch (err) {
      if (err instanceof VideoApiRequestError) {
        setGenerationError(err.info);
        setDiagnosticRawPayload(err.rawResponseBody);
        setShowDiagnostics(false);
      } else {
        setGenerationError({
          code: 'VIDEO_GENERATION_FAILED',
          message:
            err instanceof Error
              ? err.message
              : 'Unable to start video generation request on backend.',
        });
      }
      await refreshStatusAndMedia();
      setTimeout(() => {
        videoStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 40);
    }
  };

  const handleAssembleFilm = async () => {
    if (renderedClips.length < 2) return;
    setAssemblingFilm(true);
    setAssemblyError(null);
    try {
      const orderedIds = [...renderedClips].reverse().map((c) => c.id);
      const film = await assembleFilm({
        projectId: project.id,
        title: `${project.title} — Sequential Cut`,
        clipIds: orderedIds,
        aspectRatio,
      });
      setLatestAssembledFilm(film);
      await refreshStatusAndMedia();
    } catch (err) {
      setAssemblyError(
        err instanceof VideoApiRequestError || err instanceof Error
          ? err.message
          : 'Failed to assemble sequential MP4 film.'
      );
    } finally {
      setAssemblingFilm(false);
    }
  };

  const handleChainNextShot = (fromClip: RenderedVideoClip) => {
    setChainPreviousClipId(fromClip.id);
    if (activeShotIndex < plan.shots.length - 1) {
      setActiveShotIndex(activeShotIndex + 1);
    }
    videoStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleCopyGeneratedPrompt = async () => {
    if (!internalCompiledPackage) return;
    await navigator.clipboard.writeText(internalCompiledPackage.fullCinematicPrompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 1800);
  };

  const handleCopyGeneratedNegative = async () => {
    if (!internalCompiledPackage) return;
    await navigator.clipboard.writeText(internalCompiledPackage.negativePrompt);
    setCopiedNegative(true);
    setTimeout(() => setCopiedNegative(false), 1800);
  };

  const handleExportPromptTxt = () => {
    if (!internalCompiledPackage) return;
    const blob = new Blob([internalCompiledPackage.txtExportContent], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = project.title.toLowerCase().replace(/\s+/g, '-');
    a.download = `uipm-${slug}-${internalCompiledPackage.shotCode.toLowerCase()}-spec.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportProductionJson = () => {
    const jsonPayload = internalCompiledPackage
      ? internalCompiledPackage.productionDataJson
      : plan.exportJson;
    const blob = new Blob([jsonPayload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = project.title.toLowerCase().replace(/\s+/g, '-');
    a.download = `uipm-${slug}-${plan.isFullFilmMode ? 'full-film' : activeShot?.shotCode.toLowerCase() ?? 'shot'}-production-data.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleToggleFlagForRevision = (shotCode: string) => {
    setFlaggedShotCodes((prev) => {
      const next = new Set(prev);
      if (next.has(shotCode)) next.delete(shotCode);
      else next.add(shotCode);
      return next;
    });
  };

  const handleOverrideShotPrompt = (shotCode: string, text: string) => {
    setPromptOverrides((prev) => ({
      ...prev,
      [shotCode]: text,
    }));
  };

  const handleResetShotPrompt = (shotCode: string) => {
    setPromptOverrides((prev) => {
      const next = { ...prev };
      delete next[shotCode];
      return next;
    });
  };

  const handleCopyShotOnly = async () => {
    if (!activeShot) return;
    await navigator.clipboard.writeText(activeShot.prompt);
    setCopiedShotOnly(true);
    setTimeout(() => setCopiedShotOnly(false), 1800);
  };

  const handleStageInLibrary = () => {
    if (!activeShot) return;
    const promptToStage =
      internalCompiledPackage && internalCompiledPackage.shotCode === activeShot.shotCode
        ? internalCompiledPackage.fullCinematicPrompt
        : activeShot.prompt;

    const pkg: QueuedPromptPackage = {
      id: `q-${Date.now()}`,
      createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      projectId: project.id,
      sceneId: activeShot.sceneId,
      shotId: plan.isFullFilmMode ? `batch-${plan.totalRequiredShots}-shots` : shotId || 'master',
      shotCode: plan.isFullFilmMode
        ? `FULL-FILM (${plan.totalRequiredShots} shots)`
        : activeShot.shotCode,
      engine: currentEngine.id,
      aspectRatio,
      durationSec: plan.totalPlannedSeconds,
      targetFilmDurationSec: plan.targetFilmDurationSec,
      totalShots: plan.totalRequiredShots,
      productionMode: plan.isFullFilmMode ? 'Full Film Production' : 'Single Shot',
      masterPrompt: promptToStage,
      negativePrompt: plan.masterNegativePrompt,
      estimatedCredits: activeShot.durationSec * currentEngine.estimatedCreditsPerSec,
      cloudDestinationUri: `uipm-vault://${project.id}/renders/${plan.isFullFilmMode ? 'full-film-plan' : activeShot.shotCode}.mp4`,
      dispatchState: 'Draft Saved',
    };

    onUpdateProject({
      ...project,
      queuedPrompts: [pkg, ...project.queuedPrompts],
    });
    setQueuedNotice(
      plan.isFullFilmMode
        ? `Production sequence (${plan.totalRequiredShots} shots · ${plan.totalPlannedSeconds}s) staged in Video Production Library.`
        : `Shot ${activeShot.shotCode} staged in Video Production Library.`
    );
  };

  if (project.scenes.length === 0 || !activeShot) {
    return (
      <div className="p-10 rounded-xl bg-[#0B1324] border border-white/10 text-center text-xs text-[#A7B4C9]">
        Create at least one Scene in Scene Director to generate MP4 video clips.
      </div>
    );
  }

  const isGenerating = activeJob?.status === 'in_progress' || activeJob?.status === 'queued';
  const isAiportSelected = currentEngine.providerId === 'aiport';
  const isKlingSelected = currentEngine.providerId === 'kling';
  const isBigModelSelected = currentEngine.providerId === 'bigmodel';
  const activeAiportModelId = 'minimax-h3-multimodal';
  const activeKlingId = currentEngine.modelId || 'kling-v3';
  const activeBigModelId = currentEngine.modelId || 'minimax-h3';
  const activeModelId = isAiportSelected
    ? activeAiportModelId
    : isKlingSelected
    ? activeKlingId
    : activeBigModelId;
  const activeKlingAudio = Boolean(isKlingSelected && currentEngine.supportsNativeAudio && soundEnabled);

  const localAiportRateIdr =
    resolution === '480p' ? 370 : resolution === '1080p' ? 925 : 463;
  const ratePerSecIdr = costEstimate?.ratePerSecIdr ?? localAiportRateIdr;
  const estimatedCostIdr =
    costEstimate?.estimatedCostIdr ?? Math.round(activeShot.durationSec * ratePerSecIdr);

  const localKlingRate =
    activeKlingId === 'kling-v2-5-turbo'
      ? resolution === '1080p'
        ? 0.098
        : 0.062
      : activeKlingId === 'kling-v2-6'
      ? resolution === '1080p'
        ? activeKlingAudio
          ? 0.14
          : 0.112
        : activeKlingAudio
        ? 0.098
        : 0.07
      : resolution === '1080p'
      ? activeKlingAudio
        ? 0.14
        : 0.112
      : activeKlingAudio
      ? 0.112
      : 0.084;

  const ratePerSecUsd = isAiportSelected
    ? Number((ratePerSecIdr / 18500).toFixed(4))
    : isKlingSelected
    ? localKlingRate
    : activeBigModelId === 'grok-imagine-video-1.5'
    ? 0.07
    : resolution === '720p'
    ? 0.03
    : 0.02;

  const localEstimatedCostUsd = Number((activeShot.durationSec * ratePerSecUsd).toFixed(4));
  const estimatedCostUsd = costEstimate?.estimatedCostUsd ?? localEstimatedCostUsd;
  const localKlingUnits = Number(
    (
      (activeKlingId === 'kling-v2-5-turbo'
        ? resolution === '1080p'
          ? 3.5
          : 2.2
        : activeKlingId === 'kling-v2-6'
        ? resolution === '1080p'
          ? activeKlingAudio
            ? 5
            : 4
          : activeKlingAudio
          ? 3.5
          : 2.5
        : resolution === '1080p'
        ? activeKlingAudio
          ? 5
          : 4
        : activeKlingAudio
        ? 4
        : 3) *
      (activeShot.durationSec / 5)
    ).toFixed(2)
  );
  const estimatedUnits = isKlingSelected ? costEstimate?.estimatedUnits ?? localKlingUnits : null;

  const maxBalanceCapUsd =
    costEstimate?.maxAllowedBalanceUsd ?? apiStatus?.bigmodel?.maxAllowedBalanceUsd ?? 0.1;
  const availableCapUsd =
    costEstimate?.availableBalanceUsd ??
    (typeof apiStatus?.bigmodel?.liveBalanceUsd === 'number'
      ? Math.min(maxBalanceCapUsd, apiStatus.bigmodel.liveBalanceUsd)
      : maxBalanceCapUsd);
  const exceedsBalanceCap = isBigModelSelected && estimatedCostUsd > availableCapUsd + 1e-9;

  const hasAiportKey = apiStatus?.hasAiportKey === true || apiStatus?.minimax?.hasApiKey === true;
  const minimaxVerified = apiStatus?.minimax?.keyVerified === true;
  const hasKlingKey = apiStatus?.hasKlingKey === true || apiStatus?.kling?.hasApiKey === true;
  const klingVerified = apiStatus?.kling?.keyVerified === true;
  const hasBigmodelKey = apiStatus?.hasBigmodelKey === true || apiStatus?.bigmodel?.hasApiKey === true;
  const bigmodelVerified = apiStatus?.bigmodel?.keyVerified === true;

  const isConnected = isAiportSelected
    ? minimaxVerified
    : isKlingSelected
    ? klingVerified
    : isBigModelSelected
    ? bigmodelVerified
    : apiStatus?.freeVideoAvailable === true;

  const minimaxStatusText: string = minimaxVerified
    ? MINIMAX_CONNECTED_BANNER
    : apiStatus?.minimax?.connectionState === 'error'
    ? 'MINIMAX AUTH ERROR'
    : hasAiportKey
    ? 'MINIMAX KEY UNTESTED'
    : VIDEO_ENGINE_NOT_CONNECTED_BANNER;

  const klingStatusText: string = klingVerified
    ? VIDEO_ENGINE_CONNECTED_BANNER
    : apiStatus?.kling?.connectionState === 'error'
    ? 'KLING AUTH ERROR'
    : hasKlingKey
    ? 'KLING KEY UNTESTED'
    : 'KLING_API_KEY NOT SET';

  const bigmodelStatusText: string = bigmodelVerified
    ? BIGMODEL_CONNECTED_BANNER
    : apiStatus?.bigmodel?.connectionState === 'error'
    ? 'BIGMODEL AUTH ERROR'
    : hasBigmodelKey
    ? 'BIGMODEL KEY UNTESTED'
    : 'BIGMODEL_API_KEY NOT SET';

  const statusBadgeText = isAiportSelected
    ? minimaxStatusText
    : isKlingSelected
    ? klingStatusText
    : isBigModelSelected
    ? bigmodelStatusText
    : 'FREE VIDEO GENERATION NOT AVAILABLE';

  const aiportAllowedDurations =
    resolution === '1080p'
      ? currentEngine.allowedShotDurationsSec.filter((s) => s <= 10)
      : currentEngine.allowedShotDurationsSec;

  return (
    <div className="space-y-6">
      {/* Header with Provider Switcher & Prominent GENERATE VIDEO Button */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#E8C96D]">
            {isAiportSelected
              ? 'AI Video Generator — AIport MiniMax H3 Multimodal (Standard)'
              : isKlingSelected
              ? `AI Video Generator — Kling AI (${activeKlingId} · Premium)`
              : isBigModelSelected
              ? `AI Video Generator — BigModel.io (${activeBigModelId})`
              : 'AI Video Generator — Google AI Studio (Free Tier Only)'}
          </h2>
          <p className="text-xs text-[#A7B4C9] mt-0.5">
            {isAiportSelected
              ? 'Standard Video Engine via AIport (minimax-h3-multimodal): prompt-only or multimodal up to 9 image references, 480p/720p/1080p, 4–15s MP4 (per-project provider saved).'
              : isKlingSelected
              ? 'Premium Video Engine via Kling AI Open Platform with Text-to-Video, Image-to-Video, and native audio (per-project provider saved).'
              : isBigModelSelected
              ? `Compiles continuity-locked cinematic video prompts with pre-flight cost verification ($${maxBalanceCapUsd.toFixed(
                  2
                )} USD cap) via BigModel.io fallback (per-project provider saved).`
              : 'Prompt-only inspection mode (no free-tier MP4 synthesis on Google AI Studio).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Active Provider Switcher: MiniMax H3 (Standard) vs Kling (Premium) vs BigModel */}
          <div
            role="group"
            aria-label="Active video generation provider"
            className="inline-flex items-center p-1 rounded-lg bg-[#080E1B] border border-[#D4AF37]/30"
          >
            <button
              type="button"
              disabled={switchingProvider}
              onClick={() => void handleSwitchProvider('aiport')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isAiportSelected
                  ? 'bg-[#142038] text-[#E8C96D] border border-[#D4AF37]/45'
                  : 'text-[#A7B4C9] hover:text-[#F4F1EA] border border-transparent'
              }`}
            >
              MiniMax H3 (Std)
            </button>
            <button
              type="button"
              disabled={switchingProvider}
              onClick={() => void handleSwitchProvider('kling')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isKlingSelected
                  ? 'bg-[#142038] text-[#E8C96D] border border-[#D4AF37]/45'
                  : 'text-[#A7B4C9] hover:text-[#F4F1EA] border border-transparent'
              }`}
            >
              Kling (Prem)
            </button>
            <button
              type="button"
              disabled={switchingProvider}
              onClick={() => void handleSwitchProvider('bigmodel')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isBigModelSelected
                  ? 'bg-[#142038] text-[#E8C96D] border border-[#D4AF37]/45'
                  : 'text-[#A7B4C9] hover:text-[#F4F1EA] border border-transparent'
              }`}
            >
              BigModel
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleTestConnection()}
            disabled={testingConnection}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-[#D4AF37]/30 hover:border-[#D4AF37]/60 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#D4AF37] ${testingConnection ? 'animate-spin' : ''}`} />
            <span>
              {testingConnection
                ? 'Checking...'
                : isAiportSelected
                ? 'Verify MiniMax Key'
                : isKlingSelected
                ? 'Verify Kling Key'
                : isBigModelSelected
                ? 'Verify BigModel Key'
                : 'Verify Free-Tier Key'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleStageInLibrary}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-white/15 hover:border-[#D4AF37]/50 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5 text-[#A7B4C9]" />
            <span>Stage Plan</span>
          </button>

          <button
            type="button"
            onClick={() => void handleGenerateVideo()}
            disabled={isGenerating || exceedsBalanceCap}
            title={
              exceedsBalanceCap
                ? `Blocked: estimated cost $${estimatedCostUsd.toFixed(2)} USD exceeds $${availableCapUsd.toFixed(2)} USD balance cap`
                : undefined
            }
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-bold tracking-wider uppercase text-[#060911] bg-gradient-to-r from-[#F3D77A] via-[#E8C96D] to-[#D4AF37] hover:brightness-110 disabled:opacity-65 shadow-lg shadow-[#D4AF37]/15 transition-all cursor-pointer"
          >
            {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
            <span>{isGenerating ? 'RENDERING...' : 'GENERATE VIDEO'}</span>
          </button>
        </div>
      </div>

      {/* Provider Readiness Banner */}
      <section
        className={`p-4 rounded-xl border flex flex-wrap items-start justify-between gap-4 ${
          exceedsBalanceCap
            ? 'bg-[#0B1324] border-red-500/45'
            : isConnected
            ? 'bg-[#0B1324] border-emerald-500/35'
            : 'bg-[#0B1324] border-amber-500/45'
        }`}
      >
        <div className="flex items-start gap-3 max-w-3xl">
          {isConnected && !exceedsBalanceCap ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${exceedsBalanceCap ? 'text-red-400' : 'text-amber-400'}`} />
          )}
          <div className="text-xs text-[#A7B4C9] leading-relaxed space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`font-semibold tracking-wide font-mono ${
                  exceedsBalanceCap
                    ? 'text-red-300'
                    : isConnected
                    ? 'text-emerald-400'
                    : 'text-amber-300'
                }`}
              >
                {statusBadgeText}
              </span>
              <span className="text-[#6F7E97]" aria-hidden="true">·</span>
              <span className="font-mono text-[11px] text-[#F4F1EA]">
                Target Spec: {aspectRatio} · {resolution} · 24fps · MP4
              </span>
              <span className="text-[#6F7E97]" aria-hidden="true">·</span>
              <span className="font-mono text-[11px] text-[#A7B4C9]">
                MiniMax (Std):{' '}
                <span className={minimaxVerified ? 'text-emerald-400' : hasAiportKey ? 'text-sky-300' : 'text-amber-300'}>
                  {minimaxStatusText}
                </span>{' '}
                | Kling (Prem):{' '}
                <span className={klingVerified ? 'text-emerald-400' : hasKlingKey ? 'text-sky-300' : 'text-amber-300'}>
                  {klingStatusText}
                </span>
              </span>
            </div>

            {isAiportSelected ? (
              <p className="text-[11px] text-[#A7B4C9]">
                Provider: <strong className="text-[#F4F1EA]">AIport (Standard Engine)</strong> · Model:{' '}
                <span className="font-mono text-[#E8C96D]">{activeAiportModelId}</span> · Mode:{' '}
                <span className="font-mono text-[#F4F1EA]">
                  {generationMode === 'text2video' ? 'Prompt-Only (Text-to-Video)' : 'Multimodal (Text + Optional Refs)'}
                </span>{' '}
                · Est:{' '}
                <span className="font-mono text-[#E8C96D]">
                  Rp {estimatedCostIdr.toLocaleString('en-US')} (~${estimatedCostUsd.toFixed(2)} USD)
                </span>
                .{' '}
                {minimaxVerified
                  ? `AIPORT_API_KEY verified via non-billable /v1/balance check${
                      typeof apiStatus?.minimax?.balanceIdr === 'number'
                        ? ` (Balance: Rp ${apiStatus.minimax.balanceIdr.toLocaleString('en-US')})`
                        : ''
                    }.`
                  : hasAiportKey
                  ? 'AIPORT_API_KEY configured on backend — click Verify MiniMax Key to check /v1/balance.'
                  : 'Add AIPORT_API_KEY in AI Studio Settings > Secrets.'}
                <span className="ml-2 font-mono text-[10px] text-[#6F7E97]">
                  [AIPORT_API_KEY: {hasAiportKey ? 'Set' : 'Missing'}]
                </span>
              </p>
            ) : isKlingSelected ? (
              <p className="text-[11px] text-[#A7B4C9]">
                Provider: <strong className="text-[#F4F1EA]">Kling AI (Premium Engine)</strong> · Model:{' '}
                <span className="font-mono text-[#E8C96D]">{activeKlingId}</span> · Mode:{' '}
                <span className="font-mono text-[#F4F1EA]">{generationMode}</span> · Audio:{' '}
                <span className="font-mono text-[#F4F1EA]">
                  {activeKlingAudio ? 'Native Audio ON' : 'Silent'}
                </span>{' '}
                · Est:{' '}
                <span className="font-mono text-[#E8C96D]">
                  ~${estimatedCostUsd.toFixed(2)} USD ({estimatedUnits ?? localKlingUnits} units)
                </span>
                .{' '}
                {klingVerified
                  ? 'KLING_API_KEY verified via Bearer authentication (non-billable check).'
                  : hasKlingKey
                  ? 'KLING_API_KEY configured on backend — click Verify Kling Key to confirm Bearer authentication.'
                  : 'Add KLING_API_KEY in AI Studio Settings > Secrets.'}
                <span className="ml-2 font-mono text-[10px] text-[#6F7E97]">
                  [KLING_API_KEY: {hasKlingKey ? 'Set' : 'Missing'}]
                </span>
              </p>
            ) : isBigModelSelected ? (
              <p className="text-[11px] text-[#A7B4C9]">
                Provider: <strong className="text-[#F4F1EA]">BigModel.io</strong> · Model:{' '}
                <span className="font-mono text-[#E8C96D]">{activeBigModelId}</span> · Endpoint:{' '}
                <span className="font-mono text-[#F4F1EA]">POST https://bigmodel.io/v1/videos</span> ·{' '}
                <span className={`font-mono font-semibold ${exceedsBalanceCap ? 'text-red-300' : 'text-emerald-400'}`}>
                  Pre-Flight Est: ${estimatedCostUsd.toFixed(2)} USD / ${availableCapUsd.toFixed(2)} USD Cap
                </span>
                .{' '}
                {bigmodelVerified
                  ? 'BIGMODEL_API_KEY verified on backend.'
                  : hasBigmodelKey
                  ? 'BIGMODEL_API_KEY configured on backend — click Verify BigModel Key to confirm authentication.'
                  : 'Add BIGMODEL_API_KEY in AI Studio Settings > Secrets.'}
              </p>
            ) : (
              <p className="text-[11px] text-[#A7B4C9]">
                No officially supported Google AI Studio model generates downloadable MP4 files on the{' '}
                <strong className="text-[#F4F1EA]">FREE TIER</strong>. Select{' '}
                <strong className="text-[#E8C96D]">AIport · MiniMax H3 Multimodal (Standard)</strong> or{' '}
                <strong className="text-[#E8C96D]">Kling AI · Kling V3 (Premium)</strong> to render MP4 clips.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
          <div>
            <span className="text-[#6F7E97]">Rendered MP4s: </span>
            <span className="text-[#E8C96D]">{renderedClips.length}</span>
          </div>
          {isAiportSelected ? (
            <div>
              <span className="text-[#6F7E97]">Est. Cost: </span>
              <span className="text-[#E8C96D]">
                Rp {estimatedCostIdr.toLocaleString('en-US')} (~${estimatedCostUsd.toFixed(2)})
              </span>
            </div>
          ) : isKlingSelected ? (
            <div>
              <span className="text-[#6F7E97]">Est. Cost: </span>
              <span className="text-[#E8C96D]">
                ~${estimatedCostUsd.toFixed(2)} · {estimatedUnits ?? localKlingUnits}u
              </span>
            </div>
          ) : (
            <div>
              <span className="text-[#6F7E97]">Balance Cap: </span>
              <span className={exceedsBalanceCap ? 'text-red-300' : 'text-emerald-400'}>
                ${availableCapUsd.toFixed(2)} USD
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={onNavigateLibrary}
            className="font-sans font-medium text-[#E8C96D] hover:underline cursor-pointer"
          >
            Open Video Library ({renderedClips.length})
          </button>
        </div>
      </section>

      {testConnectionNotice && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-start gap-2.5 ${
            testConnectionNotice.ok
              ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
              : 'bg-amber-950/35 border-amber-500/40 text-amber-200'
          }`}
        >
          {testConnectionNotice.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          )}
          <span>{testConnectionNotice.text}</span>
        </div>
      )}

      {queuedNotice && (
        <div className="p-3.5 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-xs text-emerald-300">
          {queuedNotice}
        </div>
      )}

      {/* Primary Video Prompt Input & Output Stage */}
      <section
        ref={videoStageRef}
        aria-labelledby="video-generation-stage-heading"
        className="rounded-xl bg-[#0B1324] border border-[#D4AF37]/40 overflow-hidden shadow-xl shadow-black/25"
      >
        <div className="px-6 py-4 bg-[#080E1B] border-b border-[#D4AF37]/25 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Clapperboard className="w-4 h-4 text-[#D4AF37]" />
              <h3 id="video-generation-stage-heading" className="font-display text-sm font-semibold text-[#E8C96D]">
                {isAiportSelected
                  ? `Video Prompt & AIport MiniMax Render Stage (${activeAiportModelId})`
                  : isKlingSelected
                  ? `Video Prompt & Kling AI Render Stage (${activeKlingId})`
                  : isBigModelSelected
                  ? `Video Prompt & BigModel.io Render Stage (${activeBigModelId})`
                  : 'Video Prompt & Google AI Studio Render Stage'}
              </h3>
              <span className="text-[#6F7E97]" aria-hidden="true">·</span>
              <span className={`font-mono text-[11px] ${isConnected ? 'text-emerald-400' : 'text-amber-300'}`}>
                {statusBadgeText}
              </span>
            </div>
            <p className="text-[11px] text-[#A7B4C9]">
              Active Shot: <span className="font-mono text-[#E8C96D]">{activeShot.shotCode}</span> ({activeShot.slugline}) ·{' '}
              {aspectRatio} · {resolution} · 24fps · MP4 ({activeShot.durationSec}s)
              {isAiportSelected &&
                ` · ${generationMode === 'text2video' ? 'text2video' : `multimodal (${activeShotRefs.length} refs max 9)`}`}
              {isKlingSelected && ` · ${generationMode} · ${activeKlingAudio ? 'Audio ON' : 'Silent'}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {renderedClips.length >= 2 && (
              <button
                type="button"
                onClick={() => void handleAssembleFilm()}
                disabled={assemblingFilm}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-[#D4AF37]/35 hover:border-[#D4AF37] disabled:opacity-60 cursor-pointer"
              >
                {assemblingFilm ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E8C96D]" /> : <Film className="w-3.5 h-3.5 text-[#E8C96D]" />}
                <span>{assemblingFilm ? 'Assembling MP4...' : `Assemble Film (${renderedClips.length} clips)`}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleGenerateVideo()}
              disabled={isGenerating || exceedsBalanceCap}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold tracking-wider uppercase text-[#060911] bg-gradient-to-r from-[#F3D77A] via-[#E8C96D] to-[#D4AF37] hover:brightness-110 disabled:opacity-65 cursor-pointer"
            >
              {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{isGenerating ? 'RENDERING...' : 'GENERATE VIDEO'}</span>
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Always-Visible Video Prompt Input Field */}
          <div className="p-4 rounded-lg bg-[#080E1B] border border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="video-prompt-input" className="text-xs font-semibold text-[#E8C96D]">
                Video Prompt ({activeShot.shotCode})
              </label>
              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                {promptOverrides[activeShot.shotCode] && (
                  <button
                    type="button"
                    onClick={() => handleResetShotPrompt(activeShot.shotCode)}
                    className="text-[#E8C96D] hover:underline cursor-pointer"
                  >
                    Reset Auto-Compiled
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopyShotOnly()}
                  className="inline-flex items-center gap-1 text-[#A7B4C9] hover:text-[#F4F1EA] cursor-pointer"
                >
                  {copiedShotOnly ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedShotOnly ? 'Copied' : 'Copy Video Prompt'}</span>
                </button>
              </div>
            </div>
            <textarea
              id="video-prompt-input"
              rows={3}
              value={activeShot.prompt}
              onChange={(e) => handleOverrideShotPrompt(activeShot.shotCode, e.target.value)}
              placeholder="Enter or customize the cinematic Video Prompt for this shot..."
              className="w-full p-3 rounded-lg bg-[#060911] border border-white/15 focus:border-[#D4AF37] focus:outline-none text-xs font-mono text-[#F4F1EA] leading-relaxed"
            />

            {/* AIport MiniMax H3 Multimodal Generation Mode (Multimodal / Prompt-Only) */}
            {isAiportSelected && (
              <div className="pt-2 border-t border-white/8 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-[#A7B4C9]">MiniMax Mode:</span>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-[#060911] border border-white/12">
                    <button
                      type="button"
                      onClick={() => setGenerationMode('multimodal')}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                        generationMode !== 'text2video'
                          ? 'bg-[#142038] text-[#E8C96D]'
                          : 'text-[#A7B4C9] hover:text-[#F4F1EA]'
                      }`}
                    >
                      Multimodal (Prompt + Refs)
                    </button>
                    <button
                      type="button"
                      onClick={() => setGenerationMode('text2video')}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                        generationMode === 'text2video'
                          ? 'bg-[#142038] text-[#E8C96D]'
                          : 'text-[#A7B4C9] hover:text-[#F4F1EA]'
                      }`}
                    >
                      Prompt-Only (No Images)
                    </button>
                  </div>
                </div>

                <span className="text-[11px] font-mono text-[#A7B4C9]">
                  {generationMode === 'text2video'
                    ? 'Sending text prompt only'
                    : `Up to 9 optional image_urls (${activeShotRefs.length} bound)`}
                </span>
              </div>
            )}

            {/* Kling Generation Mode (Text-to-Video / Image-to-Video) & Native Audio Toggle */}
            {isKlingSelected && (
              <div className="pt-2 border-t border-white/8 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-[#A7B4C9]">Kling Mode:</span>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-[#060911] border border-white/12">
                    <button
                      type="button"
                      onClick={() => setGenerationMode('text2video')}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                        generationMode === 'text2video'
                          ? 'bg-[#142038] text-[#E8C96D]'
                          : 'text-[#A7B4C9] hover:text-[#F4F1EA]'
                      }`}
                    >
                      Text-to-Video
                    </button>
                    <button
                      type="button"
                      onClick={() => setGenerationMode('image2video')}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                        generationMode === 'image2video'
                          ? 'bg-[#142038] text-[#E8C96D]'
                          : 'text-[#A7B4C9] hover:text-[#F4F1EA]'
                      }`}
                    >
                      Image-to-Video
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!currentEngine.supportsNativeAudio}
                    onClick={() => setSoundEnabled((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                      !currentEngine.supportsNativeAudio
                        ? 'bg-[#060911] border-white/8 text-[#6F7E97] cursor-not-allowed'
                        : soundEnabled
                        ? 'bg-[#142038] border-[#D4AF37]/45 text-[#E8C96D] cursor-pointer'
                        : 'bg-[#060911] border-white/15 text-[#A7B4C9] hover:text-[#F4F1EA] cursor-pointer'
                    }`}
                  >
                    {activeKlingAudio ? (
                      <Volume2 className="w-3.5 h-3.5 text-[#E8C96D]" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {!currentEngine.supportsNativeAudio
                        ? 'Native Audio Unavailable (Kling V2.5 Turbo)'
                        : soundEnabled
                        ? 'Native Audio: ON'
                        : 'Native Audio: OFF'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* First-Frame / Reference Image Selector */}
            {((isAiportSelected && generationMode !== 'text2video') ||
              (isKlingSelected && generationMode === 'image2video') ||
              isBigModelSelected) && (
              <div className="pt-2 border-t border-white/8 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {resolvedFirstFrameItem ? (
                    <img
                      src={resolvedFirstFrameItem.imageUrl}
                      alt={resolvedFirstFrameItem.label}
                      referrerPolicy="no-referrer"
                      className="w-14 h-9 rounded object-cover border border-[#D4AF37]/40 shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-9 rounded bg-[#060911] border border-white/10 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-4 h-4 text-[#6F7E97]" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[#E8C96D]">
                      {isAiportSelected
                        ? 'Lead Reference Frame (Multimodal · Optional)'
                        : 'First-Frame Image (Image-to-Video · Required)'}
                    </div>
                    <div className="text-[11px] text-[#A7B4C9] truncate">
                      {resolvedFirstFrameItem
                        ? resolvedFirstFrameItem.label
                        : isAiportSelected
                        ? 'No lead image selected — MiniMax H3 Multimodal can render prompt-only or with references'
                        : 'No first-frame image selected — bind a storyboard frame or switch to Text-to-Video'}
                    </div>
                  </div>
                </div>

                <select
                  aria-label="First-Frame Image Source"
                  value={firstFrameSelection}
                  onChange={(e) => setFirstFrameSelection(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-[#060911] border border-white/15 focus:border-[#D4AF37] focus:outline-none text-xs text-[#F4F1EA] max-w-xs"
                >
                  <option value="auto">
                    {chainedPrevClip?.endFrameUrl
                      ? `Auto: Chained End Frame (${chainedPrevClip.shotCode})`
                      : activeShotRefs[0]
                      ? `Auto: ${activeShotRefs[0].label}`
                      : isAiportSelected
                      ? 'Auto (Optional storyboard/reference frame)'
                      : 'Auto (Requires storyboard/reference frame)'}
                  </option>
                  {activeShotRefs.map((ref) => (
                    <option key={ref.imageUrl} value={ref.imageUrl}>
                      {ref.label}
                    </option>
                  ))}
                  <option value="none">None (Unbound)</option>
                </select>
              </div>
            )}
          </div>

          {/* Pre-Flight Model, Resolution, Duration, Provider & Cost Guard Indicator */}
          {(isAiportSelected || isKlingSelected || isBigModelSelected) && (
            <div
              className={`p-3.5 rounded-lg border flex flex-wrap items-center justify-between gap-3 text-xs ${
                exceedsBalanceCap
                  ? 'bg-red-950/30 border-red-500/45 text-red-200'
                  : 'bg-[#080E1B] border-white/10 text-[#A7B4C9]'
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold text-[#F4F1EA]">Pre-Flight Spec &amp; Estimate:</span>
                <span className="font-mono text-[#E8C96D] tabular-nums">
                  {isAiportSelected ? 'AIport (Standard)' : isKlingSelected ? 'Kling AI (Premium)' : 'BigModel.io'} ·{' '}
                  {activeModelId} · {resolution} · {activeShot.durationSec}s
                  {isAiportSelected
                    ? ` · ${generationMode === 'text2video' ? 'Prompt-Only' : 'Multimodal'}`
                    : isKlingSelected
                    ? ` · ${generationMode} · ${activeKlingAudio ? 'Audio ON' : 'Silent'}`
                    : ''}
                </span>
                <span className="text-[#6F7E97]" aria-hidden="true">·</span>
                <span className="font-mono text-[#F4F1EA] tabular-nums">
                  {isAiportSelected
                    ? `Est: Rp ${estimatedCostIdr.toLocaleString('en-US')} (~$${estimatedCostUsd.toFixed(2)} USD · ${activeShot.durationSec}s × Rp ${ratePerSecIdr}/s)`
                    : isKlingSelected
                    ? `Est: ~$${estimatedCostUsd.toFixed(2)} USD (${estimatedUnits ?? localKlingUnits} Kling units)`
                    : `Est: $${estimatedCostUsd.toFixed(2)} USD (${activeShot.durationSec}s × $${ratePerSecUsd.toFixed(2)}/s) · Cap: $${availableCapUsd.toFixed(2)} USD`}
                </span>
              </div>
              <span
                className={`font-mono text-[11px] font-semibold ${
                  exceedsBalanceCap ? 'text-red-300' : isConnected ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {isAiportSelected || isKlingSelected
                  ? statusBadgeText
                  : exceedsBalanceCap
                  ? 'BLOCKED: EXCEEDS $0.10 CAP'
                  : 'WITHIN $0.10 USD CAP'}
              </span>
            </div>
          )}

          {/* Actual Active / Latest Generation Status, Cost & Resulting Video URL */}
          {activeJob && (
            <div className="p-4 rounded-lg bg-[#080E1B] border border-[#D4AF37]/35 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-semibold text-[#E8C96D]">
                  {isGenerating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : activeJob.status === 'completed' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-red-400" />
                  )}
                  <span>{activeJob.progressPhase}</span>
                </div>
                <span className="font-mono text-[11px] text-[#A7B4C9] tabular-nums">
                  Task: {activeJob.interactionId || activeJob.id} · Elapsed {activeJob.elapsedSec}s
                </span>
              </div>
              {isGenerating && (
                <div className="w-full h-1.5 rounded-full bg-[#060911] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#D4AF37] to-[#F3D77A] transition-all duration-300"
                    style={{ width: `${activeJob.progressPercent ?? 45}%` }}
                  />
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-[#A7B4C9]">
                <span>
                  Status: <strong className="text-[#F4F1EA]">{activeJob.apiStatus ?? activeJob.status}</strong>
                </span>
                <span>
                  Provider:{' '}
                  {activeJob.provider === 'aiport'
                    ? 'AIport (Standard)'
                    : activeJob.provider === 'kling'
                    ? 'Kling AI (Premium)'
                    : activeJob.provider === 'bigmodel'
                    ? 'BigModel.io'
                    : activeJob.engine}{' '}
                  · Model: {activeJob.model}
                </span>
                <span>
                  Output: {activeJob.resolution} 24fps MP4
                  {activeJob.provider === 'kling' ? ` · ${activeJob.audioEnabled ? 'Audio ON' : 'Silent'}` : ''}
                </span>
                {(typeof activeJob.creditsUsedIdr === 'number' || typeof activeJob.estimatedCostIdr === 'number') && (
                  <span className="text-[#E8C96D] tabular-nums">
                    {typeof activeJob.creditsUsedIdr === 'number'
                      ? `Credits Used: Rp ${activeJob.creditsUsedIdr.toLocaleString('en-US')}`
                      : `Est. Cost: Rp ${Number(activeJob.estimatedCostIdr).toLocaleString('en-US')}`}
                    {activeJob.refunded ? ' (Refunded)' : ''}
                  </span>
                )}
                {(typeof activeJob.unitsCharged === 'number' || typeof activeJob.estimatedUnits === 'number') && (
                  <span className="text-[#E8C96D] tabular-nums">
                    {typeof activeJob.unitsCharged === 'number'
                      ? `Units Charged: ${activeJob.unitsCharged}`
                      : `Est. Units: ${activeJob.estimatedUnits}`}
                  </span>
                )}
                {(typeof activeJob.costUsd === 'number' || typeof activeJob.estimatedCostUsd === 'number') && (
                  <span className="text-[#E8C96D] tabular-nums">
                    {typeof activeJob.costUsd === 'number'
                      ? `Cost: $${activeJob.costUsd.toFixed(2)} USD`
                      : `Est. Cost: ~$${Number(activeJob.estimatedCostUsd).toFixed(2)} USD`}
                  </span>
                )}
                {activeJob.videoUrl && activeJob.videoUrl.startsWith('https://') && (
                  <a
                    href={activeJob.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#E8C96D] underline truncate max-w-[360px]"
                  >
                    {activeJob.videoUrl}
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Provider / API Error & Diagnostics Panel */}
          {generationError && (
            <div
              className={`p-4 rounded-lg border space-y-3 ${
                generationError.code === 'INSUFFICIENT_BALANCE' ||
                generationError.code === 'PROVIDER_AUTH_ERROR' ||
                generationError.code === 'AIPORT_PROVIDER_ERROR' ||
                generationError.code === 'KLING_PROVIDER_ERROR' ||
                generationError.code === 'BIGMODEL_PROVIDER_ERROR'
                  ? 'bg-red-950/30 border-red-500/45'
                  : 'bg-amber-950/30 border-amber-500/45'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      generationError.code === 'INSUFFICIENT_BALANCE' ||
                      generationError.code === 'PROVIDER_AUTH_ERROR'
                        ? 'text-red-400'
                        : 'text-amber-400'
                    }`}
                  />
                  <div className="space-y-1 text-xs">
                    <div
                      className={`font-semibold font-mono ${
                        generationError.code === 'INSUFFICIENT_BALANCE' ||
                        generationError.code === 'PROVIDER_AUTH_ERROR'
                          ? 'text-red-300'
                          : 'text-amber-300'
                      }`}
                    >
                      {generationError.code === 'FREE_VIDEO_NOT_AVAILABLE'
                        ? 'FREE VIDEO GENERATION NOT AVAILABLE'
                        : generationError.code === 'MISSING_API_KEY'
                        ? isAiportSelected
                          ? 'AIPORT_API_KEY REQUIRED'
                          : isKlingSelected
                          ? 'KLING_API_KEY REQUIRED'
                          : 'BIGMODEL_API_KEY REQUIRED'
                        : generationError.code === 'INSUFFICIENT_BALANCE'
                        ? isAiportSelected
                          ? 'INSUFFICIENT AIPORT BALANCE'
                          : isKlingSelected
                          ? 'INSUFFICIENT KLING AI BALANCE / RESOURCE PACK'
                          : 'INSUFFICIENT BIGMODEL.IO BALANCE'
                        : `Video Generation Error (${generationError.code})`}
                      {generationError.httpStatus ? ` · HTTP ${generationError.httpStatus}` : ''}
                    </div>
                    <p className="text-[#F4F1EA]">{generationError.message}</p>
                    {generationError.actionRequired && (
                      <p className="text-[11px] text-amber-200/90">{generationError.actionRequired}</p>
                    )}
                  </div>
                </div>

                {Boolean(diagnosticRawPayload) && (
                  <button
                    type="button"
                    onClick={() => setShowDiagnostics((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-mono text-[#E8C96D] hover:underline cursor-pointer"
                  >
                    <span>{showDiagnostics ? 'Hide API Diagnostics' : 'Inspect API Diagnostics'}</span>
                    {showDiagnostics ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>

              {showDiagnostics && Boolean(diagnosticRawPayload) && (
                <pre className="p-3 rounded-lg bg-[#060911] border border-white/10 text-[11px] font-mono text-[#A7B4C9] overflow-x-auto max-h-[260px]">
                  {JSON.stringify(diagnosticRawPayload, null, 2)}
                </pre>
              )}
            </div>
          )}

          {assemblyError && (
            <div className="p-3 rounded-lg bg-red-950/30 border border-red-500/35 text-xs text-red-300">
              {assemblyError}
            </div>
          )}

          {/* Rendered MP4 Player OR Authentic Empty / Setup State */}
          {selectedClipForPreview ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-8 space-y-3">
                <div className="rounded-lg overflow-hidden bg-[#060911] border border-[#D4AF37]/30 aspect-video">
                  <video
                    key={selectedClipForPreview.id}
                    src={selectedClipForPreview.streamUrl}
                    controls
                    playsInline
                    className="w-full h-full object-contain bg-black"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs font-mono text-[#A7B4C9] tabular-nums">
                      SHOT {selectedClipForPreview.shotCode} · {selectedClipForPreview.model} ·{' '}
                      {selectedClipForPreview.aspectRatio} · {selectedClipForPreview.resolution} ·{' '}
                      {selectedClipForPreview.frameRate || '24fps'} · {selectedClipForPreview.durationSec}s ·{' '}
                      {formatBytes(selectedClipForPreview.fileSizeBytes)}
                      {(typeof selectedClipForPreview.costUsd === 'number' ||
                        typeof selectedClipForPreview.estimatedCostUsd === 'number') && (
                        <> · ${(selectedClipForPreview.costUsd ?? selectedClipForPreview.estimatedCostUsd ?? 0).toFixed(2)} USD</>
                      )}
                    </div>
                    {selectedClipForPreview.videoUrl &&
                      selectedClipForPreview.videoUrl.startsWith('https://') && (
                        <a
                          href={selectedClipForPreview.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block text-[11px] font-mono text-[#E8C96D] hover:underline truncate max-w-xl"
                        >
                          Video URL: {selectedClipForPreview.videoUrl}
                        </a>
                      )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={selectedClipForPreview.downloadUrl}
                      download
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download MP4</span>
                    </a>
                    {selectedClipForPreview.endFrameUrl && (
                      <button
                        type="button"
                        onClick={() => handleChainNextShot(selectedClipForPreview)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-[#D4AF37]/35 hover:border-[#D4AF37] cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#E8C96D]" />
                        <span>Chain End Frame to Next Shot</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-4 space-y-3">
                <div className="text-xs font-semibold text-[#E8C96D]">
                  Rendered MP4 Clips ({renderedClips.length})
                </div>
                <div className="max-h-[300px] overflow-y-auto space-y-2">
                  {renderedClips.map((clip) => (
                    <button
                      key={clip.id}
                      type="button"
                      onClick={() => setSelectedClipForPreview(clip)}
                      className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                        selectedClipForPreview.id === clip.id
                          ? 'bg-[#142038] border-[#D4AF37]'
                          : 'bg-[#080E1B] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-[#E8C96D] font-semibold">SHOT {clip.shotCode}</span>
                        <span className="text-[#A7B4C9] tabular-nums">{clip.durationSec}s · MP4</span>
                      </div>
                      <div className="text-[11px] text-[#A7B4C9] truncate">
                        {clip.resolution} · {clip.frameRate || '24fps'} · {formatBytes(clip.fileSizeBytes)}
                      </div>
                    </button>
                  ))}
                </div>

                {latestAssembledFilm && (
                  <div className="p-3.5 rounded-lg bg-[#080E1B] border border-emerald-500/35 space-y-2">
                    <div className="text-xs font-semibold text-emerald-400">
                      Assembled Master Film ({latestAssembledFilm.totalDurationSec}s MP4)
                    </div>
                    <div className="text-[11px] text-[#A7B4C9] font-mono">
                      Shots: {latestAssembledFilm.shotCodes.join(' → ')}
                    </div>
                    <a
                      href={latestAssembledFilm.downloadUrl}
                      download
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E8C96D] hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Assembled Film MP4</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-6 rounded-lg bg-[#080E1B] border border-white/10 text-center space-y-3">
              <Film className="w-8 h-8 text-[#D4AF37]/70 mx-auto" />
              <div className="text-sm font-semibold font-mono text-[#E8C96D]">
                {isAiportSelected
                  ? minimaxVerified
                    ? 'MINIMAX CONNECTED · CLICK GENERATE VIDEO'
                    : `${minimaxStatusText} · VERIFY BEFORE GENERATING`
                  : isKlingSelected
                  ? klingVerified
                    ? 'KLING CONNECTED · CLICK GENERATE VIDEO'
                    : `${klingStatusText} · VERIFY BEFORE GENERATING`
                  : isBigModelSelected
                  ? bigmodelVerified
                    ? 'BIGMODEL CONNECTED · CLICK GENERATE VIDEO'
                    : `${bigmodelStatusText} · CONFIGURE SECRET TO RENDER MP4`
                  : 'FREE VIDEO GENERATION NOT AVAILABLE'}
              </div>
              <p className="text-xs text-[#A7B4C9] max-w-2xl mx-auto leading-relaxed">
                {isAiportSelected ? (
                  <>
                    Selected Standard engine{' '}
                    <span className="font-mono text-[#F4F1EA]">AIport MiniMax H3 Multimodal</span> (
                    <span className="font-mono text-[#E8C96D]">{activeAiportModelId}</span> · {resolution},{' '}
                    {aspectRatio}, {generationMode === 'text2video' ? 'Prompt-Only' : 'Multimodal'}). Estimated cost:{' '}
                    <span className="font-mono text-[#F4F1EA]">
                      Rp {estimatedCostIdr.toLocaleString('en-US')} (~${estimatedCostUsd.toFixed(2)} USD)
                    </span>
                    . Click <span className="font-mono text-[#E8C96D]">GENERATE VIDEO</span> when ready — no generation starts automatically.
                  </>
                ) : isKlingSelected ? (
                  <>
                    Selected Premium engine <span className="font-mono text-[#F4F1EA]">Kling AI</span> model{' '}
                    <span className="font-mono text-[#E8C96D]">{activeKlingId}</span> ({resolution}, {aspectRatio},{' '}
                    {generationMode}, {activeKlingAudio ? 'Native Audio ON' : 'Silent'}). Estimated cost:{' '}
                    <span className="font-mono text-[#F4F1EA]">
                      ~${estimatedCostUsd.toFixed(2)} USD ({estimatedUnits ?? localKlingUnits} units)
                    </span>
                    . Click <span className="font-mono text-[#E8C96D]">GENERATE VIDEO</span> when ready — no generation starts automatically.
                  </>
                ) : isBigModelSelected ? (
                  <>
                    Connected to <span className="font-mono text-[#F4F1EA]">POST https://bigmodel.io/v1/videos</span> using model{' '}
                    <span className="font-mono text-[#E8C96D]">{activeBigModelId}</span> ({resolution}, {aspectRatio}). Pre-flight cost guard enforces the{' '}
                    <span className="font-mono text-[#F4F1EA]">${availableCapUsd.toFixed(2)} USD</span> balance cap before any dispatch.
                  </>
                ) : (
                  <>
                    Google AI Studio free-tier API keys do not support downloadable MP4 video generation. Select{' '}
                    <span className="font-mono text-[#E8C96D]">AIport · MiniMax H3 Multimodal</span> or{' '}
                    <span className="font-mono text-[#E8C96D]">Kling AI · Kling V3</span> below to render real MP4 clips.
                  </>
                )}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* 1. Video Aspect Ratio & 2. Google Video Model Eligibility & 3/4. Durations */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Aspect Ratio + Durations + Resolution + Frame Rate + Source Context */}
        <div className="lg:col-span-5 bg-[#0B1324] border border-white/10 rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#E8C96D]">
              <SlidersHorizontal className="w-4 h-4" />
              <span>Video Format, Resolution & Shot Segmentation</span>
            </div>
            <span className="text-[11px] font-mono text-[#A7B4C9]">24fps · MP4</span>
          </div>

          {/* 1. Video Aspect Ratio Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#A7B4C9]">1. Video Aspect Ratio</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {PROMPT_ASPECT_RATIOS.map((ratio) => {
                const active = aspectRatio === ratio;
                const unsupported = !currentEngine.supportedAspectRatios.includes(ratio);
                return (
                  <button
                    key={ratio}
                    type="button"
                    disabled={unsupported}
                    onClick={() => setAspectRatio(ratio)}
                    title={unsupported ? `Not supported natively by ${currentEngine.label}` : undefined}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border text-left transition-colors ${
                      unsupported
                        ? 'bg-[#060911] border-white/5 text-[#6F7E97] opacity-50 cursor-not-allowed'
                        : active
                        ? 'bg-[#142038] border-[#D4AF37] text-[#E8C96D] cursor-pointer'
                        : 'bg-[#080E1B] border-white/10 text-[#A7B4C9] hover:text-[#F4F1EA] cursor-pointer'
                    }`}
                  >
                    {ratio}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Final Video Duration & 4. Separate Shot Duration & Target Resolution */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="final-duration-select" className="block text-xs font-medium text-[#A7B4C9] mb-1.5">
                Sequence Duration
              </label>
              <select
                id="final-duration-select"
                value={targetFilmDurationSec}
                onChange={(e) => {
                  setTargetFilmDurationSec(Number(e.target.value));
                  setActiveShotIndex(0);
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 focus:border-[#D4AF37] focus:outline-none text-xs text-[#F4F1EA] tabular-nums"
              >
                {FINAL_DURATION_OPTIONS.map((opt) => (
                  <option key={opt.seconds} value={opt.seconds}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="shot-duration-select" className="block text-xs font-medium text-[#A7B4C9] mb-1.5">
                Clip Length
              </label>
              <select
                id="shot-duration-select"
                value={plan.individualShotDurationSec}
                onChange={(e) => {
                  setIndividualShotDurationSec(Number(e.target.value));
                  setActiveShotIndex(0);
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 focus:border-[#D4AF37] focus:outline-none text-xs text-[#F4F1EA] font-mono tabular-nums"
              >
                {(isAiportSelected ? aiportAllowedDurations : currentEngine.allowedShotDurationsSec).map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}s / clip
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="resolution-select" className="block text-xs font-medium text-[#A7B4C9] mb-1.5">
                MP4 Resolution
              </label>
              <select
                id="resolution-select"
                value={resolution}
                onChange={(e) => {
                  const nextRes = e.target.value as '480p' | '720p' | '1080p' | '4k';
                  setResolution(nextRes);
                  if (isAiportSelected && nextRes === '1080p' && individualShotDurationSec > 10) {
                    setIndividualShotDurationSec(10);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 focus:border-[#D4AF37] focus:outline-none text-xs text-[#F4F1EA] font-mono"
              >
                {isAiportSelected ? (
                  <>
                    <option value="480p">480p (Rp 370/s)</option>
                    <option value="720p">720p HD (Default · Rp 463/s)</option>
                    <option value="1080p">1080p Full HD (Max 10s · Rp 925/s)</option>
                  </>
                ) : isKlingSelected ? (
                  <>
                    <option value="720p">720p (Standard · std)</option>
                    <option value="1080p">1080p (Pro · pro)</option>
                  </>
                ) : isBigModelSelected ? (
                  <>
                    <option value="480p">
                      {activeBigModelId === 'grok-imagine-video-1.5'
                        ? '480p ($0.07/s)'
                        : '480p (Default · $0.02/s)'}
                    </option>
                    <option value="720p">
                      {activeBigModelId === 'grok-imagine-video-1.5'
                        ? '720p HD ($0.07/s)'
                        : '720p HD ($0.03/s)'}
                    </option>
                  </>
                ) : (
                  <>
                    <option value="720p">720p HD MP4</option>
                    <option value="1080p">1080p Full HD MP4</option>
                    <option value="4k">4K Master MP4</option>
                  </>
                )}
              </select>
            </div>
          </div>

          {/* Production Spec Summary */}
          <div className="p-3.5 rounded-lg bg-[#080E1B] border border-white/10 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#F4F1EA]">
                {plan.isFullFilmMode ? 'Sequential Multi-Clip Film Plan' : 'Single-Clip MP4 Mode'}
              </span>
              <span className="font-mono text-[#E8C96D] tabular-nums">
                {plan.totalRequiredShots} {plan.totalRequiredShots === 1 ? 'clip' : 'clips'} · 24fps MP4
              </span>
            </div>
            <p className="text-[11px] text-[#A7B4C9] leading-relaxed">
              {plan.isFullFilmMode
                ? `Segmented across ${project.scenes.length} scene(s) into ${plan.totalRequiredShots} sequential clips (${plan.shots
                    .map((s) => `${s.durationSec}s`)
                    .join(' + ')} = ${plan.totalPlannedSeconds}s total) with ending-frame continuity chaining.`
                : `Configured for a ${activeShot.durationSec}s ${aspectRatio} ${resolution} 24fps MP4 render.`}
            </p>
          </div>

          {/* Source Scene / Shot & Prompt Weighting + Chain Previous Clip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-white/8">
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">
                {plan.isFullFilmMode ? 'Lead Scene Focus' : 'Source Scene'}
              </label>
              <select
                value={sceneId}
                onChange={(e) => {
                  const nextSceneId = e.target.value;
                  setSceneId(nextSceneId);
                  const firstShot = project.storyboards.find((s) => s.sceneId === nextSceneId);
                  setShotId(firstShot?.id ?? '');
                  const nextPlan = compileFullFilmProductionPlan({
                    project,
                    aspectRatio,
                    engineId,
                    targetFilmDurationSec,
                    individualShotDurationSec,
                    selectedSceneId: nextSceneId,
                    selectedShotId: firstShot?.id ?? '',
                    emphasis,
                    flaggedShotCodes,
                    promptOverrides,
                    negativePromptOverride,
                    baseDirectives: activeBaseDirectives,
                  });
                  const matchingIdx = nextPlan.shots.findIndex((s) => s.sceneId === nextSceneId);
                  setActiveShotIndex(matchingIdx >= 0 ? matchingIdx : 0);
                  setFirstFrameSelection('auto');
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 text-xs text-[#F4F1EA]"
              >
                {project.scenes.map((s) => (
                  <option key={s.id} value={s.id}>
                    Scene {s.sceneNumber} — {s.location}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Internal Prompt Priority</label>
              <select
                value={emphasis}
                onChange={(e) =>
                  setEmphasis(
                    e.target.value as 'Balanced Cinema' | 'Camera Rig Priority' | 'Character Lock Priority'
                  )
                }
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 text-xs text-[#F4F1EA]"
              >
                <option value="Balanced Cinema">Balanced Cinema</option>
                <option value="Camera Rig Priority">Camera Rig Priority</option>
                <option value="Character Lock Priority">Character Lock Priority</option>
              </select>
            </div>
          </div>

          {renderedClips.length > 0 && (
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">
                Chain From Previous Rendered Clip (Ending Frame Lock)
              </label>
              <select
                value={chainPreviousClipId}
                onChange={(e) => setChainPreviousClipId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 text-xs text-[#F4F1EA]"
              >
                <option value="">None (Use Storyboard &amp; Character Bible References)</option>
                {renderedClips.map((c) => (
                  <option key={c.id} value={c.id}>
                    Shot {c.shotCode} ({c.durationSec}s {c.resolution} MP4)
                  </option>
                ))}
              </select>
            </div>
          )}

          {!plan.isFullFilmMode && sceneShots.length > 0 && (
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Storyboard Reference Shot</label>
              <select
                value={shotId}
                onChange={(e) => setShotId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 text-xs text-[#F4F1EA]"
              >
                {sceneShots.map((sh) => (
                  <option key={sh.id} value={sh.id}>
                    Shot {sh.shotCode} ({sh.shotSize} · {sh.lensMm})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Right: 2. Target Video Provider & Engine Selector */}
        <div className="lg:col-span-7 bg-[#0B1324] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#E8C96D]">
              <Film className="w-4 h-4" />
              <span>2. Configurable Video Provider &amp; Model Selector</span>
            </div>
            <span className={`text-[11px] font-mono ${isConnected ? 'text-emerald-400' : 'text-amber-300'}`}>
              {statusBadgeText}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {VIDEO_ENGINE_REGISTRY.map((eng) => {
              const selected = engineId === eng.id;
              const statusText = resolveEngineStatusLabel(eng.id, apiStatus);
              const statusColor =
                statusText === 'MINIMAX CONNECTED' ||
                statusText === 'KLING CONNECTED' ||
                statusText === 'BIGMODEL CONNECTED' ||
                statusText === 'Prompt-Only Mode'
                  ? 'text-emerald-400'
                  : statusText === 'MINIMAX KEY UNTESTED' ||
                    statusText === 'KLING KEY UNTESTED' ||
                    statusText === 'BIGMODEL KEY UNTESTED'
                  ? 'text-sky-300'
                  : statusText === 'MINIMAX AUTH ERROR' ||
                    statusText === 'KLING AUTH ERROR' ||
                    statusText === 'BIGMODEL AUTH ERROR'
                  ? 'text-red-300'
                  : 'text-amber-300';

              return (
                <button
                  key={eng.id}
                  type="button"
                  onClick={() => handleEngineChange(eng.id)}
                  className={`p-4 rounded-xl border text-left transition-colors space-y-2 cursor-pointer ${
                    selected
                      ? 'bg-[#142038] border-[#D4AF37]'
                      : 'bg-[#080E1B] border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#F4F1EA]">{eng.label}</span>
                    <span className={`text-[11px] font-mono font-medium shrink-0 ${statusColor}`}>
                      {statusText}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#A7B4C9] leading-relaxed">{eng.availabilityNote}</p>
                  <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#6F7E97] tabular-nums">
                    <span>Shots: {eng.allowedShotDurationsSec.join('s / ')}s</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {eng.providerId === 'aiport'
                        ? 'Multimodal + 9 Refs · Rp 463/s @ 720p'
                        : eng.providerId === 'kling'
                        ? `${eng.supportsTextToVideo ? 'Text + Image-to-Video' : 'Image-to-Video'} · ${
                            eng.supportsNativeAudio ? 'Native Audio' : 'Silent'
                          }`
                        : eng.id === 'BigModel MiniMax H3' || eng.id === 'BigModel Grok Video 1.5'
                        ? eng.isFallback
                          ? 'Manual Fallback · $0.07/s'
                          : 'Image-to-Video + 9 Refs · $0.02/s @ 480p'
                        : eng.supportsEndingFrameReference
                        ? 'End-frame continuity'
                        : 'Blueprint only'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Sequential Shot Selector & Bound Continuity References */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Sequential Shots List */}
        <div className="xl:col-span-5 bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10 bg-[#080E1B] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#D4AF37]" />
              <h3 className="text-xs font-semibold text-[#F4F1EA]">
                Sequential Shot Timeline ({plan.shots.length})
              </h3>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[#E8C96D]">
              {plan.totalPlannedSeconds}s total
            </span>
          </div>

          <div className="max-h-[460px] overflow-y-auto divide-y divide-white/8">
            {plan.shots.map((shot, idx) => {
              const isSelected = activeShot.shotCode === shot.shotCode;
              const isFlagged = shot.qcStatus === 'Marked for Revision';
              const renderedForShot = renderedClips.find((c) => c.shotCode === shot.shotCode);

              return (
                <button
                  key={shot.shotCode}
                  type="button"
                  onClick={() => {
                    setActiveShotIndex(idx);
                    setRightPaneTab('shot');
                  }}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer space-y-1.5 ${
                    isSelected ? 'bg-[#142038]' : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#E8C96D] tabular-nums">
                      {shot.shotCode} · {shot.shotType}
                    </span>
                    <span className="font-mono text-[11px] text-[#A7B4C9] tabular-nums">
                      {shot.timecodeStart}–{shot.timecodeEnd} ({shot.durationSec}s)
                    </span>
                  </div>
                  <div className="text-xs text-[#F4F1EA] truncate">{shot.slugline}</div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#6F7E97] font-mono truncate">
                      {shot.referenceImageIdentifiers.previousShotEndingFrameRef
                        ? `Ref: ${shot.referenceImageIdentifiers.previousShotEndingFrameRef}`
                        : `Refs: ${
                            shot.referenceImageIdentifiers.referencePlateIds.length +
                            shot.referenceImageIdentifiers.characterPortraitIds.length
                          } images`}
                    </span>
                    <span
                      className={
                        renderedForShot
                          ? 'text-emerald-400 font-medium'
                          : isFlagged
                          ? 'text-amber-400 font-medium'
                          : 'text-[#A7B4C9] font-medium'
                      }
                    >
                      {renderedForShot ? 'MP4 Rendered' : shot.qcStatus}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="p-4 border-t border-white/10 bg-[#080E1B] flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#A7B4C9]">
              Generate MP4 clip for Shot {activeShot.shotCode}
            </span>
            <button
              type="button"
              onClick={() => void handleGenerateVideo()}
              disabled={isGenerating || exceedsBalanceCap}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 disabled:opacity-65 cursor-pointer"
            >
              {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{isGenerating ? 'GENERATING...' : 'GENERATE VIDEO'}</span>
            </button>
          </div>
        </div>

        {/* Right Pane: Connected References, Continuity Locks & Collapsible Internal Prompt Engine */}
        <div className="xl:col-span-7 bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10 bg-[#080E1B] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-mono text-[#E8C96D] tabular-nums">
                Shot #{activeShot.shotIndex} of {plan.totalRequiredShots} · {activeShot.timecodeStart}–
                {activeShot.timecodeEnd} ({activeShot.durationSec}s · {resolution} · 24fps MP4)
              </div>
              <div className="text-sm font-semibold text-[#F4F1EA]">{activeShot.slugline}</div>
            </div>

            <button
              type="button"
              onClick={() => setShowInternalPromptEngine((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#142038] border border-white/12 text-xs text-[#E8C96D] hover:border-[#D4AF37]/45 cursor-pointer"
            >
              <span>{showInternalPromptEngine ? 'Hide Internal Prompt Engine' : 'Inspect Internal Prompt Engine'}</span>
              {showInternalPromptEngine ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="p-6 space-y-5">
            {/* Connected Reference Images & Continuity Locks */}
            <div className="p-4 rounded-lg bg-[#080E1B] border border-white/10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#E8C96D]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Bound Storyboard, Character Bible &amp; Continuity Locks</span>
                </div>
                <span className="text-[11px] font-mono text-[#A7B4C9]">
                  {activeShotRefs.length} visual references
                </span>
              </div>

              {activeShotRefs.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {activeShotRefs.map((ref, idx) => (
                    <div
                      key={`${ref.role}-${idx}`}
                      className="rounded-lg bg-[#060911] border border-white/10 overflow-hidden flex items-center gap-2 p-1.5"
                    >
                      <img
                        src={ref.imageUrl}
                        alt={ref.label}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono uppercase text-[#E8C96D]">{ref.role}</div>
                        <div className="text-[10px] text-[#A7B4C9] truncate">{ref.label}</div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-[11px] text-[#6F7E97]">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>No reference images assigned to this scene; text continuity locks will guide generation.</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1 border-t border-white/8">
                <div>
                  <span className="text-[#6F7E97]">Location &amp; Lighting: </span>
                  <span className="text-[#F4F1EA]">
                    {activeShot.continuityLocks.location} · {activeShot.continuityLocks.lighting}
                  </span>
                </div>
                <div>
                  <span className="text-[#6F7E97]">Props Lock: </span>
                  <span className="text-[#F4F1EA]">
                    {activeShot.continuityLocks.props.join(', ') || 'None'}
                  </span>
                </div>
              </div>

              {activeShot.continuityLocks.characters.length > 0 && (
                <div className="pt-2 border-t border-white/8 space-y-2 text-[11px] text-[#A7B4C9]">
                  {activeShot.continuityLocks.characters.map((ch) => {
                    const isCharLocked = ch.isLocked !== false;
                    return (
                      <div
                        key={ch.id}
                        className="rounded-md bg-[#060911]/80 border border-white/8 p-2 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[#F4F1EA] font-medium">{ch.name}</span>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                isCharLocked
                                  ? 'bg-[#D4AF37]/15 text-[#E8C96D] border border-[#D4AF37]/30'
                                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                              }`}
                            >
                              {isCharLocked ? (
                                <Lock className="w-2.5 h-2.5" />
                              ) : (
                                <Unlock className="w-2.5 h-2.5" />
                              )}
                              <span>{isCharLocked ? 'LOCKED' : 'UNLOCKED'}</span>
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                ch.hasPortrait
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-white/5 text-[#6F7E97] border border-white/10'
                              }`}
                            >
                              {ch.hasPortrait ? 'Portrait Ref Bound' : 'No Portrait'}
                            </span>
                          </div>
                        </div>
                        <div>
                          <span className="text-[#6F7E97]">Identity &amp; Appearance: </span>
                          <span>
                            {ch.identityLock} · {ch.hairstyleLock}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#6F7E97]">Wardrobe &amp; Props: </span>
                          <span>{ch.wardrobeLock}</span>
                        </div>
                        {ch.voicePersonalityLock && (
                          <div>
                            <span className="text-[#6F7E97]">Voice &amp; Traits: </span>
                            <span>{ch.voicePersonalityLock}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Template Library (Feeds Internal Prompt Engine Behind Generate Video) */}
            <div className="p-4 rounded-lg bg-[#080E1B] border border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#E8C96D]">
                  <LayoutTemplate className="w-4 h-4" />
                  <span>Cinematic Style Presets (Internal Prompt Engine)</span>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {(['All', 'Genre & Atmosphere', 'Kinetic & Sci-Fi', 'Prestige Drama'] as const).map(
                    (cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setTemplateCategoryFilter(cat)}
                        className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                          templateCategoryFilter === cat
                            ? 'bg-[#142038] text-[#E8C96D]'
                            : 'text-[#A7B4C9] hover:text-[#F4F1EA]'
                        }`}
                      >
                        {cat}
                      </button>
                    )
                  )}
                  {selectedTemplateId && (
                    <button
                      type="button"
                      onClick={handleClearTemplate}
                      className="px-2 py-1 text-[11px] text-amber-300 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {templateAppliedNotice && (
                <div className="p-2.5 rounded bg-[#142038] border border-[#D4AF37]/30 text-[11px] text-[#E8C96D]">
                  {templateAppliedNotice}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {CINEMATIC_PROMPT_TEMPLATES.filter(
                  (tpl) =>
                    templateCategoryFilter === 'All' || tpl.category === templateCategoryFilter
                ).map((tpl) => {
                  const isSelected = selectedTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleApplyTemplate(tpl)}
                      className={`p-3 rounded-lg border text-left transition-colors cursor-pointer space-y-1 ${
                        isSelected
                          ? 'bg-[#142038] border-[#D4AF37]'
                          : 'bg-[#060911] border-white/10 hover:border-[#D4AF37]/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#F4F1EA]">
                        <span className="truncate">{tpl.name}</span>
                        <span className="text-[10px] font-mono text-[#E8C96D] shrink-0">
                          {isSelected ? 'Active' : 'Apply'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#A7B4C9] line-clamp-2">{tpl.summary}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Internal Prompt Engine Inspector (Collapsible — operates behind Generate Video) */}
            {showInternalPromptEngine && (
              <div className="border border-white/10 rounded-lg overflow-hidden bg-[#080E1B]">
                <div className="px-4 pt-2.5 border-b border-white/10 flex items-center justify-between gap-2 overflow-x-auto">
                  <div className="flex items-center gap-2">
                    {[
                      { id: 'shot', label: `Internal Shot Spec (${activeShot.shotCode})` },
                      { id: 'blueprint', label: `Pipeline Blueprint (${plan.shots.length} shots)` },
                      { id: 'json', label: 'Internal Manifest JSON' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setRightPaneTab(t.id as 'shot' | 'blueprint' | 'json')}
                        className={`px-3 py-2 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 cursor-pointer ${
                          rightPaneTab === t.id
                            ? 'border-[#D4AF37] text-[#E8C96D]'
                            : 'border-transparent text-[#A7B4C9] hover:text-[#F4F1EA]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {internalCompiledPackage && (
                    <div className="flex items-center gap-2 pb-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyGeneratedPrompt()}
                        className="inline-flex items-center gap-1 text-[11px] text-[#E8C96D] hover:underline cursor-pointer"
                      >
                        {copiedPrompt ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedPrompt ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportPromptTxt}
                        className="inline-flex items-center gap-1 text-[11px] text-[#A7B4C9] hover:text-[#F4F1EA] cursor-pointer"
                      >
                        <FileText className="w-3 h-3" />
                        <span>TXT</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportProductionJson}
                        className="inline-flex items-center gap-1 text-[11px] text-[#A7B4C9] hover:text-[#F4F1EA] cursor-pointer"
                      >
                        <FileJson className="w-3 h-3" />
                        <span>JSON</span>
                      </button>
                    </div>
                  )}
                </div>

                {rightPaneTab === 'shot' && (
                  <div className="p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-[#A7B4C9]">
                        Internal prompt directives compiled automatically when clicking GENERATE VIDEO.
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyShotOnly()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#142038] border border-white/12 text-[11px] text-[#F4F1EA] cursor-pointer"
                        >
                          {copiedShotOnly ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedShotOnly ? 'Copied' : 'Copy Shot'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFlagForRevision(activeShot.shotCode)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#060911] border border-white/12 text-[11px] text-[#A7B4C9] cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{activeShot.qcStatus === 'Marked for Revision' ? 'Revision Flagged' : 'Flag QC'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2">
                      <input
                        type="text"
                        value={cameraDirective}
                        onChange={(e) => setCameraDirective(e.target.value)}
                        placeholder="Optional Camera & Lens override directive..."
                        className="w-full px-3 py-1.5 rounded bg-[#060911] border border-white/12 text-xs text-[#F4F1EA]"
                      />
                      <input
                        type="text"
                        value={lightingDirective}
                        onChange={(e) => setLightingDirective(e.target.value)}
                        placeholder="Optional Lighting & Color Grade override directive..."
                        className="w-full px-3 py-1.5 rounded bg-[#060911] border border-white/12 text-xs text-[#F4F1EA]"
                      />
                      <input
                        type="text"
                        value={moodDirective}
                        onChange={(e) => setMoodDirective(e.target.value)}
                        placeholder="Optional Mood & Pacing override directive..."
                        className="w-full px-3 py-1.5 rounded bg-[#060911] border border-white/12 text-xs text-[#F4F1EA]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="editable-shot-prompt" className="text-[11px] text-[#A7B4C9]">
                          Internal Shot Prompt ({activeShot.shotCode})
                        </label>
                        {promptOverrides[activeShot.shotCode] && (
                          <button
                            type="button"
                            onClick={() => handleResetShotPrompt(activeShot.shotCode)}
                            className="text-[11px] text-[#E8C96D] hover:underline cursor-pointer"
                          >
                            Reset Auto-Compiled
                          </button>
                        )}
                      </div>
                      <textarea
                        id="editable-shot-prompt"
                        rows={4}
                        value={activeShot.prompt}
                        onChange={(e) => handleOverrideShotPrompt(activeShot.shotCode, e.target.value)}
                        className="w-full p-3 rounded bg-[#060911] border border-white/12 text-xs font-mono text-[#F4F1EA] leading-relaxed"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="editable-negative-prompt" className="text-[11px] text-[#A7B4C9]">
                          Internal Negative Guardrails
                        </label>
                        <button
                          type="button"
                          onClick={() => void handleCopyGeneratedNegative()}
                          className="text-[11px] text-[#E8C96D] hover:underline cursor-pointer"
                        >
                          {copiedNegative ? 'Copied Negative' : 'Copy Negative'}
                        </button>
                      </div>
                      <textarea
                        id="editable-negative-prompt"
                        rows={2}
                        value={negativePromptOverride || activeShot.negativePrompt}
                        onChange={(e) => setNegativePromptOverride(e.target.value)}
                        className="w-full p-2.5 rounded bg-[#060911] border border-white/10 text-xs font-mono text-[#A7B4C9]"
                      />
                    </div>
                  </div>
                )}

                {rightPaneTab === 'blueprint' && (
                  <div className="p-4 divide-y divide-white/8 text-xs">
                    <div className="py-2.5 flex justify-between gap-4">
                      <span className="text-[#A7B4C9]">Output Container</span>
                      <span className="font-mono text-[#F4F1EA]">{plan.autoAssemblyPipeline.outputContainer}</span>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <span className="text-[#A7B4C9]">Frame Rate &amp; LUT</span>
                      <span className="font-mono text-[#E8C96D]">
                        {plan.autoAssemblyPipeline.frameRate} · {plan.autoAssemblyPipeline.lutNormalization}
                      </span>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <span className="text-[#A7B4C9]">Sequential Assembly</span>
                      <span className="text-[#F4F1EA] text-right">{plan.autoAssemblyPipeline.stitchingMethod}</span>
                    </div>
                  </div>
                )}

                {rightPaneTab === 'json' && (
                  <div className="p-4 space-y-2">
                    <pre className="p-3 rounded bg-[#060911] border border-white/10 text-[11px] font-mono text-[#A7B4C9] overflow-x-auto max-h-[320px]">
                      {internalCompiledPackage?.productionDataJson ?? plan.exportJson}
                    </pre>
                  </div>
                )}
              </div>
            )}

            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={() => void handleGenerateVideo()}
                disabled={isGenerating || exceedsBalanceCap}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-bold tracking-wider uppercase text-[#060911] bg-gradient-to-r from-[#F3D77A] via-[#E8C96D] to-[#D4AF37] hover:brightness-110 disabled:opacity-65 cursor-pointer"
              >
                {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
                <span>{isGenerating ? 'CHECKING...' : 'GENERATE VIDEO'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
