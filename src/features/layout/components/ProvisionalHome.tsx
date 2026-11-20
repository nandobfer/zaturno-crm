"use client"

import { LayoutDashboard, MapPinOff } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"

/** Início provisório da empresa até o dashboard (US5). */
export function ProvisionalHome({ companyName, emptyScope }: { companyName: string; emptyScope: boolean }) {
    if (emptyScope) {
        return (
            <EmptyState
                icon={MapPinOff}
                title="Nenhuma filial vinculada ao seu usuário"
                description="Seu perfil mostra apenas os dados das suas filiais. Peça ao administrador para vincular sua filial nesta empresa."
            />
        )
    }
    return (
        <EmptyState
            icon={LayoutDashboard}
            title={`Bem-vindo ao CRM da ${companyName}`}
            description="O dashboard com o seu dia e os seus resultados aparecerá aqui."
        />
    )
}
