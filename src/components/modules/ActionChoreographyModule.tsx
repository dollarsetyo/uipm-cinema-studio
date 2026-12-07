import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ChoreographyBeat, FilmProject } from '../../types/studio';

interface ActionChoreographyModuleProps {
  project: FilmProject;
  onUpdateProject: (updated: FilmProject) => void;
}

export const ActionChoreographyModule: React.FC<ActionChoreographyModuleProps> = ({
  project,
  onUpdateProject,
}) => {
  const [sceneId, setSceneId] = useState<string>(project.scenes[0]?.id ?? '');
  const [selectedBeatId, setSelectedBeatId] = useState<string>(project.choreography[0]?.id ?? '');

  const [subject, setSubject] = useState('');
  const [physicalAction, setPhysicalAction] = useState('');
  const [cameraCounterMove, setCameraCounterMove] = useState('');
  const [intensity, setIntensity] = useState<ChoreographyBeat['intensity']>('Measured');
  const [timecodeStart, setTimecodeStart] = useState('00:00');
  const [timecodeEnd, setTimecodeEnd] = useState('00:08');

  const sceneBeats = project.choreography.filter((b) => b.sceneId === sceneId);
  const activeBeat = sceneBeats.find((b) => b.id === selectedBeatId) ?? sceneBeats[0];

  const handleAddBeat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sceneId || !subject.trim() || !physicalAction.trim()) return;

    const beat: ChoreographyBeat = {
      id: `chr-${Date.now()}`,
      sceneId,
      timecodeStart,
      timecodeEnd,
      subject: subject.trim(),
      physicalAction: physicalAction.trim(),
      cameraCounterMove: cameraCounterMove.trim() || 'Locked Steadicam follow',
      intensity,
      safetyAndVfxNote: 'Verify floor mark clearance.',
      stageOrigin: { x: 25 + (sceneBeats.length * 14) % 45, y: 65 },
      stageTarget: { x: 60 + (sceneBeats.length * 10) % 25, y: 35 },
    };

    onUpdateProject({
      ...project,
      choreography: [...project.choreography, beat],
    });
    setSelectedBeatId(beat.id);
    setSubject('');
    setPhysicalAction('');
    setCameraCounterMove('');
  };

  const handleDeleteBeat = (id: string) => {
    onUpdateProject({
      ...project,
      choreography: project.choreography.filter((b) => b.id !== id),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#E8C96D]">
            Action Choreography & Spatial Blocking
          </h2>
          <p className="text-xs text-[#A7B4C9] mt-0.5">
            Coordinate physical movement vectors, camera counter-moves, and stunt/VFX safety notes per scene.
          </p>
        </div>

        <select
          value={sceneId}
          onChange={(e) => setSceneId(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#0B1324] border border-[#D4AF37]/30 text-xs font-medium text-[#F4F1EA]"
        >
          {project.scenes.map((s) => (
            <option key={s.id} value={s.id}>
              Scene {s.sceneNumber} — {s.location}
            </option>
          ))}
        </select>
      </div>

      {/* Stage Blocking Floorplan + Add Beat Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Interactive Top-Down Blocking Diagram */}
        <div className="lg:col-span-7 bg-[#0B1324] border border-white/10 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#F4F1EA]">Overhead Soundstage Blocking Plot</span>
            <span className="font-mono text-[#A7B4C9]">
              {activeBeat ? `Active Vector: ${activeBeat.subject}` : 'Select a beat below'}
            </span>
          </div>

          <div className="relative rounded-lg bg-[#060911] border border-white/10 overflow-hidden aspect-[16/9]">
            <svg viewBox="0 0 400 225" className="w-full h-full">
              {/* Architectural Grid */}
              <defs>
                <pattern id="stageGrid" width="25" height="25" patternUnits="userSpaceOnUse">
                  <path d="M 25 0 L 0 0 0 25" fill="none" stroke="rgba(167,180,201,0.08)" strokeWidth="0.7" />
                </pattern>
                <marker id="goldArrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                  <path d="M0,0 L6,3 L0,6 Z" fill="#E8C96D" />
                </marker>
              </defs>
              <rect width="400" height="225" fill="url(#stageGrid)" />

              {/* Stage Perimeter */}
              <rect x="24" y="20" width="352" height="185" fill="none" stroke="rgba(212,175,55,0.22)" strokeWidth="1" />
              <text x="34" y="36" fill="#6F7E97" fontSize="9" fontFamily="JetBrains Mono">
                UPSTAGE / ARCHITECTURAL AXIS
              </text>
              <text x="34" y="196" fill="#6F7E97" fontSize="9" fontFamily="JetBrains Mono">
                CAMERA TRACKING RAIL
              </text>

              {/* Blocking Paths */}
              {sceneBeats.map((beat, i) => {
                const x1 = (beat.stageOrigin.x / 100) * 352 + 24;
                const y1 = (beat.stageOrigin.y / 100) * 185 + 20;
                const x2 = (beat.stageTarget.x / 100) * 352 + 24;
                const y2 = (beat.stageTarget.y / 100) * 185 + 20;
                const isSelected = activeBeat?.id === beat.id;
                return (
                  <g
                    key={beat.id}
                    onClick={() => setSelectedBeatId(beat.id)}
                    className="cursor-pointer"
                  >
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={isSelected ? '#E8C96D' : '#4C6488'}
                      strokeWidth={isSelected ? 2.2 : 1.2}
                      strokeDasharray={isSelected ? undefined : '4 3'}
                      markerEnd="url(#goldArrow)"
                    />
                    <circle cx={x1} cy={y1} r={isSelected ? 6 : 4.5} fill="#0F182B" stroke="#D4AF37" strokeWidth="1.5" />
                    <text
                      x={x1 + 9}
                      y={y1 + 3}
                      fill={isSelected ? '#E8C96D' : '#A7B4C9'}
                      fontSize="9"
                      fontFamily="JetBrains Mono"
                    >
                      B{i + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="text-[11px] text-[#6F7E97] flex flex-wrap items-center justify-between gap-2">
            <span>Click any trajectory node (B1, B2...) to inspect movement timing.</span>
            <span className="font-mono">{sceneBeats.length} movement beats plotted</span>
          </div>
        </div>

        {/* Add Choreography Beat Form */}
        <form
          onSubmit={handleAddBeat}
          className="lg:col-span-5 p-5 rounded-xl bg-[#0B1324] border border-white/10 space-y-3.5"
        >
          <h3 className="text-sm font-semibold text-[#E8C96D]">Add Movement Beat</h3>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Start TC</label>
              <input
                type="text"
                value={timecodeStart}
                onChange={(e) => setTimecodeStart(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs font-mono text-[#F4F1EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">End TC</label>
              <input
                type="text"
                value={timecodeEnd}
                onChange={(e) => setTimecodeEnd(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs font-mono text-[#F4F1EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Intensity</label>
              <select
                value={intensity}
                onChange={(e) => setIntensity(e.target.value as ChoreographyBeat['intensity'])}
                className="w-full px-2.5 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              >
                <option value="Subtle">Subtle</option>
                <option value="Measured">Measured</option>
                <option value="Dynamic">Dynamic</option>
                <option value="High-Kinetic">High-Kinetic</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#A7B4C9] mb-1">Subject / Unit</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Elena Vance & Diplomatic Guard"
              className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
            />
          </div>

          <div>
            <label className="block text-xs text-[#A7B4C9] mb-1">Physical Action Vector</label>
            <textarea
              rows={2}
              required
              value={physicalAction}
              onChange={(e) => setPhysicalAction(e.target.value)}
              placeholder="Describe exact footsteps, turn angle, and prop interaction..."
              className="w-full p-2.5 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
            />
          </div>

          <div>
            <label className="block text-xs text-[#A7B4C9] mb-1">Camera Counter-Movement</label>
            <input
              type="text"
              value={cameraCounterMove}
              onChange={(e) => setCameraCounterMove(e.target.value)}
              placeholder="e.g., Steadicam orbits 30° counter-clockwise"
              className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
            />
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Plot Choreography Beat</span>
          </button>
        </form>
      </div>

      {/* Choreography Sequence Table */}
      <div className="bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#080E1B] text-[#A7B4C9] border-b border-white/10">
              <tr>
                <th className="py-3 px-4 font-medium">Timecode</th>
                <th className="py-3 px-4 font-medium">Subject</th>
                <th className="py-3 px-4 font-medium">Physical Action</th>
                <th className="py-3 px-4 font-medium">Camera Counter-Move</th>
                <th className="py-3 px-4 font-medium">Intensity</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {sceneBeats.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#A7B4C9]">
                    No choreography beats plotted for this scene yet.
                  </td>
                </tr>
              ) : (
                sceneBeats.map((beat) => (
                  <tr
                    key={beat.id}
                    onClick={() => setSelectedBeatId(beat.id)}
                    className={`cursor-pointer transition-colors ${
                      activeBeat?.id === beat.id ? 'bg-[#142038]' : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-[#E8C96D]">
                      {beat.timecodeStart}–{beat.timecodeEnd}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#F4F1EA]">{beat.subject}</td>
                    <td className="py-3 px-4 text-[#A7B4C9] max-w-xs">{beat.physicalAction}</td>
                    <td className="py-3 px-4 text-[#A7B4C9]">{beat.cameraCounterMove}</td>
                    <td className="py-3 px-4 font-medium text-[#F4F1EA]">{beat.intensity}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteBeat(beat.id);
                        }}
                        className="p-1 text-[#6F7E97] hover:text-red-400 cursor-pointer"
                        aria-label="Delete beat"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
