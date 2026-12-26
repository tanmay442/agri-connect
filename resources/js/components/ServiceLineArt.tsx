import type { SVGProps } from 'react';
import { useId } from 'react';

interface ServiceLineArtProps extends SVGProps<SVGSVGElement> {
    slug: string;
}

const INK = '#16393F';
const MUSTARD = '#D9AE35';
const PAPER = '#FFFDF4';
const SAGE = '#95B08C';

/**
 * Hand-drawn Harvest Print editorial ink & halftone spot illustrations
 * for each Dharti Agri Rentals machine category.
 */
export function ServiceLineArt({ slug, className = 'h-20 w-28', ...props }: ServiceLineArtProps) {
    const rawId = useId();
    const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
    const dotId = `ht-dot-${uid}`;
    const groundId = `ht-gnd-${uid}`;

    const common = {
        viewBox: '0 0 128 96',
        fill: 'none',
        strokeLinecap: 'round' as const,
        strokeLinejoin: 'round' as const,
        className,
        'aria-hidden': true,
        ...props,
    };

    const defs = (
        <defs>
            <pattern id={dotId} width="5" height="5" patternUnits="userSpaceOnUse">
                <circle cx="1.4" cy="1.4" r="0.95" fill={INK} fillOpacity="0.24" />
                <circle cx="3.9" cy="3.9" r="0.95" fill={INK} fillOpacity="0.24" />
            </pattern>
            <pattern id={groundId} width="6" height="4" patternUnits="userSpaceOnUse">
                <circle cx="1.5" cy="2" r="0.9" fill={INK} fillOpacity="0.2" />
                <circle cx="4.5" cy="2" r="0.9" fill={INK} fillOpacity="0.2" />
            </pattern>
        </defs>
    );

    const normalized = slug.replace(/_/g, '-');

    switch (normalized) {
        case 'tractor-rotavator':
        case 'tractor':
            return (
                <svg {...common}>
                    {defs}
                    {/* Ground shadow & sketch baseline */}
                    <ellipse cx="64" cy="83" rx="54" ry="5" fill={`url(#${groundId})`} />
                    <path d="M12 83h18M42 83h48M98 83h18" stroke={INK} strokeWidth="1.5" strokeOpacity="0.45" />

                    {/* Soil dust puffs kicked up behind rotavator */}
                    <path d="M9 72c-3-2-3-7 1-8 0-3 4-5 7-3" stroke={INK} strokeWidth="1.6" />
                    <circle cx="11" cy="77" r="1.4" fill={INK} />
                    <circle cx="16" cy="59" r="1.3" fill={INK} fillOpacity="0.7" />
                    <path d="M7 64l-2-2M12 56l-1-3" stroke={INK} strokeWidth="1.5" />

                    {/* Rear rotary tiller (rotavator) */}
                    <path d="M36 58l12-4M37 64h10" stroke={INK} strokeWidth="2.1" />
                    <path d="M15 68c1-10 10-14 22-11l2 12H15Z" fill={PAPER} stroke={INK} strokeWidth="2.3" />
                    <path d="M16 68c1-8 8-12 20-10l2 10H16Z" fill={`url(#${dotId})`} />
                    <circle cx="27" cy="69" r="3" fill={INK} />
                    {/* Curved rotavator blades */}
                    <path d="M19 71c-2 4 0 7 4 7M26 72c-1 4 1 7 5 7M33 71c-1 4 1 6 4 6" stroke={INK} strokeWidth="2" />

                    {/* Exhaust smoke curls */}
                    <path
                        d="M96 19c2-4 7-4 8 0 3-1 6 2 4 5M86 15c-2-3 2-7 6-5 2-2 6-1 6 2"
                        stroke={INK}
                        strokeWidth="1.6"
                    />
                    {/* Exhaust stack & muffler */}
                    <path d="M92 45V25c0-2 2-3 4-3" stroke={INK} strokeWidth="2.2" />
                    <rect x="89.5" y="30" width="5" height="9" rx="2" fill={INK} />

                    {/* Steering column & wheel */}
                    <path d="M72 48l-5-14" stroke={INK} strokeWidth="2.2" />
                    <path d="M61 35l12-3" stroke={INK} strokeWidth="2.4" />

                    {/* Tractor seat */}
                    <path d="M50 39c4 5 10 5 13 3l1 5H51l-1-8Z" fill={INK} stroke={INK} strokeWidth="1.6" />

                    {/* Engine hood & chassis */}
                    <path d="M71 45l35 2c4 0 6 3 6 7l-1 10H71V45Z" fill={PAPER} stroke={INK} strokeWidth="2.3" />
                    <path d="M72 54h39l-1 10H72V54Z" fill={`url(#${dotId})`} />
                    {/* Mustard hood stripe */}
                    <path d="M72 48l36 2-.4 4.2L72 52.5V48Z" fill={MUSTARD} />
                    {/* Grille lines */}
                    <path d="M103 55v7M106.5 55v7" stroke={INK} strokeWidth="1.5" />
                    {/* Mustard headlight & rays */}
                    <circle cx="112.5" cy="52" r="3.2" fill={MUSTARD} stroke={INK} strokeWidth="1.7" />
                    <path d="M118 48l3-2M119 52h3.5M118 56l3 2" stroke={INK} strokeWidth="1.5" />

                    {/* Rear fender */}
                    <path d="M43 54c5-11 23-12 31-2" stroke={INK} strokeWidth="2.5" />

                    {/* Big treaded rear wheel */}
                    <circle cx="58" cy="65" r="16" fill={INK} />
                    <path
                        d="M58 47v2M58 81v2M40 65h2M74 65h2M45 52l2 2M69 76l2 2M71 52l-2 2M47 76l-2 2"
                        stroke={INK}
                        strokeWidth="2.2"
                    />
                    <circle cx="58" cy="65" r="9.5" fill={PAPER} stroke={INK} strokeWidth="1.8" />
                    <circle cx="58" cy="65" r="3.2" fill={INK} />

                    {/* Front wheel */}
                    <circle cx="101" cy="72" r="9.5" fill={INK} />
                    <circle cx="101" cy="72" r="4.8" fill={PAPER} stroke={INK} strokeWidth="1.6" />
                    <circle cx="101" cy="72" r="1.8" fill={INK} />
                </svg>
            );

        case 'seed-drill':
            return (
                <svg {...common}>
                    {defs}
                    {/* Soil bed with halftone shading */}
                    <path d="M10 78c18-3 36 2 54 0s36-3 54 0v8H10v-8Z" fill={`url(#${groundId})`} />
                    {/* Wavy soil furrow lines */}
                    <path d="M10 79c12-3 24 3 36 0s24 3 36 0 24 3 36 0" stroke={INK} strokeWidth="1.8" />
                    <path d="M16 84c14-2 28 2 42 0s28 2 42 0" stroke={INK} strokeWidth="1.4" strokeOpacity="0.6" />

                    {/* Small leafy sprouts at furrow edges */}
                    <path d="M13 77v-6" stroke={INK} strokeWidth="1.6" />
                    <path
                        d="M13 72c-4-1-5-4-2-5 2-1 4 2 2 5ZM13 72c4-1 5-4 2-5-2-1-4 2-2 5Z"
                        fill={SAGE}
                        fillOpacity="0.55"
                        stroke={INK}
                        strokeWidth="1.4"
                    />
                    <path d="M115 77v-6" stroke={INK} strokeWidth="1.6" />
                    <path
                        d="M115 72c-4-1-5-4-2-5 2-1 4 2 2 5ZM115 72c4-1 5-4 2-5-2-1-4 2-2 5Z"
                        fill={SAGE}
                        fillOpacity="0.55"
                        stroke={INK}
                        strokeWidth="1.4"
                    />

                    {/* Top hitch A-frame */}
                    <path d="M55 21l9-11 9 11" stroke={INK} strokeWidth="2.3" />
                    <circle cx="64" cy="11" r="2.6" fill={PAPER} stroke={INK} strokeWidth="1.8" />
                    {/* Playful motion ticks above hopper */}
                    <path d="M32 14l2-3M96 14l-2-3M88 12l1-3" stroke={INK} strokeWidth="1.5" />

                    {/* Mustard domed hopper lid */}
                    <path d="M22 28c3-7 81-7 84 0H22Z" fill={MUSTARD} stroke={INK} strokeWidth="2.3" />
                    <path d="M58 21h12" stroke={INK} strokeWidth="2.4" />

                    {/* Wide seed hopper with halftone dot shading */}
                    <path d="M24 28h80l-7 21H31l-7-21Z" fill={PAPER} stroke={INK} strokeWidth="2.3" />
                    <path d="M27 36h74l-4 13H31l-4-13Z" fill={`url(#${dotId})`} />
                    <path d="M46 28l-2 21M64 28v21M82 28l2 21" stroke={INK} strokeWidth="1.5" />

                    {/* Horizontal toolbar axle */}
                    <path d="M24 57h80" stroke={INK} strokeWidth="2.4" />

                    {/* 4 angled coulter pipes & tines */}
                    <path
                        d="M42 49c0 8-3 15-4 23l3 2M57 49c0 8-2 15-3 23l3 2M71 49c0 8 2 15 3 23l-3 2M86 49c0 8 3 15 4 23l-3 2"
                        stroke={INK}
                        strokeWidth="2.1"
                    />

                    {/* Falling mustard seeds into furrows */}
                    <ellipse cx="42" cy="75.5" rx="2.1" ry="1.5" fill={MUSTARD} stroke={INK} strokeWidth="1" />
                    <ellipse cx="58" cy="76.5" rx="2.1" ry="1.5" fill={MUSTARD} stroke={INK} strokeWidth="1" />
                    <ellipse cx="70" cy="76.5" rx="2.1" ry="1.5" fill={MUSTARD} stroke={INK} strokeWidth="1" />
                    <ellipse cx="86" cy="75.5" rx="2.1" ry="1.5" fill={MUSTARD} stroke={INK} strokeWidth="1" />
                    <circle cx="46" cy="72" r="1.4" fill={MUSTARD} />
                    <circle cx="82" cy="72" r="1.4" fill={MUSTARD} />

                    {/* Left & right depth wheels */}
                    <circle cx="22" cy="65" r="10.5" fill={INK} />
                    <circle cx="22" cy="65" r="5.6" fill={PAPER} stroke={INK} strokeWidth="1.6" />
                    <path d="M22 60v10M17 65h10" stroke={INK} strokeWidth="1.4" />
                    <circle cx="22" cy="65" r="2" fill={INK} />

                    <circle cx="106" cy="65" r="10.5" fill={INK} />
                    <circle cx="106" cy="65" r="5.6" fill={PAPER} stroke={INK} strokeWidth="1.6" />
                    <path d="M106 60v10M101 65h10" stroke={INK} strokeWidth="1.4" />
                    <circle cx="106" cy="65" r="2" fill={INK} />
                </svg>
            );

        case 'combine-harvester':
        case 'harvester':
            return (
                <svg {...common}>
                    {defs}
                    {/* Ground shadow */}
                    <ellipse cx="62" cy="83" rx="52" ry="5" fill={`url(#${groundId})`} />
                    <path d="M12 83h100" stroke={INK} strokeWidth="1.5" strokeOpacity="0.4" />

                    {/* Tall angled grain unloading auger */}
                    <path d="M36 33L15 16l4-4 22 18" fill={PAPER} stroke={INK} strokeWidth="2.2" />
                    <path d="M15 16l-2 5" stroke={INK} strokeWidth="2.2" />
                    <circle cx="12" cy="24" r="1.4" fill={MUSTARD} />
                    <circle cx="14" cy="28" r="1.2" fill={INK} />

                    {/* Main combine body & grain tank */}
                    <path d="M18 33h45l2 31H18V33Z" fill={PAPER} stroke={INK} strokeWidth="2.3" />
                    <path d="M19 48h45v16H19V48Z" fill={`url(#${dotId})`} />
                    {/* Cooling vents */}
                    <path d="M24 41h13M24 46h13M24 51h13" stroke={INK} strokeWidth="1.6" />

                    {/* Wide operator cab with halftone-shaded window */}
                    <path d="M60 22h22l6 24H60V22Z" fill={PAPER} stroke={INK} strokeWidth="2.3" />
                    <path d="M64 26h15l4.5 16H64V26Z" fill={`url(#${dotId})`} stroke={INK} strokeWidth="1.6" />
                    {/* Cab roof visor */}
                    <path d="M57 22h29" stroke={INK} strokeWidth="3" />

                    {/* Feeder throat */}
                    <path d="M78 48l17 10-3 9-15-8 1-11Z" fill={PAPER} stroke={INK} strokeWidth="2.2" />
                    {/* Cutter bar tray */}
                    <path d="M90 66h20l-2 7H90v-7Z" fill={INK} />

                    {/* Rotating front reel with mustard paddles & motion arc */}
                    <path d="M92 42c6-5 16-4 21 3" stroke={INK} strokeWidth="1.5" strokeDasharray="3 3" />
                    <circle cx="101" cy="57" r="10.5" fill={PAPER} fillOpacity="0.85" stroke={INK} strokeWidth="2.1" />
                    <path
                        d="M101 46.5v21M90.5 57h21M93.5 49.5l15 15M108.5 49.5l-15 15"
                        stroke={INK}
                        strokeWidth="1.5"
                    />
                    {/* Mustard reel paddle tips */}
                    <circle cx="101" cy="46.5" r="2.2" fill={MUSTARD} stroke={INK} strokeWidth="1.2" />
                    <circle cx="111.5" cy="57" r="2.2" fill={MUSTARD} stroke={INK} strokeWidth="1.2" />
                    <circle cx="90.5" cy="57" r="2.2" fill={MUSTARD} stroke={INK} strokeWidth="1.2" />
                    <circle cx="101" cy="57" r="3" fill={INK} />

                    {/* Standing golden mustard wheat stalks */}
                    <path d="M115 79c1-10 2-18 4-26M120 79c1-9 1-16 3-23" stroke={INK} strokeWidth="1.6" />
                    <ellipse
                        cx="119.5"
                        cy="50"
                        rx="2.6"
                        ry="6"
                        transform="rotate(14 119.5 50)"
                        fill={MUSTARD}
                        stroke={INK}
                        strokeWidth="1.3"
                    />
                    <ellipse
                        cx="123.5"
                        cy="55"
                        rx="2.3"
                        ry="5.2"
                        transform="rotate(18 123.5 55)"
                        fill={MUSTARD}
                        stroke={INK}
                        strokeWidth="1.3"
                    />

                    {/* Big treaded front drive wheel */}
                    <circle cx="65" cy="68" r="14" fill={INK} />
                    <path d="M65 52v2M65 82v2M49 68h2M79 68h2M54 57l2 2M74 77l2 2" stroke={INK} strokeWidth="2" />
                    <circle cx="65" cy="68" r="8" fill={PAPER} stroke={INK} strokeWidth="1.7" />
                    <circle cx="65" cy="68" r="2.8" fill={INK} />

                    {/* Rear steering wheel */}
                    <circle cx="28" cy="72" r="9.5" fill={INK} />
                    <circle cx="28" cy="72" r="4.8" fill={PAPER} stroke={INK} strokeWidth="1.6" />
                    <circle cx="28" cy="72" r="1.8" fill={INK} />
                </svg>
            );

        case 'straw-reaper':
            return (
                <svg {...common}>
                    {defs}
                    {/* Ground shadow */}
                    <ellipse cx="66" cy="83" rx="48" ry="5" fill={`url(#${groundId})`} />
                    <path d="M18 83h96" stroke={INK} strokeWidth="1.5" strokeOpacity="0.4" />

                    {/* Lively arc of golden mustard straw tufts & swirl marks */}
                    <path
                        d="M30 22c-7-4-15-3-20 3M28 28c-6 0-12 3-15 8"
                        stroke={INK}
                        strokeWidth="1.5"
                        strokeDasharray="3 3"
                    />
                    <path d="M11 18l7-2M8 27l7-3M16 12l5 2M19 31l5-3M6 34l6-1" stroke={MUSTARD} strokeWidth="3" />
                    <ellipse
                        cx="15"
                        cy="22"
                        rx="3.4"
                        ry="1.6"
                        transform="rotate(-20 15 22)"
                        fill={MUSTARD}
                        stroke={INK}
                        strokeWidth="1"
                    />
                    <ellipse
                        cx="23"
                        cy="15"
                        rx="3.2"
                        ry="1.5"
                        transform="rotate(15 23 15)"
                        fill={MUSTARD}
                        stroke={INK}
                        strokeWidth="1"
                    />
                    <circle cx="11" cy="39" r="1.5" fill={MUSTARD} />
                    <circle cx="22" cy="36" r="1.3" fill={INK} />

                    {/* Tall curved rear blower chute */}
                    <path
                        d="M49 48c-2-15-8-24-18-26l-2 9c6 2 9 8 11 18h9Z"
                        fill={PAPER}
                        stroke={INK}
                        strokeWidth="2.3"
                    />
                    <path d="M29 22l-2 9" stroke={INK} strokeWidth="3.2" />
                    <path d="M40 36l8-1" stroke={INK} strokeWidth="1.6" />

                    {/* Main curved blower drum (halftone shaded) */}
                    <circle cx="62" cy="54" r="18" fill={PAPER} stroke={INK} strokeWidth="2.3" />
                    <path d="M46 54a16 16 0 0 0 32 0H46Z" fill={`url(#${dotId})`} />
                    <circle cx="62" cy="54" r="6.5" fill={PAPER} stroke={INK} strokeWidth="1.8" />
                    <path d="M62 47.5v-6M68.5 54h6M62 60.5v6M55.5 54h-6" stroke={INK} strokeWidth="1.6" />
                    <circle cx="62" cy="54" r="2.2" fill={INK} />

                    {/* Front pickup hood & spring tines */}
                    <path d="M78 52l28 7-3 13H77l1-20Z" fill={PAPER} stroke={INK} strokeWidth="2.3" />
                    <path d="M79 62h25l-1 10H78l1-10Z" fill={`url(#${dotId})`} />
                    {/* Pickup tine teeth raking stubble */}
                    <path d="M90 72l3 6M96 72l3 6M102 72l3 6M106 67l5 5" stroke={INK} strokeWidth="2" />
                    {/* Golden stubble stalks on the right */}
                    <path d="M111 79l2-7M115 79l1-6M119 79l2-5" stroke={MUSTARD} strokeWidth="2.4" />

                    {/* Two sturdy wheels */}
                    <circle cx="52" cy="72" r="10" fill={INK} />
                    <circle cx="52" cy="72" r="5.2" fill={PAPER} stroke={INK} strokeWidth="1.6" />
                    <circle cx="52" cy="72" r="2" fill={INK} />

                    <circle cx="84" cy="72" r="10" fill={INK} />
                    <circle cx="84" cy="72" r="5.2" fill={PAPER} stroke={INK} strokeWidth="1.6" />
                    <circle cx="84" cy="72" r="2" fill={INK} />
                </svg>
            );

        case 'sprayer':
            return (
                <svg {...common}>
                    {defs}
                    {/* Ground shadow */}
                    <ellipse cx="64" cy="84" rx="48" ry="4.5" fill={`url(#${groundId})`} />

                    {/* Solid teal shoulder strap & pump lever handle */}
                    <path d="M25 27c-12 3-13 28-1 36" stroke={INK} strokeWidth="3.6" />
                    <path d="M15 44h5" stroke={PAPER} strokeWidth="1.6" />
                    <path d="M24 68l-10 3" stroke={INK} strokeWidth="2.6" />
                    <circle cx="13" cy="71.5" r="2.6" fill={INK} />

                    {/* Contoured knapsack tank */}
                    <path
                        d="M27 25c0-6 26-6 26 0l2 41c0 7-6 10-15 10s-15-3-15-10l2-41Z"
                        fill={PAPER}
                        stroke={INK}
                        strokeWidth="2.3"
                    />
                    {/* Halftone shading on right & lower tank */}
                    <path
                        d="M39 22c7 0 14 2 14 5l2 39c0 6-5 9-15 9-4 0-7-1-9-2 8-4 10-14 8-51Z"
                        fill={`url(#${dotId})`}
                    />
                    {/* Fill level ticks */}
                    <path d="M30 37h6M30 45h8M30 53h6" stroke={INK} strokeWidth="1.6" />
                    {/* Solid teal filler cap */}
                    <rect x="33" y="13" width="14" height="7.5" rx="2.5" fill={INK} />

                    {/* Flexible hose & wand lance */}
                    <path d="M54 57c8 10 15 7 19-6" stroke={INK} strokeWidth="2.3" />
                    {/* Trigger handle */}
                    <path d="M71 53l9-6" stroke={INK} strokeWidth="4.2" />
                    <path d="M78 48l16-11" stroke={INK} strokeWidth="2.2" />

                    {/* Mustard brass spray nozzle */}
                    <path d="M93 35l5-3 3 4-5 3-3-4Z" fill={MUSTARD} stroke={INK} strokeWidth="1.7" />

                    {/* Crisp dotted mist fan */}
                    <path
                        d="M101 38l15 4M100 40l14 13M98 42l6 17"
                        stroke={INK}
                        strokeWidth="1.5"
                        strokeDasharray="2 4"
                    />
                    <circle cx="109" cy="44" r="1.8" fill={MUSTARD} />
                    <circle cx="114" cy="52" r="1.6" fill={MUSTARD} />
                    <circle cx="104" cy="52" r="1.5" fill={MUSTARD} />
                    <circle cx="118" cy="45" r="1.4" fill={INK} />
                    <circle cx="110" cy="60" r="1.3" fill={INK} />

                    {/* Two leafy crop shoots receiving spray */}
                    <path d="M88 82c0-7 0-12-1-16" stroke={INK} strokeWidth="2" />
                    <path
                        d="M87 72c-8-2-10-8-4-10 4-1 7 4 4 10ZM87 70c7-3 9-8 4-10-4-1-6 4-4 10Z"
                        fill={SAGE}
                        fillOpacity="0.5"
                        stroke={INK}
                        strokeWidth="1.7"
                    />

                    <path d="M109 82c0-7 1-12 1-16" stroke={INK} strokeWidth="2" />
                    <path
                        d="M110 72c-7-2-9-8-4-10 4-1 6 4 4 10ZM110 70c8-2 10-8 4-10-4-1-7 4-4 10Z"
                        fill={SAGE}
                        fillOpacity="0.5"
                        stroke={INK}
                        strokeWidth="1.7"
                    />
                </svg>
            );

        case 'water-pump':
            return (
                <svg {...common}>
                    {defs}
                    {/* Ground shadow */}
                    <ellipse cx="56" cy="83" rx="44" ry="4.5" fill={`url(#${groundId})`} />

                    {/* Solid teal skid base */}
                    <rect x="16" y="72" width="66" height="8" rx="3" fill={INK} />

                    {/* Motion ticks around flywheel */}
                    <path d="M12 43c2-5 6-9 11-11M10 51c0-3 1-6 2-8" stroke={INK} strokeWidth="1.6" />

                    {/* Ribbed engine cylinder & fuel tank (halftone shaded) */}
                    <rect x="45" y="40" width="25" height="32" rx="3" fill={PAPER} stroke={INK} strokeWidth="2.3" />
                    <rect x="46" y="42" width="23" height="28" rx="2" fill={`url(#${dotId})`} />
                    <path d="M45 47h25M45 53h25M45 59h25M45 65h25" stroke={INK} strokeWidth="1.7" />

                    {/* Top fuel tank + mustard cap */}
                    <path d="M46 31c7-4 17-4 23 0v9H46v-9Z" fill={PAPER} stroke={INK} strokeWidth="2.3" />
                    <rect x="53.5" y="23" width="8" height="5" rx="2" fill={MUSTARD} stroke={INK} strokeWidth="1.7" />

                    {/* Spoked flywheel */}
                    <circle cx="32" cy="54" r="15.5" fill={PAPER} stroke={INK} strokeWidth="3.2" />
                    <circle cx="32" cy="54" r="10.8" stroke={INK} strokeWidth="1.5" />
                    <path d="M32 43v22M21 54h22M24.5 46.5l15 15M39.5 46.5l-15 15" stroke={INK} strokeWidth="1.6" />
                    <circle cx="32" cy="54" r="3.6" fill={INK} />

                    {/* Curved outlet pipe & pump volute */}
                    <path
                        d="M72 48V35c0-6 4-9 10-9h10v8H82c-2 0-3 1-3 3v11h-7Z"
                        fill={PAPER}
                        stroke={INK}
                        strokeWidth="2.3"
                    />
                    <path d="M92 24v12" stroke={INK} strokeWidth="3.2" />
                    <circle cx="75" cy="58" r="11" fill={PAPER} stroke={INK} strokeWidth="2.3" />
                    <circle cx="75" cy="58" r="4.2" fill={`url(#${dotId})`} stroke={INK} strokeWidth="1.6" />

                    {/* Gushing water arc */}
                    <path d="M93 27c14 0 21 15 20 49h-7c1-29-4-41-13-42v-7Z" fill={SAGE} fillOpacity="0.35" />
                    <path
                        d="M93 27c14 0 21 15 20 49M93 34c9 1 14 13 13 42M97 31c8 2 12 13 12 36"
                        stroke={INK}
                        strokeWidth="2"
                    />

                    {/* Water droplets & warm mustard splash accents */}
                    <circle cx="118" cy="40" r="1.8" fill={INK} />
                    <circle cx="101" cy="55" r="1.5" fill={INK} />
                    <path d="M101 69l-4-5M118 69l4-5" stroke={MUSTARD} strokeWidth="2.2" />
                    <circle cx="96" cy="61" r="2" fill={MUSTARD} />
                    <circle cx="121" cy="60" r="1.8" fill={MUSTARD} />

                    {/* Pool ripples */}
                    <path d="M95 79c9-3 20-3 28 0M100 84c6-2 14-2 20 0" stroke={INK} strokeWidth="1.8" />
                </svg>
            );

        default:
            return (
                <svg {...common}>
                    {defs}
                    <ellipse cx="64" cy="82" rx="44" ry="5" fill={`url(#${groundId})`} />
                    <rect x="24" y="30" width="80" height="36" rx="6" fill={PAPER} stroke={INK} strokeWidth="2.3" />
                    <rect x="26" y="46" width="76" height="18" rx="4" fill={`url(#${dotId})`} />
                    <rect x="26" y="32" width="76" height="6" rx="2" fill={MUSTARD} />
                    <circle cx="42" cy="70" r="10" fill={INK} />
                    <circle cx="42" cy="70" r="5" fill={PAPER} stroke={INK} strokeWidth="1.6" />
                    <circle cx="86" cy="70" r="10" fill={INK} />
                    <circle cx="86" cy="70" r="5" fill={PAPER} stroke={INK} strokeWidth="1.6" />
                </svg>
            );
    }
}
