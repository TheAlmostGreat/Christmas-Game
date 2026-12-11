import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { joystickVector, VirtualJoystick } from './VirtualJoystick';

describe('virtual joystick', () => {
    it('normalizes pointer movement and ignores a small center dead zone', () => {
        expect(joystickVector(.01, -.01)).toEqual({ x: 0, y: 0 });
        expect(joystickVector(.5, 0)).toEqual({ x: .5, y: 0 });
        expect(joystickVector(3, -4)).toEqual({ x: .6, y: -.8 });
    });

    it('provides a focusable labeled control and disables it when requested', () => {
        const enabled = renderToStaticMarkup(<VirtualJoystick label="Move sled" onChange={vi.fn()} />);
        expect(enabled).toContain('aria-label="Move sled"');
        expect(enabled).toContain('tabindex="0"');
        const disabled = renderToStaticMarkup(<VirtualJoystick label="Move sled" disabled onChange={vi.fn()} />);
        expect(disabled).toContain('aria-disabled="true"');
        expect(disabled).toContain('tabindex="-1"');
    });
});
