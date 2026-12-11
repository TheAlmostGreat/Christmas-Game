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
    return <div className={`game-instructions${visible ? '' : ' game-instructions--hidden'}`}>
        <button type="button" className="game-instructions__panel" onClick={() => { setVisible(false); }}
            tabIndex={visible ? 0 : -1} aria-hidden={!visible}>
            <strong>{name}</strong>
            {(Array.isArray(instructions) ? instructions : [instructions]).map((line, index) => <span key={index}>{line}</span>)}
            <small>Tap to dismiss</small>
        </button>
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
                {game?.instructions && <GameInstructions key={props.round.id} name={game.name} instructions={game.instructions} />}
            </div>
        </EnvironmentContext>;
    };
}
