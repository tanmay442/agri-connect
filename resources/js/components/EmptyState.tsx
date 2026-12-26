import type { ReactNode } from 'react';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { cn } from '@/lib/utils';

export function EmptyState({
    title,
    description,
    image = '/images/spot-empty-field.jpg',
    children,
    className,
}: {
    title: string;
    description?: string;
    image?: string;
    children?: ReactNode;
    className?: string;
}) {
    return (
        <Empty className={cn('halftone rounded-none border-0 py-10', className)}>
            <EmptyHeader>
                <EmptyMedia>
                    <img src={image} alt="" className="h-28 w-auto rounded-lg" loading="lazy" />
                </EmptyMedia>
                <EmptyTitle className="text-lg font-semibold">{title}</EmptyTitle>
                {description && <EmptyDescription className="text-base">{description}</EmptyDescription>}
            </EmptyHeader>
            {children && <EmptyContent>{children}</EmptyContent>}
        </Empty>
    );
}
