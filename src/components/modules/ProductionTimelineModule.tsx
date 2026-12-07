import React, { useState } from 'react';
import { FilmProject, ModuleId, SceneSpec } from '../../types/studio';

interface ProductionTimelineModuleProps {
  project: FilmProject;
  onUpdateProject: (updated: FilmProject) => void;
  onNavigate: (moduleId: ModuleId) => void;
}

function formatSmpte(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:00`;
}

export const ProductionTimelineModule: React.FC<ProductionTimelineModuleProps> = ({
  project,
  onUpdateProject,
  onNavigate,
}) => {
  const [zoom, setZoom] = useState<'Compact' | 'Standard' | 'Expanded'>('Standard');
  const [selectedSceneId, setSelectedSceneId] = useState<string>(project.scenes[0]?.id ?? '');
  const [playheadSec, setPlayheadSec] = useState<number>(0);

  const totalSec = Math.max(
    1,
    project.scenes.reduce((sum, s) => sum + s.durationSec, 0)
  );
  const pxPerSec = zoom === 'Compact' ? 6 : zoom === 'Standard' ? 11 : 18;

  const selectedScene = project.scenes.find((s) => s.id === selectedSceneId) ?? project.scenes[0];

  const handleUpdateDuration = (sceneId: string, durationSec: number) => {
    onUpdateProject({
      ...project,
      scenes: project.scenes.map((s) =>
        s.id === sceneId ? { ...s, durationSec: Math.max(1, durationSec) } : s
      ),
    });
  };

  const handleUpdateTransition = (sceneId: string, transitionOut: SceneSpec['transitionOut']) => {
    onUpdateProject({
      ...project,
      scenes: project.scenes.map((s) => (s.id === sceneId ? { ...s, transitionOut } : s)),
    });
  };

  let runningOffset = 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#E8C96D]">
            Production Timeline & Assembly Track
          </h2>
          <p className="text-xs text-[#A7B4C9] mt-0.5">
            Synchronize scene durations, storyboard segments, dialogue cues, and choreography layers.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="px-3 py-1.5 rounded-lg bg-[#0B1324] border border-[#D4AF37]/30 font-mono text-xs text-[#E8C96D] tabular-nums">
            TC {formatSmpte(playheadSec)} / {formatSmpte(totalSec)}
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#0B1324] border border-white/10 rounded-lg">
            {(['Compact', 'Standard', 'Expanded'] as const).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoom(z)}
                className={`px-2.5 py-1 text-xs rounded-md font-medium cursor-pointer ${
                  zoom === z ? 'bg-[#142038] text-[#E8C96D]' : 'text-[#A7B4C9]'
                }`}
              >
                {z}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Playhead Scrubber */}
      <div className="p-4 rounded-xl bg-[#0B1324] border border-white/10 space-y-2">
        <div className="flex items-center justify-between text-xs text-[#A7B4C9]">
          <span>Master Assembly Scrubhead</span>
          <span className="font-mono tabular-nums">{project.frameRate} · {project.aspectRatio}</span>
        </div>
        <input
          type="range"
          min={0}
          max={totalSec}
          value={playheadSec}
          onChange={(e) => setPlayheadSec(Number(e.target.value))}
          className="w-full accent-[#D4AF37] cursor-pointer"
        />
      </div>

      {/* Multi-Track NLE Grid */}
      <div className="bg-[#080E1B] border border-white/10 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <div style={{ minWidth: `${Math.max(760, totalSec * pxPerSec + 160)}px` }} className="relative">
            {/* Playhead Vertical Line */}
            <div
              style={{ left: `${144 + playheadSec * pxPerSec}px` }}
              className="absolute top-0 bottom-0 w-px bg-[#E8C96D] z-20 pointer-events-none"
            />

            {/* Track V1: Scenes */}
            <div className="flex border-b border-white/8">
              <div className="w-36 shrink-0 p-3 bg-[#0B1324] border-r border-white/10 text-xs font-mono text-[#E8C96D]">
                V1 · Scenes
              </div>
              <div className="flex-1 flex items-center py-2.5 px-2 gap-1">
                {project.scenes.map((scene) => {
                  const widthPx = Math.max(90, scene.durationSec * pxPerSec);
                  const active = selectedScene?.id === scene.id;
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => setSelectedSceneId(scene.id)}
                      style={{ width: `${widthPx}px` }}
                      className={`h-12 px-2.5 rounded-md border text-left transition-colors shrink-0 cursor-pointer overflow-hidden ${
                        active
                          ? 'bg-[#182848] border-[#D4AF37] text-[#F4F1EA]'
                          : 'bg-[#101A2E] border-white/15 text-[#A7B4C9] hover:border-[#D4AF37]/40'
                      }`}
                    >
                      <div className="text-[11px] font-mono font-semibold text-[#E8C96D] truncate">
                        SC-{scene.sceneNumber} · {scene.durationSec}s
                      </div>
                      <div className="text-[11px] truncate">{scene.location}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Track V2: Storyboards */}
            <div className="flex border-b border-white/8">
              <div className="w-36 shrink-0 p-3 bg-[#0B1324] border-r border-white/10 text-xs font-mono text-[#A7B4C9]">
                V2 · Storyboards
              </div>
              <div className="flex-1 flex items-center py-2.5 px-2 gap-1">
                {project.storyboards.length === 0 ? (
                  <span className="text-xs text-[#6F7E97] px-2">No storyboard shots mapped</span>
                ) : (
                  project.storyboards.map((shot) => (
                    <div
                      key={shot.id}
                      style={{ width: `${Math.max(76, shot.durationSec * pxPerSec)}px` }}
                      className="h-10 px-2 rounded-md bg-[#0F182B] border border-white/10 flex flex-col justify-center shrink-0 overflow-hidden"
                    >
                      <div className="text-[10px] font-mono text-[#F4F1EA] truncate">
                        {shot.shotCode} · {shot.shotSize}
                      </div>
                      <div className="text-[10px] text-[#6F7E97] truncate">{shot.lensMm}</div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Track A1: Dialogue */}
            <div className="flex border-b border-white/8">
              <div className="w-36 shrink-0 p-3 bg-[#0B1324] border-r border-white/10 text-xs font-mono text-[#A7B4C9]">
                A1 · Dialogue
              </div>
              <div className="flex-1 flex items-center py-2.5 px-2 gap-1.5">
                {project.dialogue.length === 0 ? (
                  <span className="text-xs text-[#6F7E97] px-2">No dialogue cues scripted</span>
                ) : (
                  project.dialogue.map((line) => {
                    const speaker = project.characters.find((c) => c.id === line.characterId);
                    return (
                      <div
                        key={line.id}
                        className="h-9 px-2.5 rounded-md bg-[#12203A] border border-[#D4AF37]/20 flex items-center gap-2 shrink-0 max-w-[200px]"
                      >
                        <span className="text-[10px] font-mono text-[#E8C96D] truncate">
                          {speaker?.name.split(' ')[0] ?? 'Line'}
                        </span>
                        <span className="text-[10px] text-[#A7B4C9] truncate">{line.line}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Track FX: Choreography */}
            <div className="flex">
              <div className="w-36 shrink-0 p-3 bg-[#0B1324] border-r border-white/10 text-xs font-mono text-[#A7B4C9]">
                FX · Blocking
              </div>
              <div className="flex-1 flex items-center py-2.5 px-2 gap-1.5">
                {project.choreography.length === 0 ? (
                  <span className="text-xs text-[#6F7E97] px-2">No choreography beats plotted</span>
                ) : (
                  project.choreography.map((beat) => (
                    <div
                      key={beat.id}
                      className="h-9 px-2.5 rounded-md bg-[#0F182B] border border-white/10 flex items-center gap-2 shrink-0 max-w-[220px]"
                    >
                      <span className="text-[10px] font-mono text-[#E8C96D] tabular-nums">
                        {beat.timecodeStart}
                      </span>
                      <span className="text-[10px] text-[#A7B4C9] truncate">{beat.subject}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Selected Scene Timing Inspector */}
      {selectedScene && (
        <section className="p-5 rounded-xl bg-[#0B1324] border border-white/10 flex flex-wrap items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="text-xs font-mono text-[#E8C96D]">
              Selected Block: Scene {selectedScene.sceneNumber}
            </div>
            <div className="text-sm font-semibold text-[#F4F1EA]">{selectedScene.slugline}</div>
            <div className="text-xs text-[#A7B4C9]">
              {(() => {
                let offset = 0;
                for (const s of project.scenes) {
                  if (s.id === selectedScene.id) break;
                  offset += s.durationSec;
                }
                runningOffset = offset;
                return `Starts at ${formatSmpte(runningOffset)} · ${selectedScene.cameraMovement}`;
              })()}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label className="block text-[11px] text-[#A7B4C9] mb-1">Duration (sec)</label>
              <input
                type="number"
                min={1}
                max={600}
                value={selectedScene.durationSec}
                onChange={(e) => handleUpdateDuration(selectedScene.id, Number(e.target.value))}
                className="w-24 px-3 py-1.5 rounded-lg bg-[#080E1B] border border-white/15 text-xs font-mono text-[#F4F1EA] tabular-nums"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#A7B4C9] mb-1">Out Transition</label>
              <select
                value={selectedScene.transitionOut}
                onChange={(e) =>
                  handleUpdateTransition(selectedScene.id, e.target.value as SceneSpec['transitionOut'])
                }
                className="px-3 py-1.5 rounded-lg bg-[#080E1B] border border-white/15 text-xs text-[#F4F1EA]"
              >
                <option value="Cut">Cut</option>
                <option value="Dissolve 24f">Dissolve 24f</option>
                <option value="L-Cut">L-Cut</option>
                <option value="Smash Cut">Smash Cut</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('prompts')}
              className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] cursor-pointer"
            >
              Compile Scene Prompt
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
