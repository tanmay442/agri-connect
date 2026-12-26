import { useCallback, useEffect, useRef, useState } from 'react';
import { getCsrfToken } from '@/types';

export type GeminiLiveState = 'idle' | 'connecting' | 'listening' | 'tool' | 'speaking';

export interface LiveDraft {
    service_name: string | null;
    preferred_date: string | null;
    crop: string | null;
}

interface LiveTokenResponse {
    ok: boolean;
    error?: string;
    token?: string;
    ws_url?: string;
    model?: string;
    session_id?: number;
    farmer_id?: number | null;
    system_instruction?: string;
    tools?: unknown[];
}

interface LiveToolResponse {
    ok: boolean;
    result: unknown;
    booked_code?: string | null;
    confirm_count?: number;
    awaiting_confirm?: boolean;
    draft?: LiveDraft;
    tool_events?: Array<{ tool: string; label: string; ok: boolean }>;
}

const TARGET_INPUT_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

/** Crisp ChatGPT-style rising chime when Live Voice mic activates (pure Web Audio, zero external files). */
function playLiveSound(kind: 'activate' | 'deactivate' | 'booked') {
    try {
        const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;

        const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + startOffset);
            gain.gain.setValueAtTime(0.0001, now + startOffset);
            gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.018);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + startOffset);
            osc.stop(now + startOffset + duration + 0.02);
        };

        if (kind === 'activate') {
            playTone(523.25, 0, 0.14, 0.16); // C5
            playTone(783.99, 0.08, 0.2, 0.18); // G5
        } else if (kind === 'deactivate') {
            playTone(659.25, 0, 0.12, 0.12); // E5
            playTone(440.0, 0.07, 0.16, 0.11); // A4
        } else {
            playTone(587.33, 0, 0.12, 0.14); // D5
            playTone(880.0, 0.09, 0.22, 0.16); // A5
        }

        window.setTimeout(() => {
            void ctx.close().catch(() => {});
        }, 450);
    } catch {
        // ignore if audio autoplay blocked
    }
}

function downsampleToInt16(input: Float32Array, inputRate: number, targetRate: number): Int16Array {
    if (inputRate === targetRate) {
        const out = new Int16Array(input.length);
        for (let i = 0; i < input.length; i += 1) {
            const s = Math.max(-1, Math.min(1, input[i]));
            out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }
        return out;
    }
    const ratio = inputRate / targetRate;
    const newLen = Math.max(1, Math.floor(input.length / ratio));
    const out = new Int16Array(newLen);
    let offsetResult = 0;
    let offsetBuffer = 0;
    while (offsetResult < newLen) {
        const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
        let accum = 0;
        let count = 0;
        for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i += 1) {
            accum += input[i];
            count += 1;
        }
        const sample = count > 0 ? Math.max(-1, Math.min(1, accum / count)) : 0;
        out[offsetResult] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        offsetResult += 1;
        offsetBuffer = nextOffsetBuffer;
    }
    return out;
}

function int16ToBase64(pcm: Int16Array): string {
    const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
}

function base64ToFloat32(b64: string): Float32Array {
    const binary = atob(b64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
        bytes[i] = binary.charCodeAt(i);
    }
    const view = new DataView(bytes.buffer);
    const samples = new Float32Array(Math.floor(len / 2));
    for (let i = 0; i < samples.length; i += 1) {
        samples[i] = view.getInt16(i * 2, true) / 32768;
    }
    return samples;
}

function friendlyToolLabel(name: string, lang: 'en' | 'hi'): string {
    const map: Record<string, { en: string; hi: string }> = {
        get_farmer_profile_and_fields: { en: 'Checking your saved fields…', hi: 'आपके खेत जाँच रहा हूँ…' },
        list_services_and_rates: { en: 'Checking live machine rates…', hi: 'मशीनों के दाम जाँच रहा हूँ…' },
        check_booking_status_and_queue: {
            en: 'Checking your bookings & operator…',
            hi: 'आपकी बुकिंग और ऑपरेटर जाँच रहा हूँ…',
        },
        get_farmer_khata_bills: { en: 'Checking your Khata bills…', hi: 'आपके खाता बिल जाँच रहा हूँ…' },
        stage_booking_draft: { en: 'Preparing booking summary…', hi: 'बुकिंग सारांश तैयार कर रहा हूँ…' },
        record_booking_confirmation: { en: 'Recording confirmation…', hi: 'पुष्टि दर्ज कर रहा हूँ…' },
        create_booking: { en: 'Finalizing booking…', hi: 'बुकिंग पक्की कर रहा हूँ…' },
        request_manager_callback: { en: 'Requesting manager callback…', hi: 'प्रबंधक कॉल अनुरोध भेज रहा हूँ…' },
    };
    const item = map[name];
    if (!item) return lang === 'hi' ? 'जाँच रहा हूँ…' : 'Working…';
    return lang === 'hi' ? item.hi : item.en;
}

export function useGeminiLive(lang: 'en' | 'hi') {
    const [state, setState] = useState<GeminiLiveState>('idle');
    const [micMuted, setMicMuted] = useState(false);
    const [audioLevel, setAudioLevel] = useState(0);
    const [toolStatus, setToolStatus] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [awaitingConfirm, setAwaitingConfirm] = useState(false);
    const [confirmCount, setConfirmCount] = useState(0);
    const [draft, setDraft] = useState<LiveDraft | null>(null);
    const [bookedCode, setBookedCode] = useState<string | null>(null);

    const wsRef = useRef<WebSocket | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const captureCtxRef = useRef<AudioContext | null>(null);
    const processorRef = useRef<ScriptProcessorNode | null>(null);
    const playbackCtxRef = useRef<AudioContext | null>(null);
    const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
    const nextPlayTimeRef = useRef(0);
    const sessionIdRef = useRef<number | null>(null);
    const farmerIdRef = useRef<number | null>(null);
    const micMutedRef = useRef(false);
    const langRef = useRef<'en' | 'hi'>(lang);

    useEffect(() => {
        langRef.current = lang;
    }, [lang]);

    useEffect(() => {
        micMutedRef.current = micMuted;
    }, [micMuted]);

    const flushPlayback = useCallback(() => {
        for (const src of activeSourcesRef.current) {
            try {
                src.stop();
            } catch {
                // already stopped
            }
        }
        activeSourcesRef.current.clear();
        if (playbackCtxRef.current) {
            nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
        }
    }, []);

    const stop = useCallback(() => {
        flushPlayback();

        if (processorRef.current) {
            processorRef.current.onaudioprocess = null;
            try {
                processorRef.current.disconnect();
            } catch {
                // ignore
            }
            processorRef.current = null;
        }
        if (captureCtxRef.current) {
            void captureCtxRef.current.close().catch(() => {});
            captureCtxRef.current = null;
        }
        if (playbackCtxRef.current) {
            void playbackCtxRef.current.close().catch(() => {});
            playbackCtxRef.current = null;
        }
        if (streamRef.current) {
            for (const track of streamRef.current.getTracks()) {
                track.stop();
            }
            streamRef.current = null;
        }
        if (wsRef.current) {
            if (wsRef.current.readyState === WebSocket.OPEN) {
                playLiveSound('deactivate');
            }
            wsRef.current.onopen = null;
            wsRef.current.onmessage = null;
            wsRef.current.onerror = null;
            wsRef.current.onclose = null;
            try {
                wsRef.current.close();
            } catch {
                // ignore
            }
            wsRef.current = null;
        }

        setState('idle');
        setAudioLevel(0);
        setToolStatus(null);
    }, [flushPlayback]);

    useEffect(() => {
        return () => stop();
    }, [stop]);

    const playPcmChunk = useCallback((b64: string) => {
        const ctx = playbackCtxRef.current;
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            void ctx.resume();
        }

        const samples = base64ToFloat32(b64);
        if (samples.length === 0) return;

        // Visual amplitude from output audio
        let sumSq = 0;
        for (let i = 0; i < samples.length; i += 8) {
            sumSq += samples[i] * samples[i];
        }
        const rms = Math.sqrt(sumSq / Math.max(1, samples.length / 8));
        setAudioLevel(Math.min(1, rms * 3.8));
        setState('speaking');

        const buffer = ctx.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
        buffer.getChannelData(0).set(samples);

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);

        const now = ctx.currentTime;
        const startAt = Math.max(now + 0.015, nextPlayTimeRef.current);
        nextPlayTimeRef.current = startAt + buffer.duration;

        activeSourcesRef.current.add(source);
        source.onended = () => {
            activeSourcesRef.current.delete(source);
            if (activeSourcesRef.current.size === 0 && wsRef.current?.readyState === WebSocket.OPEN) {
                setState((prev) => (prev === 'speaking' ? 'listening' : prev));
                setAudioLevel(0);
            }
        };
        source.start(startAt);
    }, []);

    const handleToolCalls = useCallback(
        async (functionCalls: Array<{ id?: string; name: string; args?: Record<string, unknown> }>) => {
            const ws = wsRef.current;
            const sessionId = sessionIdRef.current;
            if (!ws || ws.readyState !== WebSocket.OPEN || !sessionId) return;

            setState('tool');
            const responses: Array<{ id?: string; name: string; response: { result: unknown } }> = [];

            for (const fc of functionCalls) {
                setToolStatus(friendlyToolLabel(fc.name, langRef.current));
                try {
                    const res = await fetch('/voice/live-tool', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'X-XSRF-TOKEN': getCsrfToken(),
                            Accept: 'application/json',
                        },
                        body: JSON.stringify({
                            session_id: sessionId,
                            farmer_id: farmerIdRef.current,
                            name: fc.name,
                            args: fc.args ?? {},
                        }),
                    });
                    const data = (await res.json()) as LiveToolResponse;
                    setAwaitingConfirm(Boolean(data.awaiting_confirm));
                    setConfirmCount(data.confirm_count ?? 0);
                    if (data.draft) setDraft(data.draft);
                    if (data.booked_code) {
                        setBookedCode(data.booked_code);
                        playLiveSound('booked');
                    }

                    responses.push({
                        id: fc.id,
                        name: fc.name,
                        response: { result: data.result },
                    });
                } catch {
                    responses.push({
                        id: fc.id,
                        name: fc.name,
                        response: { result: { ok: false, error: 'Tool call failed temporarily.' } },
                    });
                }
            }

            setToolStatus(null);
            if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
                setState('listening');
            }
        },
        [],
    );

    const start = useCallback(
        async (farmerId: number | null) => {
            stop();
            setError(null);
            setBookedCode(null);
            setAwaitingConfirm(false);
            setConfirmCount(0);
            setDraft(null);
            setMicMuted(false);
            micMutedRef.current = false;
            setState('connecting');

            try {
                // 1. Request microphone permission immediately on user gesture
                if (!navigator.mediaDevices?.getUserMedia) {
                    throw new Error(
                        langRef.current === 'hi'
                            ? 'इस ब्राउज़र में माइक उपलब्ध नहीं है।'
                            : 'Microphone access is not available in this browser.',
                    );
                }
                const stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        autoGainControl: true,
                        channelCount: 1,
                    },
                });
                streamRef.current = stream;

                // 2. Mint single-use ephemeral token from our Laravel Rust backend
                const tokenRes = await fetch('/voice/live-token', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-XSRF-TOKEN': getCsrfToken(),
                        Accept: 'application/json',
                    },
                    body: JSON.stringify({ farmer_id: farmerId, lang: langRef.current }),
                });
                const tokenData = (await tokenRes.json()) as LiveTokenResponse;
                if (!tokenRes.ok || !tokenData.ok || !tokenData.token || !tokenData.ws_url || !tokenData.model) {
                    throw new Error(tokenData.error ?? 'Could not start Gemini Live session.');
                }

                sessionIdRef.current = tokenData.session_id ?? null;
                farmerIdRef.current = tokenData.farmer_id ?? farmerId;

                // 3. Prepare playback AudioContext (24kHz) and capture AudioContext
                const playbackCtx = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
                playbackCtxRef.current = playbackCtx;
                nextPlayTimeRef.current = playbackCtx.currentTime;

                const captureCtx = new AudioContext();
                captureCtxRef.current = captureCtx;

                // 4. Open bidirectional WebSocket to Gemini 3.8 Live using ephemeral access_token
                const ws = new WebSocket(`${tokenData.ws_url}?access_token=${encodeURIComponent(tokenData.token)}`);
                wsRef.current = ws;

                ws.onopen = () => {
                    ws.send(
                        JSON.stringify({
                            setup: {
                                model: tokenData.model,
                                generationConfig: {
                                    responseModalities: ['AUDIO'],
                                    speechConfig: {
                                        voiceConfig: {
                                            prebuiltVoiceConfig: { voiceName: 'Aoede' },
                                        },
                                    },
                                },
                                systemInstruction: {
                                    parts: [{ text: tokenData.system_instruction ?? '' }],
                                },
                                tools: [{ functionDeclarations: tokenData.tools ?? [] }],
                            },
                        }),
                    );
                };

                ws.onmessage = async (evt) => {
                    const raw = typeof evt.data === 'string' ? evt.data : await (evt.data as Blob).text();
                    let msg: {
                        setupComplete?: Record<string, unknown>;
                        serverContent?: {
                            interrupted?: boolean;
                            turnComplete?: boolean;
                            modelTurn?: {
                                parts?: Array<{
                                    inlineData?: { mimeType?: string; data?: string };
                                }>;
                            };
                        };
                        toolCall?: {
                            functionCalls?: Array<{ id?: string; name: string; args?: Record<string, unknown> }>;
                        };
                    };
                    try {
                        msg = JSON.parse(raw);
                    } catch {
                        return;
                    }

                    if (msg.setupComplete) {
                        setState('listening');
                        playLiveSound('activate');

                        // Start streaming 16kHz PCM mic frames to Gemini Live
                        const source = captureCtx.createMediaStreamSource(stream);
                        const processor = captureCtx.createScriptProcessor(4096, 1, 1);
                        processorRef.current = processor;

                        processor.onaudioprocess = (audioEvent) => {
                            if (ws.readyState !== WebSocket.OPEN || micMutedRef.current) return;
                            const channel = audioEvent.inputBuffer.getChannelData(0);

                            // Update visual level while listening
                            if (activeSourcesRef.current.size === 0) {
                                let sumSq = 0;
                                for (let i = 0; i < channel.length; i += 16) {
                                    sumSq += channel[i] * channel[i];
                                }
                                const rms = Math.sqrt(sumSq / Math.max(1, channel.length / 16));
                                setAudioLevel(Math.min(1, rms * 5.0));
                            }

                            const pcm16 = downsampleToInt16(channel, captureCtx.sampleRate, TARGET_INPUT_RATE);
                            ws.send(
                                JSON.stringify({
                                    realtimeInput: {
                                        audio: {
                                            mimeType: 'audio/pcm;rate=16000',
                                            data: int16ToBase64(pcm16),
                                        },
                                    },
                                }),
                            );
                        };

                        source.connect(processor);
                        processor.connect(captureCtx.destination);
                        return;
                    }

                    if (msg.serverContent?.interrupted) {
                        flushPlayback();
                        setState('listening');
                    }

                    const parts = msg.serverContent?.modelTurn?.parts ?? [];
                    for (const part of parts) {
                        if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/pcm')) {
                            playPcmChunk(part.inlineData.data);
                        }
                    }

                    if (msg.toolCall?.functionCalls && msg.toolCall.functionCalls.length > 0) {
                        void handleToolCalls(msg.toolCall.functionCalls);
                    }
                };

                ws.onerror = () => {
                    setError(
                        langRef.current === 'hi'
                            ? 'लाइव ऑडियो कनेक्शन टूट गया — फिर से शुरू करें।'
                            : 'Live voice connection interrupted — tap to reconnect.',
                    );
                };

                ws.onclose = () => {
                    stop();
                };
            } catch (err) {
                stop();
                setError(
                    err instanceof Error
                        ? err.message
                        : langRef.current === 'hi'
                          ? 'लाइव वॉइस शुरू नहीं हो सकी।'
                          : 'Could not start live voice.',
                );
            }
        },
        [flushPlayback, handleToolCalls, playPcmChunk, stop],
    );

    const toggleMute = useCallback(() => {
        setMicMuted((prev) => {
            const next = !prev;
            micMutedRef.current = next;
            if (next) setAudioLevel(0);
            return next;
        });
    }, []);

    return {
        state,
        isLive: state !== 'idle',
        micMuted,
        audioLevel,
        toolStatus,
        error,
        awaitingConfirm,
        confirmCount,
        draft,
        bookedCode,
        start,
        stop,
        toggleMute,
    };
}
