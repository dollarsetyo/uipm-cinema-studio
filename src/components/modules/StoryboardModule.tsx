import React, { useState } from 'react';
import { Plus, Trash2, Download, Camera } from 'lucide-react';
import { FilmProject, StoryboardShot } from '../../types/studio';

interface StoryboardModuleProps {
  project: FilmProject;
  onUpdateProject: (updated: FilmProject) => void;
}

export const StoryboardModule: React.FC<StoryboardModuleProps> = ({
  project,
  onUpdateProject,
}) => {
  const [sceneFilter, setSceneFilter] = useState<string>('all');
  const [showAddForm, setShowAddForm] = useState(false);

  const [newSceneId, setNewSceneId] = useState(project.scenes[0]?.id ?? '');
  const [shotCode, setShotCode] = useState('');
  const [shotSize, setShotSize] = useState<StoryboardShot['shotSize']>('MS');
  const [cameraAngle, setCameraAngle] = useState<StoryboardShot['cameraAngle']>('Eye Level');
  const [lensMm, setLensMm] = useState('50mm');
  const [durationSec, setDurationSec] = useState(8);
  const [compositionSubject, setCompositionSubject] = useState('');
  const [cameraVector, setCameraVector] = useState('Slow Dolly Push-In');
  const [framingNotes, setFramingNotes] = useState('');

  const visibleShots =
    sceneFilter === 'all'
      ? project.storyboards
      : project.storyboards.filter((s) => s.sceneId === sceneFilter);

  const handleAddShot = (e: React.FormEvent) => {
    e.preventDefault();
    const targetSceneId = newSceneId || project.scenes[0]?.id;
    if (!targetSceneId) return;

    const scene = project.scenes.find((s) => s.id === targetSceneId);
    const existingCount = project.storyboards.filter((s) => s.sceneId === targetSceneId).length;
    const autoCode =
      shotCode.trim() || `${scene?.sceneNumber ?? '01'}${String.fromCharCode(65 + existingCount)}`;

    const shot: StoryboardShot = {
      id: `sb-${Date.now()}`,
      sceneId: targetSceneId,
      shotCode: autoCode,
      shotSize,
      cameraAngle,
      lensMm: lensMm.trim() || '50mm',
      durationSec: Number(durationSec) || 6,
      compositionSubject: compositionSubject.trim() || 'Principal subject centered along architectural rule-of-thirds.',
      cameraVector: cameraVector.trim() || 'Static tripod lock',
      framingNotes: framingNotes.trim() || 'Maintain warm practical highlight vs deep navy shadow contrast.',
    };

    onUpdateProject({
      ...project,
      storyboards: [...project.storyboards, shot],
    });
    setShotCode('');
    setCompositionSubject('');
    setFramingNotes('');
    setShowAddForm(false);
  };

  const handleDeleteShot = (shotId: string) => {
    onUpdateProject({
      ...project,
      storyboards: project.storyboards.filter((s) => s.id !== shotId),
    });
  };

  const handleExportShotList = () => {
    const blob = new Blob([JSON.stringify(project.storyboards, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.title.toLowerCase().replace(/\s+/g, '-')}-shot-list.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#E8C96D]">
            Storyboard Generator & Shot Composition
          </h2>
          <p className="text-xs text-[#A7B4C9] mt-0.5">
            Define shot framing, focal lengths, and optical vectors. Storyboard frames automatically bind to AI Video Prompt generation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportShotList}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-white/15 hover:border-[#D4AF37]/40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Shot List</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showAddForm ? 'Close Shot Form' : 'Add Storyboard Shot'}</span>
          </button>
        </div>
      </div>

      {/* Scene Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSceneFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            sceneFilter === 'all'
              ? 'bg-[#142038] text-[#E8C96D] border border-[#D4AF37]/40'
              : 'bg-[#0B1324] text-[#A7B4C9] border border-white/10 hover:text-[#F4F1EA]'
          }`}
        >
          All Scenes ({project.storyboards.length})
        </button>
        {project.scenes.map((scene) => (
          <button
            key={scene.id}
            type="button"
            onClick={() => setSceneFilter(scene.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              sceneFilter === scene.id
                ? 'bg-[#142038] text-[#E8C96D] border border-[#D4AF37]/40'
                : 'bg-[#0B1324] text-[#A7B4C9] border border-white/10 hover:text-[#F4F1EA]'
            }`}
          >
            Scene {scene.sceneNumber}
          </button>
        ))}
      </div>

      {/* Add Shot Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddShot}
          className="p-5 rounded-xl bg-[#0B1324] border border-[#D4AF37]/30 space-y-4"
        >
          <h3 className="text-sm font-semibold text-[#E8C96D]">Compose Storyboard Frame</h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Scene</label>
              <select
                value={newSceneId}
                onChange={(e) => setNewSceneId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              >
                {project.scenes.map((s) => (
                  <option key={s.id} value={s.id}>
                    Scene {s.sceneNumber}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Shot Code</label>
              <input
                type="text"
                value={shotCode}
                onChange={(e) => setShotCode(e.target.value)}
                placeholder="Auto (e.g. 02B)"
                className="w-full px-2.5 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Shot Size</label>
              <select
                value={shotSize}
                onChange={(e) => setShotSize(e.target.value as StoryboardShot['shotSize'])}
                className="w-full px-2.5 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              >
                <option value="EWS">EWS (Extreme Wide)</option>
                <option value="WS">WS (Wide Shot)</option>
                <option value="MS">MS (Medium Shot)</option>
                <option value="MCU">MCU (Medium Close)</option>
                <option value="CU">CU (Close-Up)</option>
                <option value="ECU">ECU (Extreme Close)</option>
                <option value="OTS">OTS (Over Shoulder)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Camera Angle</label>
              <select
                value={cameraAngle}
                onChange={(e) => setCameraAngle(e.target.value as StoryboardShot['cameraAngle'])}
                className="w-full px-2.5 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              >
                <option value="Eye Level">Eye Level</option>
                <option value="Low Angle">Low Angle</option>
                <option value="High Angle">High Angle</option>
                <option value="Dutch 8°">Dutch 8°</option>
                <option value="Overhead">Overhead</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Lens / Sec</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={lensMm}
                  onChange={(e) => setLensMm(e.target.value)}
                  className="w-1/2 px-2 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                />
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value))}
                  className="w-1/2 px-2 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Visual Composition & Subject</label>
              <input
                type="text"
                required
                value={compositionSubject}
                onChange={(e) => setCompositionSubject(e.target.value)}
                placeholder="Describe foreground, midground, and subject framing..."
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Camera Vector & Framing Notes</label>
              <input
                type="text"
                value={cameraVector}
                onChange={(e) => setCameraVector(e.target.value)}
                placeholder="e.g., 12cm dolly track right"
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 text-xs text-[#A7B4C9] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#D4AF37] text-[#060911] cursor-pointer"
            >
              Add Shot Frame
            </button>
          </div>
        </form>
      )}

      {/* Storyboard Cards Grid */}
      {visibleShots.length === 0 ? (
        <div className="p-10 rounded-xl bg-[#0B1324] border border-white/10 text-center text-xs text-[#A7B4C9]">
          No storyboard frames in this filter. Click "Add Storyboard Shot" to draft a composition frame.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {visibleShots.map((shot) => {
            const parentScene = project.scenes.find((s) => s.id === shot.sceneId);
            return (
              <article
                key={shot.id}
                className="rounded-xl bg-[#0B1324] border border-white/10 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {/* 16:9 Anamorphic Frame Slot (Image Plate or Precision Optical Schematic) */}
                  <div className="relative aspect-video bg-[#060911] border-b border-white/10 overflow-hidden">
                    {shot.imageUrl ? (
                      <img
                        src={shot.imageUrl}
                        alt={`Shot ${shot.shotCode}: ${shot.compositionSubject}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full relative flex flex-col items-center justify-center p-4 bg-gradient-to-br from-[#0A1120] via-[#060911] to-[#0F182B]">
                        {/* Rule-of-thirds optical viewfinder schematic */}
                        <svg
                          viewBox="0 0 320 180"
                          className="absolute inset-0 w-full h-full opacity-45 pointer-events-none"
                          aria-hidden="true"
                        >
                          <line x1="106" y1="0" x2="106" y2="180" stroke="#D4AF37" strokeWidth="0.6" strokeDasharray="3 3" />
                          <line x1="213" y1="0" x2="213" y2="180" stroke="#D4AF37" strokeWidth="0.6" strokeDasharray="3 3" />
                          <line x1="0" y1="60" x2="320" y2="60" stroke="#D4AF37" strokeWidth="0.6" strokeDasharray="3 3" />
                          <line x1="0" y1="120" x2="320" y2="120" stroke="#D4AF37" strokeWidth="0.6" strokeDasharray="3 3" />
                          <rect x="20" y="16" width="280" height="148" fill="none" stroke="#E8C96D" strokeWidth="0.8" strokeOpacity="0.5" />
                          <circle cx="160" cy="90" r="24" fill="none" stroke="#D4AF37" strokeWidth="0.8" />
                        </svg>
                        <Camera className="w-6 h-6 text-[#D4AF37] mb-1.5 relative z-10" />
                        <div className="relative z-10 font-mono text-xs font-semibold text-[#E8C96D]">
                          Optical Schematic · {shot.shotSize} · {shot.lensMm}
                        </div>
                        <div className="relative z-10 text-[11px] text-[#A7B4C9] mt-0.5 text-center max-w-[240px] truncate">
                          {shot.cameraVector}
                        </div>
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />
                    <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[11px] font-mono text-[#F4F1EA]">
                      <span>
                        SHOT {shot.shotCode} · {shot.shotSize}
                      </span>
                      <span className="tabular-nums">{shot.durationSec}s</span>
                    </div>
                  </div>

                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#A7B4C9]">
                      <span className="font-mono text-[#E8C96D]">
                        Scene {parentScene?.sceneNumber ?? '—'} · {shot.lensMm} · {shot.cameraAngle}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteShot(shot.id)}
                        className="p-1 text-[#6F7E97] hover:text-red-400 cursor-pointer"
                        aria-label={`Delete shot ${shot.shotCode}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <p className="text-xs font-medium text-[#F4F1EA] leading-relaxed">
                      {shot.compositionSubject}
                    </p>
                    <div className="text-[11px] text-[#A7B4C9]">
                      <span className="text-[#6F7E97]">Camera Motion:</span> {shot.cameraVector}
                    </div>
                    {shot.framingNotes && (
                      <div className="text-[11px] text-[#6F7E97] leading-relaxed">{shot.framingNotes}</div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
