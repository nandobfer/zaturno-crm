/** "dd/mm/aaaa" de um dia `yyyy-MM-dd` (sem fuso: o dia é o de Brasília). */
export function formatDay(day: string): string {
    const [year, month, date] = day.split("-")
    return year && month && date ? `${date}/${month}/${year}` : day
}

/** Período da campanha no formato "dd/mm/aaaa a dd/mm/aaaa"; incompleto = `null`. */
export function formatPeriod(periodo: { inicio?: string | null; fim?: string | null } | null | undefined): string | null {
    if (!periodo?.inicio || !periodo.fim) return null
    return `${formatDay(periodo.inicio)} a ${formatDay(periodo.fim)}`
}
