import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { festiveFighters } from './festiveFighters';
import {
    createFighter, decodeFighterCommands, encodeFighterCommands, fighterState, FighterPrediction,
    idleFighterInput, stepFight, stepFighter, type Fighter, type FighterInput
} from './fighterSimulation';
import { LOBBY_STEP, stepLobbyBody } from './lobbyPhysics';
import { avatars } from './avatars';
import { playPreview, PREVIEW_PLAYER_ID, startPreview, tickPreview } from './preview';

const ids = ['a', 'b'];
function batch(sequence: number, count: number, input: Partial<FighterInput> = {}) {
    return encodeFighterCommands(Array.from({ length: count }, (_, index) => ({
        sequence: sequence + index, input: { ...idleFighterInput, ...input }
    })));
}
function advance(fighters: Record<string, Fighter>, a: Partial<FighterInput>, b: Partial<FighterInput>, ticks: number) {
    let next = fighters;
    for (let tick = 0; tick < ticks; tick++) next = stepFight(next, ids, {
        a: { sequence: tick + 1, input: { ...idleFighterInput, ...a } },
        b: { sequence: tick + 1, input: { ...idleFighterInput, ...b } }
    });
    return next;
}
function closeFighters(): Record<string, Fighter> { return { a: createFighter(300, 1), b: createFighter(370, -1) }; }

describe('Festive Fighters', () => {
    afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

    it('uses the exact lobby movement, gravity and edge-triggered jump, with arena bounds', () => {
        let body = createFighter(300, 1);
        const input = { ...idleFighterInput, right: true, jump: true };
        for (let i = 0; i < 30; i++) {
            const lobby = stepLobbyBody(body, input, LOBBY_STEP, []);
            body = stepFighter(body, input);
            expect(body.x).toBeCloseTo(lobby.x);
            expect(body.y).toBeCloseTo(lobby.y);
        }
        for (let i = 0; i < 150; i++) body = stepFighter(body, input);
        expect(body.x).toBe(764);
        expect(body.y).toBe(0);
        body = stepFighter(body, idleFighterInput);
        expect(stepFighter(body, input).y).toBeGreaterThan(0);
        expect(stepFighter(createFighter(300, 1), { ...input, block: true }).y).toBe(0);
    });

    it('honors attack wind-up, hits once, and cannot damage at unlimited range', () => {
        const start = closeFighters();
        expect(advance(start, { jab: true }, {}, 5)['b']!.health).toBe(100);
        expect(advance(start, { jab: true }, {}, 6)['b']!.health).toBe(92);
        expect(advance(start, { jab: true }, {}, 20)['b']!.health).toBe(92);
        expect(start['b']!.health).toBe(100);
        const far = { ...start, b: createFighter(500, -1) };
        expect(advance(far, { special: true }, {}, 35)['b']!.health).toBe(100);
        expect(advance(start, { special: true }, {}, 11)['b']!.health).toBe(85);
    });

    it('resolves a quick buffered special on the host after a jab, with normal special wind-up', () => {
        let fighters = advance(closeFighters(), { jab: true }, {}, 6);
        fighters = advance(fighters, { jab: true, special: true }, {}, 1);
        fighters = advance(fighters, {}, {}, 20);
        expect(fighters['a']!.attack).toBe('special');
        expect(fighters['a']!.attackTicks).toBe(30);
        expect(fighters['b']!.health).toBe(92);
        fighters = advance(fighters, {}, {}, 9);
        expect(fighters['b']!.health).toBe(92);
        fighters = advance(fighters, {}, {}, 1);
        expect(fighters['b']!.health).toBe(77);
    });

    it('blocks frontal hits and prevents movement and jumping during guard or hit-stun', () => {
        const blocked = advance(closeFighters(), { jab: true }, { block: true, left: true, jump: true }, 12);
        expect(blocked['b']!.health).toBe(100);
        expect(blocked['b']!.y).toBe(0);
        expect(blocked['b']!.x).toBeGreaterThanOrEqual(370);
        const stunned = { ...createFighter(300, 1), stun: 10 };
        const next = stepFighter(stunned, { ...idleFighterInput, right: true, jump: true, special: true });
        expect(next.x).toBe(300);
        expect(next.y).toBe(0);
        expect(next.attack).toBeNull();
    });

    it('allows jumping over rivals and avoids hits above their reach', () => {
        const fighters = { a: createFighter(300, 1), b: { ...createFighter(370, -1), y: 120, vy: 0, grounded: false } };
        expect(advance(fighters, { jab: true }, {}, 6)['b']!.health).toBe(100);
        const crossed = stepFight({ a: { ...fighters.b, x: 368 }, b: fighters.b }, ids, {
            a: { sequence: 1, input: { ...idleFighterInput, right: true } }
        });
        expect(crossed['a']!.x).toBeGreaterThan(370);
    });

    it('keeps grounded rivals separated, including at a corner, and resolves trades together', () => {
        const corner = stepFight({ a: createFighter(36, 1), b: createFighter(70, -1) }, ids, {});
        expect(corner['b']!.x - corner['a']!.x).toBeCloseTo(48);
        const trade = advance(closeFighters(), { jab: true }, { jab: true }, 6);
        expect(trade['a']!.health).toBe(92);
        expect(trade['b']!.health).toBe(92);
    });

    it('rejects malformed, oversized, spectator and skipped-sequence inputs, and deduplicates resends', () => {
        vi.useFakeTimers(); vi.setSystemTime(1_000);
        const round = festiveFighters.createRound(ids);
        expect(fighterState(round).time).toBeLessThan(fighterState(round).startsAt);
        expect(festiveFighters.play(round, 'spectator', batch(1, 6))).toBeNull();
        for (const action of [{ sequence: 0, buttons: [0] }, { sequence: 1, buttons: [64] },
            { sequence: 1, buttons: [NaN] }, { sequence: 1, buttons: Array(181).fill(0) }, batch(2, 1)]) {
            expect(festiveFighters.play(round, 'a', action)).toBeNull();
        }
        const first = festiveFighters.play(round, 'a', batch(1, 6, { right: true }))!.round;
        expect(festiveFighters.play(first, 'a', batch(1, 6))).toBeNull();
        const resent = festiveFighters.play(first, 'a', batch(1, 9, { right: true }))!.round;
        expect(fighterState(resent).queues['a']).toHaveLength(9);
        expect(fighterState(round).queues['a']).toHaveLength(0);
        expect(decodeFighterCommands(batch(1, 1, { special: true, block: true }))![0]!.input).toMatchObject({ special: true, block: true });
    });

    it('processes no faster than host time, waits for countdown, and emits timeout placements once', () => {
        vi.useFakeTimers(); vi.setSystemTime(1_000);
        let round = festiveFighters.createRound(ids);
        const state = fighterState(round);
        round = festiveFighters.play(round, 'a', batch(1, 180, { right: true }))!.round;
        expect(festiveFighters.tick!(round, state.startsAt - 1)).toBeNull();
        round = festiveFighters.tick!(round, state.startsAt + 100)!.round;
        expect(fighterState(round).fighters['a']!.sequence).toBe(6);
        expect(fighterState(round).fighters['a']!.x).toBeCloseTo(282);
        expect(festiveFighters.tick!(round, state.startsAt + 100)).toBeNull();
        fighterState(round).fighters['a']!.health = 80;
        const finished = festiveFighters.tick!(round, state.endsAt)!;
        expect(finished.placements).toEqual([[['b']], [['a']]]);
        expect(festiveFighters.tick!(finished.round, state.endsAt + 100)).toBeNull();
        expect(festiveFighters.play(finished.round, 'a', batch(181, 1))).toBeNull();
    });

    it('finishes knockouts and simultaneous knockouts with correct tied placements', () => {
        vi.useFakeTimers(); vi.setSystemTime(1_000);
        for (const draw of [false, true]) {
            let round = festiveFighters.createRound(ids);
            const data = fighterState(round);
            data.fighters = closeFighters();
            data.fighters['b']!.health = 8;
            if (draw) data.fighters['a']!.health = 8;
            round = festiveFighters.play(round, 'a', batch(1, 6, { jab: true }))!.round;
            if (draw) round = festiveFighters.play(round, 'b', batch(1, 6, { jab: true }))!.round;
            const result = festiveFighters.tick!(round, data.startsAt + 100)!;
            expect(fighterState(result.round).finished).toBe(true);
            expect(result.placements).toEqual(draw ? [[['a'], ['b']]] : [[['a']], [['b']]]);
        }
    });

    it('predicts immediately, replays unacknowledged ticks and stops bounded prediction on a lost host', () => {
        const start = createFighter(260, 1), prediction = new FighterPrediction(start);
        const input = { ...idleFighterInput, right: true };
        for (let i = 0; i < 12; i++) prediction.step(input);
        expect(prediction.body.x).toBeCloseTo(304);
        let authority = start;
        for (let i = 0; i < 6; i++) authority = stepFighter(authority, input);
        prediction.reconcile({ ...authority, sequence: 6 });
        expect(prediction.pending).toHaveLength(6);
        expect(prediction.body.x).toBeCloseTo(304);
        for (let i = 0; i < 200; i++) prediction.step(input);
        expect(prediction.pending).toHaveLength(180);
        expect(prediction.stalled).toBe(true);
        const sequence = prediction.body.sequence;
        prediction.step(input);
        expect(prediction.body.sequence).toBe(sequence);
    });

    it('uses every selected avatar row and the deployment base path for the sprite sheet', () => {
        vi.stubEnv('BASE_URL', '/Christmas-Game/');
        const View = festiveFighters.PlayerView;
        const pictures = avatars.map(({ id }) => renderToStaticMarkup(<View round={festiveFighters.createRound(ids)} playerId="a" send={vi.fn()}
            players={[{ id: 'a', name: 'Selected', avatarId: id, score: 0, connected: true }]} />));
        expect(new Set(pictures.map((html) => /viewBox="0 \d+ 200 120"/.exec(html)?.[0])).size).toBe(12);
        expect(pictures.every((html) => html.includes('/Christmas-Game/sprites/fighter-characters.png'))).toBe(true);
        expect(pictures.every((html) => html.includes('Arcade joystick') && html.includes('Arcade action buttons'))).toBe(true);
    });

    it('renders per-match avatar overrides for both sides and disables spectator controls', () => {
        const View = festiveFighters.PlayerView;
        const html = renderToStaticMarkup(<View round={festiveFighters.createRound(ids)} playerId="spectator" send={vi.fn()}
            players={[{ id: 'a', name: 'First', avatarId: 'taylor', score: 0, connected: true },
                { id: 'b', name: 'Second', avatarId: 'harry', score: 0, connected: true }]} />);
        expect(html).toContain('viewBox="0 1320 200 120"');
        expect(html).toContain('viewBox="0 0 200 120"');
        expect((html.match(/disabled=""/g) ?? []).length).toBe(6);
        expect(html).not.toContain('Fighter movement joystick');
    });

    it.each([[73, 24], [0, 100]])('renders mirrored health meters at %i and %i health', (left, right) => {
        const round = festiveFighters.createRound(ids);
        const data = fighterState(round);
        data.fighters['a']!.health = left;
        data.fighters['b']!.health = right;
        const View = festiveFighters.PlayerView;
        const html = renderToStaticMarkup(<View round={round} playerId="a" send={vi.fn()}
            players={[{ id: 'a', name: 'Harry', avatarId: 'harry', score: 0, connected: true },
                { id: 'b', name: 'Chris', avatarId: 'chris', score: 0, connected: true }]} />);
        expect(html).toContain('fighter-health fighter-health-left');
        expect(html).toContain('fighter-health fighter-health-right');
        for (const [id, health] of [['a', left], ['b', right]] as const) {
            expect(html).toContain(`role="meter" aria-labelledby="fighter-name-${id}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${health}"`);
            expect(html).toContain(`class="fighter-health-fill" style="width:${health}%"`);
        }
        expect(html).toContain('/avatars/harry.png');
        expect(html).toContain('/avatars/chris.png');
        expect((html.match(/aria-label="Seconds remaining"/g) ?? []).length).toBe(1);
    });

    it('runs a local match with a moving, attacking computer and terminates with a score', () => {
        vi.useFakeTimers(); vi.setSystemTime(1_000);
        let preview = startPreview('festive-fighters');
        const original = fighterState(preview.round!);
        expect(original.order).toContain(PREVIEW_PLAYER_ID);
        for (let elapsed = 100; elapsed <= 64_000; elapsed += 100) {
            vi.setSystemTime(1_000 + elapsed);
            if (elapsed >= 3_000 && !fighterState(preview.round!).finished) {
                const self = fighterState(preview.round!).fighters[PREVIEW_PLAYER_ID]!;
                preview = playPreview(preview, batch(self.sequence + 1, 6, { special: true }));
            }
            preview = tickPreview(preview, Date.now());
        }
        const data = fighterState(preview.round!);
        expect(data.finished).toBe(true);
        expect(data.fighters['preview-bot-1']!.x).not.toBe(original.fighters['preview-bot-1']!.x);
        expect(data.fighters[PREVIEW_PLAYER_ID]!.health).toBeLessThan(100);
        expect(preview.score).toBe(data.winners.includes(PREVIEW_PLAYER_ID) ? 1 : 0);
    });

    it.each([[100, 50, 1], [50, 100, 0], [100, 100, 1]])(
        'scores a preview at %i vs %i health as %i points', (ownHealth, botHealth, points) => {
            vi.useFakeTimers(); vi.setSystemTime(1_000);
            const preview = startPreview('festive-fighters');
            const data = fighterState(preview.round!);
            data.fighters[PREVIEW_PLAYER_ID]!.health = ownHealth;
            data.fighters['preview-bot-1']!.health = botHealth;
            expect(tickPreview(preview, data.endsAt + 1).score).toBe(points);
        });
});
