/** Selo discreto para marcar controles ou blocos "Em desenvolvimento". */
export const InDevelopmentBadge = ({ className = "" }: { className?: string }) => (
    <span
        className={`inline-flex items-center rounded-full bg-warning px-2 py-0.5 text-[10px] font-semibold text-warning ${className}`}
        title="Recurso em desenvolvimento"
    >
        Em desenvolvimento
    </span>
)
