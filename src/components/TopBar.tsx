import React from 'react';
import { Menu } from 'lucide-react';
import { ModuleId } from '../types/studio';

interface TopBarProps {
  projectTitle: string;
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onOpenMobileNav: () => void;
  onOpenNewProject: () => void;
}

const MODULE_TITLES: Record<ModuleId, string> = {
  dashboard: 'Film Project Dashboard',
  special: 'Special Mode — Instant Cinematic Production',
  story: 'Story Development',
  characters: 'Character Bible',
  scenes: 'Scene Director',
  storyboard: 'Storyboard Generator',
  dialogue: 'Dialogue Studio',
  choreography: 'Action Choreography',
  continuity: 'Cinematic Continuity Control',
  prompts: 'AI Video Generator',
  timeline: 'Production Timeline',
  library: 'Video Production Library',
};

const STAGE_LINKS: { label: string; target: ModuleId; match: ModuleId[] }[] = [
  { label: 'Pre-Production', target: 'story', match: ['dashboard', 'story', 'characters', 'dialogue'] },
  { label: 'Directing', target: 'scenes', match: ['scenes', 'storyboard', 'choreography', 'continuity'] },
  { label: 'Video Studio', target: 'prompts', match: ['prompts'] },
  { label: 'Post & Library', target: 'timeline', match: ['timeline', 'library'] },
];

export const TopBar: React.FC<TopBarProps> = ({
  projectTitle,
  activeModule,
  onSelectModule,
  onOpenMobileNav,
  onOpenNewProject,
}) => {
  return (
    <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 bg-[#060911]/95 backdrop-blur-md border-b border-white/8 flex items-center justify-between gap-8">
      {/* Zone 1: Single-line Breadcrumb Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden p-2 -ml-2 text-[#A7B4C9] hover:text-[#F4F1EA] rounded-md"
          aria-label="Open studio navigation"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-sm whitespace-nowrap truncate">
          <span className="font-display text-[#E8C96D] font-semibold tracking-wide truncate max-w-[160px] sm:max-w-[240px]">
            {projectTitle}
          </span>
          <span className="text-[#6F7E97]" aria-hidden="true">/</span>
          <h1 className="font-medium text-[#F4F1EA] truncate">{MODULE_TITLES[activeModule]}</h1>
        </div>
      </div>

      {/* Zone 2: 4 Clean Single-Line Stage Links */}
      <nav className="hidden md:flex items-center gap-6 text-[13px] font-medium" aria-label="Production Stages">
        {STAGE_LINKS.map((stage) => {
          const isCurrentStage = stage.match.includes(activeModule);
          return (
            <button
              key={stage.label}
              type="button"
              onClick={() => onSelectModule(stage.target)}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors duration-150 ${
                isCurrentStage
                  ? 'border-[#D4AF37] text-[#E8C96D]'
                  : 'border-transparent text-[#A7B4C9] hover:text-[#F4F1EA]'
              }`}
            >
              {stage.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: 1 Primary Action */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onOpenNewProject}
          className="px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] via-[#D4AF37] to-[#C29B27] hover:brightness-110 transition-all duration-150 whitespace-nowrap shrink-0 shadow-sm cursor-pointer"
        >
          New Film Project
        </button>
      </div>
    </header>
  );
};
