import type { DynamicDomain } from "./types"

/**
 * Bloco de prompt do modo sob demanda com ferramenta-proxy (ZC-91). Fica nas INSTRUÇÕES (estáveis durante a conversa):
 * só domínios, uma linha e a quantidade — nenhum schema e nenhum nome de ferramenta além das duas meta-ferramentas. A
 * ordem dos domínios vem de quem chama e precisa ser fixa (cache de prompt).
 */

export interface DynamicPromptOptions {
    domains: readonly DynamicDomain[]
    /** O que já está sempre disponível, em linguagem humana ("conta, empresas, documentação…"). */
    coreDescription: string
    searchTool: string
    executeTool: string
}

export function dynamicToolsPromptBlock(options: DynamicPromptOptions): string {
    const lines = options.domains.filter((domain) => domain.count > 0).map((domain) => `- ${domain.id} — ${domain.label}: ${domain.summary} (${domain.count})`)
    return [
        "## Ferramentas sob demanda",
        `Você tem direto só as ferramentas gerais (${options.coreDescription}). Para qualquer outra ação, chame ${options.searchTool} com o que a pessoa pediu, em poucas palavras e, se souber, com o domínio. A busca devolve o nome e o esquema de entrada de cada ferramenta encontrada.`,
        `Depois, chame ${options.executeTool} com { nome, entrada }: o nome exato vindo da busca e a entrada seguindo o esquema. Se um esquema já apareceu nesta conversa, reaproveite sem buscar de novo. Se voltar INVALID_INPUT, corrija o campo indicado e tente de novo.`,
        "Não invente nomes de ferramentas. Se a busca não achar nada, tente outras palavras ou outro domínio antes de dizer que não é possível. Nunca diga à pessoa que está procurando ferramentas e não cite nomes de ferramentas na resposta.",
        lines.length ? "Domínios disponíveis para esta pessoa:" : "",
        ...lines,
    ]
        .filter(Boolean)
        .join("\n")
}
