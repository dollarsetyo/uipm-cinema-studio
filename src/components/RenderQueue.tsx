import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Film,
  Loader2,
  Play,
  RefreshCw,
} from 'lucide-react';
import { VideoApiStatusResponse, VideoGenerationJob } from '../types/studio';
import { fetchVideoJobs, VideoApiRequestError } from '../services/videoApi';

interface RenderQueueProps {
  projectId: string;
  projectProvider?: 'aiport' | 'kling' | 'bigmodel';
  videoStatus?: VideoApiStatusResponse | null;
  onNavigateGenerate: () => void;
  onNavigateLibrary: () => void;
  onOpenPlatformModal: () => void;
  onJobsUpdated?: (jobs: VideoGenerationJob[]) => void;
}

type QueueFilter = 'all' | 'active' | 'completed' | 'failed';

function resolveProgressPercent(job: VideoGenerationJob): number {
  if (typeof job.progressPercent === 'number' && Number.isFinite(job.progressPercent)) {
    return Math.max(0, Math.min(100, Math.round(job.progressPercent)));
  }
  if (job.status === 'completed' || job.status === 'failed') return 100;
  if (job.status === 'queued') return 18;
  const expected = Math.max(45, job.durationSec * 8);
  return Math.round(28 + Math.min(1, job.elapsedSec / expected) * 60);
}

function formatDurationClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const RenderQueue: React.FC<RenderQueueProps> = ({
  projectId,
  projectProvider,
  videoStatus,
  onNavigateGenerate,
  onNavigateLibrary,
  onOpenPlatformModal,
  onJobsUpdated,
}) => {
  const [jobs, setJobs] = useState<VideoGenerationJob[]>([]);
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [previewClipJobId, setPreviewClipJobId] = useState<string | null>(null);

  const loadJobs = useCallback(
    async (forceSync = false) => {
      if (forceSync) setSyncing(true);
      setFetchError(null);
      try {
        const list = await fetchVideoJobs(projectId, forceSync);
        setJobs(list);
        onJobsUpdated?.(list);
      } catch (err) {
        setFetchError(
          err instanceof VideoApiRequestError
            ? err.info.message
            : 'Unable to load render queue status.'
        );
      } finally {
        setLoading(false);
        if (forceSync) setSyncing(false);
      }
    },
    [projectId, onJobsUpdated]
  );

  useEffect(() => {
    setLoading(true);
    void loadJobs(false);
  }, [loadJobs]);

  const hasActiveJobs = useMemo(
    () => jobs.some((j) => j.status === 'queued' || j.status === 'in_progress'),
    [jobs]
  );

  useEffect(() => {
    const intervalMs = hasActiveJobs ? 2500 : 12000;
    const timer = window.setInterval(() => {
      void loadJobs(hasActiveJobs);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [hasActiveJobs, loadJobs]);

  const counts = useMemo(() => {
    const active = jobs.filter((j) => j.status === 'queued' || j.status === 'in_progress').length;
    const completed = jobs.filter((j) => j.status === 'completed').length;
    const failed = jobs.filter((j) => j.status === 'failed').length;
    return { total: jobs.length, active, completed, failed };
  }, [jobs]);

  const visibleJobs = useMemo(() => {
    if (filter === 'active') {
      return jobs.filter((j) => j.status === 'queued' || j.status === 'in_progress');
    }
    if (filter === 'completed') {
      return jobs.filter((j) => j.status === 'completed');
    }
    if (filter === 'failed') {
      return jobs.filter((j) => j.status === 'failed');
    }
    return jobs;
  }, [jobs, filter]);

  const effectiveProvider = projectProvider ?? videoStatus?.activeProvider ?? 'aiport';
  const isAiportActive = effectiveProvider === 'aiport';
  const isKlingActive = effectiveProvider === 'kling';
  const isBigModelActive = effectiveProvider === 'bigmodel';

  const minimaxVerified = videoStatus?.minimax?.keyVerified === true;
  const minimaxError = videoStatus?.minimax?.connectionState === 'error';
  const minimaxStatusText = minimaxVerified
    ? 'MINIMAX CONNECTED'
    : videoStatus?.minimaxStatusLabel ??
      (minimaxError
        ? 'MINIMAX AUTH ERROR'
        : videoStatus?.hasAiportKey
        ? 'MINIMAX KEY UNTESTED'
        : 'AIPORT_API_KEY NOT SET');

  const klingVerified = videoStatus?.kling?.keyVerified === true;
  const klingError = videoStatus?.kling?.connectionState === 'error';
  const klingStatusText = klingVerified
    ? 'KLING CONNECTED'
    : videoStatus?.klingStatusLabel ??
      (klingError
        ? 'KLING AUTH ERROR'
        : videoStatus?.hasKlingKey
        ? 'KLING KEY UNTESTED'
        : 'KLING_API_KEY NOT SET');

  const bigmodelVerified = videoStatus?.bigmodel?.keyVerified === true;
  const isConnected = isAiportActive
    ? minimaxVerified
    : isKlingActive
    ? klingVerified
    : isBigModelActive
    ? bigmodelVerified
    : videoStatus?.freeVideoAvailable === true;

  const maxConcurrent = videoStatus?.limits.maxConcurrentJobs ?? 3;

  return (
    <section
      aria-labelledby="render-queue-heading"
      className="bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden"
    >
      {/* Header Row */}
      <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <Activity className="w-4 h-4 text-[#D4AF37] shrink-0" />
          <h3 id="render-queue-heading" className="text-sm font-semibold text-[#F4F1EA]">
            Render Queue
          </h3>
          <span aria-hidden="true" className="text-[#6F7E97]">·</span>
          <span className="text-xs text-[#A7B4C9] font-mono tabular-nums">
            {isAiportActive
              ? 'MiniMax H3 Multimodal (Standard)'
              : isKlingActive
              ? `Kling AI (${videoStatus?.kling?.model || 'kling-v3'} · Premium)`
              : isBigModelActive
              ? `BigModel.io (${videoStatus?.bigmodel?.model || 'minimax-h3'})`
              : 'Google AI Studio (Free Tier Only)'}{' '}
            · {counts.active}/{maxConcurrent} active
          </span>
          <span aria-hidden="true" className="text-[#6F7E97]">·</span>
          <button
            type="button"
            onClick={onOpenPlatformModal}
            className={`text-xs font-mono hover:underline cursor-pointer ${
              minimaxVerified ? 'text-emerald-400' : minimaxError ? 'text-red-400' : 'text-amber-300'
            }`}
          >
            MiniMax: {minimaxStatusText}
          </button>
          <span aria-hidden="true" className="text-[#6F7E97]">·</span>
          <button
            type="button"
            onClick={onOpenPlatformModal}
            className={`text-xs font-mono hover:underline cursor-pointer ${
              klingVerified ? 'text-emerald-400' : klingError ? 'text-red-400' : 'text-amber-300'
            }`}
          >
            Kling: {klingStatusText}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Interactive Segmented Filter Control */}
          <div
            role="tablist"
            aria-label="Filter render queue"
            className="flex items-center gap-1 p-1 bg-[#080E1B] border border-white/10 rounded-lg"
          >
            {[
              { id: 'all', label: `All (${counts.total})` },
              { id: 'active', label: `In Progress (${counts.active})` },
              { id: 'completed', label: `Completed (${counts.completed})` },
              { id: 'failed', label: `Failed (${counts.failed})` },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={filter === item.id}
                onClick={() => setFilter(item.id as QueueFilter)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === item.id
                    ? 'bg-[#142038] text-[#E8C96D]'
                    : 'text-[#A7B4C9] hover:text-[#F4F1EA]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={() => void loadJobs(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-white/12 hover:border-[#D4AF37]/50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#D4AF37] ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing' : 'Sync Queue'}</span>
          </button>
        </div>
      </div>

      {/* Error State */}
      {fetchError && (
        <div className="px-5 py-3.5 bg-red-950/30 border-b border-red-500/30 flex flex-wrap items-center justify-between gap-3 text-xs text-red-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{fetchError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadJobs(true)}
            className="text-xs font-medium text-[#E8C96D] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton State */}
      {loading ? (
        <div className="divide-y divide-white/8" aria-busy="true" aria-label="Loading render queue">
          {[0, 1].map((row) => (
            <div key={row} className="px-5 py-4 space-y-3 animate-pulse">
              <div className="flex items-center justify-between gap-4">
                <div className="h-3.5 w-48 bg-white/10 rounded" />
                <div className="h-3.5 w-24 bg-white/10 rounded" />
              </div>
              <div className="h-2 w-full bg-white/10 rounded-full" />
              <div className="h-3 w-72 bg-white/8 rounded" />
            </div>
          ))}
        </div>
      ) : visibleJobs.length === 0 ? (
        /* Empty State */
        <div className="px-6 py-10 text-center space-y-3">
          <Film className="w-8 h-8 text-[#D4AF37]/60 mx-auto" />
          <div className="text-sm font-medium text-[#F4F1EA]">
            {jobs.length === 0
              ? 'No Video Generation Jobs Queued'
              : `No ${filter === 'active' ? 'In-Progress' : filter} Jobs in Queue`}
          </div>
          <p className="text-xs text-[#A7B4C9] max-w-lg mx-auto leading-relaxed">
            {jobs.length === 0
              ? isAiportActive
                ? isConnected
                  ? `AIport MiniMax H3 Multimodal (Standard) is verified on the backend. Open AI Video Generator and click GENERATE VIDEO to submit an asynchronous MP4 render job.`
                  : `Add AIPORT_API_KEY in AI Studio Settings > Secrets and verify to render MP4 clips via AIport MiniMax H3 Multimodal (Standard), or select Kling AI (Premium).`
                : isKlingActive
                ? isConnected
                  ? `Kling AI (${videoStatus?.kling?.model || 'kling-v3'}) is verified on the backend. Open AI Video Generator and click GENERATE VIDEO to submit an asynchronous MP4 render task.`
                  : `Add KLING_API_KEY in AI Studio Settings > Secrets and verify to render MP4 clips via Kling AI (Premium).`
                : isBigModelActive
                ? isConnected
                  ? `BigModel.io (${videoStatus?.bigmodel?.model || 'minimax-h3'}) is verified on the backend. Open AI Video Generator and click GENERATE VIDEO to submit an asynchronous MP4 render task.`
                  : `Add BIGMODEL_API_KEY in AI Studio Settings > Secrets to enable asynchronous MP4 generation with BigModel.io (${videoStatus?.bigmodel?.model || 'minimax-h3'}).`
                : 'FREE VIDEO GENERATION NOT AVAILABLE. Google AI Studio free-tier API keys do not support MP4 video generation. Switch provider to MiniMax H3 (Standard) or Kling AI (Premium).'
              : 'Switch the queue filter above or inspect your compiled shot prompts in AI Video Generator.'}
          </p>
          <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onNavigateGenerate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Generate Video</span>
            </button>
            {jobs.length > 0 && filter !== 'all' && (
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="px-4 py-2 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-white/15 hover:border-[#D4AF37]/50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Show All Jobs
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Populated Render Queue Rows */
        <div className="divide-y divide-white/8">
          {visibleJobs.map((job) => {
            const progress = resolveProgressPercent(job);
            const isActive = job.status === 'queued' || job.status === 'in_progress';
            const isCompleted = job.status === 'completed';
            const isFailed = job.status === 'failed';
            const isPreviewOpen = previewClipJobId === job.id && Boolean(job.clip);

            const statusLabel = isCompleted
              ? 'Completed'
              : isFailed
              ? 'Failed'
              : job.apiStatus === 'queued' || job.status === 'queued'
              ? 'Queued'
              : 'Rendering';

            const statusToneClass = isCompleted
              ? 'text-emerald-400'
              : isFailed
              ? 'text-red-400'
              : 'text-[#E8C96D]';

            const barFillClass = isCompleted
              ? 'bg-emerald-500'
              : isFailed
              ? 'bg-red-500'
              : 'bg-gradient-to-r from-[#C29B27] via-[#D4AF37] to-[#E8C96D]';

            return (
              <div key={job.id} className="px-5 py-4 space-y-2.5 hover:bg-white/[0.015] transition-colors">
                {/* Asset Metadata & Status Header */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs min-w-0">
                    <span className="font-mono font-semibold text-[#E8C96D]">
                      SHOT {job.shotCode}
                    </span>
                    <span aria-hidden="true" className="text-[#6F7E97]">·</span>
                    <span className="font-medium text-[#F4F1EA] truncate">{job.engine}</span>
                    <span aria-hidden="true" className="text-[#6F7E97]">·</span>
                    <span className="font-mono text-[#A7B4C9] tabular-nums">
                      {job.aspectRatio} · {job.resolution} · 24fps · {job.durationSec}s · MP4
                      {job.generationMode ? ` · ${job.generationMode}` : ''}
                      {job.provider === 'kling' ? ` · ${job.audioEnabled ? 'Audio ON' : 'Silent'}` : ''}
                    </span>
                    {job.interactionId && (
                      <>
                        <span aria-hidden="true" className="text-[#6F7E97]">·</span>
                        <span className="font-mono text-[11px] text-[#6F7E97] truncate max-w-[200px]">
                          Task {job.interactionId}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0 text-xs font-mono tabular-nums">
                    <span className={`inline-flex items-center gap-1.5 font-semibold ${statusToneClass}`}>
                      {isActive && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {isCompleted && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {isFailed && <AlertTriangle className="w-3.5 h-3.5" />}
                      <span>{statusLabel}</span>
                    </span>
                    <span aria-hidden="true" className="text-[#6F7E97]">·</span>
                    <span className="text-[#F4F1EA] font-semibold">{progress}%</span>
                  </div>
                </div>

                {/* Accessible Progress Bar */}
                <div
                  role="progressbar"
                  aria-label={`Render progress for shot ${job.shotCode}`}
                  aria-valuenow={progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="w-full h-2 rounded-full bg-[#060911] border border-white/10 overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full transition-transform duration-300 ease-out origin-left ${barFillClass}`}
                    style={{ transform: `scaleX(${progress / 100})` }}
                  />
                </div>

                {/* Live Render Phase / Error / Actions Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1 space-y-1">
                    {isFailed && job.error ? (
                      <p className="text-red-300 leading-relaxed">
                        <span className="font-mono font-semibold">{job.error.code}:</span>{' '}
                        {job.error.message}
                        {job.error.actionRequired ? ` — ${job.error.actionRequired}` : ''}
                      </p>
                    ) : (
                      <p className="text-[#A7B4C9] truncate">
                        {job.progressPhase}
                        {job.apiStatus ? ` · Engine state: ${job.apiStatus}` : ''}
                      </p>
                    )}
                    {(typeof job.creditsUsedIdr === 'number' ||
                      typeof job.estimatedCostIdr === 'number' ||
                      typeof job.costUsd === 'number' ||
                      typeof job.estimatedCostUsd === 'number' ||
                      typeof job.unitsCharged === 'number' ||
                      typeof job.estimatedUnits === 'number' ||
                      (job.videoUrl && job.videoUrl.startsWith('https://'))) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[#6F7E97]">
                        {(typeof job.creditsUsedIdr === 'number' || typeof job.estimatedCostIdr === 'number') && (
                          <span className="text-[#E8C96D] tabular-nums">
                            {typeof job.creditsUsedIdr === 'number'
                              ? `Charged: Rp ${job.creditsUsedIdr.toLocaleString('en-US')}`
                              : `Est. Cost: Rp ${Number(job.estimatedCostIdr).toLocaleString('en-US')}`}
                            {job.refunded ? ' (Refunded)' : ''}
                          </span>
                        )}
                        {(typeof job.unitsCharged === 'number' || typeof job.estimatedUnits === 'number') && (
                          <span className="text-[#E8C96D] tabular-nums">
                            {typeof job.unitsCharged === 'number'
                              ? `Units: ${job.unitsCharged}`
                              : `Est. Units: ${job.estimatedUnits}`}
                          </span>
                        )}
                        {(typeof job.costUsd === 'number' || typeof job.estimatedCostUsd === 'number') && (
                          <span className="text-[#E8C96D] tabular-nums">
                            {typeof job.costUsd === 'number'
                              ? `Cost: $${job.costUsd.toFixed(2)} USD`
                              : `Est. Cost: $${Number(job.estimatedCostUsd).toFixed(2)} USD`}
                          </span>
                        )}
                        {job.videoUrl && job.videoUrl.startsWith('https://') && (
                          <a
                            href={job.videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#A7B4C9] hover:text-[#E8C96D] underline truncate max-w-[320px]"
                          >
                            {job.videoUrl}
                          </a>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#6F7E97] tabular-nums">
                      <Clock className="w-3 h-3" />
                      <span>{formatDurationClock(job.elapsedSec)}</span>
                    </span>

                    {isCompleted && job.clip && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewClipJobId(isPreviewOpen ? null : job.id)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#142038] border border-white/15 hover:border-[#D4AF37]/50 text-xs font-medium text-[#F4F1EA] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Play className="w-3 h-3 text-[#D4AF37]" />
                          <span>{isPreviewOpen ? 'Hide Preview' : 'Preview MP4'}</span>
                        </button>
                        <a
                          href={job.clip.downloadUrl}
                          download={`uipm-${job.shotCode.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}.mp4`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#142038] border border-[#D4AF37]/30 hover:border-[#D4AF37] text-xs font-medium text-[#E8C96D] whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3 h-3" />
                          <span>MP4 ({formatBytes(job.clip.fileSizeBytes)})</span>
                        </a>
                        <button
                          type="button"
                          onClick={onNavigateLibrary}
                          className="text-xs font-medium text-[#E8C96D] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Open Library
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Inline MP4 Video Player Preview when toggled */}
                {isPreviewOpen && job.clip && (
                  <div className="pt-2">
                    <div className="aspect-video max-w-xl rounded-lg overflow-hidden bg-black border border-white/10">
                      <video
                        controls
                        autoPlay
                        preload="metadata"
                        src={job.clip.streamUrl}
                        className="w-full h-full object-contain"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
