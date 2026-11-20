import type { Metadata } from "next"
import { ClientPage } from "@/features/clients/components/page/ClientPage"

export const metadata: Metadata = { title: "Cliente" }

/** Página do cliente com endereço compartilhável; a query string guarda a aba e os filtros do histórico. */
export default async function ClientePage({ params }: { params: Promise<{ clienteId: string }> }) {
    const { clienteId } = await params
    return <ClientPage clientId={clienteId} />
}
