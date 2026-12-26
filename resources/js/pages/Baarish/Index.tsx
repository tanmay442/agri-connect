import { router } from '@inertiajs/react';
import { CalendarClock, Check, Clock, Volume2, X } from 'lucide-react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { StatusMark } from '@/components/StatusMark';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AgriShell } from '@/layouts/AgriShell';
import { speakHindi, type Assignment, type BaarishPlan, type Machine, type Village } from '@/types';

interface Props {
    plans: BaarishPlan[];
    active_assignments: Assignment[];
    villages: Village[];
    machines: Machine[];
}

const REASON_LABELS: Record<string, { en: string; hi: string }> = {
    weather: { en: 'Weather / Wet Field', hi: 'मौसम / गीला खेत' },
    rain: { en: 'Weather / Wet Field', hi: 'मौसम / गीला खेत' },
    road_access: { en: 'Road / Access Delay', hi: 'रास्ता / पहुँच में देरी' },
    machine_operator: { en: 'Machine / Operator Delay', hi: 'मशीन / ऑपरेटर देरी' },
    breakdown: { en: 'Machine / Operator Delay', hi: 'मशीन / ऑपरेटर देरी' },
    operator_leave: { en: 'Machine / Operator Delay', hi: 'मशीन / ऑपरेटर देरी' },
    local_event: { en: 'Local / Village Event', hi: 'गाँव का स्थानीय कार्यक्रम' },
    other: { en: 'Operational Delay', hi: 'अन्य संचालन देरी' },
};

const QUICK_SHIFTS = [
    { hours: 2, label: '+2h' },
    { hours: 4, label: '+4h' },
    { hours: 6, label: '+6h' },
    { hours: 12, label: '+12h' },
    { hours: 24, label: '+1 Day' },
    { hours: 48, label: '+2 Days' },
];

export default function BaarishIndex({ plans, active_assignments, villages, machines }: Props) {
    const [lang, setLang] = useState<'hi' | 'en'>('en');

    const [scopeType, setScopeType] = useState<'all' | 'village' | 'machine'>('village');
    const [villageId, setVillageId] = useState<string>(villages[0]?.id ? String(villages[0].id) : '');
    const [machineId, setMachineId] = useState<string>(machines[0]?.id ? String(machines[0].id) : '');
    const [triggerType, setTriggerType] = useState('weather');
    const [shiftHours, setShiftHours] = useState('4');
    const [awardWeatherBonus, setAwardWeatherBonus] = useState(false);
    const [triggerNote, setTriggerNote] = useState('');
    const [busy, setBusy] = useState(false);

    const handlePropose = (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        router.post(
            '/baarish/propose',
            {
                scope_type: scopeType,
                village_id: scopeType === 'village' && villageId ? Number(villageId) : null,
                machine_id: scopeType === 'machine' && machineId ? Number(machineId) : null,
                trigger_type: triggerType,
                shift_hours: Number.parseInt(shiftHours, 10) || 4,
                award_weather_bonus: awardWeatherBonus,
                trigger_note: triggerNote.trim() || null,
            },
            {
                preserveScroll: true,
                onFinish: () => setBusy(false),
            },
        );
    };

    const handleApprove = (id: number) => {
        router.post(`/baarish/${id}/approve`, {}, { preserveScroll: true });
    };

    const handleReject = (id: number) => {
        router.post(`/baarish/${id}/reject`, {}, { preserveScroll: true });
    };

    const scopeLabel = (plan: BaarishPlan) => {
        if (plan.scope_type === 'village' && plan.village_id) {
            const v = villages.find((item) => item.id === plan.village_id);
            return v ? `Village: ${v.name}` : 'Selected village';
        }
        if (plan.scope_type === 'machine' && plan.machine_id) {
            const m = machines.find((item) => item.id === plan.machine_id);
            return m ? `Machine: ${m.code}` : 'Selected machine';
        }
        return 'All villages';
    };

    return (
        <AgriShell
            title={lang === 'hi' ? 'देरी व शेड्यूल बदलाव' : 'Schedule Shift & Delays'}
            subtitle={
                lang === 'hi'
                    ? 'किसी एक गाँव, मशीन या सभी कार्यों को कुछ घंटे या दिन आगे बढ़ाएँ — स्वीकृति के बिना कोई बदलाव नहीं'
                    : 'Move scheduled tasks forward by hours or days for a specific village, machine, or the whole hub — nothing changes until approved'
            }
            lang={lang}
            onLangChange={setLang}
        >
            <div className="space-y-8">
                {/* Schedule Shift Builder Card */}
                <Card>
                    <CardContent className="grid grid-cols-1 items-center gap-6 p-6 lg:grid-cols-12">
                        <div className="halftone flex flex-col items-center rounded-xl border border-sage p-5 text-center lg:col-span-3">
                            <img src="/images/spot-rain-replan.jpg" alt="" className="size-36 object-contain" />
                            <div className="mt-2 font-semibold text-teal">
                                {active_assignments.length} active scheduled slot(s)
                            </div>
                        </div>

                        <form onSubmit={handlePropose} className="space-y-4 lg:col-span-9">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                <div className="space-y-1.5">
                                    <Label>Apply Shift To</Label>
                                    <Select
                                        value={scopeType}
                                        onValueChange={(v) => {
                                            if (v === 'all' || v === 'village' || v === 'machine') setScopeType(v);
                                        }}
                                    >
                                        <SelectTrigger className="min-h-12 w-full bg-white">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="village">Specific Village</SelectItem>
                                            <SelectItem value="machine">Specific Machine</SelectItem>
                                            <SelectItem value="all">All Villages (Hub-wide)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                {scopeType === 'village' && (
                                    <div className="space-y-1.5">
                                        <Label>Village</Label>
                                        <Select value={villageId} onValueChange={(v) => v && setVillageId(v)}>
                                            <SelectTrigger className="min-h-12 w-full bg-white">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {villages.map((v) => (
                                                    <SelectItem key={v.id} value={String(v.id)}>
                                                        {v.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}

                                {scopeType === 'machine' && (
                                    <div className="space-y-1.5">
                                        <Label>Machine</Label>
                                        <Select value={machineId} onValueChange={(v) => v && setMachineId(v)}>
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
                                )}

                                <div className="space-y-1.5">
                                    <Label>Delay Reason</Label>
                                    <Select value={triggerType} onValueChange={(v) => v && setTriggerType(v)}>
                                        <SelectTrigger className="min-h-12 w-full bg-white">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="weather">Weather / Wet Field</SelectItem>
                                            <SelectItem value="road_access">Road / Access Delay</SelectItem>
                                            <SelectItem value="machine_operator">Machine / Operator Delay</SelectItem>
                                            <SelectItem value="local_event">Local / Village Event</SelectItem>
                                            <SelectItem value="other">Other Operational Delay</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            {/* Quick shift presets + custom hours */}
                            <div className="space-y-2">
                                <Label htmlFor="shift-hours">Move Tasks Forward By</Label>
                                <div className="flex flex-wrap items-center gap-2">
                                    {QUICK_SHIFTS.map((preset) => (
                                        <Button
                                            key={preset.hours}
                                            type="button"
                                            variant={Number(shiftHours) === preset.hours ? 'default' : 'outline'}
                                            onClick={() => setShiftHours(String(preset.hours))}
                                            className={
                                                Number(shiftHours) === preset.hours
                                                    ? 'min-h-11 bg-teal font-bold text-white'
                                                    : 'min-h-11 bg-card font-semibold'
                                            }
                                        >
                                            <Clock className="size-4" />
                                            <span>{preset.label}</span>
                                        </Button>
                                    ))}
                                    <div className="flex items-center gap-2">
                                        <Input
                                            id="shift-hours"
                                            type="number"
                                            min={1}
                                            max={168}
                                            value={shiftHours}
                                            onChange={(e) => setShiftHours(e.target.value)}
                                            className="min-h-11 w-24 bg-white"
                                        />
                                        <span className="text-muted-foreground">hrs</span>
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                                <div className="space-y-1.5 sm:col-span-8">
                                    <Label htmlFor="trigger-note">Short Note (Optional)</Label>
                                    <Input
                                        id="trigger-note"
                                        value={triggerNote}
                                        onChange={(e) => setTriggerNote(e.target.value)}
                                        placeholder="e.g. Approach road wet after shower — shifting afternoon slots"
                                        className="min-h-12 bg-white"
                                    />
                                </div>
                                <div className="flex items-end sm:col-span-4">
                                    <label className="flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-md border border-sage bg-white px-3 text-base">
                                        <input
                                            type="checkbox"
                                            checked={awardWeatherBonus}
                                            onChange={(e) => setAwardWeatherBonus(e.target.checked)}
                                            className="size-5 accent-teal"
                                        />
                                        <span>+4 weather priority bonus</span>
                                    </label>
                                </div>
                            </div>

                            <Button
                                type="submit"
                                disabled={busy}
                                className="min-h-12 bg-mustard px-6 text-base font-bold text-teal hover:bg-mustard/85"
                            >
                                <CalendarClock className="size-5" />
                                <span>
                                    {busy
                                        ? 'Building Preview…'
                                        : lang === 'hi'
                                          ? 'शेड्यूल बदलाव प्रस्ताव बनाएँ (पहले देखें)'
                                          : 'Preview Schedule Shift (No Changes Yet)'}
                                </span>
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                {/* Proposed & Approved Shift Plans */}
                {plans.length === 0 ? (
                    <EmptyState
                        title="No schedule shifts yet"
                        description="Use the form above to preview moving tasks forward for a village, machine, or the full hub."
                    />
                ) : (
                    <div className="space-y-4">
                        {plans.map((plan) => {
                            const reasonText =
                                REASON_LABELS[plan.trigger_type]?.[lang] ??
                                REASON_LABELS[plan.trigger_type]?.en ??
                                plan.trigger_type;
                            return (
                                <Card key={plan.id}>
                                    <CardHeader>
                                        <div className="flex flex-wrap items-start justify-between gap-4">
                                            <div className="space-y-1">
                                                <CardTitle className="text-lg font-bold text-teal">
                                                    Shift #{plan.id} · {scopeLabel(plan)} (+{plan.shift_hours}h)
                                                </CardTitle>
                                                <CardDescription className="flex flex-wrap items-center gap-3">
                                                    <StatusMark
                                                        tone={
                                                            plan.status === 'approved'
                                                                ? 'done'
                                                                : plan.status === 'rejected'
                                                                  ? 'alert'
                                                                  : 'pending'
                                                        }
                                                    >
                                                        {plan.status}
                                                    </StatusMark>
                                                    <span>{reasonText}</span>
                                                    <span>
                                                        · {plan.affected_assignments_json?.length ?? 0} affected slot(s)
                                                    </span>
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
                                                            className="min-h-11 bg-leaf font-bold text-white hover:bg-leaf/90"
                                                        >
                                                            <Check className="size-4" />
                                                            <span>Approve & Apply</span>
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            onClick={() => handleReject(plan.id)}
                                                            className="min-h-11 border-cherry bg-white text-cherry hover:bg-cherry hover:text-white"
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
                                        {plan.ai_explanation_en && (
                                            <div className="space-y-1.5 rounded-lg border border-sage bg-background p-4">
                                                <div className="font-medium text-teal">
                                                    {lang === 'hi' ? plan.ai_explanation_hi : plan.ai_explanation_en}
                                                </div>
                                                {lang === 'en' && plan.ai_explanation_hi && (
                                                    <div className="text-muted-foreground">
                                                        {plan.ai_explanation_hi}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {plan.affected_assignments_json &&
                                            plan.affected_assignments_json.length > 0 && (
                                                <div className="space-y-2">
                                                    <div className="font-bold text-teal">
                                                        Affected Slots ({plan.affected_assignments_json.length})
                                                    </div>
                                                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                                        {plan.affected_assignments_json.map((s) => (
                                                            <div
                                                                key={s.assignment_id}
                                                                className="rounded-md border border-sage bg-white p-3"
                                                            >
                                                                <div className="font-semibold text-teal">
                                                                    {s.booking_code} · {s.farmer_name} ({s.machine_code}
                                                                    )
                                                                </div>
                                                                <div className="mt-1 font-mono text-muted-foreground">
                                                                    {s.old_starts_at.slice(0, 16).replace('T', ' ')} →{' '}
                                                                    <span className="font-semibold text-leaf">
                                                                        {s.new_starts_at.slice(0, 16).replace('T', ' ')}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                        {plan.farmer_notices_json && plan.farmer_notices_json.length > 0 && (
                                            <div className="space-y-2">
                                                <div className="font-bold text-teal">
                                                    Farmer Notices ({plan.farmer_notices_json.length})
                                                </div>
                                                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                                    {plan.farmer_notices_json.map((n, idx) => (
                                                        <div
                                                            key={idx}
                                                            className="rounded-md border border-sage bg-white p-3"
                                                        >
                                                            <div className="font-semibold text-teal">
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
                            );
                        })}
                    </div>
                )}
            </div>
        </AgriShell>
    );
}
