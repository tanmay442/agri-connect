import { router } from '@inertiajs/react';
import { ArrowDownLeft, ArrowUpRight, Wrench } from 'lucide-react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { DatePicker } from '@/components/DatePicker';
import { EmptyState } from '@/components/EmptyState';
import { StatusMark, statusLabel } from '@/components/StatusMark';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AgriShell } from '@/layouts/AgriShell';
import { formatInr, type Farmer, type Machine } from '@/types';

interface ToolLoanRow {
    id: number;
    machine_id: number;
    farmer_id: number;
    daily_rate_paise: number;
    deposit_paise: number;
    due_date: string;
    condition_out: string;
    condition_in: string | null;
    late_days: number;
    late_fee_paise: number;
    damage_deduction_paise: number;
    refund_paise: number;
    status: string;
    machine?: Machine | null;
    farmer?: Farmer | null;
}

interface Props {
    tools: Machine[];
    farmers: Farmer[];
    loans: ToolLoanRow[];
}

function tomorrowIso(): string {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
}

export default function ToolsIndex({ tools, farmers, loans }: Props) {
    const [lang, setLang] = useState<'hi' | 'en'>('en');

    const availableTools = tools.filter((t) => t.status === 'available');
    const [machineId, setMachineId] = useState<string>(availableTools[0]?.id ? String(availableTools[0].id) : '');
    const [farmerId, setFarmerId] = useState<string>(farmers[0]?.id ? String(farmers[0].id) : '');
    const [dueDate, setDueDate] = useState<string>(tomorrowIso());
    const [conditionOut, setConditionOut] = useState('good');

    const [checkinLoanId, setCheckinLoanId] = useState<number | null>(null);
    const [conditionIn, setConditionIn] = useState('good');
    const [lateDays, setLateDays] = useState('0');
    const [damageRupees, setDamageRupees] = useState('0');

    const handleCheckout = (e: FormEvent) => {
        e.preventDefault();
        if (!machineId || !farmerId) return;
        router.post('/tools/checkout', {
            machine_id: Number(machineId),
            farmer_id: Number(farmerId),
            due_date: dueDate,
            condition_out: conditionOut,
        });
    };

    const handleCheckin = (loanId: number) => {
        router.post(
            `/tools/${loanId}/checkin`,
            {
                condition_in: conditionIn,
                late_days: Number.parseInt(lateDays, 10) || 0,
                damage_deduction_paise: Math.round((Number.parseFloat(damageRupees) || 0) * 100),
            },
            {
                onSuccess: () => setCheckinLoanId(null),
            },
        );
    };

    return (
        <AgriShell
            title={lang === 'hi' ? 'छोटे औज़ार — स्प्रेयर व वाटर पंप' : 'Small Tools Checkout & Checkin'}
            subtitle="₹300/day rental · ₹1,000 refundable deposit · automatic late fees & damage deduction"
            lang={lang}
            onLangChange={setLang}
        >
            <div className="space-y-8">
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-lg">
                            <ArrowUpRight className="size-5 text-leaf" />
                            <span>Check Out Small Tool (₹300/day + ₹1,000 Deposit)</span>
                        </CardTitle>
                        <CardDescription>
                            Available right now: {availableTools.length} of {tools.length} small tools.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {availableTools.length === 0 ? (
                            <EmptyState
                                title="All small tools are currently on loan"
                                description="Check in a returned sprayer or water pump below to make it available."
                            />
                        ) : (
                            <form onSubmit={handleCheckout} className="grid grid-cols-1 gap-4 md:grid-cols-5 items-end">
                                <div className="space-y-1.5">
                                    <Label>Tool</Label>
                                    <Select value={machineId} onValueChange={(v) => v && setMachineId(v)}>
                                        <SelectTrigger className="min-h-12 w-full bg-white text-base">
                                            <SelectValue placeholder="Choose tool" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {availableTools.map((t) => (
                                                <SelectItem key={t.id} value={String(t.id)}>
                                                    {t.code} — {t.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Farmer</Label>
                                    <Select value={farmerId} onValueChange={(v) => v && setFarmerId(v)}>
                                        <SelectTrigger className="min-h-12 w-full bg-white text-base">
                                            <SelectValue placeholder="Choose farmer" />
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
                                    <Label>Due Date</Label>
                                    <DatePicker value={dueDate} onChange={setDueDate} />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="cond-out">Condition Out</Label>
                                    <Input
                                        id="cond-out"
                                        value={conditionOut}
                                        onChange={(e) => setConditionOut(e.target.value)}
                                        className="min-h-12 bg-white text-base"
                                    />
                                </div>
                                <Button
                                    type="submit"
                                    size="lg"
                                    className="min-h-12 w-full bg-mustard text-base font-bold text-teal md:w-auto"
                                >
                                    Check Out
                                </Button>
                            </form>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-lg">
                            <Wrench className="size-5 text-leaf" />
                            <span>Active & Returned Small Tool Loans</span>
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                        {loans.length === 0 ? (
                            <EmptyState
                                title="No tool loans yet"
                                description="Check out a power sprayer or diesel water pump above."
                            />
                        ) : (
                            <>
                                <div className="divide-y divide-sage/60 md:hidden">
                                    {loans.map((loan) => (
                                        <div key={loan.id} className="space-y-3 p-4 text-base">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="font-semibold text-foreground">
                                                        {loan.machine?.code} — {loan.machine?.name}
                                                    </div>
                                                    <div className="text-base text-muted-foreground">
                                                        {loan.farmer?.name ?? 'Farmer'}
                                                    </div>
                                                </div>
                                                <StatusMark
                                                    tone={loan.status === 'returned' ? 'done' : 'pending'}
                                                    className="shrink-0"
                                                >
                                                    {statusLabel(loan.status, lang)}
                                                </StatusMark>
                                            </div>

                                            <div className="grid grid-cols-2 gap-3 rounded-md bg-background p-3 text-base tabular-nums">
                                                <div>
                                                    <div className="text-sm text-muted-foreground">Due</div>
                                                    <div className="font-medium">{loan.due_date}</div>
                                                </div>
                                                <div>
                                                    <div className="text-sm text-muted-foreground">Deposit</div>
                                                    <div className="font-medium">{formatInr(loan.deposit_paise)}</div>
                                                </div>
                                            </div>

                                            <div className="text-base tabular-nums">
                                                {loan.status === 'returned' ? (
                                                    <div className="space-y-1">
                                                        <div className="text-muted-foreground">
                                                            Late ({loan.late_days}d): {formatInr(loan.late_fee_paise)} ·
                                                            Damage: {formatInr(loan.damage_deduction_paise)}
                                                        </div>
                                                        <div className="font-bold text-leaf">
                                                            Refunded: {formatInr(loan.refund_paise)}
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="text-muted-foreground">
                                                        Condition out: {loan.condition_out}
                                                    </div>
                                                )}
                                            </div>

                                            {loan.status === 'returned' ? (
                                                <div className="text-base text-muted-foreground">Settled</div>
                                            ) : checkinLoanId === loan.id ? (
                                                <div className="space-y-2.5 rounded-lg border border-sage bg-background p-3">
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <Input
                                                            type="number"
                                                            min={0}
                                                            placeholder="Late days"
                                                            value={lateDays}
                                                            onChange={(e) => setLateDays(e.target.value)}
                                                            className="min-h-12 bg-white text-base"
                                                        />
                                                        <Input
                                                            type="number"
                                                            min={0}
                                                            placeholder="Damage ₹"
                                                            value={damageRupees}
                                                            onChange={(e) => setDamageRupees(e.target.value)}
                                                            className="min-h-12 bg-white text-base"
                                                        />
                                                    </div>
                                                    <Input
                                                        placeholder="Return condition"
                                                        value={conditionIn}
                                                        onChange={(e) => setConditionIn(e.target.value)}
                                                        className="min-h-12 bg-white text-base"
                                                    />
                                                    <div className="flex flex-col gap-2">
                                                        <Button
                                                            type="button"
                                                            onClick={() => handleCheckin(loan.id)}
                                                            className="min-h-12 w-full bg-leaf text-base font-bold text-white"
                                                        >
                                                            Confirm Return
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            onClick={() => setCheckinLoanId(null)}
                                                            className="min-h-12 w-full bg-white text-base"
                                                        >
                                                            Cancel
                                                        </Button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    onClick={() => {
                                                        setCheckinLoanId(loan.id);
                                                        setLateDays('0');
                                                        setDamageRupees('0');
                                                    }}
                                                    className="min-h-12 w-full bg-leaf text-base font-bold text-white"
                                                >
                                                    <ArrowDownLeft className="size-5" />
                                                    <span>Check In</span>
                                                </Button>
                                            )}
                                        </div>
                                    ))}
                                </div>

                                <div className="hidden md:block">
                                    <Table className="w-full table-fixed">
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead className="w-[22%] pl-6">Tool / Farmer</TableHead>
                                                <TableHead className="w-[16%]">Due / Deposit</TableHead>
                                                <TableHead className="w-[24%]">Late Fee & Refund</TableHead>
                                                <TableHead className="w-[12%]">Status</TableHead>
                                                <TableHead className="w-[26%] pr-6">Check In</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {loans.map((loan) => (
                                                <TableRow key={loan.id}>
                                                    <TableCell className="pl-6">
                                                        <div className="font-semibold">
                                                            {loan.machine?.code} — {loan.machine?.name}
                                                        </div>
                                                        <div className="text-sm text-muted-foreground">
                                                            {loan.farmer?.name ?? 'Farmer'}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-sm tabular-nums">
                                                        <div>Due: {loan.due_date}</div>
                                                        <div className="text-muted-foreground">
                                                            Deposit: {formatInr(loan.deposit_paise)}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-sm tabular-nums">
                                                        {loan.status === 'returned' ? (
                                                            <>
                                                                <div>
                                                                    Late ({loan.late_days}d):{' '}
                                                                    {formatInr(loan.late_fee_paise)} · Damage:{' '}
                                                                    {formatInr(loan.damage_deduction_paise)}
                                                                </div>
                                                                <div className="font-bold text-leaf">
                                                                    Refunded: {formatInr(loan.refund_paise)}
                                                                </div>
                                                            </>
                                                        ) : (
                                                            <span className="text-muted-foreground">
                                                                Condition out: {loan.condition_out}
                                                            </span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        <StatusMark
                                                            tone={loan.status === 'returned' ? 'done' : 'pending'}
                                                        >
                                                            {statusLabel(loan.status, lang)}
                                                        </StatusMark>
                                                    </TableCell>
                                                    <TableCell className="pr-6">
                                                        {loan.status === 'returned' ? (
                                                            <span className="text-xs text-muted-foreground">
                                                                Settled
                                                            </span>
                                                        ) : checkinLoanId === loan.id ? (
                                                            <div className="space-y-2 rounded-lg border border-sage bg-background p-3">
                                                                <div className="grid grid-cols-2 gap-2">
                                                                    <Input
                                                                        type="number"
                                                                        min={0}
                                                                        placeholder="Late days"
                                                                        value={lateDays}
                                                                        onChange={(e) => setLateDays(e.target.value)}
                                                                        className="bg-white"
                                                                    />
                                                                    <Input
                                                                        type="number"
                                                                        min={0}
                                                                        placeholder="Damage ₹"
                                                                        value={damageRupees}
                                                                        onChange={(e) =>
                                                                            setDamageRupees(e.target.value)
                                                                        }
                                                                        className="bg-white"
                                                                    />
                                                                </div>
                                                                <Input
                                                                    placeholder="Return condition"
                                                                    value={conditionIn}
                                                                    onChange={(e) => setConditionIn(e.target.value)}
                                                                    className="bg-white"
                                                                />
                                                                <div className="flex gap-2">
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        onClick={() => handleCheckin(loan.id)}
                                                                        className="bg-leaf text-white font-semibold"
                                                                    >
                                                                        Confirm Return
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={() => setCheckinLoanId(null)}
                                                                    >
                                                                        Cancel
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                onClick={() => {
                                                                    setCheckinLoanId(loan.id);
                                                                    setLateDays('0');
                                                                    setDamageRupees('0');
                                                                }}
                                                                className="bg-leaf text-white font-semibold"
                                                            >
                                                                <ArrowDownLeft className="size-4" />
                                                                <span>Check In</span>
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
        </AgriShell>
    );
}
