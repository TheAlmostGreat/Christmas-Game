import { AvatarPortrait } from './AvatarPortrait';
import type { AvatarId } from './avatars';
import type { LobbyPosition } from './lobbyPhysics';

export const characterSpriteRows: Record<AvatarId, number> = {
    harry: 0,
    amber: 1,
    andrew: 2,
    nina: 3,
    chris: 4,
    lauren: 5,
    mark: 6,
    'julia-1': 7,
    'julia-2': 8,
    alex: 9,
    graham: 10,
    taylor: 11,
};

export function LobbyCharacter({ avatarId, position, ref }: { avatarId: AvatarId | null; position: LobbyPosition; ref?: Ref<HTMLDivElement> }): React.ReactNode {
    if (!avatarId) return <div ref={ref} className="lobby-character-placeholder" aria-hidden="true"><AvatarPortrait avatarId={null} /></div>;
    const pose = position.grounded === false ? 'jumping' : position.moving ? 'running' : 'standing';
    return <div ref={ref} className={`lobby-sprite ${pose} ${position.facing === -1 ? 'facing-left' : 'facing-right'}`} aria-hidden="true"
        style={{ backgroundImage: `url("${import.meta.env.BASE_URL}sprites/lobby-characters.png")`, backgroundPositionY: -characterSpriteRows[avatarId] * 100 }} />;
}
import type { Ref } from 'react';
