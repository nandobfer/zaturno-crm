"use client"

import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { BlockedTopBar } from "@/features/layout/components/topbar/BlockedTopBar"
import { useSessionStatus } from "../session-client"
import { AccessSessionActions } from "./AccessSessionActions"

interface AccessBlockedScreenProps {
    icon: LucideIcon
    title: string
    description: string
    /** Links só para quem está desconectado (ex.: "Voltar para o início" da 404). */
    signedOutChildren?: ReactNode
}

/**
 * Moldura comum das telas de bloqueio (sem empresa, acesso não liberado, 404). Conectada: cabeçalho
 * padrão (faixa e seletor do "Visualizar como", menu do usuário) + aviso + Sair (#225). Desconectada:
 * só o aviso e os links próprios da tela.
 */
export function AccessBlockedScreen({ icon, title, description, signedOutChildren }: AccessBlockedScreenProps) {
    const status = useSessionStatus()
    const signedIn = status === "authenticated"

    return (
        <div className="flex min-h-screen flex-col">
            {signedIn && <BlockedTopBar />}
            <main className="flex flex-1 items-center justify-center px-4">
                <EmptyState icon={icon} title={title} titleAs="h1" description={description} className="w-full max-w-sm">
                    <AccessSessionActions />
                    {status === "unauthenticated" && signedOutChildren && (
                        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm">{signedOutChildren}</div>
                    )}
                </EmptyState>
            </main>
        </div>
    )
}
