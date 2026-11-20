"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Activity } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { apiErrorMessage } from "@/lib/api"
import { purchaseWindowText, type PurchaseWindow } from "../../constants"
import type { PurchaseStatusSettingsDto } from "../../types"
import { usePurchaseStatusSettings, useUpdatePurchaseWindow } from "../../hooks/usePurchaseStatusSettings"
import { BranchPurchaseWindowDialog } from "./BranchPurchaseWindowDialog"
import { PurchaseWindowForm } from "./PurchaseWindowForm"

type Filial = PurchaseStatusSettingsDto["filiais"][number]

const same = (a: PurchaseWindow, b: PurchaseWindow) => a.ativoMeses === b.ativoMeses && a.inativoMeses === b.inativoMeses
const others = (n: number) => (n === 1 ? "A outra filial usa a regra da empresa." : `As outras ${n} filiais usam a regra da empresa.`)

/**
 * "Situação de compra" na aba "Ficha do cliente": régua da empresa e, abaixo, só as filiais com regra
 * própria (as demais usam a da empresa). Editar com `settings.clientprofile.manage`; só ver com `.view`.
 */
export function PurchaseStatusCard({ canManage }: { canManage: boolean }) {
    const { data, isLoading, isError, error, refetch } = usePurchaseStatusSettings()
    const update = useUpdatePurchaseWindow()
    const [dialog, setDialog] = useState<{ filial: Filial | null } | null>(null)

    const save = async (filialId: string | null, regra: PurchaseWindow | null, message: string) => {
        try {
            await update.mutateAsync({ filialId, regra })
            toast.success(message)
            return true
        } catch (err) {
            toast.error(apiErrorMessage(err, "Não foi possível salvar a regra."))
            return false
        }
    }

    if (isLoading)
        return (
            <div aria-busy="true">
                <Skeleton shape="rect" height="10rem" />
            </div>
        )
    if (isError || !data) {
        return (
            <div className="rounded-md border bg-card">
                <ErrorState title="Não foi possível carregar a situação de compra" description={apiErrorMessage(error, "Tente novamente em instantes.")} onRetry={() => void refetch()} />
            </div>
        )
    }

    const custom = data.filiais.filter((filial) => filial.regra)
    const inherit = data.filiais.filter((filial) => !filial.regra)

    return (
        <section className="space-y-4 rounded-md border bg-card p-4" aria-labelledby="situacao-compra-title">
            <PurchaseWindowForm
                header={(riskSwitch) => (
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                        <div>
                            <h2 id="situacao-compra-title" className="flex items-center gap-1.5 text-sm font-semibold">
                                <Activity className="h-4 w-4 text-primary" aria-hidden />
                                Situação de compra
                            </h2>
                            <p className="text-xs text-muted-foreground">Classifica o cliente pela data da última compra. Arraste os pontos para mudar os prazos.</p>
                        </div>
                        {riskSwitch}
                    </div>
                )}
                value={data.empresa}
                disabled={!canManage}
                saving={update.isPending}
                onSubmit={(regra) => save(null, regra, "Regra da empresa salva.")}
                extra={
                    !same(data.empresa, data.padrao) && (
                        <Button size="sm" appearance="subtle" disabled={update.isPending} onClick={() => void save(null, null, "Regra da empresa voltou ao padrão.")}>
                            Voltar ao padrão ({data.padrao.ativoMeses} / {data.padrao.inativoMeses})
                        </Button>
                    )
                }
            />
            {data.filiais.length > 0 && (
                <div className="space-y-4 border-t pt-4">
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                        <div>
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Filiais com regra própria</h3>
                            <p className="text-xs text-muted-foreground">
                                {custom.length === 0 ? "Nenhuma: todas as filiais usam a regra da empresa." : inherit.length > 0 ? others(inherit.length) : "Todas as filiais têm regra própria."}
                            </p>
                        </div>
                        {canManage && inherit.length > 0 && (
                            <Button size="sm" iconBefore="plus" onClick={() => setDialog({ filial: null })}>
                                Regra para uma filial
                            </Button>
                        )}
                    </div>
                    {custom.length > 0 && (
                        <ul className="divide-y rounded-md border">
                            <AnimatePresence initial={false}>
                                {custom.map((filial) => (
                                    <motion.li key={filial.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-sm">
                                        <span className="min-w-0">
                                            <span className="font-medium">{filial.codigo} · {filial.nome}</span>
                                            <span className="ml-2 text-xs text-muted-foreground">
                                                {purchaseWindowText(filial.regra!)}
                                            </span>
                                        </span>
                                        {canManage && (
                                            <span className="flex gap-1">
                                                <Button size="sm" appearance="subtle" disabled={update.isPending} onClick={() => void save(filial.id, null, `${filial.nome} voltou a usar a regra da empresa.`)}>
                                                    Usar a da empresa
                                                </Button>
                                                <Button size="sm" onClick={() => setDialog({ filial })}>
                                                    Editar
                                                </Button>
                                            </span>
                                        )}
                                    </motion.li>
                                ))}
                            </AnimatePresence>
                        </ul>
                    )}
                </div>
            )}
            <BranchPurchaseWindowDialog
                state={dialog}
                options={inherit}
                empresa={data.empresa}
                saving={update.isPending}
                onClose={() => setDialog(null)}
                onSave={(filial, regra) => save(filial.id, regra, `Regra da filial ${filial.nome} salva.`)}
            />
        </section>
    )
}
