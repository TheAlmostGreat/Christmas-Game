import { createContext, useContext } from 'react';
import type { PlayerGameProps } from './types';
import Snowfall from '../components/Snowfall';
import '../styles/game-environment.css';

export type ChristmasEnvironment = 'forest' | 'ice' | 'kitchen' | 'workshop' | 'village' | 'sky';
const environments: Record<string, ChristmasEnvironment> = {
    'ice-bump': 'ice', 'holiday-rooms': 'village', chameleon: 'forest',
    'merry-mug-match': 'workshop', 'present-pop': 'village', 'gingerbread-slice': 'kitchen',
    'solstice-sled': 'forest', 'jingle-jump': 'forest', 'workshop-wander': 'workshop',
    'garland-gauntlet': 'ice', 'penguin-parade': 'ice', 'ice-chipper': 'ice', 'elf-escape': 'workshop', 'festive-fighters': 'village'
};
export const environmentForGame = (gameId: string): ChristmasEnvironment => environments[gameId] ?? 'village';
const EnvironmentContext = createContext<{ theme: ChristmasEnvironment; seed: string }>({ theme: 'village', seed: '' });
export const useGameEnvironment = (): { theme: ChristmasEnvironment; seed: string } => useContext(EnvironmentContext);

export function withGameEnvironment(View: React.ComponentType<PlayerGameProps>): React.ComponentType<PlayerGameProps> {
    return function EnvironmentView(props: PlayerGameProps): React.ReactNode {
        const theme = environmentForGame(props.round.gameId);
        return <EnvironmentContext value={{ theme, seed: props.round.id }}>
            <div className={`game-environment environment-${theme}`} data-environment={theme}>
                <span className="environment-caption">{props.round.gameId === 'solstice-sled' ? 'Christmas mountain slope'
                    : theme === 'ice' ? 'Christmas ice floes' : `Christmas ${theme}`}</span>
                <View {...props} />
                <Snowfall seed={props.round.id} />
            </div>
        </EnvironmentContext>;
    };
}
