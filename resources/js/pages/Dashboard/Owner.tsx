import { router, usePage } from '@inertiajs/react';
import { BarChart3, Download, Plus, Printer } from 'lucide-react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { DatePicker } from '@/components/DatePicker';
import { EmptyState } from '@/components/EmptyState';
import { StatusMark, statusLabel } from '@/components/StatusMark';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useSection } from '@/hooks/use-section';
import { AgriShell } from '@/layouts/AgriShell';
import {
    formatInr,
    type FinancialEntry,
    type Machine,
    type Operator,
    type OperatorPayRow,
    type SharedProps,
} from '@/types';

interface MachineFinanceRow {
    code: string;
    name: string;
    category: string;
    income_paise: number;
    cost_paise: number;
    busy_hours: number;
    idle_hours: number;
}

interface VillageDueRow {
    village_name: string;
    farmers_with_dues: number;
    dues_paise: number;
}

interface Props {
    period: 'today' | 'week' | 'season';
    summary: {
        total_income_paise: number;
        total_collected_paise: number;
        total_cost_paise: number;
        net_margin_paise: number;
        total_dues_paise: number;
        total_subsidy_paise: number;
    };
    machine_rows: MachineFinanceRow[];
    village_dues: VillageDueRow[];
    operator_pay: OperatorPayRow[];
    entries: FinancialEntry[];
    machines: Machine[];
    operators: Operator[];
}

const SECTIONS = ['overview', 'dues', 'entries'] as const;

const financeChartConfig: ChartConfig = {
    income: { label: 'Income (₹)', color: '#2F6B54' },
    cost: { label: 'Cost (₹)', color: '#A8432F' },
};

const utilChartConfig: ChartConfig = {
    busy: { label: 'Busy hrs', color: '#2F6B54' },
    idle: { label: 'Idle hrs', color: '#95B08C' },
};

function todayIso(): string {
    return new Date().toISOString().slice(0, 10);
}

const ENTRY_TYPE_LABEL: Record<string, string> = {
    tractor_emi: 'Tractor EMI',
    operator_pay: 'Operator pay',
    subsidy_claim: '40% subsidy claim',
    other_expense: 'Other expense',
};

const PERIOD_LABEL: Record<'today' | 'week' | 'season', string> = {
    today: 'Today',
    week: 'This week',
    season: 'Full season',
};

function compactInr(rupees: number): string {
    if (Math.abs(rupees) >= 100_000) return `₹${(rupees / 100_000).toFixed(1)}L`;
    if (Math.abs(rupees) >= 1_000) return `₹${Math.round(rupees / 1_000)}k`;
    return `₹${rupees}`;
}

export default function OwnerDashboard({
    period,
    summary,
    machine_rows,
    village_dues,
    operator_pay,
    entries,
    machines,
    operators,
}: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>('en');
    const section = useSection(SECTIONS, 'overview');
    const isOwner = user?.role === 'owner';

    // Financial entry form state
    const [entryType, setEntryType] = useState('tractor_emi');
    const [machineId, setMachineId] = useState<string>('none');
    const [operatorId, setOperatorId] = useState<string>('none');
    const [title, setTitle] = useState('Mahindra Arjun TR-01 Monthly EMI');
    const [amountRupees, setAmountRupees] = useState('18500');
    const [subsidyPct, setSubsidyPct] = useState('40');
    const [claimStatus, setClaimStatus] = useState('pending');
    const [entryDate, setEntryDate] = useState(todayIso());

    const switchPeriod = (nextPeriod: 'today' | 'week' | 'season') => {
        router.get('/dashboard', { period: nextPeriod, section }, { preserveState: true });
    };

    const handleStoreEntry = (e: FormEvent) => {
        e.preventDefault();
        const amountPaise = Math.round((Number.parseFloat(amountRupees) || 0) * 100);
        if (amountPaise <= 0 || !title.trim()) return;
        router.post(
            '/dashboard/entries',
            {
                entry_type: entryType,
                machine_id: machineId !== 'none' ? Number(machineId) : null,
                operator_id: operatorId !== 'none' ? Number(operatorId) : null,
                title: title.trim(),
                amount_paise: amountPaise,
                subsidy_percent: entryType === 'subsidy_claim' ? Number(subsidyPct) || 40 : null,
                claim_status: claimStatus,
                entry_date: entryDate,
            },
            {
                preserveUrl: true,
                onSuccess: () => setTitle(''),
            },
        );
    };

    const chartData = machine_rows.slice(0, 10).map((m) => ({
        code: m.code,
        income: Math.round(m.income_paise / 100),
        cost: Math.round(m.cost_paise / 100),
        busy: Number(m.busy_hours.toFixed(1)),
        idle: Number(m.idle_hours.toFixed(1)),
    }));

    const pageTitle =
        section === 'dues'
            ? lang === 'hi'
                ? 'गाँव अनुसार बकाया खाता'
                : 'Outstanding Khata by Village'
            : section === 'entries'
              ? lang === 'hi'
                  ? 'ऑपरेटर वेतन, EMI व 40% हार्वेस्टर सब्सिडी'
                  : 'Operator Pay, Tractor EMIs & 40% Harvester Subsidy'
              : lang === 'hi'
                ? 'मालिक वित्तीय डैशबोर्ड'
                : 'Owner Financial Dashboard';

    return (
        <AgriShell
            title={pageTitle}
            subtitle={`${PERIOD_LABEL[period]} · machine P&L, fleet hours, village dues, and subsidies.`}
            lang={lang}
            onLangChange={setLang}
            actions={
                <div className="flex flex-wrap items-center gap-2">
                    <a
                        href={`/dashboard/export.csv?period=${period}`}
                        className="inline-flex min-h-12 items-center gap-2 rounded-md bg-mustard px-5 text-base font-bold text-teal hover:bg-mustard/90"
                    >
                        <Download className="size-4" />
                        <span>Export CSV</span>
                    </a>
                    <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        onClick={() => window.print()}
                        className="bg-card"
                    >
                        <Printer className="size-4" />
                        <span>Print / PDF</span>
                    </Button>
                </div>
            }
        >
            {section === 'overview' && (
                <div className="space-y-8">
                    {/* Period selector */}
                    <div className="flex items-center gap-2">
                        {(['today', 'week', 'season'] as const).map((p) => (
                            <Button
                                key={p}
                                type="button"
                                variant={period === p ? 'default' : 'outline'}
                                onClick={() => switchPeriod(p)}
                                className={
                                    period === p ? 'bg-teal text-background font-bold' : 'bg-card text-foreground'
                                }
                            >
                                {p === 'today' ? 'Today' : p === 'week' ? 'This Week' : 'Full Season'}
                            </Button>
                        ))}
                    </div>

                    {/* High-signal financial KPI strip */}
                    <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
                        <Card>
                            <CardHeader className="pb-2">
                                <CardDescription>Total Revenue (0% GST)</CardDescription>
                                <CardTitle className="text-3xl font-bold tabular-nums text-leaf">
                                    {formatInr(summary.total_income_paise)}
                                </CardTitle>
                            </CardHeader>
                        </Card>
                        <Card>
                            <CardHeader className="pb-2">
                                <CardDescription>Total Fuel, EMI & Pay Costs</CardDescription>
                                <CardTitle className="text-3xl font-bold tabular-nums text-cherry">
                                    {formatInr(summary.total_cost_paise)}
                                </CardTitle>
                            </CardHeader>
                        </Card>
                        <Card>
                            <CardHeader className="pb-2">
                                <CardDescription>Net Margin</CardDescription>
                                <CardTitle className="text-3xl font-bold tabular-nums">
                                    {formatInr(summary.net_margin_paise)}
                                </CardTitle>
                            </CardHeader>
                        </Card>
                        <Card>
                            <CardHeader className="pb-2">
                                <CardDescription>Collected Cash / UPI</CardDescription>
                                <CardTitle className="text-2xl font-bold tabular-nums text-leaf">
                                    {formatInr(summary.total_collected_paise)}
                                </CardTitle>
                            </CardHeader>
                        </Card>
                        <Card>
                            <CardHeader className="pb-2">
                                <CardDescription>Outstanding Khata Dues</CardDescription>
                                <CardTitle className="text-2xl font-bold tabular-nums text-cherry">
                                    {formatInr(summary.total_dues_paise)}
                                </CardTitle>
                            </CardHeader>
                        </Card>
                        <Card>
                            <CardHeader className="pb-2">
                                <CardDescription>40% Harvester Subsidy Claims</CardDescription>
                                <CardTitle className="text-2xl font-bold tabular-nums">
                                    {formatInr(summary.total_subsidy_paise)}
                                </CardTitle>
                            </CardHeader>
                        </Card>
                    </div>

                    {/* Charts: Income vs Cost + Idle vs Busy */}
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg">
                                    <BarChart3 className="size-5 text-leaf" />
                                    <span>Income vs Cost per Machine (₹)</span>
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <ChartContainer config={financeChartConfig} className="h-72 w-full">
                                    <BarChart data={chartData}>
                                        <CartesianGrid vertical={false} stroke="#95B08C" strokeOpacity={0.35} />
                                        <XAxis
                                            dataKey="code"
                                            tickLine={false}
                                            axisLine={false}
                                            interval={0}
                                            tickMargin={8}
                                        />
                                        <YAxis
                                            tickLine={false}
                                            axisLine={false}
                                            width={64}
                                            tickFormatter={compactInr}
                                        />
                                        <ChartTooltip content={<ChartTooltipContent />} />
                                        <Bar dataKey="income" fill="#2F6B54" radius={[4, 4, 0, 0]} />
                                        <Bar dataKey="cost" fill="#A8432F" radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ChartContainer>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg">
                                    Busy vs Idle Fleet Hours ({PERIOD_LABEL[period].toLowerCase()})
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <ChartContainer config={utilChartConfig} className="h-72 w-full">
                                    <BarChart data={chartData}>
                                        <CartesianGrid vertical={false} stroke="#95B08C" strokeOpacity={0.35} />
                                        <XAxis
                                            dataKey="code"
                                            tickLine={false}
                                            axisLine={false}
                                            interval={0}
                                            tickMargin={8}
                                        />
                                        <YAxis tickLine={false} axisLine={false} width={40} />
                                        <ChartTooltip content={<ChartTooltipContent />} />
                                        <Bar dataKey="busy" stackId="h" fill="#2F6B54" radius={[0, 0, 0, 0]} />
                                        <Bar dataKey="idle" stackId="h" fill="#95B08C" radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ChartContainer>
                            </CardContent>
                        </Card>
                    </div>
                </div>
            )}

            {section === 'dues' && (
                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg">Outstanding Khata by Village</CardTitle>
                        <CardDescription className="text-base">
                            Grouped by village for cash and UPI collection runs.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                        {village_dues.length === 0 ? (
                            <EmptyState title="Zero outstanding dues" description="Every village account is settled." />
                        ) : (
                            <Table className="w-full table-fixed">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[45%] pl-6">Village</TableHead>
                                        <TableHead className="w-[25%]">Farmers with Dues</TableHead>
                                        <TableHead className="w-[30%] pr-6">Total Outstanding</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {village_dues.map((v) => (
                                        <TableRow key={v.village_name}>
                                            <TableCell className="pl-6 font-semibold">{v.village_name}</TableCell>
                                            <TableCell className="tabular-nums">{v.farmers_with_dues}</TableCell>
                                            <TableCell className="pr-6 font-bold tabular-nums text-cherry">
                                                {formatInr(v.dues_paise)}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        )}
                    </CardContent>
                </Card>
            )}

            {section === 'entries' && (
                <div className="space-y-6">
                    {isOwner && (
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg">Record EMI, Operator Pay, or Subsidy</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <form onSubmit={handleStoreEntry} className="space-y-4">
                                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                                        <div className="space-y-1.5">
                                            <Label>Entry Type</Label>
                                            <Select value={entryType} onValueChange={(v) => v && setEntryType(v)}>
                                                <SelectTrigger className="w-full bg-white">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="tractor_emi">Tractor EMI</SelectItem>
                                                    <SelectItem value="operator_pay">Operator Pay</SelectItem>
                                                    <SelectItem value="subsidy_claim">
                                                        40% Harvester Subsidy Claim
                                                    </SelectItem>
                                                    <SelectItem value="other_expense">Other Expense</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="fin-title">Title</Label>
                                            <Input
                                                id="fin-title"
                                                value={title}
                                                onChange={(e) => setTitle(e.target.value)}
                                                className="bg-white"
                                                required
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="fin-amt">Amount (₹)</Label>
                                            <Input
                                                id="fin-amt"
                                                type="number"
                                                value={amountRupees}
                                                onChange={(e) => setAmountRupees(e.target.value)}
                                                className="bg-white"
                                                required
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                                        <div className="space-y-1.5">
                                            <Label>Machine (optional)</Label>
                                            <Select value={machineId} onValueChange={(v) => v && setMachineId(v)}>
                                                <SelectTrigger className="w-full bg-white">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="none">None</SelectItem>
                                                    {machines.map((m) => (
                                                        <SelectItem key={m.id} value={String(m.id)}>
                                                            {m.code} — {m.name}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label>Operator (optional)</Label>
                                            <Select value={operatorId} onValueChange={(v) => v && setOperatorId(v)}>
                                                <SelectTrigger className="w-full bg-white">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="none">None</SelectItem>
                                                    {operators.map((op) => (
                                                        <SelectItem key={op.id} value={String(op.id)}>
                                                            {op.name}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label>Status</Label>
                                            <Select value={claimStatus} onValueChange={(v) => v && setClaimStatus(v)}>
                                                <SelectTrigger className="w-full bg-white">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="recorded">Recorded</SelectItem>
                                                    <SelectItem value="pending">Pending</SelectItem>
                                                    <SelectItem value="approved">Approved</SelectItem>
                                                    <SelectItem value="received">Received</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label>Date</Label>
                                            <DatePicker value={entryDate} onChange={setEntryDate} />
                                        </div>
                                    </div>

                                    {entryType === 'subsidy_claim' && (
                                        <div className="max-w-xs space-y-1.5">
                                            <Label htmlFor="sub-pct">SMAM Subsidy %</Label>
                                            <Input
                                                id="sub-pct"
                                                type="number"
                                                value={subsidyPct}
                                                onChange={(e) => setSubsidyPct(e.target.value)}
                                                className="bg-white"
                                            />
                                        </div>
                                    )}

                                    <Button type="submit" size="lg" className="bg-mustard text-teal font-bold">
                                        <Plus className="size-4" />
                                        <span>Save Financial Entry</span>
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>
                    )}

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Recorded EMIs, Operator Pay & Subsidies</CardTitle>
                        </CardHeader>
                        <CardContent className="p-0">
                            {entries.length === 0 ? (
                                <EmptyState
                                    title="No entries yet"
                                    description="Add tractor EMIs, operator pay, or subsidy claims above."
                                />
                            ) : (
                                <Table className="w-full table-fixed">
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-[18%] pl-6">Type / Date</TableHead>
                                            <TableHead className="w-[34%]">Title</TableHead>
                                            <TableHead className="w-[18%]">Amount</TableHead>
                                            <TableHead className="w-[16%]">Machine / Op</TableHead>
                                            <TableHead className="w-[14%] pr-6">Status</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {entries.map((e) => (
                                            <TableRow key={e.id}>
                                                <TableCell className="pl-6">
                                                    <div className="font-semibold">
                                                        {ENTRY_TYPE_LABEL[e.entry_type] ?? e.entry_type}
                                                    </div>
                                                    <div className="text-sm text-muted-foreground">{e.entry_date}</div>
                                                </TableCell>
                                                <TableCell className="font-medium">
                                                    {e.title}
                                                    {e.subsidy_percent ? ` (${e.subsidy_percent}% SMAM)` : ''}
                                                </TableCell>
                                                <TableCell className="font-bold tabular-nums">
                                                    {formatInr(e.amount_paise)}
                                                </TableCell>
                                                <TableCell className="text-sm text-muted-foreground">
                                                    {e.machine?.code ?? e.operator?.name ?? '—'}
                                                </TableCell>
                                                <TableCell className="pr-6">
                                                    <StatusMark
                                                        tone={
                                                            e.claim_status === 'received' ||
                                                            e.claim_status === 'approved'
                                                                ? 'done'
                                                                : 'pending'
                                                        }
                                                    >
                                                        {statusLabel(e.claim_status, lang)}
                                                    </StatusMark>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Operator Hours & Pay</CardTitle>
                            <CardDescription className="text-base">
                                Engine hours logged per operator at ₹250/hr versus recorded payouts.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="p-0">
                            {operator_pay.length === 0 ? (
                                <EmptyState
                                    title="No active operators"
                                    description="Operator hours and wages appear once jobs are logged."
                                />
                            ) : (
                                <>
                                    <div className="divide-y divide-sage/60 md:hidden">
                                        {operator_pay.map((op) => (
                                            <div key={op.id} className="space-y-3 p-4 text-base">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <div className="font-semibold text-foreground">{op.name}</div>
                                                        <div className="font-mono text-base text-muted-foreground">
                                                            {op.phone}
                                                        </div>
                                                    </div>
                                                    <div className="shrink-0 text-right tabular-nums">
                                                        <div className="font-bold text-foreground">
                                                            {op.total_hours.toFixed(1)} h
                                                        </div>
                                                        <div className="text-base text-muted-foreground">
                                                            {op.jobs_count} jobs
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-2 gap-2 rounded-md bg-background p-3 text-base tabular-nums">
                                                    <div>
                                                        <div className="text-base text-muted-foreground">
                                                            Payable (₹250/hr)
                                                        </div>
                                                        <div className="font-bold text-foreground">
                                                            {formatInr(op.payable_paise)}
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <div className="text-base text-muted-foreground">
                                                            Recorded Paid
                                                        </div>
                                                        <div className="font-bold text-leaf">
                                                            {formatInr(op.paid_entries_paise)}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="hidden md:block">
                                        <Table className="w-full table-fixed text-base">
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead className="w-[22%] pl-6">Operator</TableHead>
                                                    <TableHead className="w-[16%]">Phone</TableHead>
                                                    <TableHead className="w-[10%]">Jobs</TableHead>
                                                    <TableHead className="w-[14%]">Engine Hrs</TableHead>
                                                    <TableHead className="w-[19%]">Payable (₹250/hr)</TableHead>
                                                    <TableHead className="w-[19%] pr-6">Recorded Payouts</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {operator_pay.map((op) => (
                                                    <TableRow key={op.id}>
                                                        <TableCell className="pl-6 font-semibold">{op.name}</TableCell>
                                                        <TableCell className="font-mono text-base text-muted-foreground">
                                                            {op.phone}
                                                        </TableCell>
                                                        <TableCell className="tabular-nums">{op.jobs_count}</TableCell>
                                                        <TableCell className="tabular-nums">
                                                            {op.total_hours.toFixed(1)} h
                                                        </TableCell>
                                                        <TableCell className="font-bold tabular-nums">
                                                            {formatInr(op.payable_paise)}
                                                        </TableCell>
                                                        <TableCell className="pr-6 font-bold tabular-nums text-leaf">
                                                            {formatInr(op.paid_entries_paise)}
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
            )}
        </AgriShell>
    );
}
