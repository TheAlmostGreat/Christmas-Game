import { describe, expect, it } from 'vitest';
import { holidayRooms, holidayRoomsAdmin } from './holidayRooms';
import type { Round } from './types';

interface TestPlayer { id: string; room: 'gingerbread' | 'snowglobe'; card: { name: string; team: string; goal?: string }; traveled: boolean; led: boolean }
interface TestData { players: TestPlayer[]; phase: string; roundNumber: number; winners: string | null; leaders: Record<string, string | null> }
const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
const settings = { rounds: 2, minutes: 0, exchange: 1, sharing: 'color', leadership: 'vote' };
const data = (round: Round): TestData => round.data as TestData;
const view = (round: Round, id: string) => holidayRooms.playerRound!(round, id).data as { self: TestPlayer | null; results: TestPlayer[] | null };

describe('Holiday Rooms', () => {
    it('deals balanced teams and more unique roles without exhausting either team’s pool', () => {
        expect(() => holidayRooms.createRound(ids.slice(0, 5))).toThrow('6 to 24');
        expect(() => holidayRooms.createRound(Array.from({ length: 25 }, (_, i) => String(i)))).toThrow('6 to 24');
        for (let count = 6; count <= 24; count++) {
            const round = holidayRooms.createRound(Array.from({ length: count }, (_, i) => String(i)));
            const players = data(round).players;
            expect(players.filter((player) => player.card.team === 'festive')).toHaveLength(Math.ceil(count / 2));
            expect(players.filter((player) => player.card.team === 'mischief')).toHaveLength(Math.floor(count / 2));
            const unique = players.filter((player) => !['Festive Friend', 'Mischief Maker'].includes(player.card.name));
            const uniqueCount = Math.min(12, Math.floor(count * 3 / 4));
            expect(unique).toHaveLength(uniqueCount);
            expect(new Set(unique.map((player) => player.card.name)).size).toBe(uniqueCount);
            expect(unique.filter((player) => player.card.team === 'festive')).toHaveLength(Math.ceil(uniqueCount / 2));
            expect(unique.filter((player) => player.card.team === 'mischief')).toHaveLength(Math.floor(uniqueCount / 2));
            expect(unique.filter((player) => player.card.name === 'Santa' && player.card.team === 'festive')).toHaveLength(1);
            expect(unique.filter((player) => player.card.name === 'Holiday Spoiler' && player.card.team === 'mischief')).toHaveLength(1);
        }
    });

    it('hides other players’ cards', () => {
        for (const count of [6, 7, 24]) {
            const round = holidayRooms.createRound(Array.from({ length: count }, (_, i) => String(i)));
            expect(view(round, '0').self).toBeNull();
            const started = holidayRoomsAdmin(round, { type: 'start', settings }).round;
            const ownView = view(started, '0');
            expect(ownView.self!.id).toBe('0');
            expect(ownView.results).toBeNull();
            expect(ownView).not.toHaveProperty('players');
            expect(view(started, 'late').self).toBeNull();
        }
    });

    it('requires a room majority, validates travelers, exchanges them, and awards once', () => {
        let round = holidayRoomsAdmin(holidayRooms.createRound(ids), { type: 'start', settings }).round;
        const groups = (['gingerbread', 'snowglobe'] as const).map((room) => data(round).players.filter((player) => player.room === room));
        expect(() => holidayRoomsAdmin(round, { type: 'advance' })).toThrow('Each room');
        for (const group of groups) {
            const leader = group[0]!;
            const voter = group[1]!;
            const traveler = group[2]!;
            expect(holidayRooms.play(round, leader.id, { type: 'select', target: traveler.id })).toBeNull();
            round = holidayRooms.play(round, leader.id, { type: 'vote', target: leader.id })!.round;
            expect(data(round).leaders[leader.room]).toBeNull();
            round = holidayRooms.play(round, voter.id, { type: 'vote', target: leader.id })!.round;
            expect(data(round).leaders[leader.room]).toBe(leader.id);
            expect(holidayRooms.play(round, leader.id, { type: 'select', target: groups.find((other) => other !== group)![0]!.id })).toBeNull();
            round = holidayRooms.play(round, leader.id, { type: 'select', target: traveler.id })!.round;
        }
        round = holidayRoomsAdmin(round, { type: 'advance' }).round;
        expect(data(round).roundNumber).toBe(2);
        for (const group of groups) {
            const moved = data(round).players.find((player) => player.id === group[2]!.id)!;
            expect(moved.room).not.toBe(group[2]!.room);
            expect(moved.traveled).toBe(true);
        }
        const finished = holidayRoomsAdmin(round, { type: 'advance' });
        const result = data(finished.round);
        const santa = result.players.find((player) => player.card.name === 'Santa')!;
        const spoiler = result.players.find((player) => player.card.name === 'Holiday Spoiler')!;
        expect(result.winners).toBe(santa.room === spoiler.room ? 'mischief' : 'festive');
        expect(finished.placements).toEqual([
            result.players.filter((player) => player.card.team === result.winners).map((player) => [player.id]),
            result.players.filter((player) => player.card.team !== result.winners).map((player) => [player.id])
        ]);
        expect(finished.awards?.[santa.id]).toBe(Number(result.winners === 'festive'));
        expect(finished.awards?.[spoiler.id]).toBe(Number(result.winners === 'mischief'));
        expect(view(finished.round, ids[0]!).results).toHaveLength(ids.length);
        expect(() => holidayRoomsAdmin(finished.round, { type: 'advance' })).toThrow();
    });

    it('supports host-appointed leaders and validates setup', () => {
        const initial = holidayRooms.createRound(ids);
        expect(() => holidayRoomsAdmin(initial, { type: 'start', settings: { ...settings, exchange: 4 } })).toThrow('Invalid');
        const started = holidayRoomsAdmin(initial, { type: 'start', settings: { ...settings, leadership: 'host' } }).round;
        expect(holidayRooms.play(started, ids[0]!, { type: 'vote', target: ids[0] })).toBeNull();
        const appointed = holidayRoomsAdmin(started, { type: 'leader', playerId: ids[0] }).round;
        const player = data(appointed).players.find((item) => item.id === ids[0])!;
        expect(data(appointed).leaders[player.room]).toBe(player.id);
        expect(player.led).toBe(true);
    });
});
