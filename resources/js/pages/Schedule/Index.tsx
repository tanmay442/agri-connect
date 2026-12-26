import { router, usePage } from '@inertiajs/react';
import { AlertTriangle, ArrowUpCircle, CalendarClock, CheckCircle2, ShieldAlert, Wrench, XCircle } from 'lucide-react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { DateTimePicker } from '@/components/DatePicker';
import { EmptyState } from '@/components/EmptyState';
import { StatusMark, statusTone } from '@/components/StatusMark';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useSection } from '@/hooks/use-section';
import { AgriShell } from '@/layouts/AgriShell';
import {
    formatInr,
    getCsrfToken,
    unitLabel,
    type Assignment,
    type AuditLog,
    type JumpRequest,
    type Machine,
    type Operator,
    type RentalService,
    type ScoredBookingRow,
    type SharedProps,
} from '@/types';

interface Props {
    queue: ScoredBookingRow[];
    assignments: Assignment[];
    machines: Machine[];
    operators: Operator[];
    services: RentalService[];
    audit_logs: AuditLog[];
    jump_requests: JumpRequest[];
}

const SECTIONS = ['queue', 'assignments', 'jumps', 'rates', 'audit'] as const;
type Section = (typeof SECTIONS)[number];

const SECTION_COPY: Record<Section, { hi: [string, string]; en: [string, string] }> = {
    queue: {
        hi: ['निष्पक्ष कतार', 'अंकों के क्रम से प्रतीक्षा बुकिंग और पक्के स्लॉट।'],
        en: ['Fair queue', 'Waiting bookings ranked by priority score.'],
    },
    assignments: {
        hi: ['तय स्लॉट', 'हर मशीन और ऑपरेटर का बुक समय।'],
        en: ['Scheduled slots', 'Locked machine and operator time windows.'],
    },
    jumps: {
        hi: ['प्राथमिकता अनुरोध', 'प्रबंधक अनुरोध भेजें, मालिक मंज़ूर करें।'],
        en: ['Jump requests', 'Manager priority requests awaiting Owner decision.'],
    },
    rates: {
        hi: ['सेवा दरें', 'मालिक कारण सहित दर बदल सकते हैं।'],
        en: ['Service rates', 'Owner-editable rates logged with a reason.'],
    },
    audit: {
        hi: ['ऑडिट लॉग', 'हर बदलाव का स्थायी रिकॉर्ड।'],
        en: ['Audit log', 'Permanent record of overrides, rate, and schedule changes.'],
    },
};

const SCORE_FORMULA =
    '+1/day waiting (max 10) · +8 window <=2d (+5 if 3-5d) · +4 after 100mm rain · +6 manager-confirmed crop at risk · +3 per push-back';

const STAY_ON_SECTION = { preserveUrl: true, preserveScroll: true } as const;

function defaultStart(): string {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}T08:00`;
}

function defaultEnd(): string {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}T11:00`;
}

function jumpStatusLabel(status: string, lang: 'hi' | 'en'): string {
    if (status === 'approved') return lang === 'hi' ? 'मंज़ूर' : 'Approved';
    if (status === 'rejected') return lang === 'hi' ? 'अस्वीकार' : 'Rejected';
    return lang === 'hi' ? 'मालिक के निर्णय का इंतज़ार' : 'Awaiting owner';
}

export default function ScheduleIndex({
    queue,
    assignments,
    machines,
    operators,
    services,
    audit_logs,
    jump_requests,
}: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>('en');
    const section = useSection(SECTIONS, 'queue');

    const isOwner = user?.role === 'owner';
    const canSchedule = user?.role === 'manager' || user?.role === 'owner';

    // Atomic assignment state
    const [bookingId, setBookingId] = useState<string>(queue[0]?.booking.id ? String(queue[0].booking.id) : '');
    const [machineId, setMachineId] = useState<string>(machines[0]?.id ? String(machines[0].id) : '');
    const [operatorId, setOperatorId] = useState<string>(operators[0]?.id ? String(operators[0].id) : 'none');
    const [startsAt, setStartsAt] = useState<string>(defaultStart());
    const [endsAt, setEndsAt] = useState<string>(defaultEnd());
    const [travelMinutes, setTravelMinutes] = useState<string>('20');
    const [ownerOverride, setOwnerOverride] = useState(false);
    const [overrideReason, setOverrideReason] = useState('');
    const [assignError, setAssignError] = useState<string | null>(null);
    const [assignSuccess, setAssignSuccess] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    // Rate editor state (Owner)
    const [editingRateId, setEditingRateId] = useState<number | null>(null);
    const [rateRupees, setRateRupees] = useState('');
    const [rateReason, setRateReason] = useState('');

    // Manual queue score override state
    const [overrideBookingId, setOverrideBookingId] = useState<number | null>(null);
    const [manualScore, setManualScore] = useState('');
    const [confirmRisk, setConfirmRisk] = useState(false);
    const [scoreReason, setScoreReason] = useState('');

    // Manager jump request + Owner decision state
    const [jumpBookingId, setJumpBookingId] = useState<string>(queue[0]?.booking.id ? String(queue[0].booking.id) : '');
    const [jumpScore, setJumpScore] = useState<string>(
        queue[0] ? String(Math.min(100, queue[0].breakdown.effective_score + 10)) : '',
    );
    const [jumpReason, setJumpReason] = useState('');
    const [jumpSubmitting, setJumpSubmitting] = useState(false);
    const [decisionNotes, setDecisionNotes] = useState<Record<number, string>>({});
    const [decidingId, setDecidingId] = useState<number | null>(null);

    const jumpRow = queue.find(({ booking }) => String(booking.id) === jumpBookingId) ?? null;

    const handleAssign = async (e: FormEvent) => {
        e.preventDefault();
        if (!bookingId || !machineId) return;
        setAssignError(null);
        setAssignSuccess(null);
        setBusy(true);
        try {
            const res = await fetch('/schedule/assign', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': getCsrfToken(),
                    Accept: 'application/json',
                },
                body: JSON.stringify({
                    booking_id: Number(bookingId),
                    machine_id: Number(machineId),
                    operator_id: operatorId !== 'none' ? Number(operatorId) : null,
                    starts_at: `${startsAt}:00Z`,
                    ends_at: `${endsAt}:00Z`,
                    travel_minutes: Number(travelMinutes) || 20,
                    owner_override: isOwner ? ownerOverride : false,
                    override_reason: ownerOverride ? overrideReason.trim() || null : null,
                }),
            });
            const data = (await res.json()) as { ok?: boolean; error?: string };
            if (!res.ok) {
                setAssignError(data.error ?? 'Could not assign slot.');
                return;
            }
            setAssignSuccess('Slot assigned and locked successfully.');
            setOwnerOverride(false);
            setOverrideReason('');
            router.reload({ only: ['queue', 'assignments', 'audit_logs'] });
        } catch {
            setAssignError('Network error while assigning slot.');
        } finally {
            setBusy(false);
        }
    };

    const handleOverrideScore = (id: number) => {
        if (!scoreReason.trim()) return;
        router.post(
            `/bookings/${id}/override`,
            {
                manual_score_override: isOwner && manualScore ? Number(manualScore) : null,
                crop_at_risk_confirmed: confirmRisk,
                reason: scoreReason,
            },
            {
                ...STAY_ON_SECTION,
                onSuccess: () => {
                    setOverrideBookingId(null);
                    setScoreReason('');
                    setManualScore('');
                },
            },
        );
    };

    const handleUpdateRate = (svc: RentalService) => {
        if (!rateReason.trim()) return;
        const paise = Math.round(Number.parseFloat(rateRupees) * 100);
        if (!Number.isFinite(paise) || paise <= 0) return;
        router.patch(
            `/services/${svc.id}/rate`,
            {
                rate_paise: paise,
                reason: rateReason,
            },
            {
                ...STAY_ON_SECTION,
                onSuccess: () => {
                    setEditingRateId(null);
                    setRateReason('');
                },
            },
        );
    };

    const handleJumpBookingChange = (value: string | null) => {
        if (!value) return;
        setJumpBookingId(value);
        const row = queue.find(({ booking }) => String(booking.id) === value);
        if (row) setJumpScore(String(Math.min(100, row.breakdown.effective_score + 10)));
    };

    const handleRequestJump = (e: FormEvent) => {
        e.preventDefault();
        if (!jumpBookingId || !jumpReason.trim() || jumpScore === '') return;
        setJumpSubmitting(true);
        router.post(
            '/schedule/jump-requests',
            {
                booking_id: Number(jumpBookingId),
                requested_score: Number(jumpScore),
                reason: jumpReason.trim(),
            },
            {
                ...STAY_ON_SECTION,
                onSuccess: () => setJumpReason(''),
                onFinish: () => setJumpSubmitting(false),
            },
        );
    };

    const handleDecideJump = (id: number, decision: 'approved' | 'rejected') => {
        setDecidingId(id);
        router.post(
            `/schedule/jump-requests/${id}/decide`,
            {
                decision,
                decision_note: decisionNotes[id]?.trim() || null,
            },
            {
                ...STAY_ON_SECTION,
                onFinish: () => setDecidingId(null),
            },
        );
    };

    const [title, subtitle] = SECTION_COPY[section][lang];
    const pendingJumps = jump_requests.filter((j) => j.status === 'pending').length;

    return (
        <AgriShell title={title} subtitle={subtitle} lang={lang} onLangChange={setLang}>
            {section === 'queue' && (
                <div className="flex flex-col gap-6">
                    {canSchedule && (
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg">
                                    <CalendarClock className="size-5 text-leaf" />
                                    <span>Assign machine & operator</span>
                                </CardTitle>
                                <CardDescription className="text-base">
                                    Locks the machine slot so overlapping bookings are blocked.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                {assignError && (
                                    <Alert className="mb-4 border-0 bg-cherry text-white">
                                        <AlertTriangle />
                                        <AlertTitle>Assignment blocked</AlertTitle>
                                        <AlertDescription className="text-white">{assignError}</AlertDescription>
                                    </Alert>
                                )}
                                {assignSuccess && (
                                    <Alert className="mb-4 border-0 bg-leaf text-white">
                                        <CheckCircle2 />
                                        <AlertDescription className="text-white">{assignSuccess}</AlertDescription>
                                    </Alert>
                                )}

                                <form onSubmit={handleAssign} className="flex flex-col gap-5">
                                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                                        <div className="flex flex-col gap-1.5">
                                            <Label>Booking</Label>
                                            <Select value={bookingId} onValueChange={(v) => v && setBookingId(v)}>
                                                <SelectTrigger className="min-h-12 w-full text-base">
                                                    <SelectValue placeholder="Choose waiting booking" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {queue.map(({ booking }) => (
                                                        <SelectItem key={booking.id} value={String(booking.id)}>
                                                            {booking.booking_code} — {booking.farmer?.name} (
                                                            {booking.priority_score} pts)
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <Label>Machine</Label>
                                            <Select value={machineId} onValueChange={(v) => v && setMachineId(v)}>
                                                <SelectTrigger className="min-h-12 w-full text-base">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {machines.map((m) => (
                                                        <SelectItem key={m.id} value={String(m.id)}>
                                                            {m.code} — {m.name}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <Label>Operator</Label>
                                            <Select value={operatorId} onValueChange={(v) => v && setOperatorId(v)}>
                                                <SelectTrigger className="min-h-12 w-full text-base">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="none">
                                                        Unassigned (self-pickup / small tool)
                                                    </SelectItem>
                                                    {operators.map((op) => (
                                                        <SelectItem key={op.id} value={String(op.id)}>
                                                            {op.name} {op.on_leave ? '(On leave)' : ''}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                                        <div className="flex flex-col gap-1.5">
                                            <Label>Starts at</Label>
                                            <DateTimePicker value={startsAt} onChange={setStartsAt} />
                                        </div>
                                        <div className="flex flex-col gap-1.5">
                                            <Label>Ends at</Label>
                                            <DateTimePicker value={endsAt} onChange={setEndsAt} />
                                        </div>
                                        <div className="flex flex-col gap-1.5">
                                            <Label htmlFor="travel-min">Travel buffer (min)</Label>
                                            <Input
                                                id="travel-min"
                                                type="number"
                                                min={0}
                                                max={180}
                                                value={travelMinutes}
                                                onChange={(e) => setTravelMinutes(e.target.value)}
                                                className="min-h-12 text-base"
                                            />
                                        </div>
                                    </div>

                                    {isOwner && (
                                        <div className="flex flex-col gap-3 rounded-lg border-2 border-cherry bg-background p-4">
                                            <label className="flex cursor-pointer items-center gap-3 text-base">
                                                <Checkbox
                                                    checked={ownerOverride}
                                                    onCheckedChange={(v) => setOwnerOverride(Boolean(v))}
                                                />
                                                <span className="flex items-center gap-1.5 font-semibold text-cherry">
                                                    <ShieldAlert className="size-4 shrink-0" />
                                                    Owner manual override (displaces the conflicting booking and awards
                                                    it +3 priority points)
                                                </span>
                                            </label>
                                            {ownerOverride && (
                                                <Input
                                                    placeholder="Reason for the audit log (e.g. ripe crop emergency verified by owner)"
                                                    value={overrideReason}
                                                    onChange={(e) => setOverrideReason(e.target.value)}
                                                    className="min-h-12 text-base"
                                                    required
                                                />
                                            )}
                                        </div>
                                    )}

                                    <div>
                                        <Button
                                            type="submit"
                                            disabled={busy || !bookingId || !machineId}
                                            className="min-h-12 w-full px-6 text-base font-bold sm:w-auto"
                                        >
                                            {busy ? 'Assigning…' : 'Assign & lock slot'}
                                        </Button>
                                    </div>
                                </form>
                            </CardContent>
                        </Card>
                    )}

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Scored waiting queue ({queue.length})</CardTitle>
                            <CardDescription className="text-base">{SCORE_FORMULA}</CardDescription>
                        </CardHeader>
                        <CardContent className="p-0">
                            <div className="divide-y divide-sage/60 md:hidden">
                                {queue.length === 0 ? (
                                    <EmptyState
                                        title="Queue is clear"
                                        description="Every waiting booking has a slot."
                                    />
                                ) : (
                                    queue.map(({ booking, breakdown }) => (
                                        <div key={booking.id} className="space-y-3 p-4 text-base">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="font-mono text-base font-bold text-foreground">
                                                        {booking.booking_code}
                                                    </div>
                                                    <div className="text-base text-muted-foreground">
                                                        {booking.preferred_date}
                                                    </div>
                                                </div>
                                                <div className="shrink-0 text-right">
                                                    <div className="text-xl font-bold tabular-nums text-leaf">
                                                        {breakdown.effective_score} pts
                                                    </div>
                                                    {breakdown.manual_override != null && (
                                                        <StatusMark
                                                            tone="pending"
                                                            icon={ShieldAlert}
                                                            className="mt-0.5 text-sm"
                                                        >
                                                            Owner override
                                                        </StatusMark>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="space-y-1">
                                                <div className="font-semibold text-foreground">
                                                    {booking.farmer?.name ?? 'Farmer'}
                                                </div>
                                                <div className="text-base text-muted-foreground">
                                                    {booking.field?.name ?? 'No field'} · {booking.crop ?? '—'}
                                                </div>
                                                <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1">
                                                    <span className="font-medium text-foreground">
                                                        {booking.service?.name_en ?? 'Service'}
                                                    </span>
                                                    <span className="font-semibold tabular-nums text-leaf">
                                                        {formatInr(booking.quoted_rate_paise)}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="rounded-md bg-background px-3 py-2 text-sm text-muted-foreground tabular-nums">
                                                Wait +{breakdown.wait_points} · Window +{breakdown.window_points} · Rain
                                                +{breakdown.rain_points} · Risk +{breakdown.crop_risk_points} · Push +
                                                {breakdown.pushed_back_points}
                                            </div>

                                            {overrideBookingId === booking.id ? (
                                                <div className="flex flex-col gap-3 rounded-lg border border-sage bg-background p-3">
                                                    {isOwner && (
                                                        <Input
                                                            type="number"
                                                            placeholder="Manual score"
                                                            value={manualScore}
                                                            onChange={(e) => setManualScore(e.target.value)}
                                                            className="min-h-12 bg-white text-base"
                                                        />
                                                    )}
                                                    <label className="flex min-h-12 cursor-pointer items-center gap-3 text-base">
                                                        <Checkbox
                                                            checked={confirmRisk}
                                                            onCheckedChange={(v) => setConfirmRisk(Boolean(v))}
                                                        />
                                                        <span>Confirm crop at risk (+6)</span>
                                                    </label>
                                                    <Input
                                                        placeholder="Reason (required)"
                                                        value={scoreReason}
                                                        onChange={(e) => setScoreReason(e.target.value)}
                                                        className="min-h-12 bg-white text-base"
                                                    />
                                                    <div className="flex flex-col gap-2">
                                                        <Button
                                                            type="button"
                                                            disabled={!scoreReason.trim()}
                                                            onClick={() => handleOverrideScore(booking.id)}
                                                            className="min-h-12 w-full text-base font-bold"
                                                        >
                                                            Save
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            onClick={() => setOverrideBookingId(null)}
                                                            className="min-h-12 w-full bg-white text-base"
                                                        >
                                                            Cancel
                                                        </Button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() => {
                                                        setOverrideBookingId(booking.id);
                                                        setConfirmRisk(booking.crop_at_risk_confirmed);
                                                        setManualScore(
                                                            booking.manual_score_override !== null
                                                                ? String(booking.manual_score_override)
                                                                : '',
                                                        );
                                                    }}
                                                    className="min-h-12 w-full bg-white text-base font-semibold"
                                                >
                                                    Adjust / verify
                                                </Button>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>

                            <div className="hidden md:block">
                                <Table className="w-full table-fixed text-base">
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-[14%] py-3 pl-6">Code / date</TableHead>
                                            <TableHead className="w-[22%] py-3">Farmer & field</TableHead>
                                            <TableHead className="w-[18%] py-3">Service</TableHead>
                                            <TableHead className="w-[26%] py-3">Score breakdown</TableHead>
                                            <TableHead className="w-[20%] py-3 pr-6">Adjust</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {queue.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={5} className="p-0 first:pl-0 last:pr-0">
                                                    <EmptyState
                                                        title="Queue is clear"
                                                        description="Every waiting booking has a slot."
                                                    />
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            queue.map(({ booking, breakdown }) => (
                                                <TableRow key={booking.id}>
                                                    <TableCell className="py-4 pl-6 align-top whitespace-normal">
                                                        <div className="font-mono text-sm font-medium">
                                                            {booking.booking_code}
                                                        </div>
                                                        <div className="text-sm text-muted-foreground">
                                                            {booking.preferred_date}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="py-4 align-top whitespace-normal">
                                                        <div className="font-medium">
                                                            {booking.farmer?.name ?? 'Farmer'}
                                                        </div>
                                                        <div className="text-sm text-muted-foreground">
                                                            {booking.field?.name ?? 'No field'}, {booking.crop ?? '—'}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="py-4 align-top whitespace-normal">
                                                        <div>{booking.service?.name_en ?? 'Service'}</div>
                                                        <div className="text-sm text-muted-foreground tabular-nums">
                                                            {formatInr(booking.quoted_rate_paise)}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="py-4 align-top whitespace-normal">
                                                        <div className="text-lg font-semibold tabular-nums text-leaf">
                                                            {breakdown.effective_score} pts
                                                        </div>
                                                        <div className="mt-0.5 text-sm text-muted-foreground tabular-nums">
                                                            Wait +{breakdown.wait_points}, window +
                                                            {breakdown.window_points}, rain +{breakdown.rain_points},
                                                            risk +{breakdown.crop_risk_points}, push +
                                                            {breakdown.pushed_back_points}
                                                        </div>
                                                        {breakdown.manual_override != null && (
                                                            <StatusMark
                                                                tone="pending"
                                                                icon={ShieldAlert}
                                                                className="mt-1 text-sm"
                                                            >
                                                                Owner override
                                                            </StatusMark>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="py-4 pr-6 align-top whitespace-normal">
                                                        {overrideBookingId === booking.id ? (
                                                            <div className="flex flex-col gap-2">
                                                                {isOwner && (
                                                                    <Input
                                                                        type="number"
                                                                        placeholder="Manual score"
                                                                        value={manualScore}
                                                                        onChange={(e) => setManualScore(e.target.value)}
                                                                    />
                                                                )}
                                                                <label className="flex items-center gap-2 text-sm">
                                                                    <Checkbox
                                                                        checked={confirmRisk}
                                                                        onCheckedChange={(v) =>
                                                                            setConfirmRisk(Boolean(v))
                                                                        }
                                                                    />
                                                                    <span>Confirm crop at risk (+6)</span>
                                                                </label>
                                                                <Input
                                                                    placeholder="Reason (required)"
                                                                    value={scoreReason}
                                                                    onChange={(e) => setScoreReason(e.target.value)}
                                                                />
                                                                <div className="flex gap-2">
                                                                    <Button
                                                                        type="button"
                                                                        disabled={!scoreReason.trim()}
                                                                        onClick={() => handleOverrideScore(booking.id)}
                                                                    >
                                                                        Save
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        onClick={() => setOverrideBookingId(null)}
                                                                    >
                                                                        Cancel
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                onClick={() => {
                                                                    setOverrideBookingId(booking.id);
                                                                    setConfirmRisk(booking.crop_at_risk_confirmed);
                                                                    setManualScore(
                                                                        booking.manual_score_override !== null
                                                                            ? String(booking.manual_score_override)
                                                                            : '',
                                                                    );
                                                                }}
                                                            >
                                                                Adjust / verify
                                                            </Button>
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            )}

            {section === 'assignments' && (
                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg">
                            Locked machine & operator slots ({assignments.length})
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="divide-y divide-sage/60 md:hidden">
                            {assignments.length === 0 ? (
                                <EmptyState
                                    title="No slots yet"
                                    description="Assign a booking from the fair queue to lock a machine."
                                />
                            ) : (
                                assignments.map((a) => (
                                    <div key={a.id} className="space-y-2 p-4 text-base">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0 font-semibold text-foreground">
                                                {a.machine?.code} — {a.machine?.name}
                                            </div>
                                            <StatusMark tone={statusTone(a.status)} className="shrink-0">
                                                {a.status}
                                            </StatusMark>
                                        </div>
                                        <div className="text-base text-muted-foreground">
                                            {a.operator?.name ?? 'Self / unassigned'}
                                        </div>
                                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-base tabular-nums text-foreground">
                                            <span>
                                                {a.starts_at.slice(0, 16).replace('T', ' ')} to{' '}
                                                {a.ends_at.slice(11, 16)}
                                            </span>
                                            <span className="font-semibold">
                                                {a.booking?.booking_code ?? `#${a.booking_id}`}
                                            </span>
                                        </div>
                                        {a.travel_minutes > 0 && (
                                            <div className="text-base font-medium text-muted-foreground tabular-nums">
                                                +{a.travel_minutes} min travel
                                            </div>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>

                        <div className="hidden md:block">
                            <Table className="w-full table-fixed text-base">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[22%] py-3 pl-6">Machine</TableHead>
                                        <TableHead className="w-[20%] py-3">Operator</TableHead>
                                        <TableHead className="w-[24%] py-3">Slot window</TableHead>
                                        <TableHead className="w-[16%] py-3">Booking</TableHead>
                                        <TableHead className="w-[18%] py-3 pr-6">Status</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {assignments.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={5} className="p-0 first:pl-0 last:pr-0">
                                                <EmptyState
                                                    title="No slots yet"
                                                    description="Assign a booking from the fair queue to lock a machine."
                                                />
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        assignments.map((a) => (
                                            <TableRow key={a.id}>
                                                <TableCell className="py-4 pl-6 font-medium whitespace-normal">
                                                    {a.machine?.code} — {a.machine?.name}
                                                </TableCell>
                                                <TableCell className="py-4 whitespace-normal">
                                                    {a.operator?.name ?? 'Self / unassigned'}
                                                </TableCell>
                                                <TableCell className="py-4 font-mono text-base tabular-nums whitespace-normal">
                                                    <div>
                                                        {a.starts_at.slice(0, 16).replace('T', ' ')} to{' '}
                                                        {a.ends_at.slice(11, 16)}
                                                    </div>
                                                    {a.travel_minutes > 0 && (
                                                        <div className="mt-0.5 font-sans text-base font-medium text-muted-foreground tabular-nums">
                                                            +{a.travel_minutes} min travel
                                                        </div>
                                                    )}
                                                </TableCell>
                                                <TableCell className="py-4 font-mono text-sm">
                                                    {a.booking?.booking_code ?? `#${a.booking_id}`}
                                                </TableCell>
                                                <TableCell className="py-4 pr-6">
                                                    <StatusMark tone={statusTone(a.status)}>{a.status}</StatusMark>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            )}

            {section === 'jumps' && (
                <div className="flex flex-col gap-6">
                    {canSchedule && (
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg">
                                    <ArrowUpCircle className="size-5 text-leaf" />
                                    <span>{lang === 'hi' ? 'प्राथमिकता बढ़ाने का अनुरोध' : 'Request a priority jump'}</span>
                                </CardTitle>
                                <CardDescription className="text-base">
                                    {lang === 'hi'
                                        ? 'मालिक की मंज़ूरी पर बुकिंग का अंक तुरंत अपडेट होता है।'
                                        : 'Approved requests update the booking score and write to the audit log.'}
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                {queue.length === 0 ? (
                                    <p className="text-base text-muted-foreground">
                                        {lang === 'hi'
                                            ? 'कतार में कोई बुकिंग इंतज़ार नहीं कर रही।'
                                            : 'No bookings are waiting in the queue.'}
                                    </p>
                                ) : (
                                    <form onSubmit={handleRequestJump}>
                                        <FieldGroup>
                                            <div className="grid grid-cols-1 gap-4 md:grid-cols-[2fr_1fr]">
                                                <Field>
                                                    <FieldLabel>{lang === 'hi' ? 'बुकिंग' : 'Booking'}</FieldLabel>
                                                    <Select
                                                        value={jumpBookingId}
                                                        onValueChange={handleJumpBookingChange}
                                                    >
                                                        <SelectTrigger className="w-full">
                                                            <SelectValue placeholder="Choose waiting booking" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {queue.map(({ booking, breakdown }) => (
                                                                <SelectItem key={booking.id} value={String(booking.id)}>
                                                                    {booking.booking_code} — {booking.farmer?.name} (
                                                                    {breakdown.effective_score} pts)
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                    {jumpRow && (
                                                        <FieldDescription>
                                                            {lang === 'hi' ? 'अभी का अंक' : 'Current score'}:{' '}
                                                            {jumpRow.breakdown.effective_score} pts
                                                        </FieldDescription>
                                                    )}
                                                </Field>
                                                <Field>
                                                    <FieldLabel htmlFor="jump-score">
                                                        {lang === 'hi' ? 'माँगा गया अंक' : 'Requested score'}
                                                    </FieldLabel>
                                                    <Input
                                                        id="jump-score"
                                                        type="number"
                                                        min={0}
                                                        max={100}
                                                        value={jumpScore}
                                                        onChange={(e) => setJumpScore(e.target.value)}
                                                        required
                                                    />
                                                    <FieldDescription>0 – 100</FieldDescription>
                                                </Field>
                                            </div>
                                            <Field>
                                                <FieldLabel htmlFor="jump-reason">
                                                    {lang === 'hi' ? 'कारण' : 'Reason'}
                                                </FieldLabel>
                                                <Textarea
                                                    id="jump-reason"
                                                    rows={3}
                                                    maxLength={300}
                                                    value={jumpReason}
                                                    onChange={(e) => setJumpReason(e.target.value)}
                                                    placeholder="e.g. Hail forecast tomorrow, soybean already lodged on the east plot"
                                                    required
                                                />
                                                <FieldDescription>{jumpReason.length} / 300</FieldDescription>
                                            </Field>
                                            <div>
                                                <Button
                                                    type="submit"
                                                    disabled={jumpSubmitting || !jumpBookingId || !jumpReason.trim()}
                                                    className="min-h-12 px-6 text-base font-bold"
                                                >
                                                    <ArrowUpCircle data-icon="inline-start" />
                                                    {jumpSubmitting
                                                        ? lang === 'hi'
                                                            ? 'भेजा जा रहा है…'
                                                            : 'Sending…'
                                                        : lang === 'hi'
                                                          ? 'मालिक को अनुरोध भेजें'
                                                          : 'Send to owner'}
                                                </Button>
                                            </div>
                                        </FieldGroup>
                                    </form>
                                )}
                            </CardContent>
                        </Card>
                    )}

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">
                                {lang === 'hi' ? 'अनुरोध' : 'Requests'} ({pendingJumps}{' '}
                                {lang === 'hi' ? 'बाकी' : 'pending'})
                            </CardTitle>
                            <CardDescription className="text-base">
                                {isOwner
                                    ? lang === 'hi'
                                        ? 'नोट लिखें (वैकल्पिक) और मंज़ूर या अस्वीकार करें।'
                                        : 'Add an optional note, then approve or reject.'
                                    : lang === 'hi'
                                      ? 'केवल मालिक निर्णय ले सकते हैं।'
                                      : 'Only the Owner can approve or reject.'}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="p-0">
                            <div className="divide-y divide-sage/60 md:hidden">
                                {jump_requests.length === 0 ? (
                                    <EmptyState
                                        title={lang === 'hi' ? 'कोई अनुरोध नहीं' : 'No jump requests'}
                                        description={
                                            lang === 'hi'
                                                ? 'प्रबंधक के अनुरोध यहाँ दिखेंगे।'
                                                : 'Manager requests show up here for the Owner.'
                                        }
                                    />
                                ) : (
                                    jump_requests.map((jr) => (
                                        <div key={jr.id} className="space-y-3 p-4 text-base">
                                            <div className="flex items-start justify-between gap-3">
                                                <div>
                                                    <div className="font-mono font-bold text-foreground">
                                                        {jr.booking?.booking_code ?? `#${jr.booking_id}`}
                                                    </div>
                                                    <div className="text-sm text-muted-foreground">
                                                        {jr.created_at.slice(0, 10)}
                                                    </div>
                                                </div>
                                                <StatusMark tone={statusTone(jr.status)} className="shrink-0">
                                                    {jumpStatusLabel(jr.status, lang)}
                                                </StatusMark>
                                            </div>
                                            <div className="flex items-baseline gap-2 tabular-nums">
                                                <span className="text-muted-foreground">
                                                    {jr.booking?.priority_score ?? '—'} pts →
                                                </span>
                                                <span className="text-lg font-bold text-leaf">
                                                    {jr.requested_score} pts
                                                </span>
                                            </div>
                                            <p className="text-base text-foreground">{jr.reason}</p>
                                            {jr.status === 'pending' && isOwner ? (
                                                <div className="flex flex-col gap-2.5 pt-1">
                                                    <Input
                                                        aria-label="Decision note"
                                                        placeholder={lang === 'hi' ? 'नोट (वैकल्पिक)' : 'Note (optional)'}
                                                        value={decisionNotes[jr.id] ?? ''}
                                                        onChange={(e) =>
                                                            setDecisionNotes((prev) => ({
                                                                ...prev,
                                                                [jr.id]: e.target.value,
                                                            }))
                                                        }
                                                        className="min-h-12 bg-white text-base"
                                                    />
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <Button
                                                            type="button"
                                                            disabled={decidingId === jr.id}
                                                            onClick={() => handleDecideJump(jr.id, 'approved')}
                                                            className="min-h-12 w-full bg-leaf text-base font-bold text-white hover:bg-leaf/90"
                                                        >
                                                            <CheckCircle2 data-icon="inline-start" />
                                                            {lang === 'hi' ? 'मंज़ूर' : 'Approve'}
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            disabled={decidingId === jr.id}
                                                            onClick={() => handleDecideJump(jr.id, 'rejected')}
                                                            className="min-h-12 w-full bg-cherry text-base font-bold text-white hover:bg-cherry/90"
                                                        >
                                                            <XCircle data-icon="inline-start" />
                                                            {lang === 'hi' ? 'अस्वीकार' : 'Reject'}
                                                        </Button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="text-base text-muted-foreground">
                                                    {jr.decision_note ??
                                                        (jr.status === 'pending'
                                                            ? lang === 'hi'
                                                                ? 'मालिक देखेंगे'
                                                                : 'Owner will decide'
                                                            : '—')}
                                                </div>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>

                            <div className="hidden md:block">
                                <Table className="w-full table-fixed text-base">
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-[16%] py-3 pl-6">Booking</TableHead>
                                            <TableHead className="w-[14%] py-3">Score</TableHead>
                                            <TableHead className="w-[28%] py-3">Reason</TableHead>
                                            <TableHead className="w-[14%] py-3">Status</TableHead>
                                            <TableHead className="w-[28%] py-3 pr-6">Decision</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {jump_requests.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={5} className="p-0 first:pl-0 last:pr-0">
                                                    <EmptyState
                                                        title={lang === 'hi' ? 'कोई अनुरोध नहीं' : 'No jump requests'}
                                                        description={
                                                            lang === 'hi'
                                                                ? 'प्रबंधक के अनुरोध यहाँ दिखेंगे।'
                                                                : 'Manager requests show up here for the Owner.'
                                                        }
                                                    />
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            jump_requests.map((jr) => (
                                                <TableRow key={jr.id}>
                                                    <TableCell className="py-4 pl-6 align-top whitespace-normal">
                                                        <div className="font-mono text-sm font-medium">
                                                            {jr.booking?.booking_code ?? `#${jr.booking_id}`}
                                                        </div>
                                                        <div className="text-sm text-muted-foreground">
                                                            {jr.created_at.slice(0, 10)}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="py-4 align-top tabular-nums whitespace-normal">
                                                        <div className="text-sm text-muted-foreground">
                                                            {jr.booking?.priority_score ?? '—'} pts now
                                                        </div>
                                                        <div className="text-lg font-semibold text-leaf">
                                                            {jr.requested_score} pts
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="py-4 align-top whitespace-normal">
                                                        {jr.reason}
                                                    </TableCell>
                                                    <TableCell className="py-4 align-top whitespace-normal">
                                                        <StatusMark tone={statusTone(jr.status)}>
                                                            {jumpStatusLabel(jr.status, lang)}
                                                        </StatusMark>
                                                    </TableCell>
                                                    <TableCell className="py-4 pr-6 align-top whitespace-normal">
                                                        {jr.status === 'pending' && isOwner ? (
                                                            <div className="flex flex-col gap-2">
                                                                <Input
                                                                    aria-label="Decision note"
                                                                    placeholder={
                                                                        lang === 'hi'
                                                                            ? 'नोट (वैकल्पिक)'
                                                                            : 'Note (optional)'
                                                                    }
                                                                    value={decisionNotes[jr.id] ?? ''}
                                                                    onChange={(e) =>
                                                                        setDecisionNotes((prev) => ({
                                                                            ...prev,
                                                                            [jr.id]: e.target.value,
                                                                        }))
                                                                    }
                                                                />
                                                                <div className="flex flex-wrap gap-2">
                                                                    <Button
                                                                        type="button"
                                                                        disabled={decidingId === jr.id}
                                                                        onClick={() =>
                                                                            handleDecideJump(jr.id, 'approved')
                                                                        }
                                                                        className="min-h-10 bg-leaf text-white hover:bg-leaf/90"
                                                                    >
                                                                        <CheckCircle2 data-icon="inline-start" />
                                                                        {lang === 'hi' ? 'मंज़ूर' : 'Approve'}
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        disabled={decidingId === jr.id}
                                                                        onClick={() =>
                                                                            handleDecideJump(jr.id, 'rejected')
                                                                        }
                                                                        className="min-h-10 bg-cherry text-white hover:bg-cherry/90"
                                                                    >
                                                                        <XCircle data-icon="inline-start" />
                                                                        {lang === 'hi' ? 'अस्वीकार' : 'Reject'}
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <span className="text-sm text-muted-foreground">
                                                                {jr.decision_note ??
                                                                    (jr.status === 'pending'
                                                                        ? lang === 'hi'
                                                                            ? 'मालिक देखेंगे'
                                                                            : 'Owner will decide'
                                                                        : '—')}
                                                            </span>
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            )}

            {section === 'rates' && (
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-lg">
                            <Wrench className="size-5 text-leaf" />
                            <span>Service rates</span>
                        </CardTitle>
                        <CardDescription className="text-base">
                            Owner can update any rate with a logged reason.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="divide-y divide-sage/60 md:hidden">
                            {services.map((svc) => (
                                <div key={svc.id} className="space-y-3 p-4 text-base">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="font-semibold text-foreground">{svc.name_en}</div>
                                            <div className="text-base text-muted-foreground">
                                                {svc.name_hi}
                                                {svc.rate_assumed ? ', assumed rate' : ''}
                                            </div>
                                        </div>
                                        <div className="shrink-0 text-right tabular-nums">
                                            <div className="font-bold text-leaf">
                                                {formatInr(svc.rate_paise)} / {unitLabel(svc.billing_unit, 'en')}
                                            </div>
                                            {svc.deposit_paise > 0 && (
                                                <div className="text-sm text-muted-foreground">
                                                    Deposit: {formatInr(svc.deposit_paise)}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    {isOwner ? (
                                        editingRateId === svc.id ? (
                                            <div className="flex flex-col gap-2.5 rounded-lg border border-sage bg-background p-3">
                                                <Input
                                                    type="number"
                                                    aria-label="Rate in rupees"
                                                    value={rateRupees}
                                                    onChange={(e) => setRateRupees(e.target.value)}
                                                    className="min-h-12 bg-white text-base"
                                                    placeholder="₹"
                                                />
                                                <Input
                                                    aria-label="Reason"
                                                    value={rateReason}
                                                    onChange={(e) => setRateReason(e.target.value)}
                                                    className="min-h-12 bg-white text-base"
                                                    placeholder="Reason (required)"
                                                />
                                                <div className="grid grid-cols-2 gap-2">
                                                    <Button
                                                        type="button"
                                                        disabled={!rateReason.trim()}
                                                        onClick={() => handleUpdateRate(svc)}
                                                        className="min-h-12 w-full text-base font-bold"
                                                    >
                                                        Save
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        onClick={() => setEditingRateId(null)}
                                                        className="min-h-12 w-full bg-white text-base"
                                                    >
                                                        Cancel
                                                    </Button>
                                                </div>
                                            </div>
                                        ) : (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                onClick={() => {
                                                    setEditingRateId(svc.id);
                                                    setRateRupees(String(svc.rate_paise / 100));
                                                }}
                                                className="min-h-12 w-full bg-white text-base font-semibold"
                                            >
                                                Change rate
                                            </Button>
                                        )
                                    ) : (
                                        <div className="text-sm text-muted-foreground">Owner only</div>
                                    )}
                                </div>
                            ))}
                        </div>

                        <div className="hidden md:block">
                            <Table className="w-full table-fixed text-base">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[28%] py-3 pl-6">Service</TableHead>
                                        <TableHead className="w-[18%] py-3">Rate</TableHead>
                                        <TableHead className="w-[14%] py-3">Deposit</TableHead>
                                        <TableHead className="w-[40%] py-3 pr-6">Edit</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {services.map((svc) => (
                                        <TableRow key={svc.id}>
                                            <TableCell className="py-4 pl-6 whitespace-normal">
                                                <div className="font-medium">{svc.name_en}</div>
                                                <div className="text-sm text-muted-foreground">
                                                    {svc.name_hi}
                                                    {svc.rate_assumed ? ', assumed rate' : ''}
                                                </div>
                                            </TableCell>
                                            <TableCell className="py-4 font-medium tabular-nums text-leaf">
                                                {formatInr(svc.rate_paise)} / {unitLabel(svc.billing_unit, 'en')}
                                            </TableCell>
                                            <TableCell className="py-4 text-sm tabular-nums text-muted-foreground">
                                                {svc.deposit_paise > 0 ? formatInr(svc.deposit_paise) : '—'}
                                            </TableCell>
                                            <TableCell className="py-4 pr-6 whitespace-normal">
                                                {isOwner ? (
                                                    editingRateId === svc.id ? (
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <Input
                                                                type="number"
                                                                aria-label="Rate in rupees"
                                                                value={rateRupees}
                                                                onChange={(e) => setRateRupees(e.target.value)}
                                                                className="w-24"
                                                                placeholder="₹"
                                                            />
                                                            <Input
                                                                aria-label="Reason"
                                                                value={rateReason}
                                                                onChange={(e) => setRateReason(e.target.value)}
                                                                className="w-44"
                                                                placeholder="Reason (required)"
                                                            />
                                                            <Button
                                                                type="button"
                                                                disabled={!rateReason.trim()}
                                                                onClick={() => handleUpdateRate(svc)}
                                                            >
                                                                Save
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                onClick={() => setEditingRateId(null)}
                                                            >
                                                                Cancel
                                                            </Button>
                                                        </div>
                                                    ) : (
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            onClick={() => {
                                                                setEditingRateId(svc.id);
                                                                setRateRupees(String(svc.rate_paise / 100));
                                                            }}
                                                        >
                                                            Change rate
                                                        </Button>
                                                    )
                                                ) : (
                                                    <span className="text-sm text-muted-foreground">Owner only</span>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            )}

            {section === 'audit' && (
                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg">Audit trail ({audit_logs.length} latest)</CardTitle>
                        <CardDescription className="text-base">Entries cannot be edited or removed.</CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="divide-y divide-sage/60 md:hidden">
                            {audit_logs.length === 0 ? (
                                <EmptyState title="No entries yet" description="Changes will be logged here." />
                            ) : (
                                audit_logs.map((log) => (
                                    <div key={log.id} className="space-y-1.5 p-4 text-base">
                                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                                            <span className="font-mono text-sm font-semibold break-words text-foreground">
                                                {log.event}
                                            </span>
                                            <span className="font-mono text-sm tabular-nums text-muted-foreground">
                                                {log.created_at.slice(0, 19).replace('T', ' ')}
                                            </span>
                                        </div>
                                        <div className="text-base text-foreground">{log.summary}</div>
                                        {log.reason && (
                                            <div className="text-base text-muted-foreground">Reason: {log.reason}</div>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>

                        <div className="hidden md:block">
                            <Table className="w-full table-fixed text-base">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[20%] py-3 pl-6">Event</TableHead>
                                        <TableHead className="w-[34%] py-3">Summary</TableHead>
                                        <TableHead className="w-[28%] py-3">Reason</TableHead>
                                        <TableHead className="w-[18%] py-3 pr-6">Time</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {audit_logs.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={4} className="p-0 first:pl-0 last:pr-0">
                                                <EmptyState
                                                    title="No entries yet"
                                                    description="Changes will be logged here."
                                                />
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        audit_logs.map((log) => (
                                            <TableRow key={log.id}>
                                                <TableCell className="py-4 pl-6 font-mono text-sm whitespace-normal break-words">
                                                    {log.event}
                                                </TableCell>
                                                <TableCell className="py-4 whitespace-normal">{log.summary}</TableCell>
                                                <TableCell className="py-4 text-sm text-muted-foreground whitespace-normal">
                                                    {log.reason ?? '—'}
                                                </TableCell>
                                                <TableCell className="py-4 pr-6 font-mono text-sm text-muted-foreground tabular-nums whitespace-normal">
                                                    {log.created_at.slice(0, 19).replace('T', ' ')}
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            )}
        </AgriShell>
    );
}
