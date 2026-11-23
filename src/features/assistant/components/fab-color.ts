import type { AssistantFabColor } from "../constants"

/**
 * Classes do fundo do FAB por cor configurada (Integrações › IA › Agente Assistente › Geral): o anel externo e o
 * disco interno. O halo, o brilho e o anel de foco seguem sempre a cor primária (acento da marca). O preto leva um
 * contorno claro sutil para não sumir no tema Escuro.
 */
export const ASSISTANT_FAB_RING_CLASS: Record<AssistantFabColor, string> = {
    black: "bg-black shadow-black/40",
    primary: "bg-gradient-to-br from-primary to-primary/70 shadow-primary/30",
}

export const ASSISTANT_FAB_DISC_CLASS: Record<AssistantFabColor, string> = {
    black: "bg-black ring-white/15",
    primary: "bg-gradient-to-br from-primary to-primary/80 ring-primary-foreground/15",
}
