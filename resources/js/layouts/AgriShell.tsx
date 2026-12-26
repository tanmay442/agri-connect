import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    BarChart3,
    BookOpenText,
    CalendarClock,
    CheckCircle2,
    ChevronRight,
    Hammer,
    HelpCircle,
    History,
    Home,
    Languages,
    LogOut,
    Mic,
    Package,
    PlusCircle,
    Tractor,
    Users,
    Wrench,
    type LucideIcon,
} from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { useState } from 'react';
import { DhartiLogo } from '@/components/DhartiLogo';
import { NotificationBell } from '@/components/NotificationBell';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarInset,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarMenuSub,
    SidebarMenuSubButton,
    SidebarMenuSubItem,
    SidebarProvider,
    SidebarSeparator,
    SidebarTrigger,
} from '@/components/ui/sidebar';
import { sectionFromUrl } from '@/hooks/use-section';
import { cn } from '@/lib/utils';
import { roleLabel, type SharedProps, type UserRole } from '@/types';

type Lang = 'hi' | 'en';

interface AgriShellProps {
    title: string;
    subtitle?: string;
    actions?: ReactNode;
    banner?: ReactNode;
    children: ReactNode;
    lang?: Lang;
    onLangChange?: (lang: Lang) => void;
}

interface NavSection {
    section: string;
    href?: string;
    hi: string;
    en: string;
    roles?: UserRole[];
}

interface SimpleNavItem {
    href: string;
    hi: string;
    en: string;
    icon: LucideIcon;
    isActive: boolean;
}

interface NavItem {
    href: string;
    matches?: string[];
    hi: string;
    en: string;
    icon: LucideIcon;
    roles?: UserRole[];
    sections?: NavSection[];
}

/** Only managers and owners get the full operations sidebar; everyone else uses a lean nav. */
const MANAGERS: UserRole[] = ['manager', 'owner'];

/** Every page sub-section lives here, so pages never need their own tab strip. */
const STAFF_NAV: NavItem[] = [
    { href: '/home', hi: 'होम', en: 'Home', icon: Home },
    {
        href: '/bookings',
        matches: ['/bookings', '/book'],
        hi: 'मशीन बुकिंग',
        en: 'Book Machine',
        icon: PlusCircle,
        roles: ['manager'],
        sections: [
            { section: 'single', hi: 'एकल बुकिंग (4 कदम)', en: 'Single Booking (4 Steps)' },
            {
                section: 'group',
                hi: 'सरपंच समूह बुकिंग',
                en: 'Sarpanch Group Booking',
                roles: ['manager'],
            },
        ],
    },
    {
        href: '/bookings?section=group',
        matches: ['/bookings', '/book'],
        hi: 'गाँव के लिए बुकिंग',
        en: 'Book for Village',
        icon: PlusCircle,
        roles: ['sarpanch'],
    },
    {
        href: '/farmers',
        hi: 'मेरा गाँव व परिवार',
        en: 'My Village & Families',
        icon: Users,
        roles: ['sarpanch'],
    },
    {
        href: '/farmers',
        matches: ['/farmers', '/gps'],
        hi: 'किसान व खेत',
        en: 'Farmers & Fields',
        icon: Users,
        roles: MANAGERS,
        sections: [
            { section: 'fields', hi: 'किसान व खेत', en: 'Farmers & Fields' },
            { section: 'villages', hi: 'गाँव व बीघा नियम', en: 'Villages & Bigha Rules', roles: MANAGERS },
            { section: 'gps', href: '/gps', hi: 'GPS खेत नाप', en: 'GPS Field Walk', roles: ['manager'] },
        ],
    },
    {
        href: '/schedule',
        matches: ['/schedule', '/baarish'],
        hi: 'कतार व शेड्यूल',
        en: 'Queue & Schedule',
        icon: CalendarClock,
        roles: MANAGERS,
        sections: [
            { section: 'queue', hi: 'निष्पक्ष कतार', en: 'Fair Queue' },
            { section: 'assignments', hi: 'तय स्लॉट', en: 'Scheduled Slots' },
            { section: 'jumps', hi: 'प्राथमिकता अनुरोध', en: 'Jump Requests' },
            { section: 'baarish', href: '/baarish', hi: 'देरी व समय बदलाव', en: 'Schedule Shift & Delays' },
            { section: 'rates', hi: 'सेवा दरें', en: 'Service Rates' },
            { section: 'audit', hi: 'ऑडिट लॉग', en: 'Audit Log' },
        ],
    },
    {
        href: '/jobs',
        hi: 'फील्ड जॉब व डीज़ल',
        en: 'Field Jobs & Diesel',
        icon: Tractor,
        roles: MANAGERS,
        sections: [
            { section: 'jobs', hi: 'चालू व पूरे जॉब', en: 'Active & Completed Jobs' },
            { section: 'fuel', hi: 'डीज़ल व गड़बड़ी', en: 'Diesel & Anomalies' },
        ],
    },
    {
        href: '/billing',
        hi: 'खाता व बिल',
        en: 'Khata & Billing',
        icon: BookOpenText,
        roles: ['sarpanch', 'manager', 'owner'],
    },
    {
        href: '/voice',
        hi: 'आवाज़ व इनबॉक्स',
        en: 'Voice & Intake',
        icon: Mic,
        roles: ['manager'],
        sections: [
            { section: 'assistant', hi: 'आवाज़ सहायक (माइक)', en: 'Live Voice' },
            { section: 'inbox', hi: 'यूनिफाइड इनबॉक्स (टेलीग्राम)', en: 'Unified Inbox' },
        ],
    },
    {
        href: '/dashboard',
        hi: 'मालिक वित्त डैशबोर्ड',
        en: 'Owner Finance',
        icon: BarChart3,
        roles: ['owner'],
        sections: [
            { section: 'overview', hi: 'आय व खर्च ग्राफ़', en: 'Financial Overview' },
            { section: 'dues', hi: 'गाँव अनुसार बकाया', en: 'Dues by Village' },
            { section: 'entries', hi: 'वेतन, EMI व 40% सब्सिडी', en: 'EMIs, Pay & Subsidies' },
        ],
    },
    {
        href: '/maintenance',
        matches: ['/maintenance', '/tools'],
        hi: 'वर्कशॉप व औज़ार',
        en: 'Fleet & Workshop',
        icon: Wrench,
        roles: MANAGERS,
        sections: [
            { section: 'tickets', hi: 'खराबी व मरम्मत', en: 'Breakdowns & Service' },
            { section: 'parts', hi: 'स्पेयर पार्ट्स स्टॉक', en: 'Spare Parts Stock' },
            { section: 'tools', href: '/tools', hi: 'छोटे औज़ार लोन', en: 'Small Tools' },
        ],
    },
];

function allows(roles: UserRole[] | undefined, role: UserRole | undefined): boolean {
    return !roles || (role !== undefined && roles.includes(role));
}

function pathMatches(path: string, item: NavItem): boolean {
    return (item.matches ?? [item.href]).some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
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
    const page = usePage<SharedProps>();
    const { props, url } = page;
    const user = props.auth.user;
    // Inertia delivers `inertia::flash` values on the page's `flash` field, not inside props.
    const flashed = page.flash?.toast;
    const toast = typeof flashed === 'string' ? flashed : null;
    const [internalLang, setInternalLang] = useState<Lang>('en');
    const lang = controlledLang ?? internalLang;
    const path = url.split('?')[0];
    const activeSection = sectionFromUrl(url);

    const toggleLang = () => {
        const next: Lang = lang === 'hi' ? 'en' : 'hi';
        setInternalLang(next);
        onLangChange?.(next);
    };

    const handleLogout = () => {
        router.post('/logout');
    };

    const brand = lang === 'hi' ? 'धरती कृषि किराया' : 'Dharti Agri Rentals';
    const isSimpleMode = user?.role === 'farmer' || user?.role === 'operator' || user?.role === 'mechanic';

    const toastAlert = toast ? (
        <Alert
            role="status"
            className="sticky top-20 z-20 mb-6 border-0 bg-leaf px-4 py-3.5 text-base text-white shadow-lg"
        >
            <CheckCircle2 />
            <AlertDescription className="text-base font-medium text-white">{toast}</AlertDescription>
        </Alert>
    ) : null;

    if (isSimpleMode) {
        const simpleNav: SimpleNavItem[] =
            user?.role === 'mechanic'
                ? [
                      {
                          href: '/maintenance?section=tickets',
                          hi: 'मरम्मत',
                          en: 'Repairs',
                          icon: Wrench,
                          isActive: path === '/maintenance' && activeSection !== 'parts',
                      },
                      {
                          href: '/maintenance?section=parts',
                          hi: 'पार्ट्स',
                          en: 'Parts',
                          icon: Package,
                          isActive: path === '/maintenance' && activeSection === 'parts',
                      },
                      { href: '/tools', hi: 'औज़ार', en: 'Tools', icon: Hammer, isActive: path === '/tools' },
                  ]
                : [
                      { href: '/home', hi: 'होम', en: 'Home', icon: Home, isActive: path === '/home' },
                      {
                          href: user?.role === 'operator' ? '/jobs' : '/bookings',
                          hi: 'इतिहास',
                          en: 'History',
                          icon: History,
                          isActive: path.startsWith(user?.role === 'operator' ? '/jobs' : '/bookings'),
                      },
                      { href: '/help', hi: 'मदद', en: 'Help', icon: HelpCircle, isActive: path === '/help' },
                  ];

        return (
            <div
                className={cn(
                    'flex min-h-screen flex-col overflow-x-hidden bg-background text-foreground',
                    // Farmers, operators, and mechanics use the app one-handed outdoors: every control is at least 48px.
                    '[&_main_[data-slot=button]]:min-h-12 [&_main_[data-slot=input]]:min-h-12 [&_main_[data-slot=select-trigger]]:min-h-12 [&_main_[data-slot=button]]:min-w-12',
                )}
            >
                <Head title={`${title} — Dharti Agri Rentals`} />

                <header className="sticky top-0 z-30 bg-sidebar text-sidebar-foreground">
                    <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
                        <Link href="/home" className="flex min-h-12 min-w-0 items-center gap-2.5">
                            <DhartiLogo variant="on-dark" className="size-9 shrink-0" />
                            <div className="min-w-0 leading-tight">
                                <div className="text-base font-semibold">{brand}</div>
                                {user && (
                                    <div className="truncate text-sm text-sidebar-foreground/80">
                                        {user.name}, {roleLabel(user.role, lang)}
                                    </div>
                                )}
                            </div>
                        </Link>

                        <div className="flex shrink-0 items-center gap-1">
                            <NotificationBell lang={lang} variant="on-dark" />
                            {user?.role === 'mechanic' && (
                                <Link
                                    href="/help"
                                    aria-label={lang === 'hi' ? 'मदद' : 'Help'}
                                    className="flex min-h-12 min-w-12 items-center justify-center rounded-md text-sidebar-foreground hover:bg-sidebar-accent"
                                >
                                    <HelpCircle className="size-5" />
                                </Link>
                            )}
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={toggleLang}
                                className="min-h-12 px-2.5 text-base text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground"
                            >
                                <Languages data-icon="inline-start" />
                                {lang === 'hi' ? 'EN' : 'हिंदी'}
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={handleLogout}
                                aria-label={lang === 'hi' ? 'लॉग आउट' : 'Log out'}
                                className="min-h-12 min-w-12 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground"
                            >
                                <LogOut />
                            </Button>
                        </div>
                    </div>
                </header>

                {banner}

                <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 pb-28">
                    {toastAlert}

                    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                        <div className="flex flex-col gap-1">
                            <h1 className="text-2xl font-bold tracking-tight text-balance">{title}</h1>
                            {subtitle && <p className="text-base text-muted-foreground">{subtitle}</p>}
                        </div>
                        {actions}
                    </div>

                    {children}
                </main>

                <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-sage bg-card">
                    <div className="mx-auto grid max-w-3xl grid-cols-3">
                        {simpleNav.map((item) => {
                            const Icon = item.icon;
                            const active = item.isActive;
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    aria-current={active ? 'page' : undefined}
                                    className={cn(
                                        'flex min-h-16 flex-col items-center justify-center gap-1 text-base font-semibold transition-colors',
                                        active ? 'bg-leaf text-white' : 'text-foreground hover:bg-background',
                                    )}
                                >
                                    <Icon className="size-6" />
                                    <span>{lang === 'hi' ? item.hi : item.en}</span>
                                </Link>
                            );
                        })}
                    </div>
                </nav>
            </div>
        );
    }

    const navItems = STAFF_NAV.filter((item) => allows(item.roles, user?.role)).map((item) => ({
        ...item,
        sections: item.sections?.filter((section) => allows(section.roles, user?.role)),
    }));
    const activeItem = navItems.find((item) => pathMatches(path, item));
    const activeSectionLabel =
        activeItem?.sections && activeItem.sections.length > 1
            ? (activeItem.sections.find((section) => section.href && path === section.href) ??
              activeItem.sections.find((section) => !section.href && section.section === activeSection) ??
              activeItem.sections[0])
            : undefined;

    return (
        <SidebarProvider style={{ '--sidebar-width': '17.5rem' } as CSSProperties}>
            <Head title={`${title} — Dharti Agri Rentals`} />

            <Sidebar>
                <SidebarHeader className="px-4 py-5">
                    <Link href="/home" className="flex items-center gap-2.5">
                        <DhartiLogo variant="on-dark" className="size-10 shrink-0" />
                        <div className="leading-tight">
                            <div className="text-base font-semibold">{brand}</div>
                            <div className="text-sm text-sidebar-foreground/75">
                                {lang === 'hi' ? 'इंदौर केंद्र' : 'Indore hub'}
                            </div>
                        </div>
                    </Link>
                </SidebarHeader>

                <SidebarSeparator />

                <SidebarContent>
                    <SidebarGroup>
                        <SidebarGroupLabel className="text-sm text-sidebar-foreground/70">
                            {lang === 'hi' ? 'कामकाज' : 'Workspace'}
                        </SidebarGroupLabel>
                        <SidebarGroupContent>
                            <SidebarMenu className="gap-1">
                                {navItems.map((item) => {
                                    const Icon = item.icon;
                                    const isActive = item === activeItem;
                                    const label = lang === 'hi' ? item.hi : item.en;

                                    if (!item.sections || item.sections.length < 2) {
                                        return (
                                            <SidebarMenuItem key={item.href}>
                                                <SidebarMenuButton
                                                    isActive={isActive}
                                                    className="h-11 text-base data-active:bg-sidebar-primary data-active:font-semibold data-active:text-sidebar-primary-foreground"
                                                    render={<Link href={item.href} />}
                                                >
                                                    <Icon />
                                                    <span>{label}</span>
                                                </SidebarMenuButton>
                                            </SidebarMenuItem>
                                        );
                                    }

                                    return (
                                        <Collapsible
                                            key={item.href}
                                            defaultOpen={isActive}
                                            render={<SidebarMenuItem />}
                                        >
                                            <CollapsibleTrigger
                                                render={
                                                    <SidebarMenuButton
                                                        isActive={isActive}
                                                        className="h-11 text-base data-active:font-semibold"
                                                    />
                                                }
                                            >
                                                <Icon />
                                                <span>{label}</span>
                                                <ChevronRight className="ml-auto transition-transform duration-200 group-data-panel-open/menu-button:rotate-90" />
                                            </CollapsibleTrigger>
                                            <CollapsibleContent>
                                                <SidebarMenuSub className="my-1 gap-1">
                                                    {item.sections.map((section) => {
                                                        const subActive = isActive && section === activeSectionLabel;
                                                        return (
                                                            <SidebarMenuSubItem key={section.section}>
                                                                <SidebarMenuSubButton
                                                                    isActive={subActive}
                                                                    className="h-10 text-base data-active:bg-sidebar-primary data-active:font-semibold data-active:text-sidebar-primary-foreground"
                                                                    render={
                                                                        <Link
                                                                            href={
                                                                                section.href ??
                                                                                `${item.href}?section=${section.section}`
                                                                            }
                                                                        />
                                                                    }
                                                                >
                                                                    <span>
                                                                        {lang === 'hi' ? section.hi : section.en}
                                                                    </span>
                                                                </SidebarMenuSubButton>
                                                            </SidebarMenuSubItem>
                                                        );
                                                    })}
                                                </SidebarMenuSub>
                                            </CollapsibleContent>
                                        </Collapsible>
                                    );
                                })}
                            </SidebarMenu>
                        </SidebarGroupContent>
                    </SidebarGroup>
                </SidebarContent>

                <SidebarSeparator />

                <SidebarFooter className="gap-3 p-4">
                    <SidebarMenu>
                        <SidebarMenuItem>
                            <SidebarMenuButton
                                isActive={path === '/help'}
                                className="h-11 text-base data-active:bg-sidebar-primary data-active:font-semibold data-active:text-sidebar-primary-foreground"
                                render={<Link href="/help" />}
                            >
                                <HelpCircle />
                                <span>{lang === 'hi' ? 'मदद और गाइड' : 'Role Help'}</span>
                            </SidebarMenuButton>
                        </SidebarMenuItem>
                    </SidebarMenu>
                    {user && (
                        <div className="flex flex-col leading-snug">
                            <span className="truncate text-base font-semibold">{user.name}</span>
                            <span className="text-sm text-sidebar-foreground/75">{roleLabel(user.role, lang)}</span>
                        </div>
                    )}
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={toggleLang}
                            className="h-11 flex-1 border border-sidebar-border text-base text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground"
                        >
                            <Languages data-icon="inline-start" />
                            {lang === 'hi' ? 'English' : 'हिंदी'}
                        </Button>
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={handleLogout}
                            aria-label={lang === 'hi' ? 'लॉग आउट' : 'Log out'}
                            className="size-11 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground"
                        >
                            <LogOut />
                        </Button>
                    </div>
                </SidebarFooter>
            </Sidebar>

            <SidebarInset className="min-w-0">
                <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-sage bg-card px-4 md:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                        <SidebarTrigger className="size-10" />
                        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-base">
                            <span className="truncate font-semibold">
                                {activeItem ? (lang === 'hi' ? activeItem.hi : activeItem.en) : brand}
                            </span>
                            {activeSectionLabel && (
                                <>
                                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                                    <span className="truncate text-muted-foreground">
                                        {lang === 'hi' ? activeSectionLabel.hi : activeSectionLabel.en}
                                    </span>
                                </>
                            )}
                        </nav>
                    </div>
                    <NotificationBell lang={lang} variant="on-light" />
                </header>

                <div className="halftone border-b border-sage px-6 py-7 md:px-10">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                        <div className="flex max-w-3xl flex-col gap-1">
                            <h1 className="text-2xl font-bold tracking-tight text-balance">{title}</h1>
                            {subtitle && <p className="text-base text-muted-foreground">{subtitle}</p>}
                        </div>
                        {actions}
                    </div>
                </div>

                <div className="w-full flex-1 px-6 py-8 md:px-10">
                    {toastAlert}
                    {children}
                </div>
            </SidebarInset>
        </SidebarProvider>
    );
}
