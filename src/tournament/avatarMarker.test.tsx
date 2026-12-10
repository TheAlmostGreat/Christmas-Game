import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAvatarMarker } from './avatarMarker';

afterEach(() => { vi.unstubAllGlobals(); });

describe('3D player portrait markers', () => {
    it('uses the selected portrait, paints it when loaded, and releases its resources', () => {
        const paint = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn(), clearRect: vi.fn(), drawImage: vi.fn() };
        const canvas = { width: 0, height: 0, getContext: () => paint };
        const images: { onload: (() => void) | null; src: string }[] = [];
        class FakeImage {
            onload: (() => void) | null = null;
            src = '';
            constructor() { images.push(this); }
        }
        vi.stubGlobal('document', { createElement: () => canvas });
        vi.stubGlobal('Image', FakeImage);
        const marker = createAvatarMarker(THREE, 'lauren', 3);
        expect(decodeURIComponent(images[0]!.src)).toContain('/avatars/lauren.png');
        expect(paint.fillText).toHaveBeenCalledWith('3', 64, 90);
        expect(marker.sprite.material.map?.image).toBe(canvas);
        images[0]!.onload!();
        expect(paint.drawImage).toHaveBeenCalledWith(images[0], 0, 0, 128, 128);
        const disposeTexture = vi.spyOn(marker.sprite.material.map!, 'dispose');
        const disposeMaterial = vi.spyOn(marker.sprite.material, 'dispose');
        marker.dispose();
        expect(images[0]!.onload).toBeNull();
        expect(disposeTexture).toHaveBeenCalledOnce();
        expect(disposeMaterial).toHaveBeenCalledOnce();
    });

    it('uses a neutral portrait for players without an avatar', () => {
        const paint = { fillRect: vi.fn(), fillText: vi.fn() };
        vi.stubGlobal('document', { createElement: () => ({ getContext: () => paint }) });
        const images: { src: string; onload: (() => void) | null }[] = [];
        vi.stubGlobal('Image', class { src = ''; onload = null; constructor() { images.push(this); } });
        const marker = createAvatarMarker(THREE, null, 1);
        expect(decodeURIComponent(images[0]!.src)).toContain('aria-label="No avatar"');
        marker.dispose();
    });
});
