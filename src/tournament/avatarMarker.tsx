import { renderToStaticMarkup } from 'react-dom/server';
import { AvatarPortrait, avatarPortraitSource } from './AvatarPortrait';
import type { AvatarId } from './avatars';

/** Create a camera-facing portrait from public avatar data only. */
export function createAvatarMarker(THREE: typeof import('three'), avatarId: AvatarId | null, number: number): {
    sprite: import('three').Sprite; dispose: () => void;
} {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const paint = canvas.getContext('2d');
    if (!paint) throw new Error('Player marker drawing is unavailable.');
    const drawNumber = (): void => {
        paint.fillStyle = '#1A1423'; paint.fillRect(0, 0, 128, 128);
        paint.fillStyle = '#FFF4E0'; paint.font = '600 72px sans-serif'; paint.textAlign = 'center';
        paint.fillText(String(number), 64, 90);
    };
    drawNumber();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map: texture });
    const sprite = new THREE.Sprite(material);
    const image = new Image();
    let disposed = false;
    image.onload = () => {
        if (disposed) return;
        paint.clearRect(0, 0, 128, 128);
        paint.drawImage(image, 0, 0, 128, 128);
        texture.needsUpdate = true;
    };
    const portraitSource = avatarId ? avatarPortraitSource(avatarId) : undefined;
    if (portraitSource) {
        image.src = portraitSource;
    } else {
        const svg = renderToStaticMarkup(<AvatarPortrait avatarId={avatarId} />)
            .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" ');
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    }
    return {
        sprite,
        dispose: () => {
            disposed = true;
            image.onload = null;
            texture.dispose();
            material.dispose();
        }
    };
}
