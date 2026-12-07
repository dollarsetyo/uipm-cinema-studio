import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  User,
  X,
} from 'lucide-react';
import { CharacterProfile, FilmProject } from '../../types/studio';
import {
  attachCharacterPortraitContinuity,
  deleteCharacterContinuityRecord,
  deleteCharacterPortrait,
  saveAndLockCharacterContinuity,
  unlockCharacterContinuity,
  uploadCharacterPortrait,
} from '../../services/videoApi';
import {
  createDefaultCharacterLockState,
  resolveCharacterLockState,
} from '../../utils/continuityEngine';

interface CharacterBibleModuleProps {
  project: FilmProject;
  onUpdateProject: (updated: FilmProject) => void;
  onRegistryRefresh?: () => Promise<void> | void;
}

function areCharactersEqual(a: CharacterProfile, b: CharacterProfile): boolean {
  return (
    a.name === b.name &&
    a.role === b.role &&
    a.ageAndBuild === b.ageAndBuild &&
    (a.portraitUrl ?? '') === (b.portraitUrl ?? '') &&
    a.visualLockPrompt === b.visualLockPrompt &&
    a.wardrobeLock === b.wardrobeLock &&
    a.hairAndMakeupLock === b.hairAndMakeupLock &&
    a.vocalCadence === b.vocalCadence &&
    a.psychologicalArc === b.psychologicalArc &&
    a.keyProps.join('|') === b.keyProps.join('|')
  );
}

export const CharacterBibleModule: React.FC<CharacterBibleModuleProps> = ({
  project,
  onUpdateProject,
  onRegistryRefresh,
}) => {
  const [selectedId, setSelectedId] = useState<string>(project.characters[0]?.id ?? '');
  const [showAddForm, setShowAddForm] = useState(false);

  const [name, setName] = useState('');
  const [role, setRole] = useState('Supporting Principal');
  const [ageAndBuild, setAgeAndBuild] = useState('');
  const [visualLockPrompt, setVisualLockPrompt] = useState('');
  const [wardrobeLock, setWardrobeLock] = useState('');
  const [hairAndMakeupLock, setHairAndMakeupLock] = useState('');
  const [vocalCadence, setVocalCadence] = useState('');
  const [psychologicalArc, setPsychologicalArc] = useState('');
  const [newPortraitFile, setNewPortraitFile] = useState<File | null>(null);
  const [creatingCharacter, setCreatingCharacter] = useState(false);
  const [newCharacterError, setNewCharacterError] = useState<string | null>(null);

  const [uploadingPortraitForId, setUploadingPortraitForId] = useState<string | null>(null);
  const [portraitUploadError, setPortraitUploadError] = useState<string | null>(null);
  const [pendingUnlockForId, setPendingUnlockForId] = useState<string | null>(null);
  const [pendingSaveForId, setPendingSaveForId] = useState<string | null>(null);
  const [draftChar, setDraftChar] = useState<CharacterProfile | null>(null);
  const [syncingCharId, setSyncingCharId] = useState<string | null>(null);
  const portraitInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!project.characters.some((c) => c.id === selectedId)) {
      setSelectedId(project.characters[0]?.id ?? '');
    }
  }, [project.id, project.characters, selectedId]);

  const selectedChar = project.characters.find((c) => c.id === selectedId) ?? project.characters[0];
  const selectedLockState = selectedChar ? resolveCharacterLockState(selectedChar) : null;
  const isSelectedLocked = Boolean(selectedLockState?.isLocked);

  // Use staged draft while UNLOCKED so existing character data is never overwritten until user confirms SAVE & LOCK
  const activeEditChar = useMemo(() => {
    if (!selectedChar) return undefined;
    if (!isSelectedLocked && draftChar && draftChar.id === selectedChar.id) {
      return draftChar;
    }
    return selectedChar;
  }, [selectedChar, isSelectedLocked, draftChar]);

  const hasUnsavedDraftChanges = Boolean(
    selectedChar &&
      !isSelectedLocked &&
      draftChar &&
      draftChar.id === selectedChar.id &&
      !areCharactersEqual(selectedChar, draftChar)
  );

  useEffect(() => {
    setPortraitUploadError(null);
    setPendingUnlockForId((prev) => (prev === selectedChar?.id ? prev : null));
    setPendingSaveForId((prev) => (prev === selectedChar?.id ? prev : null));
    if (selectedChar && !resolveCharacterLockState(selectedChar).isLocked) {
      setDraftChar((prev) =>
        prev && prev.id === selectedChar.id
          ? prev
          : { ...selectedChar, keyProps: [...selectedChar.keyProps] }
      );
    } else {
      setDraftChar(null);
    }
  }, [selectedChar?.id, isSelectedLocked]);

  const handleAddCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || creatingCharacter) return;

    setCreatingCharacter(true);
    setNewCharacterError(null);

    try {
      let uploadedPortraitUrl: string | undefined;
      if (newPortraitFile) {
        const uploaded = await uploadCharacterPortrait(newPortraitFile);
        uploadedPortraitUrl = uploaded.portraitUrl;
      }

      const nowIso = new Date().toISOString();
      const newChar: CharacterProfile = {
        id: `char-${Date.now()}`,
        name: name.trim(),
        role: role.trim() || 'Supporting Principal',
        ageAndBuild: ageAndBuild.trim() || 'Adult, poised bearing',
        ...(uploadedPortraitUrl ? { portraitUrl: uploadedPortraitUrl } : {}),
        visualLockPrompt:
          visualLockPrompt.trim() ||
          'Cinematic studio portrait, realistic skin detail, Rembrandt lighting, deep navy backdrop',
        wardrobeLock: wardrobeLock.trim() || 'Tailored dark navy attire',
        hairAndMakeupLock:
          hairAndMakeupLock.trim() || 'Natural matte finish, clean grooming',
        vocalCadence:
          vocalCadence.trim() || 'Measured conversational pacing',
        psychologicalArc:
          psychologicalArc.trim() || 'Consistent dramatic arc and behavioral restraint.',
        keyProps: [],
        continuityLock: createDefaultCharacterLockState(nowIso),
      };

      const savedChar = await saveAndLockCharacterContinuity(newChar, true).catch(() => newChar);

      onUpdateProject({
        ...project,
        characters: [...project.characters, savedChar],
      });
      void onRegistryRefresh?.();
      setSelectedId(savedChar.id);
      setName('');
      setRole('Supporting Principal');
      setAgeAndBuild('');
      setVisualLockPrompt('');
      setWardrobeLock('');
      setHairAndMakeupLock('');
      setVocalCadence('');
      setPsychologicalArc('');
      setNewPortraitFile(null);
      setShowAddForm(false);
    } catch (err) {
      setNewCharacterError(
        err instanceof Error ? err.message : 'Unable to save new character.'
      );
    } finally {
      setCreatingCharacter(false);
    }
  };

  const handleUpdateDraft = (
    field: keyof CharacterProfile,
    value: string | string[] | undefined
  ) => {
    if (!selectedChar || isSelectedLocked) return;
    setDraftChar((prev) => {
      const base = prev && prev.id === selectedChar.id ? prev : { ...selectedChar };
      return {
        ...base,
        [field]: value,
      };
    });
  };

  const handleRequestToggleLock = (char: CharacterProfile) => {
    setSelectedId(char.id);
    setPortraitUploadError(null);
    const charLocked = resolveCharacterLockState(char).isLocked;
    if (charLocked) {
      setPendingSaveForId(null);
      setPendingUnlockForId(char.id);
    } else {
      setPendingUnlockForId(null);
      const currentDraft = draftChar && draftChar.id === char.id ? draftChar : char;
      if (!areCharactersEqual(char, currentDraft)) {
        setPendingSaveForId(char.id);
      } else {
        void commitSaveAndLock(currentDraft, char);
      }
    }
  };

  const handleConfirmUnlock = async () => {
    if (!selectedChar) return;
    setSyncingCharId(selectedChar.id);
    setPortraitUploadError(null);
    try {
      const prev = resolveCharacterLockState(selectedChar);
      const nowIso = new Date().toISOString();
      const serverUnlocked = await unlockCharacterContinuity(selectedChar).catch(() => ({
        ...selectedChar,
        continuityLock: {
          isLocked: false,
          identityLocked: false,
          appearanceLocked: false,
          wardrobeLocked: false,
          voicePersonalityLocked: false,
          lockedAt: prev.lockedAt,
          lastUnlockedAt: nowIso,
        },
      }));

      setDraftChar({ ...serverUnlocked, keyProps: [...serverUnlocked.keyProps] });
      onUpdateProject({
        ...project,
        characters: project.characters.map((c) =>
          c.id === selectedChar.id ? serverUnlocked : c
        ),
      });
      void onRegistryRefresh?.();
      setPendingUnlockForId(null);
    } finally {
      setSyncingCharId(null);
    }
  };

  const commitSaveAndLock = async (
    targetDraft: CharacterProfile,
    baseChar: CharacterProfile | undefined = selectedChar
  ) => {
    if (!baseChar) return;
    setSyncingCharId(baseChar.id);
    setPortraitUploadError(null);
    try {
      const prev = resolveCharacterLockState(baseChar);
      const nowIso = new Date().toISOString();
      const candidate: CharacterProfile = {
        ...targetDraft,
        continuityLock: {
          ...createDefaultCharacterLockState(nowIso),
          lastUnlockedAt: prev.lastUnlockedAt,
        },
      };

      const persisted = await saveAndLockCharacterContinuity(candidate, true);
      const previousPortrait = baseChar.portraitUrl;

      const updatedCharacters = project.characters.map((c) =>
        c.id === baseChar.id ? persisted : c
      );
      onUpdateProject({
        ...project,
        characters: updatedCharacters,
      });

      if (
        previousPortrait &&
        previousPortrait !== persisted.portraitUrl &&
        previousPortrait.startsWith('/api/assets/portraits/') &&
        !updatedCharacters.some((c) => c.portraitUrl === previousPortrait)
      ) {
        void deleteCharacterPortrait(previousPortrait).catch(() => {});
      }

      setDraftChar(null);
      setPendingSaveForId(null);
      void onRegistryRefresh?.();
    } catch (err) {
      setPortraitUploadError(
        err instanceof Error ? err.message : 'Unable to save character continuity lock.'
      );
    } finally {
      setSyncingCharId(null);
    }
  };

  const handleSaveAndLockClick = () => {
    if (!selectedChar || !activeEditChar) return;
    if (!areCharactersEqual(selectedChar, activeEditChar)) {
      setPendingSaveForId(selectedChar.id);
      return;
    }
    void commitSaveAndLock(activeEditChar);
  };

  const handleDiscardDraftChanges = () => {
    if (!selectedChar) return;
    if (
      draftChar?.portraitUrl &&
      draftChar.portraitUrl !== selectedChar.portraitUrl &&
      draftChar.portraitUrl.startsWith('/api/assets/portraits/') &&
      !project.characters.some((c) => c.portraitUrl === draftChar.portraitUrl)
    ) {
      void deleteCharacterPortrait(draftChar.portraitUrl).catch(() => {});
    }
    setDraftChar({ ...selectedChar, keyProps: [...selectedChar.keyProps] });
    setPendingSaveForId(null);
    setPortraitUploadError(null);
  };

  const handleDeleteChar = async (charId: string) => {
    const targetChar = project.characters.find((c) => c.id === charId);
    if (!targetChar || resolveCharacterLockState(targetChar).isLocked) return;

    await deleteCharacterContinuityRecord(charId).catch(() => {});

    const remaining = project.characters.filter((c) => c.id !== charId);
    onUpdateProject({
      ...project,
      characters: remaining,
    });
    if (
      targetChar.portraitUrl &&
      targetChar.portraitUrl.startsWith('/api/assets/portraits/') &&
      !remaining.some((c) => c.portraitUrl === targetChar.portraitUrl)
    ) {
      void deleteCharacterPortrait(targetChar.portraitUrl).catch(() => {});
    }
    if (selectedId === charId) {
      setSelectedId(remaining[0]?.id ?? '');
    }
    void onRegistryRefresh?.();
  };

  const triggerPortraitUpload = () => {
    if (!selectedChar || !activeEditChar) return;
    if (activeEditChar.portraitUrl && isSelectedLocked) {
      setPortraitUploadError(
        'Character portrait is LOCKED. Toggle UNLOCKED first to replace the portrait.'
      );
      return;
    }
    setPortraitUploadError(null);
    portraitInputRef.current?.click();
  };

  const handlePortraitFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedChar || !activeEditChar) return;

    const targetCharId = selectedChar.id;
    const hasExistingPortrait = Boolean(activeEditChar.portraitUrl);

    if (hasExistingPortrait && isSelectedLocked) {
      setPortraitUploadError(
        'Character portrait is LOCKED. Toggle UNLOCKED before replacing.'
      );
      return;
    }

    setUploadingPortraitForId(targetCharId);
    setPortraitUploadError(null);

    try {
      const uploaded = await uploadCharacterPortrait(file);

      if (!selectedChar.portraitUrl && isSelectedLocked) {
        // Assigning a portrait to a previously unassigned character attaches & locks immediately on the server
        const persisted = await attachCharacterPortraitContinuity(
          selectedChar,
          uploaded.portraitUrl,
          true
        );
        onUpdateProject({
          ...project,
          characters: project.characters.map((c) =>
            c.id === targetCharId ? persisted : c
          ),
        });
        void onRegistryRefresh?.();
      } else {
        // Unlocked mode: stage replacement portrait in draft until user confirms SAVE & LOCK
        if (
          draftChar?.portraitUrl &&
          draftChar.portraitUrl !== selectedChar.portraitUrl &&
          draftChar.portraitUrl !== uploaded.portraitUrl &&
          draftChar.portraitUrl.startsWith('/api/assets/portraits/') &&
          !project.characters.some((c) => c.portraitUrl === draftChar.portraitUrl)
        ) {
          void deleteCharacterPortrait(draftChar.portraitUrl).catch(() => {});
        }
        setDraftChar((prev) => {
          const base = prev && prev.id === targetCharId ? prev : { ...selectedChar };
          return { ...base, portraitUrl: uploaded.portraitUrl };
        });
      }
    } catch (err) {
      setPortraitUploadError(
        err instanceof Error ? err.message : 'Unable to upload character portrait.'
      );
    } finally {
      setUploadingPortraitForId((current) => (current === targetCharId ? null : current));
    }
  };

  const handleRemovePortrait = () => {
    if (!selectedChar || !activeEditChar || !activeEditChar.portraitUrl) return;
    if (isSelectedLocked) {
      setPortraitUploadError(
        'Character portrait is LOCKED. Toggle UNLOCKED first to remove it.'
      );
      return;
    }
    setPortraitUploadError(null);
    setDraftChar((prev) => {
      const base = prev && prev.id === selectedChar.id ? prev : { ...selectedChar };
      return { ...base, portraitUrl: undefined };
    });
  };

  const isUploadingSelected = Boolean(
    selectedChar && uploadingPortraitForId === selectedChar.id
  );
  const isSyncingSelected = Boolean(selectedChar && syncingCharId === selectedChar.id);

  return (
    <div className="space-y-6">
      <input
        ref={portraitInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={handlePortraitFileChange}
        className="hidden"
        aria-label="Upload character portrait image"
      />

      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#E8C96D]">
            Character Bible &amp; Continuity Locks
          </h2>
          <p className="text-xs text-[#A7B4C9] mt-0.5">
            Locked characters permanently preserve facial identity, appearance, wardrobe, voice, and portrait references across Scene Director, page refreshes, new projects, and AIport MiniMax H3 video generation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showAddForm ? 'Close Form' : 'Add Character'}</span>
        </button>
      </div>

      {/* Add Character Inline Drawer */}
      {showAddForm && (
        <form
          onSubmit={handleAddCharacter}
          className="p-5 rounded-xl bg-[#0B1324] border border-[#D4AF37]/30 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#E8C96D]">New Character Profile</h3>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
              <Lock className="w-2.5 h-2.5" />
              <span>AUTO-LOCKED &amp; PERSISTED ON SAVE</span>
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Character Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Minister Henrik Lind"
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Role in Story</label>
              <input
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">Age, Build &amp; Proportions</label>
              <input
                type="text"
                value={ageAndBuild}
                onChange={(e) => setAgeAndBuild(e.target.value)}
                placeholder="e.g., 54, tall, silver-haired, upright"
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">
                Character Identity Lock (Face, Skin, Eyes)
              </label>
              <input
                type="text"
                value={visualLockPrompt}
                onChange={(e) => setVisualLockPrompt(e.target.value)}
                placeholder="Facial structure, skin tone, eye color, distinctive features..."
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">
                Wardrobe &amp; Accessories Lock
              </label>
              <input
                type="text"
                value={wardrobeLock}
                onChange={(e) => setWardrobeLock(e.target.value)}
                placeholder="Approved costume, clothing colors, jewelry, insignia..."
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">
                Appearance &amp; Hair Lock
              </label>
              <input
                type="text"
                value={hairAndMakeupLock}
                onChange={(e) => setHairAndMakeupLock(e.target.value)}
                placeholder="Hairstyle, hair color, grooming..."
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">
                Voice, Accent &amp; Cadence Lock
              </label>
              <input
                type="text"
                value={vocalCadence}
                onChange={(e) => setVocalCadence(e.target.value)}
                placeholder="Vocal tone, accent, pacing..."
                className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A7B4C9] mb-1">
                Character Portrait (JPG/PNG/WEBP)
              </label>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={(e) => setNewPortraitFile(e.target.files?.[0] ?? null)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#080E1B] border border-white/12 text-[11px] text-[#A7B4C9] file:mr-2 file:px-2 file:py-1 file:rounded file:border-0 file:bg-[#142038] file:text-[#E8C96D] file:text-[11px] cursor-pointer"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-[#A7B4C9] mb-1">
              Personality &amp; Behavioral Traits Lock
            </label>
            <input
              type="text"
              value={psychologicalArc}
              onChange={(e) => setPsychologicalArc(e.target.value)}
              placeholder="Core personality traits, temperament, and dramatic arc..."
              className="w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA]"
            />
          </div>
          {newCharacterError && (
            <div className="text-xs text-red-300 bg-red-950/50 border border-red-500/35 rounded-lg px-3 py-2">
              {newCharacterError}
            </div>
          )}
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 text-xs text-[#A7B4C9] hover:text-[#F4F1EA] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingCharacter}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#D4AF37] text-[#060911] cursor-pointer disabled:opacity-60"
            >
              {creatingCharacter && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{creatingCharacter ? 'Saving & Locking...' : 'Save Character to Bible'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Main Split: Cast Roster + Detailed Inspector */}
      {project.characters.length === 0 ? (
        <div className="p-10 rounded-xl bg-[#0B1324] border border-white/10 text-center space-y-3">
          <p className="text-sm text-[#A7B4C9]">No characters defined for this film project yet.</p>
          <button
            type="button"
            onClick={() => setShowAddForm(true)}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-[#060911] bg-[#D4AF37] cursor-pointer"
          >
            Create First Character
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Roster Column */}
          <div className="lg:col-span-4 space-y-3">
            {project.characters.map((char) => {
              const isSelected = selectedChar?.id === char.id;
              const charLock = resolveCharacterLockState(char);
              return (
                <div
                  key={char.id}
                  className={`w-full p-3.5 rounded-xl border transition-colors flex items-center gap-3.5 ${
                    isSelected
                      ? 'bg-[#142038] border-[#D4AF37]/50'
                      : 'bg-[#0B1324] border-white/10 hover:border-white/25'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(char.id)}
                    className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="w-14 h-16 rounded-lg overflow-hidden bg-[#060911] border border-white/10 shrink-0 flex items-center justify-center">
                      {char.portraitUrl ? (
                        <img
                          key={`${char.id}:${char.portraitUrl}`}
                          src={char.portraitUrl}
                          alt={char.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-6 h-6 text-[#D4AF37]/70" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[#F4F1EA] truncate">{char.name}</div>
                      <div className="text-xs text-[#E8C96D] truncate mt-0.5">{char.role}</div>
                      <div className="text-[11px] text-[#6F7E97] truncate mt-0.5">{char.ageAndBuild}</div>
                    </div>
                  </button>

                  {/* Visible Lock / Unlock Toggle Button for Every Character */}
                  <button
                    type="button"
                    data-testid={`roster-lock-toggle-${char.id}`}
                    onClick={() => handleRequestToggleLock(char)}
                    disabled={syncingCharId === char.id}
                    aria-pressed={charLock.isLocked}
                    title={
                      charLock.isLocked
                        ? `Click to unlock ${char.name} for editing`
                        : `Click to save & lock ${char.name}`
                    }
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono font-semibold shrink-0 border transition-colors cursor-pointer ${
                      charLock.isLocked
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25'
                        : 'bg-amber-500/20 text-amber-200 border-amber-500/45 hover:bg-amber-500/30'
                    }`}
                  >
                    {charLock.isLocked ? (
                      <Lock className="w-2.5 h-2.5" />
                    ) : (
                      <Unlock className="w-2.5 h-2.5" />
                    )}
                    <span>{charLock.isLocked ? 'LOCKED' : 'UNLOCKED'}</span>
                  </button>
                </div>
              );
            })}
          </div>

          {/* Character Bible Inspector */}
          {selectedChar && activeEditChar && selectedLockState && (
            <div className="lg:col-span-8 bg-[#0B1324] border border-white/10 rounded-xl overflow-hidden">
              <div className="grid grid-cols-1 md:grid-cols-12">
                <div className="md:col-span-4 bg-[#060911] min-h-[260px] relative flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-white/10 overflow-hidden">
                  {activeEditChar.portraitUrl ? (
                    <>
                      <img
                        key={`${activeEditChar.id}:${activeEditChar.portraitUrl}`}
                        src={activeEditChar.portraitUrl}
                        alt={activeEditChar.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover flex-1"
                      />
                      <div className="w-full p-2.5 bg-[#060911]/95 border-t border-white/10 space-y-1.5">
                        <div className="flex items-center justify-center gap-1 text-[10px] font-mono text-[#A7B4C9]">
                          {isSelectedLocked ? (
                            <>
                              <Lock className="w-3 h-3 text-emerald-400" />
                              <span className="text-emerald-300">Primary Face Reference Locked</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3 h-3 text-amber-300" />
                              <span className="text-amber-200">Portrait Unlocked for Edit</span>
                            </>
                          )}
                        </div>
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={triggerPortraitUpload}
                            disabled={isUploadingSelected || isSelectedLocked}
                            title={
                              isSelectedLocked
                                ? 'Toggle UNLOCKED to replace portrait'
                                : 'Replace character portrait'
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-medium text-[#E8C96D] bg-[#142038] border border-[#D4AF37]/35 hover:border-[#D4AF37] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            {isUploadingSelected ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3 h-3" />
                            )}
                            <span>{isUploadingSelected ? 'Uploading...' : 'Replace'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleRemovePortrait}
                            disabled={isUploadingSelected || isSelectedLocked}
                            title={
                              isSelectedLocked
                                ? 'Toggle UNLOCKED to remove portrait'
                                : 'Remove character portrait'
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-medium text-red-300 bg-[#142038] border border-white/10 hover:border-red-400/50 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            <X className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="p-6 text-center space-y-2.5">
                      <User className="w-12 h-12 text-[#D4AF37]/60 mx-auto" />
                      <div className="font-display text-sm text-[#E8C96D]">{activeEditChar.name}</div>
                      <div className="text-[11px] text-[#6F7E97]">Portrait Plate Unassigned</div>
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={triggerPortraitUpload}
                          disabled={isUploadingSelected}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[11px] font-semibold tracking-wider uppercase text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
                        >
                          {isUploadingSelected ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>{isUploadingSelected ? 'Uploading...' : 'UPLOAD PORTRAIT'}</span>
                        </button>
                      </div>
                      <div className="text-[10px] text-[#6F7E97]">JPG, JPEG, PNG, or WEBP</div>
                    </div>
                  )}
                  {portraitUploadError && (
                    <div
                      role="alert"
                      className="w-full px-3 py-2 bg-red-950/70 border-t border-red-500/40 text-[11px] text-red-200 text-center"
                    >
                      {portraitUploadError}
                    </div>
                  )}
                </div>

                <div className="md:col-span-8 p-6 space-y-4">
                  {/* Top Inspector Bar + Lock / Unlock Toggle + SAVE & LOCK Controls */}
                  <div className="space-y-3 border-b border-white/8 pb-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex-1 min-w-[200px] space-y-1">
                        <input
                          type="text"
                          value={activeEditChar.name}
                          readOnly={isSelectedLocked}
                          onChange={(e) => handleUpdateDraft('name', e.target.value)}
                          className={`w-full bg-transparent font-display text-xl font-bold text-[#F4F1EA] focus:outline-none ${
                            isSelectedLocked
                              ? 'cursor-default'
                              : 'focus:text-[#E8C96D] border-b border-dashed border-[#D4AF37]/40 pb-0.5'
                          }`}
                        />
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#A7B4C9]">
                          <span>{activeEditChar.role}</span>
                          <span aria-hidden="true">·</span>
                          <span>{activeEditChar.ageAndBuild}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* Primary Visible Toggle Button: LOCKED / UNLOCKED */}
                        <button
                          type="button"
                          data-testid="character-lock-status"
                          onClick={() => handleRequestToggleLock(selectedChar)}
                          disabled={isSyncingSelected}
                          aria-pressed={isSelectedLocked}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                            isSelectedLocked
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                              : 'bg-amber-500/20 text-amber-200 border-amber-500/45 hover:bg-amber-500/30'
                          }`}
                        >
                          {isSelectedLocked ? (
                            <ShieldCheck className="w-3.5 h-3.5" />
                          ) : (
                            <ShieldAlert className="w-3.5 h-3.5" />
                          )}
                          <span>{isSelectedLocked ? 'LOCKED' : 'UNLOCKED'}</span>
                        </button>

                        {!isSelectedLocked && (
                          <>
                            <button
                              type="button"
                              onClick={handleSaveAndLockClick}
                              disabled={isSyncingSelected}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-semibold text-[#060911] bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
                            >
                              {isSyncingSelected ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Save className="w-3.5 h-3.5" />
                              )}
                              <span>SAVE &amp; LOCK</span>
                            </button>
                            {hasUnsavedDraftChanges && (
                              <button
                                type="button"
                                onClick={handleDiscardDraftChanges}
                                disabled={isSyncingSelected}
                                className="px-2.5 py-1.5 rounded-md text-[11px] text-[#A7B4C9] bg-[#080E1B] border border-white/15 hover:text-[#F4F1EA] cursor-pointer"
                              >
                                Discard
                              </button>
                            )}
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleDeleteChar(selectedChar.id)}
                          disabled={isSelectedLocked}
                          title={
                            isSelectedLocked
                              ? 'Toggle UNLOCKED to delete character'
                              : 'Delete character'
                          }
                          className="p-1.5 text-[#6F7E97] hover:text-red-400 rounded-lg cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                          aria-label="Delete character"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Deliberate Unlock Confirmation Banner */}
                    {isSelectedLocked && pendingUnlockForId === selectedChar.id && (
                      <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-amber-200">
                          Unlock <strong>{selectedChar.name}</strong> for editing? Saved character data and portrait remain protected until you confirm <strong>SAVE &amp; LOCK</strong>.
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPendingUnlockForId(null)}
                            className="px-2.5 py-1 rounded bg-[#080E1B] border border-white/15 text-[11px] text-[#A7B4C9] hover:text-[#F4F1EA] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleConfirmUnlock()}
                            disabled={isSyncingSelected}
                            className="px-2.5 py-1 rounded bg-amber-400 text-[#060911] text-[11px] font-semibold hover:brightness-110 cursor-pointer"
                          >
                            Confirm Unlock
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Explicit Confirmation Before Overwriting Existing Character Data on SAVE & LOCK */}
                    {!isSelectedLocked && pendingSaveForId === selectedChar.id && (
                      <div className="p-3 rounded-lg bg-[#142038] border border-[#D4AF37]/45 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-[#F4F1EA]">
                          Save updated continuity profile for <strong>{activeEditChar.name}</strong> and seal as <strong>LOCKED</strong>? This updates permanent storage.
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPendingSaveForId(null)}
                            className="px-2.5 py-1 rounded bg-[#080E1B] border border-white/15 text-[11px] text-[#A7B4C9] hover:text-[#F4F1EA] cursor-pointer"
                          >
                            Keep Editing
                          </button>
                          <button
                            type="button"
                            onClick={handleDiscardDraftChanges}
                            className="px-2.5 py-1 rounded bg-[#080E1B] border border-white/15 text-[11px] text-red-300 hover:border-red-400/50 cursor-pointer"
                          >
                            Discard Changes
                          </button>
                          <button
                            type="button"
                            onClick={() => void commitSaveAndLock(activeEditChar)}
                            disabled={isSyncingSelected}
                            className="px-3 py-1 rounded bg-gradient-to-r from-[#E8C96D] to-[#D4AF37] text-[#060911] text-[11px] font-semibold hover:brightness-110 cursor-pointer"
                          >
                            Confirm Save &amp; Lock
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 4-Domain Continuity Lock Status Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { label: 'Identity Lock', locked: selectedLockState.identityLocked },
                        { label: 'Appearance Lock', locked: selectedLockState.appearanceLocked },
                        { label: 'Wardrobe Lock', locked: selectedLockState.wardrobeLocked },
                        { label: 'Voice & Trait Lock', locked: selectedLockState.voicePersonalityLocked },
                      ].map((pillar) => (
                        <div
                          key={pillar.label}
                          className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-mono flex items-center justify-between gap-1 ${
                            pillar.locked
                              ? 'bg-[#080E1B] border-emerald-500/25 text-emerald-300'
                              : 'bg-amber-950/25 border-amber-500/35 text-amber-200'
                          }`}
                        >
                          <span className="truncate">{pillar.label}</span>
                          {pillar.locked ? (
                            <Lock className="w-2.5 h-2.5 shrink-0" />
                          ) : (
                            <Unlock className="w-2.5 h-2.5 shrink-0" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#A7B4C9] mb-1">
                          Role &amp; Dramatic Function
                        </label>
                        <input
                          type="text"
                          value={activeEditChar.role}
                          readOnly={isSelectedLocked}
                          onChange={(e) => handleUpdateDraft('role', e.target.value)}
                          className={`w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] focus:outline-none ${
                            isSelectedLocked ? 'opacity-80 cursor-default' : 'focus:border-[#D4AF37]'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#E8C96D] mb-1">
                          Appearance Lock · Age &amp; Body Proportions
                        </label>
                        <input
                          type="text"
                          value={activeEditChar.ageAndBuild}
                          readOnly={isSelectedLocked}
                          onChange={(e) => handleUpdateDraft('ageAndBuild', e.target.value)}
                          className={`w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] focus:outline-none ${
                            isSelectedLocked ? 'opacity-80 cursor-default' : 'focus:border-[#D4AF37]'
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#E8C96D] mb-1">
                        Character Identity Lock (Face, Structure, Skin Tone, Eyes, Features)
                      </label>
                      <textarea
                        rows={2}
                        value={activeEditChar.visualLockPrompt}
                        readOnly={isSelectedLocked}
                        onChange={(e) => handleUpdateDraft('visualLockPrompt', e.target.value)}
                        className={`w-full p-2.5 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] focus:outline-none ${
                          isSelectedLocked ? 'opacity-80 cursor-default' : 'focus:border-[#D4AF37]'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#E8C96D] mb-1">
                        Wardrobe Lock (Approved Costume, Colors, Jewelry &amp; Accessories)
                      </label>
                      <input
                        type="text"
                        value={activeEditChar.wardrobeLock}
                        readOnly={isSelectedLocked}
                        onChange={(e) => handleUpdateDraft('wardrobeLock', e.target.value)}
                        className={`w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] focus:outline-none ${
                          isSelectedLocked ? 'opacity-80 cursor-default' : 'focus:border-[#D4AF37]'
                        }`}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#A7B4C9] mb-1">
                          Appearance Lock · Hair &amp; Makeup
                        </label>
                        <input
                          type="text"
                          value={activeEditChar.hairAndMakeupLock}
                          readOnly={isSelectedLocked}
                          onChange={(e) => handleUpdateDraft('hairAndMakeupLock', e.target.value)}
                          className={`w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] focus:outline-none ${
                            isSelectedLocked ? 'opacity-80 cursor-default' : 'focus:border-[#D4AF37]'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#A7B4C9] mb-1">
                          Voice &amp; Personality Lock · Vocal Cadence &amp; Accent
                        </label>
                        <input
                          type="text"
                          value={activeEditChar.vocalCadence}
                          readOnly={isSelectedLocked}
                          onChange={(e) => handleUpdateDraft('vocalCadence', e.target.value)}
                          className={`w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] focus:outline-none ${
                            isSelectedLocked ? 'opacity-80 cursor-default' : 'focus:border-[#D4AF37]'
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#A7B4C9] mb-1">
                        Voice &amp; Personality Lock · Behavioral Traits &amp; Psychological Arc
                      </label>
                      <textarea
                        rows={2}
                        value={activeEditChar.psychologicalArc}
                        readOnly={isSelectedLocked}
                        onChange={(e) => handleUpdateDraft('psychologicalArc', e.target.value)}
                        className={`w-full p-2.5 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] focus:outline-none ${
                          isSelectedLocked ? 'opacity-80 cursor-default' : 'focus:border-[#D4AF37]'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#A7B4C9] mb-1">
                        Wardrobe Lock · Signature Props (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={activeEditChar.keyProps.join(', ')}
                        readOnly={isSelectedLocked}
                        onChange={(e) =>
                          handleUpdateDraft(
                            'keyProps',
                            e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean)
                          )
                        }
                        className={`w-full px-3 py-2 rounded-lg bg-[#080E1B] border border-white/12 text-xs text-[#F4F1EA] focus:outline-none ${
                          isSelectedLocked ? 'opacity-80 cursor-default' : 'focus:border-[#D4AF37]'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
