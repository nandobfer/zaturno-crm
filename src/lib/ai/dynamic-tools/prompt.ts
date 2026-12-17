import type { DynamicDomain } from "./types"

/**
 * Bloco de prompt do modo sob demanda. Fica nas INSTRUÇÕES (estáveis entre turnos da mesma pessoa): só domínios,
 * uma linha e a quantidade — nenhum schema e nenhum nome de ferramenta além das duas meta-ferramentas. A ordem dos
 * domínios vem de quem chama e precisa ser fixa (cache de prompt).
 */

export interface DynamicPromptOptions {
    domains: readonly DynamicDomain[]
    /** O que já está sempre disponível, em linguagem humana ("conta, empresas, documentação…"). */
    coreDescription: string
    searchTool: string
    loadTool: string
}

export function dynamicToolsPromptBlock(options: DynamicPromptOptions): string {
    const lines = options.domains.filter((domain) => domain.count > 0).map((domain) => `- ${domain.id} — ${domain.label}: ${domain.summary} (${domain.count})`)
    return [
        "## Ferramentas sob demanda",
        `Você começa só com as ferramentas gerais (${options.coreDescription}). Para qualquer outra ação, chame ${options.searchTool} com o que a pessoa pediu, em poucas palavras e, se souber, com o domínio. As primeiras encontradas ficam disponíveis a partir da próxima etapa; depois, chame a ferramenta encontrada normalmente.`,
        `Use ${options.loadTool} só quando souber o nome exato de uma ferramenta já vista nesta conversa. Ferramentas carregadas continuam disponíveis nas próximas mensagens.`,
        "Não invente nomes de ferramentas. Se a busca não achar nada, tente outras palavras ou outro domínio antes de dizer que não é possível. Nunca diga à pessoa que está procurando ferramentas e não cite nomes de ferramentas na resposta.",
        lines.length ? "Domínios disponíveis para esta pessoa:" : "",
        ...lines,
    ]
        .filter(Boolean)
        .join("\n")
}
