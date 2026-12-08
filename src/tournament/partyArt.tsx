export const festiveColors = ['candy', 'pine', 'gold', 'ice'] as const;
export type FestiveColor = typeof festiveColors[number];
export const colorNames: Record<FestiveColor, string> = {
    candy: 'Red', pine: 'Green', gold: 'Gold', ice: 'Blue'
};

export function Present({ color }: { color: FestiveColor }): React.ReactNode {
    return <svg className="party-icon" viewBox="0 0 64 64" aria-hidden="true">
        <g stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
            <rect x="7" y="24" width="50" height="33" rx="5" fill={`var(--${color})`} />
            <path d="M27 24h10v33H27z M7 35h50v8H7z" fill="var(--cream)" />
            <path d="M32 24C9 23 16 6 25 12c5 3 7 8 7 12z M32 24C55 23 48 6 39 12c-5 3-7 8-7 12z" fill="var(--gold)" />
        </g>
    </svg>;
}

export function randomColor(): FestiveColor {
    return festiveColors[Math.floor(Math.random() * festiveColors.length)]!;
}

export function shufflePlayers(playerIds: string[]): string[] {
    const players = [...playerIds];
    for (let index = players.length - 1; index > 0; index--) {
        const other = Math.floor(Math.random() * (index + 1));
        [players[index], players[other]] = [players[other]!, players[index]!];
    }
    return players;
}

export function fourPlayers(playerIds: string[], randomize = true): string[] {
    if (playerIds.length !== 4 || new Set(playerIds).size !== 4) throw new Error('This game needs exactly four different players.');
    return randomize ? shufflePlayers(playerIds) : [...playerIds];
}
