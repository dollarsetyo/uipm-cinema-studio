import React from 'react';
import { ShieldCheck, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { ContinuityLock, FilmProject } from '../../types/studio';
import { runContinuityAudit } from '../../utils/continuityEngine';

interface ContinuityControlModuleProps {
  project: FilmProject;
  onUpdateProject: (updated: FilmProject) => void;
}

export const ContinuityControlModule: React.FC<ContinuityControlModuleProps> = ({
  project,
  onUpdateProject,
}) => {
  const { findings, healthPercent } = runContinuityAudit(project);

  const handleUpsertLock = (sceneId: string, patch: Partial<ContinuityLock>) => {
    const existing = project.continuityLocks.find((l) => l.sceneId === sceneId);
    if (existing) {
      onUpdateProject({
        ...project,
        continuityLocks: project.continuityLocks.map((l) =>
          l.sceneId === sceneId ? { ...l, ...patch } : l
        ),
      });
    } else {
      const newLock: ContinuityLock = {
        id: `cont-${Date.now()}`,
        sceneId,
        wardrobeVerified: true,
        propsVerified: true,
        lightingKelvin: '3200K Practical',
        weatherState: 'Controlled',
        supervisorNote: 'Lock initialized.',
        status: 'Review',
        ...patch,
      };
      onUpdateProject({
        ...project,
        continuityLocks: [...project.continuityLocks, newLock],
      });
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#E8C96D]">
            Cinematic Continuity Control
          </h2>
          <p className="text-xs text-[#A7B4C9] mt-0.5">
            Automated cross-scene audit checking optical specs, character cast links, wardrobe locks, and lighting Kelvin.
          </p>
        </div>

        <div className="flex items-center gap-3 px-4 py-2 rounded-lg bg-[#0B1324] border border-[#D4AF37]/30">
          <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
          <span className="text-xs text-[#A7B4C9]">Continuity Integrity:</span>
          <span className="font-mono text-sm font-bold text-[#E8C96D] tabular-nums">{healthPercent}%</span>
        </div>
      </div>

      {/* Live Audit Findings */}
      <section className="bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/10 bg-[#080E1B] flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#F4F1EA]">Automated Continuity Diagnostics</h3>
          <span className="text-xs font-mono text-[#A7B4C9] tabular-nums">{findings.length} checks evaluated</span>
        </div>
        <div className="divide-y divide-white/8">
          {findings.map((finding) => (
            <div key={finding.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                {finding.severity === 'Verified' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                )}
                {finding.severity === 'Review' && (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                {finding.severity === 'Conflict' && (
                  <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-xs font-semibold text-[#F4F1EA]">{finding.title}</div>
                  <p className="text-xs text-[#A7B4C9] mt-0.5">{finding.detail}</p>
                </div>
              </div>
              <div className="text-right shrink-0 text-[11px] font-mono">
                <div className="text-[#A7B4C9]">
                  {finding.sceneNumber === 'Bible' ? 'Bible' : `SC-${finding.sceneNumber}`} · {finding.category}
                </div>
                <div
                  className={
                    finding.severity === 'Verified'
                      ? 'text-emerald-400'
                      : finding.severity === 'Review'
                      ? 'text-amber-400'
                      : 'text-red-400'
                  }
                >
                  {finding.severity}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Per-Scene Continuity Supervision Matrix */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[#F4F1EA]">Scene Continuity Lock Matrix</h3>
        <div className="space-y-3">
          {project.scenes.map((scene) => {
            const lock = project.continuityLocks.find((l) => l.sceneId === scene.id);
            return (
              <div
                key={scene.id}
                className="p-5 rounded-xl bg-[#0B1324] border border-white/10 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-3">
                  <div>
                    <span className="font-mono text-xs text-[#E8C96D] mr-2">Scene {scene.sceneNumber}</span>
                    <span className="text-sm font-semibold text-[#F4F1EA]">{scene.slugline}</span>
                  </div>
                  <select
                    value={lock?.status ?? 'Review'}
                    onChange={(e) =>
                      handleUpsertLock(scene.id, {
                        status: e.target.value as ContinuityLock['status'],
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#080E1B] border border-white/15 text-xs font-medium text-[#F4F1EA]"
                  >
                    <option value="Verified">Verified</option>
                    <option value="Review">Review</option>
                    <option value="Conflict">Conflict</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
                  <div>
                    <label className="block text-xs text-[#A7B4C9] mb-1">Color Temp (Kelvin)</label>
                    <input
                      type="text"
                      value={lock?.lightingKelvin ?? ''}
                      onChange={(e) => handleUpsertLock(scene.id, { lightingKelvin: e.target.value })}
                      placeholder="e.g. 2800K Warm Key"
                      className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A7B4C9] mb-1">Weather / Atmosphere State</label>
                    <input
                      type="text"
                      value={lock?.weatherState ?? ''}
                      onChange={(e) => handleUpsertLock(scene.id, { weatherState: e.target.value })}
                      placeholder="e.g. Light Rain"
                      className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                    />
                  </div>
                  <div className="sm:col-span-2 flex flex-wrap items-center gap-4 py-2">
                    <label className="inline-flex items-center gap-2 text-xs text-[#F4F1EA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lock?.wardrobeVerified ?? false}
                        onChange={(e) =>
                          handleUpsertLock(scene.id, { wardrobeVerified: e.target.checked })
                        }
                        className="accent-[#D4AF37]"
                      />
                      <span>Wardrobe Locked</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-[#F4F1EA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lock?.propsVerified ?? false}
                        onChange={(e) =>
                          handleUpsertLock(scene.id, { propsVerified: e.target.checked })
                        }
                        className="accent-[#D4AF37]"
                      />
                      <span>Props Verified</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-[#A7B4C9] mb-1">Supervisor Continuity Note</label>
                  <input
                    type="text"
                    value={lock?.supervisorNote ?? ''}
                    onChange={(e) => handleUpsertLock(scene.id, { supervisorNote: e.target.value })}
                    placeholder="Record exact hand positions, prop placement, or rain continuity rules..."
                    className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
