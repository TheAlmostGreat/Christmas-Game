import { rankCompetitors } from './scoring';
import type { ArenaPoint } from './PartyArena';

export const RUSH_DURATION = 60_000;
export const RUSH_EDGE = 7;
export const RUSH_SPEED = .004;
const SPAWN_X = -9, EXIT_X = 9, IMMUNITY = 550;

export interface RushPlayer extends ArenaPoint {
    hits: number;
    movedAt: number;
    safeUntil: number;
    eliminatedAt: number | null;
    hitPenguins: number[];
}

export interface Penguin {
    id: number;
    spawnAt: number;
    z: number;
    speed: number;
    giant: boolean;
}

export interface RushState {
    order: string[];
    racers: Record<string, RushPlayer>;
    startsAt: number;
    simulatedAt: number;
    deadline: number;
    waveSeed: number;
    penguins?: Penguin[];
    finished: boolean;
    winners: string[];
}

export function rushDifficulty(elapsed: number): number {
    return Math.max(0, Math.min(11, Math.floor(elapsed / 5_000)));
}

/** Generate the entire round once on the host so all clients see the same irregular wave. */
export function createPenguins(seed: number, startsAt: number): Penguin[] {
    let randomState = seed >>> 0;
    const random = (): number => {
        randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
        return randomState / 0x100000000;
    };
    const penguins: Penguin[] = [];
    for (let elapsed = 0; elapsed < RUSH_DURATION;) {
        const difficulty = rushDifficulty(elapsed);
        penguins.push({
            id: penguins.length, spawnAt: startsAt + elapsed,
            z: (random() * 2 - 1) * (RUSH_EDGE - .4),
            speed: 2.8 + difficulty * .10 + random() * .8,
            giant: random() < .12 + difficulty * .004
        });
        elapsed += (300 - difficulty * 12) * (.55 + random() * .9);
    }
    return penguins;
}

const waveCache = new Map<string, Penguin[]>();
export function rushPenguins(data: RushState): Penguin[] {
    if (data.penguins) return data.penguins;
    const key = `${data.waveSeed}:${data.startsAt}`;
    let wave = waveCache.get(key);
    if (!wave) {
        wave = createPenguins(data.waveSeed, data.startsAt);
        if (waveCache.size >= 4) waveCache.delete(waveCache.keys().next().value!);
        waveCache.set(key, wave);
    }
    return wave;
}

export function penguinPosition(penguin: Penguin, now: number): ArenaPoint | null {
    const x = SPAWN_X + penguin.speed * (now - penguin.spawnAt) / 1000;
    return x >= SPAWN_X && x <= EXIT_X ? { x, z: penguin.z } : null;
}

function radius(penguin: Penguin): number {
    return penguin.giant ? 1.25 : .65;
}

function hitTime(player: RushPlayer, penguin: Penguin, from: number, to: number): number | undefined {
    const r = radius(penguin), dz = Math.abs(player.z - penguin.z);
    if (dz >= r) return undefined;
    const dx = Math.sqrt(r * r - dz * dz);
    const start = penguin.spawnAt + (player.x - dx - SPAWN_X) / penguin.speed * 1000;
    const end = penguin.spawnAt + (player.x + dx - SPAWN_X) / penguin.speed * 1000;
    const time = Math.max(from, start, penguin.spawnAt);
    return time <= Math.min(to, end, penguin.spawnAt + (EXIT_X - SPAWN_X) / penguin.speed * 1000) ? time : undefined;
}

function push(player: RushPlayer, penguin: Penguin, at: number): RushPlayer {
    const x = player.x + (penguin.giant ? 3.2 : 1.8);
    return { ...player, x, hits: player.hits + 1, hitPenguins: [...player.hitPenguins, penguin.id], movedAt: at, safeUntil: at + IMMUNITY,
        eliminatedAt: x > RUSH_EDGE ? at : null };
}

export function advanceRush(data: RushState, now: number): RushState {
    const to = Math.max(data.simulatedAt, Math.min(now, data.deadline));
    const possibleHits = rushPenguins(data).filter((penguin) => penguin.spawnAt <= to
        && penguin.spawnAt + (EXIT_X - SPAWN_X) / penguin.speed * 1000 >= data.simulatedAt);
    const racers = Object.fromEntries(data.order.map((id) => {
        let player = data.racers[id]!;
        let from = Math.max(data.simulatedAt, player.safeUntil);
        while (player.eliminatedAt === null && from <= to) {
            let earliest: { penguin: Penguin; time: number } | undefined;
            for (const penguin of possibleHits) {
                if (player.hitPenguins.includes(penguin.id)) continue;
                const time = hitTime(player, penguin, from, to);
                if (time !== undefined && (!earliest || time < earliest.time)) earliest = { penguin, time };
            }
            if (!earliest) break;
            player = push(player, earliest.penguin, earliest.time);
            from = player.safeUntil;
        }
        return [id, player];
    }));
    return { ...data, racers, simulatedAt: to };
}

export function moveRush(data: RushState, id: string, target: ArenaPoint, now: number): RushState {
    const player = data.racers[id]!;
    let next = { ...player, ...target, movedAt: now };
    if (now >= player.safeUntil) {
        const dx = target.x - player.x, dz = target.z - player.z, length = dx * dx + dz * dz;
        const penguin = rushPenguins(data).find((item) => {
            if (player.hitPenguins.includes(item.id)) return false;
            const position = penguinPosition(item, now);
            if (!position) return false;
            const t = length ? Math.max(0, Math.min(1, ((position.x - player.x) * dx + (position.z - player.z) * dz) / length)) : 0;
            return Math.hypot(position.x - player.x - t * dx, position.z - player.z - t * dz) < radius(item);
        });
        if (penguin) next = push(next, penguin, now);
    }
    return { ...data, racers: { ...data.racers, [id]: next } };
}

export function finishRush(data: RushState): { data: RushState; awards: Record<string, number>; placements: ReturnType<typeof rankCompetitors> } {
    const value = (id: string): number => data.racers[id]!.eliminatedAt ?? data.deadline;
    const best = Math.max(...data.order.map(value));
    const winners = data.order.filter((id) => value(id) === best);
    return {
        data: { ...data, finished: true, winners },
        awards: Object.fromEntries(winners.map((id) => [id, winners.length === 1 ? 5 : 2])),
        placements: rankCompetitors(data.order.map((id) => ({ players: [id], value: value(id) })))
    };
}
