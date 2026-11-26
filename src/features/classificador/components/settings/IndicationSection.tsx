"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Link2, Trash2, X } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Switch } from "@/components/zaturno/switch"
import { TextField } from "@/components/zaturno/text-field"
import { IconAction } from "@/components/crm/icon-action"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { ProductPicker } from "@/features/offers/components/form/ProductPicker"
import { SectionShell } from "@/features/sales-agent/components/settings/SectionShell"
import type { ProductOptionDto } from "@/features/products/hooks/useProducts"
import { AI_SUGGESTED_LABEL_ACTIVATE } from "../../constants"
import { useAffinities, useCreateAffinity, useDeleteAffinity, useSuggestAffinities, useToggleAffinity } from "../../hooks/useClassificador"
import { affinityInputSchema } from "../../schemas"
import type { AffinityDto, ClassificadorSettingsDto } from "../../types"

/**
 * Aba Indicação — produtos afins: pares de produtos comprados juntos, com justificativa. A IA sugere
 * (chegam inativos com o selo); só pares ativos, com produtos ativos, valem na indicação.
 */
export function IndicationSection({ settings }: { settings: ClassificadorSettingsDto }) {
    const query = useAffinities()
    const suggest = useSuggestAffinities()
    const toggle = useToggleAffinity()
    const remove = useDeleteAffinity()
    const [deleting, setDeleting] = useState<AffinityDto | null>(null)
    const pairs = query.data ?? []

    return (
        <SectionShell
            title="Produtos afins"
            description="Cada linha liga um produto a outro que costuma ser comprado junto. Indica quem tem chance de comprar um produto que ainda não compra (motivo Afinidade)."
            action={
                <Button size="sm" iconBefore="sparkles" isLoading={suggest.isPending} disabled={!suggest.isPending && !settings.ia.afins.available} title={settings.ia.afins.available ? undefined : (settings.ia.afins.reason ?? undefined)} onClick={() => suggest.mutate()}>
                    Sugerir produtos afins
                </Button>
            }
        >
                <ManualPairForm />
                {query.isLoading ? (
                    <Skeleton shape="rect" className="h-32" />
                ) : query.isError ? (
                    <ErrorState onRetry={() => void query.refetch()} />
                ) : pairs.length === 0 ? (
                    <EmptyState icon={Link2} title="Nenhum par cadastrado" description="Cadastre um par à mão ou peça a sugestão da IA. Sem par ativo, o motivo Afinidade não aparece na campanha." />
                ) : (
                    <ul className="divide-y rounded-md border" aria-label="Pares de produtos afins">
                        <AnimatePresence initial={false}>
                            {pairs.map((pair) => {
                                const inactiveProduct = !pair.produtoA.ativo || !pair.produtoB.ativo
                                return (
                                    <motion.li key={pair.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-center gap-3 p-3">
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                            <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                                                {pair.produtoA.nome} <Link2 className="h-3.5 w-3.5 text-muted-foreground" aria-label="com" /> {pair.produtoB.nome}
                                                {pair.sugeridoPorIa && <Lozenge appearance="discovery" icon="sparkles">{AI_SUGGESTED_LABEL_ACTIVATE}</Lozenge>}
                                            </p>
                                            <p className="text-xs text-muted-foreground">{pair.justificativa}</p>
                                            {inactiveProduct && <p className="text-xs text-warning">Produto inativo no catálogo: o par não vale enquanto ele estiver inativo.</p>}
                                        </div>
                                        <span className={cn("text-[11px] font-semibold uppercase", pair.ativo ? "text-success" : "text-muted-foreground")}>{pair.ativo ? "Ativo" : "Inativo"}</span>
                                        <Switch label={pair.ativo ? "Inativar par" : "Ativar par"} isLabelHidden checked={pair.ativo} disabled={toggle.isPending && toggle.variables?.id === pair.id} onCheckedChange={(ativo) => toggle.mutate({ id: pair.id, ativo })} />
                                        <IconAction icon={Trash2} tone="danger" label="Excluir par" busy={remove.isPending && remove.variables === pair.id} onClick={() => setDeleting(pair)} />
                                    </motion.li>
                                )
                            })}
                        </AnimatePresence>
                    </ul>
                )}
            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Excluir o par?"
                description={deleting ? `${deleting.produtoA.nome} e ${deleting.produtoB.nome} deixam de ser produtos afins.` : ""}
                confirmLabel="Excluir par"
                onConfirm={() => {
                    if (deleting) remove.mutate(deleting.id)
                    setDeleting(null)
                }}
            />
        </SectionShell>
    )
}

/** Cadastro de um par à mão (nasce ativo). */
function ManualPairForm({ disabled = false }: { disabled?: boolean }) {
    const create = useCreateAffinity()
    const [a, setA] = useState<ProductOptionDto | null>(null)
    const [b, setB] = useState<ProductOptionDto | null>(null)
    const [justificativa, setJustificativa] = useState("")
    const motivo = disabled ? "Indisponível sem o histórico de compras por produto" : undefined
    const parsed = affinityInputSchema.safeParse({ produtoA: a?.id ?? "", produtoB: b?.id ?? "", justificativa })
    const chosen = new Set([a?.id, b?.id].filter((id): id is string => Boolean(id)))
    const chip = (product: ProductOptionDto, clear: () => void) => (
        <span className="inline-flex items-center gap-1 rounded-full bg-neutral px-2.5 py-1 text-xs">
            {product.nome}
            <button type="button" aria-label={`Remover ${product.nome}`} onClick={clear} className="rounded-full text-icon-subtle hover:text-default focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused">
                <X className="h-3 w-3" aria-hidden />
            </button>
        </span>
    )
    return (
        <div className="space-y-2 rounded-md border border-dashed p-3">
            <p className="text-sm font-medium">Cadastrar um par</p>
            {motivo && <p className="text-xs text-muted-foreground">{motivo}.</p>}
            <div className="flex flex-wrap items-center gap-2">
                {a ? chip(a, () => setA(null)) : <ProductPicker selected={chosen} onPick={setA} disabled={disabled} triggerLabel="Produto" inactiveReason="Produto inativo não vale na indicação" />}
                <Link2 className="h-4 w-4 text-muted-foreground" aria-hidden />
                {b ? chip(b, () => setB(null)) : <ProductPicker selected={chosen} onPick={setB} disabled={disabled} triggerLabel="Produto afim" inactiveReason="Produto inativo não vale na indicação" />}
            </div>
            <TextField label="Justificativa do par" isLabelHidden placeholder="Justificativa curta (ex.: costumam ser usados juntos)" value={justificativa} maxLength={200} disabled={disabled} onChange={(event) => setJustificativa(event.target.value)} />
            <div className="flex justify-end">
                <Button
                    appearance="primary"
                    size="sm"
                    isLoading={create.isPending}
                    disabled={!create.isPending && (disabled || !parsed.success)}
                    onClick={() =>
                        parsed.success &&
                        create.mutate(parsed.data, {
                            onSuccess: () => {
                                setA(null)
                                setB(null)
                                setJustificativa("")
                            },
                        })
                    }
                >
                    Cadastrar par
                </Button>
            </div>
        </div>
    )
}
