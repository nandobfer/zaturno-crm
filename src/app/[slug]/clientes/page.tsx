import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { ClientList } from "@/features/clients/components/ClientList"

export const metadata: Metadata = { title: PAGE_TITLES.clients }

export default function ClientesPage() {
    return <ClientList />
}
