export type UserRole = 'farmer' | 'sarpanch' | 'manager' | 'operator' | 'mechanic' | 'owner';

export interface User {
    id: number;
    name: string;
    email: string;
    phone: string | null;
    avatar: string | null;
    role: UserRole;
    preferred_lang: string;
    last_seen_at: string | null;
}

export interface Village {
    id: number;
    ulid: string;
    name: string;
    name_hi: string | null;
    distance_km: number;
    travel_minutes: number;
    bigha_sq_ft: number;
    is_verified: boolean;
    lat: number | null;
    lng: number | null;
}

export interface FarmerGroup {
    id: number;
    ulid: string;
    name: string;
    village_id: number | null;
    sarpanch_name: string | null;
    sarpanch_phone: string | null;
    discount_percent: number;
}

export interface Field {
    id: number;
    ulid: string;
    farmer_id: number;
    name: string;
    crop: string | null;
    area_sq_m: number;
    original_area_value: number;
    original_area_unit: string;
    bigha_sq_ft_used: number;
    lat: number | null;
    lng: number | null;
    pin_source: string | null;
}

export interface Farmer {
    id: number;
    ulid: string;
    user_id: number | null;
    name: string;
    phone: string;
    village_id: number | null;
    custom_village_name: string | null;
    group_id: number | null;
    group_approved: boolean;
    dues_paise: number;
    preferred_lang: string;
    notes: string | null;
    village?: Village | null;
    group?: FarmerGroup | null;
    fields?: Field[];
}

export interface RentalService {
    id: number;
    slug: string;
    name_en: string;
    name_hi: string;
    category: string;
    billing_unit: string;
    rate_paise: number;
    deposit_paise: number;
    rate_assumed: boolean;
    active: boolean;
    description_hi: string | null;
}

export interface Machine {
    id: number;
    ulid: string;
    code: string;
    name: string;
    category?: string;
    machine_type: string;
    status: string;
    engine_hours: number;
    next_service_at_hours: number;
    fuel_norm_l_per_hr: number;
    is_small_tool: boolean;
    notes: string | null;
}

export interface Operator {
    id: number;
    ulid: string;
    user_id: number | null;
    name: string;
    phone: string;
    skills: string;
    on_leave: boolean;
    active: boolean;
}

export interface Assignment {
    id: number;
    ulid: string;
    booking_id: number;
    machine_id: number;
    operator_id: number | null;
    starts_at: string;
    ends_at: string;
    travel_minutes: number;
    status: string;
    booking?: Booking | null;
    machine?: Machine | null;
    operator?: Operator | null;
}

export interface Booking {
    id: number;
    ulid: string;
    booking_code: string;
    farmer_id: number;
    field_id: number | null;
    service_id: number;
    crop: string | null;
    preferred_date: string;
    status: string;
    source: string;
    wait_days: number;
    window_closes_in_days: number | null;
    after_rain: boolean;
    crop_at_risk: boolean;
    crop_at_risk_confirmed: boolean;
    pushed_back_count: number;
    priority_score: number;
    manual_score_override: number | null;
    quoted_rate_paise: number;
    group_discount_applied: boolean;
    notes: string | null;
    created_at: string;
    farmer?: Farmer | null;
    field?: Field | null;
    service?: RentalService | null;
    assignments?: Assignment[];
}

export interface ScoreBreakdown {
    wait_points: number;
    window_points: number;
    rain_points: number;
    crop_risk_points: number;
    pushed_back_points: number;
    computed_total: number;
    manual_override: number | null;
    effective_score: number;
}

export interface ScoredBookingRow {
    booking: Booking;
    breakdown: ScoreBreakdown;
}

export interface AuditLog {
    id: number;
    actor_user_id: number | null;
    actor_type: string;
    event: string;
    subject_type: string;
    subject_id: string;
    summary: string;
    reason: string | null;
    created_at: string;
}

export interface JumpRequest {
    id: number;
    ulid: string;
    booking_id: number;
    requested_by_user_id: number;
    requested_score: number;
    reason: string;
    status: string;
    decision_note: string | null;
    created_at: string;
    booking?: Booking | null;
}

export interface FuelLog {
    id: number;
    ulid: string;
    machine_id: number;
    field_job_id: number | null;
    litres: number;
    cost_paise: number;
    hour_meter: number | null;
    anomaly_flagged: boolean;
    anomaly_reason: string | null;
    created_at: string;
    machine?: Machine | null;
}

export interface FieldJob {
    id: number;
    ulid: string;
    assignment_id: number;
    booking_id: number;
    machine_id: number;
    operator_id: number | null;
    status: string;
    start_hour_meter: number | null;
    end_hour_meter: number | null;
    start_photo_url: string | null;
    end_photo_url: string | null;
    estimated_acres: number | null;
    confirmed_acres: number | null;
    farmer_confirmed_area: boolean;
    operator_confirmed_area: boolean;
    waiting_minutes: number;
    waiting_reason: string | null;
    operator_notes: string | null;
    started_at: string | null;
    completed_at: string | null;
    assignment?: Assignment | null;
    booking?: Booking | null;
    machine?: Machine | null;
    operator?: Operator | null;
    fuel_logs?: FuelLog[];
}

export interface BillAdjustment {
    id: number;
    bill_id: number;
    delta_paise: number;
    reason: string;
    created_at: string;
}

export interface KhataPayment {
    id: number;
    bill_id: number;
    amount_paise: number;
    method: string;
    reference: string | null;
    paid_at: string;
}

export interface Bill {
    id: number;
    ulid: string;
    bill_number: string;
    booking_id: number;
    field_job_id: number | null;
    farmer_id: number;
    billed_quantity: number;
    billing_unit: string;
    rate_paise: number;
    subtotal_paise: number;
    gst_paise: number;
    adjustments_paise: number;
    total_paise: number;
    paid_paise: number;
    status: string;
    payment_mode: string;
    promised_pay_date: string | null;
    upi_uri: string | null;
    sent_at: string | null;
    created_at: string;
    farmer?: Farmer | null;
    booking?: Booking | null;
    adjustments?: BillAdjustment[];
    payments?: KhataPayment[];
}

export interface BaarishPlan {
    id: number;
    ulid: string;
    trigger_type: string;
    scope_type?: string;
    village_id?: number | null;
    machine_id?: number | null;
    award_weather_bonus?: boolean;
    trigger_note: string | null;
    rain_mm: number | null;
    shift_hours: number;
    affected_assignments_json: Array<{
        assignment_id: number;
        booking_id: number;
        booking_code: string;
        farmer_name: string;
        machine_code: string;
        old_starts_at: string;
        new_starts_at: string;
        new_ends_at: string;
    }>;
    ai_explanation_hi: string | null;
    ai_explanation_en: string | null;
    farmer_notices_json: Array<{
        farmer_name: string;
        phone: string;
        message_hi: string;
    }>;
    status: string;
    created_at: string;
    approved_at: string | null;
}

export interface VoiceToolEvent {
    tool: string;
    label: string;
    ok: boolean;
}

export interface VoiceTranscriptEntry {
    role: string;
    text: string;
    tools?: VoiceToolEvent[];
    booked_code?: string | null;
}

export interface VoiceSession {
    id: number;
    ulid: string;
    farmer_id: number | null;
    channel: string;
    service_slug: string | null;
    field_id: number | null;
    preferred_date: string | null;
    crop: string | null;
    unclear_count: number;
    awaiting_confirm: boolean;
    confirm_count: number;
    agent_conversation_id: string | null;
    status: string;
    transcript_json: VoiceTranscriptEntry[];
    booking_id: number | null;
}

export interface IntakeItem {
    id: number;
    ulid: string;
    channel: string;
    farmer_id: number | null;
    phone: string | null;
    sender_name: string | null;
    telegram_chat_id: number | null;
    summary: string;
    transcript: string | null;
    status: string;
    created_at: string;
    farmer?: Farmer | null;
}

export interface FinancialEntry {
    id: number;
    ulid: string;
    entry_type: string;
    machine_id: number | null;
    operator_id: number | null;
    title: string;
    amount_paise: number;
    subsidy_percent: number | null;
    claim_status: string;
    entry_date: string;
    notes: string | null;
    machine?: Machine | null;
    operator?: Operator | null;
}

export interface OperatorPayRow {
    id: number;
    name: string;
    phone: string;
    jobs_count: number;
    total_hours: number;
    wage_rate_paise: number;
    payable_paise: number;
    paid_entries_paise: number;
}

export interface AppNotification {
    id: number;
    ulid: string;
    user_id: number | null;
    role_target: string | null;
    title: string;
    body: string;
    category: string;
    action_url: string | null;
    read_at: string | null;
    created_at: string;
}

export interface OperatorPayRow {
    id: number;
    name: string;
    phone: string;
    jobs_count: number;
    total_hours: number;
    wage_rate_paise: number;
    payable_paise: number;
    paid_entries_paise: number;
}

export interface SharedProps {
    name: string;
    status: string | null;
    auth: {
        user: User | null;
    };
    notifications?: {
        unread_count: number;
        items: AppNotification[];
    };
    flash?: {
        toast?: string;
    };
    [key: string]: unknown;
}

export const SQ_M_PER_ACRE = 4046.8564224;
export const SQ_M_PER_SQ_FT = 0.09290304;
export const DEFAULT_BIGHA_SQ_FT = 12_000;

export function formatInr(paise: number): string {
    const rupees = paise / 100;
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
    }).format(rupees);
}

export function areaToSqM(value: number, unit: string, bighaSqFt = DEFAULT_BIGHA_SQ_FT): number {
    switch (unit) {
        case 'acre':
            return value * SQ_M_PER_ACRE;
        case 'hectare':
            return value * 10_000;
        case 'sq_m':
            return value;
        case 'sq_km':
            return value * 1_000_000;
        default:
            return value * bighaSqFt * SQ_M_PER_SQ_FT;
    }
}

export function sqMToAcres(sqM: number): number {
    return sqM / SQ_M_PER_ACRE;
}

export function sqMToBigha(sqM: number, bighaSqFt = DEFAULT_BIGHA_SQ_FT): number {
    return sqM / (bighaSqFt * SQ_M_PER_SQ_FT);
}

export function unitLabel(unit: string, lang: 'hi' | 'en'): string {
    if (lang === 'hi') {
        switch (unit) {
            case 'hour':
                return 'घंटा';
            case 'acre':
                return 'एकड़';
            case 'day':
                return 'दिन';
            default:
                return unit;
        }
    }
    switch (unit) {
        case 'hour':
            return 'hr';
        case 'acre':
            return 'acre';
        case 'day':
            return 'day';
        default:
            return unit;
    }
}

export function roleLabel(role: UserRole, lang: 'hi' | 'en'): string {
    const labels: Record<UserRole, { hi: string; en: string }> = {
        farmer: { hi: 'किसान', en: 'Farmer' },
        sarpanch: { hi: 'सरपंच / समूह प्रमुख', en: 'Sarpanch / Group Lead' },
        manager: { hi: 'प्रबंधक', en: 'Manager' },
        operator: { hi: 'ऑपरेटर', en: 'Operator' },
        mechanic: { hi: 'मिस्त्री', en: 'Mechanic' },
        owner: { hi: 'मालिक', en: 'Owner' },
    };
    return labels[role]?.[lang] ?? role;
}

export function getCsrfToken(): string {
    if (typeof document === 'undefined') return '';
    const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
}

export function speakHindi(text: string): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'hi-IN';
    utterance.rate = 0.92;
    window.speechSynthesis.speak(utterance);
}
