/** Divisor de data do WhatsApp ("Hoje", "Ontem", dd/mm/aaaa), centralizado na conversa. */
export function DateDivider({ label }: { label: string }) {
    return (
        <div className="sticky top-1 z-10 my-2 flex justify-center" role="separator" aria-label={label}>
            <span className="rounded-md bg-wa-in/95 px-3 py-1 text-[11px] font-medium uppercase tracking-wide text-wa-muted shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]">
                {label}
            </span>
        </div>
    )
}
