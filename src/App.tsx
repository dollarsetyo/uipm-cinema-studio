import { useCallback, useEffect, useState } from 'react';
import { SEED_PROJECTS } from './data/seedProject';
import { FilmProject, ModuleId, VideoApiStatusResponse } from './types/studio';
import {
  fetchCharacterContinuityRegistry,
  fetchVideoApiStatus,
  setVideoProvider,
} from './services/videoApi';
import { getEngineCapability } from './utils/promptCompiler';
import {
  isCosmiconProject,
  mergeProjectWithContinuityRegistry,
  normalizeProjectCharacterLocks,
} from './utils/continuityEngine';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { PlatformReadinessModal } from './components/PlatformReadinessModal';
import { NewProjectModal } from './components/NewProjectModal';
import { DashboardModule } from './components/modules/DashboardModule';
import { SpecialModeModule } from './components/modules/SpecialModeModule';
import { StoryDevelopmentModule } from './components/modules/StoryDevelopmentModule';
import { CharacterBibleModule } from './components/modules/CharacterBibleModule';
import { SceneDirectorModule } from './components/modules/SceneDirectorModule';
import { StoryboardModule } from './components/modules/StoryboardModule';
import { DialogueStudioModule } from './components/modules/DialogueStudioModule';
import { ActionChoreographyModule } from './components/modules/ActionChoreographyModule';
import { ContinuityControlModule } from './components/modules/ContinuityControlModule';
import { PromptGeneratorModule } from './components/modules/PromptGeneratorModule';
import { ProductionTimelineModule } from './components/modules/ProductionTimelineModule';
import { VideoLibraryModule } from './components/modules/VideoLibraryModule';

const STORAGE_KEY = 'uipm_cinematic_studio_projects_v1';

function migrateLegacySovereignAccordSeed(projects: FilmProject[]): FilmProject[] {
  const freshSeed = SEED_PROJECTS.find((p) => p.id === 'proj-sovereign-accord');
  if (!freshSeed) return projects;

  return projects.map((proj) => {
    if (proj.id !== 'proj-sovereign-accord') return proj;

    const hasLegacySceneTimings =
      proj.scenes.length === 3 &&
      proj.scenes[0]?.id === 'sc-01' &&
      proj.scenes[0]?.durationSec === 18 &&
      proj.scenes[1]?.durationSec === 28 &&
      proj.scenes[2]?.durationSec === 34;

    const hasLegacyChoreography = proj.choreography.some(
      (c) => c.id === 'chr-01' && c.timecodeEnd === '00:09'
    );

    const hasLegacyContinuity = proj.continuityLocks.some(
      (l) => l.id === 'cont-03' && l.status === 'Review' && !l.propsVerified
    );

    const hasLegacyQueue = proj.queuedPrompts.some(
      (q) => q.id === 'q-01' && q.dispatchState === 'Awaiting Video API Connection'
    );

    if (!hasLegacySceneTimings && !hasLegacyChoreography && !hasLegacyContinuity && !hasLegacyQueue) {
      return proj;
    }

    return {
      ...proj,
      scenes: hasLegacySceneTimings
        ? proj.scenes.map((sc) => {
            const match = freshSeed.scenes.find((fs) => fs.id === sc.id);
            return match ? { ...sc, durationSec: match.durationSec } : sc;
          })
        : proj.scenes,
      storyboards: hasLegacySceneTimings
        ? proj.storyboards.map((sb) => {
            const match = freshSeed.storyboards.find((fs) => fs.id === sb.id);
            return match ? { ...sb, durationSec: match.durationSec } : sb;
          })
        : proj.storyboards,
      choreography: hasLegacyChoreography
        ? proj.choreography.map((ch) => {
            const match = freshSeed.choreography.find((fc) => fc.id === ch.id);
            return match
              ? { ...ch, timecodeStart: match.timecodeStart, timecodeEnd: match.timecodeEnd }
              : ch;
          })
        : proj.choreography,
      continuityLocks: hasLegacyContinuity ? freshSeed.continuityLocks : proj.continuityLocks,
      queuedPrompts: hasLegacyQueue
        ? [
            ...freshSeed.queuedPrompts,
            ...proj.queuedPrompts.filter((q) => q.id !== 'q-01'),
          ]
        : proj.queuedPrompts,
    };
  });
}

export default function App() {
  const [projects, setProjects] = useState<FilmProject[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as FilmProject[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return migrateLegacySovereignAccordSeed(parsed).map(normalizeProjectCharacterLocks);
        }
      }
    } catch {
      // Fallback to seed projects
    }
    return SEED_PROJECTS.map(normalizeProjectCharacterLocks);
  });

  const [activeProjectId, setActiveProjectId] = useState<string>(() => projects[0]?.id ?? SEED_PROJECTS[0].id);
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [platformModalOpen, setPlatformModalOpen] = useState(false);
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [videoStatus, setVideoStatus] = useState<VideoApiStatusResponse | null>(null);
  const [registryCharacters, setRegistryCharacters] = useState<FilmProject['characters']>([]);

  const syncContinuityRegistry = useCallback(async () => {
    try {
      const serverChars = await fetchCharacterContinuityRegistry();
      if (serverChars.length > 0) {
        setRegistryCharacters(serverChars);
        setProjects((prev) =>
          prev.map((proj) =>
            mergeProjectWithContinuityRegistry(proj, serverChars, {
              populateIfEmpty: proj.id === 'proj-sovereign-accord',
            })
          )
        );
      }
    } catch {
      // Keep local state if backend registry is temporarily unavailable
    }
  }, []);

  useEffect(() => {
    void syncContinuityRegistry();
  }, [syncContinuityRegistry]);

  const refreshVideoStatus = useCallback(async () => {
    try {
      const status = await fetchVideoApiStatus();
      setVideoStatus(status);
    } catch {
      // Leave previous or null status
    }
  }, []);

  useEffect(() => {
    void refreshVideoStatus();
  }, [refreshVideoStatus, activeModule, platformModalOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // Ignore storage quota errors
    }
  }, [projects]);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];

  useEffect(() => {
    const desiredProvider = activeProject.videoProvider ?? 'aiport';
    const desiredEngine =
      activeProject.videoEngine ??
      (desiredProvider === 'bigmodel'
        ? 'BigModel MiniMax H3'
        : desiredProvider === 'kling'
        ? 'Kling V3'
        : 'AIport MiniMax H3 Multimodal');
    const modelId = getEngineCapability(desiredEngine).modelId;
    void setVideoProvider(desiredProvider, modelId)
      .then(() => refreshVideoStatus())
      .catch(() => {});
  }, [activeProject.id, activeProject.videoProvider, activeProject.videoEngine, refreshVideoStatus]);

  const handleUpdateProject = (updated: FilmProject) => {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleCreateProject = (created: FilmProject) => {
    const normalized =
      registryCharacters.length > 0
        ? mergeProjectWithContinuityRegistry(created, registryCharacters, {
            populateIfEmpty: isCosmiconProject(created),
          })
        : normalizeProjectCharacterLocks(created);
    setProjects((prev) => [normalized, ...prev]);
    setActiveProjectId(normalized.id);
    setActiveModule('dashboard');
  };

  const handleCreateSpecialProject = (created: FilmProject) => {
    const normalized = normalizeProjectCharacterLocks(created);
    setProjects((prev) => [normalized, ...prev]);
    setActiveProjectId(normalized.id);
    setActiveModule('special');
  };

  const handleResetProjects = () => {
    const normalizedSeeds = SEED_PROJECTS.map((seed) =>
      registryCharacters.length > 0
        ? mergeProjectWithContinuityRegistry(seed, registryCharacters, {
            populateIfEmpty: seed.id === 'proj-sovereign-accord',
          })
        : normalizeProjectCharacterLocks(seed)
    );
    setProjects(normalizedSeeds);
    setActiveProjectId(normalizedSeeds[0].id);
    setPlatformModalOpen(false);
    void syncContinuityRegistry();
  };

  const minimaxLabel =
    videoStatus?.minimaxStatusLabel ??
    (videoStatus?.minimax?.keyVerified
      ? 'MINIMAX CONNECTED'
      : videoStatus?.minimax?.connectionState === 'error'
      ? 'MINIMAX AUTH ERROR'
      : videoStatus?.hasAiportKey
      ? 'MINIMAX KEY UNTESTED'
      : 'AIPORT_API_KEY NOT SET');
  const klingLabel =
    videoStatus?.klingStatusLabel ??
    (videoStatus?.kling?.keyVerified
      ? 'KLING CONNECTED'
      : videoStatus?.kling?.connectionState === 'error'
      ? 'KLING AUTH ERROR'
      : videoStatus?.hasKlingKey
      ? 'KLING KEY UNTESTED'
      : 'KLING_API_KEY NOT SET');

  const footerStatusText = `MiniMax (Standard): ${minimaxLabel} · Kling (Premium): ${klingLabel}`;

  return (
    <div className="min-h-screen bg-[#060911] text-[#F4F1EA] flex">
      <Sidebar
        projects={projects}
        activeProjectId={activeProject.id}
        activeProjectProvider={activeProject.videoProvider}
        onSelectProject={(id) => setActiveProjectId(id)}
        activeModule={activeModule}
        onSelectModule={(mod) => setActiveModule(mod)}
        onOpenPlatformModal={() => setPlatformModalOpen(true)}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        videoStatus={videoStatus}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          projectTitle={activeProject.title}
          activeModule={activeModule}
          onSelectModule={(mod) => setActiveModule(mod)}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenNewProject={() => setNewProjectModalOpen(true)}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1400px] w-full mx-auto">
          {activeModule === 'dashboard' && (
            <DashboardModule
              project={activeProject}
              onNavigate={setActiveModule}
              onOpenPlatformModal={() => setPlatformModalOpen(true)}
              videoStatus={videoStatus}
            />
          )}
          {activeModule === 'special' && (
            <SpecialModeModule
              project={activeProject}
              onUpdateProject={handleUpdateProject}
              onCreateProject={handleCreateSpecialProject}
              onNavigate={setActiveModule}
              onOpenPlatformModal={() => setPlatformModalOpen(true)}
              videoStatus={videoStatus}
              onRefreshVideoStatus={refreshVideoStatus}
              onRegistryRefresh={syncContinuityRegistry}
            />
          )}
          {activeModule === 'story' && (
            <StoryDevelopmentModule project={activeProject} onUpdateProject={handleUpdateProject} />
          )}
          {activeModule === 'characters' && (
            <CharacterBibleModule
              project={activeProject}
              onUpdateProject={handleUpdateProject}
              onRegistryRefresh={syncContinuityRegistry}
            />
          )}
          {activeModule === 'scenes' && (
            <SceneDirectorModule project={activeProject} onUpdateProject={handleUpdateProject} />
          )}
          {activeModule === 'storyboard' && (
            <StoryboardModule project={activeProject} onUpdateProject={handleUpdateProject} />
          )}
          {activeModule === 'dialogue' && (
            <DialogueStudioModule project={activeProject} onUpdateProject={handleUpdateProject} />
          )}
          {activeModule === 'choreography' && (
            <ActionChoreographyModule project={activeProject} onUpdateProject={handleUpdateProject} />
          )}
          {activeModule === 'continuity' && (
            <ContinuityControlModule project={activeProject} onUpdateProject={handleUpdateProject} />
          )}
          {activeModule === 'prompts' && (
            <PromptGeneratorModule
              key={activeProject.id}
              project={activeProject}
              onUpdateProject={handleUpdateProject}
              onNavigateLibrary={() => setActiveModule('library')}
              onRefreshVideoStatus={refreshVideoStatus}
            />
          )}
          {activeModule === 'timeline' && (
            <ProductionTimelineModule
              project={activeProject}
              onUpdateProject={handleUpdateProject}
              onNavigate={setActiveModule}
            />
          )}
          {activeModule === 'library' && (
            <VideoLibraryModule
              project={activeProject}
              onUpdateProject={handleUpdateProject}
              onOpenPlatformModal={() => setPlatformModalOpen(true)}
              onNavigatePrompts={() => setActiveModule('prompts')}
              videoStatus={videoStatus}
              onRefreshVideoStatus={refreshVideoStatus}
            />
          )}
        </main>

        <footer className="px-4 sm:px-6 lg:px-8 py-4 border-t border-white/8 text-xs text-[#6F7E97] flex flex-wrap items-center justify-between gap-4">
          <span>
            UIPM Cinema Studio · Universal Institute of Professional Management
          </span>
          <button
            type="button"
            onClick={() => setPlatformModalOpen(true)}
            className="text-[#A7B4C9] hover:text-[#E8C96D] transition-colors cursor-pointer"
          >
            {footerStatusText} · Bible Sync · Accounts &amp; Roles
          </button>
        </footer>
      </div>

      <PlatformReadinessModal
        open={platformModalOpen}
        onClose={() => setPlatformModalOpen(false)}
        activeProject={activeProject}
        onUpdateProject={handleUpdateProject}
        onImportProject={handleCreateProject}
        onResetProjects={handleResetProjects}
        videoStatus={videoStatus}
        onRefreshVideoStatus={refreshVideoStatus}
      />

      <NewProjectModal
        open={newProjectModalOpen}
        onClose={() => setNewProjectModalOpen(false)}
        onCreateProject={handleCreateProject}
      />
    </div>
  );
}
