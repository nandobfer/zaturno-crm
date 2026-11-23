import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"

/**
 * Abas do formulário de perfil, cada uma no caminho (`/administracao/perfis/{id}/permissoes`, ZC-27); Membros e Log
 * só na edição.
 *
 * Módulo PURO: o catálogo de rotas dos guias (`src/features/guides/catalog/tab-routes.ts`) é lido pelo servidor, e
 * um export de módulo `"use client"` vira referência de cliente no build (`ROLE_FORM_SCREEN_TABS.filter is not a
 * function`, "Collecting page data").
 */
export const ROLE_FORM_SCREEN_TABS = [
    { id: "geral", label: "Geral" },
    { id: "permissoes", label: "Permissões" },
    { id: "membros", label: "Membros" },
    { id: "log", label: "Log de Auditoria" },
] as const satisfies readonly ScreenTab[]
