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

export function statusTone(status: string): Tone {
    switch (status) {
        case 'approved':
        case 'completed':
        case 'confirmed':
        case 'paid':
        case 'done':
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
            return 'pending';
        default:
            return 'neutral';
    }
}
