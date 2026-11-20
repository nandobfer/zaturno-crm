import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { AgendaView } from "@/features/agenda/components/AgendaView"

export const metadata: Metadata = { title: PAGE_TITLES.agenda }

export default function AgendaPage() {
    return <AgendaView />
}
