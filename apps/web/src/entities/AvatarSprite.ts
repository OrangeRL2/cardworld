import {
  Assets,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  Texture
} from 'pixi.js';

import type {
  AvatarLoadout,
  AvatarPartsManifest
} from '../types/shared';

import { normalizeAvatarLoadout } from '../types/shared';

type Direction = 'down' | 'up' | 'left' | 'right';

type AvatarLayerGroup =
  | 'bodies'
  | 'faces'
  | 'bottoms'
  | 'hair'
  | 'outfits'
  | 'accessories';

interface AvatarLayer {
  base: Texture;
  sprite: Sprite;
}

interface AvatarLayerRequest {
  group: AvatarLayerGroup;
  id: string;
}

const AVATAR_MANIFEST_PATH = '/assets/avatar/manifests/avatar-parts.json';

// NPC-style avatar sizing.
// NPC sprites in PixiGame are anchored at (0.5, 1), so the local origin is the feet.
const AVATAR_RENDER_SCALE = 1;
const AVATAR_FRAME_WIDTH = 32;
const AVATAR_FRAME_HEIGHT = 48;

// Match the NPC label behavior: label sits just above the sprite.
const NAME_LABEL_Y = -(AVATAR_FRAME_HEIGHT * AVATAR_RENDER_SCALE) - 4;

// Stronger NPC-like ground shadow beneath the avatar feet.
const SHADOW_RADIUS_X = 10;
const SHADOW_RADIUS_Y = 5;
const SHADOW_ALPHA = 0.10;

let manifestPromise: Promise<AvatarPartsManifest> | null = null;

function loadManifest(): Promise<AvatarPartsManifest> {
  manifestPromise ??= fetch(AVATAR_MANIFEST_PATH).then((response) => {
    if (!response.ok) {
      throw new Error(`Failed to load avatar manifest: ${AVATAR_MANIFEST_PATH}`);
    }

    return response.json() as Promise<AvatarPartsManifest>;
  });

  return manifestPromise;
}

function avatarKey(avatar: AvatarLoadout): string {
  return JSON.stringify(normalizeAvatarLoadout(avatar));
}

export class AvatarSprite extends Container {
  private avatar: AvatarLoadout;
  private avatarKey: string;

  private layers: AvatarLayer[] = [];
  private elapsedSeconds = 0;
  private moving = false;
  private direction: Direction = 'down';

  private shadow = new Graphics();
  private layerContainer = new Container();
  private nameLabel: Text;

  constructor(
    public userId: string,
    displayName: string,
    avatar: AvatarLoadout
  ) {
    super();

    this.avatar = normalizeAvatarLoadout(avatar);
    this.avatarKey = avatarKey(this.avatar);

    this.drawShadow();

    // NPC-style anchoring:
    // The avatar's local origin is now the feet, exactly like Sprite.anchor.set(0.5, 1).
    // This makes the player visually line up with NPCs and furniture placement better.
    this.layerContainer.scale.set(AVATAR_RENDER_SCALE);
    this.layerContainer.pivot.set(AVATAR_FRAME_WIDTH / 2, AVATAR_FRAME_HEIGHT);

    this.nameLabel = new Text({
      text: displayName?.trim() || 'Orange',
      style: {
        fill: 0xffffff,
        fontSize: 11,
        stroke: {
          color: 0x000000,
          width: 3
        }
      }
    });

    this.nameLabel.anchor.set(0.5, 1);
    this.nameLabel.y = NAME_LABEL_Y;

    // Render order:
    // shadow -> avatar layers -> name label
    this.addChild(this.shadow, this.layerContainer, this.nameLabel);

    void this.setAvatar(this.avatar);
  }

  async setAvatar(nextAvatar: AvatarLoadout): Promise<void> {
    this.avatar = normalizeAvatarLoadout(nextAvatar);
    this.avatarKey = avatarKey(this.avatar);

    const manifest = await loadManifest();
    const layerRequests = this.getLayerRequests();
    const nextLayers: AvatarLayer[] = [];

    for (const request of layerRequests) {
      const part = manifest[request.group].find((item) => item.id === request.id);
      if (!part) continue;

      const texture = await Assets.load<Texture>(part.path);
      const sprite = new Sprite(texture);

      // Keep each layer behaving like a normal NPC-sized sprite frame.
      sprite.x = 0;
      sprite.y = 0;

      nextLayers.push({
        base: texture,
        sprite
      });
    }

    this.layerContainer.removeChildren();
    this.layers = nextLayers;

    for (const layer of this.layers) {
      this.layerContainer.addChild(layer.sprite);
    }

    this.applyFrame(0, manifest);
  }

  update(
    moving: boolean,
    avatar: AvatarLoadout,
    deltaSeconds: number,
    direction?: Direction
  ): void {
    this.moving = moving;

    if (direction) {
      this.direction = direction;
    }

    this.elapsedSeconds += deltaSeconds;

    const nextAvatarKey = avatarKey(avatar);
    if (nextAvatarKey !== this.avatarKey) {
      void this.setAvatar(avatar);
    }

    void loadManifest().then((manifest) => {
      const animation = this.getCurrentAnimation(manifest);
      const frameIndex = Math.floor(this.elapsedSeconds * animation.fps) % animation.frames;
      this.applyFrame(frameIndex, manifest);
    });
  }

  private drawShadow(): void {
    this.shadow.clear();

    // Use the same local origin as NPCs: x/y is the feet position.
    // A small oval at y=0 reads as a natural floor shadow.
    this.shadow
      .ellipse(0, -5, SHADOW_RADIUS_X, SHADOW_RADIUS_Y)
      .fill(0x000000, SHADOW_ALPHA);
  }

  private getLayerRequests(): AvatarLayerRequest[] {
    const requests: AvatarLayerRequest[] = [
      { group: 'bodies', id: this.avatar.bodyId },
      { group: 'faces', id: this.avatar.faceId },
      { group: 'bottoms', id: this.avatar.bottomId },
      { group: 'hair', id: this.avatar.hairId },
      { group: 'outfits', id: this.avatar.outfitId }
    ];

    for (const accessoryId of this.avatar.accessoryIds) {
      if (accessoryId === 'none') continue;

      requests.push({
        group: 'accessories',
        id: accessoryId
      });
    }

    return requests;
  }

  private getCurrentAnimation(manifest: AvatarPartsManifest): {
    row: number;
    frames: number;
    fps: number;
  } {
    const animationName = `${this.moving ? 'walk' : 'idle'}_${this.direction}`;

    return manifest.animations[animationName] ?? manifest.animations.idle_down;
  }

  private applyFrame(frameIndex: number, manifest: AvatarPartsManifest): void {
    const animation = this.getCurrentAnimation(manifest);

    const frame = new Rectangle(
      frameIndex * manifest.frameWidth,
      animation.row * manifest.frameHeight,
      manifest.frameWidth,
      manifest.frameHeight
    );

    for (const layer of this.layers) {
      layer.sprite.texture = new Texture({
        source: layer.base.source,
        frame
      });
    }
  }
}
