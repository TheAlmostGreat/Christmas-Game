import { AvatarPortrait } from '@/tournament/AvatarPortrait';
import { avatars, isAvatarId, type AvatarId } from '@/tournament/avatars';

export default function AvatarSelector({ avatarId, onChange }: {
    avatarId: AvatarId | null;
    onChange: (avatarId: AvatarId | null) => void;
}): React.ReactNode {
    return <>
        <label htmlFor="avatar">Choose your character</label>
        <select id="avatar" name="avatar" value={avatarId ?? ''} required
            onChange={(event) => {
                const value = event.target.value;
                if (value === '' || isAvatarId(value)) onChange(value === '' ? null : value);
            }}>
            <option value="">Select a character</option>
            {avatars.map((avatar) => <option key={avatar.id} value={avatar.id}>{avatar.name}</option>)}
        </select>
        {avatarId && <AvatarPortrait avatarId={avatarId} className="avatar-selection-portrait" />}
    </>;
}
