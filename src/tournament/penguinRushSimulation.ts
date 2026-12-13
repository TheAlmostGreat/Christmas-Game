import { rankCompetitors } from './scoring';
import type { ArenaPoint } from './PartyArena';

export const RUSH_DURATION = 60_000;
export const RUSH_EDGE = 7;
export const RUSH_SPEED = .004;
const SPAWN_X = -9, EXIT_X = 9;

export interface RushPlayer extends ArenaPoint {
    hits: number;
    movedAt: number;
    eliminatedAt: number | null;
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
    for (let elapsed = 1_000; elapsed < RUSH_DURATION;) {
        const difficulty = rushDifficulty(elapsed);
        const lane = random();
        const edgeLane = penguins.length % 4;
        penguins.push({
            id: penguins.length, spawnAt: startsAt + elapsed,
            z: edgeLane === 0 ? -RUSH_EDGE + lane * .5 : edgeLane === 1 ? RUSH_EDGE - lane * .5 : (lane * 2 - 1) * RUSH_EDGE,
            speed: 2.8 + difficulty * .25 + random() * .8,
            giant: random() < .12 + difficulty * .035
        });
        elapsed += 360 * Math.pow(.90, difficulty) * (.75 + random() * .5);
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

function push(player: RushPlayer, penguin: Penguin, at: number, direction = 1): RushPlayer {
    const x = player.x + direction * (penguin.giant ? 3.2 : 1.8);
    return { ...player, x, hits: player.hits + 1, movedAt: at,
        eliminatedAt: Math.abs(x) > RUSH_EDGE ? at : null };
}

function simulateRush(data: RushState, to: number): RushState {
    const possibleHits = rushPenguins(data).filter((penguin) => penguin.spawnAt <= to
        && penguin.spawnAt + (EXIT_X - SPAWN_X) / penguin.speed * 1000 >= data.simulatedAt);
    const racers = Object.fromEntries(data.order.map((id) => {
        let player = data.racers[id]!;
        let from = data.simulatedAt;
        while (player.eliminatedAt === null && from <= to) {
            let earliest: { penguin: Penguin; time: number } | undefined;
            for (const penguin of possibleHits) {
                const time = hitTime(player, penguin, from, to);
                if (time !== undefined && (!earliest || time < earliest.time)) earliest = { penguin, time };
            }
            if (!earliest) break;
            player = push(player, earliest.penguin, earliest.time);
            from = earliest.time;
        }
        return [id, player];
    }));
    return { ...data, racers, simulatedAt: to };
}

export function advanceRush(data: RushState, now: number): RushState {
    const to = Math.max(data.simulatedAt, Math.min(now, data.deadline));
    const active = data.order.filter((id) => data.racers[id]!.eliminatedAt === null);
    if (active.length <= 1) return data;
    const next = simulateRush(data, to);
    const knockouts = active.map((id) => next.racers[id]!.eliminatedAt)
        .filter((time): time is number => time !== null).sort((a, b) => a - b);
    const end = knockouts[active.length - 2];
    return end !== undefined && end < to ? simulateRush(data, end) : next;
}

export function moveRush(data: RushState, id: string, target: ArenaPoint, now: number): RushState {
    const player = data.racers[id]!;
    let next = { ...player, ...target, movedAt: now };
    const dx = target.x - player.x, dz = target.z - player.z, length = dx * dx + dz * dz;
    let first: { penguin: Penguin; position: ArenaPoint; t: number } | undefined;
    for (const penguin of rushPenguins(data)) {
        const position = penguinPosition(penguin, now);
        if (!position || !length) continue;
        const x = player.x - position.x, z = player.z - position.z;
        const b = x * dx + z * dz, c = x * x + z * z - radius(penguin) ** 2;
        const discriminant = b * b - length * c;
        if (discriminant < 0 || (c >= 0 && b >= 0)) continue;
        const t = c < 0 ? 0 : (-b - Math.sqrt(discriminant)) / length;
        if (t >= 0 && t <= 1 && (!first || t < first.t)) first = { penguin, position, t };
    }
    if (first) {
        const contact = { ...player, x: player.x + first.t * dx, z: player.z + first.t * dz };
        next = push(contact, first.penguin, now, contact.x < first.position.x ? -1 : 1);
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
