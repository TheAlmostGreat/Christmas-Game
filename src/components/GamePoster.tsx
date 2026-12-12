import '../styles/game-posters.css';
import { HolidayRoomsScene } from './HolidayRoomsArt';
import { ChameleonScene } from '@/tournament/chameleonArt';

interface GamePosterProps {
    gameId: string;
    name: string;
    mode: string;
}

function Present({ x, y, color = 'var(--candy)' }: { x: number; y: number; color?: string }): React.ReactNode {
    return (
        <g transform={`translate(${x} ${y})`}>
            <rect x="2" y="12" width="48" height="39" rx="4" fill={color} />
            <path d="M22 12 H30 V51 H22 Z M2 25 H50 V32 H2 Z" fill="var(--gold)" />
            <path d="M26 12 C5 12 10 -2 19 2 Q26 4 26 12 C26 4 33 2 38 2 C47 -2 51 12 26 12 Z" fill="var(--gold)" />
        </g>
    );
}

function Elf({ x, y, color = 'var(--pine)', flip = false }: { x: number; y: number; color?: string; flip?: boolean }): React.ReactNode {
    return (
        <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
            <path d="M-23 51 Q-25 23 0 23 Q25 23 23 51 Z" fill={color} />
            <circle cy="17" r="20" fill="var(--cream)" />
            <path d="M-20 11 Q-19 -13 1 -16 L20 6 Q7 0 -20 11 Z" fill={color} />
            <circle cx="18" cy="5" r="5" fill="var(--gold)" />
            <circle cx="-7" cy="18" r="2" fill="var(--ink)" stroke="none" />
            <circle cx="7" cy="18" r="2" fill="var(--ink)" stroke="none" />
            <path d="M-5 25 Q0 29 5 25" fill="none" />
        </g>
    );
}

function Snowflake({ x, y, size = 17 }: { x: number; y: number; size?: number }): React.ReactNode {
    return (
        <g transform={`translate(${x} ${y}) scale(${size / 17})`} fill="none" stroke="var(--snow)" strokeWidth="4">
            <path d="M0 -17 V17 M-15 -9 L15 9 M-15 9 L15 -9" />
        </g>
    );
}

function Penguin({ x, y, color = 'var(--pine)' }: { x: number; y: number; color?: string }): React.ReactNode {
    return <g transform={`translate(${x} ${y})`}>
        <ellipse cy="25" rx="23" ry="33" fill={color} />
        <ellipse cy="34" rx="14" ry="20" fill="var(--snow)" />
        <circle cx="-7" cy="12" r="2" fill="var(--ink)" stroke="none" />
        <circle cx="7" cy="12" r="2" fill="var(--ink)" stroke="none" />
        <path d="M-5 19 H5 L0 25 Z" fill="var(--gold)" />
        <path d="M-16 55 L-26 60 H-10 M16 55 L26 60 H10" fill="var(--gold)" />
    </g>;
}

function PosterScene({ gameId }: { gameId: string }): React.ReactNode {
    switch (gameId) {
        case 'elf-escape':
            return <>
                <rect x="25" y="22" width="190" height="170" rx="8" fill="var(--pine)" />
                <path d="M47 46 H191 V166 H47 Z M47 91 H139 V46 M94 91 V166 M139 123 H191" fill="none" stroke="var(--cream)" strokeWidth="13" />
                <path d="M170 146 L176 157 L189 159 L179 168 L182 181 L170 175 L158 181 L161 168 L151 159 L164 157 Z" fill="var(--gold)" />
                <Elf x={66} y={110} color="var(--candy)" /><Elf x={164} y={68} />
            </>;
        case 'festive-fighters':
            return <>
                <path d="M12 173 Q120 147 228 173 V207 H12 Z" fill="var(--snow)" />
                <Elf x={64} y={91} color="var(--candy)" /><Elf x={176} y={91} flip />
                <path d="M83 125 L103 111 M157 125 L137 111" fill="none" stroke="var(--cream)" strokeWidth="12" />
                <circle cx="103" cy="111" r="10" fill="var(--gold)" /><circle cx="137" cy="111" r="10" fill="var(--gold)" />
                <path d="M112 74 L120 56 L127 74 L144 70 L134 86 L143 99 L125 95 L115 109 L112 92 L96 88 Z" fill="var(--gold)" />
                <Snowflake x={37} y={36} size={11} /><Snowflake x={203} y={36} size={11} />
            </>;
        case 'ice-chipper':
            return <>
                <path d="M12 176 Q120 160 228 176 V207 H12 Z" fill="var(--ice)" />
                <path d="M40 177 L58 118 L83 98 L101 52 L127 86 L150 74 L176 128 L196 177 Z" fill="var(--snow)" />
                <path d="M83 98 L101 52 L127 86 L112 101 Z M150 74 L176 128 L158 120 Z" fill="var(--ice)" />
                <path d="M178 44 L132 104" fill="none" stroke="var(--cocoa)" strokeWidth="9" />
                <path d="M158 28 Q186 30 204 56 Q182 44 166 48 Z" fill="var(--snow)" />
                <path d="M150 113 L140 102 M144 122 L128 121 M159 124 L162 140" fill="none" stroke="var(--gold)" strokeWidth="4" />
                <path d="M118 120 L126 112 L130 124 Z M106 136 L112 128 L117 139 Z M136 140 L144 134 L145 146 Z" fill="var(--ice)" />
            </>;
        case 'penguin-whack':
            return <>
                <path d="M10 120 Q120 100 230 120 V207 H10 Z" fill="var(--ice)" />
                <ellipse cx="62" cy="150" rx="30" ry="10" fill="var(--ink)" /><ellipse cx="178" cy="150" rx="30" ry="10" fill="var(--ink)" />
                <ellipse cx="120" cy="186" rx="34" ry="11" fill="var(--ink)" />
                <Penguin x={120} y={118} color="var(--ink)" />
                <path d="M120 112 Q130 96 150 104" fill="var(--candy)" />
                <path d="M164 60 L200 30" fill="none" stroke="var(--cocoa)" strokeWidth="9" />
                <rect x="180" y="12" width="40" height="26" rx="6" fill="var(--candy)" transform="rotate(40 200 25)" />
                <path d="M96 100 L86 90 M144 100 L154 88 M120 92 V80" fill="none" stroke="var(--gold)" strokeWidth="5" />
                <Snowflake x={36} y={40} size={12} />
            </>;
        case 'penguin-parade':
            return <>
                <path d="M14 174 Q120 146 226 174 V207 H14 Z" fill="var(--snow)" />
                <Penguin x={55} y={79} color="var(--pine)" /><Penguin x={121} y={64} color="var(--candy)" /><Penguin x={186} y={79} />
                <path d="M21 90 L9 84 M217 90 L230 84" fill="none" stroke="var(--gold)" strokeWidth="5" />
                <Snowflake x={37} y={34} size={11} />
            </>;
        case 'garland-gauntlet':
            return <>
                <ellipse cx="120" cy="167" rx="99" ry="26" fill="var(--ice)" />
                <path d="M114 44 H126 V162 H114 Z" fill="var(--cocoa)" />
                <circle cx="120" cy="44" r="13" fill="var(--gold)" />
                <path d="M23 119 Q120 161 217 119" fill="none" stroke="var(--pine)" strokeWidth="10" />
                <Elf x={66} y={76} color="var(--candy)" /><Elf x={174} y={76} flip />
            </>;
        case 'workshop-wander':
            return <>
                <path d="M37 181 V41 H172 V181 Z" fill="var(--pine)" />
                <path d="M58 62 H150 V159 H58 Z" fill="var(--cream)" />
                <path d="M70 109 H140 M105 62 V159" fill="none" stroke="var(--ink)" strokeWidth="4" />
                <Present x={86} y={91} /><Elf x={182} y={122} color="var(--candy)" flip />
                <Snowflake x={205} y={31} size={11} />
            </>;
        case 'jingle-jump':
            return <>
                <path d="M15 167 Q120 142 225 167 V205 H15 Z" fill="var(--snow)" />
                <Elf x={120} y={91} color="var(--candy)" />
                <path d="M20 95 Q120 13 220 95" fill="none" stroke="var(--pine)" strokeWidth="9" />
                <circle cx="69" cy="65" r="6" fill="var(--gold)" /><circle cx="171" cy="65" r="6" fill="var(--gold)" />
                <Snowflake x={206} y={30} size={11} />
            </>;
        case 'solstice-sled':
            return <>
                <path d="M22 171 Q75 113 128 133 Q170 145 222 77 V205 H22 Z" fill="var(--snow)" />
                <path d="M52 150 H148 Q145 173 125 173 H76 Q57 173 52 150 Z" fill="var(--candy)" />
                <path d="M58 177 Q63 190 80 190 H140 Q155 190 159 177" fill="none" stroke="var(--gold)" strokeWidth="6" />
                <Elf x={99} y={91} /><Snowflake x={198} y={32} size={14} />
            </>;
        case 'gingerbread-slice':
            return <>
                <path d="M56 42 H180 L200 102 L174 166 H65 L40 103 Z" fill="var(--cocoa)" />
                <path d="M119 29 V179" fill="none" stroke="var(--snow)" strokeWidth="5" strokeDasharray="9 7" />
                <Elf x={29} y={127} /><Elf x={212} y={127} color="var(--candy)" flip />
                <Snowflake x={198} y={32} size={11} />
            </>;
        case 'present-pop':
            return <>
                <Present x={94} y={72} /><Present x={27} y={125} color="var(--pine)" /><Present x={163} y={125} color="var(--ice)" />
                <path d="M120 45 V20 M99 51 L81 34 M141 51 L159 34" fill="none" stroke="var(--gold)" strokeWidth="6" />
                <Snowflake x={37} y={42} size={11} /><Snowflake x={202} y={42} size={11} />
            </>;
        case 'merry-mug-match':
            return <>
                <Elf x={73} y={91} /><Elf x={167} y={91} color="var(--candy)" flip />
                <path d="M107 48 L120 34 L133 48 M108 157 L120 171 L132 157" fill="none" stroke="var(--gold)" strokeWidth="5" />
                <Snowflake x={37} y={37} size={11} /><Snowflake x={203} y={37} size={11} />
            </>;
        case 'holiday-rooms':
            return <HolidayRoomsScene />;
        case 'secret-santa':
            return <>
                <rect x="43" y="24" width="154" height="153" rx="8" fill="var(--snow)" />
                <path d="M66 138 Q75 101 101 114 Q119 75 140 109 Q156 91 175 140 Z" fill="none" stroke="var(--ink)" strokeWidth="5" />
                <circle cx="87" cy="69" r="13" fill="none" stroke="var(--ink)" strokeWidth="5" />
                <path d="M164 167 L201 109 L211 116 L174 174 L162 181 Z" fill="var(--candy)" />
                <Present x={23} y={139} color="var(--pine)" />
            </>;
        case 'holiday-quiz':
            return <>
                <path d="M38 43 Q38 25 57 25 H165 Q184 25 184 43 V110 Q184 129 165 129 H111 L83 148 L87 129 H57 Q38 129 38 110 Z" fill="var(--cream)" />
                <text x="111" y="108" textAnchor="middle" fontSize="83" fontFamily="Fredoka, sans-serif" fontWeight="700" fill="var(--candy)" stroke="none">?</text>
                <path d="M171 143 L177 154 L190 156 L181 165 L183 178 L171 172 L159 178 L161 165 L152 156 L165 154 Z" fill="var(--gold)" />
                <Elf x={52} y={142} /><Snowflake x={210} y={41} size={12} />
            </>;
        case '2048':
            return <>
                <g transform="rotate(-8 120 102)">
                    <rect x="39" y="22" width="162" height="162" rx="12" fill="var(--cocoa)" />
                    <rect x="49" y="32" width="66" height="66" rx="7" fill="var(--cream)" />
                    <rect x="125" y="32" width="66" height="66" rx="7" fill="var(--ice)" />
                    <rect x="49" y="108" width="66" height="66" rx="7" fill="var(--candy)" />
                    <rect x="125" y="108" width="66" height="66" rx="7" fill="var(--gold)" />
                    <g fontFamily="Fredoka, sans-serif" fontSize="31" fontWeight="700" textAnchor="middle" fill="var(--ink)" stroke="none">
                        <text x="82" y="75">2</text><text x="158" y="75">4</text>
                        <text x="82" y="151" fill="var(--snow)">8</text><text x="158" y="151">16</text>
                    </g>
                </g>
                <path d="M12 112 L25 112 M19 105 L26 112 L19 119 M213 83 L228 83 M220 76 L227 83 L220 90" fill="none" stroke="var(--snow)" strokeWidth="5" />
            </>;
        case 'snowflake-steps':
            return <>
                <path d="M12 179 Q75 162 122 182 Q176 161 228 179 V210 H12 Z" fill="var(--snow)" />
                <path d="M28 166 L65 151 L92 163 L55 179 Z M83 129 L120 114 L147 126 L110 142 Z M138 92 L175 77 L202 89 L165 105 Z" fill="var(--ice)" />
                <Snowflake x={55} y={163} size={7} /><Snowflake x={110} y={126} size={7} /><Snowflake x={165} y={89} size={7} />
                <Elf x={109} y={57} color="var(--candy)" />
                <path d="M134 53 Q161 33 183 48" fill="none" stroke="var(--gold)" strokeWidth="4" strokeDasharray="5 7" />
                <Snowflake x={201} y={30} size={14} />
            </>;
        case 'present-relay':
            return <>
                <path d="M12 163 Q119 137 228 163 V205 H12 Z" fill="var(--snow)" />
                <path d="M12 176 Q119 151 228 176" fill="none" stroke="var(--candy)" strokeWidth="5" strokeDasharray="14 12" />
                <Elf x={55} y={86} /><Elf x={185} y={86} color="var(--candy)" flip />
                <path d="M76 126 L104 119 M164 126 L139 119" fill="none" stroke="var(--ink)" strokeWidth="8" />
                <Present x={94} y={86} />
                <path d="M37 69 L24 59 M32 82 H15 M203 69 L216 59 M208 82 H225" fill="none" stroke="var(--gold)" strokeWidth="5" />
            </>;
        case 'lantern-lookout':
            return <>
                <path d="M12 184 Q57 165 105 182 Q165 161 228 183 V210 H12 Z" fill="var(--snow)" />
                <path d="M15 157 L40 99 L65 157 Z M171 155 L198 92 L225 155 Z" fill="var(--pine)" />
                <path d="M120 43 L59 158 Q120 176 181 158 Z" fill="var(--gold)" />
                <path d="M101 51 H139 L134 102 H106 Z" fill="var(--gold)" />
                <path d="M106 51 V43 Q106 29 120 29 Q134 29 134 43 V51 M98 50 H142 M104 102 H136" fill="none" strokeWidth="5" />
                <path d="M120 65 Q109 79 120 88 Q131 79 120 65 Z" fill="var(--candy)" />
                <Elf x={77} y={143} color="var(--pine)" /><Elf x={164} y={143} color="var(--candy)" flip />
            </>;
        case 'ice-bump':
            return <>
                <ellipse cx="120" cy="161" rx="105" ry="33" fill="var(--ice)" />
                <path d="M42 166 Q100 146 193 169 M98 137 L112 151 L97 162" fill="none" stroke="var(--snow)" strokeWidth="4" />
                <Penguin x={74} y={80} color="var(--candy)" /><Penguin x={164} y={80} />
                <path d="M103 101 L112 91 L120 102 L130 91 L138 102 L128 112 L135 121 L120 117 L107 122 L111 111 Z" fill="var(--gold)" />
                <path d="M35 86 L22 80 M201 86 L214 80" fill="none" stroke="var(--snow)" strokeWidth="5" />
            </>;
        case 'hex-hops':
            return <>
                <g fill="var(--ice)">
                    <path d="M40 118 L62 105 L84 118 V143 L62 156 L40 143 Z" />
                    <path d="M91 145 L113 132 L135 145 V170 L113 183 L91 170 Z" fill="var(--gold)" />
                    <path d="M142 118 L164 105 L186 118 V143 L164 156 L142 143 Z" />
                    <path d="M91 91 L113 78 L135 91 V116 L113 129 L91 116 Z" fill="var(--pine)" />
                </g>
                <Penguin x={165} y={48} color="var(--candy)" />
                <path d="M113 70 Q123 33 147 31" fill="none" stroke="var(--gold)" strokeWidth="4" strokeDasharray="5 7" />
                <Snowflake x={38} y={38} size={13} />
            </>;
        case 'sleigh-sort':
            return <>
                <path d="M27 159 H198 Q194 183 174 183 H71 Q47 183 27 159 Z" fill="var(--candy)" />
                <path d="M40 183 Q42 196 58 196 H185 Q204 196 211 183" fill="none" stroke="var(--gold)" strokeWidth="6" />
                <Present x={46} y={107} /><Present x={103} y={98} color="var(--ice)" />
                <path d="M182 43 V110 M171 99 L182 111 L193 99" fill="none" stroke="var(--gold)" strokeWidth="6" />
                <path d="M28 64 L34 75 L47 77 L38 86 L40 99 L28 93 L16 99 L18 86 L9 77 L22 75 Z" fill="var(--gold)" />
                <Snowflake x={131} y={40} size={15} />
            </>;
        case 'chameleon':
            return <ChameleonScene />;
        default:
            return <><Present x={94} y={77} /><Snowflake x={54} y={49} /><Snowflake x={187} y={47} /></>;
    }
}

/**
 * Code-drawn covers.
 * Render inside a suitably sized button, e.g.
 * <button type="button"><GamePoster gameId={game.id} name={game.name} mode="Free-for-all" /></button>
 * The button owns interaction, focus styling, and its minimum 48px touch target.
 */
export default function GamePoster({ gameId, name, mode }: GamePosterProps): React.ReactNode {
    return (
        <span className="game-poster" data-game-poster={gameId}>
            <span className="game-poster__art">
                <svg viewBox="0 0 240 210" aria-hidden="true" focusable="false">
                    <g fill="var(--snow)" stroke="none">
                        <circle cx="20" cy="24" r="2" /><circle cx="89" cy="18" r="2" />
                        <circle cx="157" cy="17" r="2" /><circle cx="220" cy="25" r="2" />
                        <circle cx="19" cy="121" r="2" /><circle cx="219" cy="121" r="2" />
                    </g>
                    <g stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
                        <PosterScene gameId={gameId} />
                    </g>
                </svg>
            </span>
            <span className="game-poster__caption">
                <span className="game-poster__name">{name}</span>
                <span className="game-poster__mode">{mode}</span>
            </span>
        </span>
    );
}
