import { router } from '@inertiajs/react';
import { AlertTriangle, CheckCircle2, Package, Wrench } from 'lucide-react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { StatusMark, statusLabel } from '@/components/StatusMark';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useSection } from '@/hooks/use-section';
import { AgriShell } from '@/layouts/AgriShell';
import { formatInr, type Machine } from '@/types';

interface TicketRow {
    id: number;
    machine_id: number;
    ticket_type: string;
    issue: string;
    status: string;
    affected_bookings_count: number;
    farmer_alert_hi: string | null;
    resolution_notes: string | null;
    machine?: Machine | null;
}

interface SparePartRow {
    id: number;
    sku: string;
    name: string;
    quantity_on_hand: number;
    reorder_level: number;
    unit_cost_paise: number;
}

interface Props {
    machines: Machine[];
    tickets: TicketRow[];
    spare_parts: SparePartRow[];
}

const SECTIONS = ['tickets', 'parts'] as const;

export default function MaintenanceIndex({ machines, tickets, spare_parts }: Props) {
    const [lang, setLang] = useState<'hi' | 'en'>('en');
    const section = useSection(SECTIONS, 'tickets');

    const [machineId, setMachineId] = useState<string>(machines[0]?.id ? String(machines[0].id) : '');
    const [ticketType, setTicketType] = useState('breakdown');
    const [issue, setIssue] = useState('Hydraulic hose leak in field');

    const [sku, setSku] = useState('');
    const [partName, setPartName] = useState('');
    const [qty, setQty] = useState('5');
    const [costRupees, setCostRupees] = useState('650');

    const serviceDueMachines = machines.filter((m) => m.engine_hours >= (m.next_service_at_hours || 250) - 25);

    const handleReport = (e: FormEvent) => {
        e.preventDefault();
        if (!machineId || !issue.trim()) return;
        router.post(
            '/maintenance/breakdown',
            { machine_id: Number(machineId), ticket_type: ticketType, issue: issue.trim() },
            { preserveUrl: true },
        );
    };

    const handleRepair = (id: number) => {
        router.post(
            `/maintenance/${id}/repair`,
            { resolution_notes: 'Repaired and verified by Mechanic' },
            { preserveUrl: true },
        );
    };

    const handleStorePart = (e: FormEvent) => {
        e.preventDefault();
        if (!sku.trim() || !partName.trim()) return;
        router.post(
            '/maintenance/parts',
            {
                sku: sku.trim(),
                name: partName.trim(),
                quantity_on_hand: Number.parseInt(qty, 10) || 0,
                unit_cost_paise: Math.round((Number.parseFloat(costRupees) || 0) * 100),
            },
            {
                preserveUrl: true,
                onSuccess: () => {
                    setSku('');
                    setPartName('');
                },
            },
        );
    };

    return (
        <AgriShell
            title={
                section === 'parts'
                    ? lang === 'hi'
                        ? 'स्पेयर पार्ट्स स्टॉक'
                        : 'Spare Parts Inventory'
                    : lang === 'hi'
                      ? 'मरम्मत व 1-टैप खराबी रिपोर्ट'
                      : 'Maintenance & 1-Tap Breakdown'
            }
            subtitle="Engine-hour service alerts, 1-tap breakdown routing to Mechanic, affected farmer notices, and spare parts"
            lang={lang}
            onLangChange={setLang}
        >
            {section === 'tickets' ? (
                <div className="space-y-8">
                    {serviceDueMachines.length > 0 && (
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg text-cherry">
                                    <AlertTriangle className="size-5" />
                                    <span>Engine-Hour Service Due Soon ({serviceDueMachines.length})</span>
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                {serviceDueMachines.map((m) => (
                                    <div
                                        key={m.id}
                                        className="rounded-lg border border-cherry/40 bg-background p-3 text-sm"
                                    >
                                        <div className="font-bold">
                                            {m.code} — {m.name}
                                        </div>
                                        <div className="text-muted-foreground tabular-nums">
                                            Engine: {m.engine_hours.toFixed(0)}h / Due at{' '}
                                            {m.next_service_at_hours || 250}h
                                        </div>
                                    </div>
                                ))}
                            </CardContent>
                        </Card>
                    )}

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Wrench className="size-5 text-cherry" />
                                <span>1-Tap Breakdown / Service Report to Mechanic</span>
                            </CardTitle>
                            <CardDescription>
                                Marks the machine as breakdown immediately, counts affected scheduled bookings, and
                                prepares a Hindi farmer notice.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={handleReport} className="grid grid-cols-1 gap-4 md:grid-cols-4 items-end">
                                <div className="space-y-1.5">
                                    <Label>Machine</Label>
                                    <Select value={machineId} onValueChange={(v) => v && setMachineId(v)}>
                                        <SelectTrigger className="min-h-12 w-full bg-white text-base">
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
                                    <Label>Type</Label>
                                    <Select value={ticketType} onValueChange={(v) => v && setTicketType(v)}>
                                        <SelectTrigger className="min-h-12 w-full bg-white text-base">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="breakdown">Urgent Breakdown</SelectItem>
                                            <SelectItem value="service">Routine Service</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="issue-text">Issue</Label>
                                    <Input
                                        id="issue-text"
                                        value={issue}
                                        onChange={(e) => setIssue(e.target.value)}
                                        className="min-h-12 bg-white text-base"
                                        required
                                    />
                                </div>
                                <Button
                                    type="submit"
                                    size="lg"
                                    className="min-h-12 w-full bg-cherry text-base font-bold text-white hover:bg-cherry/90 md:w-auto"
                                >
                                    Report Breakdown
                                </Button>
                            </form>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Repair Queue</CardTitle>
                        </CardHeader>
                        <CardContent className="p-0">
                            {tickets.length === 0 ? (
                                <EmptyState
                                    title="All machines healthy"
                                    description="No open breakdown or service tickets right now."
                                />
                            ) : (
                                <>
                                    <div className="divide-y divide-sage/60 md:hidden">
                                        {tickets.map((t) => (
                                            <div key={t.id} className="space-y-3 p-4 text-base">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <div className="font-semibold text-foreground">
                                                            {t.machine?.code} — {t.machine?.name}
                                                        </div>
                                                        <div className="font-mono text-sm uppercase text-muted-foreground">
                                                            {t.ticket_type} · {t.affected_bookings_count} affected
                                                        </div>
                                                    </div>
                                                    <StatusMark
                                                        tone={t.status === 'repaired' ? 'done' : 'alert'}
                                                        className="shrink-0"
                                                    >
                                                        {statusLabel(t.status, lang)}
                                                    </StatusMark>
                                                </div>

                                                <div className="space-y-1">
                                                    <div className="font-medium text-foreground">{t.issue}</div>
                                                    {t.farmer_alert_hi && (
                                                        <div className="text-base text-muted-foreground">
                                                            {t.farmer_alert_hi}
                                                        </div>
                                                    )}
                                                </div>

                                                {t.status === 'repaired' ? (
                                                    <div className="text-base text-muted-foreground">
                                                        {t.resolution_notes ?? 'Repaired'}
                                                    </div>
                                                ) : (
                                                    <Button
                                                        type="button"
                                                        size="lg"
                                                        onClick={() => handleRepair(t.id)}
                                                        className="min-h-12 w-full bg-leaf text-base font-bold text-white hover:bg-leaf/90"
                                                    >
                                                        <CheckCircle2 className="size-5" />
                                                        <span>Mark Repaired</span>
                                                    </Button>
                                                )}
                                            </div>
                                        ))}
                                    </div>

                                    <div className="hidden md:block">
                                        <Table className="w-full table-fixed">
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead className="w-[20%] pl-6">Machine</TableHead>
                                                    <TableHead className="w-[40%]">Issue & Farmer Alert</TableHead>
                                                    <TableHead className="w-[16%]">Status</TableHead>
                                                    <TableHead className="w-[24%] pr-6">Mechanic Action</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {tickets.map((t) => (
                                                    <TableRow key={t.id}>
                                                        <TableCell className="pl-6">
                                                            <div className="font-semibold">
                                                                {t.machine?.code} — {t.machine?.name}
                                                            </div>
                                                            <div className="text-xs font-mono uppercase text-muted-foreground">
                                                                {t.ticket_type} · {t.affected_bookings_count} affected
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="text-sm">
                                                            <div className="font-medium">{t.issue}</div>
                                                            {t.farmer_alert_hi && (
                                                                <div className="mt-1 text-xs text-muted-foreground">
                                                                    {t.farmer_alert_hi}
                                                                </div>
                                                            )}
                                                        </TableCell>
                                                        <TableCell>
                                                            <StatusMark
                                                                tone={t.status === 'repaired' ? 'done' : 'alert'}
                                                            >
                                                                {statusLabel(t.status, lang)}
                                                            </StatusMark>
                                                        </TableCell>
                                                        <TableCell className="pr-6">
                                                            {t.status === 'repaired' ? (
                                                                <span className="text-xs text-muted-foreground">
                                                                    {t.resolution_notes ?? 'Repaired'}
                                                                </span>
                                                            ) : (
                                                                <Button
                                                                    type="button"
                                                                    size="lg"
                                                                    onClick={() => handleRepair(t.id)}
                                                                    className="bg-leaf text-white font-bold hover:bg-leaf/90"
                                                                >
                                                                    <CheckCircle2 className="size-4" />
                                                                    <span>Mark Repaired</span>
                                                                </Button>
                                                            )}
                                                        </TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    </div>
                                </>
                            )}
                        </CardContent>
                    </Card>
                </div>
            ) : (
                <div className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Package className="size-5 text-leaf" />
                                <span>Add or Restock Spare Part</span>
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <form
                                onSubmit={handleStorePart}
                                className="grid grid-cols-1 gap-4 md:grid-cols-5 items-end"
                            >
                                <Input
                                    placeholder="SKU (e.g. SP-OIL-01)"
                                    value={sku}
                                    onChange={(e) => setSku(e.target.value)}
                                    className="min-h-12 bg-white text-base"
                                    required
                                />
                                <Input
                                    placeholder="Part name"
                                    value={partName}
                                    onChange={(e) => setPartName(e.target.value)}
                                    className="min-h-12 bg-white text-base md:col-span-2"
                                    required
                                />
                                <div className="grid grid-cols-2 gap-2">
                                    <Input
                                        type="number"
                                        placeholder="Qty"
                                        value={qty}
                                        onChange={(e) => setQty(e.target.value)}
                                        className="min-h-12 bg-white text-base"
                                    />
                                    <Input
                                        type="number"
                                        placeholder="₹"
                                        value={costRupees}
                                        onChange={(e) => setCostRupees(e.target.value)}
                                        className="min-h-12 bg-white text-base"
                                    />
                                </div>
                                <Button
                                    type="submit"
                                    size="lg"
                                    className="min-h-12 w-full bg-mustard text-base font-bold text-teal md:w-auto"
                                >
                                    Save Part
                                </Button>
                            </form>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Spare Parts Stock</CardTitle>
                        </CardHeader>
                        <CardContent className="p-0">
                            <div className="divide-y divide-sage/60 md:hidden">
                                {spare_parts.map((p) => {
                                    const low = p.quantity_on_hand <= p.reorder_level;
                                    return (
                                        <div key={p.id} className="space-y-2 p-4 text-base">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="font-semibold text-foreground">{p.name}</div>
                                                    <div className="font-mono text-sm text-muted-foreground">
                                                        {p.sku}
                                                    </div>
                                                </div>
                                                <StatusMark tone={low ? 'alert' : 'done'} className="shrink-0">
                                                    {low ? 'Low Stock' : 'OK'}
                                                </StatusMark>
                                            </div>
                                            <div className="flex items-center justify-between gap-3 tabular-nums">
                                                <span className="text-muted-foreground">
                                                    On hand:{' '}
                                                    <strong className="text-foreground">{p.quantity_on_hand}</strong>
                                                </span>
                                                <span className="font-semibold text-foreground">
                                                    {formatInr(p.unit_cost_paise)}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="hidden md:block">
                                <Table className="w-full table-fixed">
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-[18%] pl-6">SKU</TableHead>
                                            <TableHead className="w-[38%]">Part</TableHead>
                                            <TableHead className="w-[14%]">On Hand</TableHead>
                                            <TableHead className="w-[14%]">Unit Cost</TableHead>
                                            <TableHead className="w-[16%] pr-6">Stock</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {spare_parts.map((p) => {
                                            const low = p.quantity_on_hand <= p.reorder_level;
                                            return (
                                                <TableRow key={p.id}>
                                                    <TableCell className="pl-6 font-mono text-xs">{p.sku}</TableCell>
                                                    <TableCell className="font-medium">{p.name}</TableCell>
                                                    <TableCell className="tabular-nums font-bold">
                                                        {p.quantity_on_hand}
                                                    </TableCell>
                                                    <TableCell className="tabular-nums">
                                                        {formatInr(p.unit_cost_paise)}
                                                    </TableCell>
                                                    <TableCell className="pr-6">
                                                        <StatusMark tone={low ? 'alert' : 'done'}>
                                                            {low ? 'Low Stock' : 'OK'}
                                                        </StatusMark>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            )}
        </AgriShell>
    );
}
