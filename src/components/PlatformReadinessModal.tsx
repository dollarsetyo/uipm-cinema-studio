import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Download,
  Upload,
  Shield,
  HardDrive,
  Cpu,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { FilmProject, VideoApiStatusResponse, VideoEngineCapability } from '../types/studio';
import {
  BIGMODEL_CONNECTED_BANNER,
  DEFAULT_PRODUCTION_SPECS,
  VIDEO_ENGINE_CONNECTED_BANNER,
} from '../utils/promptCompiler';
import {
  fetchVideoApiStatus,
  setVideoProvider,
  testVideoApiConnection,
} from '../services/videoApi';

interface PlatformReadinessModalProps {
  open: boolean;
  onClose: () => void;
  activeProject: FilmProject;
  onUpdateProject?: (updated: FilmProject) => void;
  onImportProject: (project: FilmProject) => void;
  onResetProjects: () => void;
  videoStatus?: VideoApiStatusResponse | null;
  onRefreshVideoStatus?: () => Promise<void> | void;
}

type ReadinessTab = 'mode' | 'storage' | 'accounts';

export const PlatformReadinessModal: React.FC<PlatformReadinessModalProps> = ({
  open,
  onClose,
  activeProject,
  onUpdateProject,
  onImportProject,
  onResetProjects,
  videoStatus: propStatus,
  onRefreshVideoStatus,
}) => {
  const [tab, setTab] = useState<ReadinessTab>('mode');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<VideoApiStatusResponse | null>(propStatus ?? null);
  const [testing, setTesting] = useState(false);
  const [testNotice, setTestNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (propStatus) {
      setLocalStatus(propStatus);
    }
  }, [propStatus]);

  const status = localStatus ?? propStatus;

  useEffect(() => {
    if (!open) return;
    fetchVideoApiStatus()
      .then((res) => setLocalStatus(res))
      .catch(() => {
        // Ignore fetch failure
      });
    void onRefreshVideoStatus?.();
  }, [open, onRefreshVideoStatus]);

  if (!open) return null;

  const effectiveProvider = status?.activeProvider ?? activeProject.videoProvider ?? 'aiport';
  const isAiportActive = effectiveProvider === 'aiport';
  const isKlingActive = effectiveProvider === 'kling';
  const isBigModelActive = effectiveProvider === 'bigmodel';

  const hasAiportKey = status?.hasAiportKey === true || status?.minimax?.hasApiKey === true;
  const minimaxVerified = status?.minimax?.keyVerified === true;

  const hasKlingKey = status?.hasKlingKey === true || status?.kling?.hasApiKey === true;
  const klingVerified = status?.kling?.keyVerified === true;

  const hasBigmodelKey = status?.hasBigmodelKey === true || status?.bigmodel?.hasApiKey === true;
  const bigmodelVerified = status?.bigmodel?.keyVerified === true;

  const isConnected = isAiportActive
    ? minimaxVerified
    : isKlingActive
    ? klingVerified
    : isBigModelActive
    ? bigmodelVerified
    : status?.freeVideoAvailable === true;

  const minimaxStatusText = minimaxVerified
    ? 'MINIMAX CONNECTED'
    : status?.minimax?.connectionState === 'error'
    ? 'MINIMAX AUTH ERROR'
    : hasAiportKey
    ? 'MINIMAX KEY UNTESTED'
    : 'AIPORT_API_KEY NOT SET';

  const klingStatusText = klingVerified
    ? VIDEO_ENGINE_CONNECTED_BANNER
    : status?.kling?.connectionState === 'error'
    ? 'KLING AUTH ERROR'
    : hasKlingKey
    ? 'KLING KEY UNTESTED'
    : 'KLING_API_KEY NOT SET';

  const bigmodelStatusText = bigmodelVerified
    ? BIGMODEL_CONNECTED_BANNER
    : status?.bigmodel?.connectionState === 'error'
    ? 'BIGMODEL AUTH ERROR'
    : hasBigmodelKey
    ? 'BIGMODEL KEY UNTESTED'
    : 'BIGMODEL_API_KEY NOT SET';

  const statusBanner = isAiportActive
    ? minimaxStatusText
    : isKlingActive
    ? klingStatusText
    : isBigModelActive
    ? bigmodelStatusText
    : 'FREE VIDEO GENERATION NOT AVAILABLE';

  const activeKlingId = status?.kling?.model || 'kling-v3';
  const activeBigModelId = status?.bigmodel?.model || 'minimax-h3';
  const maxBalanceCap = status?.bigmodel?.maxAllowedBalanceUsd ?? 0.1;

  const handleTestProviderConnection = async (
    targetProvider?: 'aiport' | 'kling' | 'bigmodel' | 'google_free_tier',
    targetModel?: string
  ) => {
    setTesting(true);
    setTestNotice(null);
    const providerToTest =
      targetProvider ??
      (isAiportActive
        ? 'aiport'
        : isKlingActive
        ? 'kling'
        : isBigModelActive
        ? 'bigmodel'
        : 'google_free_tier');
    const modelToTest =
      targetModel ??
      (providerToTest === 'aiport'
        ? 'minimax-h3-multimodal'
        : providerToTest === 'kling'
        ? activeKlingId
        : providerToTest === 'bigmodel'
        ? activeBigModelId
        : undefined);
    try {
      const result = await testVideoApiConnection(providerToTest, modelToTest);
      const updated = await fetchVideoApiStatus();
      setLocalStatus(updated);
      await onRefreshVideoStatus?.();
      if (result.ok) {
        setTestNotice({
          ok: true,
          text:
            providerToTest === 'aiport'
              ? `MINIMAX CONNECTED: Non-billable AIport /v1/balance check succeeded using AIPORT_API_KEY${
                  typeof result.balanceIdr === 'number'
                    ? ` (Balance: Rp ${result.balanceIdr.toLocaleString('en-US')})`
                    : ''
                } for minimax-h3-multimodal.`
              : providerToTest === 'kling'
              ? result.keyVerified
                ? `KLING CONNECTED: Non-billable Kling Open Platform Bearer check succeeded using KLING_API_KEY for ${result.model || activeKlingId}.`
                : `Kling authentication not yet verified (${result.statusLabel || klingStatusText}).`
              : providerToTest === 'bigmodel'
              ? `BIGMODEL CONNECTED: BIGMODEL_API_KEY verified (non-billable check) for ${result.model || activeBigModelId} via ${status?.bigmodel?.endpoint ?? 'https://bigmodel.io/v1/videos'}.`
              : `Google AI Studio free-tier API key verified (${result.provider ?? 'Google AI Studio Free Tier Only'}). FREE VIDEO GENERATION NOT AVAILABLE — no Google video model generates downloadable MP4 files on the free tier.`,
        });
      } else {
        setTestNotice({
          ok: false,
          text: result.error?.message ?? statusBanner,
        });
      }
    } catch (err) {
      setTestNotice({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : 'Unable to reach backend /api/video/test-connection endpoint.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSwitchProvider = async (
    next: 'aiport' | 'kling' | 'bigmodel' | 'google_free_tier',
    model?: string
  ) => {
    setTestNotice(null);
    if (onUpdateProject && (next === 'aiport' || next === 'kling' || next === 'bigmodel')) {
      const nextEngine: VideoEngineCapability['id'] =
        next === 'aiport'
          ? 'AIport MiniMax H3 Multimodal'
          : next === 'kling'
          ? model === 'kling-v2-6'
            ? 'Kling V2.6'
            : model === 'kling-v2-5-turbo'
            ? 'Kling V2.5 Turbo'
            : 'Kling V3'
          : model === 'grok-imagine-video-1.5'
          ? 'BigModel Grok Video 1.5'
          : 'BigModel MiniMax H3';
      onUpdateProject({
        ...activeProject,
        videoProvider: next,
        videoEngine: nextEngine,
      });
    }
    try {
      await setVideoProvider(next, model);
      const updated = await fetchVideoApiStatus();
      setLocalStatus(updated);
      await onRefreshVideoStatus?.();
    } catch {
      // Ignore provider switch error
    }
  };

  const formatters = [
    {
      name: 'AIport · MiniMax H3 Multimodal (minimax-h3-multimodal · Standard)',
      scope: 'Text/Multimodal with optional up to 9 image_urls, 4–15s MP4 (4–10s @ 1080p)',
      supportedRatios: '16:9, 9:16 (480p / 720p / 1080p)',
      status: minimaxStatusText,
      isHealthy: minimaxVerified,
    },
    {
      name: 'Kling AI · Kling V3 (kling-v3 · Premium)',
      scope: 'Text-to-Video & Image-to-Video, native audio (sound on/off), 5s/10s MP4',
      supportedRatios: '16:9, 9:16 (720p std / 1080p pro)',
      status: klingStatusText,
      isHealthy: klingVerified,
    },
    {
      name: 'Kling AI · Kling V2.6 (kling-v2-6)',
      scope: 'Text-to-Video & Image-to-Video with synchronized native audio, 5s/10s MP4',
      supportedRatios: '16:9, 9:16 (720p std / 1080p pro)',
      status: klingStatusText,
      isHealthy: klingVerified,
    },
    {
      name: 'Kling AI · Kling V2.5 Turbo (kling-v2-5-turbo)',
      scope: 'High-speed silent Text-to-Video & Image-to-Video, 5s/10s MP4',
      supportedRatios: '16:9, 9:16 (720p std / 1080p pro)',
      status: klingStatusText,
      isHealthy: klingVerified,
    },
    {
      name: 'BigModel.io · MiniMax H3 (minimax-h3 · Optional Fallback)',
      scope: 'Image-to-Video & up to 9 references (5–15s MP4, $0.02/s @ 480p, $0.03/s @ 720p)',
      supportedRatios: '16:9, 9:16 (480p Default / 720p)',
      status: `${bigmodelStatusText} (Max USD ${maxBalanceCap.toFixed(2)})`,
      isHealthy: bigmodelVerified,
    },
    {
      name: 'BigModel.io · Grok Imagine Video 1.5 (grok-imagine-video-1.5)',
      scope: 'Manual Fallback Only — never auto-selected (1–15s MP4, $0.07/s)',
      supportedRatios: '16:9, 9:16 (480p / 720p)',
      status: 'Manual Fallback Only (Blocked > $0.10 USD)',
      isHealthy: false,
    },
    {
      name: 'Gemini Omni Flash / Genie 4 / Veo',
      scope: 'Paid Google AI Studio / Live streams — no free-tier MP4 download',
      supportedRatios: '16:9, 9:16, 21:9',
      status: 'Paid Tier Only — Not Free-Tier Eligible',
      isHealthy: false,
    },
    {
      name: 'Internal Prompt Engine',
      scope: 'Model-agnostic scene, character bible, and continuity compiler',
      supportedRatios: '16:9, 9:16, 2.39:1 Anamorphic',
      status: 'Active (Prompt Blueprints & Exports)',
      isHealthy: true,
    },
  ];

  const handleExportBible = () => {
    const blob = new Blob([JSON.stringify(activeProject, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.title.toLowerCase().replace(/\s+/g, '-')}-uipm-bible.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as FilmProject;
        if (!parsed.id || !parsed.title || !Array.isArray(parsed.scenes)) {
          setImportError('Invalid UIPM Production Bible JSON structure.');
          return;
        }
        onImportProject({
          ...parsed,
          id: `proj-import-${Date.now()}`,
        });
        setImportSuccess(`Imported "${parsed.title}" into your active studio workspace.`);
      } catch {
        setImportError('Unable to parse JSON file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="platform-modal-title"
        className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-[#0B1324] border border-[#D4AF37]/30 rounded-xl overflow-hidden shadow-2xl"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4 bg-[#080E1B]">
          <div>
            <h2 id="platform-modal-title" className="font-display text-lg font-semibold text-[#E8C96D]">
              UIPM Video Engine, Bible Sync & Accounts
            </h2>
            <p className="text-xs text-[#A7B4C9] mt-0.5">
              Universal Institute of Professional Management — Video Provider Configuration (MiniMax Standard &amp; Kling AI Premium)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#A7B4C9] hover:text-[#F4F1EA] rounded-lg hover:bg-white/5 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 border-b border-white/8 flex items-center gap-2 overflow-x-auto bg-[#080E1B]/50">
          {[
            { id: 'mode', label: 'Video Providers (MiniMax Standard / Kling Premium)', icon: Cpu },
            { id: 'storage', label: 'Bible Backup & JSON Sync', icon: HardDrive },
            { id: 'accounts', label: 'UIPM Accounts & Roles', icon: Shield },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as ReadinessTab)}
                className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-[#D4AF37] text-[#E8C96D]'
                    : 'border-transparent text-[#A7B4C9] hover:text-[#F4F1EA]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {tab === 'mode' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSwitchProvider('aiport', 'minimax-h3-multimodal')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                    isAiportActive
                      ? 'bg-[#142038] border-[#D4AF37] text-[#E8C96D]'
                      : 'bg-[#080E1B] border-white/10 text-[#A7B4C9] hover:text-[#F4F1EA]'
                  }`}
                >
                  MiniMax H3 Multimodal (Standard)
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwitchProvider('kling', 'kling-v3')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                    isKlingActive && activeKlingId === 'kling-v3'
                      ? 'bg-[#142038] border-[#D4AF37] text-[#E8C96D]'
                      : 'bg-[#080E1B] border-white/10 text-[#A7B4C9] hover:text-[#F4F1EA]'
                  }`}
                >
                  Kling AI · V3 (Premium)
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwitchProvider('kling', 'kling-v2-6')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                    isKlingActive && activeKlingId === 'kling-v2-6'
                      ? 'bg-[#142038] border-[#D4AF37] text-[#E8C96D]'
                      : 'bg-[#080E1B] border-white/10 text-[#A7B4C9] hover:text-[#F4F1EA]'
                  }`}
                >
                  Kling AI · V2.6 (Premium)
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwitchProvider('kling', 'kling-v2-5-turbo')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                    isKlingActive && activeKlingId === 'kling-v2-5-turbo'
                      ? 'bg-[#142038] border-[#D4AF37] text-[#E8C96D]'
                      : 'bg-[#080E1B] border-white/10 text-[#A7B4C9] hover:text-[#F4F1EA]'
                  }`}
                >
                  Kling AI · V2.5 Turbo
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwitchProvider('bigmodel', 'minimax-h3')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                    isBigModelActive && activeBigModelId === 'minimax-h3'
                      ? 'bg-[#142038] border-[#D4AF37] text-[#E8C96D]'
                      : 'bg-[#080E1B] border-white/10 text-[#A7B4C9] hover:text-[#F4F1EA]'
                  }`}
                >
                  BigModel.io · MiniMax H3 (Fallback)
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwitchProvider('bigmodel', 'grok-imagine-video-1.5')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                    isBigModelActive && activeBigModelId === 'grok-imagine-video-1.5'
                      ? 'bg-[#142038] border-[#D4AF37] text-[#E8C96D]'
                      : 'bg-[#080E1B] border-white/10 text-[#A7B4C9] hover:text-[#F4F1EA]'
                  }`}
                >
                  BigModel.io · Grok 1.5
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwitchProvider('google_free_tier')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                    !isAiportActive && !isKlingActive && !isBigModelActive
                      ? 'bg-[#142038] border-[#D4AF37] text-[#E8C96D]'
                      : 'bg-[#080E1B] border-white/10 text-[#A7B4C9] hover:text-[#F4F1EA]'
                  }`}
                >
                  Google AI Studio (Free Tier Only)
                </button>
              </div>

              {/* Separate Live Connection Status Cards for MiniMax (Standard) & Kling (Premium) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div
                  className={`p-4 rounded-lg border flex flex-col justify-between gap-3 ${
                    minimaxVerified
                      ? 'bg-[#101A2E] border-emerald-500/40'
                      : 'bg-[#101A2E] border-amber-500/40'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {minimaxVerified ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="text-[11px] font-medium text-[#A7B4C9]">
                        Standard Video Engine · AIport MiniMax H3 Multimodal
                      </div>
                      <div
                        className={`text-sm font-semibold font-mono ${
                          minimaxVerified ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {minimaxStatusText}
                      </div>
                      <p className="text-xs text-[#A7B4C9] leading-relaxed">
                        Uses <span className="font-mono text-[#F4F1EA]">AIPORT_API_KEY</span> via{' '}
                        <span className="font-mono text-[#F4F1EA]">minimax-h3-multimodal</span> (480p / 720p / 1080p, 4–15s, up to 9 optional image_urls).
                        {typeof status?.minimax?.balanceIdr === 'number'
                          ? ` Balance: Rp ${status.minimax.balanceIdr.toLocaleString('en-US')}.`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      disabled={testing}
                      onClick={() => void handleTestProviderConnection('aiport', 'minimax-h3-multimodal')}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {testing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>{testing ? 'Checking...' : 'Verify MiniMax Key'}</span>
                    </button>
                  </div>
                </div>

                <div
                  className={`p-4 rounded-lg border flex flex-col justify-between gap-3 ${
                    klingVerified
                      ? 'bg-[#101A2E] border-emerald-500/40'
                      : 'bg-[#101A2E] border-amber-500/40'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {klingVerified ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="text-[11px] font-medium text-[#A7B4C9]">
                        Premium Video Engine · Kling AI ({activeKlingId})
                      </div>
                      <div
                        className={`text-sm font-semibold font-mono ${
                          klingVerified ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {klingStatusText}
                      </div>
                      <p className="text-xs text-[#A7B4C9] leading-relaxed">
                        Uses <span className="font-mono text-[#F4F1EA]">KLING_API_KEY</span> ({status?.kling?.endpoint ?? 'https://api-singapore.klingai.com'}) with Text-to-Video, Image-to-Video, and native audio.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      disabled={testing}
                      onClick={() => void handleTestProviderConnection('kling', activeKlingId)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-[#D4AF37]/40 hover:border-[#D4AF37] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {testing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5 text-[#D4AF37]" />
                      )}
                      <span>{testing ? 'Checking...' : 'Verify Kling Key'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {testNotice && (
                <div
                  className={`p-3.5 rounded-lg border text-xs flex items-start gap-2.5 ${
                    testNotice.ok
                      ? 'bg-[#101A2E] border-[#D4AF37]/40 text-[#E8C96D]'
                      : 'bg-red-950/35 border-red-500/40 text-red-200'
                  }`}
                >
                  {testNotice.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-[#E8C96D] shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  )}
                  <span>{testNotice.text}</span>
                </div>
              )}

              {/* Server Configuration & Production Specs */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-[#101A2E] border border-white/10 space-y-2 text-xs">
                  <div className="font-semibold text-[#E8C96D]">Backend Secret &amp; Provider Configuration</div>
                  <div className="space-y-1.5 text-[#A7B4C9]">
                    <div className="flex justify-between gap-2 py-1 border-b border-white/8">
                      <span className="font-mono text-[#F4F1EA]">AIPORT_API_KEY</span>
                      <span className={`text-right font-mono text-[11px] ${minimaxVerified ? 'text-emerald-400' : hasAiportKey ? 'text-sky-300' : 'text-amber-300'}`}>
                        {hasAiportKey ? (minimaxVerified ? 'Configured & Verified (Bearer)' : minimaxStatusText) : 'Not Set'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1 border-b border-white/8">
                      <span className="font-mono text-[#F4F1EA]">KLING_API_KEY</span>
                      <span className={`text-right font-mono text-[11px] ${klingVerified ? 'text-emerald-400' : hasKlingKey ? 'text-sky-300' : 'text-amber-300'}`}>
                        {hasKlingKey ? (klingVerified ? 'Configured & Verified (Bearer)' : klingStatusText) : 'Not Set'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1 border-b border-white/8">
                      <span className="font-mono text-[#F4F1EA]">BIGMODEL_API_KEY</span>
                      <span className={`text-right font-mono text-[11px] ${bigmodelVerified ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {bigmodelStatusText}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1">
                      <span className="font-mono text-[#F4F1EA]">GEMINI_API_KEY</span>
                      <span className="text-right font-mono text-[11px] text-[#A7B4C9]">
                        {status?.hasGeminiKey ? 'Configured (Free Tier Text)' : 'Not Set'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-[#101A2E] border border-white/10 space-y-2 text-xs">
                  <div className="font-semibold text-[#E8C96D]">Production Blueprint Specifications</div>
                  <div className="space-y-1.5 text-[#A7B4C9] tabular-nums">
                    <div className="flex justify-between gap-2 py-1 border-b border-white/8">
                      <span>Target Format</span>
                      <span className="font-mono text-[#F4F1EA]">
                        {DEFAULT_PRODUCTION_SPECS.aspectRatio} · {DEFAULT_PRODUCTION_SPECS.resolution} ·{' '}
                        {DEFAULT_PRODUCTION_SPECS.frameRate} · {DEFAULT_PRODUCTION_SPECS.outputFormat}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1 border-b border-white/8">
                      <span>Active Video Provider</span>
                      <span className={`font-mono ${isConnected ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {statusBanner}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-1">
                      <span>Archived Media (Session Ledger)</span>
                      <span className="font-mono text-[#E8C96D]">
                        {status?.ledger.totalClipsGenerated ?? 0} clips ·{' '}
                        {status?.ledger.totalFilmsAssembled ?? 0} films
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-white/10 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#080E1B] text-[#A7B4C9] border-b border-white/10">
                    <tr>
                      <th className="py-3 px-4 font-medium">Provider / Model</th>
                      <th className="py-3 px-4 font-medium">Capabilities</th>
                      <th className="py-3 px-4 font-medium">Format</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {formatters.map((fmt) => (
                      <tr key={fmt.name} className="hover:bg-white/[0.02]">
                        <td className="py-3 px-4 font-semibold text-[#F4F1EA]">{fmt.name}</td>
                        <td className="py-3 px-4 text-[#A7B4C9]">{fmt.scope}</td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#A7B4C9]">{fmt.supportedRatios}</td>
                        <td
                          className={`py-3 px-4 font-mono text-[11px] font-medium ${
                            fmt.isHealthy ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {fmt.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'storage' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-5 rounded-lg bg-[#101A2E] border border-white/10 space-y-3">
                  <h3 className="text-sm font-semibold text-[#F4F1EA]">Local Studio Persistence & Bible Export</h3>
                  <p className="text-xs text-[#A7B4C9] leading-relaxed">
                    All projects, characters, scenes, storyboards, dialogue, continuity locks, and staged plans persist automatically in browser storage. Export or import complete UIPM Production Bibles as JSON at any time.
                  </p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleExportBible}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-[#D4AF37] hover:bg-[#E8C96D] transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Active Bible (.json)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-[#F4F1EA] bg-[#142038] border border-white/15 hover:border-[#D4AF37]/40 transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Import Bible (.json)</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json"
                      onChange={handleImportFile}
                      className="hidden"
                    />
                  </div>
                  {importError && <p className="text-xs text-red-400">{importError}</p>}
                  {importSuccess && <p className="text-xs text-emerald-400">{importSuccess}</p>}
                </div>

                <div className="p-5 rounded-lg bg-[#101A2E] border border-white/10 space-y-3">
                  <h3 className="text-sm font-semibold text-[#F4F1EA]">Workspace Integrity & Reset</h3>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1.5 border-b border-white/8">
                      <span className="text-[#A7B4C9]">Active Project ID</span>
                      <span className="font-mono text-[#E8C96D]">{activeProject.id}</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-white/8">
                      <span className="text-[#A7B4C9]">Video Engine Mode</span>
                      <span className={`font-medium ${isConnected ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {statusBanner}
                      </span>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <span className="text-[#A7B4C9]">Reset Workspace Data</span>
                      <button
                        type="button"
                        onClick={onResetProjects}
                        className="text-amber-400 hover:underline font-medium cursor-pointer"
                      >
                        Restore UIPM Seed Productions
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'accounts' && (
            <div className="space-y-4">
              <div className="p-5 rounded-lg bg-[#101A2E] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-[#E8C96D] font-medium">Institutional Studio Workspace</div>
                  <h3 className="text-base font-semibold text-[#F4F1EA] mt-0.5">
                    Universal Institute of Professional Management — Film & Media Division
                  </h3>
                  <p className="text-xs text-[#A7B4C9] mt-1">
                    Primary Account: info@uipm-world.org · {statusBanner}
                  </p>
                </div>
                <span className="text-xs font-mono text-[#A7B4C9] shrink-0">RBAC Schema v1</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  {
                    role: 'Executive Showrunner',
                    access: 'Full project creation, production bible lock, MP4 sequence assembly',
                  },
                  {
                    role: 'Director & Cinematographer',
                    access: 'Scene Director, Storyboard Generator, Action Choreography, AI Video Generator',
                  },
                  {
                    role: 'Continuity Supervisor',
                    access: 'Character Bible locks, Dialogue review, Continuity Control audit sign-off',
                  },
                ].map((r) => (
                  <div key={r.role} className="p-4 rounded-lg bg-[#0F182B] border border-white/10 space-y-1.5">
                    <div className="text-xs font-semibold text-[#E8C96D]">{r.role}</div>
                    <p className="text-xs text-[#A7B4C9] leading-relaxed">{r.access}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
