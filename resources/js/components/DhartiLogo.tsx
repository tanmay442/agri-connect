import type { SVGProps } from 'react';

interface DhartiLogoProps extends SVGProps<SVGSVGElement> {
    variant?: 'on-dark' | 'on-light';
}

/**
 * Dharti Agri Rentals brand mark — expressive hand-drawn brush-line tractor
 * with wheat-ear tire treads and tall golden wheat stalks rising behind the cab.
 */
export function DhartiLogo({ variant = 'on-dark', className = 'size-8', ...props }: DhartiLogoProps) {
    const ink = variant === 'on-dark' ? '#FCF6DF' : '#16393F';
    const wheat = '#D9AE35';

    return (
        <svg
            viewBox="0 0 64 64"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className={className}
            {...props}
        >
            {/* Tall wheat stalks rising behind the tractor cab */}
            <g stroke={wheat} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                {/* Left wheat ear */}
                <path d="M25 32C22 24 19 17 16 10" />
                <path d="M16 10C13 12 13 16 16 18M17 14C20 13 21 16 19 19M18 19C15 19 15 22 18 24M20 22C23 21 24 24 22 26" />
                {/* Right taller wheat ear */}
                <path d="M30 30C29 21 28 13 27 6" />
                <path d="M27 6C24 8 24 12 27 14M27 10C30 9 31 12 28 15M28 15C25 15 25 19 28 20M28 19C31 18 32 21 29 24" />
                {/* Sweeping wheat leaf blades */}
                <path d="M23 32C18 27 14 24 10 22" strokeWidth="1.5" />
                <path d="M32 28C33 20 35 13 38 7" strokeWidth="1.5" />
            </g>

            {/* Tractor cab, hood, grille & headlights */}
            <g stroke={ink} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                {/* Exhaust stack */}
                <path d="M29 24V37" strokeWidth="2.5" />
                <path d="M29 24L31 22" />
                {/* Cab frame */}
                <path d="M21 37V28C21 26.5 23 25.5 29 25.5C34 25.5 37 26.5 37.5 28.5L38 33" />
                {/* Hood */}
                <path d="M32 34C38 32.5 46 32.5 51 34C52.5 34.5 53 36.5 52.5 39.5L51 43.5C47 44.5 42 44 39 42.5" />
                {/* Front grille & twin headlights */}
                <path d="M40.5 36.5L51.5 36" strokeWidth="1.8" />
                <rect x="44" y="38.5" width="2.6" height="2.2" rx="0.5" fill={wheat} stroke="none" />
                <rect x="48.2" y="38.5" width="2.6" height="2.2" rx="0.5" fill={wheat} stroke="none" />
                {/* Lower chassis / front axle */}
                <path d="M42 47.5H49.5L47.5 51.5H43.5" strokeWidth="2.1" />
                {/* Rear fender arch */}
                <path d="M16 40C19.5 36.5 25 37 28 40.5" />
                {/* Front-left fender arch */}
                <path d="M28.5 43.5C32 38.5 38.5 39 41.5 44" />
            </g>

            {/* Inner wheel rims */}
            <g stroke={ink} strokeWidth="2.3" strokeLinecap="round">
                <ellipse cx="18.5" cy="48.5" rx="3.2" ry="5.2" />
                <ellipse cx="32.5" cy="50.5" rx="3.8" ry="5.8" />
            </g>

            {/* Expressive wheat-ear chevron tire treads */}
            <g stroke={ink} strokeWidth="2.1" strokeLinecap="round">
                {/* Back-left tire treads */}
                <path d="M22.5 42L25 43.5M23.5 45.5L26 47M23.5 49L26 50.5M22.5 52.5L25 54M20.5 55.5L22.5 56.5" />
                {/* Big foreground tire treads */}
                <path d="M36.5 43L40 44.5M38 46.5L41.5 48M38.5 50.5L42 52M37.5 54.5L41 56M35.5 57.5L38.5 58.5" />
                {/* Front-right tire treads */}
                <path d="M52 44L55 45.5M53 47.5L56 49M52.5 51L55.5 52.5M50.5 54L53.5 55.5" />
            </g>
        </svg>
    );
}
