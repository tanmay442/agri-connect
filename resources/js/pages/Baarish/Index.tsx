import { router, usePage } from '@inertiajs/react';
import { Check, CloudRain, Volume2, X } from 'lucide-react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AgriShell } from '@/layouts/AgriShell';
import { speakHindi, type Assignment, type BaarishPlan, type SharedProps } from '@/types';

interface Props {
    plans: BaarishPlan[];
    active_assignments: Assignment[];
}

export default function BaarishIndex({ plans, active_assignments }: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>(user?.preferred_lang === 'en' ? 'en' : 'hi');

    const [triggerType, setTriggerType] = useState('rain');
    const [rainMm, setRainMm] = useState('110');
    const [shiftHours, setShiftHours] = useState('24');
    const [triggerNote, setTriggerNote] = useState('Heavy Malwa monsoon shower — fields too wet for tractors');
    const [busy, setBusy] = useState(false);

    const handlePropose = (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        router.post(
            '/baarish/propose',
            {
                trigger_type: triggerType,
                rain_mm: triggerType === 'rain' && rainMm ? Number.parseInt(rainMm, 10) : null,
                shift_hours: Number.parseInt(shiftHours, 10) || 24,
                trigger_note: triggerNote.trim() || null,
            },
            {
                onFinish: () => setBusy(false),
            },
        );
    };

    const handleApprove = (id: number) => {
        router.post(`/baarish/${id}/approve`);
    };

    const handleReject = (id: number) => {
        router.post(`/baarish/${id}/reject`);
    };

    return (
        <AgriShell
            title={lang === 'hi' ? 'बारिश मोड — आपातकालीन री-प्लान' : 'Baarish Mode — 1-Button Replan'}
            subtitle={
                lang === 'hi'
                    ? 'शेड्यूलर नया प्लान बनाता है, सहायक केवल हिंदी में समझाता है — स्वीकृति के बिना कोई बदलाव नहीं'
                    : 'Deterministic scheduler builds the replan, explainer summarizes it, and nothing changes until a human approves'
            }
            lang={lang}
            onLangChange={setLang}
        >
            <div className="space-y-8">
                {/* 1-Button Baarish Mode Trigger Card */}
                <Card>
                    <CardContent className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-12 items-center">
                        <div className="lg:col-span-3 flex flex-col items-center text-center halftone rounded-xl p-4 border border-sage">
                            <img
                                src="/images/spot-rain-replan.jpg"
                                alt="Operator with umbrella watching rain clouds"
                                className="size-36 object-contain"
                            />
                            <div className="mt-2 text-sm font-semibold text-foreground">
                                {active_assignments.length} scheduled slot(s) currently active
                            </div>
                        </div>

                        <form onSubmit={handlePropose} className="lg:col-span-9 space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <div className="space-y-1.5">
                                    <Label>Disruption Type</Label>
                                    <Select value={triggerType} onValueChange={(v) => v && setTriggerType(v)}>
                                        <SelectTrigger className="min-h-12 w-full bg-white">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="rain">Rain / बारिश</SelectItem>
                                            <SelectItem value="breakdown">Machine Breakdown / खराबी</SelectItem>
                                            <SelectItem value="operator_leave">Operator Leave / छुट्टी</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                {triggerType === 'rain' && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="rain-mm">Rainfall (mm)</Label>
                                        <Input
                                            id="rain-mm"
                                            type="number"
                                            value={rainMm}
                                            onChange={(e) => setRainMm(e.target.value)}
                                            className="min-h-12 bg-white"
                                        />
                                    </div>
                                )}
                                <div className="space-y-1.5">
                                    <Label htmlFor="shift-hours">Shift Forward (hours)</Label>
                                    <Input
                                        id="shift-hours"
                                        type="number"
                                        min={4}
                                        max={96}
                                        value={shiftHours}
                                        onChange={(e) => setShiftHours(e.target.value)}
                                        className="min-h-12 bg-white"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="trigger-note">Reason / Field Note</Label>
                                <Input
                                    id="trigger-note"
                                    value={triggerNote}
                                    onChange={(e) => setTriggerNote(e.target.value)}
                                    className="min-h-12 bg-white"
                                />
                            </div>

                            <Button
                                type="submit"
                                disabled={busy}
                                className="min-h-12 bg-mustard px-6 text-base font-bold text-foreground hover:bg-mustard/85"
                            >
                                <CloudRain className="size-5" />
                                <span>
                                    {busy
                                        ? 'Building Proposal...'
                                        : lang === 'hi'
                                          ? 'बारिश री-प्लान प्रस्ताव बनाएँ (अभी लागू नहीं होगा)'
                                          : 'Propose Baarish Replan (Preview First)'}
                                </span>
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                {/* Proposed & Approved Plans */}
                <div className="space-y-4">
                    {plans.map((plan) => (
                        <Card key={plan.id} className="bg-card border-2 border-sage shadow-none">
                            <CardHeader>
                                <div className="flex flex-wrap items-start justify-between gap-4">
                                    <div>
                                        <CardTitle className="text-lg font-bold text-foreground">
                                            Replan #{plan.id} · {plan.trigger_type} (+{plan.shift_hours}h)
                                        </CardTitle>
                                        <CardDescription className="text-sm text-muted-foreground">
                                            Status:{' '}
                                            <strong
                                                className={
                                                    plan.status === 'approved'
                                                        ? 'text-leaf'
                                                        : plan.status === 'rejected'
                                                          ? 'text-cherry'
                                                          : 'text-foreground'
                                                }
                                            >
                                                {plan.status.toUpperCase()}
                                            </strong>{' '}
                                            · {plan.affected_assignments_json?.length ?? 0} affected slot(s)
                                        </CardDescription>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                        {plan.ai_explanation_hi && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                onClick={() => speakHindi(plan.ai_explanation_hi ?? '')}
                                                className="min-h-11 bg-white"
                                            >
                                                <Volume2 className="size-4" />
                                                <span>हिंदी में सुनें</span>
                                            </Button>
                                        )}
                                        {plan.status === 'proposed' && (
                                            <>
                                                <Button
                                                    type="button"
                                                    onClick={() => handleApprove(plan.id)}
                                                    className="min-h-11 bg-leaf text-white font-bold hover:bg-leaf/90"
                                                >
                                                    <Check className="size-4" />
                                                    <span>Approve & Apply</span>
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() => handleReject(plan.id)}
                                                    className="min-h-11 border-cherry text-cherry bg-white hover:bg-cherry hover:text-white"
                                                >
                                                    <X className="size-4" />
                                                    <span>Reject</span>
                                                </Button>
                                            </>
                                        )}
                                    </div>
                                </div>
                            </CardHeader>

                            <CardContent className="space-y-4">
                                {plan.ai_explanation_hi && (
                                    <div className="rounded-lg border border-sage bg-background p-4 space-y-1.5">
                                        <div className="text-base font-medium text-foreground">
                                            {plan.ai_explanation_hi}
                                        </div>
                                        {plan.ai_explanation_en && (
                                            <div className="text-sm text-muted-foreground">
                                                {plan.ai_explanation_en}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {plan.farmer_notices_json && plan.farmer_notices_json.length > 0 && (
                                    <div className="space-y-2">
                                        <div className="text-sm font-bold text-foreground">
                                            Hindi Farmer Notices ({plan.farmer_notices_json.length})
                                        </div>
                                        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                            {plan.farmer_notices_json.map((n, idx) => (
                                                <div
                                                    key={idx}
                                                    className="rounded-md border border-sage bg-white p-3 text-sm"
                                                >
                                                    <div className="font-semibold text-foreground">
                                                        {n.farmer_name} ({n.phone})
                                                    </div>
                                                    <p className="mt-1 text-muted-foreground">{n.message_hi}</p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    ))}
                </div>
            </div>
        </AgriShell>
    );
}
