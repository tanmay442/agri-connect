import { router, usePage } from '@inertiajs/react';
import { CheckCircle2, Compass, LocateFixed, RotateCcw } from 'lucide-react';
import type { FormEvent } from 'react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AgriShell } from '@/layouts/AgriShell';
import { DEFAULT_BIGHA_SQ_FT, sqMToAcres, sqMToBigha, type Farmer, type SharedProps } from '@/types';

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
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>(user?.preferred_lang === 'en' ? 'en' : 'hi');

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
            setGpsMsg('Browser geolocation is unavailable; use "Load Sample Indore Field" for indoor demo.');
            return;
        }
        setGpsMsg('Capturing GPS corner...');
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
                setGpsMsg(`Corner #${next.length} captured.`);
            },
            () => setGpsMsg('Location permission declined — you can load the sample Indore polygon for demo.'),
        );
    };

    const handleLoadSample = () => {
        setPoints(SAMPLE_INDORE_FIELD);
        const est = sqMToAcres(estimatePolygonSqM(SAMPLE_INDORE_FIELD));
        setConfirmedAcres(est.toFixed(2));
        setGpsMsg('Loaded 4-corner sample Sanwer field polygon (estimate only).');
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
            title={lang === 'hi' ? 'GPS खेत नाप (अनुमान केवल)' : 'GPS Walk-the-Field Estimator'}
            subtitle="Walk the field corners for a quick area estimate — farmer and operator always confirm final acres before saving"
            lang={lang}
            onLangChange={setLang}
        >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <Card className="lg:col-span-7">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-lg">
                            <Compass className="size-5 text-leaf" />
                            <span>Step 1: Walk Field Corners (Estimate Only)</span>
                        </CardTitle>
                        <CardDescription>
                            Are you standing in your field now? Capture at least 3 corners, or load a sample Indore
                            field polygon.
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
                                <span>Capture Corner ({points.length})</span>
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="lg"
                                onClick={handleLoadSample}
                                className="bg-card"
                            >
                                Load Sample Indore Field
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
                                <span>Reset</span>
                            </Button>
                        </div>

                        {gpsMsg && <p className="text-sm text-muted-foreground">{gpsMsg}</p>}

                        <div className="rounded-lg border-2 border-sage bg-background p-4 space-y-2">
                            <div className="text-sm font-semibold text-muted-foreground">
                                GPS Polygon Estimate (not final):
                            </div>
                            <div className="text-2xl font-bold tabular-nums text-foreground">
                                {estAcres.toFixed(2)} acres · {estBigha.toFixed(2)} bigha
                            </div>
                            <div className="text-xs font-mono text-muted-foreground">
                                {Math.round(estSqM).toLocaleString()} m² across {points.length} corner(s)
                            </div>
                        </div>

                        {points.length > 0 && (
                            <div className="grid grid-cols-2 gap-2 text-xs font-mono text-muted-foreground">
                                {points.map((p, idx) => (
                                    <div key={idx} className="rounded border border-sage/60 bg-white px-2.5 py-1.5">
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
                            <span>Step 2: Farmer & Operator Confirm Acres</span>
                        </CardTitle>
                        <CardDescription>
                            GPS gives an estimate only. Enter the final agreed acres to save this field.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={handleSave} className="space-y-4">
                            <div className="space-y-1.5">
                                <Label>Farmer</Label>
                                <Select value={farmerId} onValueChange={(v) => v && setFarmerId(v)}>
                                    <SelectTrigger className="w-full bg-white">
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
                            <div className="space-y-1.5">
                                <Label htmlFor="gps-field-name">Field Name</Label>
                                <Input
                                    id="gps-field-name"
                                    value={fieldName}
                                    onChange={(e) => setFieldName(e.target.value)}
                                    className="bg-white"
                                    required
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="gps-acres">Confirmed Acres</Label>
                                    <Input
                                        id="gps-acres"
                                        type="number"
                                        step="0.05"
                                        value={confirmedAcres}
                                        onChange={(e) => setConfirmedAcres(e.target.value)}
                                        className="bg-white"
                                        required
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="gps-crop">Crop</Label>
                                    <Input
                                        id="gps-crop"
                                        value={crop}
                                        onChange={(e) => setCrop(e.target.value)}
                                        className="bg-white"
                                    />
                                </div>
                            </div>
                            <Button type="submit" size="lg" className="w-full bg-leaf text-white font-bold">
                                Save Confirmed Field
                            </Button>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </AgriShell>
    );
}
