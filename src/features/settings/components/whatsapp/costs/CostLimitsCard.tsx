"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { Gauge } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { guideTarget } from "@/features/guides/catalog/targets"
import { formatCycle } from "@/features/company-plan/utils/format"
import { cardMotion } from "@/features/integrations/components/detail/draft"
import type { SpendOverviewDto } from "@/features/whatsapp/costs/types"
import { SpendLimitBar } from "./SpendLimitBar"
import { SpendLimitDialog } from "./SpendLimitDialog"

interface CostLimitsCardProps {
    overview: SpendOverviewDto
    canEdit: boolean
    /** Número escolhido no filtro (libera o limite por número no diálogo). */
    numero: { id: string; titulo: string } | null
}

/**
 * Limites mensais (ZC-45): ciclo = mês do plano; barras do total da empresa e dos números com limite, os três limites e
 * qual vale, e "Definir limite mensal" / "Alterar limite" com a chave de edição de custos.
 */
export function CostLimitsCard({ overview, canEdit, numero }: CostLimitsCardProps) {
    const [open, setOpen] = useState(false)
    const hasLimit = overview.empresa.limites.empresa !== null || overview.numeros.length > 0
    return (
        <motion.div {...cardMotion} {...guideTarget("whatsapp.custos.limites")}>
            <Card
                icon={<Gauge />}
                title="Limites mensais"
                description={`Ciclo atual: ${formatCycle(overview.ciclo)} (mês do plano${overview.plano.nome ? ` ${overview.plano.nome}` : ""}).`}
                actions={
                    canEdit ? (
                        <Button type="button" appearance="primary" onClick={() => setOpen(true)} {...guideTarget("whatsapp.custos.definir-limite")}>
                            {hasLimit ? "Alterar limite" : "Definir limite mensal"}
                        </Button>
                    ) : undefined
                }
            >
                <ul className="flex flex-col gap-4">
                    <SpendLimitBar title="Total da empresa" state={overview.empresa} />
                    {overview.numeros.map((state) => (
                        <SpendLimitBar key={state.numeroId} title={`Número ${state.numeroTitulo ?? ""}`} state={state} />
                    ))}
                </ul>
            </Card>
            {canEdit && <SpendLimitDialog open={open} onOpenChange={setOpen} overview={overview} numero={numero} numeroConsumo={numero ? (overview.consumoPorNumero[numero.id] ?? 0) : 0} />}
        </motion.div>
    )
}
