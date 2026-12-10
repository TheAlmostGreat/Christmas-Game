import { AvatarPortrait } from './AvatarPortrait';
import { avatarLooks } from './avatarLooks';
import type { AvatarId } from './avatars';
import type { LobbyPosition } from './lobbyPhysics';

export function LobbyCharacter({ avatarId, position }: { avatarId: AvatarId | null; position: LobbyPosition }): React.ReactNode {
    const look = avatarId ? avatarLooks[avatarId] : undefined;
    const pose = position.grounded === false ? 'jumping' : position.moving ? 'running' : 'standing';
    return <div className={`lobby-rig ${pose} ${position.facing === -1 ? 'facing-left' : 'facing-right'}`} aria-hidden="true"
        style={{ '--coat': look?.outfit ?? '#687d82', '--skin': look?.skin ?? '#b8c5c6' } as React.CSSProperties}>
        <div className="lobby-rig-arm arm-back"><i /></div>
        <div className="lobby-rig-leg leg-back"><i /></div>
        <div className="lobby-rig-leg leg-front"><i /></div>
        <div className="lobby-rig-body"><div className="lobby-rig-scarf" /><div className="lobby-rig-belt" /></div>
        <div className="lobby-rig-arm arm-front"><i /></div>
        <div className="lobby-rig-head"><AvatarPortrait avatarId={avatarId} /></div>
    </div>;
}
