import React, { useCallback, useEffect, useState } from 'react';
import {
  FolderArchive,
  Download,
  Trash2,
  ExternalLink,
  ShieldCheck,
  Film,
  Copy,
  Check,
  FileText,
  AlertTriangle,
  Clapperboard,
  Loader2,
  Play,
} from 'lucide-react';
import {
  AssembledFilm,
  FilmProject,
  RenderedVideoClip,
  VideoApiStatusResponse,
} from '../../types/studio';
import {
  BIGMODEL_CONNECTED_BANNER,
  DEFAULT_PRODUCTION_SPECS,
  FREE_VIDEO_NOT_AVAILABLE_BANNER,
  MINIMAX_CONNECTED_BANNER,
  VIDEO_ENGINE_CONNECTED_BANNER,
  VIDEO_ENGINE_NOT_CONNECTED_BANNER,
  getEngineCapability,
} from '../../utils/promptCompiler';
import {
  assembleFilm,
  deleteAssembledFilm,
  deleteRenderedClip,
  fetchProjectMedia,
  fetchVideoApiStatus,
  setVideoProvider,
  VideoApiRequestError,
} from '../../services/videoApi';

interface VideoLibraryModuleProps {
  project: FilmProject;
  onUpdateProject: (updated: FilmProject) => void;
  onOpenPlatformModal: () => void;
  onNavigatePrompts: () => void;
  videoStatus?: VideoApiStatusResponse | null;
  onRefreshVideoStatus?: () => Promise<void> | void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const VideoLibraryModule: React.FC<VideoLibraryModuleProps> = ({
  project,
  onUpdateProject,
  onOpenPlatformModal,
  onNavigatePrompts,
  videoStatus: propVideoStatus,
  onRefreshVideoStatus,
}) => {
  const [activeTab, setActiveTab] = useState<'clips' | 'queue' | 'plates'>('clips');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [clips, setClips] = useState<RenderedVideoClip[]>([]);
  const [films, setFilms] = useState<AssembledFilm[]>([]);
  const [localStatus, setLocalStatus] = useState<VideoApiStatusResponse | null>(propVideoStatus ?? null);
  const [loadingMedia, setLoadingMedia] = useState<boolean>(true);
  const [assembling, setAssembling] = useState<boolean>(false);
  const [switchingProvider, setSwitchingProvider] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const effectiveStatus = propVideoStatus ?? localStatus;
  const activeProjectProvider: 'aiport' | 'kling' | 'bigmodel' =
    project.videoProvider ??
    (effectiveStatus?.activeProvider === 'kling'
      ? 'kling'
      : effectiveStatus?.activeProvider === 'bigmodel'
      ? 'bigmodel'
      : 'aiport');
  const isPromptOnlyMode = effectiveStatus?.activeProvider === 'google_free_tier' && !project.videoProvider;
  const isAiportActive = !isPromptOnlyMode && activeProjectProvider === 'aiport';
  const isKlingActive = !isPromptOnlyMode && activeProjectProvider === 'kling';
  const isBigModelActive = !isPromptOnlyMode && activeProjectProvider === 'bigmodel';

  const hasAiportKey =
    effectiveStatus?.hasAiportKey === true || effectiveStatus?.minimax?.hasApiKey === true;
  const minimaxVerified = effectiveStatus?.minimax?.keyVerified === true;

  const hasKlingKey = effectiveStatus?.hasKlingKey === true || effectiveStatus?.kling?.hasApiKey === true;
  const klingVerified = effectiveStatus?.kling?.keyVerified === true;
  const hasBigmodelKey =
    effectiveStatus?.hasBigmodelKey === true || effectiveStatus?.bigmodel?.hasApiKey === true;
  const bigmodelVerified = effectiveStatus?.bigmodel?.keyVerified === true;

  const minimaxStatusText = minimaxVerified
    ? MINIMAX_CONNECTED_BANNER
    : effectiveStatus?.minimax?.connectionState === 'error'
    ? 'MINIMAX AUTH ERROR'
    : hasAiportKey
    ? 'MINIMAX KEY UNTESTED'
    : VIDEO_ENGINE_NOT_CONNECTED_BANNER;

  const klingStatusText = klingVerified
    ? VIDEO_ENGINE_CONNECTED_BANNER
    : effectiveStatus?.kling?.connectionState === 'error'
    ? 'KLING AUTH ERROR'
    : hasKlingKey
    ? 'KLING KEY UNTESTED'
    : 'KLING_API_KEY NOT SET';

  const bigmodelStatusText = bigmodelVerified
    ? BIGMODEL_CONNECTED_BANNER
    : effectiveStatus?.bigmodel?.connectionState === 'error'
    ? 'BIGMODEL AUTH ERROR'
    : hasBigmodelKey
    ? 'BIGMODEL KEY UNTESTED'
    : 'BIGMODEL_API_KEY NOT SET';

  const isConnected = isAiportActive
    ? minimaxVerified
    : isKlingActive
    ? klingVerified
    : isBigModelActive
    ? bigmodelVerified
    : effectiveStatus?.freeVideoAvailable === true;

  const statusHeadline = isAiportActive
    ? minimaxStatusText
    : isKlingActive
    ? klingStatusText
    : isBigModelActive
    ? bigmodelStatusText
    : FREE_VIDEO_NOT_AVAILABLE_BANNER;

  const loadMedia = useCallback(async () => {
    setLoadingMedia(true);
    try {
      const [media, status] = await Promise.all([
        fetchProjectMedia(project.id),
        fetchVideoApiStatus(),
      ]);
      setClips(media.clips);
      setFilms(media.films);
      setLocalStatus(status);
    } catch {
      // Keep existing state if request fails
    } finally {
      setLoadingMedia(false);
    }
  }, [project.id]);

  useEffect(() => {
    void loadMedia();
  }, [loadMedia]);

  const handleSwitchProvider = async (nextProvider: 'aiport' | 'kling' | 'bigmodel') => {
    if (switchingProvider) return;
    setActionError(null);
    setSwitchingProvider(true);

    const nextEngineId =
      nextProvider === 'aiport'
        ? 'AIport MiniMax H3 Multimodal'
        : nextProvider === 'kling'
        ? project.videoEngine && getEngineCapability(project.videoEngine).providerId === 'kling'
          ? project.videoEngine
          : 'Kling V3'
        : project.videoEngine && getEngineCapability(project.videoEngine).providerId === 'bigmodel'
        ? project.videoEngine
        : 'BigModel MiniMax H3';
    const cap = getEngineCapability(nextEngineId);

    onUpdateProject({
      ...project,
      videoProvider: nextProvider,
      videoEngine: nextEngineId,
    });

    try {
      await setVideoProvider(nextProvider, cap.modelId);
      const refreshed = await fetchVideoApiStatus();
      setLocalStatus(refreshed);
      await onRefreshVideoStatus?.();
    } catch (err) {
      setActionError(
        err instanceof VideoApiRequestError
          ? err.info.message
          : 'Unable to switch video provider on backend.'
      );
    } finally {
      setSwitchingProvider(false);
    }
  };

  const handleDeleteClip = async (clipId: string) => {
    setActionError(null);
    try {
      await deleteRenderedClip(clipId);
      setClips((prev) => prev.filter((c) => c.id !== clipId));
    } catch (err) {
      setActionError(
        err instanceof VideoApiRequestError ? err.info.message : 'Unable to delete MP4 clip.'
      );
    }
  };

  const handleDeleteFilm = async (filmId: string) => {
    setActionError(null);
    try {
      await deleteAssembledFilm(filmId);
      setFilms((prev) => prev.filter((f) => f.id !== filmId));
    } catch (err) {
      setActionError(
        err instanceof VideoApiRequestError ? err.info.message : 'Unable to delete assembled film.'
      );
    }
  };

  const handleAssembleAll = async () => {
    if (clips.length < 2) return;
    setActionError(null);
    setAssembling(true);
    try {
      const orderedIds = [...clips]
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((c) => c.id);
      const created = await assembleFilm({
        projectId: project.id,
        title: `${project.title} — Assembled Cut`,
        clipIds: orderedIds,
        aspectRatio: clips[0]?.aspectRatio || DEFAULT_PRODUCTION_SPECS.aspectRatio,
      });
      setFilms((prev) => [created, ...prev]);
    } catch (err) {
      setActionError(
        err instanceof VideoApiRequestError
          ? err.info.message
          : 'Unable to assemble MP4 clips into a continuous film.'
      );
    } finally {
      setAssembling(false);
    }
  };

  const handleDeleteQueued = (id: string) => {
    onUpdateProject({
      ...project,
      queuedPrompts: project.queuedPrompts.filter((q) => q.id !== id),
    });
  };

  const handleCopyPrompt = async (id: string, prompt: string) => {
    await navigator.clipboard.writeText(prompt);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleDownloadQueueTxt = (item: FilmProject['queuedPrompts'][number]) => {
    const content = [
      `UIPM CINEMATIC AI STUDIO — INTERNAL SHOT SPEC (${item.shotCode})`,
      `Engine Profile: ${item.engine} · ${item.aspectRatio} · ${item.durationSec}s · ${DEFAULT_PRODUCTION_SPECS.resolution} · 24fps · MP4`,
      `Staged At: ${item.createdAt}`,
      '',
      '--- MASTER PROMPT ---',
      item.masterPrompt,
      '',
      '--- NEGATIVE PROMPT ---',
      item.negativePrompt,
      '',
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uipm-spec-${item.shotCode.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadQueueJson = (item: FilmProject['queuedPrompts'][number]) => {
    const payload = {
      ...item,
      defaultSpecs: DEFAULT_PRODUCTION_SPECS,
      videoEngine: 'Google AI Studio (Free Tier Only — Free Video Generation Not Available)',
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uipm-production-${item.shotCode.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#E8C96D]">
            Video Production Library & Reference Vault
          </h2>
          <p className="text-xs text-[#A7B4C9] mt-0.5">
            Inspect compiled shot plans, visual reference plates, and any archived MP4 clips or assembled cuts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onNavigatePrompts}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Generate Video</span>
          </button>
          <button
            type="button"
            onClick={onOpenPlatformModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-[#D4AF37]/30 hover:border-[#D4AF37]/60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Video Engine & Sync</span>
          </button>
        </div>
      </div>

      {/* Live Video Engine Status & Provider Switcher Banner */}
      <div
        className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4 ${
          isConnected
            ? 'bg-[#0B1324] border-emerald-500/35'
            : 'bg-[#0B1324] border-amber-500/35'
        }`}
      >
        <div className="flex items-start gap-3">
          {isConnected ? (
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-xs font-semibold font-mono ${
                  isConnected ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {statusHeadline}
              </span>
              <span className="text-[#6F7E97]" aria-hidden="true">·</span>
              <span className="text-[11px] font-mono text-[#A7B4C9]">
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
            <p className="text-xs text-[#A7B4C9]">
              {isAiportActive
                ? `AIport MiniMax H3 Multimodal (Standard · ${effectiveStatus?.minimax?.model || 'minimax-h3-multimodal'}) renders prompt-only or multimodal MP4 clips (480p/720p/1080p) and archives them here.`
                : isKlingActive
                ? `Kling AI (Premium · ${project.videoEngine || effectiveStatus?.kling?.model || 'kling-v3'}) renders text-to-video and image-to-video MP4 clips (with optional native audio) and archives them here.`
                : isBigModelActive
                ? `BigModel.io (${project.videoEngine || effectiveStatus?.bigmodel?.model || 'minimax-h3'}) renders real MP4 clips asynchronously and archives them here for playback, shot chaining, and FFmpeg film assembly.`
                : 'Google AI Studio Free Tier Only: No Google video-generation model supports downloadable MP4 synthesis on the free tier.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Active Project Provider Switcher: MiniMax H3 (Standard) vs Kling (Premium) vs BigModel */}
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
                isAiportActive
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
                isKlingActive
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
                isBigModelActive
                  ? 'bg-[#142038] text-[#E8C96D] border border-[#D4AF37]/45'
                  : 'text-[#A7B4C9] hover:text-[#F4F1EA] border border-transparent'
              }`}
            >
              BigModel
            </button>
          </div>

          <span className="text-xs font-mono text-[#E8C96D] tabular-nums">
            {clips.length} MP4 clips · {films.length} films · {project.referencePlates.length} plates
          </span>
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-lg bg-red-950/35 border border-red-500/40 text-xs text-red-200">
          {actionError}
        </div>
      )}

      {/* Library Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B1324] border border-white/10 rounded-lg w-fit">
        {[
          { id: 'clips', label: `Rendered MP4 Clips & Films (${clips.length + films.length})` },
          { id: 'queue', label: `Internal Shot Plans (${project.queuedPrompts.length})` },
          { id: 'plates', label: `Reference Plates (${project.referencePlates.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id as 'clips' | 'queue' | 'plates')}
            className={`px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === t.id
                ? 'bg-[#142038] text-[#E8C96D]'
                : 'text-[#A7B4C9] hover:text-[#F4F1EA]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Rendered MP4 Clips & Assembled Films */}
      {activeTab === 'clips' && (
        <div className="space-y-6">
          {/* Assembled Continuous Films */}
          {films.length > 0 && (
            <div className="bg-[#0B1324] border border-[#D4AF37]/30 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <Clapperboard className="w-4 h-4 text-[#D4AF37]" />
                  <h3 className="text-sm font-semibold text-[#F4F1EA]">
                    Assembled Feature Sequences (MP4)
                  </h3>
                </div>
                <span className="text-xs font-mono text-[#A7B4C9] tabular-nums">
                  {films.length} assembled
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 p-5">
                {films.map((film) => (
                  <div
                    key={film.id}
                    className="rounded-xl bg-[#080E1B] border border-white/10 overflow-hidden flex flex-col"
                  >
                    <div className="aspect-video bg-[#060911] border-b border-white/10">
                      <video
                        controls
                        preload="metadata"
                        src={film.streamUrl}
                        className="w-full h-full object-contain bg-black"
                      />
                    </div>
                    <div className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#F4F1EA] truncate">{film.title}</div>
                        <div className="text-[11px] font-mono text-[#A7B4C9] tabular-nums mt-0.5">
                          {film.clipIds.length} shots · {film.totalDurationSec}s · {film.aspectRatio} ·{' '}
                          {formatBytes(film.fileSizeBytes)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={film.downloadUrl}
                          download={`${film.title.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}.mp4`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#142038] border border-[#D4AF37]/30 text-xs font-medium text-[#E8C96D] hover:border-[#D4AF37]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>MP4</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleDeleteFilm(film.id)}
                          className="p-1.5 text-[#6F7E97] hover:text-red-400 rounded-lg cursor-pointer"
                          aria-label="Delete assembled film"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Rendered Shot Clips */}
          <div className="bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-[#D4AF37]" />
                <h3 className="text-sm font-semibold text-[#F4F1EA]">
                  Rendered Shot Clips (MP4 Archive)
                </h3>
              </div>

              {clips.length >= 2 && (
                <button
                  type="button"
                  disabled={assembling}
                  onClick={() => void handleAssembleAll()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {assembling ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Clapperboard className="w-3.5 h-3.5" />
                  )}
                  <span>{assembling ? 'Assembling MP4...' : `Assemble Sequential Film (${clips.length} clips)`}</span>
                </button>
              )}
            </div>

            {loadingMedia ? (
              <div className="p-10 text-center text-xs text-[#A7B4C9]">
                Loading rendered MP4 assets...
              </div>
            ) : clips.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Film className="w-8 h-8 text-[#D4AF37]/60 mx-auto" />
                <div className="text-sm font-medium text-[#F4F1EA]">
                  {isAiportActive
                    ? isConnected
                      ? 'No Rendered MP4 Clips Yet'
                      : `${minimaxStatusText} — Verify MiniMax Credentials to Render`
                    : isKlingActive
                    ? isConnected
                      ? 'No Rendered MP4 Clips Yet'
                      : `${klingStatusText} — Verify Kling Credentials to Render`
                    : isBigModelActive
                    ? isConnected
                      ? 'No Rendered MP4 Clips Yet'
                      : `${bigmodelStatusText} — Verify BigModel Credentials to Render`
                    : 'FREE VIDEO GENERATION NOT AVAILABLE'}
                </div>
                <p className="text-xs text-[#A7B4C9] max-w-md mx-auto">
                  {isAiportActive
                    ? `Open AI Video Generator and click GENERATE VIDEO to render MP4 clips via AIport MiniMax H3 Multimodal (${effectiveStatus?.minimax?.model || 'minimax-h3-multimodal'}). No simulated MP4 output is ever created.`
                    : isKlingActive
                    ? `Open AI Video Generator and click GENERATE VIDEO to render MP4 clips via Kling AI (${effectiveStatus?.kling?.model || 'kling-v3'}). No simulated MP4 output is ever created.`
                    : isBigModelActive
                    ? `Open AI Video Generator and click GENERATE VIDEO to render MP4 clips via BigModel.io (${effectiveStatus?.bigmodel?.model || 'minimax-h3'}). No simulated MP4 output is ever created.`
                    : 'No Google video model generates MP4 files under the Google AI Studio free tier, and UIPM Studio never creates simulated MP4 output.'}
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={onNavigatePrompts}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Generate Video</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 p-5">
                {clips.map((clip) => (
                  <div
                    key={clip.id}
                    className="rounded-xl bg-[#080E1B] border border-white/10 overflow-hidden flex flex-col"
                  >
                    <div className="aspect-video bg-black border-b border-white/10">
                      <video
                        controls
                        preload="metadata"
                        src={clip.streamUrl}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-semibold text-[#E8C96D]">
                            SHOT {clip.shotCode}
                          </span>
                          <span className="font-mono text-[#A7B4C9] tabular-nums">
                            {clip.durationSec}s · {clip.resolution} · {clip.frameRate ?? '24fps'}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-[#6F7E97] mt-1">
                          {clip.provider === 'aiport'
                            ? 'AIport (Std)'
                            : clip.provider === 'kling'
                            ? 'Kling AI (Prem)'
                            : clip.provider === 'bigmodel'
                            ? 'BigModel.io'
                            : clip.engine}{' '}
                          · {clip.model || clip.engine} · {clip.aspectRatio} · {formatBytes(clip.fileSizeBytes)}
                          {clip.generationMode ? ` · ${clip.generationMode}` : ''}
                          {typeof clip.audioEnabled === 'boolean' && clip.provider === 'kling'
                            ? ` · ${clip.audioEnabled ? 'Audio ON' : 'Silent'}`
                            : ''}
                          {(typeof clip.creditsUsedIdr === 'number' || typeof clip.estimatedCostIdr === 'number') && (
                            <> · Rp {(clip.creditsUsedIdr ?? clip.estimatedCostIdr ?? 0).toLocaleString('en-US')}</>
                          )}
                          {(typeof clip.unitsCharged === 'number' || typeof clip.estimatedUnits === 'number') && (
                            <> · {clip.unitsCharged ?? clip.estimatedUnits}u</>
                          )}
                          {(typeof clip.costUsd === 'number' || typeof clip.estimatedCostUsd === 'number') && (
                            <> · ${(clip.costUsd ?? clip.estimatedCostUsd ?? 0).toFixed(2)} USD</>
                          )}
                        </div>
                        {clip.videoUrl && clip.videoUrl.startsWith('https://') && (
                          <a
                            href={clip.videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block text-[11px] font-mono text-[#A7B4C9] hover:text-[#E8C96D] underline truncate mt-1"
                          >
                            {clip.videoUrl}
                          </a>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/8">
                        <a
                          href={clip.downloadUrl}
                          download={`uipm-${clip.shotCode.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}.mp4`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#142038] border border-[#D4AF37]/30 text-xs font-medium text-[#E8C96D] hover:border-[#D4AF37]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download MP4</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleDeleteClip(clip.id)}
                          className="p-1.5 text-[#6F7E97] hover:text-red-400 rounded-lg cursor-pointer"
                          aria-label="Delete MP4 clip"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Internal Staged Prompt Plans */}
      {activeTab === 'queue' && (
        <div className="bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden">
          {project.queuedPrompts.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <FolderArchive className="w-8 h-8 text-[#D4AF37]/60 mx-auto" />
              <div className="text-sm font-medium text-[#F4F1EA]">No Internal Shot Plans Staged Yet</div>
              <p className="text-xs text-[#A7B4C9]">
                Stage a shot blueprint from the internal Prompt Engine inside AI Video Generator.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/8">
              {project.queuedPrompts.map((item) => (
                <div key={item.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-[#E8C96D]">SHOT {item.shotCode}</span>
                      <span aria-hidden="true" className="text-[#6F7E97]">·</span>
                      <span className="font-medium text-[#F4F1EA]">{item.engine}</span>
                      <span aria-hidden="true" className="text-[#6F7E97]">·</span>
                      <span className="font-mono tabular-nums text-[#A7B4C9]">
                        {item.durationSec}s · {item.aspectRatio}
                        {item.productionMode ? ` · ${item.productionMode}` : ''}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyPrompt(item.id, item.masterPrompt)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#142038] border border-white/12 text-xs text-[#F4F1EA] hover:border-[#D4AF37]/40 cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadQueueTxt(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#142038] border border-white/12 text-xs text-[#F4F1EA] hover:border-[#D4AF37]/40 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>TXT</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadQueueJson(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#142038] border border-white/12 text-xs text-[#F4F1EA] hover:border-[#D4AF37]/40 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>JSON</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteQueued(item.id)}
                        className="p-1.5 text-[#6F7E97] hover:text-red-400 rounded-lg cursor-pointer"
                        aria-label="Remove staged package"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <p className="p-3 rounded-lg bg-[#060911] border border-white/8 text-xs font-mono text-[#A7B4C9] leading-relaxed whitespace-pre-wrap">
                    {item.masterPrompt}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono text-[#6F7E97]">
                    <span>Internal Prompt Spec · {item.aspectRatio} · 720p · 24fps · MP4</span>
                    <span className="tabular-nums">Staged {item.createdAt}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Reference Plates */}
      {activeTab === 'plates' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {project.referencePlates.length === 0 ? (
            <div className="md:col-span-2 xl:col-span-3 p-10 rounded-xl bg-[#0B1324] border border-white/10 text-center text-xs text-[#A7B4C9]">
              No approved visual reference plates attached to this production yet.
            </div>
          ) : (
            project.referencePlates.map((plate) => (
              <div
                key={plate.id}
                className="rounded-xl bg-[#0B1324] border border-white/10 overflow-hidden flex flex-col"
              >
                <div className="aspect-video bg-[#060911] border-b border-white/10 overflow-hidden">
                  <img
                    src={plate.imageUrl}
                    alt={plate.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 space-y-1.5">
                  <div className="text-[11px] font-mono text-[#E8C96D]">
                    {plate.category} · {plate.sceneRef}
                  </div>
                  <div className="text-sm font-semibold text-[#F4F1EA]">{plate.title}</div>
                  <div className="text-[11px] font-mono text-[#6F7E97] tabular-nums">{plate.resolution}</div>
                  <p className="text-xs text-[#A7B4C9] pt-1">{plate.notes}</p>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
