/**
 * Avatar das respostas do Agente Assistente (ZC-32): módulo PURO, usado pela tela de configuração e pelo
 * servidor. A marca é sempre o `AssistantMark` (Ícone transparente da integração Tema); aqui ficam a
 * identidade configurável do círculo, os padrões, as faixas e as medidas.
 *
 * O símbolo de fábrica é largo (882×555). A altura da marca vem da largura escolhida, para caber no
 * círculo; por isso o avatar pode renderizar o símbolo abaixo do piso de 32 px do `ZaturnoLogo`
 * (exceção explícita só desta superfície decorativa — ver `minHeight` em `ZaturnoLogo`).
 */

export const ASSISTANT_AVATAR_BACKGROUNDS = ["soft", "strong", "surface", "none"] as const
export type AssistantAvatarBackground = (typeof ASSISTANT_AVATAR_BACKGROUNDS)[number]

export const ASSISTANT_AVATAR_RINGS = ["subtle", "strong", "none"] as const
export type AssistantAvatarRing = (typeof ASSISTANT_AVATAR_RINGS)[number]

export interface AssistantAvatarSettings {
    /** Diâmetro do círculo, em px. */
    size: number
    /** Largura da marca, em % do círculo. */
    markWidth: number
    /** Distância entre o avatar e o balão da mensagem, em px. */
    gap: number
    /** Deslocamento vertical do avatar em relação ao topo da mensagem, em px. */
    offsetY: number
    background: AssistantAvatarBackground
    ring: AssistantAvatarRing
    /** Opacidade do avatar, em %. */
    opacity: number
}

export const ASSISTANT_AVATAR_LIMITS = {
    size: { min: 24, max: 64 },
    markWidth: { min: 40, max: 100 },
    gap: { min: 0, max: 16 },
    offsetY: { min: -8, max: 8 },
    opacity: { min: 40, max: 100 },
} as const

/** Padrão = medidas do avatar anterior (círculo de 28 px, `gap-2.5`, `mt-0.5`), agora com a marca. */
export const DEFAULT_ASSISTANT_AVATAR: AssistantAvatarSettings = {
    size: 28,
    markWidth: 85,
    gap: 10,
    offsetY: 2,
    background: "soft",
    ring: "subtle",
    opacity: 100,
}

export const ASSISTANT_AVATAR_BACKGROUND_LABELS: Record<AssistantAvatarBackground, string> = {
    soft: "Primária suave",
    strong: "Primária",
    surface: "Superfície",
    none: "Sem fundo",
}

export const ASSISTANT_AVATAR_RING_LABELS: Record<AssistantAvatarRing, string> = {
    subtle: "Suave",
    strong: "Forte",
    none: "Sem contorno",
}

export const ASSISTANT_AVATAR_FIELD_LABELS: Record<keyof AssistantAvatarSettings, string> = {
    size: "Tamanho do avatar",
    markWidth: "Tamanho da marca",
    gap: "Distância até a mensagem",
    offsetY: "Deslocamento vertical",
    background: "Fundo do círculo",
    ring: "Contorno do círculo",
    opacity: "Opacidade do avatar",
}

/** Proporção do Ícone transparente de fábrica (largura ÷ altura). */
export const ASSISTANT_AVATAR_SYMBOL_RATIO = 882 / 555

const BACKGROUND_CLASS: Record<AssistantAvatarBackground, string> = {
    soft: "bg-primary/20",
    strong: "bg-primary",
    surface: "bg-card",
    none: "",
}

const RING_CLASS: Record<AssistantAvatarRing, string> = {
    subtle: "ring-1 ring-primary/40",
    strong: "ring-2 ring-primary",
    none: "",
}

/** Classes do círculo (fundo + contorno), estáticas para o Tailwind gerar o CSS. */
export function assistantAvatarCircleClass(avatar: Pick<AssistantAvatarSettings, "background" | "ring">): string {
    return [BACKGROUND_CLASS[avatar.background], RING_CLASS[avatar.ring]].filter(Boolean).join(" ")
}

/** Largura da marca em px (a altura vem dela, para o símbolo caber no círculo). */
export function avatarMarkWidth(avatar: Pick<AssistantAvatarSettings, "size" | "markWidth">): number {
    return Math.max(1, Math.round((avatar.size * avatar.markWidth) / 100))
}

/** Altura da marca em px: cabe na largura escolhida, sem corte; o piso de 8 px evita o símbolo sumir. */
export function avatarMarkHeight(avatar: Pick<AssistantAvatarSettings, "size" | "markWidth">): number {
    return Math.max(8, Math.round(avatarMarkWidth(avatar) / ASSISTANT_AVATAR_SYMBOL_RATIO))
}

/** Sobre a cor primária cheia a marca usa a versão clara; nos demais fundos ela acompanha o tema. */
export function avatarTone(avatar: Pick<AssistantAvatarSettings, "background">): "negative" | "auto" {
    return avatar.background === "strong" ? "negative" : "auto"
}

const isBackground = (value: unknown): value is AssistantAvatarBackground => typeof value === "string" && (ASSISTANT_AVATAR_BACKGROUNDS as readonly string[]).includes(value)
const isRing = (value: unknown): value is AssistantAvatarRing => typeof value === "string" && (ASSISTANT_AVATAR_RINGS as readonly string[]).includes(value)
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function numberIn(value: unknown, fallback: number, limits: { readonly min: number; readonly max: number }): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback
    return clamp(Math.round(value), limits.min, limits.max)
}

/**
 * Completa um avatar salvo/importado com o padrão e descarta chaves desconhecidas. Usado ao carregar um
 * documento antigo/parcial (o avatar não pode derrubar o resto da configuração do assistente) e na prévia
 * enquanto a pessoa digita (valor vazio ou fora da faixa não quebra a tela).
 */
export function normalizeAssistantAvatar(value: unknown): AssistantAvatarSettings {
    if (!value || typeof value !== "object" || Array.isArray(value)) return { ...DEFAULT_ASSISTANT_AVATAR }
    const record = value as Record<string, unknown>
    return {
        size: numberIn(record.size, DEFAULT_ASSISTANT_AVATAR.size, ASSISTANT_AVATAR_LIMITS.size),
        markWidth: numberIn(record.markWidth, DEFAULT_ASSISTANT_AVATAR.markWidth, ASSISTANT_AVATAR_LIMITS.markWidth),
        gap: numberIn(record.gap, DEFAULT_ASSISTANT_AVATAR.gap, ASSISTANT_AVATAR_LIMITS.gap),
        offsetY: numberIn(record.offsetY, DEFAULT_ASSISTANT_AVATAR.offsetY, ASSISTANT_AVATAR_LIMITS.offsetY),
        background: isBackground(record.background) ? record.background : DEFAULT_ASSISTANT_AVATAR.background,
        ring: isRing(record.ring) ? record.ring : DEFAULT_ASSISTANT_AVATAR.ring,
        opacity: numberIn(record.opacity, DEFAULT_ASSISTANT_AVATAR.opacity, ASSISTANT_AVATAR_LIMITS.opacity),
    }
}
