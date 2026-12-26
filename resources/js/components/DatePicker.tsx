import { format, parse, isValid } from 'date-fns';
import { CalendarIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

function parseDate(value: string): Date | undefined {
    if (!value) return undefined;
    const parsed = parse(value.slice(0, 10), 'yyyy-MM-dd', new Date());
    return isValid(parsed) ? parsed : undefined;
}

interface DatePickerProps {
    id?: string;
    /** `yyyy-MM-dd` */
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    disabled?: boolean;
    className?: string;
}

export function DatePicker({ id, value, onChange, placeholder = 'Pick a date', disabled, className }: DatePickerProps) {
    const [open, setOpen] = useState(false);
    const selected = parseDate(value);

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
                render={
                    <Button
                        id={id}
                        type="button"
                        variant="outline"
                        disabled={disabled}
                        className={cn(
                            'min-h-12 w-full justify-between bg-white text-base font-normal',
                            !selected && 'text-muted-foreground',
                            className,
                        )}
                    />
                }
            >
                <span className="truncate">{selected ? format(selected, 'd MMM yyyy') : placeholder}</span>
                <CalendarIcon data-icon="inline-end" />
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                    mode="single"
                    selected={selected}
                    defaultMonth={selected}
                    captionLayout="dropdown"
                    onSelect={(date) => {
                        onChange(date ? format(date, 'yyyy-MM-dd') : '');
                        setOpen(false);
                    }}
                />
            </PopoverContent>
        </Popover>
    );
}

interface DateTimePickerProps {
    id?: string;
    /** `yyyy-MM-ddTHH:mm` (the same shape as a datetime-local input) */
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
}

export function DateTimePicker({ id, value, onChange, disabled }: DateTimePickerProps) {
    const date = value.slice(0, 10);
    const time = value.slice(11, 16) || '09:00';

    return (
        <div className="flex gap-2">
            <div className="min-w-0 flex-1">
                <DatePicker
                    id={id}
                    value={date}
                    disabled={disabled}
                    onChange={(next) => onChange(next ? `${next}T${time}` : '')}
                />
            </div>
            <Input
                type="time"
                aria-label="Time"
                value={time}
                disabled={disabled}
                step={300}
                onChange={(event) => onChange(`${date || format(new Date(), 'yyyy-MM-dd')}T${event.target.value}`)}
                className="min-h-12 w-32 shrink-0 bg-white text-base [&::-webkit-calendar-picker-indicator]:hidden"
            />
        </div>
    );
}
