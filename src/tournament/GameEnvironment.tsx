import { createContext, useContext, useEffect, useState } from 'react';
import type { GamePlugin, PlayerGameProps } from './types';
import Snowfall from '../components/Snowfall';
import '../styles/game-environment.css';

export type ChristmasEnvironment = 'forest' | 'ice' | 'kitchen' | 'workshop' | 'village' | 'sky';
const environments: Record<string, ChristmasEnvironment> = {
    'ice-bump': 'ice', 'holiday-rooms': 'village', chameleon: 'forest',
    'merry-mug-match': 'workshop', 'present-pop': 'village', 'gingerbread-slice': 'kitchen',
    'solstice-sled': 'forest', 'jingle-jump': 'forest', 'workshop-wander': 'workshop',
    'garland-gauntlet': 'ice', 'penguin-parade': 'ice', 'ice-chipper': 'ice', 'penguin-whack': 'ice', 'elf-escape': 'workshop', 'festive-fighters': 'village'
};
export const environmentForGame = (gameId: string): ChristmasEnvironment => environments[gameId] ?? 'village';
const EnvironmentContext = createContext<{ theme: ChristmasEnvironment; seed: string }>({ theme: 'village', seed: '' });
export const useGameEnvironment = (): { theme: ChristmasEnvironment; seed: string } => useContext(EnvironmentContext);

export const INSTRUCTIONS_DURATION_MS = 5_000;

/** Start a dismissible instruction timer; return a function that cancels it. */
export function scheduleInstructionDismiss(dismiss: () => void): () => void {
    const timer = setTimeout(dismiss, INSTRUCTIONS_DURATION_MS);
    return () => { clearTimeout(timer); };
}

export function GameInstructions({ name, instructions }: Pick<GamePlugin, 'name' | 'instructions'>): React.ReactNode {
    const [visible, setVisible] = useState(true);
    useEffect(() => scheduleInstructionDismiss(() => { setVisible(false); }), []);
    if (!instructions) return null;
    return <button type="button" className={`game-instructions${visible ? '' : ' game-instructions--hidden'}`}
        onClick={() => { setVisible(false); }} tabIndex={visible ? 0 : -1} aria-hidden={!visible}>
        <span className="game-instructions__panel">
            <strong>{name}</strong>
            {(Array.isArray(instructions) ? instructions : [instructions]).map((line, index) => <span key={index}>{line}</span>)}
            <small>Tap to dismiss</small>
        </span>
    </button>;
}

function instructionLines(instructions: string | string[] | undefined): string[] {
    return instructions === undefined ? [] : Array.isArray(instructions) ? instructions : [instructions];
}

interface GameBriefingProps extends Pick<GamePlugin, 'name' | 'instructions'> {
    readyCount: number;
    total: number;
    /** Omitted for spectators, such as the host or players sitting out. */
    ready?: boolean;
    onReady?: () => void;
}

/** Instructions shown before a hosted round; the game starts only after every player checks "I'm ready". */
export function GameBriefing({ name, instructions, readyCount, total, ready, onReady }: GameBriefingProps): React.ReactNode {
    return <div className="game-briefing">
        <strong>{name}</strong>
        {instructionLines(instructions).map((line, index) => <p key={index}>{line}</p>)}
        {onReady && <label className="game-briefing__ready">
            <input type="checkbox" checked={Boolean(ready)} disabled={ready} onChange={onReady} /> I&apos;m ready
        </label>}
        <p role="status">{readyCount} of {total} players ready. The game starts when everyone is ready.</p>
    </div>;
}

export function withGameEnvironment(View: React.ComponentType<PlayerGameProps>, game?: Pick<GamePlugin, 'name' | 'instructions'>): React.ComponentType<PlayerGameProps> {
    return function EnvironmentView(props: PlayerGameProps): React.ReactNode {
        const theme = environmentForGame(props.round.gameId);
        return <EnvironmentContext value={{ theme, seed: props.round.id }}>
            <div className={`game-environment environment-${theme}`} data-environment={theme}>
                <span className="environment-caption">{props.round.gameId === 'solstice-sled' ? 'Christmas mountain slope'
                    : theme === 'ice' ? 'Christmas ice floes' : `Christmas ${theme}`}</span>
                <View {...props} />
                <Snowfall seed={props.round.id} />
                {props.preview && game?.instructions && <GameInstructions key={props.round.id} name={game.name} instructions={game.instructions} />}
            </div>
        </EnvironmentContext>;
    };
}
