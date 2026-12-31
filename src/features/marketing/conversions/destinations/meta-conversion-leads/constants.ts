import type { ConversionFact } from "../../constants"
export const CHANNEL = "meta_conversion_leads"
export const SUGGESTIONS: Record<Exclude<ConversionFact, "submissao_site">, string> = {
    criacao_lead: "Lead",
    entrada_coluna: "QualifiedLead",
    compromisso: "DemoScheduled",
    primeira_cotacao: "Opportunity",
    venda: "Converted",
}
