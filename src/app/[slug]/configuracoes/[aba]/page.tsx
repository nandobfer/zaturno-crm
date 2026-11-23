import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { SettingsView } from "@/features/settings/components/SettingsView"

export const metadata: Metadata = { title: PAGE_TITLES.settings }

/** Uma aba das Configurações (`/{empresa}/configuracoes/whatsapp`, ZC-27): a tela lê a aba do caminho e redireciona a desconhecida ou sem permissão. */
export default function ConfiguracoesAbaPage() {
    return <SettingsView />
}
