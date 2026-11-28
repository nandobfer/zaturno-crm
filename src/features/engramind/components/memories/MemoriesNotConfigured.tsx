"use client"

import Link from "next/link"
import { EmptyState } from "@/components/zaturno/empty-state"
import { integrationPath } from "@/lib/integrations/catalog"

/** Aba "Memórias" sem o token do app: o motivo e o atalho para a aba Geral da integração. */
export function MemoriesNotConfigured() {
    return (
        <div data-testid="memories-not-configured">
            <EmptyState
                icon="share-2"
                title="Rede de memórias não configurada"
                description="As memórias dos agentes ficam no Engramind. Informe a URL base e o token do app na aba Geral para ver a rede aqui."
                action={
                    <Link href={`${integrationPath("engramind")}/geral`} className="font-medium text-link hover:underline">
                        Abrir a aba Geral
                    </Link>
                }
            />
        </div>
    )
}
