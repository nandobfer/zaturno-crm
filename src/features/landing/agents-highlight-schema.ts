import { z } from "zod"

/**
 * Destaque animado do botão "Agentes" do topo das páginas públicas (ZC-61), versionado junto com o conteúdo da
 * integração "Landing Page". Só escolhas entre opções fechadas e números com limite: nenhum valor livre de cor,
 * opacidade ou duração, para o destaque ficar sempre dentro do Design System.
 */

export const AGENTS_HIGHLIGHT_EFFECTS = ["aura", "anel", "brilho", "sublinhado"] as const
export const AGENTS_HIGHLIGHT_INTENSITIES = ["sutil", "media", "forte"] as const
export const AGENTS_HIGHLIGHT_COLORS = ["neon", "marca", "descoberta", "informacao", "sucesso"] as const
export const AGENTS_HIGHLIGHT_RHYTHMS = ["lento", "normal", "rapido"] as const
export const AGENTS_HIGHLIGHT_REPEATS = ["chamada", "continua"] as const
/** O que acontece depois que o visitante abre o menu "Agentes". */
export const AGENTS_HIGHLIGHT_AFTER_OPEN = ["continua", "pagina", "sessao", "sempre"] as const

export type AgentsHighlightEffect = (typeof AGENTS_HIGHLIGHT_EFFECTS)[number]
export type AgentsHighlightIntensity = (typeof AGENTS_HIGHLIGHT_INTENSITIES)[number]
export type AgentsHighlightColor = (typeof AGENTS_HIGHLIGHT_COLORS)[number]
export type AgentsHighlightRhythm = (typeof AGENTS_HIGHLIGHT_RHYTHMS)[number]
export type AgentsHighlightRepeat = (typeof AGENTS_HIGHLIGHT_REPEATS)[number]
export type AgentsHighlightAfterOpen = (typeof AGENTS_HIGHLIGHT_AFTER_OPEN)[number]

export const AGENTS_HIGHLIGHT_LIMITS = {
    delay: { min: 0, max: 10 },
    pulses: { min: 1, max: 10 },
} as const

const { delay, pulses } = AGENTS_HIGHLIGHT_LIMITS

export const agentsHighlightSchema = z.strictObject({
    ativo: z.boolean({ error: "Informe se o botão Agentes tem destaque" }),
    efeito: z.enum(AGENTS_HIGHLIGHT_EFFECTS, { error: "Escolha um efeito" }),
    intensidade: z.enum(AGENTS_HIGHLIGHT_INTENSITIES, { error: "Escolha a intensidade" }),
    cor: z.enum(AGENTS_HIGHLIGHT_COLORS, { error: "Escolha a cor" }),
    ritmo: z.enum(AGENTS_HIGHLIGHT_RHYTHMS, { error: "Escolha a velocidade" }),
    atrasoSegundos: z
        .number({ error: "Informe em quantos segundos o destaque começa" })
        .int("Use um número inteiro de segundos")
        .min(delay.min, `Use de ${delay.min} a ${delay.max} segundos`)
        .max(delay.max, `Use de ${delay.min} a ${delay.max} segundos`),
    repeticao: z.enum(AGENTS_HIGHLIGHT_REPEATS, { error: "Escolha quantas vezes o destaque aparece" }),
    pulsos: z
        .number({ error: "Informe o número de vezes" })
        .int("Use um número inteiro")
        .min(pulses.min, `Use de ${pulses.min} a ${pulses.max} vezes`)
        .max(pulses.max, `Use de ${pulses.min} a ${pulses.max} vezes`),
    aposAbrir: z.enum(AGENTS_HIGHLIGHT_AFTER_OPEN, { error: "Escolha o que acontece depois de abrir o menu" }),
    celular: z.boolean({ error: "Informe se o destaque aparece no celular" }),
})

export type AgentsHighlightConfig = z.output<typeof agentsHighlightSchema>

/** De fábrica: ligado (pedido do dono), aura média no neon, 3 chamadas e pausa até fechar o navegador depois de abrir. */
export const DEFAULT_AGENTS_HIGHLIGHT: AgentsHighlightConfig = {
    ativo: true,
    efeito: "aura",
    intensidade: "media",
    cor: "neon",
    ritmo: "normal",
    atrasoSegundos: 1,
    repeticao: "chamada",
    pulsos: 3,
    aposAbrir: "sessao",
    celular: true,
}

/** Leitura de uma versão gravada: sem o bloco (versões anteriores à ZC-61), vale o de fábrica. Nunca na entrada. */
export const storedAgentsHighlightSchema = agentsHighlightSchema.default(DEFAULT_AGENTS_HIGHLIGHT)

export const AGENTS_HIGHLIGHT_LABELS = {
    efeito: { aura: "Aura", anel: "Anel", brilho: "Faixa de brilho", sublinhado: "Sublinhado" },
    intensidade: { sutil: "Sutil", media: "Média", forte: "Forte" },
    cor: { neon: "Neon", marca: "Marca", descoberta: "Roxo", informacao: "Azul", sucesso: "Verde" },
    ritmo: { lento: "Lenta", normal: "Normal", rapido: "Rápida" },
    repeticao: { chamada: "Algumas vezes e para", continua: "Sem parar" },
    aposAbrir: { continua: "Continua destacando", pagina: "Para nesta página", sessao: "Para até fechar o navegador", sempre: "Não destaca mais neste navegador" },
} as const satisfies {
    efeito: Record<AgentsHighlightEffect, string>
    intensidade: Record<AgentsHighlightIntensity, string>
    cor: Record<AgentsHighlightColor, string>
    ritmo: Record<AgentsHighlightRhythm, string>
    repeticao: Record<AgentsHighlightRepeat, string>
    aposAbrir: Record<AgentsHighlightAfterOpen, string>
}

export const AGENTS_HIGHLIGHT_EFFECT_HINTS: Record<AgentsHighlightEffect, string> = {
    aura: "Um brilho suave atrás do botão, que acende e apaga.",
    anel: "Um contorno que sai do botão e some, como um sinal.",
    brilho: "Um reflexo de luz que atravessa o botão.",
    sublinhado: "Uma linha sob o nome que cresce e recolhe. O mais discreto.",
}
