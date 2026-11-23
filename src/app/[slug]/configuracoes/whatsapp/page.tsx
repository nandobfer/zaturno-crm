import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { SettingsView } from "@/features/settings/components/SettingsView"

export const metadata: Metadata = { title: PAGE_TITLES.settings }

/**
 * Aba WhatsApp das Configurações (`/{empresa}/configuracoes/whatsapp`, ZC-27). Página própria porque a pasta também
 * tem os templates: assim o caminho da aba não disputa com a rota dinâmica das outras abas.
 */
export default function WhatsAppAbaPage() {
    return <SettingsView />
}
