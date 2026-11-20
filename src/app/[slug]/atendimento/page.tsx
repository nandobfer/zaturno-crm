import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { InboxView } from "@/features/conversations/components/InboxView"

export const metadata: Metadata = { title: PAGE_TITLES.conversations }

/** Atendimento WhatsApp (US3). `?conversa={id}` abre a conversa (link do funil e da ficha). */
export default function AtendimentoPage() {
    return (
        <>
            {/* Tela cheia sem título visível: `h1` só para leitor de tela. */}
            <h1 className="sr-only">{PAGE_TITLES.conversations}</h1>
            <InboxView />
        </>
    )
}
