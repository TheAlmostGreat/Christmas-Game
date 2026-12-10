import { idleFighterInput, type FighterInput } from './fighterSimulation';

/** Each finger/key owns its input, so releasing one never releases another. */
export class FighterControls {
    private sources = new Map<string, Partial<FighterInput>>();
    private pressed = new Set<'jab' | 'special'>();

    set(source: string, buttons: Partial<FighterInput>): void {
        const previous = this.sources.get(source);
        for (const attack of ['jab', 'special'] as const) {
            if (buttons[attack] && !previous?.[attack]) this.pressed.add(attack);
        }
        this.sources.set(source, buttons);
    }

    release(source: string): void { this.sources.delete(source); }
    reset(): void { this.sources.clear(); this.pressed.clear(); }

    sample(): FighterInput {
        const input = { ...idleFighterInput };
        for (const buttons of this.sources.values()) {
            for (const field of Object.keys(input) as (keyof FighterInput)[]) input[field] ||= Boolean(buttons[field]);
        }
        for (const attack of this.pressed) input[attack] = true;
        this.pressed.clear();
        return input;
    }
}

export function joystickInput(x: number, y: number): Partial<FighterInput> {
    return { left: x < -.25, right: x > .25, jump: y < -.35, block: y > .35 };
}
