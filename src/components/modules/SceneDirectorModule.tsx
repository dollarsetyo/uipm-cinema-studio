import React, { useEffect, useState } from 'react';
import { Lock, Plus, ShieldCheck, Trash2, Unlock } from 'lucide-react';
import { FilmProject, SceneSpec } from '../../types/studio';
import {
  SOVEREIGN_ACCORD_CHARACTER_IDS,
  isCosmiconProject,
  resolveCharacterLockState,
} from '../../utils/continuityEngine';

interface SceneDirectorModuleProps {
  project: FilmProject;
  onUpdateProject: (updated: FilmProject) => void;
}

export const SceneDirectorModule: React.FC<SceneDirectorModuleProps> = ({
  project,
  onUpdateProject,
}) => {
  const [selectedSceneId, setSelectedSceneId] = useState<string>(project.scenes[0]?.id ?? '');

  useEffect(() => {
    if (!project.scenes.some((s) => s.id === selectedSceneId)) {
      setSelectedSceneId(project.scenes[0]?.id ?? '');
    }
  }, [project.id, project.scenes, selectedSceneId]);

  const selectedScene = project.scenes.find((s) => s.id === selectedSceneId) ?? project.scenes[0];
  const isCosmicon = isCosmiconProject(project);
  const selectableCharacters = isCosmicon
    ? project.characters.filter((c) => !SOVEREIGN_ACCORD_CHARACTER_IDS.has(c.id))
    : project.characters;
  const lockedSelectableCharacters = selectableCharacters.filter(
    (c) => resolveCharacterLockState(c).isLocked
  );
  const lockedSelectableIds = new Set(lockedSelectableCharacters.map((c) => c.id));

  const handleAddScene = () => {
    const nextNum = String(project.scenes.length + 1).padStart(2, '0');
    const newScene: SceneSpec = {
      id: `sc-${Date.now()}`,
      sceneNumber: nextNum,
      slugline: `INT. NEW STUDIO SET ${nextNum} - NIGHT`,
      intExt: 'INT.',
      location: 'Soundstage / Architectural Set',
      timeOfDay: 'NIGHT',
      synopsis: 'Describe dramatic objective, blocking, and camera revelation.',
      cameraBody: 'ARRI Alexa 65',
      lensMm: '50mm Master Anamorphic',
      cameraMovement: 'Slow Dolly Push-In',
      lightingKey: 'Warm Tungsten Key + Midnight Navy Fill',
      colorLut: 'UIPM Sovereign Gold',
      atmosphere: 'Clean Air',
      durationSec: 20,
      transitionOut: 'Cut',
      characterIds: [],
      propsRequired: [],
    };
    onUpdateProject({
      ...project,
      scenes: [...project.scenes, newScene],
    });
    setSelectedSceneId(newScene.id);
  };

  const handleUpdateScene = (field: keyof SceneSpec, value: unknown) => {
    if (!selectedScene) return;
    onUpdateProject({
      ...project,
      scenes: project.scenes.map((s) => (s.id === selectedScene.id ? { ...s, [field]: value } : s)),
    });
  };

  const toggleCharacterInScene = (charId: string) => {
    if (!selectedScene) return;
    const exists = selectedScene.characterIds.includes(charId);
    if (!exists && !lockedSelectableIds.has(charId)) {
      return;
    }
    const updatedIds = exists
      ? selectedScene.characterIds.filter((id) => id !== charId)
      : [...selectedScene.characterIds, charId];
    handleUpdateScene('characterIds', updatedIds);
  };

  const handleSelectAllLockedInScene = () => {
    if (!selectedScene) return;
    handleUpdateScene(
      'characterIds',
      lockedSelectableCharacters.map((c) => c.id)
    );
  };

  const handleClearSceneCast = () => {
    if (!selectedScene) return;
    handleUpdateScene('characterIds', []);
  };

  const handleDeleteScene = (sceneId: string) => {
    const remaining = project.scenes.filter((s) => s.id !== sceneId);
    onUpdateProject({
      ...project,
      scenes: remaining,
    });
    if (selectedSceneId === sceneId) {
      setSelectedSceneId(remaining[0]?.id ?? '');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#E8C96D]">
            Scene Director & Optical Package
          </h2>
          <p className="text-xs text-[#A7B4C9] mt-0.5">
            Configure sluglines, camera bodies, anamorphic focal lengths, lighting keys, and cast assignments.
          </p>
        </div>
        <button
          type="button"
          onClick={handleAddScene}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Scene</span>
        </button>
      </div>

      {project.scenes.length === 0 ? (
        <div className="p-10 rounded-xl bg-[#0B1324] border border-white/10 text-center space-y-3">
          <p className="text-sm text-[#A7B4C9]">No scenes in this production slate yet.</p>
          <button
            type="button"
            onClick={handleAddScene}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-[#D4AF37] cursor-pointer"
          >
            Create Scene 01
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Scene Selector List */}
          <div className="lg:col-span-4 space-y-2.5">
            {project.scenes.map((scene) => {
              const active = selectedScene?.id === scene.id;
              const assignedLockedCount = scene.characterIds.filter((cid) =>
                lockedSelectableIds.has(cid)
              ).length;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => setSelectedSceneId(scene.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#142038] border-[#D4AF37]/50'
                      : 'bg-[#0B1324] border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#E8C96D] tabular-nums">
                      Scene {scene.sceneNumber}
                    </span>
                    <span className="font-mono tabular-nums text-[#6F7E97]">
                      {assignedLockedCount} cast · {scene.durationSec}s
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-semibold text-[#F4F1EA] leading-snug">{scene.slugline}</div>
                  <div className="mt-1 text-[11px] text-[#A7B4C9] truncate">
                    {scene.lensMm} · {scene.cameraMovement}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Director's Scene Inspector */}
          {selectedScene && (
            <div className="lg:col-span-8 bg-[#0B1324] border border-white/10 rounded-xl p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 border-b border-white/8 pb-4">
                <div className="flex-1 space-y-1">
                  <div className="text-xs font-mono text-[#E8C96D]">
                    Scene {selectedScene.sceneNumber} · {selectedScene.intExt} · {selectedScene.timeOfDay}
                  </div>
                  <input
                    type="text"
                    value={selectedScene.slugline}
                    onChange={(e) => handleUpdateScene('slugline', e.target.value)}
                    className="w-full bg-transparent font-display text-lg font-bold text-[#F4F1EA] focus:outline-none focus:text-[#E8C96D]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteScene(selectedScene.id)}
                  className="p-2 text-[#6F7E97] hover:text-red-400 rounded-lg cursor-pointer"
                  aria-label={`Delete Scene ${selectedScene.sceneNumber}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Location & Timing */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs text-[#A7B4C9] mb-1">INT / EXT</label>
                  <select
                    value={selectedScene.intExt}
                    onChange={(e) => handleUpdateScene('intExt', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                  >
                    <option value="INT.">INT.</option>
                    <option value="EXT.">EXT.</option>
                    <option value="INT./EXT.">INT./EXT.</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-[#A7B4C9] mb-1">Set / Location</label>
                  <input
                    type="text"
                    value={selectedScene.location}
                    onChange={(e) => handleUpdateScene('location', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B4C9] mb-1">Time of Day</label>
                  <select
                    value={selectedScene.timeOfDay}
                    onChange={(e) => handleUpdateScene('timeOfDay', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                  >
                    <option value="DAWN">DAWN</option>
                    <option value="DAY">DAY</option>
                    <option value="BLUE HOUR">BLUE HOUR</option>
                    <option value="DUSK">DUSK</option>
                    <option value="NIGHT">NIGHT</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#A7B4C9] mb-1">Scene Dramatic Action & Blocking</label>
                <textarea
                  rows={3}
                  value={selectedScene.synopsis}
                  onChange={(e) => handleUpdateScene('synopsis', e.target.value)}
                  className="w-full p-3 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] leading-relaxed"
                />
              </div>

              {/* Camera & Lighting Specification */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-[#A7B4C9] mb-1">Camera System</label>
                  <input
                    type="text"
                    value={selectedScene.cameraBody}
                    onChange={(e) => handleUpdateScene('cameraBody', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B4C9] mb-1">Lens & Focal Length</label>
                  <input
                    type="text"
                    value={selectedScene.lensMm}
                    onChange={(e) => handleUpdateScene('lensMm', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B4C9] mb-1">Camera Movement</label>
                  <input
                    type="text"
                    value={selectedScene.cameraMovement}
                    onChange={(e) => handleUpdateScene('cameraMovement', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-[#A7B4C9] mb-1">Lighting Key</label>
                  <input
                    type="text"
                    value={selectedScene.lightingKey}
                    onChange={(e) => handleUpdateScene('lightingKey', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B4C9] mb-1">Color LUT</label>
                  <input
                    type="text"
                    value={selectedScene.colorLut}
                    onChange={(e) => handleUpdateScene('colorLut', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A7B4C9] mb-1">Duration (sec) & Transition</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={1}
                      max={600}
                      value={selectedScene.durationSec}
                      onChange={(e) => handleUpdateScene('durationSec', Number(e.target.value))}
                      className="w-20 px-2.5 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] tabular-nums"
                    />
                    <select
                      value={selectedScene.transitionOut}
                      onChange={(e) => handleUpdateScene('transitionOut', e.target.value)}
                      className="flex-1 px-2.5 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                    >
                      <option value="Cut">Cut</option>
                      <option value="Dissolve 24f">Dissolve 24f</option>
                      <option value="L-Cut">L-Cut</option>
                      <option value="Smash Cut">Smash Cut</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Cast Assignment & Automatic Continuity Injection */}
              <div className="pt-2 border-t border-white/8 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-xs font-medium text-[#A7B4C9]">
                      Cast Present in Scene {selectedScene.sceneNumber}
                    </div>
                    <span className="text-[10px] font-mono text-[#E8C96D] tabular-nums">
                      ({selectedScene.characterIds.filter((cid) => lockedSelectableIds.has(cid)).length} /{' '}
                      {lockedSelectableCharacters.length} locked selected)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {lockedSelectableCharacters.length > 0 && (
                      <div className="inline-flex items-center gap-2 text-[10px] font-mono">
                        <button
                          type="button"
                          onClick={handleSelectAllLockedInScene}
                          className="text-[#E8C96D] hover:underline cursor-pointer"
                        >
                          Select All Locked
                        </button>
                        <span className="text-[#6F7E97]" aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={handleClearSceneCast}
                          className="text-[#A7B4C9] hover:text-[#F4F1EA] hover:underline cursor-pointer"
                        >
                          Clear Cast
                        </button>
                      </div>
                    )}
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-300">
                      <ShieldCheck className="w-3 h-3" />
                      <span>Auto-injects selected locked profiles &amp; portraits into AIport requests</span>
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selectableCharacters.length === 0 ? (
                    <span className="text-xs text-[#6F7E97]">Add characters in Character Bible to assign cast.</span>
                  ) : (
                    selectableCharacters.map((char) => {
                      const assigned = selectedScene.characterIds.includes(char.id);
                      const isLocked = resolveCharacterLockState(char).isLocked;
                      return (
                        <button
                          key={char.id}
                          type="button"
                          disabled={!isLocked && !assigned}
                          title={
                            !isLocked
                              ? 'Lock character continuity in Character Bible before assigning to a scene.'
                              : assigned
                              ? `Remove ${char.name} from Scene ${selectedScene.sceneNumber}`
                              : `Assign locked ${char.name} to Scene ${selectedScene.sceneNumber}`
                          }
                          onClick={() => toggleCharacterInScene(char.id)}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            !isLocked && !assigned
                              ? 'bg-[#060911] border-white/5 text-[#6F7E97] opacity-60 cursor-not-allowed'
                              : assigned
                              ? 'bg-[#142038] border-[#D4AF37]/60 text-[#E8C96D] cursor-pointer'
                              : 'bg-[#080E1B] border-white/10 text-[#A7B4C9] hover:text-[#F4F1EA] cursor-pointer'
                          }`}
                        >
                          {char.portraitUrl && (
                            <img
                              src={char.portraitUrl}
                              alt={char.name}
                              referrerPolicy="no-referrer"
                              className="w-4 h-4 rounded-full object-cover border border-white/15"
                            />
                          )}
                          <span>{char.name}</span>
                          {isLocked ? (
                            <Lock className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Unlock className="w-3 h-3 text-amber-300" />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>

                {selectableCharacters.some(
                  (c) => selectedScene.characterIds.includes(c.id) && resolveCharacterLockState(c).isLocked
                ) && (
                  <div className="p-3 rounded-lg bg-[#080E1B] border border-white/10 space-y-2">
                    <div className="text-[11px] font-mono text-[#E8C96D]">
                      Injected Scene {selectedScene.sceneNumber} Continuity Profiles (Active Scene Cast Only)
                    </div>
                    <div className="space-y-1.5">
                      {selectableCharacters
                        .filter(
                          (c) =>
                            selectedScene.characterIds.includes(c.id) &&
                            resolveCharacterLockState(c).isLocked
                        )
                        .map((c) => {
                          const isLocked = resolveCharacterLockState(c).isLocked;
                          return (
                            <div
                              key={c.id}
                              className="flex items-start gap-2.5 text-[11px] text-[#A7B4C9] bg-[#060911] border border-white/8 rounded p-2"
                            >
                              {c.portraitUrl && (
                                <img
                                  src={c.portraitUrl}
                                  alt={c.name}
                                  referrerPolicy="no-referrer"
                                  className="w-8 h-8 rounded object-cover border border-white/15 shrink-0"
                                />
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-[#F4F1EA]">{c.name}</span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono border ${
                                      isLocked
                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                    }`}
                                  >
                                    {isLocked ? 'LOCKED' : 'UNLOCKED'}
                                  </span>
                                  <span className="text-[10px] font-mono text-emerald-300">
                                    {c.portraitUrl ? 'Portrait Ref Active' : 'Text Lock Active'}
                                  </span>
                                </div>
                                <div className="truncate">
                                  <span className="text-[#6F7E97]">Identity &amp; Hair: </span>
                                  {c.visualLockPrompt} · {c.hairAndMakeupLock}
                                </div>
                                <div className="truncate">
                                  <span className="text-[#6F7E97]">Wardrobe &amp; Voice: </span>
                                  {c.wardrobeLock} · {c.vocalCadence}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
