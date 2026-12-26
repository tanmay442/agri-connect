import { router } from '@inertiajs/react';
import { CheckCircle2, Compass, LocateFixed, RotateCcw } from 'lucide-react';
import type { FormEvent } from 'react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AgriShell } from '@/layouts/AgriShell';
import { DEFAULT_BIGHA_SQ_FT, sqMToAcres, sqMToBigha, type Farmer } from '@/types';

interface Props {
    farmers: Farmer[];
}

type Pt = {
    lat: number;
    lng: number;
};

function estimatePolygonSqM(points: Pt[]): number {
    if (points.length < 3) return 0;
    const meanLatRad = ((points.reduce((a, p) => a + p.lat, 0) / points.length) * Math.PI) / 180;
    const mLat = 111132.92;
    const mLng = 111412.84 * Math.cos(meanLatRad);
    let sum = 0;
    for (let i = 0; i < points.length; i++) {
        const p1 = points[i];
        const p2 = points[(i + 1) % points.length];
        sum += p1.lng * mLng * (p2.lat * mLat) - p2.lng * mLng * (p1.lat * mLat);
    }
    return Math.abs(sum) * 0.5;
}

const SAMPLE_INDORE_FIELD: Pt[] = [
    { lat: 22.8201, lng: 75.845 },
    { lat: 22.8201, lng: 75.8462 },
    { lat: 22.8211, lng: 75.8462 },
    { lat: 22.8211, lng: 75.845 },
];

export default function GpsWalkField({ farmers }: Props) {
    const [lang, setLang] = useState<'hi' | 'en'>('en');

    const t = (hi: string, en: string) => (lang === 'hi' ? hi : en);

    const [farmerId, setFarmerId] = useState<string>(farmers[0]?.id ? String(farmers[0].id) : '');
    const [fieldName, setFieldName] = useState('Walked Malwa Plot');
    const [crop, setCrop] = useState('Soybean');
    const [points, setPoints] = useState<Pt[]>([]);
    const [confirmedAcres, setConfirmedAcres] = useState('3.30');
    const [gpsMsg, setGpsMsg] = useState<string | null>(null);

    const estSqM = useMemo(() => estimatePolygonSqM(points), [points]);
    const estAcres = sqMToAcres(estSqM);
    const estBigha = sqMToBigha(estSqM, DEFAULT_BIGHA_SQ_FT);

    const handleAddCurrentCorner = () => {
        if (!('geolocation' in navigator)) {
            setGpsMsg(
                t(
                    'इस ब्राउज़र में GPS नहीं है। डेमो के लिए नमूना खेत लोड करें।',
                    'GPS is not available in this browser. Load the sample Indore field to try it indoors.',
                ),
            );
            return;
        }
        setGpsMsg(t('कोना दर्ज हो रहा है...', 'Capturing corner...'));
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const next = [
                    ...points,
                    {
                        lat: Number(pos.coords.latitude.toFixed(6)),
                        lng: Number(pos.coords.longitude.toFixed(6)),
                    },
                ];
                setPoints(next);
                const nextEst = sqMToAcres(estimatePolygonSqM(next));
                if (nextEst > 0) setConfirmedAcres(nextEst.toFixed(2));
                setGpsMsg(t(`कोना ${next.length} दर्ज हुआ।`, `Corner ${next.length} captured.`));
            },
            () =>
                setGpsMsg(
                    t(
                        'लोकेशन की अनुमति नहीं मिली। डेमो के लिए नमूना खेत लोड करें।',
                        'Location permission was declined. Load the sample Indore field instead.',
                    ),
                ),
        );
    };

    const handleLoadSample = () => {
        setPoints(SAMPLE_INDORE_FIELD);
        const est = sqMToAcres(estimatePolygonSqM(SAMPLE_INDORE_FIELD));
        setConfirmedAcres(est.toFixed(2));
        setGpsMsg(
            t(
                'सांवेर का 4 कोनों वाला नमूना खेत लोड हुआ (सिर्फ अनुमान)।',
                'Loaded a 4-corner sample field near Sanwer (estimate only).',
            ),
        );
    };

    const handleSave = (e: FormEvent) => {
        e.preventDefault();
        if (!farmerId || !fieldName.trim()) return;
        router.post('/gps/save-field', {
            farmer_id: Number(farmerId),
            name: fieldName.trim(),
            crop: crop.trim() || null,
            confirmed_acres: Number.parseFloat(confirmedAcres) || 1.0,
            points,
        });
    };

    return (
        <AgriShell
            title={t('GPS खेत नाप (सिर्फ अनुमान)', 'GPS Walk-the-Field Estimator')}
            subtitle={t(
                'खेत के कोनों पर चलकर जल्दी अनुमान लें। सेव करने से पहले किसान और ऑपरेटर असली एकड़ पक्के करते हैं।',
                'Walk the field corners for a quick area estimate. Farmer and operator confirm the final acres before saving.',
            )}
            lang={lang}
            onLangChange={setLang}
        >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <Card className="lg:col-span-7">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-lg">
                            <Compass className="size-5 text-leaf" />
                            <span>{t('कदम 1: खेत के कोनों पर चलें', 'Step 1: Walk the field corners')}</span>
                        </CardTitle>
                        <CardDescription>
                            {t(
                                'क्या आप अभी खेत में खड़े हैं? कम से कम 3 कोने दर्ज करें, या नमूना खेत लोड करें।',
                                'Standing in your field now? Capture at least 3 corners, or load a sample Indore field.',
                            )}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="flex flex-wrap gap-3">
                            <Button
                                type="button"
                                size="lg"
                                onClick={handleAddCurrentCorner}
                                className="bg-mustard text-teal font-bold"
                            >
                                <LocateFixed className="size-5" />
                                <span>
                                    {t('कोना दर्ज करें', 'Capture corner')} ({points.length})
                                </span>
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="lg"
                                onClick={handleLoadSample}
                                className="bg-card"
                            >
                                {t('नमूना खेत लोड करें', 'Load sample Indore field')}
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="lg"
                                onClick={() => {
                                    setPoints([]);
                                    setGpsMsg(null);
                                }}
                            >
                                <RotateCcw className="size-4" />
                                <span>{t('फिर से शुरू', 'Reset')}</span>
                            </Button>
                        </div>

                        {gpsMsg && <p className="text-sm text-muted-foreground">{gpsMsg}</p>}

                        <div className="rounded-lg border-2 border-sage bg-background p-4 space-y-2">
                            <div className="text-sm font-semibold text-muted-foreground">
                                {t('GPS अनुमान (अंतिम नहीं)', 'GPS estimate (not final)')}
                            </div>
                            <div className="text-2xl font-bold tabular-nums text-foreground">
                                {estAcres.toFixed(2)} {t('एकड़', 'acres')} · {estBigha.toFixed(2)} {t('बीघा', 'bigha')}
                            </div>
                            <div className="text-sm text-muted-foreground tabular-nums">
                                {Math.round(estSqM).toLocaleString('en-IN')} m² ·{' '}
                                {t(
                                    `${points.length} कोने`,
                                    `${points.length} ${points.length === 1 ? 'corner' : 'corners'}`,
                                )}
                            </div>
                        </div>

                        {points.length > 0 && (
                            <div className="grid grid-cols-1 gap-2 text-sm font-mono text-muted-foreground sm:grid-cols-2">
                                {points.map((p, idx) => (
                                    <div key={idx} className="rounded-md border border-sage/60 bg-card px-2.5 py-1.5">
                                        #{idx + 1}: {p.lat}, {p.lng}
                                    </div>
                                ))}
                            </div>
                        )}
                    </CardContent>
                </Card>

                <Card className="lg:col-span-5">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-lg">
                            <CheckCircle2 className="size-5 text-leaf" />
                            <span>
                                {t('कदम 2: किसान व ऑपरेटर एकड़ पक्के करें', 'Step 2: Farmer & operator confirm acres')}
                            </span>
                        </CardTitle>
                        <CardDescription>
                            {t(
                                'GPS सिर्फ अनुमान देता है। खेत सेव करने के लिए तय हुए एकड़ लिखें।',
                                'GPS gives an estimate only. Enter the agreed acres to save this field.',
                            )}
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={handleSave} className="space-y-4">
                            {farmers.length > 1 && (
                                <div className="space-y-1.5">
                                    <Label>{t('किसान', 'Farmer')}</Label>
                                    <Select value={farmerId} onValueChange={(v) => v && setFarmerId(v)}>
                                        <SelectTrigger className="w-full bg-card">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {farmers.map((f) => (
                                                <SelectItem key={f.id} value={String(f.id)}>
                                                    {f.name} ({f.phone})
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            )}
                            <div className="space-y-1.5">
                                <Label htmlFor="gps-field-name">{t('खेत का नाम', 'Field name')}</Label>
                                <Input
                                    id="gps-field-name"
                                    value={fieldName}
                                    onChange={(e) => setFieldName(e.target.value)}
                                    className="bg-card"
                                    required
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="gps-acres">{t('पक्के एकड़', 'Confirmed acres')}</Label>
                                    <Input
                                        id="gps-acres"
                                        type="number"
                                        step="0.05"
                                        value={confirmedAcres}
                                        onChange={(e) => setConfirmedAcres(e.target.value)}
                                        className="bg-card"
                                        required
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="gps-crop">{t('फसल', 'Crop')}</Label>
                                    <Input
                                        id="gps-crop"
                                        value={crop}
                                        onChange={(e) => setCrop(e.target.value)}
                                        className="bg-card"
                                    />
                                </div>
                            </div>
                            <Button type="submit" size="lg" className="w-full bg-leaf text-white font-bold">
                                {t('पक्का खेत सेव करें', 'Save confirmed field')}
                            </Button>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </AgriShell>
    );
}
