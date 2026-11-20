"use client"

import { useRouter } from "next/navigation"
import { UserX } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { listReturnHref } from "@/features/layout/utils/list-return"

/** Cliente inexistente, fora da carteira/filial ou de outra empresa: a mesma mensagem, sem dados. */
export function ClientNotFound({ slug }: { slug: string }) {
    const router = useRouter()
    return (
        <EmptyState
            icon={UserX}
            title="Cliente não encontrado"
            description="Ele não existe ou está fora da sua carteira."
            actionLabel="Voltar aos clientes"
            onAction={() => router.push(listReturnHref(`/${slug}/clientes`))}
        />
    )
}
