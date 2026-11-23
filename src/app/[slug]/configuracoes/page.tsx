import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { SettingsView } from "@/features/settings/components/SettingsView"

export const metadata: Metadata = { title: PAGE_TITLES.settings }

/** Caminho-base: redireciona para a primeira aba visível (ou para a do endereço antigo `?secao=`, ZC-27). */
export default function ConfiguracoesPage() {
    return <SettingsView />
}
