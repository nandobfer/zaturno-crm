import type { Metadata } from "next"
import { ClientProfilePage } from "@/features/clients/components/profile/ClientProfilePage"

export const metadata: Metadata = { title: "Ficha do cliente" }

/** Ficha do cliente com endereço compartilhável; a query string guarda os filtros do funil. */
export default async function FichaClientePage({
    params,
    searchParams,
}: {
    params: Promise<{ clienteId: string }>
    searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
    const [{ clienteId }, query] = await Promise.all([params, searchParams])
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
        if (typeof value === "string") search.set(key, value)
        else value?.forEach((item) => search.append(key, item))
    }
    const backSearch = search.toString() ? `?${search.toString()}` : ""
    return <ClientProfilePage clientId={clienteId} backSearch={backSearch} />
}
