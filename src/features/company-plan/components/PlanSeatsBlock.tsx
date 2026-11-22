"use client"

import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { InDevelopmentBadge } from "@/features/layout/components/ModulePlaceholder"
import { formatPlanPrice } from "@/features/plans/utils/format-price"
import type { PlanUsageItemDto } from "../types"
import { formatCount } from "../utils/format"

interface PlanSeatsBlockProps {
    usuarios: PlanUsageItemDto | undefined
    vagaAdicional: number | null
    canManage: boolean
}

/** Bloco Usuários: quantos estão no plano, a vaga adicional (quando o plano declara) e "Contratar vagas" (em desenvolvimento). */
export function PlanSeatsBlock({ usuarios, vagaAdicional, canManage }: PlanSeatsBlockProps) {
    return (
        <Card title="Usuários" headingLevel={2} data-testid="plan-seats">
            <p className="text-body text-default">
                {usuarios ? `${formatCount(usuarios.usado)} ${usuarios.usado === 1 ? "usuário" : "usuários"}${usuarios.limite === null ? "" : ` de ${formatCount(usuarios.limite)} incluídos`}` : "—"}
            </p>
            {vagaAdicional !== null && <p className="text-body-small text-subtle">Vaga adicional: {formatPlanPrice(vagaAdicional)} por usuário/mês</p>}
            {canManage && (
                <div className="flex flex-wrap items-center gap-100">
                    <Button disabled aria-disabled>
                        Contratar vagas
                    </Button>
                    <InDevelopmentBadge />
                </div>
            )}
        </Card>
    )
}
