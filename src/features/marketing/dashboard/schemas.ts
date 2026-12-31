import { z } from "zod"
import { DELIVERY_MODES } from "../conversions/destination-contract"
import { DELIVERY_STATUSES } from "../conversions/constants"
export const marketingTabs = [
    { id: "visao-geral", label: "Visão geral" },
    { id: "diagnostico", label: "Diagnóstico" },
    { id: "reconciliacao", label: "Reconciliação" },
]
export const indicators = {
    leads: "Leads",
    qualificados: "Qualificados",
    demonstracoes: "Demonstrações agendadas",
    vendas: "Vendas",
    receita: "Receita",
    conversao: "Taxa de conversão",
    desconhecida: "Origem desconhecida",
    semAtendimento: "Sem atendimento",
}
export const periods = { hoje: "Hoje", sete: "7 dias", trinta: "30 dias", mes: "Este mês", todos: "Todo o período", personalizado: "Personalizado" }
const text = z.string().trim().min(1).max(512).optional()
export const dashboardSchema = z
    .strictObject({
        periodo: z.enum(periodsKeys()).default("trinta"),
        inicio: z.iso.date().optional(),
        fim: z.iso.date().optional(),
        criterio: z.enum(["primeira", "ultima"]).default("primeira"),
        vendas: z.literal("sim").optional(),
        etapa: text,
        origem: text,
        campanha: text,
        regional: text,
        filial: text,
        responsavel: text,
        plataforma: text,
        canal: text,
        destino: text,
        evento: text,
        motivo: text,
        modo: z.enum(DELIVERY_MODES).optional(),
        situacao: z.enum(DELIVERY_STATUSES).optional(),
        recuperavel: z.literal("sim").optional(),
        indicador: z.enum(Object.keys(indicators) as (keyof typeof indicators)[]).optional(),
        page: z.coerce.number().int().min(1).default(1),
        interacao: z.enum(["abertura", "filtro", "automatica", "ferramenta"]).default("ferramenta"),
    })
    .refine((f) => f.periodo !== "personalizado" || !!(f.inicio && f.fim && f.fim >= f.inicio), "Informe um intervalo válido.")
function periodsKeys() {
    return Object.keys(periods) as (keyof typeof periods)[]
}
export type Filters = z.output<typeof dashboardSchema>
export const day = 86400000
export const localDay = (date: Date) => new Date(date.getTime() - 3 * 3600000).toISOString().slice(0, 10)
export const midnight = (date: string) => new Date(`${date}T00:00:00-03:00`)
export function interval(f: Filters, now: Date) {
    const today = localDay(now),
        end = +midnight(f.periodo === "personalizado" ? f.fim! : today) + day
    const start =
        f.periodo === "todos"
            ? 0
            : f.periodo === "personalizado"
              ? +midnight(f.inicio!)
              : f.periodo === "mes"
                ? +midnight(today.slice(0, 8) + "01")
                : end - day * (f.periodo === "hoje" ? 1 : f.periodo === "sete" ? 7 : 30)
    return { start, end, previous: start ? 2 * start - end : 0 }
}
