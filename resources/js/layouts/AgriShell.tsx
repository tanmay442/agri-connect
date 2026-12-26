import { Head, Link, router, usePage } from '@inertiajs/react';
import { CalendarClock, HelpCircle, History, Home, Languages, LogOut, PlusCircle, Tractor, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { roleLabel, type SharedProps } from '@/types';

interface AgriShellProps {
    title: string;
    subtitle?: string;
    actions?: ReactNode;
    banner?: ReactNode;
    children: ReactNode;
    lang?: 'hi' | 'en';
    onLangChange?: (lang: 'hi' | 'en') => void;
}

export function AgriShell({
    title,
    subtitle,
    actions,
    banner,
    children,
    lang: controlledLang,
    onLangChange,
}: AgriShellProps) {
    const { props, url } = usePage<SharedProps>();
    const user = props.auth.user;
    const toast = props.flash?.toast;
    const [internalLang, setInternalLang] = useState<'hi' | 'en'>(user?.preferred_lang === 'en' ? 'en' : 'hi');
    const lang = controlledLang ?? internalLang;

    const toggleLang = () => {
        const next: 'hi' | 'en' = lang === 'hi' ? 'en' : 'hi';
        setInternalLang(next);
        onLangChange?.(next);
    };

    const isSimpleMode = user?.role === 'farmer' || user?.role === 'operator';
    const isStaff = user?.role === 'manager' || user?.role === 'owner' || user?.role === 'mechanic';

    const simpleNav = [
        { href: '/home', label: lang === 'hi' ? 'होम' : 'Home', icon: Home },
        { href: '/bookings', label: lang === 'hi' ? 'इतिहास' : 'History', icon: History },
        { href: '/farmers', label: lang === 'hi' ? 'मदद / खेत' : 'Help', icon: HelpCircle },
    ];

    const staffNav = [
        { href: '/home', label: lang === 'hi' ? 'होम' : 'Home', icon: Home },
        { href: '/bookings', label: lang === 'hi' ? 'नई बुकिंग' : 'Book Machine', icon: PlusCircle },
        { href: '/farmers', label: lang === 'hi' ? 'किसान व खेत' : 'Farmers & Fields', icon: Users },
        ...(isStaff
            ? [{ href: '/schedule', label: lang === 'hi' ? 'लाइन व शेड्यूल' : 'Queue & Schedule', icon: CalendarClock }]
            : []),
    ];

    const handleLogout = () => {
        router.post('/logout');
    };

    if (isSimpleMode) {
        return (
            <div className="min-h-screen bg-[#FCF6DF] text-[#16393F] flex flex-col">
                <Head title={`${title} — Dharti Agri Rentals`} />

                {/* Deep teal top bar */}
                <header className="sticky top-0 z-30 bg-[#16393F] text-[#FCF6DF] border-b border-[#2B5C63]">
                    <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3.5">
                        <Link href="/home" className="flex items-center gap-3">
                            <Tractor className="size-6 text-[#D9AE35]" />
                            <div className="leading-tight">
                                <div className="text-base font-semibold tracking-tight">
                                    {lang === 'hi' ? 'धरती कृषि किराया' : 'Dharti Agri Rentals'}
                                </div>
                                {user && (
                                    <div className="text-xs text-[#FCF6DF]/80">
                                        {user.name} · {roleLabel(user.role, lang)}
                                    </div>
                                )}
                            </div>
                        </Link>

                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={toggleLang}
                                className="min-h-11 border-[#95B08C]/60 bg-transparent text-[#FCF6DF] hover:bg-[#224E55] hover:text-[#FCF6DF]"
                            >
                                <Languages className="size-4" />
                                <span>{lang === 'hi' ? 'EN' : 'हिंदी'}</span>
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={handleLogout}
                                title="Logout"
                                className="min-h-11 min-w-11 text-[#FCF6DF] hover:bg-[#224E55] hover:text-[#FCF6DF]"
                            >
                                <LogOut className="size-5" />
                            </Button>
                        </div>
                    </div>
                </header>

                {banner}

                <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 pb-28">
                    {toast && (
                        <div className="mb-6 rounded-lg bg-[#2F6B54] px-4 py-3.5 text-base font-medium text-white">
                            {toast}
                        </div>
                    )}

                    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                        <div>
                            <h1 className="text-2xl font-bold tracking-tight text-[#16393F]">{title}</h1>
                            {subtitle && <p className="mt-1 text-base text-[#3D5F63]">{subtitle}</p>}
                        </div>
                        {actions}
                    </div>

                    {children}
                </main>

                {/* Max 3 tabs for Farmer / Operator — >= 48px tap height */}
                <nav
                    aria-label="Primary"
                    className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-[#95B08C] bg-[#FFFDF4]"
                >
                    <div className="mx-auto grid max-w-3xl grid-cols-3">
                        {simpleNav.map((item) => {
                            const Icon = item.icon;
                            const active = url.startsWith(item.href);
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    className={cn(
                                        'flex min-h-16 flex-col items-center justify-center gap-1 text-sm font-semibold transition-colors',
                                        active ? 'bg-[#2F6B54] text-white' : 'text-[#16393F] hover:bg-[#FCF6DF]',
                                    )}
                                >
                                    <Icon className="size-5" />
                                    <span>{item.label}</span>
                                </Link>
                            );
                        })}
                    </div>
                </nav>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#FCF6DF] text-[#16393F] flex">
            <Head title={`${title} — Dharti Agri Rentals`} />

            {/* Deep teal sidebar */}
            <aside className="hidden md:flex md:w-64 md:flex-col bg-[#16393F] text-[#FCF6DF] border-r border-[#2B5C63]">
                <div className="flex items-center gap-3 px-5 py-5">
                    <Tractor className="size-6 text-[#D9AE35]" />
                    <div className="leading-tight">
                        <div className="text-base font-semibold tracking-tight">Dharti Agri Rentals</div>
                        <div className="text-xs text-[#FCF6DF]/75">Indore Hub · Harvest Print</div>
                    </div>
                </div>

                <Separator className="bg-[#2B5C63]" />

                <nav className="flex-1 space-y-1.5 p-3">
                    {staffNav.map((item) => {
                        const Icon = item.icon;
                        const active = url.startsWith(item.href);
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={cn(
                                    'flex min-h-12 items-center gap-3 rounded-md px-3.5 text-base font-medium transition-colors',
                                    active
                                        ? 'bg-[#D9AE35] text-[#16393F] font-semibold'
                                        : 'text-[#FCF6DF]/90 hover:bg-[#224E55]',
                                )}
                            >
                                <Icon className="size-5" />
                                <span>{item.label}</span>
                            </Link>
                        );
                    })}
                </nav>

                <Separator className="bg-[#2B5C63]" />

                <div className="p-4 space-y-3">
                    {user && (
                        <div className="text-sm leading-relaxed">
                            <div className="font-semibold text-[#FCF6DF] truncate">{user.name}</div>
                            <div className="text-xs text-[#FCF6DF]/75">{roleLabel(user.role, lang)}</div>
                        </div>
                    )}
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={toggleLang}
                            className="min-h-11 flex-1 border-[#95B08C]/50 bg-transparent text-[#FCF6DF] hover:bg-[#224E55] hover:text-[#FCF6DF]"
                        >
                            <Languages className="size-4" />
                            <span>{lang === 'hi' ? 'English' : 'हिंदी'}</span>
                        </Button>
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={handleLogout}
                            title="Logout"
                            className="min-h-11 min-w-11 text-[#FCF6DF] hover:bg-[#224E55] hover:text-[#FCF6DF]"
                        >
                            <LogOut className="size-4" />
                        </Button>
                    </div>
                </div>
            </aside>

            <div className="flex-1 flex flex-col min-w-0">
                <header className="flex md:hidden items-center justify-between bg-[#16393F] text-[#FCF6DF] px-4 py-3">
                    <Link href="/home" className="flex items-center gap-2 text-base font-semibold">
                        <Tractor className="size-5 text-[#D9AE35]" />
                        <span>Dharti Agri Rentals</span>
                    </Link>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={toggleLang}
                            className="border-[#95B08C]/50 bg-transparent text-[#FCF6DF]"
                        >
                            {lang === 'hi' ? 'EN' : 'हिंदी'}
                        </Button>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={handleLogout}
                            className="text-[#FCF6DF]"
                        >
                            <LogOut className="size-4" />
                        </Button>
                    </div>
                </header>

                {/* Halftone page header band (never full screen — cards/tables below stay solid off-white) */}
                <div className="halftone border-b border-[#95B08C] px-6 py-6 md:px-10">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                        <div>
                            <h1 className="text-2xl font-bold tracking-tight text-[#16393F]">{title}</h1>
                            {subtitle && <p className="mt-1 text-base text-[#3D5F63]">{subtitle}</p>}
                        </div>
                        {actions}
                    </div>
                </div>

                <main className="w-full flex-1 px-6 py-8 md:px-10">
                    {toast && (
                        <div className="mb-6 rounded-lg bg-[#2F6B54] px-4 py-3.5 text-base font-medium text-white">
                            {toast}
                        </div>
                    )}

                    {children}
                </main>
            </div>
        </div>
    );
}
