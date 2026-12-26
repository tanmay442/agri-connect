import { router, usePage } from '@inertiajs/react';
import { LocateFixed, MapPin, Plus, ShieldCheck } from 'lucide-react';
import type { FormEvent } from 'react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AgriShell } from '@/layouts/AgriShell';
import {
    areaToSqM,
    DEFAULT_BIGHA_SQ_FT,
    sqMToAcres,
    sqMToBigha,
    type Farmer,
    type FarmerGroup,
    type SharedProps,
    type Village,
} from '@/types';

interface Props {
    farmers: Farmer[];
    villages: Village[];
    groups: FarmerGroup[];
}

export default function FarmersIndex({ farmers, villages, groups }: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>(user?.preferred_lang === 'en' ? 'en' : 'hi');

    const canManageVillages = user?.role === 'manager' || user?.role === 'owner';

    // New farmer form
    const [fName, setFName] = useState('');
    const [fPhone, setFPhone] = useState('');
    const [fVillageId, setFVillageId] = useState<string>(villages[0]?.id ? String(villages[0].id) : '');
    const [fOtherVillage, setFOtherVillage] = useState('');
    const [fGroupId, setFGroupId] = useState<string>('none');

    // New field form
    const [fieldFarmerId, setFieldFarmerId] = useState<string>(farmers[0]?.id ? String(farmers[0].id) : '');
    const [fieldName, setFieldName] = useState('');
    const [fieldCrop, setFieldCrop] = useState('Soybean');
    const [areaValue, setAreaValue] = useState('12');
    const [areaUnit, setAreaUnit] = useState('bigha');
    const [lat, setLat] = useState<string>('');
    const [lng, setLng] = useState<string>('');
    const [pinSource, setPinSource] = useState<string>('manual');
    const [geoStatus, setGeoStatus] = useState<string | null>(null);

    // Village edit state
    const [editingVillageId, setEditingVillageId] = useState<number | null>(null);
    const [vBighaSqFt, setVBighaSqFt] = useState<string>('12000');
    const [vTravelMin, setVTravelMin] = useState<string>('25');
    const [vReason, setVReason] = useState<string>('');

    const selectedFieldFarmer = useMemo(
        () => farmers.find((f) => String(f.id) === fieldFarmerId) ?? null,
        [farmers, fieldFarmerId],
    );

    const activeBighaSqFt = selectedFieldFarmer?.village?.bigha_sq_ft ?? DEFAULT_BIGHA_SQ_FT;

    const convertedPreview = useMemo(() => {
        const val = Number.parseFloat(areaValue);
        if (!Number.isFinite(val) || val <= 0) return null;
        const sqM = areaToSqM(val, areaUnit, activeBighaSqFt);
        return {
            sqM,
            acres: sqMToAcres(sqM),
            bigha: sqMToBigha(sqM, activeBighaSqFt),
        };
    }, [areaValue, areaUnit, activeBighaSqFt]);

    const handleAddFarmer = (e: FormEvent) => {
        e.preventDefault();
        router.post(
            '/farmers',
            {
                name: fName,
                phone: fPhone,
                village_id: fVillageId && fVillageId !== 'other' ? Number(fVillageId) : null,
                other_village_name: fVillageId === 'other' ? fOtherVillage : null,
                group_id: fGroupId !== 'none' ? Number(fGroupId) : null,
            },
            {
                onSuccess: () => {
                    setFName('');
                    setFPhone('');
                    setFOtherVillage('');
                },
            },
        );
    };

    const handleCaptureGps = () => {
        if (!('geolocation' in navigator)) {
            setGeoStatus('Geolocation is not available in this browser.');
            return;
        }
        setGeoStatus(lang === 'hi' ? 'GPS लोकेशन ली जा रही है...' : 'Capturing GPS location...');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setLat(pos.coords.latitude.toFixed(6));
                setLng(pos.coords.longitude.toFixed(6));
                setPinSource('farmer_gps');
                setGeoStatus(
                    lang === 'hi'
                        ? `खेत की लोकेशन दर्ज हुई (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`
                        : `Field pin captured (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`,
                );
            },
            () => {
                setGeoStatus(
                    lang === 'hi'
                        ? 'लोकेशन नहीं मिल सकी — कृपया नीचे हाथ से भरें।'
                        : 'Permission declined — enter coordinates manually or leave blank.',
                );
            },
        );
    };

    const handleAddField = (e: FormEvent) => {
        e.preventDefault();
        if (!fieldFarmerId) return;
        router.post(
            '/fields',
            {
                farmer_id: Number(fieldFarmerId),
                name: fieldName,
                crop: fieldCrop || null,
                area_value: Number.parseFloat(areaValue),
                area_unit: areaUnit,
                lat: lat ? Number.parseFloat(lat) : null,
                lng: lng ? Number.parseFloat(lng) : null,
                pin_source: lat && lng ? pinSource : null,
            },
            {
                onSuccess: () => {
                    setFieldName('');
                    setLat('');
                    setLng('');
                    setGeoStatus(null);
                },
            },
        );
    };

    const startEditVillage = (v: Village) => {
        setEditingVillageId(v.id);
        setVBighaSqFt(String(v.bigha_sq_ft));
        setVTravelMin(String(v.travel_minutes));
        setVReason('');
    };

    const handleSaveVillage = (v: Village) => {
        if (!vReason.trim()) return;
        router.patch(
            `/villages/${v.id}`,
            {
                bigha_sq_ft: Number(vBighaSqFt),
                travel_minutes: Number(vTravelMin),
                is_verified: true,
                reason: vReason,
            },
            {
                onSuccess: () => setEditingVillageId(null),
            },
        );
    };

    return (
        <AgriShell
            title={lang === 'hi' ? 'किसान, खेत और गाँव' : 'Farmers, Fields & Villages'}
            subtitle={
                lang === 'hi'
                    ? 'बीघा, एकड़ या हेक्टेयर में खेत का क्षेत्रफल और GPS लोकेशन सहेजें'
                    : 'Multi-unit land conversion (bigha, acre, hectare, sq km) with GPS field pins'
            }
            lang={lang}
            onLangChange={setLang}
        >
            <Tabs defaultValue="fields" className="space-y-6">
                <TabsList>
                    <TabsTrigger value="fields">{lang === 'hi' ? 'खेत व किसान' : 'Farmers & Fields'}</TabsTrigger>
                    {canManageVillages && (
                        <TabsTrigger value="villages">
                            {lang === 'hi' ? 'गाँव व बीघा सेटिंग' : 'Villages & Bigha Rules'}
                        </TabsTrigger>
                    )}
                </TabsList>

                <TabsContent value="fields" className="space-y-8">
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                        {/* Add Field with Live Multi-Unit Conversion + GPS Pin */}
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-base">
                                    <MapPin className="size-4 text-[#2F6B54]" />
                                    <span>{lang === 'hi' ? 'नया खेत जोड़ें (इकाई रूपांतरण सहित)' : 'Add Saved Field'}</span>
                                </CardTitle>
                                <CardDescription>
                                    {lang === 'hi'
                                        ? 'किसान किसी भी इकाई में क्षेत्रफल बोलें — सिस्टम वर्ग मीटर, बीघा और एकड़ दोनों में सहेजता है।'
                                        : 'Enter in bigha, acre, hectare, or sq km — stored in sq m with village bigha snapshot.'}
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <form onSubmit={handleAddField} className="space-y-4">
                                    <div className="space-y-1.5">
                                        <Label>{lang === 'hi' ? 'किसान' : 'Farmer'}</Label>
                                        <Select value={fieldFarmerId} onValueChange={(v) => v && setFieldFarmerId(v)}>
                                            <SelectTrigger className="w-full">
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

                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="new-field-name">
                                                {lang === 'hi' ? 'खेत का नाम' : 'Field Name'}
                                            </Label>
                                            <Input
                                                id="new-field-name"
                                                value={fieldName}
                                                onChange={(e) => setFieldName(e.target.value)}
                                                placeholder={lang === 'hi' ? 'नहर वाला खेत' : 'Canal Field'}
                                                required
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="new-field-crop">{lang === 'hi' ? 'फसल' : 'Crop'}</Label>
                                            <Input
                                                id="new-field-crop"
                                                value={fieldCrop}
                                                onChange={(e) => setFieldCrop(e.target.value)}
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="new-field-area">{lang === 'hi' ? 'क्षेत्रफल' : 'Area'}</Label>
                                            <Input
                                                id="new-field-area"
                                                type="number"
                                                step="0.01"
                                                value={areaValue}
                                                onChange={(e) => setAreaValue(e.target.value)}
                                                required
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label>{lang === 'hi' ? 'इकाई' : 'Unit'}</Label>
                                            <Select value={areaUnit} onValueChange={(v) => v && setAreaUnit(v)}>
                                                <SelectTrigger className="w-full">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="bigha">Bigha / बीघा</SelectItem>
                                                    <SelectItem value="acre">Acre / एकड़</SelectItem>
                                                    <SelectItem value="hectare">Hectare / हेक्टेयर</SelectItem>
                                                    <SelectItem value="sq_km">Sq km</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>

                                    {convertedPreview && (
                                        <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs tabular-nums text-muted-foreground">
                                            {convertedPreview.bigha.toFixed(2)} bigha ·{' '}
                                            <strong className="text-foreground">
                                                {convertedPreview.acres.toFixed(2)} acres
                                            </strong>{' '}
                                            · {Math.round(convertedPreview.sqM).toLocaleString()} m² (1 bigha ={' '}
                                            {activeBighaSqFt.toLocaleString()} sq ft)
                                        </div>
                                    )}

                                    <div className="space-y-2">
                                        <Button type="button" variant="outline" size="sm" onClick={handleCaptureGps}>
                                            <LocateFixed className="size-4 text-[#2F6B54]" />
                                            <span>
                                                {lang === 'hi'
                                                    ? 'क्या आप अभी खेत में खड़े हैं? (1-टैप GPS पिन)'
                                                    : 'Standing in your field now? Pin GPS'}
                                            </span>
                                        </Button>
                                        {geoStatus && <p className="text-xs text-muted-foreground">{geoStatus}</p>}

                                        <div className="grid grid-cols-2 gap-3">
                                            <Input
                                                placeholder="Latitude (e.g. 22.8205)"
                                                value={lat}
                                                onChange={(e) => setLat(e.target.value)}
                                            />
                                            <Input
                                                placeholder="Longitude (e.g. 75.8452)"
                                                value={lng}
                                                onChange={(e) => setLng(e.target.value)}
                                            />
                                        </div>
                                    </div>

                                    <Button
                                        type="submit"
                                        className="min-h-12 w-full bg-[#D9AE35] text-base font-bold text-[#16393F] hover:bg-[#c99e28]"
                                    >
                                        <Plus className="size-4" />
                                        <span>{lang === 'hi' ? 'खेत सहेजें' : 'Save Field'}</span>
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>

                        {/* Register New Farmer (staff / sarpanch) */}
                        {user?.role !== 'farmer' && (
                            <Card>
                                <CardHeader>
                                    <CardTitle className="text-base">
                                        {lang === 'hi' ? 'नया किसान पंजीकृत करें' : 'Register Farmer'}
                                    </CardTitle>
                                    <CardDescription>
                                        {lang === 'hi'
                                            ? 'सूची में न होने पर "अन्य गाँव" चुनें — बुकिंग कभी नहीं रुकेगी।'
                                            : 'Select "Other" for unlisted villages — booking is never blocked.'}
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <form onSubmit={handleAddFarmer} className="space-y-4">
                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="f-name">{lang === 'hi' ? 'नाम' : 'Farmer Name'}</Label>
                                                <Input
                                                    id="f-name"
                                                    value={fName}
                                                    onChange={(e) => setFName(e.target.value)}
                                                    required
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="f-phone">{lang === 'hi' ? 'मोबाइल' : 'Phone'}</Label>
                                                <Input
                                                    id="f-phone"
                                                    value={fPhone}
                                                    onChange={(e) => setFPhone(e.target.value)}
                                                    placeholder="98260xxxxx"
                                                    required
                                                />
                                            </div>
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label>{lang === 'hi' ? 'गाँव' : 'Village'}</Label>
                                            <Select value={fVillageId} onValueChange={(v) => v && setFVillageId(v)}>
                                                <SelectTrigger className="w-full">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {villages.map((v) => (
                                                        <SelectItem key={v.id} value={String(v.id)}>
                                                            {v.name_hi ? `${v.name_hi} (${v.name})` : v.name}
                                                        </SelectItem>
                                                    ))}
                                                    <SelectItem value="other">Other (Unlisted Village)</SelectItem>
                                                </SelectContent>
                                            </Select>
                                            {fVillageId === 'other' && (
                                                <Input
                                                    value={fOtherVillage}
                                                    onChange={(e) => setFOtherVillage(e.target.value)}
                                                    placeholder="Enter village name"
                                                    required
                                                />
                                            )}
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label>
                                                {lang === 'hi' ? 'किसान समूह (वैकल्पिक)' : 'Farmer Group (Optional)'}
                                            </Label>
                                            <Select value={fGroupId} onValueChange={(v) => v && setFGroupId(v)}>
                                                <SelectTrigger className="w-full">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="none">No group</SelectItem>
                                                    {groups.map((g) => (
                                                        <SelectItem key={g.id} value={String(g.id)}>
                                                            {g.name} ({g.discount_percent}% off)
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        <Button type="submit" variant="secondary" className="w-full">
                                            <Plus className="size-4" />
                                            <span>{lang === 'hi' ? 'किसान जोड़ें' : 'Add Farmer'}</span>
                                        </Button>
                                    </form>
                                </CardContent>
                            </Card>
                        )}
                    </div>

                    {/* Full-width Farmers & Saved Fields Table */}
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base">
                                {lang === 'hi' ? 'पंजीकृत किसान व सहेजे गए खेत' : 'Farmers & Saved Fields Directory'}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="p-0">
                            <Table className="w-full table-fixed">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[22%] pl-6">Farmer</TableHead>
                                        <TableHead className="w-[18%]">Village</TableHead>
                                        <TableHead className="w-[40%]">Saved Fields (Bigha & Acres)</TableHead>
                                        <TableHead className="w-[20%] pr-6">Group</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {farmers.map((f) => (
                                        <TableRow key={f.id}>
                                            <TableCell className="pl-6 align-top">
                                                <div className="font-medium">{f.name}</div>
                                                <div className="text-xs font-mono text-muted-foreground">{f.phone}</div>
                                            </TableCell>
                                            <TableCell className="align-top text-sm">
                                                <div>{f.village?.name ?? f.custom_village_name ?? '—'}</div>
                                                {f.village && !f.village.is_verified && (
                                                    <div className="text-xs text-[#A8432F] font-semibold">
                                                        Pending verification
                                                    </div>
                                                )}
                                            </TableCell>
                                            <TableCell className="align-top">
                                                {f.fields && f.fields.length > 0 ? (
                                                    <div className="space-y-1.5">
                                                        {f.fields.map((fld) => (
                                                            <div key={fld.id} className="text-xs">
                                                                <span className="font-medium text-foreground">
                                                                    {fld.name}
                                                                </span>
                                                                <span className="text-muted-foreground tabular-nums">
                                                                    {' '}
                                                                    —{' '}
                                                                    {sqMToBigha(
                                                                        fld.area_sq_m,
                                                                        fld.bigha_sq_ft_used,
                                                                    ).toFixed(1)}{' '}
                                                                    bigha ({sqMToAcres(fld.area_sq_m).toFixed(2)} ac)
                                                                </span>
                                                                {fld.lat && fld.lng && (
                                                                    <span className="ml-2 font-mono text-[11px] text-[#2F6B54]">
                                                                        [{fld.lat.toFixed(3)}, {fld.lng.toFixed(3)}]
                                                                    </span>
                                                                )}
                                                            </div>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <span className="text-xs text-muted-foreground">No fields yet</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="pr-6 align-top text-xs text-muted-foreground">
                                                {f.group
                                                    ? `${f.group.name} (${f.group.discount_percent}% off)`
                                                    : 'Individual'}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>

                {canManageVillages && (
                    <TabsContent value="villages">
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-base">
                                    <ShieldCheck className="size-4 text-[#2F6B54]" />
                                    <span>Villages, Bigha Conversion & Verification</span>
                                </CardTitle>
                                <CardDescription>
                                    Default 1 bigha = 12,000 sq ft (0.275 ac). Changing a village’s bigha size applies
                                    only to new fields; past fields keep their snapshot.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="p-0">
                                <Table className="w-full table-fixed">
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-[24%] pl-6">Village</TableHead>
                                            <TableHead className="w-[14%]">Status</TableHead>
                                            <TableHead className="w-[16%]">1 Bigha (sq ft)</TableHead>
                                            <TableHead className="w-[14%]">Travel</TableHead>
                                            <TableHead className="w-[32%] pr-6">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {villages.map((v) => (
                                            <TableRow key={v.id}>
                                                <TableCell className="pl-6">
                                                    <div className="font-medium">{v.name}</div>
                                                    {v.name_hi && (
                                                        <div className="text-xs text-muted-foreground">{v.name_hi}</div>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-xs">
                                                    {v.is_verified ? (
                                                        <span className="text-[#2F6B54]">Verified</span>
                                                    ) : (
                                                        <span className="text-[#A8432F] font-semibold">Unverified</span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="tabular-nums text-sm">
                                                    {v.bigha_sq_ft.toLocaleString()} sq ft
                                                </TableCell>
                                                <TableCell className="tabular-nums text-sm">
                                                    {v.travel_minutes} min
                                                </TableCell>
                                                <TableCell className="pr-6">
                                                    {editingVillageId === v.id ? (
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <Input
                                                                type="number"
                                                                value={vBighaSqFt}
                                                                onChange={(e) => setVBighaSqFt(e.target.value)}
                                                                className="h-8 w-24"
                                                                aria-label="Bigha sq ft"
                                                            />
                                                            <Input
                                                                type="number"
                                                                value={vTravelMin}
                                                                onChange={(e) => setVTravelMin(e.target.value)}
                                                                className="h-8 w-20"
                                                                aria-label="Travel minutes"
                                                            />
                                                            <Input
                                                                placeholder="Audit reason (required)"
                                                                value={vReason}
                                                                onChange={(e) => setVReason(e.target.value)}
                                                                className="h-8 w-44"
                                                            />
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                disabled={!vReason.trim()}
                                                                onClick={() => handleSaveVillage(v)}
                                                            >
                                                                Save
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="sm"
                                                                onClick={() => setEditingVillageId(null)}
                                                            >
                                                                Cancel
                                                            </Button>
                                                        </div>
                                                    ) : (
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => startEditVillage(v)}
                                                        >
                                                            {v.is_verified ? 'Edit Rules' : 'Verify & Configure'}
                                                        </Button>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                )}
            </Tabs>
        </AgriShell>
    );
}
