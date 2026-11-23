import type { FieldErrors, UseFormReturn } from "react-hook-form"
import type { LandingPublishInput } from "@/features/landing/schemas"

/** Formulário do rascunho da próxima versão da página de apresentação (ZC-14). */
export type LandingForm = LandingPublishInput
export type LandingFormApi = UseFormReturn<LandingForm>

export const LANDING_TABS = [
    { value: "secoes", label: "Seções" },
    { value: "inicio", label: "Início" },
    { value: "recursos", label: "Recursos" },
    { value: "passos", label: "Como funciona" },
    { value: "planos", label: "Planos" },
    { value: "convite", label: "Convite final" },
    { value: "rodape", label: "Rodapé" },
    { value: "botoes", label: "Botões" },
    { value: "seo", label: "Buscadores" },
] as const

export type LandingTab = (typeof LANDING_TABS)[number]["value"]

const TAB_OF_FIELD: Record<string, LandingTab> = {
    secoes: "secoes",
    particulas: "secoes",
    inicio: "inicio",
    recursos: "recursos",
    passos: "passos",
    planos: "planos",
    convite: "convite",
    rodape: "rodape",
    botoes: "botoes",
    seo: "seo",
}

/** Abas com erro, na ordem das abas. */
export function landingErrorTabs(errors: FieldErrors<LandingForm>): LandingTab[] {
    const keys = Object.keys(errors.conteudo ?? {})
    const tabs = new Set(keys.map((key) => TAB_OF_FIELD[key]).filter((tab): tab is LandingTab => Boolean(tab)))
    return LANDING_TABS.map((tab) => tab.value).filter((tab) => tabs.has(tab))
}

/** Id de um item novo (o `crypto.randomUUID` não existe fora de HTTPS, como na prévia por IP). */
export const newLandingItemId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

/** Caminho da integração Landing Page, onde ficam as partes da página (ZC-27). */
export const LANDING_PATH = "/administracao/integracoes/landing"
