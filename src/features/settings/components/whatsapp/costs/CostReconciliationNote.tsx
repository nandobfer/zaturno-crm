"use client"

import { AnimatePresence, motion } from "framer-motion"
import { guideTarget } from "@/features/guides/catalog/targets"
import { UsageTable, type UsageColumn } from "@/features/integrations/components/usage/UsageTable"
import { formatFullDate } from "@/features/company-plan/utils/format"
import { formatBrl, notChargedNotice, outsideRegistryNotice } from "@/features/whatsapp/costs/constants"
import type { CostCategoryRowDto, RealCostDto } from "@/features/whatsapp/costs/types"

type CategoryRow = Omit<CostCategoryRowDto, "chave" | "rotulo">

const COLUMNS: readonly UsageColumn<CategoryRow>[] = [
    { header: "Mensagens", cell: (row) => row.mensagens.toLocaleString("pt-BR") },
    { header: "Custo na Meta", cell: (row) => formatBrl(row.custo) },
]

/**
 * Conciliação do "Custo real na Meta" com o registro de envios (ZC-62): explica em texto a diferença legítima (cobrado
 * pela Meta e fora do registro; estimado e não cobrado) e mostra o custo real por categoria. Só aparece com o custo
 * real disponível.
 */
export function CostReconciliationNote({ real }: { real: RealCostDto | undefined }) {
    const conciliacao = real?.disponivel ? real.conciliacao : null
    const fora = conciliacao && conciliacao.foraDoRegistro.mensagens > 0 ? conciliacao.foraDoRegistro : null
    const naoCobradas = conciliacao?.naoCobradas.mensagens ?? 0
    const categorias = conciliacao?.porCategoria ?? []
    return (
        <AnimatePresence initial={false}>
            {conciliacao && (fora || naoCobradas > 0 || categorias.length > 0) && (
                <motion.div key="conciliacao" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="space-y-2" data-testid="cost-reconciliation" {...guideTarget("whatsapp.custos.conciliacao")}>
                    {fora && (
                        <p className="text-xs font-medium text-warning" role="note">
                            {outsideRegistryNotice(formatBrl(fora.custo), fora.mensagens, conciliacao.registroDesde ? formatFullDate(conciliacao.registroDesde) : null)}
                        </p>
                    )}
                    {naoCobradas > 0 && (
                        <p className="text-xs text-muted-foreground" role="note">
                            {notChargedNotice(naoCobradas)}
                        </p>
                    )}
                    {categorias.length > 0 && (
                        <UsageTable
                            title="Custo real na Meta por categoria"
                            dimension="Categoria"
                            rows={categorias.map((row) => ({ ...row, key: row.chave, label: row.rotulo }))}
                            total={{ mensagens: categorias.reduce((sum, row) => sum + row.mensagens, 0), custo: categorias.reduce((sum, row) => sum + row.custo, 0) }}
                            columns={COLUMNS}
                        />
                    )}
                </motion.div>
            )}
        </AnimatePresence>
    )
}
