"use client"

import { useMemo, useState } from "react"
import { motion } from "framer-motion"
import { Coins } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { cardMotion } from "@/features/integrations/components/detail/draft"
import { guideTarget } from "@/features/guides/catalog/targets"
import { formatFullDate } from "@/features/company-plan/utils/format"
import { useMetaPricing, useSaveMetaPricing } from "@/features/whatsapp/costs/hooks/useMetaPricing"
import { PRICING_NOTICE, formatPrice } from "@/features/whatsapp/costs/constants"
import { brDay, brDayStart } from "@/features/whatsapp/costs/estimate"
import { pricingSaveSchema } from "@/features/whatsapp/costs/schemas"
import type { PricingRowDto, PricingTableDto } from "@/features/whatsapp/costs/types"
import { MetaPricingRow, type PricingDraft } from "./MetaPricingRow"

const draftsOf = (rows: readonly PricingRowDto[], today: string): Record<string, PricingDraft> => Object.fromEntries(rows.map((row) => [row.item, { valor: row.valor, vigenteDesde: today, changed: false }]))

/**
 * Integração Meta › Custos (ZC-45): preços por mensagem da Meta no Brasil (país e moeda fixos), uma linha por categoria
 * de cobrança e a franquia grátis de serviço. Salvar grava novas vigências (o passado continua com o preço da época),
 * com confirmação antes. Sem `integrations.meta.edit`, somente leitura.
 */
export function MetaPricingCard({ readOnly }: { readOnly: boolean }) {
    const pricing = useMetaPricing()
    return (
        <motion.div {...cardMotion} {...guideTarget("meta.custos.precos")}>
            <Card icon={<Coins />} title="Preços por mensagem" description={<>Brasil · R$ (Real). {PRICING_NOTICE}</>}>
                {pricing.isLoading ? (
                    <div className="flex flex-col gap-100" role="status" aria-label="Carregando preços">
                        <Skeleton shape="rect" height="3rem" />
                        <Skeleton shape="rect" height="3rem" />
                    </div>
                ) : pricing.isError || !pricing.data ? (
                    <ErrorState title="Não foi possível carregar os preços" description={apiErrorMessage(pricing.error, "Tente novamente.")} onRetry={() => void pricing.refetch()} />
                ) : (
                    <PricingForm table={pricing.data} readOnly={readOnly} />
                )}
            </Card>
        </motion.div>
    )
}

function PricingForm({ table, readOnly }: { table: PricingTableDto; readOnly: boolean }) {
    const today = brDay(new Date())
    const rows = useMemo(() => [...table.linhas, table.franquia], [table])
    const [drafts, setDrafts] = useState(() => draftsOf(rows, today))
    const [confirming, setConfirming] = useState(false)
    const save = useSaveMetaPricing()
    const changes = rows.filter((row) => drafts[row.item]?.changed).map((row) => ({ row, draft: drafts[row.item]! }))
    const input = { linhas: changes.map(({ row, draft }) => ({ item: row.item, valor: draft.valor, vigenteDesde: draft.vigenteDesde })) }
    const parsed = pricingSaveSchema.safeParse(input)

    const confirm = async () => {
        if (!parsed.success) return
        try {
            const saved = await save.mutateAsync(parsed.data)
            setDrafts(draftsOf([...saved.linhas, saved.franquia], today))
            toast.success("Preços salvos")
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível salvar os preços"))
            throw error
        }
    }

    return (
        <div className="flex flex-col gap-150">
            <ul className="divide-y divide-[var(--sp-border)]">
                {rows.map((row) => (
                    <MetaPricingRow key={row.item} row={row} readOnly={readOnly} draft={drafts[row.item] ?? { valor: row.valor, vigenteDesde: today, changed: false }} onChange={(draft) => setDrafts((current) => ({ ...current, [row.item]: draft }))} />
                ))}
            </ul>
            {!readOnly && (
                <div className="flex flex-wrap items-center justify-end gap-100">
                    {!parsed.success && changes.length > 0 && <p className="text-body-small text-danger">{parsed.error.issues[0]?.message}</p>}
                    <Button type="button" appearance="subtle" disabled={!changes.length || save.isPending} onClick={() => setDrafts(draftsOf(rows, today))}>
                        Descartar alterações
                    </Button>
                    <Button type="button" appearance="primary" disabled={!changes.length || !parsed.success} isLoading={save.isPending} onClick={() => setConfirming(true)}>
                        Salvar preços
                    </Button>
                </div>
            )}
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                appearance="primary"
                title="Salvar os preços por mensagem?"
                confirmLabel="Salvar preços"
                errorMessage="Não foi possível salvar os preços. Tente de novo."
                description={
                    <ul className="flex flex-col gap-050">
                        {changes.map(({ row, draft }) => (
                            <li key={row.item}>
                                <strong>{row.rotulo}</strong>: {draft.valor === null ? "Sem preço definido" : row.item === "franquia_servico" ? `${draft.valor} mensagens` : formatPrice(draft.valor)}. Mensagens enviadas a partir de {formatFullDate(brDayStart(draft.vigenteDesde))} passam a usar este valor.
                            </li>
                        ))}
                        <li>O consumo de todas as empresas passa a ser calculado com estes valores.</li>
                    </ul>
                }
                onConfirm={confirm}
            />
        </div>
    )
}
