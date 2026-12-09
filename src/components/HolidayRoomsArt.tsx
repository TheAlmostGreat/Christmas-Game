export function HolidayRoomsScene(): React.ReactNode {
    return <>
        <path d="M8 177 Q57 160 120 179 Q177 160 232 177 V210 H8 Z" fill="var(--snow)" />
        <path d="M18 101 L58 62 L98 101 V174 H18 Z" fill="var(--cocoa)" />
        <path d="M13 103 L58 57 L103 103" fill="none" stroke="var(--snow)" strokeWidth="9" />
        <path d="M142 101 L182 62 L222 101 V174 H142 Z" fill="var(--ice)" />
        <path d="M137 103 L182 57 L227 103" fill="none" stroke="var(--snow)" strokeWidth="9" />
        <rect x="41" y="126" width="32" height="48" rx="14" fill="var(--candy)" />
        <rect x="166" y="126" width="32" height="48" rx="14" fill="var(--pine)" />
        <circle cx="67" cy="151" r="2" fill="var(--gold)" />
        <circle cx="192" cy="151" r="2" fill="var(--gold)" />
        <path d="M110 32 L113 40 L121 43 L113 46 L110 54 L107 46 L99 43 L107 40 Z" fill="var(--gold)" />
        <path d="M120 121 V148 M108 133 H132" fill="none" stroke="var(--gold)" strokeWidth="5" />
        <path d="M105 162 Q120 149 135 162" fill="none" stroke="var(--candy)" strokeWidth="5" />
        <path d="M37 114 Q58 107 79 114 M161 114 Q182 107 203 114" fill="none" stroke="var(--snow)" strokeWidth="5" />
        <circle cx="25" cy="37" r="3" fill="var(--snow)" stroke="none" />
        <circle cx="207" cy="34" r="3" fill="var(--snow)" stroke="none" />
    </>;
}

export default function HolidayRoomsArt(): React.ReactNode {
    return <svg className="holiday-rooms-art" viewBox="0 0 240 210" aria-hidden="true" focusable="false">
        <g stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
            <HolidayRoomsScene />
        </g>
    </svg>;
}
