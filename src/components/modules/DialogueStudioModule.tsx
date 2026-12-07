import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { DialogueLine, FilmProject } from '../../types/studio';

interface DialogueStudioModuleProps {
  project: FilmProject;
  onUpdateProject: (updated: FilmProject) => void;
}

export const DialogueStudioModule: React.FC<DialogueStudioModuleProps> = ({
  project,
  onUpdateProject,
}) => {
  const [sceneFilter, setSceneFilter] = useState<string>(project.scenes[0]?.id ?? 'all');
  const [newCharId, setNewCharId] = useState(project.characters[0]?.id ?? '');
  const [newParenthetical, setNewParenthetical] = useState('');
  const [newLine, setNewLine] = useState('');
  const [newSubtext, setNewSubtext] = useState('');
  const [newVoiceDir, setNewVoiceDir] = useState('Measured cinematic delivery');
  const [newPause, setNewPause] = useState(1.0);

  const visibleLines =
    sceneFilter === 'all'
      ? project.dialogue
      : project.dialogue.filter((d) => d.sceneId === sceneFilter);

  const totalWords = visibleLines.reduce(
    (sum, d) => sum + d.line.trim().split(/\s+/).filter(Boolean).length,
    0
  );
  const estDialogueSec = Math.round(
    (totalWords / 135) * 60 + visibleLines.reduce((sum, d) => sum + d.pauseAfterSec, 0)
  );

  const handleAddLine = (e: React.FormEvent) => {
    e.preventDefault();
    const targetSceneId = sceneFilter === 'all' ? project.scenes[0]?.id : sceneFilter;
    const targetCharId = newCharId || project.characters[0]?.id;
    if (!targetSceneId || !targetCharId || !newLine.trim()) return;

    const lineObj: DialogueLine = {
      id: `dlg-${Date.now()}`,
      sceneId: targetSceneId,
      characterId: targetCharId,
      parenthetical: newParenthetical.trim(),
      line: newLine.trim(),
      subtext: newSubtext.trim() || 'Subtext pending.',
      pauseAfterSec: Number(newPause) || 0.8,
      voiceDirection: newVoiceDir.trim(),
    };

    onUpdateProject({
      ...project,
      dialogue: [...project.dialogue, lineObj],
    });
    setNewParenthetical('');
    setNewLine('');
    setNewSubtext('');
  };

  const handleUpdateLine = (id: string, field: keyof DialogueLine, value: string | number) => {
    onUpdateProject({
      ...project,
      dialogue: project.dialogue.map((d) => (d.id === id ? { ...d, [field]: value } : d)),
    });
  };

  const handleDeleteLine = (id: string) => {
    onUpdateProject({
      ...project,
      dialogue: project.dialogue.filter((d) => d.id !== id),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#E8C96D]">
            Dialogue Studio & Screenplay Rhythm
          </h2>
          <p className="text-xs text-[#A7B4C9] mt-0.5">
            Draft formatted screenplay exchanges, subtext intentions, beat pauses, and vocal direction.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-[#A7B4C9]">
          <span>{visibleLines.length} lines</span>
          <span aria-hidden="true">·</span>
          <span>{totalWords} words</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#E8C96D]">~{estDialogueSec}s read pace</span>
        </div>
      </div>

      {/* Scene Filter */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSceneFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
            sceneFilter === 'all'
              ? 'bg-[#142038] text-[#E8C96D] border border-[#D4AF37]/40'
              : 'bg-[#0B1324] text-[#A7B4C9] border border-white/10'
          }`}
        >
          All Scenes
        </button>
        {project.scenes.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSceneFilter(s.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              sceneFilter === s.id
                ? 'bg-[#142038] text-[#E8C96D] border border-[#D4AF37]/40'
                : 'bg-[#0B1324] text-[#A7B4C9] border border-white/10'
            }`}
          >
            Scene {s.sceneNumber}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Screenplay Formatting View & Inline Editor */}
        <div className="xl:col-span-8 space-y-4">
          {visibleLines.length === 0 ? (
            <div className="p-10 rounded-xl bg-[#0B1324] border border-white/10 text-center text-xs text-[#A7B4C9]">
              No dialogue lines scripted for this scene yet. Add a line using the composer panel.
            </div>
          ) : (
            visibleLines.map((item) => {
              const speaker = project.characters.find((c) => c.id === item.characterId);
              const scene = project.scenes.find((s) => s.id === item.sceneId);
              return (
                <div
                  key={item.id}
                  className="p-6 rounded-xl bg-[#0B1324] border border-white/10 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#6F7E97]">
                    <span>
                      Scene {scene?.sceneNumber ?? '—'} · Pause {item.pauseAfterSec}s · {item.voiceDirection}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteLine(item.id)}
                      className="p-1 text-[#6F7E97] hover:text-red-400 cursor-pointer"
                      aria-label="Delete dialogue line"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Screenplay Formatted Block */}
                  <div className="max-w-xl mx-auto py-2 space-y-1.5 font-mono">
                    <div className="text-center text-xs font-semibold tracking-wider text-[#E8C96D] uppercase">
                      {speaker?.name ?? 'UNASSIGNED CHARACTER'}
                    </div>
                    {item.parenthetical && (
                      <div className="text-center text-xs text-[#A7B4C9] italic">{item.parenthetical}</div>
                    )}
                    <textarea
                      rows={2}
                      value={item.line}
                      onChange={(e) => handleUpdateLine(item.id, 'line', e.target.value)}
                      className="w-full text-center bg-[#080E1B]/70 border border-white/8 focus:border-[#D4AF37]/50 focus:outline-none rounded-lg p-2.5 text-sm text-[#F4F1EA] leading-relaxed"
                    />
                  </div>

                  <div className="pt-2 border-t border-white/8 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex-1 min-w-[200px]">
                      <span className="text-[#6F7E97]">Subtext: </span>
                      <span className="text-[#A7B4C9]">{item.subtext}</span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Add Dialogue Composer */}
        <div className="xl:col-span-4">
          <form
            onSubmit={handleAddLine}
            className="p-5 rounded-xl bg-[#0B1324] border border-white/10 space-y-4 sticky top-24"
          >
            <h3 className="text-sm font-semibold text-[#E8C96D]">Script Dialogue Line</h3>

            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Character</label>
              <select
                value={newCharId}
                onChange={(e) => setNewCharId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              >
                {project.characters.length === 0 ? (
                  <option value="">No characters in Bible</option>
                ) : (
                  project.characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Parenthetical Cue</label>
              <input
                type="text"
                value={newParenthetical}
                onChange={(e) => setNewParenthetical(e.target.value)}
                placeholder="(quietly, holding the dossier)"
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Spoken Line</label>
              <textarea
                rows={3}
                required
                value={newLine}
                onChange={(e) => setNewLine(e.target.value)}
                placeholder="Write screenplay dialogue..."
                className="w-full p-2.5 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Subtext & Motivation</label>
              <input
                type="text"
                value={newSubtext}
                onChange={(e) => setNewSubtext(e.target.value)}
                placeholder="Hidden intention beneath the words..."
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#A7B4C9] mb-1">Voice Direction</label>
                <input
                  type="text"
                  value={newVoiceDir}
                  onChange={(e) => setNewVoiceDir(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A7B4C9] mb-1">Beat Pause (sec)</label>
                <input
                  type="number"
                  step={0.2}
                  min={0}
                  max={10}
                  value={newPause}
                  onChange={(e) => setNewPause(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] tabular-nums"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={project.characters.length === 0 || project.scenes.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Append Line to Script</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
