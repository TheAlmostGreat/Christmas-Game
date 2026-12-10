export const avatars = [
    { id: 'graham', name: 'Graham' },
    { id: 'andrew', name: 'Andrew' },
    { id: 'mark', name: 'Mark' },
    { id: 'chris', name: 'Chris' },
    { id: 'alex', name: 'Alex' },
    { id: 'harry', name: 'Harry' },
    { id: 'amber', name: 'Amber' },
    { id: 'julia-1', name: 'Julia B' },
    { id: 'julia-2', name: 'Julia E' },
    { id: 'nina', name: 'Nina' },
    { id: 'taylor', name: 'Taylor' },
    { id: 'lauren', name: 'Lauren' }
] as const;

export type AvatarId = (typeof avatars)[number]['id'];

export function isAvatarId(value: unknown): value is AvatarId {
    return avatars.some((avatar) => avatar.id === value);
}

export function avatarName(id: AvatarId | null): string {
    return avatars.find((avatar) => avatar.id === id)?.name ?? 'No avatar';
}
