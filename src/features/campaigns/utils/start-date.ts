/** Converte o valor do formulário (Date, ISO ou `yyyy-MM-dd`) em Date válida (início do dia em Brasília para datas puras). */
export function toStartDate(value: unknown): Date | null {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
    if (typeof value !== "string" || !value) return null
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00-03:00`) : new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
}
