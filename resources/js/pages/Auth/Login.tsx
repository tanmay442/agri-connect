import { Head, router } from '@inertiajs/react';
import { CheckCircle2, Languages, LocateFixed, Mic, Phone, ShieldCheck, Tractor, UserCheck } from 'lucide-react';
import type { FormEvent } from 'react';
import { useMemo, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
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

export default function Login({ villages }: Props) {
    const [lang, setLang] = useState<'hi' | 'en'>('hi');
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
            router.visit(data.redirect ?? '/home');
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
                        <Tractor className="size-6 text-mustard" />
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

            {/* Landscape banner fading cleanly into cream (#FCF6DF) */}
            <div className="relative h-44 sm:h-56 w-full overflow-hidden halftone">
                <img
                    src="/images/harvest-banner.jpg"
                    alt="Malwa farmland illustration"
                    className="h-full w-full object-cover object-center opacity-95"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background via-background/70 to-transparent" />
            </div>

            <main className="mx-auto -mt-8 relative z-10 grid max-w-6xl grid-cols-1 gap-8 px-6 pb-14 lg:grid-cols-12">
                {/* Left: Farmer Phone + OTP Sign-In (solid off-white card) */}
                <section className="lg:col-span-7 space-y-6">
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
                                        className="min-h-12 w-full bg-mustard text-base font-bold text-foreground hover:bg-mustard/85"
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
                                            className="min-h-12 flex-1 bg-mustard text-base font-bold text-foreground hover:bg-mustard/85"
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
                </section>

                {/* Right: Staff Google Login + 1-Click Demo Role Switcher */}
                <section className="lg:col-span-5 space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
                                <ShieldCheck className="size-5 text-leaf" />
                                <span>{lang === 'hi' ? 'स्टाफ व मालिक लॉगिन' : 'Staff & Owner Sign In'}</span>
                            </CardTitle>
                            <CardDescription className="text-sm text-muted-foreground">
                                {lang === 'hi'
                                    ? 'प्रबंधक, मालिक और कार्यालय स्टाफ Google खाते से लॉगिन करें।'
                                    : 'Managers and owners can sign in with Google.'}
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <a
                                href="/auth/google/redirect"
                                className="inline-flex min-h-12 w-full items-center justify-center rounded-md border-2 border-teal bg-card px-4 text-base font-semibold text-foreground transition-colors hover:bg-teal hover:text-background"
                            >
                                Continue with Google
                            </a>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
                                <UserCheck className="size-5 text-leaf" />
                                <span>{lang === 'hi' ? 'डेमो भूमिका चुनें (1-क्लिक)' : '1-Click Demo Role Switcher'}</span>
                            </CardTitle>
                            <CardDescription className="text-sm text-muted-foreground">
                                {lang === 'hi'
                                    ? 'हैकथॉन डेमो के लिए किसी भी भूमिका में तुरंत प्रवेश करें।'
                                    : 'Jump straight into any of the 6 roles with seeded Indore data.'}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-2.5">
                            {DEMO_ROLES.map((item) => (
                                <button
                                    key={item.role}
                                    type="button"
                                    onClick={() => handleDemoRole(item.role)}
                                    className={cn(
                                        'min-h-14 w-full rounded-lg border border-sage bg-white px-4 py-3 text-left transition-colors hover:border-teal hover:bg-background',
                                    )}
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-base font-semibold text-foreground">
                                            {lang === 'hi' ? item.labelHi : item.labelEn}
                                        </span>
                                        <span className="text-xs font-mono uppercase text-muted-foreground">
                                            {item.role}
                                        </span>
                                    </div>
                                    <p className="mt-0.5 text-sm text-muted-foreground">{item.desc}</p>
                                </button>
                            ))}
                        </CardContent>
                    </Card>

                    <Separator className="bg-sage" />
                    <p className="text-sm text-muted-foreground leading-relaxed">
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
