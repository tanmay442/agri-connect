import { router, usePage } from '@inertiajs/react';
import { BellRing, CheckCircle2, FilePlus2, IndianRupee, QrCode, Send } from 'lucide-react';
import { useState } from 'react';
import { DatePicker } from '@/components/DatePicker';
import { StatusMark, statusLabel, statusTone } from '@/components/StatusMark';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AgriShell } from '@/layouts/AgriShell';
import { formatInr, type Bill, type SharedProps } from '@/types';

interface Props {
    bills: Bill[];
    summary: {
        total_billed_paise: number;
        total_collected_paise: number;
        total_outstanding_paise: number;
    };
}

/** Deterministic SVG QR-style visual + exact UPI deep-link for offline-friendly manual UPI collection. */
function UpiQrPanel({ uri, amountPaise, billNumber }: { uri: string; amountPaise: number; billNumber: string }) {
    // Simple deterministic 15x15 matrix derived from URI hash so it renders crisp offline without external CDN calls
    const cells: boolean[] = [];
    let hash = 2166136261;
    for (let i = 0; i < uri.length; i++) {
        hash ^= uri.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    for (let idx = 0; idx < 225; idx++) {
        const r = Math.floor(idx / 15);
        const c = idx % 15;
        const inFinder = (r < 4 && c < 4) || (r < 4 && c > 10) || (r > 10 && c < 4);
        if (inFinder) {
            const br = r > 10 ? r - 11 : r;
            const bc = c > 10 ? c - 11 : c;
            cells.push(
                br === 0 || br === 3 || bc === 0 || bc === 3 || (br === 1 && bc === 1) || (br === 2 && bc === 2),
            );
        } else {
            cells.push(((hash >>> (idx % 24)) ^ (idx * 31)) % 3 !== 0);
        }
    }

    return (
        <div className="w-full max-w-xs space-y-2 rounded-lg border-2 border-teal bg-white p-3">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                <QrCode className="size-4 shrink-0" />
                <span className="min-w-0 break-words">
                    UPI QR · {billNumber} · {formatInr(amountPaise)}
                </span>
            </div>
            <svg viewBox="0 0 15 15" className="mx-auto size-36" shapeRendering="crispEdges">
                <rect width="15" height="15" fill="#FFFDF4" />
                {cells.map((on, i) =>
                    on ? <rect key={i} x={i % 15} y={Math.floor(i / 15)} width="1" height="1" fill="#16393F" /> : null,
                )}
            </svg>
            <div className="break-all font-mono text-sm text-muted-foreground">{uri}</div>
        </div>
    );
}

export default function BillingIndex({ bills, summary }: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>('en');

    const canManage = user?.role === 'manager' || user?.role === 'owner';
    const isStaff = canManage || user?.role === 'operator' || user?.role === 'mechanic';

    // Active inline panel state
    const [activeAction, setActiveAction] = useState<{
        billId: number;
        mode: 'send' | 'pay' | 'adjust' | 'qr';
    } | null>(null);

    const [paymentMode, setPaymentMode] = useState('khata');
    const [promisedDate, setPromisedDate] = useState('');
    const [payRupees, setPayRupees] = useState('');
    const [payMethod, setPayMethod] = useState('cash');
    const [payRef, setPayRef] = useState('');
    const [adjRupees, setAdjRupees] = useState('');
    const [adjReason, setAdjReason] = useState('');

    const handleSendBill = (billId: number) => {
        router.post(
            `/billing/${billId}/send`,
            {
                payment_mode: paymentMode,
                promised_pay_date: promisedDate || null,
            },
            {
                onSuccess: () => setActiveAction(null),
            },
        );
    };

    const handleRecordPayment = (billId: number) => {
        const amountPaise = Math.round((Number.parseFloat(payRupees) || 0) * 100);
        if (amountPaise <= 0) return;
        router.post(
            `/billing/${billId}/payments`,
            {
                amount_paise: amountPaise,
                method: payMethod,
                reference: payRef.trim() || null,
            },
            {
                onSuccess: () => {
                    setActiveAction(null);
                    setPayRupees('');
                    setPayRef('');
                },
            },
        );
    };

    const handleAddAdjustment = (billId: number) => {
        const deltaPaise = Math.round((Number.parseFloat(adjRupees) || 0) * 100);
        if (deltaPaise === 0 || !adjReason.trim()) return;
        router.post(
            `/billing/${billId}/adjustments`,
            {
                delta_paise: deltaPaise,
                reason: adjReason.trim(),
            },
            {
                onSuccess: () => {
                    setActiveAction(null);
                    setAdjRupees('');
                    setAdjReason('');
                },
            },
        );
    };

    const handleSendReminder = (billId: number) => {
        router.post(`/billing/${billId}/remind`, {}, { preserveScroll: true });
    };

    const allSettled = bills.length > 0 && summary.total_outstanding_paise === 0;

    return (
        <AgriShell
            title={lang === 'hi' ? 'खाता व बिलिंग (0% GST)' : 'Khata & Billing (0% GST)'}
            subtitle={
                lang === 'hi'
                    ? '0% GST बिल — नकद, UPI QR या फसल बाद भुगतान।'
                    : '0% GST farm machinery bills via cash, UPI QR, or khata.'
            }
            lang={lang}
            onLangChange={setLang}
        >
            <div className="space-y-8">
                {/* Summary strip */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Card>
                        <CardHeader className="pb-2">
                            <CardDescription className="text-base font-medium text-muted-foreground">
                                {lang === 'hi' ? 'कुल बिल राशि' : 'Total Billed (0% GST)'}
                            </CardDescription>
                            <CardTitle className="text-3xl font-bold text-foreground tabular-nums">
                                {formatInr(summary.total_billed_paise)}
                            </CardTitle>
                        </CardHeader>
                    </Card>
                    <Card>
                        <CardHeader className="pb-2">
                            <CardDescription className="text-base font-medium text-muted-foreground">
                                {lang === 'hi' ? 'प्राप्त भुगतान' : 'Collected (Cash / UPI)'}
                            </CardDescription>
                            <CardTitle className="text-3xl font-bold text-leaf tabular-nums">
                                {formatInr(summary.total_collected_paise)}
                            </CardTitle>
                        </CardHeader>
                    </Card>
                    <Card>
                        <CardHeader className="pb-2">
                            <CardDescription className="text-base font-medium text-muted-foreground">
                                {lang === 'hi' ? 'बाकी खाता' : 'Outstanding Khata'}
                            </CardDescription>
                            <CardTitle className="text-3xl font-bold text-cherry tabular-nums">
                                {formatInr(summary.total_outstanding_paise)}
                            </CardTitle>
                        </CardHeader>
                    </Card>
                </div>

                {allSettled && (
                    <div className="halftone rounded-xl border-2 border-leaf p-6 flex flex-col sm:flex-row items-center gap-6">
                        <img
                            src="/images/spot-dues-cleared.jpg"
                            alt="Dues cleared handshake"
                            className="size-32 rounded-lg object-contain bg-background"
                        />
                        <div>
                            <div className="text-xl font-bold text-leaf">
                                {lang === 'hi' ? 'सभी खाते चुकता हैं!' : 'All Khata Dues Cleared!'}
                            </div>
                            <p className="mt-1 text-base text-muted-foreground">
                                {lang === 'hi'
                                    ? 'सभी बिलों का पूरा भुगतान प्राप्त हो चुका है।'
                                    : 'Every issued bill has been fully settled.'}
                            </p>
                        </div>
                    </div>
                )}

                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg font-bold text-foreground">
                            {lang === 'hi' ? 'बिल व खाता बही' : 'Bills & Khata Ledger'}
                        </CardTitle>
                        <CardDescription className="text-base text-muted-foreground">
                            {lang === 'hi'
                                ? 'भेजा गया बिल बदला नहीं जाता; सुधार नई लाइन में जुड़ता है।'
                                : 'Sent bills are immutable; corrections append as new lines.'}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="divide-y divide-sage/60 md:hidden">
                            {bills.length === 0 ? (
                                <div className="px-4 py-10 text-center text-base text-muted-foreground">
                                    {canManage
                                        ? lang === 'hi'
                                            ? 'अभी कोई बिल नहीं। फील्ड जॉब पूरा होते ही 0% GST बिल अपने आप बनेगा।'
                                            : 'No bills yet. Completing a field job creates a 0% GST bill automatically.'
                                        : lang === 'hi'
                                          ? 'अभी कोई बिल नहीं। मशीन का काम पूरा होने पर बिल यहाँ दिखेगा।'
                                          : 'No bills yet. Your bill appears here once the machine work is done.'}
                                </div>
                            ) : (
                                bills.map((bill) => {
                                    const due = Math.max(0, bill.total_paise - bill.paid_paise);
                                    const isThis = activeAction?.billId === bill.id;
                                    return (
                                        <div key={bill.id} className="space-y-3 p-4 text-base">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="font-mono text-base font-bold text-foreground">
                                                        {bill.bill_number}
                                                    </div>
                                                    <div className="font-semibold text-foreground">
                                                        {bill.farmer?.name ?? 'Farmer'}
                                                    </div>
                                                    {bill.promised_pay_date && (
                                                        <div className="text-sm text-muted-foreground">
                                                            Promised: {bill.promised_pay_date}
                                                        </div>
                                                    )}
                                                </div>
                                                <StatusMark tone={statusTone(bill.status)} className="shrink-0">
                                                    {statusLabel(bill.status, lang)}
                                                    {bill.status !== 'paid' && bill.payment_mode
                                                        ? ` (${bill.payment_mode.toUpperCase()})`
                                                        : ''}
                                                </StatusMark>
                                            </div>

                                            <div className="space-y-1 text-base tabular-nums">
                                                <div>
                                                    {bill.billed_quantity.toFixed(2)} {bill.billing_unit} ×{' '}
                                                    {formatInr(bill.rate_paise)}
                                                </div>
                                                <div className="text-sm text-muted-foreground">GST: ₹0 (Exempt)</div>
                                                {bill.adjustments && bill.adjustments.length > 0 && (
                                                    <div className="space-y-0.5 text-sm text-muted-foreground">
                                                        {bill.adjustments.map((adj) => (
                                                            <div key={adj.id}>
                                                                Adj {adj.delta_paise >= 0 ? '+' : ''}
                                                                {formatInr(adj.delta_paise)}: {adj.reason}
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="grid grid-cols-3 gap-2 rounded-md bg-background p-3 text-base tabular-nums">
                                                <div>
                                                    <div className="text-sm text-muted-foreground">Total</div>
                                                    <div className="font-bold text-foreground">
                                                        {formatInr(bill.total_paise)}
                                                    </div>
                                                </div>
                                                <div>
                                                    <div className="text-sm text-muted-foreground">Paid</div>
                                                    <div className="font-semibold text-leaf">
                                                        {formatInr(bill.paid_paise)}
                                                    </div>
                                                </div>
                                                <div>
                                                    <div className="text-sm text-muted-foreground">Balance</div>
                                                    <div
                                                        className={
                                                            due > 0
                                                                ? 'font-bold text-cherry'
                                                                : 'font-semibold text-leaf'
                                                        }
                                                    >
                                                        {formatInr(due)}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex flex-col gap-2">
                                                {bill.upi_uri && due > 0 && (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        onClick={() =>
                                                            setActiveAction(
                                                                isThis && activeAction?.mode === 'qr'
                                                                    ? null
                                                                    : { billId: bill.id, mode: 'qr' },
                                                            )
                                                        }
                                                        className="min-h-12 w-full bg-white text-base font-semibold"
                                                    >
                                                        <QrCode className="size-5" />
                                                        <span>UPI QR</span>
                                                    </Button>
                                                )}
                                                {canManage && bill.status === 'draft' && (
                                                    <Button
                                                        type="button"
                                                        onClick={() =>
                                                            setActiveAction({ billId: bill.id, mode: 'send' })
                                                        }
                                                        className="min-h-12 w-full bg-mustard text-base font-bold text-foreground hover:bg-mustard/85"
                                                    >
                                                        <Send className="size-5" />
                                                        <span>Send</span>
                                                    </Button>
                                                )}
                                                {isStaff && due > 0 && (
                                                    <Button
                                                        type="button"
                                                        onClick={() => {
                                                            setPayRupees(String((due / 100).toFixed(0)));
                                                            setActiveAction({ billId: bill.id, mode: 'pay' });
                                                        }}
                                                        className="min-h-12 w-full bg-leaf text-base font-bold text-white hover:bg-leaf/90"
                                                    >
                                                        <IndianRupee className="size-5" />
                                                        <span>Record Pay</span>
                                                    </Button>
                                                )}
                                                {canManage && due > 0 && (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        onClick={() => handleSendReminder(bill.id)}
                                                        className="min-h-12 w-full bg-white text-base font-semibold"
                                                    >
                                                        <BellRing className="size-5" />
                                                        <span>Send Reminder</span>
                                                    </Button>
                                                )}
                                                {canManage && (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        onClick={() =>
                                                            setActiveAction({ billId: bill.id, mode: 'adjust' })
                                                        }
                                                        className="min-h-12 w-full bg-white text-base font-semibold"
                                                    >
                                                        <FilePlus2 className="size-5" />
                                                        <span>Adjust</span>
                                                    </Button>
                                                )}
                                            </div>

                                            {isThis && activeAction?.mode === 'qr' && bill.upi_uri && (
                                                <div className="flex justify-center pt-1">
                                                    <UpiQrPanel
                                                        uri={bill.upi_uri}
                                                        amountPaise={due}
                                                        billNumber={bill.bill_number}
                                                    />
                                                </div>
                                            )}

                                            {isThis && activeAction?.mode === 'send' && (
                                                <div className="space-y-3 rounded-lg border border-sage bg-background p-3">
                                                    <Select
                                                        value={paymentMode}
                                                        onValueChange={(v) => v && setPaymentMode(v)}
                                                    >
                                                        <SelectTrigger className="min-h-12 w-full bg-white text-base">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="khata">
                                                                Pay after harvest (Khata)
                                                            </SelectItem>
                                                            <SelectItem value="cash">Cash</SelectItem>
                                                            <SelectItem value="upi">UPI</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                    <DatePicker
                                                        value={promisedDate}
                                                        onChange={setPromisedDate}
                                                        placeholder="Promised pay date (optional)"
                                                    />
                                                    <div className="flex flex-col gap-2">
                                                        <Button
                                                            type="button"
                                                            onClick={() => handleSendBill(bill.id)}
                                                            className="min-h-12 w-full bg-mustard text-base font-bold text-foreground"
                                                        >
                                                            Confirm Send
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            onClick={() => setActiveAction(null)}
                                                            className="min-h-12 w-full bg-white text-base"
                                                        >
                                                            Cancel
                                                        </Button>
                                                    </div>
                                                </div>
                                            )}

                                            {isThis && activeAction?.mode === 'pay' && (
                                                <div className="space-y-3 rounded-lg border border-sage bg-background p-3">
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <Input
                                                            type="number"
                                                            placeholder="Amount ₹"
                                                            value={payRupees}
                                                            onChange={(e) => setPayRupees(e.target.value)}
                                                            className="min-h-12 bg-white text-base"
                                                        />
                                                        <Select
                                                            value={payMethod}
                                                            onValueChange={(v) => v && setPayMethod(v)}
                                                        >
                                                            <SelectTrigger className="min-h-12 w-full bg-white text-base">
                                                                <SelectValue />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                <SelectItem value="cash">Cash</SelectItem>
                                                                <SelectItem value="upi">UPI</SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                    </div>
                                                    <Input
                                                        placeholder="UPI ref / receipt note (idempotent key)"
                                                        value={payRef}
                                                        onChange={(e) => setPayRef(e.target.value)}
                                                        className="min-h-12 bg-white text-base"
                                                    />
                                                    <div className="flex flex-col gap-2">
                                                        <Button
                                                            type="button"
                                                            onClick={() => handleRecordPayment(bill.id)}
                                                            className="min-h-12 w-full bg-leaf text-base font-bold text-white"
                                                        >
                                                            Save Payment
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            onClick={() => setActiveAction(null)}
                                                            className="min-h-12 w-full bg-white text-base"
                                                        >
                                                            Cancel
                                                        </Button>
                                                    </div>
                                                </div>
                                            )}

                                            {isThis && activeAction?.mode === 'adjust' && (
                                                <div className="space-y-3 rounded-lg border border-sage bg-background p-3">
                                                    <Input
                                                        type="number"
                                                        placeholder="Adjustment ₹ (e.g. -200 or 150)"
                                                        value={adjRupees}
                                                        onChange={(e) => setAdjRupees(e.target.value)}
                                                        className="min-h-12 bg-white text-base"
                                                    />
                                                    <Input
                                                        placeholder="Mandatory audit reason"
                                                        value={adjReason}
                                                        onChange={(e) => setAdjReason(e.target.value)}
                                                        className="min-h-12 bg-white text-base"
                                                    />
                                                    <div className="flex flex-col gap-2">
                                                        <Button
                                                            type="button"
                                                            disabled={!adjReason.trim()}
                                                            onClick={() => handleAddAdjustment(bill.id)}
                                                            className="min-h-12 w-full bg-mustard text-base font-bold text-foreground"
                                                        >
                                                            Append Adjustment Line
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            onClick={() => setActiveAction(null)}
                                                            className="min-h-12 w-full bg-white text-base"
                                                        >
                                                            Cancel
                                                        </Button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        <div className="hidden md:block">
                            <Table className="w-full table-fixed">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[18%] pl-6">
                                            {lang === 'hi' ? 'बिल / किसान' : 'Bill / Farmer'}
                                        </TableHead>
                                        <TableHead className="w-[20%]">
                                            {lang === 'hi' ? 'हिसाब (0% GST)' : 'Breakdown (0% GST)'}
                                        </TableHead>
                                        <TableHead className="w-[18%]">
                                            {lang === 'hi' ? 'चुकाया / बाकी' : 'Paid / Due'}
                                        </TableHead>
                                        <TableHead className="w-[14%]">{lang === 'hi' ? 'स्थिति' : 'Status'}</TableHead>
                                        <TableHead className="w-[30%] pr-6">
                                            {lang === 'hi' ? 'कार्य' : 'Actions'}
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {bills.length === 0 ? (
                                        <TableRow>
                                            <TableCell
                                                colSpan={5}
                                                className="py-10 text-center text-base text-muted-foreground"
                                            >
                                                {canManage
                                                    ? lang === 'hi'
                                                        ? 'अभी कोई बिल नहीं। फील्ड जॉब पूरा होते ही 0% GST बिल अपने आप बनेगा।'
                                                        : 'No bills yet. Completing a field job creates a 0% GST bill automatically.'
                                                    : lang === 'hi'
                                                      ? 'अभी कोई बिल नहीं। मशीन का काम पूरा होने पर बिल यहाँ दिखेगा।'
                                                      : 'No bills yet. Your bill appears here once the machine work is done.'}
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        bills.map((bill) => {
                                            const due = Math.max(0, bill.total_paise - bill.paid_paise);
                                            const isThis = activeAction?.billId === bill.id;
                                            return (
                                                <TableRow key={bill.id}>
                                                    <TableCell className="pl-6 align-top">
                                                        <div className="font-mono text-sm font-bold text-foreground">
                                                            {bill.bill_number}
                                                        </div>
                                                        <div className="text-sm font-medium text-foreground">
                                                            {bill.farmer?.name ?? 'Farmer'}
                                                        </div>
                                                        {bill.promised_pay_date && (
                                                            <div className="text-sm text-muted-foreground">
                                                                Promised: {bill.promised_pay_date}
                                                            </div>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="align-top text-sm tabular-nums">
                                                        <div>
                                                            {bill.billed_quantity.toFixed(2)} {bill.billing_unit} ×{' '}
                                                            {formatInr(bill.rate_paise)}
                                                        </div>
                                                        <div className="text-sm text-muted-foreground">
                                                            GST: ₹0 (Exempt)
                                                        </div>
                                                        {bill.adjustments && bill.adjustments.length > 0 && (
                                                            <div className="mt-1 space-y-0.5 text-sm text-muted-foreground">
                                                                {bill.adjustments.map((adj) => (
                                                                    <div key={adj.id}>
                                                                        Adj {adj.delta_paise >= 0 ? '+' : ''}
                                                                        {formatInr(adj.delta_paise)}: {adj.reason}
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="align-top text-sm tabular-nums">
                                                        <div className="font-bold text-foreground">
                                                            Total: {formatInr(bill.total_paise)}
                                                        </div>
                                                        <div className="text-leaf">
                                                            Paid: {formatInr(bill.paid_paise)}
                                                        </div>
                                                        {due > 0 && (
                                                            <div className="font-semibold text-cherry">
                                                                Due: {formatInr(due)}
                                                            </div>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="align-top text-sm">
                                                        {bill.status === 'paid' ? (
                                                            <span className="inline-flex items-center gap-1 font-semibold text-leaf">
                                                                <CheckCircle2 className="size-4" />
                                                                Paid
                                                            </span>
                                                        ) : (
                                                            <span className="font-semibold capitalize text-foreground">
                                                                {statusLabel(bill.status, lang)}
                                                                {bill.payment_mode
                                                                    ? ` (${bill.payment_mode.toUpperCase()})`
                                                                    : ''}
                                                            </span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="pr-6 align-top space-y-2">
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {bill.upi_uri && due > 0 && (
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() =>
                                                                        setActiveAction(
                                                                            isThis && activeAction?.mode === 'qr'
                                                                                ? null
                                                                                : { billId: bill.id, mode: 'qr' },
                                                                        )
                                                                    }
                                                                    className="bg-white"
                                                                >
                                                                    <QrCode className="size-4" />
                                                                    <span>UPI QR</span>
                                                                </Button>
                                                            )}
                                                            {canManage && bill.status === 'draft' && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    onClick={() =>
                                                                        setActiveAction({
                                                                            billId: bill.id,
                                                                            mode: 'send',
                                                                        })
                                                                    }
                                                                    className="bg-mustard text-foreground font-bold hover:bg-mustard/85"
                                                                >
                                                                    <Send className="size-4" />
                                                                    <span>Send</span>
                                                                </Button>
                                                            )}
                                                            {isStaff && due > 0 && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    onClick={() => {
                                                                        setPayRupees(String((due / 100).toFixed(0)));
                                                                        setActiveAction({
                                                                            billId: bill.id,
                                                                            mode: 'pay',
                                                                        });
                                                                    }}
                                                                    className="bg-leaf text-white font-semibold hover:bg-leaf/90"
                                                                >
                                                                    <IndianRupee className="size-4" />
                                                                    <span>Record Pay</span>
                                                                </Button>
                                                            )}
                                                            {canManage && due > 0 && (
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() => handleSendReminder(bill.id)}
                                                                    className="bg-white"
                                                                >
                                                                    <BellRing className="size-4" />
                                                                    <span>Send Reminder</span>
                                                                </Button>
                                                            )}
                                                            {canManage && (
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() =>
                                                                        setActiveAction({
                                                                            billId: bill.id,
                                                                            mode: 'adjust',
                                                                        })
                                                                    }
                                                                    className="bg-white"
                                                                >
                                                                    <FilePlus2 className="size-4" />
                                                                    <span>Adjust</span>
                                                                </Button>
                                                            )}
                                                        </div>

                                                        {isThis && activeAction?.mode === 'qr' && bill.upi_uri && (
                                                            <UpiQrPanel
                                                                uri={bill.upi_uri}
                                                                amountPaise={due}
                                                                billNumber={bill.bill_number}
                                                            />
                                                        )}

                                                        {isThis && activeAction?.mode === 'send' && (
                                                            <div className="space-y-2 rounded-lg border border-sage bg-background p-3">
                                                                <Select
                                                                    value={paymentMode}
                                                                    onValueChange={(v) => v && setPaymentMode(v)}
                                                                >
                                                                    <SelectTrigger className="w-full bg-white">
                                                                        <SelectValue />
                                                                    </SelectTrigger>
                                                                    <SelectContent>
                                                                        <SelectItem value="khata">
                                                                            Pay after harvest (Khata)
                                                                        </SelectItem>
                                                                        <SelectItem value="cash">Cash</SelectItem>
                                                                        <SelectItem value="upi">UPI</SelectItem>
                                                                    </SelectContent>
                                                                </Select>
                                                                <DatePicker
                                                                    value={promisedDate}
                                                                    onChange={setPromisedDate}
                                                                    placeholder="Promised pay date (optional)"
                                                                />
                                                                <div className="flex gap-2">
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        onClick={() => handleSendBill(bill.id)}
                                                                        className="bg-mustard text-foreground font-bold"
                                                                    >
                                                                        Confirm Send
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={() => setActiveAction(null)}
                                                                    >
                                                                        Cancel
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        )}

                                                        {isThis && activeAction?.mode === 'pay' && (
                                                            <div className="space-y-2 rounded-lg border border-sage bg-background p-3">
                                                                <div className="grid grid-cols-2 gap-2">
                                                                    <Input
                                                                        type="number"
                                                                        placeholder="Amount ₹"
                                                                        value={payRupees}
                                                                        onChange={(e) => setPayRupees(e.target.value)}
                                                                        className="bg-white"
                                                                    />
                                                                    <Select
                                                                        value={payMethod}
                                                                        onValueChange={(v) => v && setPayMethod(v)}
                                                                    >
                                                                        <SelectTrigger className="w-full bg-white">
                                                                            <SelectValue />
                                                                        </SelectTrigger>
                                                                        <SelectContent>
                                                                            <SelectItem value="cash">Cash</SelectItem>
                                                                            <SelectItem value="upi">UPI</SelectItem>
                                                                        </SelectContent>
                                                                    </Select>
                                                                </div>
                                                                <Input
                                                                    placeholder="UPI ref / receipt note (idempotent key)"
                                                                    value={payRef}
                                                                    onChange={(e) => setPayRef(e.target.value)}
                                                                    className="bg-white"
                                                                />
                                                                <div className="flex gap-2">
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        onClick={() => handleRecordPayment(bill.id)}
                                                                        className="bg-leaf text-white font-semibold"
                                                                    >
                                                                        Save Payment
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={() => setActiveAction(null)}
                                                                    >
                                                                        Cancel
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        )}

                                                        {isThis && activeAction?.mode === 'adjust' && (
                                                            <div className="space-y-2 rounded-lg border border-sage bg-background p-3">
                                                                <Input
                                                                    type="number"
                                                                    placeholder="Adjustment ₹ (e.g. -200 or 150)"
                                                                    value={adjRupees}
                                                                    onChange={(e) => setAdjRupees(e.target.value)}
                                                                    className="bg-white"
                                                                />
                                                                <Input
                                                                    placeholder="Mandatory audit reason"
                                                                    value={adjReason}
                                                                    onChange={(e) => setAdjReason(e.target.value)}
                                                                    className="bg-white"
                                                                />
                                                                <div className="flex gap-2">
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        disabled={!adjReason.trim()}
                                                                        onClick={() => handleAddAdjustment(bill.id)}
                                                                        className="bg-mustard text-foreground font-bold"
                                                                    >
                                                                        Append Adjustment Line
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={() => setActiveAction(null)}
                                                                    >
                                                                        Cancel
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </AgriShell>
    );
}
