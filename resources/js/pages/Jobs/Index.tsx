import { router, usePage } from '@inertiajs/react';
import { AlertTriangle, CheckCircle2, CloudOff, Fuel, Play, RefreshCw, Wrench } from 'lucide-react';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { StatusMark } from '@/components/StatusMark';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useSection } from '@/hooks/use-section';
import { AgriShell } from '@/layouts/AgriShell';
import { formatInr, type Assignment, type FieldJob, type FuelLog, type Machine, type SharedProps } from '@/types';

interface Props {
    assignments: Assignment[];
    jobs: FieldJob[];
    machines: Machine[];
    recent_fuel: FuelLog[];
}

type OfflineQueuedStart = {
    client_sync_id: string;
    assignment_id: number;
    start_hour_meter: number;
    start_photo_url: string | null;
};

const OFFLINE_KEY = 'dharti_offline_job_starts_v1';

export default function JobsIndex({ assignments, jobs, machines, recent_fuel }: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>('en');
    const section = useSection(['jobs', 'fuel'] as const, 'jobs');
    // Operators have no sidebar, so they see both parts on one page.
    const isOperator = user?.role === 'operator';
    const showJobs = isOperator || section === 'jobs';
    const showFuel = isOperator || section === 'fuel';

    // Start Job state
    const scheduledAssignments = assignments.filter((a) => a.status === 'scheduled');
    const [assignmentId, setAssignmentId] = useState<string>(
        scheduledAssignments[0]?.id ? String(scheduledAssignments[0].id) : '',
    );
    const [startMeter, setStartMeter] = useState<string>('140.0');
    const [startPhotoUrl, setStartPhotoUrl] = useState<string>('');
    const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedStart[]>([]);

    // Complete Job state
    const [completingJobId, setCompletingJobId] = useState<number | null>(null);
    const [endMeter, setEndMeter] = useState<string>('');
    const [endPhotoUrl, setEndPhotoUrl] = useState<string>('');
    const [confirmedAcres, setConfirmedAcres] = useState<string>('');
    const [farmerConfirmed, setFarmerConfirmed] = useState<boolean>(true);
    const [operatorConfirmed, setOperatorConfirmed] = useState<boolean>(true);
    const [waitingMin, setWaitingMin] = useState<string>('0');
    const [waitingReason, setWaitingReason] = useState<string>('');
    const [operatorNotes, setOperatorNotes] = useState<string>('');

    // Diesel log state
    const [fuelMachineId, setFuelMachineId] = useState<string>(machines[0]?.id ? String(machines[0].id) : '');
    const [fuelLitres, setFuelLitres] = useState<string>('20');
    const [fuelCostRupees, setFuelCostRupees] = useState<string>('1900');
    const [fuelMeter, setFuelMeter] = useState<string>('');

    useEffect(() => {
        try {
            const raw = localStorage.getItem(OFFLINE_KEY);
            if (raw) setOfflineQueue(JSON.parse(raw) as OfflineQueuedStart[]);
        } catch {
            // ignore storage errors
        }
    }, []);

    const saveOfflineQueue = (items: OfflineQueuedStart[]) => {
        setOfflineQueue(items);
        try {
            localStorage.setItem(OFFLINE_KEY, JSON.stringify(items));
        } catch {
            // ignore
        }
    };

    const handleStartJob = (e: FormEvent) => {
        e.preventDefault();
        if (!assignmentId) return;
        const payload: OfflineQueuedStart = {
            client_sync_id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            assignment_id: Number(assignmentId),
            start_hour_meter: Number.parseFloat(startMeter) || 0,
            start_photo_url: startPhotoUrl.trim() || null,
        };

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            saveOfflineQueue([...offlineQueue, payload]);
            return;
        }

        router.post('/jobs/start', payload, {
            onSuccess: () => setStartPhotoUrl(''),
        });
    };

    const handleSyncOffline = () => {
        if (offlineQueue.length === 0) return;
        const [first, ...rest] = offlineQueue;
        router.post('/jobs/start', first, {
            onSuccess: () => saveOfflineQueue(rest),
        });
    };

    const beginComplete = (job: FieldJob) => {
        setCompletingJobId(job.id);
        setEndMeter(String(((job.start_hour_meter ?? 100) + 2.5).toFixed(1)));
        setConfirmedAcres(job.estimated_acres ? String(job.estimated_acres.toFixed(2)) : '3.0');
        setWaitingMin('0');
        setWaitingReason('');
        setOperatorNotes('');
    };

    const handleCompleteJob = (jobId: number) => {
        router.post(
            `/jobs/${jobId}/complete`,
            {
                end_hour_meter: Number.parseFloat(endMeter) || 0,
                end_photo_url: endPhotoUrl.trim() || null,
                confirmed_acres: confirmedAcres ? Number.parseFloat(confirmedAcres) : null,
                farmer_confirmed_area: farmerConfirmed,
                operator_confirmed_area: operatorConfirmed,
                waiting_minutes: Number.parseInt(waitingMin, 10) || 0,
                waiting_reason: waitingReason.trim() || null,
                operator_notes: operatorNotes.trim() || null,
            },
            {
                onSuccess: () => {
                    setCompletingJobId(null);
                    setEndPhotoUrl('');
                },
            },
        );
    };

    const handleLogFuel = (e: FormEvent) => {
        e.preventDefault();
        if (!fuelMachineId) return;
        router.post(
            '/jobs/fuel',
            {
                machine_id: Number(fuelMachineId),
                litres: Number.parseFloat(fuelLitres) || 0,
                cost_paise: Math.round((Number.parseFloat(fuelCostRupees) || 0) * 100),
                hour_meter: fuelMeter ? Number.parseFloat(fuelMeter) : null,
            },
            {
                preserveUrl: true,
                preserveScroll: true,
                onSuccess: () => setFuelMeter(''),
            },
        );
    };

    return (
        <AgriShell
            title={
                isOperator
                    ? lang === 'hi'
                        ? 'आज के जॉब व डीज़ल'
                        : 'Today’s jobs & diesel'
                    : section === 'fuel'
                      ? lang === 'hi'
                          ? 'डीज़ल व गड़बड़ी'
                          : 'Diesel & anomalies'
                      : lang === 'hi'
                        ? 'चालू व पूरे जॉब'
                        : 'Active & completed jobs'
            }
            subtitle={
                section === 'fuel' && !isOperator
                    ? lang === 'hi'
                        ? 'हर भराव का लीटर, खर्च और घंटा मीटर; असामान्य खपत लाल निशान से'
                        : 'Litres, cost and hour meter for every fill; unusual burn is flagged in red'
                    : lang === 'hi'
                      ? 'घंटा मीटर, खेत क्षेत्रफल की पुष्टि, प्रतीक्षा समय और ऑफ़लाइन सिंक'
                      : 'Hour meters, farmer and operator area confirmation, waiting time and offline sync'
            }
            lang={lang}
            onLangChange={setLang}
        >
            {offlineQueue.length > 0 && (
                <Alert className="mb-6 border-2 border-teal bg-card">
                    <CloudOff className="size-5 text-cherry" />
                    <AlertTitle className="text-foreground font-bold">
                        {offlineQueue.length} offline job start(s) waiting to sync
                    </AlertTitle>
                    <AlertDescription className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-base text-muted-foreground">
                            Idempotent sync IDs ensure no duplicate jobs are created when network returns.
                        </span>
                        <Button
                            type="button"
                            onClick={handleSyncOffline}
                            className="min-h-12 w-full bg-mustard text-base font-bold text-foreground hover:bg-mustard/85 sm:w-auto"
                        >
                            <RefreshCw className="size-4" />
                            <span>Sync Now</span>
                        </Button>
                    </AlertDescription>
                </Alert>
            )}

            <div className="flex flex-col gap-6">
                {showJobs && (
                    <div className="flex flex-col gap-6">
                        {/* One main action card: Start an assigned field job */}
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
                                    <Play className="size-5 text-leaf" />
                                    <span>{lang === 'hi' ? 'नया खेत कार्य शुरू करें' : 'Start Assigned Field Job'}</span>
                                </CardTitle>
                                <CardDescription className="text-sm text-muted-foreground">
                                    {lang === 'hi'
                                        ? 'शुरुआती घंटा मीटर दर्ज करें — नेटवर्क न होने पर भी ऑफ़लाइन सहेजा जाएगा।'
                                        : 'Enter opening hour meter reading. Works offline and syncs idempotently.'}
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                {scheduledAssignments.length === 0 ? (
                                    <div className="halftone rounded-lg border border-sage p-5 text-center text-base text-muted-foreground">
                                        No scheduled slots waiting to start. Assign a booking in Queue & Schedule first.
                                    </div>
                                ) : (
                                    <form
                                        onSubmit={handleStartJob}
                                        className="grid grid-cols-1 gap-4 md:grid-cols-4 items-end"
                                    >
                                        <div className="space-y-1.5 md:col-span-2">
                                            <Label>Assigned Slot</Label>
                                            <Select value={assignmentId} onValueChange={(v) => v && setAssignmentId(v)}>
                                                <SelectTrigger className="min-h-12 w-full bg-white">
                                                    <SelectValue placeholder="Choose scheduled assignment" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {scheduledAssignments.map((a) => (
                                                        <SelectItem key={a.id} value={String(a.id)}>
                                                            {a.machine?.code} —{' '}
                                                            {a.booking?.booking_code ?? `#${a.booking_id}`} (
                                                            {a.starts_at.slice(0, 16).replace('T', ' ')})
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="start-meter">Start Hour Meter</Label>
                                            <Input
                                                id="start-meter"
                                                type="number"
                                                step="0.1"
                                                value={startMeter}
                                                onChange={(e) => setStartMeter(e.target.value)}
                                                className="min-h-12 bg-white"
                                                required
                                            />
                                        </div>

                                        <Button
                                            type="submit"
                                            className="min-h-12 bg-mustard text-base font-bold text-foreground hover:bg-mustard/85"
                                        >
                                            <Play className="size-5" />
                                            <span>{lang === 'hi' ? 'काम शुरू करें' : 'Start Job'}</span>
                                        </Button>
                                    </form>
                                )}
                            </CardContent>
                        </Card>

                        {/* Active & Completed Field Jobs */}
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
                                    <Wrench className="size-5 text-leaf" />
                                    <span>{lang === 'hi' ? 'चालू व पूरे हुए कार्य' : 'Active & Completed Field Jobs'}</span>
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="p-0">
                                <div className="divide-y divide-sage/60 md:hidden">
                                    {jobs.length === 0 ? (
                                        <div className="px-4 py-10 text-center text-base text-muted-foreground">
                                            No field jobs started yet.
                                        </div>
                                    ) : (
                                        jobs.map((job) => (
                                            <div key={job.id} className="space-y-3 p-4 text-base">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <div className="font-mono text-base font-bold text-foreground">
                                                            {job.booking?.booking_code ?? `#${job.booking_id}`}
                                                        </div>
                                                        <div className="text-base text-muted-foreground">
                                                            {job.machine?.code} · {job.operator?.name ?? 'Operator'}
                                                        </div>
                                                    </div>
                                                    <StatusMark
                                                        tone={job.status === 'completed' ? 'done' : 'pending'}
                                                        className="shrink-0"
                                                    >
                                                        {job.status === 'completed' ? 'Done' : 'Working'}
                                                    </StatusMark>
                                                </div>

                                                <div className="grid grid-cols-2 gap-3 rounded-md bg-background p-3 text-base tabular-nums">
                                                    <div>
                                                        <div className="text-sm text-muted-foreground">Hour Meter</div>
                                                        <div>Start: {job.start_hour_meter?.toFixed(1) ?? '—'} h</div>
                                                        <div>End: {job.end_hour_meter?.toFixed(1) ?? '—'} h</div>
                                                    </div>
                                                    <div>
                                                        <div className="text-sm text-muted-foreground">Area</div>
                                                        <div>
                                                            {job.confirmed_acres
                                                                ? `${job.confirmed_acres.toFixed(2)} ac`
                                                                : job.estimated_acres
                                                                  ? `Est. ${job.estimated_acres.toFixed(2)} ac`
                                                                  : '—'}
                                                        </div>
                                                        {job.waiting_minutes > 0 && (
                                                            <div className="text-sm text-muted-foreground">
                                                                Wait: {job.waiting_minutes} min
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                {job.status === 'completed' ? (
                                                    <div className="text-base text-muted-foreground">
                                                        0% GST bill generated in Khata & Billing
                                                    </div>
                                                ) : completingJobId === job.id ? (
                                                    <div className="space-y-3 rounded-lg border border-sage bg-background p-3">
                                                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                                            <Input
                                                                type="number"
                                                                step="0.1"
                                                                placeholder="End hour meter"
                                                                value={endMeter}
                                                                onChange={(e) => setEndMeter(e.target.value)}
                                                                className="min-h-12 bg-white text-base"
                                                            />
                                                            <Input
                                                                type="number"
                                                                step="0.05"
                                                                placeholder="Confirmed acres"
                                                                value={confirmedAcres}
                                                                onChange={(e) => setConfirmedAcres(e.target.value)}
                                                                className="min-h-12 bg-white text-base"
                                                            />
                                                        </div>
                                                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                                            <Input
                                                                type="number"
                                                                placeholder="Waiting min"
                                                                value={waitingMin}
                                                                onChange={(e) => setWaitingMin(e.target.value)}
                                                                className="min-h-12 bg-white text-base"
                                                            />
                                                            <Input
                                                                placeholder="Waiting reason"
                                                                value={waitingReason}
                                                                onChange={(e) => setWaitingReason(e.target.value)}
                                                                className="min-h-12 bg-white text-base"
                                                            />
                                                        </div>
                                                        <div className="flex flex-col gap-2 text-base">
                                                            <label className="flex min-h-11 items-center gap-2.5">
                                                                <Checkbox
                                                                    checked={farmerConfirmed}
                                                                    onCheckedChange={(v) =>
                                                                        setFarmerConfirmed(Boolean(v))
                                                                    }
                                                                />
                                                                <span>Farmer confirmed acres</span>
                                                            </label>
                                                            <label className="flex min-h-11 items-center gap-2.5">
                                                                <Checkbox
                                                                    checked={operatorConfirmed}
                                                                    onCheckedChange={(v) =>
                                                                        setOperatorConfirmed(Boolean(v))
                                                                    }
                                                                />
                                                                <span>Operator confirmed</span>
                                                            </label>
                                                        </div>
                                                        <Textarea
                                                            rows={2}
                                                            placeholder="Field notes (optional)"
                                                            value={operatorNotes}
                                                            onChange={(e) => setOperatorNotes(e.target.value)}
                                                            className="bg-white text-base"
                                                        />
                                                        <div className="flex flex-col gap-2">
                                                            <Button
                                                                type="button"
                                                                onClick={() => handleCompleteJob(job.id)}
                                                                className="min-h-12 w-full bg-leaf text-base font-bold text-white hover:bg-leaf/90"
                                                            >
                                                                Finish & Create Bill
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                onClick={() => setCompletingJobId(null)}
                                                                className="min-h-12 w-full bg-white text-base"
                                                            >
                                                                Cancel
                                                            </Button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <Button
                                                        type="button"
                                                        onClick={() => beginComplete(job)}
                                                        className="min-h-12 w-full bg-mustard text-base font-bold text-foreground hover:bg-mustard/85"
                                                    >
                                                        {lang === 'hi' ? 'काम पूरा करें' : 'Finish Job'}
                                                    </Button>
                                                )}
                                            </div>
                                        ))
                                    )}
                                </div>

                                <div className="hidden md:block">
                                    <Table className="w-full table-fixed">
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead className="w-[18%] pl-6">Booking / Machine</TableHead>
                                                <TableHead className="w-[16%]">Hour Meter</TableHead>
                                                <TableHead className="w-[18%]">Confirmed Area</TableHead>
                                                <TableHead className="w-[14%]">Status</TableHead>
                                                <TableHead className="w-[34%] pr-6">Finish & Bill</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {jobs.length === 0 ? (
                                                <TableRow>
                                                    <TableCell
                                                        colSpan={5}
                                                        className="py-10 text-center text-base text-muted-foreground"
                                                    >
                                                        No field jobs started yet.
                                                    </TableCell>
                                                </TableRow>
                                            ) : (
                                                jobs.map((job) => (
                                                    <TableRow key={job.id}>
                                                        <TableCell className="pl-6 align-top">
                                                            <div className="font-mono text-sm font-bold text-foreground">
                                                                {job.booking?.booking_code ?? `#${job.booking_id}`}
                                                            </div>
                                                            <div className="text-sm text-muted-foreground">
                                                                {job.machine?.code} · {job.operator?.name ?? 'Operator'}
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="align-top text-sm tabular-nums">
                                                            <div>
                                                                Start: {job.start_hour_meter?.toFixed(1) ?? '—'} h
                                                            </div>
                                                            <div>End: {job.end_hour_meter?.toFixed(1) ?? '—'} h</div>
                                                        </TableCell>
                                                        <TableCell className="align-top text-sm tabular-nums">
                                                            <div>
                                                                {job.confirmed_acres
                                                                    ? `${job.confirmed_acres.toFixed(2)} acres`
                                                                    : job.estimated_acres
                                                                      ? `Est. ${job.estimated_acres.toFixed(2)} ac`
                                                                      : '—'}
                                                            </div>
                                                            {job.waiting_minutes > 0 && (
                                                                <div className="text-xs text-muted-foreground">
                                                                    Wait: {job.waiting_minutes} min
                                                                </div>
                                                            )}
                                                        </TableCell>
                                                        <TableCell className="align-top">
                                                            {job.status === 'completed' ? (
                                                                <span className="inline-flex items-center gap-1 font-semibold text-leaf">
                                                                    <CheckCircle2 className="size-4" />
                                                                    Done
                                                                </span>
                                                            ) : (
                                                                <span className="font-semibold text-foreground">
                                                                    Working
                                                                </span>
                                                            )}
                                                        </TableCell>
                                                        <TableCell className="pr-6 align-top">
                                                            {job.status === 'completed' ? (
                                                                <span className="text-sm text-muted-foreground">
                                                                    0% GST bill generated in Khata & Billing
                                                                </span>
                                                            ) : completingJobId === job.id ? (
                                                                <div className="space-y-2.5 rounded-lg border border-sage bg-background p-3">
                                                                    <div className="grid grid-cols-2 gap-2">
                                                                        <Input
                                                                            type="number"
                                                                            step="0.1"
                                                                            placeholder="End hour meter"
                                                                            value={endMeter}
                                                                            onChange={(e) =>
                                                                                setEndMeter(e.target.value)
                                                                            }
                                                                            className="bg-white"
                                                                        />
                                                                        <Input
                                                                            type="number"
                                                                            step="0.05"
                                                                            placeholder="Confirmed acres"
                                                                            value={confirmedAcres}
                                                                            onChange={(e) =>
                                                                                setConfirmedAcres(e.target.value)
                                                                            }
                                                                            className="bg-white"
                                                                        />
                                                                    </div>
                                                                    <div className="grid grid-cols-2 gap-2">
                                                                        <Input
                                                                            type="number"
                                                                            placeholder="Waiting min"
                                                                            value={waitingMin}
                                                                            onChange={(e) =>
                                                                                setWaitingMin(e.target.value)
                                                                            }
                                                                            className="bg-white"
                                                                        />
                                                                        <Input
                                                                            placeholder="Waiting reason"
                                                                            value={waitingReason}
                                                                            onChange={(e) =>
                                                                                setWaitingReason(e.target.value)
                                                                            }
                                                                            className="bg-white"
                                                                        />
                                                                    </div>
                                                                    <div className="flex flex-wrap gap-3 text-xs">
                                                                        <label className="flex items-center gap-1.5">
                                                                            <Checkbox
                                                                                checked={farmerConfirmed}
                                                                                onCheckedChange={(v) =>
                                                                                    setFarmerConfirmed(Boolean(v))
                                                                                }
                                                                            />
                                                                            <span>Farmer confirmed acres</span>
                                                                        </label>
                                                                        <label className="flex items-center gap-1.5">
                                                                            <Checkbox
                                                                                checked={operatorConfirmed}
                                                                                onCheckedChange={(v) =>
                                                                                    setOperatorConfirmed(Boolean(v))
                                                                                }
                                                                            />
                                                                            <span>Operator confirmed</span>
                                                                        </label>
                                                                    </div>
                                                                    <Textarea
                                                                        rows={2}
                                                                        placeholder="Field notes (optional)"
                                                                        value={operatorNotes}
                                                                        onChange={(e) =>
                                                                            setOperatorNotes(e.target.value)
                                                                        }
                                                                        className="bg-white"
                                                                    />
                                                                    <div className="flex gap-2">
                                                                        <Button
                                                                            type="button"
                                                                            onClick={() => handleCompleteJob(job.id)}
                                                                            className="min-h-11 bg-leaf text-white font-semibold hover:bg-leaf/90"
                                                                        >
                                                                            Finish & Create Bill
                                                                        </Button>
                                                                        <Button
                                                                            type="button"
                                                                            variant="outline"
                                                                            onClick={() => setCompletingJobId(null)}
                                                                            className="min-h-11 bg-white"
                                                                        >
                                                                            Cancel
                                                                        </Button>
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                <Button
                                                                    type="button"
                                                                    onClick={() => beginComplete(job)}
                                                                    className="min-h-11 bg-mustard text-foreground font-bold hover:bg-mustard/85"
                                                                >
                                                                    {lang === 'hi' ? 'काम पूरा करें' : 'Finish Job'}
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

                {showFuel && (
                    <div className="flex flex-col gap-6">
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
                                    <Fuel className="size-5 text-leaf" />
                                    <span>{lang === 'hi' ? 'डीज़ल भराव दर्ज करें' : 'Record Diesel Fill'}</span>
                                </CardTitle>
                                <CardDescription className="text-sm text-muted-foreground">
                                    Unusually high fills (&gt;40L for tractors, &gt;120L for harvesters) are
                                    automatically flagged in the audit log.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <form
                                    onSubmit={handleLogFuel}
                                    className="grid grid-cols-1 gap-4 md:grid-cols-5 items-end"
                                >
                                    <div className="space-y-1.5">
                                        <Label>Machine</Label>
                                        <Select value={fuelMachineId} onValueChange={(v) => v && setFuelMachineId(v)}>
                                            <SelectTrigger className="min-h-12 w-full bg-white">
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
                                        <Label htmlFor="fuel-litres">Litres</Label>
                                        <Input
                                            id="fuel-litres"
                                            type="number"
                                            step="0.5"
                                            value={fuelLitres}
                                            onChange={(e) => setFuelLitres(e.target.value)}
                                            className="min-h-12 bg-white"
                                            required
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="fuel-cost">Cost (₹)</Label>
                                        <Input
                                            id="fuel-cost"
                                            type="number"
                                            value={fuelCostRupees}
                                            onChange={(e) => setFuelCostRupees(e.target.value)}
                                            className="min-h-12 bg-white"
                                            required
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="fuel-meter">Hour Meter</Label>
                                        <Input
                                            id="fuel-meter"
                                            type="number"
                                            step="0.1"
                                            value={fuelMeter}
                                            onChange={(e) => setFuelMeter(e.target.value)}
                                            className="min-h-12 bg-white"
                                            placeholder="Optional"
                                        />
                                    </div>
                                    <Button
                                        type="submit"
                                        className="min-h-12 bg-mustard text-base font-bold text-foreground hover:bg-mustard/85"
                                    >
                                        Save Diesel
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg font-bold text-foreground">Recent Diesel Fills</CardTitle>
                            </CardHeader>
                            <CardContent className="p-0">
                                <div className="divide-y divide-sage/60 md:hidden">
                                    {recent_fuel.length === 0 ? (
                                        <div className="px-4 py-8 text-center text-base text-muted-foreground">
                                            No diesel fills logged yet.
                                        </div>
                                    ) : (
                                        recent_fuel.map((log) => (
                                            <div key={log.id} className="space-y-2 p-4 text-base">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="min-w-0 font-semibold text-foreground">
                                                        {log.machine?.code} — {log.machine?.name}
                                                    </div>
                                                    <StatusMark
                                                        tone={log.anomaly_flagged ? 'alert' : 'done'}
                                                        icon={log.anomaly_flagged ? AlertTriangle : undefined}
                                                        className="shrink-0"
                                                    >
                                                        {log.anomaly_flagged ? 'Flagged' : 'Normal'}
                                                    </StatusMark>
                                                </div>
                                                <div className="flex items-center justify-between gap-3 tabular-nums text-muted-foreground">
                                                    <span>{log.litres.toFixed(1)} L</span>
                                                    <span className="font-semibold text-foreground">
                                                        {formatInr(log.cost_paise)}
                                                    </span>
                                                </div>
                                                {log.anomaly_flagged && log.anomaly_reason && (
                                                    <div className="text-base font-medium text-cherry">
                                                        {log.anomaly_reason}
                                                    </div>
                                                )}
                                            </div>
                                        ))
                                    )}
                                </div>

                                <div className="hidden md:block">
                                    <Table className="w-full table-fixed">
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead className="w-[24%] pl-6">Machine</TableHead>
                                                <TableHead className="w-[14%]">Litres</TableHead>
                                                <TableHead className="w-[16%]">Cost</TableHead>
                                                <TableHead className="w-[46%] pr-6">Check</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {recent_fuel.length === 0 ? (
                                                <TableRow>
                                                    <TableCell
                                                        colSpan={4}
                                                        className="py-8 text-center text-base text-muted-foreground"
                                                    >
                                                        No diesel fills logged yet.
                                                    </TableCell>
                                                </TableRow>
                                            ) : (
                                                recent_fuel.map((log) => (
                                                    <TableRow key={log.id}>
                                                        <TableCell className="pl-6 font-semibold">
                                                            {log.machine?.code} — {log.machine?.name}
                                                        </TableCell>
                                                        <TableCell className="tabular-nums">
                                                            {log.litres.toFixed(1)} L
                                                        </TableCell>
                                                        <TableCell className="tabular-nums">
                                                            {formatInr(log.cost_paise)}
                                                        </TableCell>
                                                        <TableCell className="pr-6 text-sm">
                                                            {log.anomaly_flagged ? (
                                                                <span className="inline-flex items-center gap-1.5 font-semibold text-cherry">
                                                                    <AlertTriangle className="size-4 shrink-0" />
                                                                    {log.anomaly_reason}
                                                                </span>
                                                            ) : (
                                                                <span className="text-leaf font-medium">Normal</span>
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
            </div>
        </AgriShell>
    );
}
