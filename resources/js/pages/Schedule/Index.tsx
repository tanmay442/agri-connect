import { router, usePage } from '@inertiajs/react';
import { AlertTriangle, CalendarClock, CheckCircle2, ShieldAlert, Wrench } from 'lucide-react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { DateTimePicker } from '@/components/DatePicker';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AgriShell } from '@/layouts/AgriShell';
import {
    formatInr,
    getCsrfToken,
    unitLabel,
    type Assignment,
    type AuditLog,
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
}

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

export default function ScheduleIndex({ queue, assignments, machines, operators, services, audit_logs }: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>(user?.preferred_lang === 'en' ? 'en' : 'hi');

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
                onSuccess: () => {
                    setEditingRateId(null);
                    setRateReason('');
                },
            },
        );
    };

    return (
        <AgriShell
            title={lang === 'hi' ? 'निष्पक्ष कतार व शेड्यूल' : 'Fair Queue & Overlap-Blocking Scheduler'}
            subtitle={
                lang === 'hi'
                    ? 'अंक आधार पर क्रमबद्ध कतार, मशीन असाइनमेंट (दोहरी बुकिंग रोक) और मालिक ओवरराइड'
                    : 'Scored priority queue, atomic machine/operator slot locking, and logged owner overrides'
            }
            lang={lang}
            onLangChange={setLang}
        >
            <Tabs defaultValue="queue" className="space-y-6">
                <TabsList>
                    <TabsTrigger value="queue">Fair Queue ({queue.length})</TabsTrigger>
                    <TabsTrigger value="assignments">Scheduled Slots ({assignments.length})</TabsTrigger>
                    <TabsTrigger value="rates">Service Rates</TabsTrigger>
                    <TabsTrigger value="audit">Audit Log ({audit_logs.length})</TabsTrigger>
                </TabsList>

                <TabsContent value="queue" className="space-y-6">
                    {/* Atomic Assign Card */}
                    {canSchedule && (
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-base">
                                    <CalendarClock className="size-4 text-[#2F6B54]" />
                                    <span>Assign Machine & Operator (Overlap-Blocked)</span>
                                </CardTitle>
                                <CardDescription>
                                    Locks the target machine row in PostgreSQL so two farmers can never be assigned the
                                    same tractor at overlapping times.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                {assignError && (
                                    <Alert className="mb-4 border-0 bg-[#A8432F] text-white">
                                        <AlertTriangle className="size-4" />
                                        <AlertTitle>Assignment Blocked</AlertTitle>
                                        <AlertDescription>{assignError}</AlertDescription>
                                    </Alert>
                                )}
                                {assignSuccess && (
                                    <Alert className="mb-4 border-0 bg-[#2F6B54] text-white">
                                        <CheckCircle2 className="size-4" />
                                        <AlertDescription>{assignSuccess}</AlertDescription>
                                    </Alert>
                                )}

                                <form onSubmit={handleAssign} className="space-y-4">
                                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                                        <div className="space-y-1.5">
                                            <Label>Booking</Label>
                                            <Select value={bookingId} onValueChange={(v) => v && setBookingId(v)}>
                                                <SelectTrigger className="w-full">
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

                                        <div className="space-y-1.5">
                                            <Label>Machine</Label>
                                            <Select value={machineId} onValueChange={(v) => v && setMachineId(v)}>
                                                <SelectTrigger className="w-full">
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

                                        <div className="space-y-1.5">
                                            <Label>Operator</Label>
                                            <Select value={operatorId} onValueChange={(v) => v && setOperatorId(v)}>
                                                <SelectTrigger className="w-full">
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
                                        <div className="space-y-1.5">
                                            <Label>Starts At</Label>
                                            <DateTimePicker value={startsAt} onChange={setStartsAt} />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label>Ends At</Label>
                                            <DateTimePicker value={endsAt} onChange={setEndsAt} />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="travel-min">Travel Buffer (min)</Label>
                                            <Input
                                                id="travel-min"
                                                type="number"
                                                min={0}
                                                max={180}
                                                value={travelMinutes}
                                                onChange={(e) => setTravelMinutes(e.target.value)}
                                            />
                                        </div>
                                    </div>

                                    {isOwner && (
                                        <div className="rounded-lg border-2 border-[#A8432F] bg-[#FCF6DF] p-4 space-y-3">
                                            <label className="flex items-center gap-3 text-sm cursor-pointer">
                                                <Checkbox
                                                    checked={ownerOverride}
                                                    onCheckedChange={(v) => setOwnerOverride(Boolean(v))}
                                                />
                                                <span className="flex items-center gap-1.5 font-semibold text-[#A8432F]">
                                                    <ShieldAlert className="size-4" />
                                                    Owner Manual Override (displaces conflicting booking & awards +3
                                                    priority points)
                                                </span>
                                            </label>
                                            {ownerOverride && (
                                                <Input
                                                    placeholder="Mandatory reason for audit log (e.g. Ripe crop emergency verified by owner)"
                                                    value={overrideReason}
                                                    onChange={(e) => setOverrideReason(e.target.value)}
                                                    required
                                                />
                                            )}
                                        </div>
                                    )}

                                    <Button
                                        type="submit"
                                        disabled={busy || !bookingId || !machineId}
                                        className="min-h-12 bg-[#D9AE35] px-6 text-base font-bold text-[#16393F] hover:bg-[#c99e28]"
                                    >
                                        {busy ? 'Assigning...' : 'Assign & Lock Slot'}
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>
                    )}

                    {/* Fair Scored Queue Table */}
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base">Scored Waiting Queue</CardTitle>
                            <CardDescription>
                                Points: +2/wait day (max 10) · +4 window ≤2d (+2 if ≤5d) · +4 after rain · +6
                                manager-confirmed crop at risk · +3 per push-back.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="p-0">
                            <Table className="w-full table-fixed">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[14%] pl-6">Code / Date</TableHead>
                                        <TableHead className="w-[22%]">Farmer & Field</TableHead>
                                        <TableHead className="w-[18%]">Service</TableHead>
                                        <TableHead className="w-[26%]">Score Breakdown</TableHead>
                                        <TableHead className="w-[20%] pr-6">Override</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {queue.length === 0 ? (
                                        <TableRow>
                                            <TableCell
                                                colSpan={5}
                                                className="py-10 text-center text-sm text-muted-foreground"
                                            >
                                                All bookings have been scheduled.
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        queue.map(({ booking, breakdown }) => (
                                            <TableRow key={booking.id}>
                                                <TableCell className="pl-6 align-top">
                                                    <div className="font-mono text-xs font-medium">
                                                        {booking.booking_code}
                                                    </div>
                                                    <div className="text-xs text-muted-foreground">
                                                        {booking.preferred_date}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="align-top">
                                                    <div className="font-medium text-sm">
                                                        {booking.farmer?.name ?? 'Farmer'}
                                                    </div>
                                                    <div className="text-xs text-muted-foreground">
                                                        {booking.field?.name ?? 'No field'} · {booking.crop ?? '—'}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="align-top text-sm">
                                                    <div>{booking.service?.name_en ?? 'Service'}</div>
                                                    <div className="text-xs text-muted-foreground tabular-nums">
                                                        {formatInr(booking.quoted_rate_paise)}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="align-top">
                                                    <div className="text-base font-semibold tabular-nums text-[#2F6B54]">
                                                        {breakdown.effective_score} pts
                                                    </div>
                                                    <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                                                        Wait +{breakdown.wait_points} · Window +
                                                        {breakdown.window_points} · Rain +{breakdown.rain_points} · Risk
                                                        +{breakdown.crop_risk_points} · Push +
                                                        {breakdown.pushed_back_points}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="pr-6 align-top">
                                                    {overrideBookingId === booking.id ? (
                                                        <div className="space-y-2">
                                                            {isOwner && (
                                                                <Input
                                                                    type="number"
                                                                    placeholder="Manual score"
                                                                    value={manualScore}
                                                                    onChange={(e) => setManualScore(e.target.value)}
                                                                    className="h-8"
                                                                />
                                                            )}
                                                            <label className="flex items-center gap-2 text-xs">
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
                                                                className="h-8"
                                                            />
                                                            <div className="flex gap-1.5">
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    disabled={!scoreReason.trim()}
                                                                    onClick={() => handleOverrideScore(booking.id)}
                                                                >
                                                                    Save
                                                                </Button>
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="sm"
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
                                                            size="sm"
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
                                                            Adjust / Verify
                                                        </Button>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="assignments">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base">Locked Machine & Operator Slots</CardTitle>
                        </CardHeader>
                        <CardContent className="p-0">
                            <Table className="w-full table-fixed">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[20%] pl-6">Machine</TableHead>
                                        <TableHead className="w-[20%]">Operator</TableHead>
                                        <TableHead className="w-[24%]">Slot Window</TableHead>
                                        <TableHead className="w-[16%]">Booking</TableHead>
                                        <TableHead className="w-[20%] pr-6">Status</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {assignments.length === 0 ? (
                                        <TableRow>
                                            <TableCell
                                                colSpan={5}
                                                className="py-10 text-center text-sm text-muted-foreground"
                                            >
                                                No assignments scheduled yet.
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        assignments.map((a) => (
                                            <TableRow key={a.id}>
                                                <TableCell className="pl-6 font-medium">
                                                    {a.machine?.code} — {a.machine?.name}
                                                </TableCell>
                                                <TableCell>{a.operator?.name ?? 'Self / Unassigned'}</TableCell>
                                                <TableCell className="text-xs font-mono">
                                                    {a.starts_at.slice(0, 16).replace('T', ' ')} →{' '}
                                                    {a.ends_at.slice(11, 16)}
                                                </TableCell>
                                                <TableCell className="font-mono text-xs">
                                                    {a.booking?.booking_code ?? `#${a.booking_id}`}
                                                </TableCell>
                                                <TableCell className="pr-6 text-xs">{a.status}</TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="rates">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-base">
                                <Wrench className="size-4 text-[#2F6B54]" />
                                <span>Service Rates (Owner Editable with Audit Reason)</span>
                            </CardTitle>
                            <CardDescription>
                                Straw Reaper is seeded at ₹1,500/acre (assumed) and can be updated here by the Owner at
                                any time.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="p-0">
                            <Table className="w-full table-fixed">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[28%] pl-6">Service</TableHead>
                                        <TableHead className="w-[18%]">Rate</TableHead>
                                        <TableHead className="w-[16%]">Deposit</TableHead>
                                        <TableHead className="w-[38%] pr-6">Edit</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {services.map((svc) => (
                                        <TableRow key={svc.id}>
                                            <TableCell className="pl-6">
                                                <div className="font-medium">{svc.name_en}</div>
                                                <div className="text-xs text-muted-foreground">
                                                    {svc.name_hi}
                                                    {svc.rate_assumed ? ' · Assumed rate' : ''}
                                                </div>
                                            </TableCell>
                                            <TableCell className="tabular-nums font-medium text-[#2F6B54]">
                                                {formatInr(svc.rate_paise)} / {unitLabel(svc.billing_unit, 'en')}
                                            </TableCell>
                                            <TableCell className="tabular-nums text-xs text-muted-foreground">
                                                {svc.deposit_paise > 0 ? formatInr(svc.deposit_paise) : '—'}
                                            </TableCell>
                                            <TableCell className="pr-6">
                                                {isOwner ? (
                                                    editingRateId === svc.id ? (
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <Input
                                                                type="number"
                                                                value={rateRupees}
                                                                onChange={(e) => setRateRupees(e.target.value)}
                                                                className="h-8 w-24"
                                                                placeholder="₹"
                                                            />
                                                            <Input
                                                                value={rateReason}
                                                                onChange={(e) => setRateReason(e.target.value)}
                                                                className="h-8 w-44"
                                                                placeholder="Reason (required)"
                                                            />
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                disabled={!rateReason.trim()}
                                                                onClick={() => handleUpdateRate(svc)}
                                                            >
                                                                Save
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="sm"
                                                                onClick={() => setEditingRateId(null)}
                                                            >
                                                                Cancel
                                                            </Button>
                                                        </div>
                                                    ) : (
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => {
                                                                setEditingRateId(svc.id);
                                                                setRateRupees(String(svc.rate_paise / 100));
                                                            }}
                                                        >
                                                            Change Rate
                                                        </Button>
                                                    )
                                                ) : (
                                                    <span className="text-xs text-muted-foreground">Owner only</span>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="audit">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base">Immutable Audit Trail</CardTitle>
                            <CardDescription>
                                Every manual override, slot displacement, rate update, and village change is logged with
                                who, when, and why.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="p-0">
                            <Table className="w-full table-fixed">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[20%] pl-6">Event</TableHead>
                                        <TableHead className="w-[34%]">Summary</TableHead>
                                        <TableHead className="w-[28%]">Reason</TableHead>
                                        <TableHead className="w-[18%] pr-6">Timestamp</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {audit_logs.map((log) => (
                                        <TableRow key={log.id}>
                                            <TableCell className="pl-6 font-mono text-xs">{log.event}</TableCell>
                                            <TableCell className="text-sm">{log.summary}</TableCell>
                                            <TableCell className="text-xs text-muted-foreground">
                                                {log.reason ?? '—'}
                                            </TableCell>
                                            <TableCell className="pr-6 font-mono text-xs text-muted-foreground">
                                                {log.created_at.slice(0, 19).replace('T', ' ')}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </AgriShell>
    );
}
