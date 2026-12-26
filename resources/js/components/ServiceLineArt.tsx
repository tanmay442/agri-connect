import type { SVGProps } from 'react';

interface ServiceLineArtProps extends SVGProps<SVGSVGElement> {
    slug: string;
}

/**
 * Crisp single-stroke line drawings for each Dharti Agri Rentals service.
 * Designed for sunlight legibility and quick recognition by farmers.
 */
export function ServiceLineArt({ slug, className = 'size-12', ...props }: ServiceLineArtProps) {
    const common = {
        viewBox: '0 0 64 48',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinecap: 'round' as const,
        strokeLinejoin: 'round' as const,
        className,
        'aria-hidden': true,
        ...props,
    };

    switch (slug.replace(/_/g, '-')) {
        case 'tractor-rotavator':
            return (
                <svg {...common}>
                    <path d="M10 28h18l4-10h12v14H28" />
                    <path d="M22 18V11h12v7" />
                    <path d="M36 12v-4h3" />
                    <circle cx="18" cy="34" r="8" />
                    <circle cx="18" cy="34" r="3" />
                    <circle cx="42" cy="36" r="5" />
                    <path d="M49 32h9m-6-3v8m3-8v8" />
                </svg>
            );
        case 'seed-drill':
            return (
                <svg {...common}>
                    <path d="M12 14h40l-4 12H16z" />
                    <path d="M20 26v12m12-12v12m12-12v12" />
                    <path d="M16 38h8m8 0h8m8 0h4" />
                    <circle cx="12" cy="34" r="5" />
                    <circle cx="52" cy="34" r="5" />
                </svg>
            );
        case 'combine-harvester':
            return (
                <svg {...common}>
                    <path d="M10 14h26l6 10v10H10z" />
                    <path d="M26 14v-5h8v5" />
                    <path d="M42 26h14l-3 9H42" />
                    <circle cx="54" cy="24" r="5" />
                    <circle cx="18" cy="36" r="6" />
                    <circle cx="34" cy="37" r="4" />
                </svg>
            );
        case 'straw-reaper':
            return (
                <svg {...common}>
                    <path d="M12 18h28v16H12z" />
                    <path d="M40 24l14-6v16H40" />
                    <path d="M18 18c0-6 6-8 12-8h8" />
                    <circle cx="20" cy="36" r="5" />
                    <circle cx="36" cy="36" r="5" />
                </svg>
            );
        case 'sprayer':
            return (
                <svg {...common}>
                    <rect x="16" y="12" width="18" height="24" rx="4" />
                    <path d="M22 12V8h6v4" />
                    <path d="M34 20h10l6-6" />
                    <path d="M52 10l4-2m-2 6h4m-4 4l3 2" />
                    <path d="M16 18c-5 0-6 4-6 8s1 8 6 8" />
                </svg>
            );
        case 'water-pump':
            return (
                <svg {...common}>
                    <circle cx="28" cy="26" r="10" />
                    <circle cx="28" cy="26" r="4" />
                    <path d="M28 16V8h10" />
                    <path d="M38 26h16" />
                    <path d="M18 36h22" />
                    <path d="M52 18c3 3 3 7 0 10" />
                </svg>
            );
        default:
            return (
                <svg {...common}>
                    <rect x="12" y="14" width="40" height="22" rx="4" />
                    <circle cx="22" cy="36" r="4" />
                    <circle cx="42" cy="36" r="4" />
                </svg>
            );
    }
}
