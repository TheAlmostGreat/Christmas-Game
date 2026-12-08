export default function HomeArtwork(): React.ReactNode {
    return (
        <svg className="home-art" viewBox="0 0 360 260" role="presentation" aria-hidden="true">
            <g stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
                <path fill="var(--snow)" d="M4 222 Q65 200 122 223 Q180 199 238 220 Q305 199 356 220 L356 257 L4 257 Z" />
                <path fill="var(--cocoa)" d="M173 187 H200 V230 H173 Z" />
                <path fill="var(--pine)" d="M186 29 L225 91 H210 L242 137 H224 L250 182 Q186 202 123 182 L149 137 H130 L162 91 H147 Z" />
                <path fill="var(--snow)" d="M166 61 L186 29 L206 61 L197 58 L188 65 L180 58 Z" />
                <path fill="var(--gold)" d="M186 12 L192 23 L204 25 L195 34 L197 46 L186 40 L175 46 L177 34 L168 25 L180 23 Z" />
                <circle fill="var(--candy)" cx="167" cy="111" r="7" />
                <circle fill="var(--gold)" cx="205" cy="129" r="7" />
                <circle fill="var(--ice)" cx="158" cy="157" r="7" />
                <circle fill="var(--candy)" cx="215" cy="165" r="7" />
                <rect fill="var(--candy)" x="70" y="188" width="70" height="52" rx="6" />
                <path fill="var(--gold)" d="M99 188 H112 V240 H99 Z M70 205 H140 V216 H70 Z" />
                <path fill="var(--gold)" d="M105 188 C79 186 83 165 96 171 C103 174 106 181 105 188 Z M105 188 C132 187 129 166 116 171 C109 174 106 181 105 188 Z" />
                <rect fill="var(--ice)" x="228" y="202" width="58" height="39" rx="6" />
                <path fill="var(--candy)" d="M250 202 H262 V241 H250 Z M228 216 H286 V226 H228 Z" />
                <path fill="var(--candy)" d="M256 202 C236 199 239 184 249 187 C254 189 257 196 256 202 Z M256 202 C277 200 274 184 264 187 C259 189 256 196 256 202 Z" />
                <path fill="var(--cream)" d="M38 207 C27 198 30 180 41 175 C50 170 57 178 54 187 C52 192 48 193 45 191 L45 208 Z" />
                <path fill="none" stroke="var(--candy)" strokeWidth="6" d="M36 181 L51 187 M32 192 L45 198" />
            </g>
            <g fill="var(--snow)">
                <circle cx="45" cy="45" r="3" /><circle cx="88" cy="100" r="3" />
                <circle cx="287" cy="48" r="3" /><circle cx="312" cy="127" r="3" />
                <circle cx="66" cy="145" r="2" /><circle cx="258" cy="93" r="2" />
            </g>
            <g className="art-sparkle" fill="var(--gold)" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round">
                <path d="M72 55 L75 62 L82 65 L75 68 L72 75 L69 68 L62 65 L69 62 Z" />
                <path d="M290 155 L293 162 L300 165 L293 168 L290 175 L287 168 L280 165 L287 162 Z" />
            </g>
        </svg>
    );
}
