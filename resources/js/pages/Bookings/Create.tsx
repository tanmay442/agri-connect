import { router, usePage } from '@inertiajs/react';
import { Check, ChevronLeft, ChevronRight, Users, Volume2 } from 'lucide-react';
import type { FormEvent } from 'react';
import { useMemo, useState } from 'react';
import { DatePicker } from '@/components/DatePicker';
import { ServiceLineArt } from '@/components/ServiceLineArt';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { AgriShell } from '@/layouts/AgriShell';
import { cn } from '@/lib/utils';
import {
    formatInr,
    speakHindi,
    sqMToAcres,
    sqMToBigha,
    unitLabel,
    type Booking,
    type Farmer,
    type RentalService,
    type SharedProps,
} from '@/types';

interface Props {
    services: RentalService[];
    farmers: Farmer[];
    recent_bookings: Booking[];
}

function todayIso(): string {
    return new Date().toISOString().slice(0, 10);
}

export default function BookingsCreate({ services, farmers, recent_bookings }: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>(user?.preferred_lang === 'en' ? 'en' : 'hi');

    const canGroupBook = user?.role === 'sarpanch' || user?.role === 'manager' || user?.role === 'owner';

    // 4-step single booking state
    const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
    const [serviceId, setServiceId] = useState<number>(services[0]?.id ?? 0);
    const [farmerId, setFarmerId] = useState<number>(farmers[0]?.id ?? 0);
    const [fieldId, setFieldId] = useState<string>(farmers[0]?.fields?.[0]?.id ? String(farmers[0].fields[0].id) : '');
    const [preferredDate, setPreferredDate] = useState<string>(todayIso());
    const [crop, setCrop] = useState<string>('Soybean');
    const [windowDays, setWindowDays] = useState<string>('');
    const [afterRain, setAfterRain] = useState(false);
    const [cropAtRisk, setCropAtRisk] = useState(false);
    const [notes, setNotes] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // Sarpanch multi-family batch booking state
    const [groupServiceId, setGroupServiceId] = useState<number>(services[0]?.id ?? 0);
    const [groupDate, setGroupDate] = useState<string>(todayIso());
    const [groupCrop, setGroupCrop] = useState<string>('Soybean');
    const [selectedFarmerIds, setSelectedFarmerIds] = useState<number[]>([]);

    const selectedService = useMemo(() => services.find((s) => s.id === serviceId) ?? null, [services, serviceId]);

    const selectedFarmer = useMemo(() => farmers.find((f) => f.id === farmerId) ?? null, [farmers, farmerId]);

    const selectedField = useMemo(
        () => selectedFarmer?.fields?.find((fld) => String(fld.id) === fieldId) ?? null,
        [selectedFarmer, fieldId],
    );

    const handleFarmerChange = (nextId: string | null) => {
        if (!nextId) return;
        const id = Number(nextId);
        setFarmerId(id);
        const f = farmers.find((x) => x.id === id);
        setFieldId(f?.fields?.[0]?.id ? String(f.fields[0].id) : '');
    };

    const handleSubmitSingle = (e: FormEvent) => {
        e.preventDefault();
        if (!serviceId || !farmerId) return;
        setSubmitting(true);
        router.post(
            '/bookings',
            {
                farmer_id: farmerId,
                field_id: fieldId ? Number(fieldId) : null,
                service_id: serviceId,
                preferred_date: preferredDate,
                crop: crop.trim() || null,
                window_closes_in_days: windowDays ? Number(windowDays) : null,
                after_rain: afterRain,
                crop_at_risk: cropAtRisk,
                notes: notes.trim() || null,
            },
            {
                onFinish: () => setSubmitting(false),
                onSuccess: () => setStep(1),
            },
        );
    };

    const toggleGroupFarmer = (id: number) => {
        setSelectedFarmerIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };

    const handleSubmitGroup = (e: FormEvent) => {
        e.preventDefault();
        if (!groupServiceId || selectedFarmerIds.length === 0) return;
        setSubmitting(true);
        const entries = selectedFarmerIds.map((fid) => {
            const f = farmers.find((x) => x.id === fid);
            return {
                farmer_id: fid,
                field_id: f?.fields?.[0]?.id ?? null,
                crop: groupCrop.trim() || null,
            };
        });

        router.post(
            '/bookings/group',
            {
                service_id: groupServiceId,
                preferred_date: groupDate,
                entries,
            },
            {
                onFinish: () => setSubmitting(false),
                onSuccess: () => setSelectedFarmerIds([]),
            },
        );
    };

    return (
        <AgriShell
            title={lang === 'hi' ? 'मशीन बुक करें' : 'Book Equipment'}
            subtitle={
                lang === 'hi'
                    ? '4 आसान कदम: मशीन चुनें → खेत → तारीख → पक्का करें'
                    : '4 visual steps: Machine → Field → Day → Confirm'
            }
            lang={lang}
            onLangChange={setLang}
        >
            <Tabs defaultValue="single" className="space-y-6">
                {canGroupBook && (
                    <TabsList>
                        <TabsTrigger value="single">
                            {lang === 'hi' ? 'एकल बुकिंग (4 कदम)' : 'Single Booking (4 Steps)'}
                        </TabsTrigger>
                        <TabsTrigger value="group">
                            <Users className="size-4" />
                            <span>{lang === 'hi' ? 'सरपंच समूह बुकिंग (एक साथ)' : 'Sarpanch Group Booking'}</span>
                        </TabsTrigger>
                    </TabsList>
                )}

                <TabsContent value="single" className="space-y-6">
                    {/* Clean 4-step progress strip */}
                    <div className="grid grid-cols-4 gap-2">
                        {[
                            { n: 1 as const, hi: '1. मशीन', en: '1. Machine' },
                            { n: 2 as const, hi: '2. खेत', en: '2. Field' },
                            { n: 3 as const, hi: '3. दिन', en: '3. Day' },
                            { n: 4 as const, hi: '4. पक्का करें', en: '4. Confirm' },
                        ].map((s) => (
                            <button
                                key={s.n}
                                type="button"
                                onClick={() => setStep(s.n)}
                                className={cn(
                                    'rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors',
                                    step === s.n
                                        ? 'border-[#16393F] bg-[#D9AE35] text-[#16393F] font-bold'
                                        : step > s.n
                                          ? 'border-[#2F6B54] bg-[#2F6B54] text-white'
                                          : 'border-[#95B08C] bg-[#FFFDF4] text-[#3D5F63]',
                                )}
                            >
                                {lang === 'hi' ? s.hi : s.en}
                            </button>
                        ))}
                    </div>

                    <form onSubmit={handleSubmitSingle} className="space-y-6">
                        {step === 1 && (
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                {services.map((svc) => {
                                    const selected = svc.id === serviceId;
                                    return (
                                        <div
                                            key={svc.id}
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => setServiceId(svc.id)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    setServiceId(svc.id);
                                                }
                                            }}
                                            className={cn(
                                                'cursor-pointer rounded-xl border-2 bg-[#FFFDF4] p-5 transition-colors',
                                                selected
                                                    ? 'border-[#2F6B54] ring-2 ring-[#2F6B54]/30'
                                                    : 'border-[#95B08C] hover:border-[#16393F]',
                                            )}
                                        >
                                            <div className="flex items-start justify-between">
                                                <ServiceLineArt slug={svc.slug} className="size-14 text-foreground" />
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        speakHindi(
                                                            `${svc.name_hi}। किराया ${Math.round(svc.rate_paise / 100)} रुपये प्रति ${unitLabel(svc.billing_unit, 'hi')}।`,
                                                        );
                                                    }}
                                                    title={lang === 'hi' ? 'हिंदी में सुनें' : 'Read aloud in Hindi'}
                                                >
                                                    <Volume2 className="size-4 text-muted-foreground" />
                                                </Button>
                                            </div>
                                            <div className="mt-4 text-base font-semibold">
                                                {lang === 'hi' ? svc.name_hi : svc.name_en}
                                            </div>
                                            <div className="text-xs text-muted-foreground">
                                                {lang === 'hi' ? svc.name_en : svc.name_hi}
                                            </div>
                                            <div className="mt-3 text-lg font-bold tabular-nums text-[#2F6B54]">
                                                {formatInr(svc.rate_paise)}
                                                <span className="text-xs font-normal text-muted-foreground">
                                                    {' '}
                                                    / {unitLabel(svc.billing_unit, lang)}
                                                </span>
                                            </div>
                                            {svc.deposit_paise > 0 && (
                                                <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                                                    {lang === 'hi' ? 'जमा राशि' : 'Deposit'}:{' '}
                                                    {formatInr(svc.deposit_paise)}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {step === 2 && (
                            <Card>
                                <CardHeader>
                                    <CardTitle className="text-base">
                                        {lang === 'hi' ? 'किसान व खेत चुनें' : 'Select Farmer & Field'}
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-5">
                                    {farmers.length > 1 && (
                                        <div className="space-y-2">
                                            <Label>{lang === 'hi' ? 'किसान' : 'Farmer'}</Label>
                                            <Select value={String(farmerId)} onValueChange={handleFarmerChange}>
                                                <SelectTrigger className="w-full">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {farmers.map((f) => (
                                                        <SelectItem key={f.id} value={String(f.id)}>
                                                            {f.name} ({f.phone})
                                                            {f.village ? ` — ${f.village.name}` : ''}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    )}

                                    <div className="space-y-2">
                                        <Label>{lang === 'hi' ? 'खेत चुनें' : 'Choose Saved Field'}</Label>
                                        {selectedFarmer?.fields && selectedFarmer.fields.length > 0 ? (
                                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                                {selectedFarmer.fields.map((fld) => {
                                                    const chosen = String(fld.id) === fieldId;
                                                    return (
                                                        <button
                                                            key={fld.id}
                                                            type="button"
                                                            onClick={() => setFieldId(String(fld.id))}
                                                            className={cn(
                                                                'rounded-lg border-2 p-4 text-left transition-colors',
                                                                chosen
                                                                    ? 'border-[#2F6B54] bg-[#2F6B54]/10'
                                                                    : 'border-[#95B08C] bg-[#FFFDF4] hover:border-[#16393F]',
                                                            )}
                                                        >
                                                            <div className="font-medium text-foreground">
                                                                {fld.name}
                                                            </div>
                                                            <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                                                                {sqMToBigha(
                                                                    fld.area_sq_m,
                                                                    fld.bigha_sq_ft_used,
                                                                ).toFixed(1)}{' '}
                                                                bigha · {sqMToAcres(fld.area_sq_m).toFixed(2)} acres
                                                            </div>
                                                            {fld.lat && fld.lng && (
                                                                <div className="mt-1 text-[11px] font-mono text-muted-foreground">
                                                                    GPS: {fld.lat.toFixed(4)}, {fld.lng.toFixed(4)}
                                                                </div>
                                                            )}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <p className="text-sm text-muted-foreground">
                                                {lang === 'hi'
                                                    ? 'इस किसान के लिए कोई खेत सहेजा नहीं गया है — आप बिना खेत चुने भी बुकिंग कर सकते हैं।'
                                                    : 'No saved fields yet — you can continue and add fields under Farmers & Fields.'}
                                            </p>
                                        )}
                                    </div>

                                    <div className="space-y-2">
                                        <Label htmlFor="crop-input">{lang === 'hi' ? 'फसल' : 'Crop'}</Label>
                                        <Input
                                            id="crop-input"
                                            value={crop}
                                            onChange={(e) => setCrop(e.target.value)}
                                            placeholder="Soybean / Wheat / Gram"
                                        />
                                    </div>
                                </CardContent>
                            </Card>
                        )}

                        {step === 3 && (
                            <Card>
                                <CardHeader>
                                    <CardTitle className="text-base">
                                        {lang === 'hi' ? 'तारीख और तात्कालिकता चुनें' : 'Preferred Day & Fairness Signals'}
                                    </CardTitle>
                                    <CardDescription>
                                        {lang === 'hi'
                                            ? 'सही जानकारी देने पर आपकी कतार में उचित प्राथमिकता अंक जुड़ते हैं।'
                                            : 'Accurate sowing/rain signals feed into the fair priority queue.'}
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-5">
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <div className="space-y-2">
                                            <Label>{lang === 'hi' ? 'किस दिन चाहिए?' : 'Preferred Date'}</Label>
                                            <DatePicker value={preferredDate} onChange={setPreferredDate} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="window-days">
                                                {lang === 'hi'
                                                    ? 'बुवाई / कटाई की समय-सीमा (दिन शेष)'
                                                    : 'Sowing / Harvest Window Closes In (days)'}
                                            </Label>
                                            <Input
                                                id="window-days"
                                                type="number"
                                                min={0}
                                                max={30}
                                                value={windowDays}
                                                onChange={(e) => setWindowDays(e.target.value)}
                                                placeholder="e.g. 2"
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-3 pt-2">
                                        <label className="flex items-center gap-3 text-sm cursor-pointer">
                                            <Checkbox
                                                checked={afterRain}
                                                onCheckedChange={(v) => setAfterRain(Boolean(v))}
                                            />
                                            <span>
                                                {lang === 'hi'
                                                    ? 'बारिश के बाद तुरंत बुवाई ज़रूरी है (+4 अंक)'
                                                    : 'Need sowing right after rain (+4 queue points)'}
                                            </span>
                                        </label>

                                        <label className="flex items-center gap-3 text-sm cursor-pointer">
                                            <Checkbox
                                                checked={cropAtRisk}
                                                onCheckedChange={(v) => setCropAtRisk(Boolean(v))}
                                            />
                                            <span>
                                                {lang === 'hi'
                                                    ? 'पकी फसल खराब होने का खतरा है (प्रबंधक पुष्टि के बाद +6 अंक)'
                                                    : 'Ripe crop at risk of spoiling (+6 pts after manager confirmation)'}
                                            </span>
                                        </label>
                                    </div>

                                    <div className="space-y-2">
                                        <Label htmlFor="booking-notes">
                                            {lang === 'hi' ? 'अतिरिक्त नोट' : 'Notes (optional)'}
                                        </Label>
                                        <Textarea
                                            id="booking-notes"
                                            value={notes}
                                            onChange={(e) => setNotes(e.target.value)}
                                            rows={2}
                                        />
                                    </div>
                                </CardContent>
                            </Card>
                        )}

                        {step === 4 && (
                            <Card className="border-emerald-500/40">
                                <CardHeader>
                                    <CardTitle className="text-lg">
                                        {lang === 'hi' ? 'बुकिंग पक्की करें' : 'Confirm Booking'}
                                    </CardTitle>
                                    <CardDescription>
                                        {lang === 'hi'
                                            ? 'कृपया नीचे दी गई जानकारी जाँचें और बुकिंग दर्ज करें।'
                                            : 'Review your selection and submit to the fair queue.'}
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4 text-sm">
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="rounded-lg border border-border p-3">
                                            <div className="text-xs text-muted-foreground">
                                                {lang === 'hi' ? 'मशीन' : 'Machine'}
                                            </div>
                                            <div className="mt-1 font-medium">
                                                {selectedService
                                                    ? lang === 'hi'
                                                        ? selectedService.name_hi
                                                        : selectedService.name_en
                                                    : '—'}
                                            </div>
                                        </div>
                                        <div className="rounded-lg border border-border p-3">
                                            <div className="text-xs text-muted-foreground">
                                                {lang === 'hi' ? 'किराया' : 'Rate'}
                                            </div>
                                            <div className="mt-1 font-medium text-emerald-400 tabular-nums">
                                                {selectedService
                                                    ? `${formatInr(selectedService.rate_paise)} / ${unitLabel(selectedService.billing_unit, lang)}`
                                                    : '—'}
                                            </div>
                                        </div>
                                        <div className="rounded-lg border border-border p-3">
                                            <div className="text-xs text-muted-foreground">
                                                {lang === 'hi' ? 'किसान व खेत' : 'Farmer & Field'}
                                            </div>
                                            <div className="mt-1 font-medium">
                                                {selectedFarmer?.name ?? '—'}
                                                {selectedField ? ` · ${selectedField.name}` : ''}
                                            </div>
                                        </div>
                                        <div className="rounded-lg border border-border p-3">
                                            <div className="text-xs text-muted-foreground">
                                                {lang === 'hi' ? 'तारीख व फसल' : 'Date & Crop'}
                                            </div>
                                            <div className="mt-1 font-medium">
                                                {preferredDate} · {crop || '—'}
                                            </div>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        )}

                        <div className="flex items-center justify-between pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                disabled={step === 1}
                                onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
                            >
                                <ChevronLeft className="size-4" />
                                <span>{lang === 'hi' ? 'पीछे' : 'Back'}</span>
                            </Button>

                            {step < 4 ? (
                                <Button
                                    type="button"
                                    onClick={() => setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s))}
                                    className="min-h-12 bg-[#D9AE35] px-6 text-base font-bold text-[#16393F] hover:bg-[#c99e28]"
                                >
                                    <span>{lang === 'hi' ? 'आगे बढ़ें' : 'Next'}</span>
                                    <ChevronRight className="size-4" />
                                </Button>
                            ) : (
                                <Button
                                    type="submit"
                                    disabled={submitting}
                                    className="min-h-12 bg-[#D9AE35] px-7 text-base font-bold text-[#16393F] hover:bg-[#c99e28]"
                                >
                                    <Check className="size-4" />
                                    <span>
                                        {submitting
                                            ? lang === 'hi'
                                                ? 'दर्ज हो रहा है...'
                                                : 'Submitting...'
                                            : lang === 'hi'
                                              ? 'बुकिंग पक्की करें'
                                              : 'Confirm Booking'}
                                    </span>
                                </Button>
                            )}
                        </div>
                    </form>
                </TabsContent>

                {canGroupBook && (
                    <TabsContent value="group">
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-base">
                                    {lang === 'hi'
                                        ? 'सरपंच / समूह प्रमुख — कई परिवारों की एक साथ बुकिंग'
                                        : 'Sarpanch / Group Lead Batch Booking'}
                                </CardTitle>
                                <CardDescription>
                                    {lang === 'hi'
                                        ? 'स्वीकृत समूह के किसानों को अपने आप समूह छूट दर लागू होती है।'
                                        : 'Approved farmer group members automatically receive their group discount rate.'}
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <form onSubmit={handleSubmitGroup} className="space-y-5">
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                        <div className="space-y-2">
                                            <Label>{lang === 'hi' ? 'मशीन चुनें' : 'Machine'}</Label>
                                            <Select
                                                value={String(groupServiceId)}
                                                onValueChange={(v) => v && setGroupServiceId(Number(v))}
                                            >
                                                <SelectTrigger className="w-full">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {services.map((s) => (
                                                        <SelectItem key={s.id} value={String(s.id)}>
                                                            {s.name_hi} ({formatInr(s.rate_paise)})
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-2">
                                            <Label>{lang === 'hi' ? 'तारीख' : 'Preferred Date'}</Label>
                                            <DatePicker value={groupDate} onChange={setGroupDate} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>{lang === 'hi' ? 'फसल' : 'Crop'}</Label>
                                            <Input value={groupCrop} onChange={(e) => setGroupCrop(e.target.value)} />
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <Label>
                                            {lang === 'hi'
                                                ? `किसान चुनें (${selectedFarmerIds.length} चुने गए)`
                                                : `Select Families (${selectedFarmerIds.length} selected)`}
                                        </Label>
                                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                            {farmers.map((f) => {
                                                const checked = selectedFarmerIds.includes(f.id);
                                                return (
                                                    <label
                                                        key={f.id}
                                                        className={cn(
                                                            'flex items-center gap-3 rounded-lg border p-3 text-sm cursor-pointer transition-colors',
                                                            checked
                                                                ? 'border-emerald-500 bg-emerald-500/5'
                                                                : 'border-border hover:bg-accent/40',
                                                        )}
                                                    >
                                                        <Checkbox
                                                            checked={checked}
                                                            onCheckedChange={() => toggleGroupFarmer(f.id)}
                                                        />
                                                        <div className="min-w-0">
                                                            <div className="truncate font-medium">{f.name}</div>
                                                            <div className="text-xs text-muted-foreground truncate">
                                                                {f.village?.name ?? f.custom_village_name ?? 'Indore'}
                                                                {f.group_approved ? ' · Group rate' : ''}
                                                            </div>
                                                        </div>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    <Button
                                        type="submit"
                                        disabled={submitting || selectedFarmerIds.length === 0}
                                        className="min-h-12 bg-[#D9AE35] px-6 text-base font-bold text-[#16393F] hover:bg-[#c99e28]"
                                    >
                                        {lang === 'hi'
                                            ? `${selectedFarmerIds.length} परिवारों की बुकिंग दर्ज करें`
                                            : `Submit Batch (${selectedFarmerIds.length} Families)`}
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>
                    </TabsContent>
                )}
            </Tabs>

            {/* Recent bookings history */}
            <section className="mt-10 space-y-3">
                <h2 className="text-sm font-medium text-muted-foreground">
                    {lang === 'hi' ? 'हाल की बुकिंग' : 'Recent Bookings'}
                </h2>
                <Card>
                    <CardContent className="p-0">
                        {recent_bookings.length === 0 ? (
                            <p className="p-6 text-center text-sm text-muted-foreground">
                                {lang === 'hi' ? 'अभी कोई बुकिंग नहीं है।' : 'No bookings yet.'}
                            </p>
                        ) : (
                            <div className="divide-y divide-border">
                                {recent_bookings.map((b) => (
                                    <div
                                        key={b.id}
                                        className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-sm"
                                    >
                                        <div>
                                            <div className="font-medium">
                                                {b.booking_code} ·{' '}
                                                {b.service
                                                    ? lang === 'hi'
                                                        ? b.service.name_hi
                                                        : b.service.name_en
                                                    : 'Service'}
                                            </div>
                                            <div className="text-xs text-muted-foreground">
                                                {b.farmer?.name ?? 'Farmer'}
                                                {b.field ? ` · ${b.field.name}` : ''} · {b.preferred_date}
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <div className="font-medium tabular-nums">
                                                {formatInr(b.quoted_rate_paise)}
                                            </div>
                                            <div className="text-xs text-muted-foreground">
                                                {b.status} · {b.priority_score} pts
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </section>
        </AgriShell>
    );
}
