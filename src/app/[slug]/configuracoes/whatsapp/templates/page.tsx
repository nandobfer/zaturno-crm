import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { SettingsView } from "@/features/settings/components/SettingsView"

export const metadata: Metadata = { title: PAGE_TITLES.settings }

/** Sub-aba Templates do WhatsApp (`/{empresa}/configuracoes/whatsapp/templates`, ZC-27). */
export default function WhatsAppTemplatesPage() {
    return <SettingsView />
}
