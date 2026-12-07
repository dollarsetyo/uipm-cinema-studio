import React from 'react';
import {
  LayoutDashboard,
  BookOpenText,
  Users,
  Clapperboard,
  Film,
  MessageSquareQuote,
  Activity,
  ShieldCheck,
  TerminalSquare,
  CalendarClock,
  FolderArchive,
  ChevronDown,
  Layers,
  X,
} from 'lucide-react';
import { FilmProject, ModuleId, VideoApiStatusResponse } from '../types/studio';

interface SidebarProps {
  projects: FilmProject[];
  activeProjectId: string;
  activeProjectProvider?: 'aiport' | 'kling' | 'bigmodel';
  onSelectProject: (id: string) => void;
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onOpenPlatformModal: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  videoStatus?: VideoApiStatusResponse | null;
}

interface NavGroup {
  label: string;
  items: { id: ModuleId; index: string; title: string; icon: React.ComponentType<{ className?: string }> }[];
}

const ORDERED_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', index: '01', title: 'Film Project Dashboard', icon: LayoutDashboard },
    ],
  },
  {
    label: 'Development & Cast',
    items: [
      { id: 'story', index: '02', title: 'Story Development', icon: BookOpenText },
      { id: 'characters', index: '03', title: 'Character Bible', icon: Users },
      { id: 'scenes', index: '04', title: 'Scene Director', icon: Clapperboard },
      { id: 'storyboard', index: '05', title: 'Storyboard Generator', icon: Film },
    ],
  },
  {
    label: 'Performance & Continuity',
    items: [
      { id: 'dialogue', index: '06', title: 'Dialogue Studio', icon: MessageSquareQuote },
      { id: 'choreography', index: '07', title: 'Action Choreography', icon: Activity },
      { id: 'continuity', index: '08', title: 'Continuity Control', icon: ShieldCheck },
    ],
  },
  {
    label: 'Video & Delivery',
    items: [
      { id: 'prompts', index: '09', title: 'AI Video Generator', icon: TerminalSquare },
      { id: 'timeline', index: '10', title: 'Production Timeline', icon: CalendarClock },
      { id: 'library', index: '11', title: 'Video Production Library', icon: FolderArchive },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  projects,
  activeProjectId,
  activeProjectProvider,
  onSelectProject,
  activeModule,
  onSelectModule,
  onOpenPlatformModal,
  mobileOpen,
  onCloseMobile,
  videoStatus,
}) => {
  const minimaxVerified = videoStatus?.minimax?.keyVerified === true;
  const minimaxError = videoStatus?.minimax?.connectionState === 'error';
  const minimaxStatusLabel = minimaxVerified
    ? 'MINIMAX CONNECTED'
    : videoStatus?.minimaxStatusLabel ??
      (minimaxError
        ? 'MINIMAX AUTH ERROR'
        : videoStatus?.hasAiportKey
        ? 'MINIMAX KEY UNTESTED'
        : 'AIPORT_API_KEY NOT SET');

  const klingVerified = videoStatus?.kling?.keyVerified === true;
  const klingError = videoStatus?.kling?.connectionState === 'error';
  const klingStatusLabel = klingVerified
    ? 'KLING CONNECTED'
    : videoStatus?.klingStatusLabel ??
      (klingError
        ? 'KLING AUTH ERROR'
        : videoStatus?.hasKlingKey
        ? 'KLING KEY UNTESTED'
        : 'KLING_API_KEY NOT SET');

  const sidebarContent = (
    <aside className="flex flex-col h-full w-[272px] bg-[#080E1B] border-r border-[#D4AF37]/18 select-none">
      {/* Official UIPM Brand Lockup */}
      <div className="px-3.5 lg:px-4 pt-4 pb-4 border-b border-white/8">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-[60px] h-[60px] rounded-full overflow-hidden bg-[#080E1B] ring-1 ring-[#D4AF37]/45 shadow-sm flex items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/Logo_UIPM_cb20fba8.jpg"
                alt="Universal Institute of Professional Management official seal"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="font-display text-[13px] lg:text-[13.5px] font-semibold tracking-[0.06em] text-[#E8C96D] leading-tight whitespace-nowrap uppercase">
                UIPM Cinema
              </div>
              <div className="font-display text-[11px] font-medium tracking-[0.18em] text-[#F4F1EA] leading-tight mt-0.5 whitespace-nowrap uppercase">
                Studio
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1 text-[#A7B4C9] hover:text-[#F4F1EA] rounded-md shrink-0"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="mt-2.5 text-[11px] text-[#6F7E97] leading-snug">
          Universal Institute of Professional Management
        </p>
      </div>

      {/* Active Production Switcher */}
      <div className="px-4 py-3.5 border-b border-white/8">
        <label htmlFor="project-switcher" className="block text-[11px] font-medium text-[#A7B4C9] mb-1.5">
          Active Film Production
        </label>
        <div className="relative">
          <select
            id="project-switcher"
            value={activeProjectId}
            onChange={(e) => onSelectProject(e.target.value)}
            className="w-full appearance-none bg-[#0F182B] border border-[#D4AF37]/25 hover:border-[#D4AF37]/50 focus:border-[#D4AF37] focus:outline-none rounded-lg px-3 py-2 pr-8 text-[13px] font-medium text-[#F4F1EA] transition-colors cursor-pointer"
          >
            {projects.map((proj) => (
              <option key={proj.id} value={proj.id} className="bg-[#0F182B] text-[#F4F1EA]">
                {proj.title}
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-[#D4AF37] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
        </div>
      </div>

      {/* 11 Studio Modules */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-5" aria-label="Studio Modules">
        {ORDERED_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-[#6F7E97]">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectModule(item.id);
                      onCloseMobile();
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#D4AF37] ${
                      isActive
                        ? 'bg-[#142038] text-[#E8C96D] font-semibold border border-[#D4AF37]/30'
                        : 'text-[#A7B4C9] hover:text-[#F4F1EA] hover:bg-white/[0.03] border border-transparent font-medium'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#D4AF37]' : 'text-[#6F7E97]'}`} />
                    <span className="font-mono text-[11px] tabular-nums text-[#6F7E97] shrink-0">
                      {item.index}.
                    </span>
                    <span className="truncate">{item.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Studio Account, Plans, Cloud & API Readiness Footer */}
      <div className="p-3.5 border-t border-white/8 bg-[#060911]/60">
        <button
          type="button"
          onClick={() => {
            onOpenPlatformModal();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-[#0F182B] hover:bg-[#142038] border border-[#D4AF37]/20 hover:border-[#D4AF37]/45 transition-colors text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Layers className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-semibold text-[#F4F1EA] truncate">
                Video Engines &amp; Sync
              </div>
              <div
                className={`text-[10px] font-mono leading-tight mt-0.5 truncate ${
                  minimaxVerified ? 'text-emerald-400' : minimaxError ? 'text-red-400' : 'text-amber-300'
                }`}
              >
                Std: {minimaxStatusLabel}
              </div>
              <div
                className={`text-[10px] font-mono leading-tight mt-0.5 truncate ${
                  klingVerified ? 'text-emerald-400' : klingError ? 'text-red-400' : 'text-amber-300'
                }`}
              >
                Prem: {klingStatusLabel}
              </div>
            </div>
          </div>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop Static Sidebar */}
      <div className="hidden lg:block shrink-0 h-screen sticky top-0">{sidebarContent}</div>

      {/* Mobile Slide-Over Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
