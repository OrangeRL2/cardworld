// apps/web/src/profile/ProfileManager.ts

import { updateProgress } from '../net/api';
import type { GameProfile, ProgressPatch } from '../types/shared';
import { normalizeProfile } from '../types/shared';

export class ProfileManager {
  static normalize(profile: GameProfile): GameProfile {
    return normalizeProfile(profile);
  }

  static async applyProgress(patch: ProgressPatch): Promise<GameProfile> {
    return normalizeProfile(await updateProgress(patch));
  }
}
