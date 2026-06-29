import {
  Assets,
  Container,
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

// Change this to 2 if you want the player large again.
// Use 1 if you want the player closer to the NPC size.
const AVATAR_RENDER_SCALE = 1;

// Base sprites are 32x48.
// The local container pivot is at the avatar feet/base position.
const AVATAR_FRAME_WIDTH = 32;
const AVATAR_FRAME_HEIGHT = 48;
const AVATAR_FEET_Y = 24;

// Move the name label above the visible avatar.
// At scale 1, visible top is around -24, so -36 is safer.
const NAME_LABEL_Y = -(AVATAR_FEET_Y * AVATAR_RENDER_SCALE) - 10;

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

    this.layerContainer.scale.set(AVATAR_RENDER_SCALE);
    this.layerContainer.pivot.set(AVATAR_FRAME_WIDTH / 2, AVATAR_FEET_Y);

    this.nameLabel = new Text({
      text: displayName,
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

    this.addChild(this.layerContainer, this.nameLabel);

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

      nextLayers.push({
        base: texture,
        sprite: new Sprite(texture)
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