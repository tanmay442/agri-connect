import { CheckCircle2, CircleDot, Clock3, XCircle, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Tone = 'done' | 'alert' | 'pending' | 'neutral';

const TONES: Record<Tone, { icon: LucideIcon; className: string }> = {
    done: { icon: CheckCircle2, className: 'text-leaf' },
    alert: { icon: XCircle, className: 'text-cherry' },
    pending: { icon: Clock3, className: 'text-foreground' },
    neutral: { icon: CircleDot, className: 'text-muted-foreground' },
};

/** Status shown as icon + word, so colour is never the only signal. */
export function StatusMark({
    tone,
    icon,
    children,
    className,
}: {
    tone: Tone;
    icon?: LucideIcon;
    children: ReactNode;
    className?: string;
}) {
    const Icon = icon ?? TONES[tone].icon;
    return (
        <span className={cn('inline-flex items-center gap-1.5 font-medium', TONES[tone].className, className)}>
            <Icon className="size-4 shrink-0" aria-hidden />
            <span>{children}</span>
        </span>
    );
}

const STATUS_LABELS: Record<string, { hi: string; en: string }> = {
    asked: { hi: 'माँगी गई', en: 'Requested' },
    pending: { hi: 'बाकी', en: 'Pending' },
    proposed: { hi: 'प्रस्तावित', en: 'Proposed' },
    confirmed: { hi: 'पक्की', en: 'Confirmed' },
    scheduled: { hi: 'तय', en: 'Scheduled' },
    booked: { hi: 'बुक', en: 'Booked' },
    on_the_way: { hi: 'रास्ते में', en: 'On the way' },
    in_progress: { hi: 'काम चालू', en: 'In progress' },
    working: { hi: 'काम चालू', en: 'Working' },
    active: { hi: 'चालू', en: 'Active' },
    completed: { hi: 'पूरा', en: 'Completed' },
    done: { hi: 'पूरा', en: 'Done' },
    approved: { hi: 'मंज़ूर', en: 'Approved' },
    rejected: { hi: 'नामंज़ूर', en: 'Rejected' },
    cancelled: { hi: 'रद्द', en: 'Cancelled' },
    displaced: { hi: 'खिसकाई गई', en: 'Displaced' },
    draft: { hi: 'ड्राफ़्ट', en: 'Draft' },
    sent: { hi: 'भेजा गया', en: 'Sent' },
    paid: { hi: 'चुकता', en: 'Paid' },
    partial: { hi: 'आंशिक', en: 'Partly paid' },
    overdue: { hi: 'देर से', en: 'Overdue' },
    open: { hi: 'खुला', en: 'Open' },
    escalated: { hi: 'आगे भेजा', en: 'Escalated' },
    callback_done: { hi: 'कॉल हो गया', en: 'Called back' },
    closed: { hi: 'बंद', en: 'Closed' },
    available: { hi: 'उपलब्ध', en: 'Available' },
    on_loan: { hi: 'उधार पर', en: 'On loan' },
    returned: { hi: 'वापस आया', en: 'Returned' },
    breakdown: { hi: 'खराब', en: 'Breakdown' },
    repaired: { hi: 'ठीक हुआ', en: 'Repaired' },
    recorded: { hi: 'दर्ज', en: 'Recorded' },
    received: { hi: 'मिला', en: 'Received' },
};

/** Human label for a backend status code; unknown codes fall back to a spaced, capitalised form. */
export function statusLabel(status: string | null | undefined, lang: 'hi' | 'en' = 'en'): string {
    if (!status) return '';
    const known = STATUS_LABELS[status];
    if (known) return known[lang];
    const spaced = status.replace(/_/g, ' ');
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function statusTone(status: string): Tone {
    switch (status) {
        case 'approved':
        case 'completed':
        case 'confirmed':
        case 'paid':
        case 'done':
        case 'repaired':
        case 'returned':
        case 'callback_done':
        case 'closed':
        case 'available':
            return 'done';
        case 'rejected':
        case 'cancelled':
        case 'overdue':
        case 'breakdown':
        case 'displaced':
            return 'alert';
        case 'pending':
        case 'scheduled':
        case 'asked':
        case 'in_progress':
        case 'sent':
        case 'partial':
        case 'open':
        case 'escalated':
        case 'proposed':
        case 'on_loan':
        case 'on_the_way':
            return 'pending';
        default:
            return 'neutral';
    }
}
