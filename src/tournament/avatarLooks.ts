import type { AvatarId } from './avatars';

export interface AvatarLook {
    skin: string; hair: string; outfit: string; background: string;
    hairStyle: 'short' | 'long' | 'parted' | 'spiky';
    beard?: 'short' | 'long' | 'moustache';
    accessory?: 'beret' | 'knit' | 'straw' | 'glasses' | 'hearts';
}

export const avatarLooks: Record<AvatarId, AvatarLook> = {
    harry: { skin: '#eab392', hair: '#593827', outfit: '#447d92', background: '#b8e4ed', hairStyle: 'short', beard: 'short' },
    amber: { skin: '#efc3a9', hair: '#493026', outfit: '#c05a5c', background: '#f5d6b7', hairStyle: 'long', accessory: 'beret' },
    chris: { skin: '#82513f', hair: '#252127', outfit: '#68727d', background: '#a9d8c9', hairStyle: 'short' },
    nina: { skin: '#e7b196', hair: '#4d3025', outfit: '#f5e5d7', background: '#b8d7b4', hairStyle: 'long' },
    graham: { skin: '#e7b49a', hair: '#2c272a', outfit: '#467fa0', background: '#ffcf96', hairStyle: 'parted', beard: 'moustache' },
    taylor: { skin: '#dca48e', hair: '#28212a', outfit: '#a62c70', background: '#e8b6dd', hairStyle: 'long' },
    alex: { skin: '#e1ae8d', hair: '#312723', outfit: '#3e5962', background: '#c7dcdf', hairStyle: 'spiky', beard: 'short', accessory: 'glasses' },
    lauren: { skin: '#efbd9c', hair: '#5d392b', outfit: '#7c9288', background: '#c9e2dd', hairStyle: 'long', accessory: 'knit' },
    mark: { skin: '#e5b292', hair: '#674838', outfit: '#415b64', background: '#d7d2c1', hairStyle: 'short', beard: 'long' },
    'julia-1': { skin: '#f1c0a3', hair: '#f3d16b', outfit: '#ef7e92', background: '#ffe1a0', hairStyle: 'long' },
    'julia-2': { skin: '#edb89b', hair: '#6f4935', outfit: '#b05a94', background: '#f5c5ce', hairStyle: 'long', accessory: 'hearts' },
    andrew: { skin: '#d9a482', hair: '#563a2d', outfit: '#e99d5d', background: '#b8dce2', hairStyle: 'short', accessory: 'straw' }
};
