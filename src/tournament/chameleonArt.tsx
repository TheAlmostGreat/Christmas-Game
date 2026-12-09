/** Original vector artwork shared by the game and its selection poster. */
export function ChameleonScene(): React.ReactNode {
    return <g stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        <path d="M12 181 Q63 165 118 181 Q175 165 228 181 V210 H12 Z" fill="var(--snow)" />
        <path d="M21 160 L46 100 L71 160 Z M174 160 L200 93 L226 160 Z" fill="var(--pine)" />
        <path d="M37 121 L46 100 L55 121 Z M190 118 L200 93 L210 118 Z" fill="var(--snow)" />
        <path d="M57 158 Q54 141 69 132 Q82 125 86 137 Q90 149 79 150 Q72 150 73 143" fill="none" stroke="var(--pine)" strokeWidth="12" />
        <ellipse cx="123" cy="144" rx="49" ry="35" fill="var(--pine)" />
        <path d="M99 171 L92 182 H111 M147 171 L154 182 H135" fill="var(--pine)" strokeWidth="6" />
        <path d="M95 121 Q107 104 131 110 Q150 111 158 130 L156 142 Q131 149 103 141 Z" fill="var(--pine)" />
        <circle cx="137" cy="121" r="13" fill="var(--ice)" />
        <circle cx="140" cy="120" r="5" fill="var(--ink)" stroke="none" />
        <path d="M155 135 Q149 141 141 138" fill="none" />
        <path d="M102 143 Q118 151 151 144 L153 153 Q125 161 100 153 Z M111 154 L107 172 L119 175 L125 156" fill="var(--candy)" />
        <path d="M105 145 L110 154 M120 148 L124 157 M136 147 L140 156 M110 162 L119 166" stroke="var(--cream)" />
        <path d="M114 105 L127 77 L148 102 Z" fill="var(--candy)" />
        <path d="M112 103 Q130 99 150 103 L151 110 Q129 107 113 112 Z" fill="var(--snow)" />
        <circle cx="127" cy="76" r="6" fill="var(--snow)" />
        <path d="M175 49 L180 58 L190 60 L183 67 L185 77 L175 72 L166 77 L168 67 L161 60 L171 58 Z" fill="var(--gold)" />
        <path d="M42 54 V72 M33 63 H51 M36 57 L48 69 M48 57 L36 69" fill="none" stroke="var(--ice)" />
        <path d="M198 115 Q190 112 186 121 M60 89 Q68 82 75 88" fill="none" stroke="var(--snow)" strokeWidth="4" />
    </g>;
}

export default function ChameleonArt(): React.ReactNode {
    return <svg className="chameleon-art" viewBox="0 0 240 210" aria-hidden="true" focusable="false">
        <ChameleonScene />
    </svg>;
}
