import React, { useState } from 'react';
import { X } from 'lucide-react';
import { AspectRatioSpec, FilmProject, FrameRateSpec } from '../types/studio';

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreateProject: (project: FilmProject) => void;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({ open, onClose, onCreateProject }) => {
  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('Neo-Noir Thriller');
  const [director, setDirector] = useState('');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioSpec>('2.39:1 Anamorphic');
  const [frameRate, setFrameRate] = useState<FrameRateSpec>('24fps');
  const [targetRuntimeMin, setTargetRuntimeMin] = useState(110);
  const [logline, setLogline] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const id = `proj-${Date.now()}`;
    const newProject: FilmProject = {
      id,
      title: title.trim(),
      genre: genre.trim() || 'Feature Drama',
      director: director.trim() || 'UIPM Studio Director',
      producer: 'Universal Institute of Professional Management (UIPM)',
      aspectRatio,
      frameRate,
      targetRuntimeMin: Number(targetRuntimeMin) || 95,
      videoProvider: 'aiport',
      videoEngine: 'AIport MiniMax H3 Multimodal',
      heroStillUrl: '/src/assets/images/uipm_hero_still_1796021708961.jpg',
      logline: logline.trim() || 'Logline pending in Story Development.',
      synopsis: 'Synopsis awaiting Act I–III breakdown in Story Development.',
      directorialThesis: 'Define visual grammar, optical package, and lighting palette in Scene Director.',
      storyBeats: [
        {
          id: `${id}-beat-1`,
          act: 'Act I',
          title: 'Opening Image',
          beatType: 'Setup',
          summary: 'Establish protagonist world and central dramatic tension.',
          emotionalTone: 'Measured',
          targetMinutes: 15,
          linkedSceneIds: [`${id}-sc-01`],
        },
      ],
      characters: [],
      scenes: [
        {
          id: `${id}-sc-01`,
          sceneNumber: '01',
          slugline: 'EXT. OPENING LOCATION - NIGHT',
          intExt: 'EXT.',
          location: 'Opening Exterior',
          timeOfDay: 'NIGHT',
          synopsis: 'Initial establishing scene.',
          cameraBody: 'ARRI Alexa 65',
          lensMm: '35mm Anamorphic',
          cameraMovement: 'Slow Dolly Push-In',
          lightingKey: 'Key Tungsten + Navy Fill',
          colorLut: 'UIPM Obsidian Gold',
          atmosphere: 'Clear Night',
          durationSec: 15,
          transitionOut: 'Cut',
          characterIds: [],
          propsRequired: [],
        },
      ],
      storyboards: [],
      dialogue: [],
      choreography: [],
      continuityLocks: [],
      queuedPrompts: [],
      referencePlates: [],
    };

    onCreateProject(newProject);
    setTitle('');
    setDirector('');
    setLogline('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-proj-title"
        className="w-full max-w-xl bg-[#0B1324] border border-[#D4AF37]/30 rounded-xl overflow-hidden shadow-2xl"
      >
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#080E1B]">
          <div>
            <h2 id="new-proj-title" className="font-display text-lg font-semibold text-[#E8C96D]">
              Commission New Film Production
            </h2>
            <p className="text-xs text-[#A7B4C9] mt-0.5">UIPM Cinema Studio Production Slate</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#A7B4C9] hover:text-[#F4F1EA] rounded-lg"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#A7B4C9] mb-1.5">Film Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., The Vienna Protocol"
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 focus:border-[#D4AF37] focus:outline-none text-sm text-[#F4F1EA]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#A7B4C9] mb-1.5">Genre</label>
              <input
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 focus:border-[#D4AF37] focus:outline-none text-sm text-[#F4F1EA]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#A7B4C9] mb-1.5">Director</label>
              <input
                type="text"
                value={director}
                onChange={(e) => setDirector(e.target.value)}
                placeholder="Director name"
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 focus:border-[#D4AF37] focus:outline-none text-sm text-[#F4F1EA]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#A7B4C9] mb-1.5">Aspect Ratio</label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AspectRatioSpec)}
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 focus:border-[#D4AF37] focus:outline-none text-sm text-[#F4F1EA]"
              >
                <option value="2.39:1 Anamorphic">2.39:1 Anamorphic</option>
                <option value="1.85:1 Theatrical">1.85:1 Theatrical</option>
                <option value="16:9 UHD">16:9 UHD</option>
                <option value="9:16 Vertical">9:16 Vertical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#A7B4C9] mb-1.5">Frame Rate</label>
              <select
                value={frameRate}
                onChange={(e) => setFrameRate(e.target.value as FrameRateSpec)}
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 focus:border-[#D4AF37] focus:outline-none text-sm text-[#F4F1EA]"
              >
                <option value="24fps">24fps</option>
                <option value="23.976fps">23.976fps</option>
                <option value="30fps">30fps</option>
                <option value="48fps HFR">48fps HFR</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#A7B4C9] mb-1.5">Target Runtime (min)</label>
              <input
                type="number"
                min={1}
                max={300}
                value={targetRuntimeMin}
                onChange={(e) => setTargetRuntimeMin(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 focus:border-[#D4AF37] focus:outline-none text-sm text-[#F4F1EA] tabular-nums"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#A7B4C9] mb-1.5">Initial Logline</label>
              <input
                type="text"
                value={logline}
                onChange={(e) => setLogline(e.target.value)}
                placeholder="One-sentence dramatic premise..."
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/15 focus:border-[#D4AF37] focus:outline-none text-sm text-[#F4F1EA]"
              />
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-[#A7B4C9] hover:text-[#F4F1EA] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 transition-all cursor-pointer"
            >
              Create Production
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
