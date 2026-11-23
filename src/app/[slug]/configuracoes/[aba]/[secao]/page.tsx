import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { SettingsView } from "@/features/settings/components/SettingsView"

export const metadata: Metadata = { title: PAGE_TITLES.settings }

/** Sub-aba de uma aba das Configurações (`/{empresa}/configuracoes/whatsapp/templates`). */
export default async function ConfiguracoesSecaoPage({ params }: { params: Promise<{ aba: string; secao: string }> }) {
    const { aba, secao } = await params
    return <SettingsView aba={aba} secao={secao} />
}
