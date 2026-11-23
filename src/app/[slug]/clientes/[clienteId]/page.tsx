import type { Metadata } from "next"
import { ClientPage } from "@/features/clients/components/page/ClientPage"

export const metadata: Metadata = { title: "Cliente" }

/** Página do cliente: redireciona para a primeira aba (`/{empresa}/clientes/{id}/visao-geral`, ZC-27). */
export default async function ClientePage({ params }: { params: Promise<{ clienteId: string }> }) {
    const { clienteId } = await params
    return <ClientPage clientId={clienteId} />
}
