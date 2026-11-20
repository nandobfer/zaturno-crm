import type { VariableSource } from "@/features/whatsapp/template-mapping/utils/variables"

/**
 * Origens das variáveis do template do resumo matinal (puro: tela e rotina). O destinatário é o vendedor;
 * "Resumo" traz a data e os totais do dia e o link do Meu dia.
 */

export const MORNING_SUMMARY_SOURCE_TYPES = ["vendedor", "resumo", "empresa", "texto"] as const
export type MorningSummarySourceType = (typeof MORNING_SUMMARY_SOURCE_TYPES)[number]

export const MORNING_SUMMARY_SOURCE_LABELS: Record<MorningSummarySourceType, string> = { vendedor: "Vendedor", resumo: "Resumo do dia", empresa: "Empresa", texto: "Texto livre" }

export const MORNING_SUMMARY_FIELDS: Partial<Record<MorningSummarySourceType, Record<string, string>>> = {
    vendedor: { nome: "Nome do vendedor", primeiroNome: "Primeiro nome do vendedor" },
    resumo: {
        data: "Data de hoje (ex.: segunda, 27/10)",
        compromissos: "Compromissos de hoje (quantidade)",
        tarefas: "Tarefas até hoje (quantidade)",
        clientes: "Clientes para atender (quantidade)",
        link: "Link do Meu dia",
    },
    empresa: { nome: "Nome da empresa" },
}

/** Valores do dia de um vendedor (a rotina monta; a tela usa um exemplo na prévia). */
export interface MorningSummaryValues {
    vendedor: { nome: string }
    resumo: { data: string; compromissos: number; tarefas: number; clientes: number; link: string }
    empresa: { nome: string }
}

/** Valor da variável; `null` sem origem conhecida (campo removido do catálogo). */
export function resolveMorningSummarySource(source: VariableSource<MorningSummarySourceType>, values: MorningSummaryValues): string | null {
    switch (source.tipo) {
        case "texto":
            return source.valor?.trim() ?? ""
        case "vendedor":
            if (source.campo === "primeiroNome") return values.vendedor.nome.trim().split(/\s+/)[0] ?? ""
            return source.campo === "nome" ? values.vendedor.nome : null
        case "empresa":
            return source.campo === "nome" ? values.empresa.nome : null
        case "resumo": {
            const campo = source.campo as keyof MorningSummaryValues["resumo"] | undefined
            if (!campo || !(campo in values.resumo)) return null
            return String(values.resumo[campo])
        }
    }
}

/** Exemplo da prévia na configuração. */
export const MORNING_SUMMARY_EXAMPLE: MorningSummaryValues = {
    vendedor: { nome: "Ana Souza" },
    resumo: { data: "segunda, 27/10", compromissos: 2, tarefas: 3, clientes: 5, link: "https://crm.exemplo.com.br/empresa/meu-dia" },
    empresa: { nome: "Sua empresa" },
}
