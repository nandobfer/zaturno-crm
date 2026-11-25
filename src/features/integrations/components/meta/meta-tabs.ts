import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"

/** Abas da integração Meta, cada uma no caminho (`/administracao/integracoes/meta/custos`, ZC-45). Módulo PURO. */
export const META_TABS = [
    { id: "geral", label: "Geral" },
    { id: "custos", label: "Custos" },
] as const satisfies readonly ScreenTab[]
export type MetaTab = (typeof META_TABS)[number]["id"]
