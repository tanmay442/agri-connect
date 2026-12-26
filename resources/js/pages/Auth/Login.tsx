import { Head, router } from '@inertiajs/react';
import {
    ArrowRight,
    CheckCircle2,
    KeyRound,
    Languages,
    ListOrdered,
    LocateFixed,
    MapPin,
    Mic,
    Phone,
    Send,
    ShieldCheck,
    Tractor,
    UserCheck,
} from 'lucide-react';
import type { FormEvent } from 'react';
import { useMemo, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { DhartiLogo } from '@/components/DhartiLogo';
import { ServiceLineArt } from '@/components/ServiceLineArt';
import { cn } from '@/lib/utils';
import {
    areaToSqM,
    DEFAULT_BIGHA_SQ_FT,
    getCsrfToken,
    sqMToAcres,
    type Farmer,
    type UserRole,
    type Village,
} from '@/types';

interface Props {
    villages: Village[];
}

const DEMO_ROLES: { role: UserRole; labelHi: string; labelEn: string; desc: string }[] = [
    {
        role: 'farmer',
        labelHi: 'किसान (रामप्रसाद)',
        labelEn: 'Farmer (Ramprasad)',
        desc: 'Book machines, view tractor status & khata',
    },
    {
        role: 'sarpanch',
        labelHi: 'सरपंच / समूह प्रमुख',
        labelEn: 'Sarpanch / Group Lead',
        desc: 'Book for 10+ families in one go',
    },
    { role: 'manager', labelHi: 'प्रबंधक (अनिल)', labelEn: 'Manager (Anil)', desc: 'Fair queue, scheduling & dispatch' },
    {
        role: 'operator',
        labelHi: 'ऑपरेटर (रमेश)',
        labelEn: 'Operator (Ramesh)',
        desc: 'Field jobs & tractor assignments',
    },
    { role: 'mechanic', labelHi: 'मिस्त्री (पप्पू)', labelEn: 'Mechanic (Pappu)', desc: 'Fleet upkeep & repairs' },
    {
        role: 'owner',
        labelHi: 'मालिक (राजेश्वरी)',
        labelEn: 'Owner (Rajeshwari)',
        desc: 'Full control, overrides & rate settings',
    },
];

const RATES: { slug: string; nameHi: string; nameEn: string; price: string; unitHi: string; unitEn: string }[] = [
    {
        slug: 'tractor-rotavator',
        nameHi: 'ट्रैक्टर + रोटावेटर',
        nameEn: 'Tractor + Rotavator',
        price: '₹1,000',
        unitHi: 'प्रति घंटा',
        unitEn: 'per hour',
    },
    {
        slug: 'seed-drill',
        nameHi: 'सीड ड्रिल',
        nameEn: 'Seed Drill',
        price: '₹900',
        unitHi: 'प्रति एकड़',
        unitEn: 'per acre',
    },
    {
        slug: 'combine-harvester',
        nameHi: 'कंबाइन हार्वेस्टर',
        nameEn: 'Combine Harvester',
        price: '₹2,000',
        unitHi: 'प्रति एकड़',
        unitEn: 'per acre',
    },
    {
        slug: 'straw-reaper',
        nameHi: 'स्ट्रॉ रीपर',
        nameEn: 'Straw Reaper',
        price: '₹1,500',
        unitHi: 'प्रति एकड़',
        unitEn: 'per acre',
    },
    { slug: 'sprayer', nameHi: 'स्प्रेयर', nameEn: 'Sprayer', price: '₹300', unitHi: 'प्रति दिन', unitEn: 'per day' },
    {
        slug: 'water-pump',
        nameHi: 'पानी पंप',
        nameEn: 'Water Pump',
        price: '₹300',
        unitHi: 'प्रति दिन',
        unitEn: 'per day',
    },
];

const DEMO_GUIDE: { labelHi: string; labelEn: string; value: string; href?: string }[] = [
    { labelHi: 'डेमो OTP', labelEn: 'Demo OTP', value: '123456' },
    { labelHi: 'पुराना किसान', labelEn: 'Returning farmer', value: '9826090001' },
    { labelHi: 'टेस्ट किसान', labelEn: 'Test farmer', value: '9454178615' },
    { labelHi: 'टेलीग्राम', labelEn: 'Telegram', value: 't.me/destr1bot', href: 'https://t.me/destr1bot' },
];

export default function Login({ villages }: Props) {
    const [lang, setLang] = useState<'hi' | 'en'>('en');
    const [step, setStep] = useState<'phone' | 'otp'>('phone');
    const [phone, setPhone] = useState('');
    const [otp, setOtp] = useState('123456');
    const [returningFarmer, setReturningFarmer] = useState<Farmer | null>(null);
    const [name, setName] = useState('');
    const [villageSearch, setVillageSearch] = useState('');
    const [villageId, setVillageId] = useState<string>('');
    const [otherVillage, setOtherVillage] = useState('');
    const [fieldName, setFieldName] = useState('');
    const [fieldArea, setFieldArea] = useState('12');
    const [fieldUnit, setFieldUnit] = useState('bigha');
    const [lat, setLat] = useState<number | null>(null);
    const [lng, setLng] = useState<number | null>(null);
    const [pinSource, setPinSource] = useState<string | null>(null);
    const [geoMsg, setGeoMsg] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const filteredVillages = useMemo(() => {
        const q = villageSearch.trim().toLowerCase();
        if (!q) return villages;
        return villages.filter(
            (v) => v.name.toLowerCase().includes(q) || (v.name_hi && v.name_hi.toLowerCase().includes(q)),
        );
    }, [villages, villageSearch]);

    const selectedVillage = useMemo(
        () => villages.find((v) => String(v.id) === villageId) ?? null,
        [villages, villageId],
    );

    const liveAcres = useMemo(() => {
        const val = Number.parseFloat(fieldArea);
        if (!Number.isFinite(val) || val <= 0) return null;
        const bighaSqFt = selectedVillage?.bigha_sq_ft ?? DEFAULT_BIGHA_SQ_FT;
        return sqMToAcres(areaToSqM(val, fieldUnit, bighaSqFt));
    }, [fieldArea, fieldUnit, selectedVillage]);

    const handleSendOtp = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        setBusy(true);
        try {
            const res = await fetch('/auth/otp/send', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': getCsrfToken(),
                    Accept: 'application/json',
                },
                body: JSON.stringify({ phone }),
            });
            const data = (await res.json()) as {
                ok?: boolean;
                error?: string;
                returning_farmer?: Farmer | null;
            };
            if (!res.ok) {
                setError(data.error ?? 'Could not send OTP.');
                return;
            }
            setReturningFarmer(data.returning_farmer ?? null);
            setStep('otp');
        } catch {
            setError('Network error. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    const handleVerifyOtp = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        setBusy(true);
        try {
            const areaNum = Number.parseFloat(fieldArea);
            const payload = {
                phone,
                otp,
                name: name.trim() || null,
                village_id: villageId && villageId !== 'other' ? Number(villageId) : null,
                other_village_name: villageId === 'other' ? otherVillage.trim() || null : null,
                first_field_name: fieldName.trim() || null,
                first_field_area: Number.isFinite(areaNum) && areaNum > 0 ? areaNum : null,
                first_field_unit: fieldUnit,
                lat,
                lng,
                pin_source: pinSource,
            };
            const res = await fetch('/auth/otp/verify', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': getCsrfToken(),
                    Accept: 'application/json',
                },
                body: JSON.stringify(payload),
            });
            const data = (await res.json()) as { ok?: boolean; error?: string; redirect?: string };
            if (!res.ok) {
                setError(data.error ?? 'OTP verification failed.');
                return;
            }
            // Full load: the session (and its XSRF token) was just regenerated by the sign-in.
            window.location.assign(data.redirect ?? '/home');
        } catch {
            setError('Network error while signing in.');
        } finally {
            setBusy(false);
        }
    };

    const handleVoiceVillageSearch = () => {
        const SpeechRec =
            (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ??
            (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
                .webkitSpeechRecognition;
        if (!SpeechRec) {
            setGeoMsg(lang === 'hi' ? 'ब्राउज़र में आवाज़ खोज उपलब्ध नहीं है।' : 'Voice search unavailable in this browser.');
            return;
        }
        const rec = new SpeechRec();
        rec.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
        rec.onresult = (evt) => {
            const spoken = evt.results?.[0]?.[0]?.transcript ?? '';
            if (spoken) setVillageSearch(spoken);
        };
        rec.start();
    };

    const handleLocateField = () => {
        if (!('geolocation' in navigator)) {
            setGeoMsg(lang === 'hi' ? 'GPS उपलब्ध नहीं है।' : 'Geolocation unavailable.');
            return;
        }
        setGeoMsg(lang === 'hi' ? 'लोकेशन ली जा रही है...' : 'Capturing GPS pin...');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setLat(Number(pos.coords.latitude.toFixed(6)));
                setLng(Number(pos.coords.longitude.toFixed(6)));
                setPinSource('farmer_gps');
                setGeoMsg(
                    lang === 'hi'
                        ? `खेत की लोकेशन सेव हुई (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`
                        : `Field pin saved (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`,
                );
            },
            () => {
                setGeoMsg(
                    lang === 'hi'
                        ? 'लोकेशन की अनुमति नहीं मिली — आप बिना पिन के भी आगे बढ़ सकते हैं।'
                        : 'Location permission declined — you can continue without a pin.',
                );
            },
        );
    };

    const handleDemoRole = (role: UserRole) => {
        router.post('/auth/demo', { role });
    };

    return (
        <div className="min-h-screen bg-background text-foreground">
            <Head title="Sign in — Dharti Agri Rentals" />

            {/* Deep teal top bar */}
            <header className="bg-teal text-background border-b border-sidebar-border">
                <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
                    <div className="flex items-center gap-3">
                        <DhartiLogo variant="on-dark" className="size-9 shrink-0" />
                        <div>
                            <div className="text-base font-bold tracking-tight">
                                {lang === 'hi' ? 'धरती कृषि किराया' : 'Dharti Agri Rentals'}
                            </div>
                            <div className="text-xs text-background/80">
                                {lang === 'hi' ? 'इंदौर कृषि मशीनरी केंद्र' : 'Indore Farm Equipment Rental Hub'}
                            </div>
                        </div>
                    </div>

                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => setLang(lang === 'hi' ? 'en' : 'hi')}
                        className="min-h-11 border-sage/60 bg-transparent text-background hover:bg-sidebar-accent hover:text-background"
                    >
                        <Languages className="size-4" />
                        <span>{lang === 'hi' ? 'English' : 'हिंदी'}</span>
                    </Button>
                </div>
            </header>

            {/* Crisp unobstructed Harvest Print banner with short headline in the open upper sky */}
            <div className="relative h-60 w-full overflow-hidden sm:h-72 lg:h-80">
                <img
                    src="/images/harvest-banner.jpg"
                    alt=""
                    aria-hidden="true"
                    className="h-full w-full object-cover object-[center_45%]"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-background to-transparent" />
                <div className="absolute inset-x-0 top-0 mx-auto max-w-6xl px-6 pt-6 sm:pt-8">
                    <h1 className="max-w-xl text-2xl leading-tight font-bold tracking-tight text-foreground sm:text-3xl lg:text-4xl">
                        {lang === 'hi' ? 'सही मशीन, सही समय पर।' : 'The right machine, on time.'}
                    </h1>
                    <p className="mt-1 text-sm font-medium text-foreground/80 sm:text-base">
                        {lang === 'hi' ? 'इंदौर · 8 गाँव · 0% GST' : 'Indore · 8 villages · 0% GST'}
                    </p>
                </div>
            </div>

            <main className="relative z-10 mx-auto grid max-w-6xl grid-cols-1 items-start gap-8 px-6 pt-6 pb-16 lg:grid-cols-12">
                {/* Left: Farmer Phone + OTP Sign-In, then transparent rates */}
                <section className="flex flex-col gap-8 lg:col-span-7">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2.5 text-xl font-bold text-foreground">
                                <Phone className="size-5 text-foreground" />
                                <span>
                                    {lang === 'hi' ? 'किसान लॉगिन (फ़ोन नंबर व OTP)' : 'Farmer Sign In (Phone & OTP)'}
                                </span>
                            </CardTitle>
                            <CardDescription className="text-base text-muted-foreground">
                                {lang === 'hi'
                                    ? 'सिर्फ मोबाइल नंबर डालें — डेमो के लिए OTP 123456 है।'
                                    : 'Enter your 10-digit mobile number. Demo OTP is 123456.'}
                            </CardDescription>
                        </CardHeader>

                        <CardContent>
                            {error && (
                                <Alert className="mb-4 border-0 bg-cherry text-white">
                                    <AlertDescription className="text-white font-medium">{error}</AlertDescription>
                                </Alert>
                            )}

                            {step === 'phone' ? (
                                <form onSubmit={handleSendOtp} className="space-y-5">
                                    <div className="space-y-2">
                                        <Label htmlFor="phone" className="text-base font-semibold text-foreground">
                                            {lang === 'hi' ? 'मोबाइल नंबर' : 'Mobile Number'}
                                        </Label>
                                        <Input
                                            id="phone"
                                            type="tel"
                                            inputMode="numeric"
                                            placeholder="98260 90001"
                                            value={phone}
                                            onChange={(e) => setPhone(e.target.value)}
                                            className="h-12 bg-white text-lg tracking-wider border-sage text-foreground"
                                            required
                                        />
                                        <p className="text-sm text-muted-foreground">
                                            {lang === 'hi'
                                                ? 'पहले से दर्ज नंबर (जैसे 9826090001) डालने पर आपका गाँव और खेत अपने आप दिखेंगे।'
                                                : 'Try returning farmer 9826090001, or enter any new 10-digit number to register.'}
                                        </p>
                                    </div>

                                    <Button
                                        type="submit"
                                        disabled={busy || phone.replace(/\D/g, '').length < 10}
                                        className="min-h-12 w-full bg-mustard text-base font-bold text-teal hover:bg-mustard/85"
                                    >
                                        {busy
                                            ? lang === 'hi'
                                                ? 'भेजा जा रहा है...'
                                                : 'Sending...'
                                            : lang === 'hi'
                                              ? 'OTP भेजें'
                                              : 'Send OTP'}
                                    </Button>
                                </form>
                            ) : (
                                <form onSubmit={handleVerifyOtp} className="space-y-5">
                                    {returningFarmer ? (
                                        <div className="rounded-lg bg-leaf p-4 text-white">
                                            <div className="flex items-center gap-2 text-base font-semibold">
                                                <CheckCircle2 className="size-5" />
                                                <span>
                                                    {lang === 'hi'
                                                        ? `स्वागत है, ${returningFarmer.name}`
                                                        : `Welcome back, ${returningFarmer.name}`}
                                                </span>
                                            </div>
                                            <p className="mt-1 text-sm text-white/90">
                                                {returningFarmer.village?.name ??
                                                    returningFarmer.custom_village_name ??
                                                    'Indore'}{' '}
                                                · {returningFarmer.fields?.length ?? 0}{' '}
                                                {lang === 'hi' ? 'खेत सहेजे गए' : 'saved fields'}
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="space-y-4 rounded-lg border border-sage bg-background/50 p-4">
                                            <div className="text-base font-semibold text-foreground">
                                                {lang === 'hi'
                                                    ? 'नया किसान पंजीकरण (30 सेकंड में)'
                                                    : 'Quick First-Time Setup'}
                                            </div>

                                            <div className="space-y-2">
                                                <Label htmlFor="farmer-name" className="text-base">
                                                    {lang === 'hi' ? 'आपका नाम' : 'Your Name'}
                                                </Label>
                                                <Input
                                                    id="farmer-name"
                                                    value={name}
                                                    onChange={(e) => setName(e.target.value)}
                                                    placeholder={
                                                        lang === 'hi' ? 'जैसे: मोहनलाल वर्मा' : 'e.g. Mohanlal Verma'
                                                    }
                                                    className="min-h-12 bg-white text-base"
                                                    required
                                                />
                                            </div>

                                            <div className="space-y-2">
                                                <Label className="text-base">
                                                    {lang === 'hi' ? 'गाँव चुनें या बोलकर खोजें' : 'Select or Search Village'}
                                                </Label>
                                                <div className="flex gap-2">
                                                    <Input
                                                        value={villageSearch}
                                                        onChange={(e) => setVillageSearch(e.target.value)}
                                                        placeholder={
                                                            lang === 'hi'
                                                                ? 'गाँव का नाम लिखें...'
                                                                : 'Filter village name...'
                                                        }
                                                        className="min-h-12 bg-white text-base"
                                                    />
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        onClick={handleVoiceVillageSearch}
                                                        title={lang === 'hi' ? 'बोलकर गाँव खोजें' : 'Voice search village'}
                                                        className="min-h-12 min-w-12 bg-white"
                                                    >
                                                        <Mic className="size-5" />
                                                    </Button>
                                                </div>

                                                <Select
                                                    value={villageId}
                                                    onValueChange={(val) => setVillageId(val ?? '')}
                                                >
                                                    <SelectTrigger className="min-h-12 w-full bg-white text-base">
                                                        <SelectValue
                                                            placeholder={lang === 'hi' ? 'गाँव चुनें' : 'Choose village'}
                                                        />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {filteredVillages.map((v) => (
                                                            <SelectItem key={v.id} value={String(v.id)}>
                                                                {v.name_hi ? `${v.name_hi} (${v.name})` : v.name}
                                                            </SelectItem>
                                                        ))}
                                                        <SelectItem value="other">
                                                            {lang === 'hi'
                                                                ? 'अन्य गाँव (सूची में नहीं है)'
                                                                : 'Other (Not listed yet)'}
                                                        </SelectItem>
                                                    </SelectContent>
                                                </Select>

                                                {villageId === 'other' && (
                                                    <Input
                                                        value={otherVillage}
                                                        onChange={(e) => setOtherVillage(e.target.value)}
                                                        placeholder={
                                                            lang === 'hi'
                                                                ? 'अपने गाँव का नाम लिखें (बुकिंग नहीं रुकेगी)'
                                                                : 'Type your village name (booking will not be blocked)'
                                                        }
                                                        className="min-h-12 bg-white text-base"
                                                        required
                                                    />
                                                )}
                                            </div>

                                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                                <div className="space-y-1.5">
                                                    <Label htmlFor="field-name">
                                                        {lang === 'hi' ? 'खेत का नाम' : 'First Field Name'}
                                                    </Label>
                                                    <Input
                                                        id="field-name"
                                                        value={fieldName}
                                                        onChange={(e) => setFieldName(e.target.value)}
                                                        placeholder={lang === 'hi' ? 'तालाब वाला खेत' : 'Pond Field'}
                                                        className="min-h-12 bg-white text-base"
                                                    />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label htmlFor="field-area">
                                                        {lang === 'hi' ? 'क्षेत्रफल' : 'Area'}
                                                    </Label>
                                                    <Input
                                                        id="field-area"
                                                        type="number"
                                                        step="0.1"
                                                        value={fieldArea}
                                                        onChange={(e) => setFieldArea(e.target.value)}
                                                        className="min-h-12 bg-white text-base"
                                                    />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label>{lang === 'hi' ? 'इकाई' : 'Unit'}</Label>
                                                    <Select
                                                        value={fieldUnit}
                                                        onValueChange={(v) => setFieldUnit(v ?? 'bigha')}
                                                    >
                                                        <SelectTrigger className="min-h-12 w-full bg-white text-base">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="bigha">Bigha / बीघा</SelectItem>
                                                            <SelectItem value="acre">Acre / एकड़</SelectItem>
                                                            <SelectItem value="hectare">Hectare / हेक्टेयर</SelectItem>
                                                            <SelectItem value="sq_m">Sq m / वर्ग मीटर</SelectItem>
                                                            <SelectItem value="sq_km">Sq km</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            </div>

                                            {liveAcres !== null && (
                                                <p className="text-sm text-muted-foreground tabular-nums">
                                                    {lang === 'hi'
                                                        ? `= लगभग ${liveAcres.toFixed(2)} एकड़ (${selectedVillage?.bigha_sq_ft ?? DEFAULT_BIGHA_SQ_FT} वर्ग फुट/बीघा)`
                                                        : `= approx ${liveAcres.toFixed(2)} acres (at ${(selectedVillage?.bigha_sq_ft ?? DEFAULT_BIGHA_SQ_FT).toLocaleString()} sq ft/bigha)`}
                                                </p>
                                            )}

                                            <div className="flex flex-wrap items-center gap-3">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={handleLocateField}
                                                    className="min-h-12 bg-white border-teal text-foreground"
                                                >
                                                    <LocateFixed className="size-5 text-leaf" />
                                                    <span>
                                                        {lang === 'hi'
                                                            ? 'क्या आप अभी खेत में खड़े हैं? (पिन लगाएँ)'
                                                            : 'Standing in your field now? Pin GPS'}
                                                    </span>
                                                </Button>
                                                {geoMsg && (
                                                    <span className="text-sm text-muted-foreground">{geoMsg}</span>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    <div className="space-y-2">
                                        <Label htmlFor="otp" className="text-base font-semibold">
                                            {lang === 'hi' ? 'OTP कोड (डेमो: 123456)' : 'OTP Code (Demo: 123456)'}
                                        </Label>
                                        <Input
                                            id="otp"
                                            value={otp}
                                            onChange={(e) => setOtp(e.target.value)}
                                            className="h-12 bg-white text-lg tracking-widest"
                                            required
                                        />
                                    </div>

                                    <div className="flex gap-3">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => setStep('phone')}
                                            className="min-h-12 px-5 bg-white"
                                        >
                                            {lang === 'hi' ? 'वापस' : 'Back'}
                                        </Button>
                                        <Button
                                            type="submit"
                                            disabled={busy}
                                            className="min-h-12 flex-1 bg-mustard text-base font-bold text-teal hover:bg-mustard/85"
                                        >
                                            {busy
                                                ? lang === 'hi'
                                                    ? 'जाँच हो रही है...'
                                                    : 'Signing in...'
                                                : lang === 'hi'
                                                  ? 'लॉगिन करें'
                                                  : 'Verify & Enter'}
                                        </Button>
                                    </div>
                                </form>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2.5 text-xl font-bold text-foreground">
                                <Tractor className="size-5 text-leaf" />
                                <span>
                                    {lang === 'hi'
                                        ? 'इंदौर की पारदर्शी दरें (0% GST)'
                                        : 'Transparent Indore Rates (0% GST)'}
                                </span>
                            </CardTitle>
                            <CardDescription className="text-base text-muted-foreground">
                                {lang === 'hi'
                                    ? 'जो दर दिखे, वही बिल में — कोई छुपा शुल्क नहीं।'
                                    : 'The rate you see is the rate you pay — no hidden charges.'}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-6">
                            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                {RATES.map((rate) => (
                                    <li
                                        key={rate.slug}
                                        className="flex flex-col gap-2 rounded-lg border border-sage/70 bg-white p-4"
                                    >
                                        <ServiceLineArt slug={rate.slug} className="h-16 w-24" />
                                        <span className="text-base leading-snug font-semibold text-foreground">
                                            {lang === 'hi' ? rate.nameHi : rate.nameEn}
                                        </span>
                                        <span className="mt-auto text-base text-muted-foreground">
                                            <span className="text-lg font-bold text-foreground tabular-nums">
                                                {rate.price}
                                            </span>{' '}
                                            {lang === 'hi' ? rate.unitHi : rate.unitEn}
                                        </span>
                                    </li>
                                ))}
                            </ul>

                            <Separator className="bg-sage/60" />

                            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <li className="flex items-start gap-3">
                                    <MapPin className="mt-0.5 size-5 shrink-0 text-leaf" />
                                    <span className="text-base text-foreground">
                                        {lang === 'hi' ? 'इंदौर के 8 गाँवों में सेवा' : 'Serving 8 villages in Indore'}
                                    </span>
                                </li>
                                <li className="flex items-start gap-3">
                                    <ListOrdered className="mt-0.5 size-5 shrink-0 text-leaf" />
                                    <span className="text-base text-foreground">
                                        {lang === 'hi'
                                            ? 'निष्पक्ष बारी — पहले आओ, पहले पाओ'
                                            : 'Fair priority queue for every farmer'}
                                    </span>
                                </li>
                                <li className="flex items-start gap-3">
                                    <Send className="mt-0.5 size-5 shrink-0 text-leaf" />
                                    <span className="text-base text-foreground">
                                        {lang === 'hi'
                                            ? 'टेलीग्राम @destr1bot व हिंदी आवाज़'
                                            : 'Telegram @destr1bot & Hindi voice'}
                                    </span>
                                </li>
                            </ul>
                        </CardContent>
                    </Card>
                </section>

                {/* Right: Staff Google Login, 1-click demo roles, quick demo guide */}
                <section className="flex flex-col gap-8 lg:col-span-5">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2.5 text-lg font-bold text-foreground">
                                <ShieldCheck className="size-5 text-leaf" />
                                <span>{lang === 'hi' ? 'स्टाफ व मालिक लॉगिन' : 'Staff & Owner Sign In'}</span>
                            </CardTitle>
                            <CardDescription className="text-base text-muted-foreground">
                                {lang === 'hi'
                                    ? 'प्रबंधक, मालिक और कार्यालय स्टाफ Google खाते से लॉगिन करें।'
                                    : 'Managers, owners and office staff sign in with Google.'}
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <a
                                href="/auth/google/redirect"
                                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md border-2 border-teal bg-card px-4 text-base font-semibold text-foreground transition-colors hover:bg-teal hover:text-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                            >
                                <span>{lang === 'hi' ? 'Google से जारी रखें' : 'Continue with Google'}</span>
                                <ArrowRight className="size-5" />
                            </a>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2.5 text-lg font-bold text-foreground">
                                <UserCheck className="size-5 text-leaf" />
                                <span>{lang === 'hi' ? 'डेमो भूमिका चुनें (1-क्लिक)' : '1-Click Demo Role Switcher'}</span>
                            </CardTitle>
                            <CardDescription className="text-base text-muted-foreground">
                                {lang === 'hi'
                                    ? 'इंदौर के डेमो डेटा के साथ किसी भी भूमिका में तुरंत प्रवेश करें।'
                                    : 'Jump into any of the 6 roles with seeded Indore data.'}
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                {DEMO_ROLES.map((item) => (
                                    <button
                                        key={item.role}
                                        type="button"
                                        onClick={() => handleDemoRole(item.role)}
                                        className={cn(
                                            'group flex min-h-12 w-full flex-col gap-1 rounded-lg border border-sage bg-white px-3.5 py-3 text-left transition-colors',
                                            'hover:border-teal hover:bg-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                                        )}
                                    >
                                        <span className="flex items-center justify-between gap-2 text-base leading-snug font-semibold text-foreground">
                                            <span>{lang === 'hi' ? item.labelHi : item.labelEn}</span>
                                            <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                                        </span>
                                        <span className="text-sm leading-snug text-muted-foreground">{item.desc}</span>
                                    </button>
                                ))}
                            </div>
                        </CardContent>
                    </Card>

                    <section
                        aria-labelledby="demo-guide-title"
                        className="rounded-xl border border-dashed border-sage bg-card p-5"
                    >
                        <h2
                            id="demo-guide-title"
                            className="flex items-center gap-2 text-base font-bold text-foreground"
                        >
                            <KeyRound className="size-5 text-leaf" />
                            {lang === 'hi' ? 'डेमो गाइड — जाँचने वालों के लिए' : 'Quick Demo Guide'}
                        </h2>
                        <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
                            {DEMO_GUIDE.map((item) => (
                                <div key={item.labelEn} className="flex flex-col">
                                    <dt className="text-sm text-muted-foreground">
                                        {lang === 'hi' ? item.labelHi : item.labelEn}
                                    </dt>
                                    <dd className="font-mono text-base font-semibold text-foreground tabular-nums">
                                        {item.href ? (
                                            <a
                                                href={item.href}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="underline decoration-sage underline-offset-4 hover:decoration-teal"
                                            >
                                                {item.value}
                                            </a>
                                        ) : (
                                            item.value
                                        )}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </section>

                    <p className="text-sm leading-relaxed text-muted-foreground">
                        Dharti Agri Rentals · Indore, Madhya Pradesh · 8 Villages · 8 Tractors · 5 Seed Drills · 2
                        Combine Harvesters · 2 Straw Reapers · Small Tools
                    </p>
                </section>
            </main>
        </div>
    );
}

interface SpeechRecognitionLike {
    lang: string;
    onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    start: () => void;
}
