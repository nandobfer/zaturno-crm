"use client"

import { useMemo, useState } from "react"
import { MapPin } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { usePaymentConditions, usePaymentConditionsRealtime } from "../../hooks/usePaymentConditions"
import { useRemoveProductPrice } from "../../hooks/useProducts"
import type { ProductDto } from "../../types"
import { ALL_UFS } from "../../pricing"
import { groupPricesByUf, type PriceGroup } from "../../utils/price-groups"
import { PriceEntryDialog } from "./PriceEntryDialog"
import { PriceGroupRow } from "./PriceGroupRow"

/**
 * Aba Preços do produto (ADR 0004): uma linha por UF ("Todas as UFs" primeiro) e uma coluna por
 * condição de pagamento ativa. Vale o preço da UF da filial que vende; sem preço na UF, vale o de
 * Todas as UFs. Gravar = nova linha a partir de um dia (hoje ou agendada); histórico por UF.
 */
export function ProductPricesTab({ product, readOnly }: { product: ProductDto; readOnly: boolean }) {
    const { data, isLoading, isError, error, refetch } = usePaymentConditions()
    usePaymentConditionsRealtime()
    const remove = useRemoveProductPrice(product.id)
    const [editing, setEditing] = useState<{ uf?: string; valores?: Record<string, number> } | null>(null)
    const [removing, setRemoving] = useState<PriceGroup | null>(null)
    // Referência estável: o diálogo reinicia o formulário quando as condições mudam (não a cada render).
    const conditions = useMemo(() => (data ?? []).filter((item) => !item.arquivado), [data])

    if (isLoading)
        return (
            <div aria-busy="true">
                <Skeleton shape="rect" className="h-48" />
            </div>
        )
    if (isError || !data) return <ErrorState title="Não foi possível carregar as condições de pagamento" description={apiErrorMessage(error, "Tente novamente em instantes.")} onRetry={() => void refetch()} />

    const groups = groupPricesByUf(product.precos)
    const fallback = groups.find((group) => group.uf === ALL_UFS)?.vigente ?? null

    return (
        <Card
            title="Preços por UF"
            icon={<MapPin aria-hidden />}
            description="Vale o preço da UF da filial que vende; sem preço na UF, vale o de Todas as UFs. As colunas são as condições de pagamento da empresa."
            actions={
                !readOnly && (
                    <Button size="sm" appearance="primary" iconBefore="plus" onClick={() => setEditing({})}>
                        Adicionar UF
                    </Button>
                )
            }
        >
            <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                    <thead>
                        <tr className="text-xs text-muted-foreground">
                            <th scope="col" className="px-3 py-2 text-left font-medium">
                                UF
                            </th>
                            {conditions.map((condition) => (
                                <th key={condition.chave} scope="col" className="px-3 py-2 text-right font-medium">
                                    {condition.rotulo}
                                    {condition.parcelas > 1 && <span className="block text-[10px] font-normal">{condition.valorInformado === "parcela" ? "parcela · total" : "total"}</span>}
                                </th>
                            ))}
                            <th scope="col" className="w-24 px-2 py-2">
                                <span className="sr-only">Ações</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {groups.map((group) => (
                            <PriceGroupRow
                                key={group.uf}
                                group={group}
                                fallback={group.uf === ALL_UFS ? null : fallback}
                                conditions={conditions}
                                readOnly={readOnly}
                                busy={remove.isPending}
                                onEdit={() => setEditing({ uf: group.uf, valores: (group.vigente ?? group.agendados[0])?.valores })}
                                onCancel={(entry) => remove.mutate({ uf: entry.uf, vigenteDesde: entry.vigenteDesde })}
                                onRemove={() => setRemoving(group)}
                            />
                        ))}
                    </tbody>
                </table>
            </div>

            <PriceEntryDialog
                open={editing !== null}
                onOpenChange={(open) => !open && setEditing(null)}
                productId={product.id}
                ativo={product.ativo}
                conditions={conditions}
                initial={editing ?? {}}
                usedUfs={groups.map((group) => group.uf)}
            />

            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={`Remover o preço de ${removing?.uf ?? ""}?`}
                description={`As vendas em ${removing?.uf ?? ""} passam a usar o preço de Todas as UFs. O preço atual, os agendados e o histórico desta UF saem do produto (a auditoria guarda a remoção).`}
                confirmLabel="Remover UF"
                // A Promise segura o diálogo aberto (com carregamento) até o servidor responder; com erro, ele fica aberto.
                onConfirm={() =>
                    new Promise<void>((resolve, reject) => {
                        if (!removing) return resolve()
                        remove.mutate({ uf: removing.uf }, { onSuccess: () => resolve(), onError: reject })
                    })
                }
            />
        </Card>
    )
}
