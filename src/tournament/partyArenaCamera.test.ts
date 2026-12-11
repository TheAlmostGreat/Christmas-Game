import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as arena from './PartyArena';
import { topDownCameraPosition } from './PartyArena';
import { presentPop } from './presentPop';

describe('near-overhead arena camera', () => {
    it('opts Present Pop into the dedicated overhead camera', () => {
        const view = vi.spyOn(arena, 'default').mockReturnValue(null);
        try {
            renderToStaticMarkup(createElement(presentPop.PlayerView, {
                round: presentPop.createRound(['one', 'two']), playerId: 'one', send: () => undefined
            }));
            expect(view.mock.calls[0]?.[0]).toMatchObject({ topDown: true });
        } finally {
            view.mockRestore();
        }
    });

    it('keeps the same near-vertical angle in portrait and landscape', () => {
        for (const aspect of [390 / 464, 960 / 495, 1]) {
            const point = topDownCameraPosition(6, aspect);
            const elevation = Math.atan2(point.y, point.z) * 180 / Math.PI;
            expect(elevation).toBeGreaterThan(79);
            expect(elevation).toBeLessThan(81);
        }
        expect(topDownCameraPosition(6, .5).y).toBeGreaterThan(topDownCameraPosition(6, 2).y);
    });

    it('frames the full play area and avatar markers on phones and desktops', () => {
        for (const aspect of [390 / 464, 320 / 540, 960 / 495]) {
            const point = topDownCameraPosition(6, aspect);
            const camera = new PerspectiveCamera(45, aspect, .1, 250);
            camera.position.set(point.x, point.y, point.z);
            camera.lookAt(0, 0, 0);
            camera.updateMatrixWorld();
            for (const x of [-6, 6]) for (const z of [-6, 6]) for (const y of [0, 3]) {
                const projected = new Vector3(x, y, z).project(camera);
                expect(Math.abs(projected.x)).toBeLessThan(1);
                expect(Math.abs(projected.y)).toBeLessThan(1);
                expect(projected.z).toBeGreaterThan(-1);
                expect(projected.z).toBeLessThan(1);
            }
        }
    });
});
