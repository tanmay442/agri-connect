import { router, usePage } from '@inertiajs/react';
import {
    Check,
    CheckCircle2,
    MessageSquare,
    Mic,
    MicOff,
    PhoneMissed,
    RefreshCw,
    RotateCcw,
    Send,
    Volume2,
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
import { useSection } from '@/hooks/use-section';
import { AgriShell } from '@/layouts/AgriShell';
import { cn } from '@/lib/utils';
import {
    getCsrfToken,
    speakHindi,
    type Farmer,
    type IntakeItem,
    type RentalService,
    type SharedProps,
    type VoiceSession,
} from '@/types';

interface Props {
    farmers: Farmer[];
    services: RentalService[];
    active_session: VoiceSession | null;
    intake_items: IntakeItem[];
    speech_provider: string;
    telegram_configured: boolean;
}

const SECTIONS = ['assistant', 'inbox'] as const;

export default function VoiceIndex({
    farmers,
    services,
    active_session,
    intake_items,
    speech_provider,
    telegram_configured,
}: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>('en');

    const isStaff =
        user?.role === 'manager' || user?.role === 'owner' || user?.role === 'operator' || user?.role === 'mechanic';
    const allowedSections = isStaff ? SECTIONS : (['assistant'] as const);
    const section = useSection(allowedSections, 'assistant');

    // Voice assistant state
    const [session, setSession] = useState<VoiceSession | null>(active_session);
    const [farmerId, setFarmerId] = useState<string>(
        active_session?.farmer_id ? String(active_session.farmer_id) : farmers[0]?.id ? String(farmers[0].id) : '',
    );
    const [utterance, setUtterance] = useState('');
    const [listening, setListening] = useState(false);
    const [busy, setBusy] = useState(false);
    const [lastReply, setLastReply] = useState<{ hi: string; en: string; booked_code?: string | null } | null>(null);

    // Unified inbox simulator state (Missed Call + Telegram Share-Contact + Telegram Message)
    const [missedPhone, setMissedPhone] = useState(farmers[0]?.phone ?? '9826090001');
    const [missedNote, setMissedNote] = useState('Farmer rang once and disconnected — needs callback');
    const [tgChatId, setTgChatId] = useState('700100200');
    const [tgPhone, setTgPhone] = useState(farmers[0]?.phone ?? '9826090001');
    const [tgMessage, setTgMessage] = useState('कल सोयाबीन के लिए ट्रैक्टर चाहिए');

    const sendTurn = async (textToSend: string) => {
        const cleaned = textToSend.trim();
        if (!cleaned) return;
        setBusy(true);
        try {
            const res = await fetch('/voice/turn', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': getCsrfToken(),
                    Accept: 'application/json',
                },
                body: JSON.stringify({
                    session_id: session?.id ?? null,
                    farmer_id: farmerId ? Number(farmerId) : null,
                    text: cleaned,
                }),
            });
            const data = (await res.json()) as {
                ok?: boolean;
                reply_hi?: string;
                reply_en?: string;
                booked_code?: string | null;
                session?: VoiceSession;
            };
            if (data.session) {
                setSession(data.session);
            }
            if (data.reply_hi) {
                setLastReply({
                    hi: data.reply_hi,
                    en: data.reply_en ?? '',
                    booked_code: data.booked_code,
                });
                speakHindi(data.reply_hi);
            }
            setUtterance('');
        } finally {
            setBusy(false);
        }
    };

    const handleFormTurn = (e: FormEvent) => {
        e.preventDefault();
        void sendTurn(utterance);
    };

    const handleWebMic = () => {
        const SpeechRec =
            (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ??
            (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
                .webkitSpeechRecognition;
        if (!SpeechRec) {
            setLastReply({
                hi: 'इस ब्राउज़र में माइक्रोफ़ोन उपलब्ध नहीं है — कृपया नीचे टाइप करें या त्वरित बटन दबाएँ।',
                en: 'Web Speech API is unavailable in this browser — type below or use a quick phrase.',
            });
            return;
        }
        const rec = new SpeechRec();
        rec.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
        rec.onstart = () => setListening(true);
        rec.onend = () => setListening(false);
        rec.onerror = () => setListening(false);
        rec.onresult = (evt) => {
            const spoken = evt.results?.[0]?.[0]?.transcript ?? '';
            if (spoken) {
                setUtterance(spoken);
                void sendTurn(spoken);
            }
        };
        rec.start();
    };

    const handleReset = () => {
        router.post(
            '/voice/reset',
            {},
            {
                preserveUrl: true,
                onSuccess: () => {
                    setSession(null);
                    setLastReply(null);
                },
            },
        );
    };

    const handleSimulateMissedCall = (e: FormEvent) => {
        e.preventDefault();
        router.post('/intake/missed-call', { phone: missedPhone, note: missedNote }, { preserveUrl: true });
    };

    const handleTelegramContact = (e: FormEvent) => {
        e.preventDefault();
        router.post('/intake/telegram/contact', { chat_id: Number(tgChatId), phone: tgPhone }, { preserveUrl: true });
    };

    const handleTelegramMessage = (e: FormEvent) => {
        e.preventDefault();
        router.post('/intake/telegram/message', { chat_id: Number(tgChatId), text: tgMessage }, { preserveUrl: true });
    };

    const handleResolveIntake = (id: number, status: 'callback_done' | 'booked') => {
        router.post(`/intake/${id}/resolve`, { status }, { preserveUrl: true });
    };

    const selectedService = services.find((s) => s.slug === session?.service_slug);
    const blanks = [
        { label: lang === 'hi' ? '1. किसान' : '1. Farmer', filled: Boolean(session?.farmer_id || farmerId) },
        { label: lang === 'hi' ? '2. मशीन' : '2. Service', filled: Boolean(session?.service_slug) },
        { label: lang === 'hi' ? '3. खेत' : '3. Field', filled: Boolean(session?.field_id) },
        { label: lang === 'hi' ? '4. दिन' : '4. Date', filled: Boolean(session?.preferred_date) },
        { label: lang === 'hi' ? '5. फसल' : '5. Crop', filled: Boolean(session?.crop) },
    ];

    const pageTitle =
        section === 'inbox'
            ? lang === 'hi'
                ? 'यूनिफाइड इनबॉक्स (टेलीग्राम व मिस्ड कॉल)'
                : 'Unified Intake Inbox (Telegram & Missed Calls)'
            : lang === 'hi'
              ? 'आवाज़ सहायक (बोलकर बुकिंग)'
              : user?.role === 'farmer'
                ? 'Book by voice'
                : 'Voice Assistant (Web Mic + Gemini)';

    return (
        <AgriShell
            title={pageTitle}
            subtitle={
                section === 'inbox'
                    ? lang === 'hi'
                        ? 'टेलीग्राम संदेश, शेयर-कॉन्टैक्ट से किसान जोड़ना और मिस्ड कॉल पर वापसी कॉल'
                        : 'Telegram messages, Share-Contact farmer linking and missed-call callbacks'
                    : lang === 'hi'
                      ? '5 सवाल एक-एक करके पूछे जाते हैं, फिर पढ़कर सुनाया जाता है। "हाँ" कहने पर ही बुकिंग होती है।'
                      : user?.role === 'farmer'
                        ? 'Answer 5 short questions. We read your booking back and only book after you say Yes.'
                        : `Speech engine: ${speech_provider}. Fills 5 blanks one at a time, reads them back, and books only after Yes.`
            }
            lang={lang}
            onLangChange={setLang}
            actions={
                section === 'assistant' ? (
                    <Button type="button" variant="outline" size="lg" onClick={handleReset} className="bg-card">
                        <RotateCcw className="size-4" />
                        <span>{lang === 'hi' ? 'नई बातचीत' : 'New Session'}</span>
                    </Button>
                ) : (
                    <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        onClick={() => router.post('/intake/telegram/poll', {}, { preserveUrl: true })}
                        className="bg-card"
                    >
                        <RefreshCw className="size-4" />
                        <span>{telegram_configured ? 'Poll Telegram Now' : 'Poll Telegram (Token Optional)'}</span>
                    </Button>
                )
            }
        >
            {section === 'assistant' ? (
                <div className="space-y-6">
                    {/* 5-blank progress strip */}
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                        {blanks.map((b) => (
                            <div
                                key={b.label}
                                className={cn(
                                    'flex items-center gap-2 rounded-lg border-2 px-3 py-2.5 text-sm font-semibold',
                                    b.filled
                                        ? 'border-leaf bg-leaf text-white'
                                        : 'border-sage bg-card text-muted-foreground',
                                )}
                            >
                                {b.filled && <Check className="size-4 shrink-0" />}
                                <span>{b.label}</span>
                            </div>
                        ))}
                    </div>

                    <Card>
                        <CardContent className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-center">
                            <div className="lg:col-span-4 flex flex-col items-center gap-4 text-center halftone rounded-xl border border-sage p-6">
                                <img
                                    src="/images/spot-listening.jpg"
                                    alt="Farmer speaking into phone"
                                    className="size-36 object-contain"
                                />
                                <Button
                                    type="button"
                                    size="lg"
                                    onClick={handleWebMic}
                                    disabled={busy}
                                    className={cn(
                                        'min-h-14 w-full text-base font-bold',
                                        listening
                                            ? 'bg-cherry text-white hover:bg-cherry/90'
                                            : 'bg-mustard text-teal hover:bg-mustard/90',
                                    )}
                                >
                                    {listening ? <MicOff className="size-5" /> : <Mic className="size-5" />}
                                    <span>
                                        {listening
                                            ? lang === 'hi'
                                                ? 'सुन रहा हूँ...'
                                                : 'Listening...'
                                            : lang === 'hi'
                                              ? 'बोलने के लिए दबाएँ'
                                              : 'Tap to Speak (Hindi / EN)'}
                                    </span>
                                </Button>
                                <p className="text-sm text-muted-foreground">
                                    {lang === 'hi'
                                        ? 'दो बार बात समझ न आने पर प्रबंधक आपको वापस कॉल करेंगे।'
                                        : 'After 2 unclear replies, a manager calls you back.'}
                                </p>
                            </div>

                            <div className="lg:col-span-8 space-y-5">
                                {farmers.length > 1 && (
                                    <div className="space-y-1.5">
                                        <Label>{lang === 'hi' ? 'किसान चुनें' : 'Farmer'}</Label>
                                        <Select value={farmerId} onValueChange={(v) => v && setFarmerId(v)}>
                                            <SelectTrigger className="w-full bg-white">
                                                <SelectValue
                                                    placeholder={lang === 'hi' ? 'किसान चुनें' : 'Choose farmer'}
                                                />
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

                                {lastReply && (
                                    <div className="rounded-lg border-2 border-sage bg-background p-4 space-y-2">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="text-base font-semibold text-foreground">
                                                {lastReply.hi}
                                            </div>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => speakHindi(lastReply.hi)}
                                                className="shrink-0 bg-card"
                                            >
                                                <Volume2 className="size-4" />
                                                <span>सुनें</span>
                                            </Button>
                                        </div>
                                        {lastReply.en && (
                                            <div className="text-sm text-muted-foreground">{lastReply.en}</div>
                                        )}
                                        {lastReply.booked_code && (
                                            <div className="pt-1">
                                                <StatusMark tone="done">
                                                    {lang === 'hi' ? 'बुकिंग पक्की' : 'Confirmed'} {lastReply.booked_code}
                                                </StatusMark>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {session?.awaiting_confirm && (
                                    <div className="flex flex-wrap gap-3">
                                        <Button
                                            type="button"
                                            size="lg"
                                            disabled={busy}
                                            onClick={() => void sendTurn('हाँ')}
                                            className="bg-leaf text-white font-bold hover:bg-leaf/90"
                                        >
                                            <CheckCircle2 className="size-5" />
                                            <span>{lang === 'hi' ? 'हाँ, बुकिंग पक्की करें' : 'Yes, Confirm Booking'}</span>
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="lg"
                                            disabled={busy}
                                            onClick={() => void sendTurn('नहीं')}
                                            className="border-cherry text-cherry bg-card hover:bg-cherry hover:text-white"
                                        >
                                            {lang === 'hi' ? 'नहीं, रद्द करें' : 'No, Cancel'}
                                        </Button>
                                    </div>
                                )}

                                <form onSubmit={handleFormTurn} className="flex gap-2">
                                    <Input
                                        value={utterance}
                                        onChange={(e) => setUtterance(e.target.value)}
                                        placeholder={
                                            lang === 'hi'
                                                ? 'बोलें या लिखें: "कल सोयाबीन के लिए ट्रैक्टर चाहिए"'
                                                : 'Speak or type: "Need tractor tomorrow for soybean"'
                                        }
                                        className="min-h-12 bg-white"
                                    />
                                    <Button
                                        type="submit"
                                        size="lg"
                                        disabled={busy || !utterance.trim()}
                                        className="bg-mustard text-teal font-bold hover:bg-mustard/90"
                                    >
                                        <Send className="size-4" />
                                        <span>{lang === 'hi' ? 'भेजें' : 'Send'}</span>
                                    </Button>
                                </form>

                                <div className="flex flex-wrap gap-2">
                                    {[
                                        'कल सोयाबीन के लिए ट्रैक्टर चाहिए',
                                        'मेरा नंबर कब आएगा?',
                                        'मेरा बकाया खाता कितना है?',
                                    ].map((phrase) => (
                                        <Button
                                            key={phrase}
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={busy}
                                            onClick={() => void sendTurn(phrase)}
                                            className="h-auto min-h-11 bg-card py-2 whitespace-normal text-left"
                                        >
                                            {phrase}
                                        </Button>
                                    ))}
                                </div>

                                {session && (
                                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-sage/60 pt-3 text-sm text-muted-foreground sm:grid-cols-4">
                                        {[
                                            {
                                                label: lang === 'hi' ? 'मशीन' : 'Service',
                                                value:
                                                    (lang === 'hi'
                                                        ? selectedService?.name_hi
                                                        : selectedService?.name_en) ?? '—',
                                            },
                                            {
                                                label: lang === 'hi' ? 'दिन' : 'Date',
                                                value: session.preferred_date ?? '—',
                                            },
                                            { label: lang === 'hi' ? 'फसल' : 'Crop', value: session.crop ?? '—' },
                                            {
                                                label: lang === 'hi' ? 'स्थिति' : 'Status',
                                                value: statusLabel(session.status, lang),
                                            },
                                        ].map((slot) => (
                                            <div key={slot.label} className="flex flex-col">
                                                <dt>{slot.label}</dt>
                                                <dd className="font-semibold text-foreground">{slot.value}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                )}
                            </div>
                        </CardContent>
                    </Card>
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
                                    <Button type="submit" size="lg" className="w-full bg-mustard text-teal font-bold">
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
                                    Share-Contact links a Telegram chat ID to a farmer; messages flow through the same
                                    5-blank assistant.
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
                                    <Button type="submit" className="bg-leaf text-white font-semibold">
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
                                                <TableCell className="pl-6 font-mono text-xs uppercase">
                                                    {item.channel}
                                                </TableCell>
                                                <TableCell>
                                                    <div className="font-semibold">
                                                        {item.farmer?.name ?? item.sender_name ?? 'Unknown'}
                                                    </div>
                                                    <div className="text-xs font-mono text-muted-foreground">
                                                        {item.phone ?? '—'}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-sm">
                                                    <div className="font-medium">{item.summary}</div>
                                                    {item.transcript && (
                                                        <div className="mt-1 whitespace-pre-line text-xs text-muted-foreground">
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
                                                            className="bg-leaf text-white font-semibold"
                                                        >
                                                            Mark Called
                                                        </Button>
                                                    ) : (
                                                        <span className="text-xs text-muted-foreground">Handled</span>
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

interface SpeechRecognitionLike {
    lang: string;
    onstart: (() => void) | null;
    onend: (() => void) | null;
    onerror: (() => void) | null;
    onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    start: () => void;
}
