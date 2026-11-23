import type { Metadata } from "next"
import { ClientPage } from "@/features/clients/components/page/ClientPage"

export const metadata: Metadata = { title: "Cliente" }

/** Uma aba da página do cliente (`/{empresa}/clientes/{id}/historico`, ZC-27); filtros do histórico na query string. */
export default async function ClienteAbaPage({ params }: { params: Promise<{ clienteId: string }> }) {
    const { clienteId } = await params
    return <ClientPage clientId={clienteId} />
}
