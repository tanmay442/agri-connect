import { router, usePage } from '@inertiajs/react';
import {
    Check,
    CheckCircle2,
    MessageSquare,
    Mic,
    MicOff,
    PhoneCall,
    PhoneMissed,
    PhoneOff,
    RefreshCw,
    RotateCcw,
    Send,
    Volume2,
    VolumeX,
    Wrench,
} from 'lucide-react';
import type { FormEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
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
    type Farmer,
    type IntakeItem,
    type RentalService,
    type SharedProps,
    type VoiceSession,
    type VoiceToolEvent,
    type VoiceTranscriptEntry,
} from '@/types';

interface Props {
    farmers: Farmer[];
    services: RentalService[];
    active_session: VoiceSession | null;
    intake_items: IntakeItem[];
    speech_provider: string;
    telegram_configured: boolean;
}

type LivePhase = 'idle' | 'listening' | 'thinking' | 'speaking';

const SECTIONS = ['assistant', 'inbox'] as const;
const SILENCE_SEND_MS = 1250;

export default function VoiceIndex({ farmers, services, active_session, intake_items, telegram_configured }: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const [lang, setLang] = useState<'hi' | 'en'>('en');

    const isStaff =
        user?.role === 'manager' || user?.role === 'owner' || user?.role === 'operator' || user?.role === 'mechanic';
    const allowedSections = isStaff ? SECTIONS : (['assistant'] as const);
    const section = useSection(allowedSections, 'assistant');

    // Live Voice Assistant state
    const [session, setSession] = useState<VoiceSession | null>(active_session);
    const [farmerId, setFarmerId] = useState<string>(
        active_session?.farmer_id ? String(active_session.farmer_id) : farmers[0]?.id ? String(farmers[0].id) : '',
    );
    const [liveActive, setLiveActive] = useState(false);
    const [phase, setPhase] = useState<LivePhase>('idle');
    const [micMuted, setMicMuted] = useState(false);
    const [voiceMuted, setVoiceMuted] = useState(false);
    const [interimText, setInterimText] = useState('');
    const [utterance, setUtterance] = useState('');
    const [busy, setBusy] = useState(false);
    const [statusNote, setStatusNote] = useState<string | null>(null);
    const [lastTools, setLastTools] = useState<VoiceToolEvent[]>([]);
    const [lastBookedCode, setLastBookedCode] = useState<string | null>(null);

    // Refs to keep async speech callbacks fresh
    const liveActiveRef = useRef(false);
    const micMutedRef = useRef(false);
    const voiceMutedRef = useRef(false);
    const langRef = useRef<'hi' | 'en'>('en');
    const sessionRef = useRef<VoiceSession | null>(active_session);
    const farmerIdRef = useRef<string>(farmerId);
    const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
    const silenceTimerRef = useRef<number | null>(null);
    const pendingSpeechRef = useRef('');
    const sendingRef = useRef(false);
    const ttsWatchdogRef = useRef<number | null>(null);
    const transcriptEndRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        langRef.current = lang;
    }, [lang]);
    useEffect(() => {
        sessionRef.current = session;
    }, [session]);
    useEffect(() => {
        farmerIdRef.current = farmerId;
    }, [farmerId]);
    useEffect(() => {
        micMutedRef.current = micMuted;
    }, [micMuted]);
    useEffect(() => {
        voiceMutedRef.current = voiceMuted;
    }, [voiceMuted]);

    // Auto-scroll transcript on new turns
    const transcript: VoiceTranscriptEntry[] = Array.isArray(session?.transcript_json) ? session.transcript_json : [];
    useEffect(() => {
        transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, [transcript.length, phase]);

    // Staff Unified Inbox state
    const [missedPhone, setMissedPhone] = useState(farmers[0]?.phone ?? '9826090001');
    const [missedNote, setMissedNote] = useState('Farmer rang once and disconnected — needs callback');
    const [tgChatId, setTgChatId] = useState('700100200');
    const [tgPhone, setTgPhone] = useState(farmers[0]?.phone ?? '9826090001');
    const [tgMessage, setTgMessage] = useState('कल सोयाबीन के लिए ट्रैक्टर चाहिए');

    const clearTimers = useCallback(() => {
        if (silenceTimerRef.current !== null) {
            window.clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = null;
        }
        if (ttsWatchdogRef.current !== null) {
            window.clearTimeout(ttsWatchdogRef.current);
            ttsWatchdogRef.current = null;
        }
    }, []);

    const stopRecognition = useCallback(() => {
        if (silenceTimerRef.current !== null) {
            window.clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = null;
        }
        const rec = recognitionRef.current;
        recognitionRef.current = null;
        if (rec) {
            rec.onstart = null;
            rec.onresult = null;
            rec.onerror = null;
            rec.onend = null;
            try {
                rec.stop();
            } catch {
                // ignore already stopped
            }
        }
    }, []);

    const stopSpeaking = useCallback(() => {
        if (ttsWatchdogRef.current !== null) {
            window.clearTimeout(ttsWatchdogRef.current);
            ttsWatchdogRef.current = null;
        }
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try {
                window.speechSynthesis.cancel();
            } catch {
                // ignore
            }
        }
    }, []);

    const getSpeechRecCtor = () => {
        if (typeof window === 'undefined') return null;
        return (
            (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ??
            (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
                .webkitSpeechRecognition ??
            null
        );
    };

    const startListeningRef = useRef<() => void>(() => {});

    const speakReply = useCallback(
        (text: string, speechLang: string) => {
            const finishSpeaking = () => {
                if (ttsWatchdogRef.current !== null) {
                    window.clearTimeout(ttsWatchdogRef.current);
                    ttsWatchdogRef.current = null;
                }
                if (liveActiveRef.current && !micMutedRef.current) {
                    startListeningRef.current();
                } else {
                    setPhase('idle');
                }
            };

            if (
                voiceMutedRef.current ||
                !text.trim() ||
                typeof window === 'undefined' ||
                !('speechSynthesis' in window)
            ) {
                finishSpeaking();
                return;
            }

            stopSpeaking();
            setPhase('speaking');

            try {
                const u = new SpeechSynthesisUtterance(text);
                u.lang = speechLang;
                u.rate = 1.04;
                const voices = window.speechSynthesis.getVoices();
                const preferred =
                    voices.find((v) => v.lang.toLowerCase() === speechLang.toLowerCase()) ??
                    voices.find((v) => v.lang.toLowerCase().startsWith(speechLang.slice(0, 2).toLowerCase()));
                if (preferred) {
                    u.voice = preferred;
                }

                let settled = false;
                const done = () => {
                    if (settled) return;
                    settled = true;
                    finishSpeaking();
                };

                u.onend = done;
                u.onerror = done;

                // Watchdog in case a browser fails to fire onend
                const maxMs = Math.min(18000, Math.max(4500, text.length * 95));
                ttsWatchdogRef.current = window.setTimeout(done, maxMs);
                window.speechSynthesis.speak(u);
            } catch {
                finishSpeaking();
            }
        },
        [stopSpeaking],
    );

    const sendTurn = useCallback(
        async (textToSend: string) => {
            const cleaned = textToSend.trim();
            if (!cleaned || sendingRef.current) return;

            sendingRef.current = true;
            stopRecognition();
            stopSpeaking();
            setBusy(true);
            setInterimText('');
            setStatusNote(null);
            setPhase('thinking');

            try {
                const res = await fetch('/voice/turn', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-XSRF-TOKEN': getCsrfToken(),
                        Accept: 'application/json',
                    },
                    body: JSON.stringify({
                        session_id: sessionRef.current?.id ?? null,
                        farmer_id: farmerIdRef.current ? Number(farmerIdRef.current) : null,
                        lang: langRef.current,
                        text: cleaned,
                    }),
                });
                const data = (await res.json()) as {
                    ok?: boolean;
                    reply?: string;
                    reply_hi?: string;
                    speech_lang?: string;
                    tool_events?: VoiceToolEvent[];
                    booked_code?: string | null;
                    session?: VoiceSession;
                };

                if (data.session) {
                    setSession(data.session);
                    sessionRef.current = data.session;
                }
                setLastTools(Array.isArray(data.tool_events) ? data.tool_events : []);
                if (data.booked_code) {
                    setLastBookedCode(data.booked_code);
                }
                setUtterance('');

                const spoken = data.reply ?? data.reply_hi ?? '';
                const sLang = data.speech_lang ?? (langRef.current === 'hi' ? 'hi-IN' : 'en-IN');
                speakReply(spoken, sLang);
            } catch {
                setStatusNote(
                    langRef.current === 'hi'
                        ? 'नेटवर्क धीमा था — कृपया फिर से बोलें।'
                        : 'Connection was slow — please speak again.',
                );
                if (liveActiveRef.current && !micMutedRef.current) {
                    startListeningRef.current();
                } else {
                    setPhase('idle');
                }
            } finally {
                sendingRef.current = false;
                setBusy(false);
            }
        },
        [speakReply, stopRecognition, stopSpeaking],
    );

    const startListening = useCallback(() => {
        if (!liveActiveRef.current || micMutedRef.current || sendingRef.current) return;

        const SpeechRec = getSpeechRecCtor();
        if (!SpeechRec) {
            setStatusNote(
                langRef.current === 'hi'
                    ? 'इस ब्राउज़र में लाइव माइक नहीं है — नीचे टाइप करें या त्वरित बटन दबाएँ।'
                    : 'Live mic is unavailable in this browser — type below or use a quick phrase.',
            );
            setPhase('idle');
            return;
        }

        stopRecognition();
        pendingSpeechRef.current = '';
        setInterimText('');
        setStatusNote(null);

        const rec = new SpeechRec();
        rec.lang = langRef.current === 'hi' ? 'hi-IN' : 'en-IN';
        rec.continuous = true;
        rec.interimResults = true;

        rec.onstart = () => {
            if (liveActiveRef.current) {
                setPhase('listening');
            }
        };

        rec.onresult = (evt) => {
            let full = '';
            for (let i = 0; i < evt.results.length; i += 1) {
                const seg = evt.results[i]?.[0]?.transcript ?? '';
                if (seg) full += `${seg} `;
            }
            const trimmed = full.trim();
            if (!trimmed) return;

            pendingSpeechRef.current = trimmed;
            setInterimText(trimmed);

            if (silenceTimerRef.current !== null) {
                window.clearTimeout(silenceTimerRef.current);
            }
            silenceTimerRef.current = window.setTimeout(() => {
                const toSend = pendingSpeechRef.current.trim();
                pendingSpeechRef.current = '';
                if (toSend && !sendingRef.current) {
                    void sendTurn(toSend);
                }
            }, SILENCE_SEND_MS);
        };

        rec.onerror = (evt) => {
            const errCode = evt?.error ?? '';
            if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
                setStatusNote(
                    langRef.current === 'hi'
                        ? 'माइक की अनुमति दें और फिर से शुरू करें।'
                        : 'Please allow microphone access and start again.',
                );
                liveActiveRef.current = false;
                setLiveActive(false);
                setPhase('idle');
            }
        };

        rec.onend = () => {
            // If user paused with captured speech, flush it; otherwise keep listening seamlessly.
            const leftover = pendingSpeechRef.current.trim();
            if (leftover && !sendingRef.current) {
                pendingSpeechRef.current = '';
                void sendTurn(leftover);
                return;
            }
            if (liveActiveRef.current && !micMutedRef.current && !sendingRef.current) {
                window.setTimeout(() => {
                    if (liveActiveRef.current && !micMutedRef.current && !sendingRef.current) {
                        startListeningRef.current();
                    }
                }, 250);
            }
        };

        recognitionRef.current = rec;
        try {
            rec.start();
        } catch {
            setPhase('idle');
        }
    }, [sendTurn, stopRecognition]);

    useEffect(() => {
        startListeningRef.current = startListening;
    }, [startListening]);

    // Cleanup mic & TTS on unmount
    useEffect(() => {
        return () => {
            liveActiveRef.current = false;
            clearTimers();
            stopRecognition();
            stopSpeaking();
        };
    }, [clearTimers, stopRecognition, stopSpeaking]);

    const startLiveCall = () => {
        liveActiveRef.current = true;
        setLiveActive(true);
        setMicMuted(false);
        micMutedRef.current = false;
        setStatusNote(null);
        startListening();
    };

    const endLiveCall = () => {
        liveActiveRef.current = false;
        setLiveActive(false);
        clearTimers();
        stopRecognition();
        stopSpeaking();
        setInterimText('');
        setPhase('idle');
    };

    const handleOrbClick = () => {
        if (!liveActive) {
            startLiveCall();
            return;
        }
        if (phase === 'speaking') {
            // Barge-in: immediately interrupt TTS and start listening
            stopSpeaking();
            startListening();
            return;
        }
        if (phase === 'listening' && pendingSpeechRef.current.trim()) {
            const toSend = pendingSpeechRef.current.trim();
            pendingSpeechRef.current = '';
            void sendTurn(toSend);
        }
    };

    const toggleMicMute = () => {
        const next = !micMuted;
        setMicMuted(next);
        micMutedRef.current = next;
        if (next) {
            stopRecognition();
            if (phase === 'listening') setPhase('idle');
        } else if (liveActiveRef.current && phase !== 'thinking' && phase !== 'speaking') {
            startListening();
        }
    };

    const toggleVoiceMute = () => {
        const next = !voiceMuted;
        setVoiceMuted(next);
        voiceMutedRef.current = next;
        if (next && phase === 'speaking') {
            stopSpeaking();
            if (liveActiveRef.current && !micMutedRef.current) {
                startListening();
            } else {
                setPhase('idle');
            }
        }
    };

    const handleFormTurn = (e: FormEvent) => {
        e.preventDefault();
        void sendTurn(utterance);
    };

    const handleReset = () => {
        endLiveCall();
        router.post(
            '/voice/reset',
            {},
            {
                preserveScroll: true,
                onSuccess: () => {
                    setSession(null);
                    sessionRef.current = null;
                    setLastTools([]);
                    setLastBookedCode(null);
                    setStatusNote(null);
                },
            },
        );
    };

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

    const selectedService = services.find((s) => s.slug === session?.service_slug);
    const confirmCount = session?.confirm_count ?? 0;

    const phaseHeadline =
        phase === 'listening'
            ? lang === 'hi'
                ? 'सुन रहा हूँ… बोलें'
                : 'Listening… speak naturally'
            : phase === 'thinking'
              ? lang === 'hi'
                  ? 'जाँच रहा हूँ…'
                  : 'Checking with tools…'
              : phase === 'speaking'
                ? lang === 'hi'
                    ? 'बोल रहा हूँ — रोकने के लिए टैप करें'
                    : 'Speaking — tap orb to interrupt'
                : liveActive
                  ? lang === 'hi'
                      ? 'लाइव कॉल चालू है'
                      : 'Live voice active'
                  : lang === 'hi'
                    ? 'लाइव बात शुरू करने के लिए दबाएँ'
                    : 'Tap to start live voice';

    const pageTitle =
        section === 'inbox' ? 'Unified Intake Inbox' : lang === 'hi' ? 'लाइव आवाज़ सहायक' : 'Dharti Live Voice';

    return (
        <AgriShell
            title={pageTitle}
            subtitle={
                section === 'inbox'
                    ? 'Telegram bot (long polling) & missed-call callbacks'
                    : lang === 'hi'
                      ? 'बिना रुके बात करें • दो बार "confirm kare" बोलने पर ही बुकिंग होगी'
                      : 'Hands-free live AI agent • Books only after you say "confirm kare" twice'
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
                ) : (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleReset}
                        className="bg-card font-semibold"
                    >
                        <RotateCcw className="size-4" />
                        <span>{lang === 'hi' ? 'नई बातचीत' : 'New Chat'}</span>
                    </Button>
                )
            }
        >
            {section === 'assistant' ? (
                <div className="grid grid-cols-1 items-start gap-6 pb-10 lg:grid-cols-12">
                    {/* Left / Top: Hands-Free Live Voice Stage */}
                    <Card className="overflow-hidden pt-0 lg:col-span-5">
                        <div className="halftone border-b border-sage/60 px-6 py-5">
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-teal">
                                    {lang === 'hi' ? 'धरती लाइव एजेंट' : 'Dharti Live Agent'}
                                </span>
                                <StatusMark tone={liveActive ? 'done' : 'neutral'}>
                                    {liveActive
                                        ? lang === 'hi'
                                            ? 'लाइव चालू'
                                            : 'Live'
                                        : lang === 'hi'
                                          ? 'तैयार'
                                          : 'Ready'}
                                </StatusMark>
                            </div>

                            {isStaff && farmers.length > 0 && (
                                <div className="mt-4 space-y-1.5">
                                    <Label htmlFor="voice-farmer">Active Farmer</Label>
                                    <Select
                                        value={farmerId}
                                        onValueChange={(v) => {
                                            if (v) setFarmerId(v);
                                        }}
                                    >
                                        <SelectTrigger id="voice-farmer" className="min-h-12 bg-white">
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

                            {/* Interactive Live Voice Orb */}
                            <div className="mt-6 flex flex-col items-center text-center">
                                <button
                                    type="button"
                                    onClick={handleOrbClick}
                                    aria-label={phaseHeadline}
                                    className={cn(
                                        'relative flex size-40 items-center justify-center rounded-full border-4 transition-all focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal',
                                        phase === 'listening'
                                            ? 'border-mustard bg-teal text-white shadow-lg ring-8 ring-mustard/35'
                                            : phase === 'thinking'
                                              ? 'animate-pulse border-sage bg-teal text-mustard shadow-md ring-4 ring-sage/40'
                                              : phase === 'speaking'
                                                ? 'border-leaf bg-leaf text-white shadow-lg ring-8 ring-leaf/25'
                                                : 'border-teal bg-card text-teal hover:bg-mustard/20',
                                    )}
                                >
                                    {phase === 'idle' && !liveActive ? (
                                        <img
                                            src="/images/spot-listening.jpg"
                                            alt=""
                                            className="size-32 rounded-full object-cover"
                                        />
                                    ) : phase === 'listening' ? (
                                        <Mic className="size-14" />
                                    ) : phase === 'thinking' ? (
                                        <Wrench className="size-12 animate-spin" />
                                    ) : (
                                        <Volume2 className="size-14" />
                                    )}
                                </button>

                                <p className="mt-4 text-lg font-bold text-teal">{phaseHeadline}</p>

                                {interimText && (
                                    <p className="mt-2 max-w-sm rounded-lg border border-sage/70 bg-card px-3 py-2 text-base text-teal">
                                        “{interimText}”
                                    </p>
                                )}

                                {statusNote && <p className="mt-2 text-base font-medium text-cherry">{statusNote}</p>}
                            </div>

                            {/* Live Call Controls (>=48px) */}
                            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                                {!liveActive ? (
                                    <Button
                                        type="button"
                                        size="lg"
                                        onClick={startLiveCall}
                                        className="min-h-12 flex-1 bg-mustard px-6 font-bold text-teal hover:bg-mustard/90"
                                    >
                                        <PhoneCall className="size-5" />
                                        <span>{lang === 'hi' ? 'लाइव बातचीत शुरू करें' : 'Start Live Voice'}</span>
                                    </Button>
                                ) : (
                                    <>
                                        <Button
                                            type="button"
                                            size="lg"
                                            onClick={endLiveCall}
                                            className="min-h-12 bg-cherry px-5 font-bold text-white hover:bg-cherry/90"
                                        >
                                            <PhoneOff className="size-5" />
                                            <span>{lang === 'hi' ? 'कॉल बंद करें' : 'End Call'}</span>
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="lg"
                                            onClick={toggleMicMute}
                                            className="min-h-12 bg-card font-semibold"
                                        >
                                            {micMuted ? (
                                                <MicOff className="size-5 text-cherry" />
                                            ) : (
                                                <Mic className="size-5" />
                                            )}
                                            <span>{micMuted ? 'Unmute Mic' : 'Mute Mic'}</span>
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="lg"
                                            onClick={toggleVoiceMute}
                                            className="min-h-12 bg-card font-semibold"
                                        >
                                            {voiceMuted ? (
                                                <VolumeX className="size-5 text-cherry" />
                                            ) : (
                                                <Volume2 className="size-5" />
                                            )}
                                            <span>{voiceMuted ? 'Voice Off' : 'Voice On'}</span>
                                        </Button>
                                    </>
                                )}
                            </div>
                        </div>

                        {/* Staged Booking & Double Confirmation Tracker */}
                        <CardContent className="space-y-4 pt-5">
                            {session?.awaiting_confirm && (
                                <div className="space-y-3 rounded-xl border-2 border-mustard bg-mustard/15 p-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-teal">
                                            {lang === 'hi'
                                                ? `बुकिंग पुष्टि (${confirmCount}/2)`
                                                : `Booking Confirmation (${confirmCount}/2)`}
                                        </span>
                                        <StatusMark tone="pending">
                                            {confirmCount === 0
                                                ? 'Say "confirm kare" (1/2)'
                                                : 'Say "confirm kare" again (2/2)'}
                                        </StatusMark>
                                    </div>
                                    <div className="grid grid-cols-3 gap-2 text-base">
                                        <div>
                                            <div className="text-muted-foreground">
                                                {lang === 'hi' ? 'मशीन' : 'Machine'}
                                            </div>
                                            <div className="font-semibold text-teal">
                                                {(lang === 'hi'
                                                    ? selectedService?.name_hi
                                                    : selectedService?.name_en) ??
                                                    session.service_slug ??
                                                    '—'}
                                            </div>
                                        </div>
                                        <div>
                                            <div className="text-muted-foreground">
                                                {lang === 'hi' ? 'दिन' : 'Date'}
                                            </div>
                                            <div className="font-semibold text-teal">
                                                {session.preferred_date ?? '—'}
                                            </div>
                                        </div>
                                        <div>
                                            <div className="text-muted-foreground">
                                                {lang === 'hi' ? 'फसल' : 'Crop'}
                                            </div>
                                            <div className="font-semibold text-teal">{session.crop ?? '—'}</div>
                                        </div>
                                    </div>
                                    <Button
                                        type="button"
                                        size="lg"
                                        disabled={busy}
                                        onClick={() => void sendTurn('confirm kare')}
                                        className="min-h-12 w-full bg-leaf font-bold text-white hover:bg-leaf/90"
                                    >
                                        <Check className="size-5" />
                                        <span>
                                            {confirmCount === 0
                                                ? lang === 'hi'
                                                    ? 'Confirm kare (पहली बार 1/2)'
                                                    : 'Say "Confirm kare" (1 of 2)'
                                                : lang === 'hi'
                                                  ? 'Confirm kare (दूसरी बार 2/2 — पक्का बुक करें)'
                                                  : 'Say "Confirm kare" (2 of 2 — Book Now)'}
                                        </span>
                                    </Button>
                                </div>
                            )}

                            {lastBookedCode && (
                                <div className="flex items-center justify-between gap-3 rounded-xl border border-leaf/60 bg-leaf/10 p-4">
                                    <div className="flex items-center gap-2 font-bold text-leaf">
                                        <CheckCircle2 className="size-5 shrink-0" />
                                        <span>
                                            {lang === 'hi'
                                                ? `बुकिंग पक्की हुई: ${lastBookedCode}`
                                                : `Booking Confirmed: ${lastBookedCode}`}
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

                            {lastTools.length > 0 && (
                                <div className="space-y-2">
                                    <div className="font-semibold text-muted-foreground">
                                        {lang === 'hi' ? 'एजेंट ने अभी किया:' : 'Latest agent actions:'}
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {lastTools.map((ev, i) => (
                                            <StatusMark key={`${ev.tool}-${i}`} tone={ev.ok ? 'done' : 'alert'}>
                                                {ev.label}
                                            </StatusMark>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {!session?.awaiting_confirm && !lastBookedCode && lastTools.length === 0 && (
                                <ol className="space-y-2 text-base text-muted-foreground">
                                    <li>
                                        <span className="font-semibold text-teal">1.</span>{' '}
                                        {lang === 'hi'
                                            ? 'लाइव बटन दबाएँ और सीधे बात करें।'
                                            : 'Tap Start Live Voice and speak naturally.'}
                                    </li>
                                    <li>
                                        <span className="font-semibold text-teal">2.</span>{' '}
                                        {lang === 'hi'
                                            ? 'एजेंट अपने आप आपके खेत और दाम जाँचेगा।'
                                            : 'Agent checks your fields, rates, and queue automatically.'}
                                    </li>
                                    <li>
                                        <span className="font-semibold text-teal">3.</span>{' '}
                                        {lang === 'hi'
                                            ? 'बुकिंग के लिए दो बार "confirm kare" बोलें।'
                                            : 'Say "confirm kare" twice to finalize any booking.'}
                                    </li>
                                </ol>
                            )}
                        </CardContent>
                    </Card>

                    {/* Right / Bottom: Live Conversation Transcript + Quiet Text Bar */}
                    <Card className="flex flex-col lg:col-span-7">
                        <CardHeader className="border-b border-sage/60 pb-4">
                            <CardTitle className="text-xl">
                                {lang === 'hi' ? 'लाइव बातचीत' : 'Live Conversation'}
                            </CardTitle>
                            <CardDescription>
                                {lang === 'hi'
                                    ? 'मशीन के दाम, आपका खेत, बारी या नई बुकिंग — सीधे बोलें।'
                                    : 'Ask rates, check your queue, or book a machine hands-free.'}
                            </CardDescription>
                        </CardHeader>

                        <CardContent className="flex flex-1 flex-col gap-4 pt-5">
                            <div className="max-h-[420px] min-h-[260px] flex-1 space-y-3 overflow-y-auto pr-1">
                                {transcript.length === 0 ? (
                                    <div className="halftone rounded-xl border border-sage/60 p-6 text-center">
                                        <p className="font-semibold text-teal">
                                            {lang === 'hi'
                                                ? 'नमस्ते! ऊपर "लाइव बातचीत शुरू करें" दबाएँ या नीचे एक वाक्य चुनें।'
                                                : 'Namaste! Tap "Start Live Voice" to talk hands-free, or pick a quick prompt below.'}
                                        </p>
                                    </div>
                                ) : (
                                    transcript.map((item, idx) => {
                                        const isFarmer = item.role === 'farmer';
                                        return (
                                            <div
                                                key={`${item.role}-${idx}`}
                                                className={cn(
                                                    'flex flex-col gap-1.5',
                                                    isFarmer ? 'items-end' : 'items-start',
                                                )}
                                            >
                                                <div
                                                    className={cn(
                                                        'max-w-[88%] rounded-2xl px-4 py-3 text-base',
                                                        isFarmer
                                                            ? 'bg-teal text-white'
                                                            : 'border border-sage bg-background text-teal',
                                                    )}
                                                >
                                                    <div className="flex items-start justify-between gap-3">
                                                        <p className="leading-relaxed">{item.text}</p>
                                                        {!isFarmer && (
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon"
                                                                aria-label="Read reply aloud"
                                                                onClick={() =>
                                                                    speakReply(
                                                                        item.text,
                                                                        /[\u0900-\u097F]/.test(item.text)
                                                                            ? 'hi-IN'
                                                                            : 'en-IN',
                                                                    )
                                                                }
                                                                className="size-9 shrink-0 text-teal"
                                                            >
                                                                <Volume2 className="size-4" />
                                                            </Button>
                                                        )}
                                                    </div>

                                                    {!isFarmer && item.tools && item.tools.length > 0 && (
                                                        <div className="mt-2 flex flex-wrap gap-2 border-t border-sage/50 pt-2">
                                                            {item.tools.map((ev, ti) => (
                                                                <StatusMark
                                                                    key={`${ev.tool}-${ti}`}
                                                                    tone={ev.ok ? 'done' : 'alert'}
                                                                >
                                                                    {ev.label}
                                                                </StatusMark>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}

                                {phase === 'thinking' && (
                                    <div className="flex items-start">
                                        <div className="rounded-2xl border border-sage bg-background px-4 py-3 text-base text-muted-foreground">
                                            {lang === 'hi' ? 'जवाब तैयार हो रहा है…' : 'Thinking…'}
                                        </div>
                                    </div>
                                )}
                                <div ref={transcriptEndRef} />
                            </div>

                            {/* Quick Prompts */}
                            <div className="flex flex-wrap gap-2">
                                {(lang === 'hi'
                                    ? ['कल सोयाबीन के लिए ट्रैक्टर चाहिए', 'मशीन के दाम क्या हैं?', 'मेरी बुकिंग और खाता बताओ']
                                    : [
                                          'I need a tractor tomorrow for soybean',
                                          'What are today’s machine rates?',
                                          'Check my bookings and khata dues',
                                      ]
                                ).map((phrase) => (
                                    <Button
                                        key={phrase}
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={busy}
                                        onClick={() => void sendTurn(phrase)}
                                        className="h-auto min-h-12 bg-card px-4 py-2 text-left whitespace-normal"
                                    >
                                        {phrase}
                                    </Button>
                                ))}
                            </div>

                            {/* Quiet-mode text input */}
                            <form onSubmit={handleFormTurn} className="flex gap-2">
                                <Input
                                    value={utterance}
                                    onChange={(e) => setUtterance(e.target.value)}
                                    placeholder={
                                        lang === 'hi'
                                            ? 'या यहाँ लिखें… (जैसे: "कल ट्रैक्टर चाहिए")'
                                            : 'Or type here… (e.g. "Book tractor tomorrow for soybean")'
                                    }
                                    className="min-h-12 bg-white"
                                />
                                <Button
                                    type="submit"
                                    size="lg"
                                    disabled={busy || !utterance.trim()}
                                    className="min-h-12 bg-mustard px-5 font-bold text-teal hover:bg-mustard/90"
                                >
                                    <Send className="size-4" />
                                    <span>{lang === 'hi' ? 'भेजें' : 'Send'}</span>
                                </Button>
                            </form>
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

interface SpeechRecognitionLike {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onstart: (() => void) | null;
    onend: (() => void) | null;
    onerror: ((event: { error?: string }) => void) | null;
    onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    start: () => void;
    stop: () => void;
}
