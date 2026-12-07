import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Check, Clapperboard, Film, ShieldCheck, Sparkles } from 'lucide-react';
import {
  FilmProject,
  ModuleId,
  VideoApiStatusResponse,
  VideoGenerationJob,
} from '../../types/studio';
import { runContinuityAudit } from '../../utils/continuityEngine';
import { fetchProjectMedia } from '../../services/videoApi';
import { RenderQueue } from '../RenderQueue';

interface DashboardModuleProps {
  project: FilmProject;
  onNavigate: (moduleId: ModuleId) => void;
  onOpenPlatformModal: () => void;
  videoStatus?: VideoApiStatusResponse | null;
}

export const DashboardModule: React.FC<DashboardModuleProps> = ({
  project,
  onNavigate,
  onOpenPlatformModal,
  videoStatus,
}) => {
  const [renderedClipsCount, setRenderedClipsCount] = useState(0);
  const [assembledFilmsCount, setAssembledFilmsCount] = useState(0);
  const [activeQueueCount, setActiveQueueCount] = useState(0);

  const loadMediaCounts = useCallback(() => {
    let active = true;
    fetchProjectMedia(project.id)
      .then((media) => {
        if (!active) return;
        setRenderedClipsCount(media.clips.length);
        setAssembledFilmsCount(media.films.length);
      })
      .catch(() => {
        if (!active) return;
        setRenderedClipsCount(0);
        setAssembledFilmsCount(0);
      });
    return () => {
      active = false;
    };
  }, [project.id]);

  useEffect(() => {
    return loadMediaCounts();
  }, [loadMediaCounts]);

  const handleQueueJobsUpdated = useCallback(
    (jobs: VideoGenerationJob[]) => {
      const active = jobs.filter(
        (j) => j.status === 'queued' || j.status === 'in_progress'
      ).length;
      setActiveQueueCount(active);
      const completedCount = jobs.filter((j) => j.status === 'completed').length;
      if (completedCount > 0) {
        loadMediaCounts();
      }
    },
    [loadMediaCounts]
  );

  const { healthPercent, findings } = runContinuityAudit(project);
  const totalDurationSec = project.scenes.reduce((acc, s) => acc + s.durationSec, 0);
  const conflictCount = findings.filter((f) => f.severity === 'Conflict').length;
  const reviewCount = findings.filter((f) => f.severity === 'Review').length;

  return (
    <div className="space-y-8">
      {/* Hero Cinema Showcase Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-[#0B1324] border border-[#D4AF37]/20 rounded-xl overflow-hidden">
        <div className="lg:col-span-7 relative min-h-[280px] lg:min-h-[340px] bg-[#060911]">
          {project.heroStillUrl ? (
            <img
              src={project.heroStillUrl}
              alt={`${project.title} key cinematic still`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#0A1120] to-[#060911] p-8 text-center">
              <Film className="w-10 h-10 text-[#D4AF37] mb-3" />
              <div className="font-display text-lg text-[#E8C96D]">{project.title}</div>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#060911] via-[#060911]/35 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-[#060911]/25 lg:to-[#0B1324]" />
        </div>

        <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#E8C96D] font-medium">
              <span>UIPM Feature Production</span>
              <span aria-hidden="true" className="text-[#6F7E97]">·</span>
              <span className="text-[#A7B4C9]">{project.genre}</span>
            </div>

            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F1EA] leading-tight text-balance">
              {project.title}
            </h2>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A7B4C9] font-mono tabular-nums">
              <span>{project.aspectRatio}</span>
              <span aria-hidden="true">·</span>
              <span>{project.frameRate}</span>
              <span aria-hidden="true">·</span>
              <span>Target {project.targetRuntimeMin}m</span>
              <span aria-hidden="true">·</span>
              <span>Dir. {project.director}</span>
            </div>

            <p className="text-sm text-[#A7B4C9] leading-relaxed pt-1">{project.logline}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('prompts')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 transition-all cursor-pointer"
            >
              <span>Generate Video</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('scenes')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-[#D4AF37]/25 hover:border-[#D4AF37]/60 transition-colors cursor-pointer"
            >
              <span>Open Scene Director</span>
            </button>
          </div>
        </div>
      </section>

      {/* SPECIAL MODE — Instant Cinematic Production Entry Panel */}
      <section className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#0F1B33] via-[#0B1324] to-[#080E1B] border border-[#D4AF37]/40 shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[#D4AF37]/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#E8C96D]/80 to-transparent"
        />
        <div className="relative p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
          <div className="space-y-4 max-w-3xl">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-[#E8C96D]" />
              <span className="text-[11px] font-semibold tracking-[0.22em] uppercase text-[#E8C96D]">
                SPECIAL MODE
              </span>
              <span aria-hidden="true" className="text-[#6F7E97]">·</span>
              <span className="text-[11px] text-[#A7B4C9]">
                PRO MODE remains fully accessible
              </span>
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F1EA]">
                INSTANT CINEMATIC PRODUCTION
              </h2>
              <p className="text-sm text-[#C7D2E3] leading-relaxed max-w-2xl">
                Transform your complete story into a professionally structured cinematic film through an automated production workflow.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2.5 pt-2 border-t border-white/10">
              {[
                'AI-Powered Story Development',
                'Automatic Scene Breakdown',
                'Automatic Storyboard Generation',
                'Character & Visual Continuity',
                'AIport MiniMax H3 Multimodal',
                'Automatic Final Film Assembly',
              ].map((feature) => (
                <div key={feature} className="flex items-center gap-2 text-xs text-[#E3E9F3]">
                  <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <span>{feature}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="shrink-0 flex flex-col items-stretch sm:items-start lg:items-end gap-3">
            <button
              type="button"
              onClick={() => onNavigate('special')}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-lg text-xs font-bold tracking-[0.08em] uppercase text-[#060911] bg-gradient-to-r from-[#F0D680] via-[#D4AF37] to-[#B99221] hover:brightness-110 transition-all shadow-lg shadow-[#D4AF37]/15 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              <span>OPEN SPECIAL MODE</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            {project.specialMode?.storyboardGeneratedAt && (
              <span className="text-[11px] text-[#A7B4C9] font-mono tabular-nums">
                Step {project.specialMode.activeStep} of 5 · {project.storyboards.length} shots staged
              </span>
            )}
          </div>
        </div>
      </section>

      {/* 4-Column Production Metrics Strip (Tabular Numerals) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#0B1324] border border-white/10">
          <div className="text-xs text-[#A7B4C9]">Scripted Scenes</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-[#F4F1EA] tabular-nums">
            {project.scenes.length}
          </div>
          <div className="mt-1 text-xs text-[#6F7E97] font-mono tabular-nums">
            {totalDurationSec}s sequence duration
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#0B1324] border border-white/10">
          <div className="text-xs text-[#A7B4C9]">Storyboard & Cast</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-[#F4F1EA] tabular-nums">
            {project.storyboards.length} <span className="text-sm font-sans font-normal text-[#A7B4C9]">shots</span>
          </div>
          <div className="mt-1 text-xs text-[#6F7E97] tabular-nums">
            {project.characters.length} character bible profiles
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#0B1324] border border-white/10">
          <div className="text-xs text-[#A7B4C9]">Continuity Integrity</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-[#E8C96D] tabular-nums">
            {healthPercent}%
          </div>
          <div className="mt-1 text-xs text-[#6F7E97] tabular-nums">
            {conflictCount} conflicts · {reviewCount} pending review
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#0B1324] border border-white/10">
          {(() => {
            const minimaxVerified = videoStatus?.minimax?.keyVerified === true;
            const minimaxError = videoStatus?.minimax?.connectionState === 'error';
            const minimaxLabel = minimaxVerified
              ? 'MINIMAX CONNECTED'
              : videoStatus?.minimaxStatusLabel ??
                (minimaxError
                  ? 'MINIMAX AUTH ERROR'
                  : videoStatus?.hasAiportKey
                  ? 'MINIMAX KEY UNTESTED'
                  : 'AIPORT_API_KEY NOT SET');

            const klingVerified = videoStatus?.kling?.keyVerified === true;
            const klingError = videoStatus?.kling?.connectionState === 'error';
            const klingLabel = klingVerified
              ? 'KLING CONNECTED'
              : videoStatus?.klingStatusLabel ??
                (klingError
                  ? 'KLING AUTH ERROR'
                  : videoStatus?.hasKlingKey
                  ? 'KLING KEY UNTESTED'
                  : 'KLING_API_KEY NOT SET');

            return (
              <>
                <div className="text-xs text-[#A7B4C9]">
                  Video Engines · Standard &amp; Premium
                </div>
                <div className="mt-1.5 font-display text-2xl font-bold text-[#F4F1EA] tabular-nums">
                  {renderedClipsCount}{' '}
                  <span className="text-sm font-sans font-normal text-[#A7B4C9]">
                    MP4 clips
                    {activeQueueCount > 0 ? ` · ${activeQueueCount} rendering` : ''}
                    {assembledFilmsCount > 0 ? ` · ${assembledFilmsCount} film` : ''}
                  </span>
                </div>
                <div className="mt-2 space-y-1 text-[11px]">
                  <button
                    type="button"
                    onClick={onOpenPlatformModal}
                    className="w-full flex items-center justify-between gap-2 text-left hover:underline cursor-pointer"
                  >
                    <span className="text-[#A7B4C9]">MiniMax (Std):</span>
                    <span
                      className={`font-mono truncate ${
                        minimaxVerified
                          ? 'text-emerald-400'
                          : minimaxError
                          ? 'text-red-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {minimaxLabel}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenPlatformModal}
                    className="w-full flex items-center justify-between gap-2 text-left hover:underline cursor-pointer"
                  >
                    <span className="text-[#A7B4C9]">Kling (Prem):</span>
                    <span
                      className={`font-mono truncate ${
                        klingVerified
                          ? 'text-emerald-400'
                          : klingError
                          ? 'text-red-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {klingLabel}
                    </span>
                  </button>
                </div>
              </>
            );
          })()}
        </div>
      </section>

      {/* Render Queue */}
      <RenderQueue
        projectId={project.id}
        projectProvider={project.videoProvider}
        videoStatus={videoStatus}
        onNavigateGenerate={() => onNavigate('prompts')}
        onNavigateLibrary={() => onNavigate('library')}
        onOpenPlatformModal={onOpenPlatformModal}
        onJobsUpdated={handleQueueJobsUpdated}
      />

      {/* Active Scene Production Breakdown Table + Continuity Snapshot */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Clapperboard className="w-4 h-4 text-[#D4AF37]" />
              <h3 className="text-sm font-semibold text-[#F4F1EA]">Scene Breakdown & Camera Package</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('scenes')}
              className="text-xs font-medium text-[#E8C96D] hover:underline cursor-pointer"
            >
              Manage Scenes
            </button>
          </div>

          {project.scenes.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#A7B4C9]">
              No scenes created yet. Add your first scene in Scene Director.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#080E1B] text-[#A7B4C9] border-b border-white/8">
                  <tr>
                    <th className="py-3 px-4 font-medium">Scene</th>
                    <th className="py-3 px-4 font-medium">Slugline</th>
                    <th className="py-3 px-4 font-medium">Optical Rig</th>
                    <th className="py-3 px-4 font-medium text-right">Duration</th>
                    <th className="py-3 px-4 font-medium text-right">Continuity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {project.scenes.map((scene) => {
                    const lock = project.continuityLocks.find((l) => l.sceneId === scene.id);
                    const statusLabel = lock?.status ?? 'Unlocked';
                    const statusClass =
                      statusLabel === 'Verified'
                        ? 'text-emerald-400'
                        : statusLabel === 'Review'
                        ? 'text-amber-400'
                        : 'text-red-400';

                    return (
                      <tr
                        key={scene.id}
                        onClick={() => onNavigate('scenes')}
                        className="hover:bg-white/[0.025] transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-[#E8C96D] tabular-nums">
                          SC-{scene.sceneNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#F4F1EA]">{scene.slugline}</div>
                          <div className="text-[11px] text-[#6F7E97] truncate max-w-[280px]">{scene.location}</div>
                        </td>
                        <td className="py-3 px-4 text-[#A7B4C9]">
                          {scene.lensMm} · {scene.cameraMovement}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#F4F1EA]">
                          {scene.durationSec}s
                        </td>
                        <td className={`py-3 px-4 text-right font-medium ${statusClass}`}>
                          {statusLabel}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Live Continuity & Workflow Actions */}
        <div className="xl:col-span-4 bg-[#0B1324] border border-white/10 rounded-xl flex flex-col justify-between">
          <div>
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
                <h3 className="text-sm font-semibold text-[#F4F1EA]">Continuity Audit Feed</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('continuity')}
                className="text-xs font-medium text-[#E8C96D] hover:underline cursor-pointer"
              >
                Inspect
              </button>
            </div>
            <div className="divide-y divide-white/8">
              {findings.slice(0, 4).map((item) => (
                <div key={item.id} className="px-5 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-[#A7B4C9]">
                      {item.sceneNumber === 'Bible' ? 'Character Bible' : `Scene ${item.sceneNumber}`} · {item.category}
                    </span>
                    <span
                      className={`font-semibold ${
                        item.severity === 'Verified'
                          ? 'text-emerald-400'
                          : item.severity === 'Review'
                          ? 'text-amber-400'
                          : 'text-red-400'
                      }`}
                    >
                      {item.severity}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-[#F4F1EA]">{item.title}</div>
                  <p className="text-[11px] text-[#6F7E97] leading-relaxed">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 border-t border-white/10 bg-[#080E1B]/50 flex items-center justify-between text-xs">
            <span className="text-[#A7B4C9]">Owned by UIPM</span>
            <button
              type="button"
              onClick={() => onNavigate('timeline')}
              className="text-[#E8C96D] font-medium hover:underline cursor-pointer"
            >
              View Production Timeline
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
