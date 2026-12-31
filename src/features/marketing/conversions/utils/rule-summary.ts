import type { LeadEventPath } from "@/features/funnel/constants"
import { FACT_HINTS, type ConversionFact } from "../constants"

/** Frase da regra configurada, na lista e na prévia do formulário. */
export function ruleSummary(acontecimento: ConversionFact, referenciaNome: string | null): string {
    if (referenciaNome && acontecimento === "entrada_coluna") return `Registrar quando o lead entrar na coluna “${referenciaNome}” pela primeira vez, movido ou criado nela.`
    if (referenciaNome && acontecimento === "compromisso") return `Registrar quando um compromisso do tipo “${referenciaNome}” for agendado e estiver vinculado a uma oportunidade.`
    if (referenciaNome && acontecimento === "submissao_site") return `Registrar cada envio confirmado de “${referenciaNome}”, mesmo quando a pessoa já tem uma oportunidade aberta.`
    return FACT_HINTS[acontecimento]
}

const CREATION_PATHS: Partial<Record<LeadEventPath, string>> = { meta_lead_ads: "Formulário instantâneo da Meta", inbound: "WhatsApp", atendimento: "Atendimento", campanha: "Campanha do CRM", importacao: "Importação", garimpeiro: "Agente Garimpeiro", vinculo: "Vínculo de contato", formulario: "Formulário do site" }
const MOVE_PATHS: Partial<Record<LeadEventPath, string>> = { automatico: "Mudança automática de etapa", lote: "Mudança de etapa em lote" }

/** De onde veio o fato, em linguagem comercial. */
export function factOrigin(acontecimento: ConversionFact, caminho: string): string {
    if (acontecimento === "submissao_site") return "Formulário do site"
    if (acontecimento === "criacao_lead") return CREATION_PATHS[caminho as LeadEventPath] ?? "Criação no funil"
    if (acontecimento === "entrada_coluna") return MOVE_PATHS[caminho as LeadEventPath] ?? "Mudança de etapa"
    if (acontecimento === "compromisso") return "Agenda"
    return acontecimento === "venda" ? "Cotação aceita" : "Primeira cotação"
}
