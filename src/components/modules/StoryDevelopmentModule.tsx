import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { FilmProject, StoryBeat } from '../../types/studio';

interface StoryDevelopmentModuleProps {
  project: FilmProject;
  onUpdateProject: (updated: FilmProject) => void;
}

export const StoryDevelopmentModule: React.FC<StoryDevelopmentModuleProps> = ({
  project,
  onUpdateProject,
}) => {
  const [actFilter, setActFilter] = useState<'All' | 'Act I' | 'Act II' | 'Act III'>('All');
  const [newBeatTitle, setNewBeatTitle] = useState('');
  const [newBeatAct, setNewBeatAct] = useState<'Act I' | 'Act II' | 'Act III'>('Act II');
  const [newBeatType, setNewBeatType] = useState('Turning Point');
  const [newBeatSummary, setNewBeatSummary] = useState('');
  const [newBeatTone, setNewBeatTone] = useState('Measured Tension');
  const [newBeatMinutes, setNewBeatMinutes] = useState(12);

  const totalBeatMinutes = project.storyBeats.reduce((sum, b) => sum + b.targetMinutes, 0) || 1;
  const actMinutes = (act: 'Act I' | 'Act II' | 'Act III') =>
    project.storyBeats.filter((b) => b.act === act).reduce((sum, b) => sum + b.targetMinutes, 0);

  const filteredBeats =
    actFilter === 'All' ? project.storyBeats : project.storyBeats.filter((b) => b.act === actFilter);

  const handleAddBeat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBeatTitle.trim()) return;
    const beat: StoryBeat = {
      id: `beat-${Date.now()}`,
      act: newBeatAct,
      title: newBeatTitle.trim(),
      beatType: newBeatType.trim() || 'Narrative Beat',
      summary: newBeatSummary.trim() || 'Beat summary pending.',
      emotionalTone: newBeatTone.trim() || 'Dramatic',
      targetMinutes: Number(newBeatMinutes) || 10,
      linkedSceneIds: [],
    };
    onUpdateProject({
      ...project,
      storyBeats: [...project.storyBeats, beat],
    });
    setNewBeatTitle('');
    setNewBeatSummary('');
  };

  const handleDeleteBeat = (beatId: string) => {
    onUpdateProject({
      ...project,
      storyBeats: project.storyBeats.filter((b) => b.id !== beatId),
    });
  };

  const handleUpdateBeatField = (beatId: string, field: keyof StoryBeat, value: string | number) => {
    onUpdateProject({
      ...project,
      storyBeats: project.storyBeats.map((b) => (b.id === beatId ? { ...b, [field]: value } : b)),
    });
  };

  return (
    <div className="space-y-8">
      {/* Core Narrative Premise & Thesis */}
      <section className="bg-[#0B1324] border border-white/10 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#E8C96D]">
              Narrative Premise & Directorial Thesis
            </h2>
            <p className="text-xs text-[#A7B4C9] mt-0.5">
              Changes save automatically and inform Scene Director & Prompt Compilation.
            </p>
          </div>
          <span className="text-xs font-mono text-[#A7B4C9] tabular-nums">
            Target Runtime: {project.targetRuntimeMin} min
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div>
            <label className="block text-xs font-medium text-[#A7B4C9] mb-1.5">Master Logline</label>
            <textarea
              rows={4}
              value={project.logline}
              onChange={(e) => onUpdateProject({ ...project, logline: e.target.value })}
              className="w-full p-3 rounded-lg bg-[#080E1B] border border-white/12 focus:border-[#D4AF37] focus:outline-none text-sm text-[#F4F1EA] leading-relaxed"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#A7B4C9] mb-1.5">Full Story Synopsis</label>
            <textarea
              rows={4}
              value={project.synopsis}
              onChange={(e) => onUpdateProject({ ...project, synopsis: e.target.value })}
              className="w-full p-3 rounded-lg bg-[#080E1B] border border-white/12 focus:border-[#D4AF37] focus:outline-none text-sm text-[#F4F1EA] leading-relaxed"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#A7B4C9] mb-1.5">Directorial & Visual Thesis</label>
            <textarea
              rows={4}
              value={project.directorialThesis}
              onChange={(e) => onUpdateProject({ ...project, directorialThesis: e.target.value })}
              className="w-full p-3 rounded-lg bg-[#080E1B] border border-white/12 focus:border-[#D4AF37] focus:outline-none text-sm text-[#F4F1EA] leading-relaxed"
            />
          </div>
        </div>
      </section>

      {/* Three-Act Pacing Balance Bar */}
      <section className="bg-[#0B1324] border border-white/10 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-[#F4F1EA]">Three-Act Structural Pacing</h3>
            <p className="text-xs text-[#A7B4C9] mt-0.5 tabular-nums">
              Allocated across {project.storyBeats.length} story beats ({totalBeatMinutes} minutes mapped)
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-[#A7B4C9]">
            <span>Act I: {actMinutes('Act I')}m</span>
            <span>Act II: {actMinutes('Act II')}m</span>
            <span>Act III: {actMinutes('Act III')}m</span>
          </div>
        </div>

        <div className="h-3 w-full rounded-full overflow-hidden bg-[#080E1B] flex border border-white/10">
          <div
            style={{ width: `${(actMinutes('Act I') / totalBeatMinutes) * 100}%` }}
            className="bg-[#1D3557] transition-all"
            title={`Act I: ${actMinutes('Act I')}m`}
          />
          <div
            style={{ width: `${(actMinutes('Act II') / totalBeatMinutes) * 100}%` }}
            className="bg-[#D4AF37] transition-all"
            title={`Act II: ${actMinutes('Act II')}m`}
          />
          <div
            style={{ width: `${(actMinutes('Act III') / totalBeatMinutes) * 100}%` }}
            className="bg-[#8A6D1C] transition-all"
            title={`Act III: ${actMinutes('Act III')}m`}
          />
        </div>
      </section>

      {/* Story Beat Sheet & Add Beat Form */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[#F4F1EA]">Narrative Beat Sheet</h3>
            <div className="flex items-center gap-1 p-1 bg-[#0B1324] border border-white/10 rounded-lg">
              {(['All', 'Act I', 'Act II', 'Act III'] as const).map((act) => (
                <button
                  key={act}
                  type="button"
                  onClick={() => setActFilter(act)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    actFilter === act
                      ? 'bg-[#142038] text-[#E8C96D]'
                      : 'text-[#A7B4C9] hover:text-[#F4F1EA]'
                  }`}
                >
                  {act}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {filteredBeats.length === 0 ? (
              <div className="p-8 rounded-xl bg-[#0B1324] border border-white/10 text-center text-xs text-[#A7B4C9]">
                No story beats recorded for {actFilter}. Add a beat using the panel on the right.
              </div>
            ) : (
              filteredBeats.map((beat, idx) => (
                <div
                  key={beat.id}
                  className="p-5 rounded-xl bg-[#0B1324] border border-white/10 hover:border-[#D4AF37]/30 transition-colors space-y-3"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#A7B4C9]">
                        <span className="font-mono text-[#E8C96D] font-semibold">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#F4F1EA] font-medium">{beat.act}</span>
                        <span aria-hidden="true">·</span>
                        <span>{beat.beatType}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{beat.targetMinutes}m</span>
                      </div>
                      <input
                        type="text"
                        value={beat.title}
                        onChange={(e) => handleUpdateBeatField(beat.id, 'title', e.target.value)}
                        className="w-full bg-transparent text-base font-semibold text-[#F4F1EA] focus:outline-none focus:text-[#E8C96D]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteBeat(beat.id)}
                      className="p-1.5 text-[#6F7E97] hover:text-red-400 rounded-md cursor-pointer"
                      aria-label={`Delete beat ${beat.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <textarea
                    rows={2}
                    value={beat.summary}
                    onChange={(e) => handleUpdateBeatField(beat.id, 'summary', e.target.value)}
                    className="w-full p-2.5 rounded-lg bg-[#080E1B] border border-white/8 focus:border-[#D4AF37]/50 focus:outline-none text-xs text-[#A7B4C9] leading-relaxed"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#6F7E97]">
                    <span>Emotional Tone: {beat.emotionalTone}</span>
                    <span className="font-mono">
                      Linked Scenes: {beat.linkedSceneIds.length > 0 ? beat.linkedSceneIds.length : 'Unassigned'}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Add New Story Beat Panel */}
        <div className="xl:col-span-4">
          <form
            onSubmit={handleAddBeat}
            className="p-5 rounded-xl bg-[#0B1324] border border-white/10 space-y-4 sticky top-24"
          >
            <h3 className="text-sm font-semibold text-[#E8C96D]">Add Narrative Beat</h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#A7B4C9] mb-1">Act</label>
                <select
                  value={newBeatAct}
                  onChange={(e) => setNewBeatAct(e.target.value as 'Act I' | 'Act II' | 'Act III')}
                  className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                >
                  <option value="Act I">Act I</option>
                  <option value="Act II">Act II</option>
                  <option value="Act III">Act III</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#A7B4C9] mb-1">Duration (min)</label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={newBeatMinutes}
                  onChange={(e) => setNewBeatMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Beat Title</label>
              <input
                type="text"
                required
                value={newBeatTitle}
                onChange={(e) => setNewBeatTitle(e.target.value)}
                placeholder="e.g., Vault Decryption Betrayal"
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#A7B4C9] mb-1">Beat Classification</label>
                <input
                  type="text"
                  value={newBeatType}
                  onChange={(e) => setNewBeatType(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A7B4C9] mb-1">Emotional Tone</label>
                <input
                  type="text"
                  value={newBeatTone}
                  onChange={(e) => setNewBeatTone(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Beat Action Summary</label>
              <textarea
                rows={3}
                value={newBeatSummary}
                onChange={(e) => setNewBeatSummary(e.target.value)}
                placeholder="Describe dramatic shift and stakes..."
                className="w-full p-2.5 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Beat to Story Bible</span>
            </button>
          </form>
        </div>
      </section>
    </div>
  );
};
