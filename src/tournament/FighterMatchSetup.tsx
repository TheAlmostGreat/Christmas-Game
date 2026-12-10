import { useState } from 'react';
import { avatars } from './avatars';
import type { FighterMatchSelection, FighterSeat } from './fighterMatches';
import type { Player } from './types';

export default function FighterMatchSetup({ players, start }: {
    players: readonly Player[];
    start: (matches: FighterMatchSelection[]) => void;
}): React.ReactNode {
    const connected = players.filter((player) => player.connected);
    const [matches, setMatches] = useState<FighterMatchSelection[]>([]);
    function seat(player?: Player): FighterSeat {
        return { playerId: player?.id ?? '', avatarId: player?.avatarId ?? 'harry' };
    }
    function update(index: number, side: 0 | 1, value: FighterSeat): void {
        setMatches((current) => current.map((match, i) => {
            if (i !== index) return match;
            const seats: [FighterSeat, FighterSeat] = [...match.seats];
            seats[side] = value;
            return { seats };
        }));
    }
    const selected = matches.flatMap((match) => match.seats.map((item) => item.playerId));
    const ready = matches.length > 0 && new Set(selected).size === selected.length
        && selected.every((id) => connected.some((player) => player.id === id));
    return <section aria-label="Festive Fighters match setup">
        <p>Create duels and choose each player's character. All matches start together; everyone else stays in the waiting room.</p>
        {matches.map((match, index) => <fieldset key={index}>
            <legend>Match {index + 1}</legend>
            {match.seats.map((item, side) => <div key={side}>
                <label htmlFor={`fighter-player-${index}-${side}`}>Player {side + 1} </label>
                <select id={`fighter-player-${index}-${side}`} value={item.playerId}
                    onChange={(event) => { update(index, side as 0 | 1, seat(connected.find((player) => player.id === event.target.value))); }}>
                    <option value="">Select player</option>
                    {connected.map((player) => <option key={player.id} value={player.id}
                        disabled={selected.includes(player.id) && player.id !== item.playerId}>{player.name}</option>)}
                </select>{' '}
                <label htmlFor={`fighter-avatar-${index}-${side}`}>Character </label>
                <select id={`fighter-avatar-${index}-${side}`} value={item.avatarId}
                    onChange={(event) => {
                        const avatar = avatars.find((candidate) => candidate.id === event.target.value);
                        if (avatar) update(index, side as 0 | 1, { ...item, avatarId: avatar.id });
                    }}>
                    {avatars.map((avatar) => <option key={avatar.id} value={avatar.id}>{avatar.name}</option>)}
                </select>
            </div>)}
            <button type="button" className="secondary" onClick={() => { setMatches((current) => current.filter((_, i) => i !== index)); }}>Remove match {index + 1}</button>
        </fieldset>)}
        <div className="game-actions">
            <button type="button" className="secondary" disabled={connected.length - selected.length < 2}
                onClick={() => {
                    const available = connected.filter((player) => !selected.includes(player.id));
                    setMatches((current) => [...current, { seats: [seat(available[0]), seat(available[1])] }]);
                }}>Create match</button>
            <button type="button" disabled={!ready} onClick={() => { start(matches); }}>Start fighter matches</button>
        </div>
    </section>;
}
