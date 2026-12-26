import { router, usePage } from '@inertiajs/react';
import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { AppNotification, SharedProps } from '@/types';

interface NotificationBellProps {
    lang: 'en' | 'hi';
    variant?: 'on-dark' | 'on-light';
}

export function NotificationBell({ lang, variant = 'on-light' }: NotificationBellProps) {
    const { props } = usePage<SharedProps>();
    const [open, setOpen] = useState(false);

    const unreadCount = props.notifications?.unread_count ?? 0;
    const items: AppNotification[] = props.notifications?.items ?? [];

    const handleMarkAll = () => {
        router.post('/notifications/read-all', {}, { preserveScroll: true });
    };

    const handleOpenItem = (item: AppNotification) => {
        if (!item.read_at) {
            router.post(
                `/notifications/${item.id}/read`,
                {},
                {
                    preserveScroll: true,
                    onSuccess: () => {
                        setOpen(false);
                        if (item.action_url) router.visit(item.action_url);
                    },
                },
            );
            return;
        }
        setOpen(false);
        if (item.action_url) router.visit(item.action_url);
    };

    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
                render={
                    <Button
                        type="button"
                        variant="ghost"
                        aria-label={lang === 'hi' ? 'सूचनाएँ' : 'Notifications'}
                        className={cn(
                            'relative min-h-12 min-w-12',
                            variant === 'on-dark'
                                ? 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground'
                                : 'text-teal hover:bg-background',
                        )}
                    />
                }
            >
                <Bell className="size-5" />
                {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-mustard text-xs font-bold text-teal">
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                )}
            </SheetTrigger>

            <SheetContent side="right" className="w-full max-w-md bg-card p-0">
                <SheetHeader className="halftone border-b border-sage px-6 py-5">
                    <div className="flex items-center justify-between gap-2 pr-8">
                        <SheetTitle className="text-xl text-teal">
                            {lang === 'hi' ? 'सूचनाएँ' : 'Notifications'}
                        </SheetTitle>
                        {unreadCount > 0 && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleMarkAll}
                                className="min-h-12 bg-card font-semibold sm:min-h-10"
                            >
                                <CheckCheck className="size-4" />
                                <span>{lang === 'hi' ? 'सभी पढ़ा मानें' : 'Mark all read'}</span>
                            </Button>
                        )}
                    </div>
                    <SheetDescription className="text-base text-muted-foreground">
                        {lang === 'hi'
                            ? 'भुगतान रिमाइंडर, मशीन अलर्ट और शेड्यूल अपडेट'
                            : 'Payment reminders, breakdown alerts, and schedule updates'}
                    </SheetDescription>
                </SheetHeader>

                <div className="max-h-[calc(100vh-9rem)] divide-y divide-sage/60 overflow-y-auto">
                    {items.length === 0 ? (
                        <div className="p-8 text-center text-base text-muted-foreground">
                            {lang === 'hi' ? 'अभी कोई सूचना नहीं है।' : 'No notifications yet.'}
                        </div>
                    ) : (
                        items.map((item) => {
                            const unread = !item.read_at;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => handleOpenItem(item)}
                                    className={cn(
                                        'flex w-full flex-col gap-1 px-6 py-4 text-left transition-colors hover:bg-background',
                                        unread && 'bg-mustard/10',
                                    )}
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <span className="font-bold text-teal">{item.title}</span>
                                        {unread && (
                                            <span
                                                aria-label="Unread"
                                                className="mt-1.5 size-2.5 shrink-0 rounded-full bg-cherry"
                                            />
                                        )}
                                    </div>
                                    <p className="text-base text-muted-foreground">{item.body}</p>
                                </button>
                            );
                        })
                    )}
                </div>
            </SheetContent>
        </Sheet>
    );
}
