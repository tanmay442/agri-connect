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

export interface SharedProps {
    name: string;
    status: string | null;
    auth: {
        user: User | null;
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
