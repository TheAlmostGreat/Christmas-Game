import { avatarLooks } from './avatarLooks';
import type { AvatarId } from './avatars';

export type FigureBlock = (color: string, x: number, y: number, z: number, width: number, height: number, depth: number) => void;

/** Adds blocky features to either a person or the Ice Bump penguin silhouette. */
export function addAvatarFigure(emit: FigureBlock, id: AvatarId | null, kind: 'person' | 'penguin', fallback = '#447d92'): void {
    const height = kind === 'person' ? id === 'mark' ? 1.22 : id === 'julia-1' ? 1.12 : id === 'chris' ? .9 : 1 : 1;
    const width = kind === 'person' ? id === 'mark' ? .8 : id === 'chris' ? 1.18 : 1 : 1;
    const block: FigureBlock = (color, x, y, z, w, h, d) => { emit(color, x * width, y * height, z, w * width, h * height, d); };
    const look = id ? avatarLooks[id] : undefined;
    const skin = look?.skin ?? '#dfad91', hair = look?.hair ?? '#54392e', outfit = look?.outfit ?? fallback;
    if (kind === 'person') {
        block(outfit, 0, .72, 0, .64, .75, .4);
        block(skin, 0, 1.38, 0, .58, .58, .48);
        for (const side of [-1, 1]) {
            block(outfit, side * .43, .73, 0, .2, .65, .34);
            block(skin, side * .43, .36, 0, .19, .16, .3);
            block(id === 'andrew' ? skin : '#34414d', side * .17, .18, 0, .25, .36, .34);
            if (id === 'andrew') block('#596e70', side * .17, .3, 0, .26, .18, .35);
            block('#252b30', side * .17, .06, .08, .27, .12, .48);
            block('#29212a', side * .14, 1.42, .25, .065, .075, .04);
        }
        block(hair, 0, 1.69, 0, .62, .18, .5);
        if (look?.hairStyle === 'long') for (const side of [-1, 1]) block(hair, side * .33, 1.27, -.05, .14, .75, .5);
        if (look?.hairStyle === 'spiky') for (const x of [-.2, 0, .2]) block(hair, x, 1.84, 0, .14, .2, .38);
        if (look?.beard === 'short' || look?.beard === 'long') block(hair, 0, look.beard === 'long' ? 1.05 : 1.22, .26, .48, look.beard === 'long' ? .55 : .18, .08);
        if (look?.beard === 'moustache') block(hair, 0, 1.29, .26, .34, .07, .08);
        if (id === 'chris') { block('#f7f3e8', 0, .91, .21, .22, .32, .04); block('#923c49', 0, .85, .24, .08, .25, .04); }
        if (id === 'nina') for (const x of [-.18, .15]) block('#d8879c', x, .65, .22, .09, .09, .04);
        if (id === 'andrew') { block('#665246', 0, .54, .23, .6, .08, .08); block('#4a403a', .12, .5, .28, .23, .16, .12); }
    } else {
        // Hair and accessories sit above the penguin's existing face and animated wings.
        block(hair, 0, 1.53, -.02, .7, .14, .62);
        if (look?.hairStyle === 'long') for (const side of [-1, 1]) block(hair, side * .34, 1.18, -.03, .14, .65, .52);
        if (look?.hairStyle === 'spiky') for (const x of [-.2, 0, .2]) block(hair, x, 1.65, 0, .14, .16, .4);
        if (look?.beard) block(hair, 0, .99, .42, .38, look.beard === 'long' ? .4 : .09, .08);
        block(outfit, 0, .68, .41, .32, .16, .05);
    }
    const headY = kind === 'person' ? 1.38 : 1.22;
    const front = kind === 'person' ? .29 : .45;
    const top = kind === 'person' ? 1.78 : 1.62;
    if (look?.accessory === 'glasses' || look?.accessory === 'hearts' || look?.accessory === 'straw') {
        const color = look.accessory === 'hearts' ? '#e84d78' : '#283039';
        for (const side of [-1, 1]) block(color, side * .15, headY + .04, front, .22, .13, .06);
        block(color, 0, headY + .04, front, .12, .04, .06);
    }
    if (look?.accessory === 'beret') block('#a43246', 0, top, 0, .72, .14, .58);
    if (look?.accessory === 'knit') { block('#92999f', 0, top, 0, .7, .22, .58); block('#c1c7c9', 0, top + .17, 0, .18, .14, .18); }
    if (look?.accessory === 'straw') { block('#b9894d', 0, top, 0, .86, .08, .7); block('#d5ad68', 0, top + .13, 0, .55, .22, .48); }
}
