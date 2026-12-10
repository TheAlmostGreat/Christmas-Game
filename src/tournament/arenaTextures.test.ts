import { describe, expect, it, vi } from 'vitest';
import { paintEnvironmentTexture } from './arenaTextures';
import type { ChristmasEnvironment } from './GameEnvironment';

function draw(theme: ChristmasEnvironment): string {
    const operations: unknown[] = [];
    const paint = {
        fillStyle: '', strokeStyle: '', lineWidth: 1,
        fillRect: vi.fn((...rect: number[]) => operations.push(['fill', paint.fillStyle, rect])),
        beginPath: vi.fn(() => operations.push(['begin'])),
        moveTo: vi.fn((...point: number[]) => operations.push(['move', point])),
        lineTo: vi.fn((...point: number[]) => operations.push(['line', point])),
        stroke: vi.fn(() => operations.push(['stroke', paint.strokeStyle, paint.lineWidth])),
        bezierCurveTo: vi.fn((...points: number[]) => operations.push(['curve', points]))
    };
    paintEnvironmentTexture(paint, theme);
    expect(paint.fillRect).toHaveBeenCalledWith(0, 0, 256, 256);
    expect(operations.length).toBeGreaterThan(50);
    return JSON.stringify(operations);
}

describe('procedural Christmas textures', () => {
    it('draws six distinct repeatable surfaces without external assets', () => {
        const themes: ChristmasEnvironment[] = ['forest', 'ice', 'kitchen', 'workshop', 'village', 'sky'];
        const drawings = themes.map(draw);
        expect(new Set(drawings).size).toBe(6);
        expect(themes.map(draw)).toEqual(drawings);
    });
});
