import { router, usePage } from '@inertiajs/react';
import {
    CheckCircle2,
    MessageSquare,
    Mic,
    MicOff,
    PhoneCall,
    PhoneMissed,
    PhoneOff,
    RefreshCw,
    Volume2,
    Wrench,
} from 'lucide-react';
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
import { useGeminiLive } from '@/hooks/use-gemini-live';
import { useSection } from '@/hooks/use-section';
import { AgriShell } from '@/layouts/AgriShell';
import { cn } from '@/lib/utils';
import type { Farmer, IntakeItem, RentalService, SharedProps, VoiceSession } from '@/types';

interface Props {
    farmers: Farmer[];
    services: RentalService[];
    active_session: VoiceSession | null;
    intake_items: IntakeItem[];
    speech_provider: string;
    telegram_configured: boolean;
}

const SECTIONS = ['assistant', 'inbox'] as const;

export default function VoiceIndex({ farmers, intake_items, telegram_configured }: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>('en');

    const isStaff =
        user?.role === 'manager' || user?.role === 'owner' || user?.role === 'operator' || user?.role === 'mechanic';
    const allowedSections = isStaff ? SECTIONS : (['assistant'] as const);
    const section = useSection(allowedSections, 'assistant');

    const [farmerId, setFarmerId] = useState<string>(farmers[0]?.id ? String(farmers[0].id) : '');
    const live = useGeminiLive(lang);

    // Staff Unified Inbox state
    const [missedPhone, setMissedPhone] = useState(farmers[0]?.phone ?? '9826090001');
    const [missedNote, setMissedNote] = useState('Farmer rang once and disconnected — needs callback');
    const [tgChatId, setTgChatId] = useState('700100200');
    const [tgPhone, setTgPhone] = useState(farmers[0]?.phone ?? '9826090001');
    const [tgMessage, setTgMessage] = useState('कल सोयाबीन के लिए ट्रैक्टर चाहिए');

    const handleSimulateMissedCall = (e: FormEvent) => {
        e.preventDefault();
        router.post('/intake/missed-call', { phone: missedPhone, note: missedNote }, { preserveScroll: true });
    };

    const handleTelegramContact = (e: FormEvent) => {
        e.preventDefault();
        router.post(
            '/intake/telegram/contact',
            { chat_id: Number(tgChatId), phone: tgPhone },
            { preserveScroll: true },
        );
    };

    const handleTelegramMessage = (e: FormEvent) => {
        e.preventDefault();
        router.post(
            '/intake/telegram/message',
            { chat_id: Number(tgChatId), text: tgMessage },
            { preserveScroll: true },
        );
    };

    const handleResolveIntake = (id: number, status: 'callback_done' | 'booked') => {
        router.post(`/intake/${id}/resolve`, { status }, { preserveScroll: true });
    };

    const handlePollTelegram = () => {
        router.post('/intake/telegram/poll', {}, { preserveScroll: true });
    };

    const orbScale = live.isLive ? 1 + live.audioLevel * 0.14 : 1;
    const ringScale = live.isLive ? 1.12 + live.audioLevel * 0.38 : 1;

    const statusLine =
        live.state === 'connecting'
            ? lang === 'hi'
                ? 'धरती लाइव से जुड़ रहा हूँ…'
                : 'Connecting to Dharti Live…'
            : live.state === 'tool'
              ? (live.toolStatus ?? (lang === 'hi' ? 'जाँच रहा हूँ…' : 'Checking…'))
              : live.state === 'speaking'
                ? lang === 'hi'
                    ? 'बोल रहा हूँ — बीच में बोलकर रोक सकते हैं'
                    : 'Speaking — just talk to interrupt'
                : live.state === 'listening'
                  ? live.micMuted
                      ? lang === 'hi'
                          ? 'माइक बंद है'
                          : 'Microphone muted'
                      : lang === 'hi'
                        ? 'सुन रहा हूँ… सीधे बोलें'
                        : 'Listening… speak naturally'
                  : lang === 'hi'
                    ? 'बात करने के लिए टैप करें'
                    : 'Tap to start talking';

    const pageTitle =
        section === 'inbox' ? 'Unified Intake Inbox' : lang === 'hi' ? 'धरती लाइव वॉइस' : 'Dharti Live Voice';

    return (
        <AgriShell
            title={pageTitle}
            subtitle={
                section === 'inbox'
                    ? 'Telegram bot (long polling) & missed-call callbacks'
                    : lang === 'hi'
                      ? 'सीधी आवाज़ बातचीत • बुकिंग के लिए दो बार "confirm kare" बोलें'
                      : 'Real-time native voice • Say "confirm kare" twice to book'
            }
            lang={lang}
            onLangChange={setLang}
            actions={
                section === 'inbox' && isStaff ? (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handlePollTelegram}
                        className="bg-card font-semibold"
                    >
                        <RefreshCw className="size-4" />
                        <span>{telegram_configured ? 'Poll Telegram Now' : 'Telegram Simulator'}</span>
                    </Button>
                ) : undefined
            }
        >
            {section === 'assistant' ? (
                <div className="mx-auto flex min-h-[calc(100vh-14rem)] max-w-xl flex-col items-center justify-center pb-12">
                    {/* Pure Voice Stage — zero chat window */}
                    <div className="halftone flex w-full flex-col items-center rounded-3xl border border-sage/80 px-6 py-10 text-center shadow-xs sm:px-10 sm:py-12">
                        {isStaff && farmers.length > 0 && !live.isLive && (
                            <div className="mb-8 w-full max-w-xs text-left">
                                <Label htmlFor="voice-farmer" className="mb-1.5 block text-teal">
                                    Active Farmer
                                </Label>
                                <Select
                                    value={farmerId}
                                    onValueChange={(v) => {
                                        if (v) setFarmerId(v);
                                    }}
                                >
                                    <SelectTrigger id="voice-farmer" className="min-h-12 bg-card">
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
                        )}

                        {/* Audio-Reactive Voice Orb */}
                        <div className="relative flex size-60 items-center justify-center">
                            {live.isLive && (
                                <span
                                    aria-hidden="true"
                                    style={{ transform: `scale(${ringScale})` }}
                                    className={cn(
                                        'pointer-events-none absolute inset-4 rounded-full transition-transform duration-100',
                                        live.state === 'speaking'
                                            ? 'bg-leaf/20'
                                            : live.state === 'tool'
                                              ? 'bg-sage/35'
                                              : 'bg-mustard/30',
                                    )}
                                />
                            )}

                            <button
                                type="button"
                                onClick={() =>
                                    live.isLive ? live.stop() : void live.start(farmerId ? Number(farmerId) : null)
                                }
                                aria-label={statusLine}
                                style={{ transform: `scale(${orbScale})` }}
                                className={cn(
                                    'relative flex size-44 items-center justify-center rounded-full border-4 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal',
                                    live.state === 'listening'
                                        ? 'border-mustard bg-teal text-white shadow-lg'
                                        : live.state === 'speaking'
                                          ? 'border-leaf bg-leaf text-white shadow-lg'
                                          : live.state === 'tool' || live.state === 'connecting'
                                            ? 'animate-pulse border-sage bg-teal text-mustard shadow-md'
                                            : 'border-teal bg-card text-teal shadow-sm hover:border-mustard',
                                )}
                            >
                                {!live.isLive ? (
                                    <img
                                        src="/images/spot-listening.jpg"
                                        alt=""
                                        className="size-36 rounded-full object-cover"
                                    />
                                ) : live.state === 'speaking' ? (
                                    <Volume2 className="size-16" />
                                ) : live.state === 'tool' || live.state === 'connecting' ? (
                                    <Wrench className="size-14 animate-spin" />
                                ) : live.micMuted ? (
                                    <MicOff className="size-16 text-mustard" />
                                ) : (
                                    <Mic className="size-16" />
                                )}
                            </button>
                        </div>

                        <p className="mt-4 text-xl font-bold text-teal">{statusLine}</p>

                        {live.error && <p className="mt-3 text-base font-medium text-cherry">{live.error}</p>}

                        {/* Live Double-Confirmation Indicator (shown only when a booking is staged) */}
                        {live.awaitingConfirm && (
                            <div className="mt-6 w-full rounded-2xl border-2 border-mustard bg-card p-4 text-left">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-bold text-teal">
                                        {live.draft?.service_name ?? 'Booking Draft'}
                                        {live.draft?.preferred_date ? ` · ${live.draft.preferred_date}` : ''}
                                        {live.draft?.crop ? ` · ${live.draft.crop}` : ''}
                                    </span>
                                    <StatusMark tone="pending">
                                        {live.confirmCount === 0
                                            ? 'Say "confirm kare" (1/2)'
                                            : 'Say "confirm kare" again (2/2)'}
                                    </StatusMark>
                                </div>
                            </div>
                        )}

                        {/* Confirmed Booking Banner */}
                        {live.bookedCode && (
                            <div className="mt-6 flex w-full items-center justify-between gap-3 rounded-2xl border border-leaf/70 bg-card p-4">
                                <div className="flex items-center gap-2 font-bold text-leaf">
                                    <CheckCircle2 className="size-5 shrink-0" />
                                    <span>
                                        {lang === 'hi' ? `बुकिंग पक्की: ${live.bookedCode}` : `Booked: ${live.bookedCode}`}
                                    </span>
                                </div>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => router.visit('/bookings')}
                                    className="bg-card font-semibold"
                                >
                                    {lang === 'hi' ? 'देखें' : 'View'}
                                </Button>
                            </div>
                        )}

                        {/* Minimal Call Controls (>=48px) */}
                        <div className="mt-8 flex w-full max-w-sm items-center justify-center gap-3">
                            {!live.isLive ? (
                                <Button
                                    type="button"
                                    size="lg"
                                    onClick={() => void live.start(farmerId ? Number(farmerId) : null)}
                                    className="min-h-14 w-full bg-mustard px-8 text-lg font-bold text-teal hover:bg-mustard/90"
                                >
                                    <PhoneCall className="size-5" />
                                    <span>{lang === 'hi' ? 'लाइव बातचीत शुरू करें' : 'Start Live Voice'}</span>
                                </Button>
                            ) : (
                                <>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="lg"
                                        onClick={live.toggleMute}
                                        className="min-h-14 flex-1 bg-card font-semibold"
                                    >
                                        {live.micMuted ? (
                                            <MicOff className="size-5 text-cherry" />
                                        ) : (
                                            <Mic className="size-5" />
                                        )}
                                        <span>
                                            {live.micMuted
                                                ? lang === 'hi'
                                                    ? 'माइक चालू'
                                                    : 'Unmute'
                                                : lang === 'hi'
                                                  ? 'माइक बंद'
                                                  : 'Mute'}
                                        </span>
                                    </Button>
                                    <Button
                                        type="button"
                                        size="lg"
                                        onClick={live.stop}
                                        className="min-h-14 flex-1 bg-cherry font-bold text-white hover:bg-cherry/90"
                                    >
                                        <PhoneOff className="size-5" />
                                        <span>{lang === 'hi' ? 'कॉल बंद करें' : 'End Call'}</span>
                                    </Button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            ) : (
                <div className="space-y-6">
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                        {/* Simulate Missed Call button */}
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg">
                                    <PhoneMissed className="size-5 text-cherry" />
                                    <span>Simulate Missed Call Callback</span>
                                </CardTitle>
                                <CardDescription>
                                    Queues a farmer callback in the Unified Intake Inbox (no paid phone line needed).
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <form onSubmit={handleSimulateMissedCall} className="space-y-3">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="missed-phone">Farmer Phone</Label>
                                        <Input
                                            id="missed-phone"
                                            value={missedPhone}
                                            onChange={(e) => setMissedPhone(e.target.value)}
                                            className="bg-white"
                                            required
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="missed-note">Note</Label>
                                        <Input
                                            id="missed-note"
                                            value={missedNote}
                                            onChange={(e) => setMissedNote(e.target.value)}
                                            className="bg-white"
                                        />
                                    </div>
                                    <Button type="submit" size="lg" className="w-full bg-mustard font-bold text-teal">
                                        <PhoneMissed className="size-4" />
                                        <span>Simulate Missed Call</span>
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>

                        {/* Telegram Share-Contact & Message Simulator */}
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg">
                                    <MessageSquare className="size-5 text-leaf" />
                                    <span>Telegram Bot (Share Contact & Message)</span>
                                </CardTitle>
                                <CardDescription>
                                    Share-Contact links a Telegram chat ID to a farmer; messages flow through the
                                    booking assistant.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <form
                                    onSubmit={handleTelegramContact}
                                    className="grid grid-cols-1 gap-2 sm:grid-cols-3"
                                >
                                    <Input
                                        value={tgChatId}
                                        onChange={(e) => setTgChatId(e.target.value)}
                                        placeholder="Chat ID"
                                        className="bg-white"
                                    />
                                    <Input
                                        value={tgPhone}
                                        onChange={(e) => setTgPhone(e.target.value)}
                                        placeholder="Phone"
                                        className="bg-white"
                                    />
                                    <Button type="submit" variant="outline" className="bg-card font-semibold">
                                        Share Contact
                                    </Button>
                                </form>

                                <form onSubmit={handleTelegramMessage} className="flex gap-2">
                                    <Input
                                        value={tgMessage}
                                        onChange={(e) => setTgMessage(e.target.value)}
                                        placeholder="Simulate incoming Telegram text..."
                                        className="bg-white"
                                    />
                                    <Button type="submit" className="bg-leaf font-semibold text-white">
                                        Send
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Unified Intake Inbox Table */}
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Unified Intake Queue ({intake_items.length})</CardTitle>
                            <CardDescription>
                                Voice escalations, Telegram chats, and simulated missed-call callbacks in one place.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="p-0">
                            {intake_items.length === 0 ? (
                                <EmptyState
                                    title="Inbox is clear"
                                    description="No open callbacks or Telegram inquiries right now."
                                />
                            ) : (
                                <Table className="w-full table-fixed">
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-[16%] pl-6">Channel</TableHead>
                                            <TableHead className="w-[22%]">Farmer / Phone</TableHead>
                                            <TableHead className="w-[34%]">Summary & Transcript</TableHead>
                                            <TableHead className="w-[12%]">Status</TableHead>
                                            <TableHead className="w-[16%] pr-6">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {intake_items.map((item) => (
                                            <TableRow key={item.id}>
                                                <TableCell className="pl-6 font-mono uppercase">
                                                    {item.channel}
                                                </TableCell>
                                                <TableCell>
                                                    <div className="font-semibold">
                                                        {item.farmer?.name ?? item.sender_name ?? 'Unknown'}
                                                    </div>
                                                    <div className="font-mono text-muted-foreground">
                                                        {item.phone ?? '—'}
                                                    </div>
                                                </TableCell>
                                                <TableCell>
                                                    <div className="font-medium">{item.summary}</div>
                                                    {item.transcript && (
                                                        <div className="mt-1 whitespace-pre-line text-muted-foreground">
                                                            {item.transcript}
                                                        </div>
                                                    )}
                                                </TableCell>
                                                <TableCell>
                                                    <StatusMark
                                                        tone={
                                                            item.status === 'booked' || item.status === 'callback_done'
                                                                ? 'done'
                                                                : 'alert'
                                                        }
                                                    >
                                                        {statusLabel(item.status, lang)}
                                                    </StatusMark>
                                                </TableCell>
                                                <TableCell className="pr-6">
                                                    {item.status === 'open' ? (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            onClick={() =>
                                                                handleResolveIntake(item.id, 'callback_done')
                                                            }
                                                            className="bg-leaf font-semibold text-white"
                                                        >
                                                            Mark Called
                                                        </Button>
                                                    ) : (
                                                        <span className="text-muted-foreground">Handled</span>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            )}
                        </CardContent>
                    </Card>
                </div>
            )}
        </AgriShell>
    );
}
