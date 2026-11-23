import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { SettingsView } from "@/features/settings/components/SettingsView"

export const metadata: Metadata = { title: PAGE_TITLES.settings }

/** Uma aba das Configurações (`/{empresa}/configuracoes/whatsapp`); aba desconhecida ou sem permissão redireciona. */
export default async function ConfiguracoesAbaPage({ params }: { params: Promise<{ aba: string }> }) {
    const { aba } = await params
    return <SettingsView aba={aba} />
}
