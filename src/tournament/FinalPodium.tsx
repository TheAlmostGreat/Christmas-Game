import { AvatarPortrait } from './AvatarPortrait';
import { characterSpriteRows } from './LobbyCharacter';
import type { Standing } from './finalPodium';
import '../styles/final-podium.css';

export default function FinalPodium({ standings }: { standings: readonly Standing[] }): React.ReactNode {
    return <section className="final-podium" aria-label="Final tournament podium">
        <div className="final-podium-heading">
            <span className="badge">TOURNAMENT COMPLETE</span>
            <h2>Final podium</h2>
            <p>Congratulations to everyone who played!</p>
        </div>
        <ol className="final-podium-standings">
            {standings.map((standing) => <li key={standing.id} className={`final-podium-place place-${Math.min(standing.rank, 4)}`}>
                <span className="final-podium-rank">#{standing.rank}</span>
                <div className="final-podium-celebration" aria-hidden="true">
                    {standing.members.map((player) => <div key={player.id} className="final-podium-cheer">
                        {player.avatarId
                            ? <div className="final-podium-sprite" style={{
                                backgroundImage: `url("${import.meta.env.BASE_URL}sprites/lobby-characters.png")`,
                                backgroundPositionY: -characterSpriteRows[player.avatarId] * 72
                            }} />
                            : <AvatarPortrait avatarId={null} className="final-podium-placeholder" />}
                    </div>)}
                </div>
                <strong>{[...standing.members.map((player) => player.name), ...(standing.standIn ? [standing.standIn.name] : [])].join(' & ')}</strong>
                <span>{standing.score} {standing.score === 1 ? 'point' : 'points'}</span>
            </li>)}
        </ol>
    </section>;
}
