import { usePage } from '@inertiajs/react';

export function sectionFromUrl(url: string): string | null {
    const query = url.split('?')[1] ?? '';
    return new URLSearchParams(query.split('#')[0]).get('section');
}

/** Active page sub-section from `?section=`, limited to the sections this user may open. */
export function useSection<T extends string>(allowed: readonly T[], fallback: T): T {
    const { url } = usePage();
    const requested = sectionFromUrl(url);
    return allowed.find((section) => section === requested) ?? fallback;
}
