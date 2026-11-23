import { formatFullDate } from "@/features/company-plan/utils/format"

/** "05/03/2027" no relógio de Brasília (mesma regra das datas do Meu plano). */
export function formatBillingDate(iso: string | null | undefined): string {
    if (!iso) return "—"
    return formatFullDate(iso)
}

/** "R$ 49,90" a partir de centavos. */
export function formatCents(cents: number): string {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100).replace(/\u00a0/g, " ")
}
