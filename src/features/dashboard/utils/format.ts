/** Formatação dos números do dashboard (pt-BR). */

export type ValueFormat = "brl" | "number" | "percent" | "minutes" | "quantity"

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })

export function formatValue(value: number, format: ValueFormat = "number"): string {
    switch (format) {
        case "brl":
            return brl.format(value)
        case "percent":
            return `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
        case "minutes": {
            const minutes = Math.round(value)
            if (minutes < 60) return `${minutes} min`
            const hours = Math.floor(minutes / 60)
            const rest = minutes % 60
            return rest ? `${hours} h ${rest} min` : `${hours} h`
        }
        case "quantity":
            // Volumes podem ser fracionados (ex.: litros, metros).
            return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })
        default:
            return Math.round(value).toLocaleString("pt-BR")
    }
}

/** Texto padrão para ausência de dado (nunca zero — FR-067). */
export const NO_DATA = "sem dado"
