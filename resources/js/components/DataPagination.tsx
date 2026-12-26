import {
    Pagination,
    PaginationContent,
    PaginationItem,
    PaginationLink,
    PaginationNext,
    PaginationPrevious,
} from '@/components/ui/pagination';

export interface PaginationMeta {
    page: number;
    per_page: number;
    total: number;
    last_page: number;
}

interface DataPaginationProps {
    meta: PaginationMeta;
    onPageChange: (page: number) => void;
}

export function DataPagination({ meta, onPageChange }: DataPaginationProps) {
    const start = meta.total === 0 ? 0 : (meta.page - 1) * meta.per_page + 1;
    const end = Math.min(meta.page * meta.per_page, meta.total);

    const pages: number[] = [];
    const windowStart = Math.max(1, meta.page - 2);
    const windowEnd = Math.min(meta.last_page, meta.page + 2);
    for (let p = windowStart; p <= windowEnd; p += 1) {
        pages.push(p);
    }

    return (
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border px-4 py-3">
            <span className="text-xs tabular-nums text-muted-foreground">
                {meta.total === 0 ? '0 records' : `Showing ${start}–${end} of ${meta.total}`}
            </span>

            {meta.last_page > 1 ? (
                <Pagination className="mx-0 w-auto justify-end">
                    <PaginationContent>
                        <PaginationItem>
                            <PaginationPrevious
                                href="#"
                                aria-disabled={meta.page <= 1}
                                className={meta.page <= 1 ? 'pointer-events-none opacity-40' : ''}
                                onClick={(e) => {
                                    e.preventDefault();
                                    if (meta.page > 1) onPageChange(meta.page - 1);
                                }}
                            />
                        </PaginationItem>

                        {pages.map((p) => (
                            <PaginationItem key={p}>
                                <PaginationLink
                                    href="#"
                                    isActive={p === meta.page}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        if (p !== meta.page) onPageChange(p);
                                    }}
                                >
                                    {p}
                                </PaginationLink>
                            </PaginationItem>
                        ))}

                        <PaginationItem>
                            <PaginationNext
                                href="#"
                                aria-disabled={meta.page >= meta.last_page}
                                className={meta.page >= meta.last_page ? 'pointer-events-none opacity-40' : ''}
                                onClick={(e) => {
                                    e.preventDefault();
                                    if (meta.page < meta.last_page) onPageChange(meta.page + 1);
                                }}
                            />
                        </PaginationItem>
                    </PaginationContent>
                </Pagination>
            ) : null}
        </div>
    );
}
