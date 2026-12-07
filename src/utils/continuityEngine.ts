import {
  CharacterContinuityLockState,
  CharacterProfile,
  ContinuityFinding,
  FilmProject,
} from '../types/studio';

export const SOVEREIGN_ACCORD_CHARACTER_IDS = new Set([
  'char-elena',
  'char-thorne',
  'char-kael',
]);

export const CANONICAL_PORTRAIT_BY_ID: Record<string, string> = {
  'char-elena': '/src/assets/images/char_elena_vance_1796021708537.jpg',
  'char-thorne': '/src/assets/images/char_marcus_thorne_1796021708631.jpg',
};

export const COSMICON_EXCLUSIVE_PORTRAIT_URLS = new Set([
  '/api/assets/portraits/portrait_1796325853077_x0fiau.jpg',
]);

export const KAEL_KNOWN_OWN_PORTRAIT_URL =
  '/api/assets/portraits/portrait_1796316975999_bht1cw.png';

export function isCosmiconProject(project: Pick<FilmProject, 'id' | 'title'>): boolean {
  return /cosmicon/i.test(project.title) || /cosmicon/i.test(project.id);
}

export function isCosmiconCharacter(char: Pick<CharacterProfile, 'id' | 'name'>): boolean {
  return char.id === 'char-1796325857503' || /^cosmicon$/i.test(char.name.trim());
}

export function isBanditCharacter(char: Pick<CharacterProfile, 'id' | 'name' | 'role'>): boolean {
  return /bandit/i.test(char.name) || /bandit/i.test(char.role) || char.id.startsWith('char-cosmicon-bandit-');
}

export const COSMICON_DEFAULT_BANDITS: CharacterProfile[] = [
  {
    id: 'char-cosmicon-bandit-1',
    name: 'Bandit 1 (Lead Enforcer)',
    role: 'Antagonist — Armed Street Bandit Leader',
    ageAndBuild: '34, muscular build, scarred eyebrow, intimidating stance',
    visualLockPrompt:
      '34-year-old male street bandit leader with rugged jaw, short cropped dark hair, scarred left eyebrow, intense expression',
    wardrobeLock:
      'Distressed dark charcoal leather tactical vest over black hooded sweatshirt, fingerless tactical gloves, dark cargo trousers, combat boots',
    hairAndMakeupLock: 'Short cropped dark hair, faint grit and soot across cheekbones',
    vocalCadence: 'Gravelly, aggressive, clipped commands',
    psychologicalArc: 'Overconfident street enforcer who underestimates COSMICON until confronted.',
    keyProps: ['Crowbar'],
    continuityLock: createDefaultCharacterLockState(),
  },
  {
    id: 'char-cosmicon-bandit-2',
    name: 'Bandit 2 (Lookout)',
    role: 'Antagonist — Street Bandit Lookout',
    ageAndBuild: '29, lean agile build, restless posture',
    visualLockPrompt:
      '29-year-old lean male street bandit with narrow watchful eyes, faded black baseball cap worn backward, dark neck gaiter pulled below chin',
    wardrobeLock:
      'Weathered olive utility jacket over dark hoodie, worn denim jeans, scuffed dark sneakers',
    hairAndMakeupLock: 'Short buzzed sides under backward cap, clean matte skin',
    vocalCadence: 'Fast, nervous, sharp whispered warnings',
    psychologicalArc: 'Alert lookout quick to panic when COSMICON arrives.',
    keyProps: ['Handheld Radio'],
    continuityLock: createDefaultCharacterLockState(),
  },
  {
    id: 'char-cosmicon-bandit-3',
    name: 'Bandit 3 (Striker)',
    role: 'Antagonist — Heavy Street Bandit',
    ageAndBuild: '37, broad-shouldered, heavy frame',
    visualLockPrompt:
      '37-year-old broad-shouldered street bandit with shaved head, thick dark goatee, stern brow',
    wardrobeLock:
      'Heavy matte-black bomber jacket over gray thermal shirt, dark work pants, black boots',
    hairAndMakeupLock: 'Clean-shaven scalp, trimmed dark goatee',
    vocalCadence: 'Deep, blunt, monosyllabic grunts and threats',
    psychologicalArc: 'Relies on brute intimidation before being neutralized.',
    keyProps: ['Heavy Duffel Bag'],
    continuityLock: createDefaultCharacterLockState(),
  },
];

export function createDefaultCharacterLockState(
  timestamp = '2026-01-01T00:00:00.000Z'
): CharacterContinuityLockState {
  return {
    isLocked: true,
    identityLocked: true,
    appearanceLocked: true,
    wardrobeLocked: true,
    voicePersonalityLocked: true,
    lockedAt: timestamp,
  };
}

export function resolveCharacterLockState(
  char: CharacterProfile
): CharacterContinuityLockState {
  const existing = char.continuityLock;
  if (!existing) {
    return createDefaultCharacterLockState();
  }
  const isLocked = existing.isLocked !== false;
  return {
    isLocked,
    identityLocked: existing.identityLocked ?? isLocked,
    appearanceLocked: existing.appearanceLocked ?? isLocked,
    wardrobeLocked: existing.wardrobeLocked ?? isLocked,
    voicePersonalityLocked: existing.voicePersonalityLocked ?? isLocked,
    lockedAt: existing.lockedAt,
    lastUnlockedAt: existing.lastUnlockedAt,
  };
}

export function normalizeCosmiconProjectCast(
  project: FilmProject,
  registryCharacters: CharacterProfile[] = []
): FilmProject {
  if (!isCosmiconProject(project)) {
    return project;
  }

  // Never automatically include Dr. Elena Vance, Marcus Thorne, or Ambassador Julian Kael in COSMICON
  let characters = project.characters.filter(
    (char) => !SOVEREIGN_ACCORD_CHARACTER_IDS.has(char.id)
  );

  // Ensure COSMICON from registry/Bible is present with preserved profile & portrait
  const registryCosmicon = registryCharacters.find((c) => isCosmiconCharacter(c));
  if (registryCosmicon && !characters.some((c) => isCosmiconCharacter(c))) {
    characters = [{ ...registryCosmicon }, ...characters];
  }

  // Ensure COSMICON production has at least three locked bandits available for Scene 01 & scene cast selection
  const existingBandits = characters.filter((c) => isBanditCharacter(c));
  if (existingBandits.length < 3) {
    const needed = 3 - existingBandits.length;
    const existingIds = new Set(characters.map((c) => c.id));
    let added = 0;
    for (const templateBandit of COSMICON_DEFAULT_BANDITS) {
      if (added >= needed) break;
      if (!existingIds.has(templateBandit.id)) {
        characters.push({ ...templateBandit });
        existingIds.add(templateBandit.id);
        added += 1;
      }
    }
  }

  const validCharacterIds = new Set(characters.map((c) => c.id));
  const scenes = project.scenes.map((scene) => {
    const filteredIds = scene.characterIds.filter(
      (cid) => !SOVEREIGN_ACCORD_CHARACTER_IDS.has(cid) && validCharacterIds.has(cid)
    );
    return filteredIds.length === scene.characterIds.length
      ? scene
      : { ...scene, characterIds: filteredIds };
  });

  return {
    ...project,
    characters,
    scenes,
  };
}

export function repairCrossAssignedCharacterPortraits(
  characters: CharacterProfile[],
  registryCharacters: CharacterProfile[] = []
): CharacterProfile[] {
  const cosmiconPortraits = new Set<string>(COSMICON_EXCLUSIVE_PORTRAIT_URLS);
  const ownedUploadedPortraits = new Map<string, string>();

  const combined = [...registryCharacters, ...characters];
  for (const c of combined) {
    const url = c.portraitUrl?.trim();
    if (!url) continue;
    if (isCosmiconCharacter(c)) {
      cosmiconPortraits.add(url);
      ownedUploadedPortraits.set(url, c.id);
    }
  }

  for (const c of combined) {
    const url = c.portraitUrl?.trim();
    if (!url || !url.startsWith('/api/assets/portraits/')) continue;
    if (c.id === 'char-kael') continue;
    if (!ownedUploadedPortraits.has(url)) {
      ownedUploadedPortraits.set(url, c.id);
    }
  }

  let changed = false;
  const repaired = characters.map((char) => {
    // Preserve Dr. Elena Vance and Marcus Thorne canonical portraits unchanged
    const canonical = CANONICAL_PORTRAIT_BY_ID[char.id];
    if (canonical) {
      const current = char.portraitUrl?.trim();
      if (!current || cosmiconPortraits.has(current)) {
        changed = true;
        return { ...char, portraitUrl: canonical };
      }
      return char;
    }

    const url = char.portraitUrl?.trim();
    if (!url) return char;

    // COSMICON keeps its own reference sheet exclusively
    if (isCosmiconCharacter(char)) {
      return char;
    }

    // Never allow a non-COSMICON character (such as Ambassador Julian Kael) to hold COSMICON's reference sheet
    // or an uploaded portrait owned by a different character
    const ownerId = ownedUploadedPortraits.get(url);
    const isCrossAssigned =
      cosmiconPortraits.has(url) || (ownerId !== undefined && ownerId !== char.id);

    if (isCrossAssigned) {
      changed = true;
      const regKael =
        char.id === 'char-kael'
          ? registryCharacters.find((r) => r.id === 'char-kael')
          : undefined;
      const regKaelUrl = regKael?.portraitUrl?.trim();
      const validOwnKaelUrl =
        regKaelUrl &&
        !cosmiconPortraits.has(regKaelUrl) &&
        (!ownedUploadedPortraits.has(regKaelUrl) || ownedUploadedPortraits.get(regKaelUrl) === 'char-kael')
          ? regKaelUrl
          : undefined;

      const next: CharacterProfile = { ...char };
      if (validOwnKaelUrl) {
        next.portraitUrl = validOwnKaelUrl;
      } else {
        delete next.portraitUrl;
      }
      return next;
    }

    return char;
  });

  return changed ? repaired : characters;
}

export function normalizeProjectCharacterLocks(project: FilmProject): FilmProject {
  const cosmiconNormalized = normalizeCosmiconProjectCast(project);
  const portraitRepaired = repairCrossAssignedCharacterPortraits(cosmiconNormalized.characters);
  let changed =
    cosmiconNormalized !== project || portraitRepaired !== cosmiconNormalized.characters;
  const characters = portraitRepaired.map((char) => {
    const resolved = resolveCharacterLockState(char);
    if (
      !char.continuityLock ||
      char.continuityLock.isLocked !== resolved.isLocked ||
      char.continuityLock.identityLocked !== resolved.identityLocked ||
      char.continuityLock.appearanceLocked !== resolved.appearanceLocked ||
      char.continuityLock.wardrobeLocked !== resolved.wardrobeLocked ||
      char.continuityLock.voicePersonalityLocked !== resolved.voicePersonalityLocked
    ) {
      changed = true;
      return {
        ...char,
        continuityLock: resolved,
      };
    }
    return char;
  });

  return changed ? { ...cosmiconNormalized, characters } : cosmiconNormalized;
}

export function mergeProjectWithContinuityRegistry(
  project: FilmProject,
  registryCharacters: CharacterProfile[],
  options?: { populateIfEmpty?: boolean }
): FilmProject {
  if (!Array.isArray(registryCharacters) || registryCharacters.length === 0) {
    return normalizeProjectCharacterLocks(project);
  }

  const sanitizedRegistry = repairCrossAssignedCharacterPortraits(registryCharacters);
  const registryById = new Map(sanitizedRegistry.map((c) => [c.id, c]));
  const otherRegistryPortraits = new Map<string, string>();
  for (const r of sanitizedRegistry) {
    if (r.portraitUrl?.trim() && r.portraitUrl.startsWith('/api/assets/portraits/')) {
      otherRegistryPortraits.set(r.portraitUrl.trim(), r.id);
    }
  }

  const mergeSingleCharacter = (char: CharacterProfile): CharacterProfile => {
    const reg = registryById.get(char.id);
    if (!reg) return char;

    const localUrl = char.portraitUrl?.trim();
    const localBelongsToOther =
      Boolean(localUrl) &&
      !isCosmiconCharacter(char) &&
      (COSMICON_EXCLUSIVE_PORTRAIT_URLS.has(localUrl!) ||
        (otherRegistryPortraits.has(localUrl!) && otherRegistryPortraits.get(localUrl!) !== char.id));

    const effectivePortrait =
      reg.portraitUrl || (char.id === 'char-kael' || localBelongsToOther ? undefined : localUrl);

    const merged: CharacterProfile = {
      ...char,
      ...reg,
      continuityLock: reg.continuityLock ?? resolveCharacterLockState(char),
    };
    if (effectivePortrait) {
      merged.portraitUrl = effectivePortrait;
    } else {
      delete merged.portraitUrl;
    }
    return merged;
  };

  // COSMICON production: sync COSMICON + bandits, and never auto-include Sovereign Accord characters
  if (isCosmiconProject(project)) {
    const mergedCharacters = repairCrossAssignedCharacterPortraits(
      project.characters
        .filter((c) => !SOVEREIGN_ACCORD_CHARACTER_IDS.has(c.id))
        .map(mergeSingleCharacter),
      sanitizedRegistry
    );

    return normalizeProjectCharacterLocks(
      normalizeCosmiconProjectCast({ ...project, characters: mergedCharacters }, sanitizedRegistry)
    );
  }

  // Newly initialized Sovereign Accord or explicit populateIfEmpty: never auto-inject Sovereign Accord trio into unrelated new films
  if (project.characters.length === 0 && options?.populateIfEmpty === true) {
    const eligibleRegistryChars =
      project.id === 'proj-sovereign-accord'
        ? sanitizedRegistry
        : sanitizedRegistry.filter(
            (c) => !SOVEREIGN_ACCORD_CHARACTER_IDS.has(c.id) && !c.id.startsWith('mz-')
          );
    return normalizeProjectCharacterLocks({
      ...project,
      characters: repairCrossAssignedCharacterPortraits(
        eligibleRegistryChars.map((c) => ({ ...c })),
        sanitizedRegistry
      ),
    });
  }

  const mergedCharacters = project.characters.map(mergeSingleCharacter);

  // For the primary Sovereign Accord production, restore any permanent custom characters saved on the backend
  // if browser localStorage was cleared (excluding Meridian Zero / COSMICON / Bandit characters)
  if (project.id === 'proj-sovereign-accord') {
    const existingIds = new Set(mergedCharacters.map((c) => c.id));
    for (const reg of sanitizedRegistry) {
      if (
        !existingIds.has(reg.id) &&
        !reg.id.startsWith('mz-') &&
        !reg.id.startsWith('char-cosmicon-bandit-') &&
        !isCosmiconCharacter(reg) &&
        !isBanditCharacter(reg)
      ) {
        mergedCharacters.push({ ...reg });
      }
    }
  }

  return normalizeProjectCharacterLocks({
    ...project,
    characters: repairCrossAssignedCharacterPortraits(mergedCharacters, sanitizedRegistry),
  });
}

export function runContinuityAudit(project: FilmProject): {
  findings: ContinuityFinding[];
  healthPercent: number;
} {
  const findings: ContinuityFinding[] = [];
  let checksTotal = 0;
  let checksPassed = 0;

  // 1. Check every scene for continuity lock entry & spec completeness
  project.scenes.forEach((scene, index) => {
    const lock = project.continuityLocks.find((l) => l.sceneId === scene.id);

    checksTotal += 1;
    if (!lock) {
      findings.push({
        id: `audit-missing-lock-${scene.id}`,
        severity: 'Conflict',
        category: 'Props',
        sceneNumber: scene.sceneNumber,
        title: `Scene ${scene.sceneNumber} lacks a Continuity Lock record`,
        detail: `Create a continuity supervision lock for "${scene.slugline}" to freeze lighting Kelvin and wardrobe states.`,
      });
    } else if (lock.status === 'Conflict') {
      findings.push({
        id: `audit-lock-conflict-${scene.id}`,
        severity: 'Conflict',
        category: 'Props',
        sceneNumber: scene.sceneNumber,
        title: `Unresolved continuity conflict in Scene ${scene.sceneNumber}`,
        detail: lock.supervisorNote || 'Manual conflict flagged by Continuity Supervisor.',
      });
    } else if (lock.status === 'Review' || !lock.propsVerified || !lock.wardrobeVerified) {
      checksPassed += 0.5;
      findings.push({
        id: `audit-lock-review-${scene.id}`,
        severity: 'Review',
        category: !lock.propsVerified ? 'Props' : 'Wardrobe',
        sceneNumber: scene.sceneNumber,
        title: `Verification pending in Scene ${scene.sceneNumber}`,
        detail: lock.supervisorNote || 'Wardrobe or prop state awaiting supervisor sign-off.',
      });
    } else {
      checksPassed += 1;
      findings.push({
        id: `audit-lock-ok-${scene.id}`,
        severity: 'Verified',
        category: 'Lighting',
        sceneNumber: scene.sceneNumber,
        title: `Scene ${scene.sceneNumber} continuity locked (${lock.lightingKelvin})`,
        detail: `${lock.weatherState} · Wardrobe and props verified.`,
      });
    }

    // 2. Check camera/lens spec completeness
    checksTotal += 1;
    if (!scene.lensMm.trim() || !scene.cameraBody.trim() || !scene.lightingKey.trim()) {
      findings.push({
        id: `audit-cam-${scene.id}`,
        severity: 'Conflict',
        category: 'Camera Spec',
        sceneNumber: scene.sceneNumber,
        title: `Incomplete optical package on Scene ${scene.sceneNumber}`,
        detail: 'Camera body, focal length, or lighting key is missing in Scene Director.',
      });
    } else {
      checksPassed += 1;
    }

    // 3. Check time-of-day transition plausibility against previous scene
    if (index > 0) {
      const prev = project.scenes[index - 1];
      checksTotal += 1;
      if (prev.timeOfDay === 'NIGHT' && scene.timeOfDay === 'BLUE HOUR' && scene.transitionOut === 'Cut') {
        findings.push({
          id: `audit-time-${scene.id}`,
          severity: 'Review',
          category: 'Lighting',
          sceneNumber: scene.sceneNumber,
          title: `Abrupt Night-to-Blue-Hour shift from Scene ${prev.sceneNumber} to ${scene.sceneNumber}`,
          detail: 'Verify intended temporal jump or insert a Dissolve / title card.',
        });
        checksPassed += 0.5;
      } else {
        checksPassed += 1;
      }
    }

    // 4. Check dialogue speakers exist in Scene character roster
    const sceneDialogue = project.dialogue.filter((d) => d.sceneId === scene.id);
    sceneDialogue.forEach((line) => {
      checksTotal += 1;
      if (!scene.characterIds.includes(line.characterId)) {
        const speaker = project.characters.find((c) => c.id === line.characterId);
        findings.push({
          id: `audit-dlg-${line.id}`,
          severity: 'Conflict',
          category: 'Dialogue',
          sceneNumber: scene.sceneNumber,
          title: `${speaker?.name ?? 'Speaker'} has dialogue in Scene ${scene.sceneNumber} but is absent from Scene Cast`,
          detail: 'Add character to Scene Director cast list or reassign line in Dialogue Studio.',
        });
      } else {
        checksPassed += 1;
      }
    });
  });

  // 5. Check character continuity locks (Identity, Appearance, Wardrobe, Voice & Personality + Portrait)
  project.characters.forEach((char) => {
    const lockState = resolveCharacterLockState(char);
    checksTotal += 1;

    if (!lockState.isLocked) {
      checksPassed += 0.5;
      findings.push({
        id: `audit-char-unlocked-${char.id}`,
        severity: 'Review',
        category: 'Wardrobe',
        sceneNumber: 'Bible',
        title: `${char.name} continuity lock is currently UNLOCKED`,
        detail: 'Relock character continuity in Character Bible once edits are authorized to prevent cross-scene drift.',
      });
    } else if (
      !char.visualLockPrompt.trim() ||
      !char.wardrobeLock.trim() ||
      !char.hairAndMakeupLock.trim() ||
      !char.vocalCadence.trim()
    ) {
      checksPassed += 0.5;
      findings.push({
        id: `audit-char-${char.id}`,
        severity: 'Review',
        category: 'Wardrobe',
        sceneNumber: 'Bible',
        title: `${char.name} missing Identity, Appearance, Wardrobe, or Voice lock detail`,
        detail: 'Complete all Character Continuity Lock fields to keep every scene and shot consistent.',
      });
    } else {
      checksPassed += 1;
      findings.push({
        id: `audit-char-locked-${char.id}`,
        severity: 'Verified',
        category: 'Wardrobe',
        sceneNumber: 'Bible',
        title: `${char.name} continuity LOCKED${char.portraitUrl ? ' (Portrait Reference Bound)' : ''}`,
        detail: `Identity, appearance, wardrobe, and voice/personality locks active.${
          char.portraitUrl ? '' : ' Upload a portrait plate to bind facial identity reference.'
        }`,
      });
    }
  });

  const healthPercent = checksTotal === 0 ? 100 : Math.round((checksPassed / checksTotal) * 100);
  return { findings, healthPercent };
}

