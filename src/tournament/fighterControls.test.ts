import { describe, expect, it } from 'vitest';
import { FighterControls, joystickInput } from './fighterControls';
import { createFighter, idleFighterInput, stepFighter } from './fighterSimulation';

describe('arcade fighter input', () => {
    it('combines the joystick, multiple fingers and keyboard without releasing another source', () => {
        const controls = new FighterControls();
        controls.set('stick', joystickInput(-.8, -.6));
        controls.set('finger-1', { special: true });
        controls.set('finger-2', { special: true });
        controls.set('key-d', { right: true });
        expect(controls.sample()).toMatchObject({ left: true, right: true, jump: true, special: true });
        controls.release('finger-1');
        controls.release('stick');
        expect(controls.sample()).toMatchObject({ left: false, jump: false, right: true, special: true });
        controls.reset();
        expect(controls.sample()).toEqual(idleFighterInput);
    });

    it('retains a quick attack tap between simulation ticks without repeating it', () => {
        const controls = new FighterControls();
        controls.set('finger', { special: true });
        controls.release('finger');
        expect(controls.sample().special).toBe(true);
        expect(controls.sample().special).toBe(false);
        controls.set('cancelled', { jab: true });
        controls.reset();
        expect(controls.sample().jab).toBe(false);
    });

    it('has a neutral dead zone and supports upward and downward diagonals', () => {
        expect(joystickInput(.1, -.2)).toEqual({ left: false, right: false, jump: false, block: false });
        expect(joystickInput(.6, -.7)).toMatchObject({ right: true, jump: true });
        expect(joystickInput(-.6, .7)).toMatchObject({ left: true, block: true });
    });

    it('buffers a special tapped during jab recovery, even while jab remains held', () => {
        let fighter = stepFighter(createFighter(300, 1), { ...idleFighterInput, jab: true });
        for (let tick = 0; tick < 5; tick++) fighter = stepFighter(fighter, { ...idleFighterInput, jab: true });
        fighter = stepFighter(fighter, { ...idleFighterInput, jab: true, special: true });
        for (let tick = 0; tick < 20; tick++) fighter = stepFighter(fighter, { ...idleFighterInput, jab: true });
        expect(fighter.attack).toBe('special');
        expect(fighter.attackTicks).toBe(30);
        expect(fighter.queuedAttack).toBeNull();
    });
});
