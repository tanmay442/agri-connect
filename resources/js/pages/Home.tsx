import { Link, usePage } from '@inertiajs/react';
import { CalendarClock, Check, Mic, PlusCircle, Tractor, Users, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { ServiceLineArt } from '@/components/ServiceLineArt';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { AgriShell } from '@/layouts/AgriShell';
import { cn } from '@/lib/utils';
import {
    formatInr,
    speakHindi,
    unitLabel,
    type Assignment,
    type AuditLog,
    type Booking,
    type Farmer,
    type RentalService,
    type SharedProps,
} from '@/types';

interface Props {
    services: RentalService[];
    my_farmer: Farmer | null;
    my_bookings: Booking[];
    waiting_bookings: Booking[];
    active_assignments: Assignment[];
    recent_audit: AuditLog[];
    stats: {
        machines_count: number;
        farmers_count: number;
        waiting_count: number;
        unverified_villages: number;
    };
}

const PROGRESS_STEPS = [
    { key: 'asked', hi: 'माँगी गई', en: 'Asked' },
    { key: 'confirmed', hi: 'पक्की हुई', en: 'Confirmed' },
    { key: 'on_the_way', hi: 'रास्ते में', en: 'On the way' },
    { key: 'done', hi: 'काम पूरा', en: 'Done' },
];

function stepIndex(status: string): number {
    if (status === 'done') return 3;
    if (status === 'on_the_way' || status === 'working') return 2;
    if (status === 'confirmed') return 1;
    return 0;
}

export default function Home({
    services,
    my_farmer,
    my_bookings,
    waiting_bookings,
    active_assignments,
    recent_audit,
    stats,
}: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>(user?.preferred_lang === 'en' ? 'en' : 'hi');

    const isFarmer = user?.role === 'farmer';

    if (isFarmer) {
        const latestBooking = my_bookings[0] ?? null;
        const currentStep = latestBooking ? stepIndex(latestBooking.status) : 0;

        return (
            <AgriShell
                title={
                    lang === 'hi'
                        ? `नमस्ते, ${my_farmer?.name ?? user?.name}`
                        : `Namaste, ${my_farmer?.name ?? user?.name}`
                }
                subtitle={
                    my_farmer?.village
                        ? `${my_farmer.village.name_hi ?? my_farmer.village.name} · ${my_farmer.fields?.length ?? 0} ${lang === 'hi' ? 'खेत दर्ज' : 'saved fields'}`
                        : lang === 'hi'
                          ? 'इंदौर केंद्र'
                          : 'Indore Hub'
                }
                lang={lang}
                onLangChange={setLang}
                banner={
                    <div className="relative h-36 sm:h-44 w-full overflow-hidden halftone">
                        <img
                            src="/images/harvest-banner.jpg"
                            alt="Indore farmland"
                            className="h-full w-full object-cover object-center"
                        />
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#FCF6DF] via-[#FCF6DF]/75 to-transparent" />
                    </div>
                }
            >
                <div className="space-y-6">
                    {/* One main action per screen: Speak (mic) / Book Machine — Mustard #D9AE35 with Deep Teal text */}
                    <Card className="bg-[#FFFDF4] border-2 border-[#95B08C] shadow-none">
                        <CardContent className="flex flex-col items-center gap-4 py-8 text-center">
                            <Link
                                href="/bookings"
                                className="flex size-20 items-center justify-center rounded-full bg-[#D9AE35] text-[#16393F] border-2 border-[#16393F] transition-transform hover:scale-105"
                                aria-label={lang === 'hi' ? 'मशीन बुक करें' : 'Book a machine'}
                            >
                                <Mic className="size-9" />
                            </Link>
                            <div>
                                <div className="text-xl font-bold text-[#16393F]">
                                    {lang === 'hi' ? 'बोलकर या चुनकर मशीन बुक करें' : 'Speak or Choose to Book a Machine'}
                                </div>
                                <p className="mt-1 text-base text-[#3D5F63]">
                                    {lang === 'hi'
                                        ? 'ट्रैक्टर, सीड ड्रिल, हार्वेस्टर या स्प्रेयर — 4 आसान कदम में'
                                        : 'Tractor, Seed Drill, Harvester, or Small Tool in 4 visual steps'}
                                </p>
                            </div>
                            <Link
                                href="/bookings"
                                className="inline-flex min-h-12 items-center gap-2 rounded-md bg-[#D9AE35] px-7 text-base font-bold text-[#16393F] hover:bg-[#c99e28]"
                            >
                                <PlusCircle className="size-5" />
                                <span>{lang === 'hi' ? 'मशीन चुनें' : 'Choose Machine'}</span>
                            </Link>
                        </CardContent>
                    </Card>

                    {/* Tractor Progress Bar: Asked -> Confirmed -> On the way -> Done */}
                    {latestBooking ? (
                        <Card className="bg-[#FFFDF4] border-2 border-[#95B08C] shadow-none">
                            <CardHeader>
                                <div className="flex flex-wrap items-start justify-between gap-4">
                                    <div className="flex items-center gap-4">
                                        {currentStep >= 1 && (
                                            <img
                                                src="/images/spot-confirmed-tractor.jpg"
                                                alt="Tractor arriving"
                                                className="size-20 rounded-lg object-contain bg-[#FCF6DF] p-1 border border-[#95B08C]"
                                            />
                                        )}
                                        <div>
                                            <CardTitle className="text-lg font-bold text-[#16393F]">
                                                {lang === 'hi' ? 'आपकी अगली बुकिंग' : 'Your Latest Booking'} ·{' '}
                                                {latestBooking.booking_code}
                                            </CardTitle>
                                            <CardDescription className="text-base text-[#3D5F63]">
                                                {latestBooking.service
                                                    ? lang === 'hi'
                                                        ? latestBooking.service.name_hi
                                                        : latestBooking.service.name_en
                                                    : 'Machine'}{' '}
                                                · {latestBooking.preferred_date}
                                                {latestBooking.field ? ` · ${latestBooking.field.name}` : ''}
                                            </CardDescription>
                                        </div>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() =>
                                            speakHindi(
                                                `आपकी बुकिंग ${latestBooking.service?.name_hi ?? 'मशीन'} के लिए ${latestBooking.preferred_date} को दर्ज है। स्थिति ${PROGRESS_STEPS[currentStep].hi} है।`,
                                            )
                                        }
                                        className="min-h-12 border-[#16393F] bg-white text-base text-[#16393F]"
                                    >
                                        <Volume2 className="size-5" />
                                        <span>{lang === 'hi' ? 'सुनें' : 'Read aloud'}</span>
                                    </Button>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="grid grid-cols-4 gap-2">
                                    {PROGRESS_STEPS.map((st, idx) => {
                                        const reached = idx <= currentStep;
                                        return (
                                            <div key={st.key} className="space-y-2">
                                                <div
                                                    className={cn(
                                                        'h-2.5 rounded-full transition-colors',
                                                        reached ? 'bg-[#2F6B54]' : 'bg-[#95B08C]/40',
                                                    )}
                                                />
                                                <div className="flex items-center gap-1 text-sm">
                                                    {reached && <Check className="size-4 text-[#2F6B54] shrink-0" />}
                                                    <span
                                                        className={
                                                            reached ? 'font-semibold text-[#16393F]' : 'text-[#3D5F63]'
                                                        }
                                                    >
                                                        {lang === 'hi' ? st.hi : st.en}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 text-base text-[#3D5F63] pt-3 border-t border-[#95B08C]">
                                    <span>
                                        {lang === 'hi' ? 'किराया दर' : 'Quoted rate'}:{' '}
                                        <strong className="text-[#16393F] tabular-nums">
                                            {formatInr(latestBooking.quoted_rate_paise)}
                                        </strong>
                                    </span>
                                    <span>
                                        {lang === 'hi' ? 'प्राथमिकता अंक' : 'Queue points'}:{' '}
                                        <strong className="text-[#16393F] tabular-nums">
                                            {latestBooking.priority_score}
                                        </strong>
                                    </span>
                                </div>
                            </CardContent>
                        </Card>
                    ) : (
                        <div className="halftone rounded-xl border-2 border-[#95B08C] p-6 text-center space-y-3">
                            <img
                                src="/images/spot-empty-field.jpg"
                                alt="Empty field illustration"
                                className="mx-auto size-36 object-contain"
                            />
                            <div className="text-lg font-bold text-[#16393F]">
                                {lang === 'hi' ? 'अभी कोई बुकिंग नहीं है' : 'No active bookings yet'}
                            </div>
                            <p className="text-base text-[#3D5F63]">
                                {lang === 'hi'
                                    ? 'ऊपर दिए बटन से ट्रैक्टर, सीड ड्रिल या हार्वेस्टर बुक करें।'
                                    : 'Tap the button above to book a tractor, seed drill, or harvester.'}
                            </p>
                        </div>
                    )}

                    {/* Quick visual machine picture cards */}
                    <section className="space-y-3">
                        <h2 className="text-base font-bold text-[#16393F]">
                            {lang === 'hi' ? 'उपलब्ध मशीनें व किराया' : 'Available Machines & Rates'}
                        </h2>
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                            {services.map((svc) => (
                                <Link
                                    key={svc.id}
                                    href="/bookings"
                                    className="rounded-xl border-2 border-[#95B08C] bg-[#FFFDF4] p-4 transition-colors hover:border-[#16393F]"
                                >
                                    <ServiceLineArt slug={svc.slug} className="size-12 text-[#16393F]" />
                                    <div className="mt-3 text-base font-bold text-[#16393F]">
                                        {lang === 'hi' ? svc.name_hi : svc.name_en}
                                    </div>
                                    <div className="mt-1 text-base font-semibold text-[#2F6B54] tabular-nums">
                                        {formatInr(svc.rate_paise)} / {unitLabel(svc.billing_unit, lang)}
                                    </div>
                                </Link>
                            ))}
                        </div>
                    </section>
                </div>
            </AgriShell>
        );
    }

    // Staff / Sarpanch / Manager / Owner Home
    return (
        <AgriShell
            title={lang === 'hi' ? 'धरती कृषि किराया — नियंत्रण कक्ष' : 'Dharti Operations Overview'}
            subtitle={
                lang === 'hi'
                    ? 'आज की कतार, मशीन असाइनमेंट और हाल की गतिविधियाँ'
                    : 'Today’s fair queue, active assignments, and fleet readiness'
            }
            lang={lang}
            onLangChange={setLang}
            actions={
                <div className="flex items-center gap-3">
                    <Link
                        href="/bookings"
                        className="inline-flex min-h-12 items-center gap-2 rounded-md bg-[#D9AE35] px-5 text-base font-bold text-[#16393F] hover:bg-[#c99e28]"
                    >
                        <PlusCircle className="size-5" />
                        <span>{lang === 'hi' ? 'नई बुकिंग' : 'New Booking'}</span>
                    </Link>
                    {user?.role !== 'sarpanch' && (
                        <Link
                            href="/schedule"
                            className="inline-flex min-h-12 items-center gap-2 rounded-md border-2 border-[#16393F] bg-[#FFFDF4] px-5 text-base font-semibold text-[#16393F] hover:bg-[#16393F] hover:text-[#FCF6DF]"
                        >
                            <CalendarClock className="size-5" />
                            <span>{lang === 'hi' ? 'लाइन व शेड्यूल' : 'Open Schedule'}</span>
                        </Link>
                    )}
                </div>
            }
        >
            <div className="space-y-8">
                {/* High-signal summary strip */}
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    <Card className="bg-[#FFFDF4] border-2 border-[#95B08C] shadow-none">
                        <CardHeader className="pb-2">
                            <CardDescription className="text-sm font-medium text-[#3D5F63]">
                                {lang === 'hi' ? 'प्रतीक्षा में बुकिंग' : 'Waiting Requests'}
                            </CardDescription>
                            <CardTitle className="text-3xl font-bold text-[#16393F] tabular-nums">
                                {stats.waiting_count}
                            </CardTitle>
                        </CardHeader>
                    </Card>
                    <Card className="bg-[#FFFDF4] border-2 border-[#95B08C] shadow-none">
                        <CardHeader className="pb-2">
                            <CardDescription className="text-sm font-medium text-[#3D5F63]">
                                {lang === 'hi' ? 'कुल मशीनें व औज़ार' : 'Fleet & Tools'}
                            </CardDescription>
                            <CardTitle className="text-3xl font-bold text-[#16393F] tabular-nums">
                                {stats.machines_count}
                            </CardTitle>
                        </CardHeader>
                    </Card>
                    <Card className="bg-[#FFFDF4] border-2 border-[#95B08C] shadow-none">
                        <CardHeader className="pb-2">
                            <CardDescription className="text-sm font-medium text-[#3D5F63]">
                                {lang === 'hi' ? 'पंजीकृत किसान' : 'Registered Farmers'}
                            </CardDescription>
                            <CardTitle className="text-3xl font-bold text-[#16393F] tabular-nums">
                                {stats.farmers_count}
                            </CardTitle>
                        </CardHeader>
                    </Card>
                    <Card className="bg-[#FFFDF4] border-2 border-[#95B08C] shadow-none">
                        <CardHeader className="pb-2">
                            <CardDescription className="text-sm font-medium text-[#3D5F63]">
                                {lang === 'hi' ? 'सत्यापन बाकी गाँव' : 'Unverified Villages'}
                            </CardDescription>
                            <CardTitle className="text-3xl font-bold text-[#16393F] tabular-nums">
                                {stats.unverified_villages}
                            </CardTitle>
                        </CardHeader>
                    </Card>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    {/* Waiting Queue Preview */}
                    <Card className="lg:col-span-7 bg-[#FFFDF4] border-2 border-[#95B08C] shadow-none">
                        <CardHeader className="flex flex-row items-center justify-between">
                            <div>
                                <CardTitle className="text-lg font-bold text-[#16393F]">
                                    {lang === 'hi' ? 'प्राथमिकता कतार (शीर्ष अनुरोध)' : 'Top Priority Queue Requests'}
                                </CardTitle>
                                <CardDescription className="text-sm text-[#3D5F63]">
                                    {lang === 'hi'
                                        ? 'अंक के आधार पर क्रमबद्ध — शेड्यूल पेज से मशीन आवंटित करें'
                                        : 'Ordered by fair priority score — assign machines from Schedule'}
                                </CardDescription>
                            </div>
                            <Link href="/schedule" className="text-sm font-semibold text-[#2F6B54] underline">
                                {lang === 'hi' ? 'सभी देखें' : 'View all'}
                            </Link>
                        </CardHeader>
                        <CardContent>
                            {waiting_bookings.length === 0 ? (
                                <div className="halftone rounded-lg p-6 text-center space-y-2">
                                    <img
                                        src="/images/spot-empty-field.jpg"
                                        alt="Empty queue"
                                        className="mx-auto size-28 object-contain"
                                    />
                                    <p className="text-base text-[#3D5F63]">
                                        {lang === 'hi' ? 'कोई प्रतीक्षा बुकिंग नहीं है।' : 'No waiting bookings right now.'}
                                    </p>
                                </div>
                            ) : (
                                <div className="divide-y divide-[#95B08C]/50">
                                    {waiting_bookings.map((b) => (
                                        <div key={b.id} className="flex items-center justify-between gap-4 py-3.5">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 text-base font-semibold text-[#16393F]">
                                                    <span className="truncate">{b.farmer?.name ?? 'Farmer'}</span>
                                                    <span className="text-xs font-mono text-[#3D5F63]">
                                                        {b.booking_code}
                                                    </span>
                                                </div>
                                                <div className="text-sm text-[#3D5F63]">
                                                    {b.service?.name_en ?? 'Service'} · {b.field?.name ?? 'Field'} ·{' '}
                                                    {b.preferred_date}
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <div className="text-base font-bold tabular-nums text-[#2F6B54]">
                                                    {b.priority_score} pts
                                                </div>
                                                <div className="text-sm text-[#3D5F63] tabular-nums">
                                                    {formatInr(b.quoted_rate_paise)}
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    {/* Active Assignments + Recent Audit */}
                    <div className="lg:col-span-5 space-y-6">
                        <Card className="bg-[#FFFDF4] border-2 border-[#95B08C] shadow-none">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg font-bold text-[#16393F]">
                                    <Tractor className="size-5 text-[#2F6B54]" />
                                    <span>{lang === 'hi' ? 'निर्धारित मशीन कार्य' : 'Scheduled Assignments'}</span>
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                {active_assignments.length === 0 ? (
                                    <p className="py-4 text-base text-[#3D5F63]">
                                        {lang === 'hi'
                                            ? 'अभी कोई असाइनमेंट तय नहीं हुआ है।'
                                            : 'No machine slots assigned yet.'}
                                    </p>
                                ) : (
                                    <div className="divide-y divide-[#95B08C]/50">
                                        {active_assignments.map((a) => (
                                            <div key={a.id} className="py-3 text-base">
                                                <div className="flex items-center justify-between">
                                                    <span className="font-semibold text-[#16393F]">
                                                        {a.machine?.code} — {a.machine?.name}
                                                    </span>
                                                    <span className="text-sm font-medium text-[#2F6B54]">
                                                        {a.status}
                                                    </span>
                                                </div>
                                                <div className="text-sm text-[#3D5F63]">
                                                    {a.operator?.name ?? 'Unassigned operator'} ·{' '}
                                                    {a.starts_at.slice(0, 16).replace('T', ' ')}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        <Card className="bg-[#FFFDF4] border-2 border-[#95B08C] shadow-none">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg font-bold text-[#16393F]">
                                    <Users className="size-5 text-[#2F6B54]" />
                                    <span>{lang === 'hi' ? 'ऑडिट लॉग (हाल के बदलाव)' : 'Recent Audit Trail'}</span>
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                {recent_audit.length === 0 ? (
                                    <p className="text-base text-[#3D5F63]">No audit entries yet.</p>
                                ) : (
                                    <div className="space-y-3">
                                        {recent_audit.slice(0, 5).map((entry) => (
                                            <div key={entry.id} className="text-sm">
                                                <div className="font-semibold text-[#16393F]">{entry.summary}</div>
                                                {entry.reason && (
                                                    <div className="text-[#3D5F63]">Reason: {entry.reason}</div>
                                                )}
                                                <Separator className="mt-2 bg-[#95B08C]/50" />
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </div>
        </AgriShell>
    );
}
