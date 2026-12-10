import { avatarName, type AvatarId } from './avatars';
import { avatarLooks } from './avatarLooks';

const avatarPortraitFiles: Record<AvatarId, string> = {
    harry: 'harry.png',
    amber: 'amber.png',
    andrew: 'andrew.png',
    nina: 'nina.png',
    chris: 'chris.png',
    lauren: 'lauren.png',
    mark: 'mark.png',
    'julia-1': 'julia-1.png',
    'julia-2': 'julia-2.png',
    alex: 'alex.png',
    graham: 'graham.png',
    taylor: 'taylor.png',
};

export function avatarPortraitSource(avatarId: AvatarId): string | undefined {
    const file = avatarPortraitFiles[avatarId];
    return file ? `${import.meta.env.BASE_URL}avatars/${file}` : undefined;
}

/** Portrait art from the supplied character sheet, with a neutral placeholder for unselected avatars. */
export function AvatarPortrait({ avatarId, className }: { avatarId: AvatarId | null; className?: string }): React.ReactNode {
    if (!avatarId) return <svg className={className} viewBox="0 0 120 120" role="img" aria-label="No avatar"><circle cx="60" cy="60" r="58" fill="#d5e0e1"/><circle cx="60" cy="48" r="20" fill="#96a9ac"/><path d="M22 114 Q27 76 60 76 T98 114" fill="#96a9ac"/></svg>;
    const portraitSource = avatarPortraitSource(avatarId);
    if (portraitSource) return <img className={className} src={portraitSource} alt={avatarName(avatarId)} />;
    const look = avatarLooks[avatarId];
    const long = look.hairStyle === 'long';
    return <svg className={className} viewBox="0 0 120 120" role="img" aria-label={avatarName(avatarId)}>
        <rect width="120" height="120" rx="25" fill={look.background}/>
        {avatarId === 'mark' ? <>
            <path d="M5 120 Q7 88 34 80 L86 80 Q113 88 115 120" fill={look.outfit}/>
            <path d="M31 0 H89 L87 25 Q85 40 77 44 L75 62 H45 L43 44 Q35 40 33 25 Z" fill={look.skin}/>
            <path d="M30 4 Q60 17 90 4 L88 31 Q87 79 60 110 Q33 79 32 31 Z" fill={look.hair}/>
            <path d="M47 29 Q60 24 73 29" fill="none" stroke="#302521" strokeWidth="3"/>
        </> : <>
            {long && <path d="M26 50 Q21 9 60 10 Q99 9 94 50 L99 103 H21 Z" fill={look.hair}/>}
            <path d="M9 120 Q11 88 42 83 L78 83 Q109 88 111 120" fill={look.outfit}/>
            {avatarId === 'nina' && <g fill="#d8879c"><circle cx="29" cy="105" r="4"/><circle cx="44" cy="96" r="3"/><circle cx="83" cy="100" r="4"/><circle cx="70" cy="111" r="3"/></g>}
            {avatarId === 'amber' && <path d="M40 89 Q60 110 80 89" fill="none" stroke="#f7dec5" strokeWidth="4"/>}
            {avatarId === 'chris' && <><path d="M40 86 L53 104 L60 91 L67 104 L80 86" fill="#f2f1e9"/><path d="M60 91 L55 105 L60 116 L65 105 Z" fill="#8c3341"/></>}
            {avatarId === 'andrew' && <><path d="M34 115 H86" stroke="#6e5240" strokeWidth="7"/><rect x="51" y="106" width="25" height="12" rx="4" fill="#53483f"/></>}
            <path d="M50 72 H70 V90 Q60 99 50 90 Z" fill={look.skin}/>
            <ellipse cx="60" cy="51" rx="29" ry="34" fill={look.skin}/>
            <path d={look.hairStyle === 'spiky' ? 'M30 47 L27 23 L37 29 L39 13 L48 24 L58 10 L65 22 L77 13 L80 26 L91 20 L89 47 Q80 32 60 33 Q40 32 30 47 Z' : look.hairStyle === 'parted' ? 'M30 43 Q25 11 60 13 Q95 11 90 43 Q80 26 61 24 Q50 36 30 43 Z' : 'M30 43 Q25 10 60 12 Q95 10 90 43 Q78 27 60 30 Q42 28 30 43 Z'} fill={look.hair}/>
            {look.beard === 'short' && <path d="M32 57 Q33 88 60 88 Q87 88 88 57 Q81 67 72 69 Q60 74 48 69 Q39 67 32 57 Z" fill={look.hair}/>}
            {look.beard === 'moustache' && <path d="M45 66 Q53 58 60 65 Q67 58 75 66 Q69 72 60 68 Q51 72 45 66" fill={look.hair}/>}
            <circle cx="47" cy="50" r="3" fill="#29212a"/><circle cx="73" cy="50" r="3" fill="#29212a"/>
            {avatarId === 'harry' ? <path d="M43 69 Q60 84 77 69 Q60 75 43 69" fill="#fff" stroke="#642f30" strokeWidth="1"/> : <path d={avatarId === 'julia-1' ? 'M48 68 Q60 82 72 68' : 'M51 71 Q60 77 69 71'} fill="none" stroke="#7c4243" strokeWidth="2.5" strokeLinecap="round"/>}
            {look.accessory === 'glasses' && <g fill="#262b34" stroke="#262b34" strokeWidth="3"><rect x="32" y="42" width="22" height="14" rx="4"/><rect x="66" y="42" width="22" height="14" rx="4"/><path d="M54 47 H66"/></g>}
            {look.accessory === 'hearts' && <g fill="#e84d78" stroke="#f9e3df" strokeWidth="1.5"><path d="M44 58 C22 45 31 36 41 43 C46 35 58 41 44 58 Z"/><path d="M76 58 C54 45 63 36 73 43 C78 35 90 41 76 58 Z"/><path d="M54 47 H66" stroke="#e84d78" strokeWidth="3"/></g>}
            {look.accessory === 'beret' && <><path d="M25 29 Q30 8 60 13 Q89 5 95 26 Q66 35 25 29" fill="#a43246"/><path d="M60 12 L66 8" stroke="#a43246" strokeWidth="4"/></>}
            {look.accessory === 'knit' && <><path d="M28 34 Q27 9 60 9 Q93 9 92 34 Z" fill="#92999f"/><path d="M26 30 H94 V39 H26 Z" fill="#737e86"/><circle cx="60" cy="8" r="8" fill="#92999f"/></>}
            {look.accessory === 'straw' && <><path d="M30 28 L38 9 H81 L90 28" fill="#d5ad68"/><path d="M25 27 H95" stroke="#aa7c43" strokeWidth="7"/><path d="M39 22 H81" stroke="#6a594c" strokeWidth="4"/><g fill="#303b3e"><rect x="33" y="43" width="21" height="13" rx="5"/><rect x="66" y="43" width="21" height="13" rx="5"/><path d="M52 47 H68 V50 H52 Z"/></g></>}
        </>}
    </svg>;
}
