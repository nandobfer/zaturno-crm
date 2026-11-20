import type { PresetFiltersInput } from "@/features/campaigns/schemas"

/** Públicos prontos das campanhas (#197, sem Mongoose): compartilhado por modelo, API e telas. */

/** Ícones permitidos (lucide-react; o componente mapeia a chave para o ícone). */
export const AUDIENCE_PRESET_ICONS = ["rotate-ccw", "thermometer", "calendar-clock", "trophy", "user-plus", "users", "star", "target", "trending-up", "shopping-cart", "gem", "flame", "sprout", "tractor", "truck", "heart", "file-text"] as const
export type AudiencePresetIcon = (typeof AUDIENCE_PRESET_ICONS)[number]

export const AUDIENCE_PRESET_NAME_MAX = 60
export const AUDIENCE_PRESET_DESCRIPTION_MAX = 140
export const AUDIENCE_PRESETS_MAX = 30

/** Evento de tempo real (canais da empresa e das filiais) quando os públicos prontos mudam. */
export const AUDIENCE_PRESETS_EVENT = "audience-presets-updated"

/** Públicos que toda empresa recebe (editáveis e desativáveis); `padrao` identifica cada um. */
export const DEFAULT_AUDIENCE_PRESETS: ReadonlyArray<{ padrao: string; nome: string; descricao: string; icone: AudiencePresetIcon; filtros: PresetFiltersInput }> = [
    { padrao: "reativar_inativos", nome: "Reativar inativos", descricao: "Clientes inativos pela regra do cadastro", icone: "rotate-ccw", filtros: { situacaoCompra: ["inativo"] } },
    { padrao: "segurar_esfriando", nome: "Segurar quem está esfriando", descricao: "Clientes em risco pela regra do cadastro", icone: "thermometer", filtros: { situacaoCompra: ["em_risco"] } },
    {
        padrao: "mesmo_mes_ano_passado",
        nome: "Compraram neste mês no ano passado",
        descricao: "Compra no mesmo mês do ano passado",
        icone: "calendar-clock",
        filtros: { periodoCompra: { modo: "comprou_entre", atalho: "mesmo_mes_ano_passado" } },
    },
    { padrao: "maiores_clientes", nome: "Maiores clientes", descricao: "Faturamento de 12 meses acima de R$ 100 mil", icone: "trophy", filtros: { faturamento12m: { de: 100_000, ate: null } } },
    { padrao: "prospects_sem_compra", nome: "Prospects sem compra", descricao: "Cadastrados, sem nenhuma compra registrada", icone: "user-plus", filtros: { situacaoCompra: ["sem_compra"] } },
    {
        padrao: "recuperar_cotacoes_nao_fechadas",
        nome: "Recuperar cotações não fechadas",
        descricao: "Clientes que receberam cotação e não fecharam",
        icone: "file-text",
        filtros: { cotacaoNaoFechada: { situacoes: ["perdida", "vencida"], periodo: { atalho: "ultimos_90_dias" } } },
    },
]

/** Chave de unicidade do nome (sem acento, caixa e espaços repetidos). */
export function audiencePresetKey(nome: string): string {
    return nome
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()
}
