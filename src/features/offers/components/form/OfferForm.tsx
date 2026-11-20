"use client"

import { useState } from "react"
import { FormProvider } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, Lock } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { FormFooter } from "@/components/crm/form-footer"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { CatalogPageHeader } from "@/features/products/components/CatalogPageHeader"
import { OFFERS_PATH } from "@/features/products/constants"
import { useErrorFocus } from "@/hooks/useErrorFocus"
import { useOfferForm } from "../../hooks/useOfferForm"
import type { OfferDto } from "../../types"
import { OfferDeleteDialog } from "../OfferDeleteDialog"
import { OfferHeaderFields } from "../shared/OfferHeaderFields"
import { OfferSituationPill } from "../shared/OfferSituationPill"
import { OfferActiveToggle } from "./OfferActiveToggle"
import { OfferItemsEditor } from "./OfferItemsEditor"
import { OfferSummaryPanel } from "./OfferSummaryPanel"

const notice = {
    initial: { opacity: 0, height: 0 },
    animate: { opacity: 1, height: "auto" },
    exit: { opacity: 0, height: 0 },
} as const

/**
 * Página da oferta: cabeçalho (nome, vigência, filiais, textos), TODOS os produtos com o desconto de
 * cada um e, no painel lateral, o único "Oferta ativa" (#78). Oferta divulgada por campanha em andamento fica em leitura (só ativar/
 * desativar), como no servidor (409 OFFER_LOCKED). Sair com alterações não salvas abre o aviso.
 */
export function OfferForm({ offer }: { offer: OfferDto | null }) {
    const { ref: formRef, focusError } = useErrorFocus()
    const state = useOfferForm(offer, focusError)
    const { form, canEdit, locked, readOnly, products, setActive, situacao, itens, busy, submit, slug, router } = state
    const [deleting, setDeleting] = useState(false)

    return (
        <FormProvider {...form}>
            <form ref={formRef} onSubmit={submit} className="flex flex-col gap-6" noValidate>
                <CatalogPageHeader
                    backPath={OFFERS_PATH}
                    backLabel="Ofertas"
                    title={offer ? `${offer.codigo} · ${offer.nome}` : "Nova oferta"}
                    description={
                        offer
                            ? "Período, filiais e o desconto de cada produto. O preço final acompanha o preço do produto."
                            : "Defina a vigência, as filiais e os produtos com os descontos. O código é gerado ao salvar."
                    }
                    badge={offer && <OfferSituationPill situacao={offer.situacao} />}
                    actions={
                        offer &&
                        canEdit && (
                            <>
                                <Button appearance="danger-subtle" iconBefore="trash-2" onClick={() => setDeleting(true)}>
                                    Excluir
                                </Button>
                            </>
                        )
                    }
                />

                <AnimatePresence initial={false}>
                    {!canEdit && (
                        <motion.p key="readonly" {...notice} role="status" className="flex items-start gap-2 overflow-hidden rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
                            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Você não tem permissão para editar ofertas. Os dados aparecem somente para leitura.
                        </motion.p>
                    )}
                    {canEdit && locked && (
                        <motion.p
                            key="locked"
                            {...notice}
                            role="status"
                            className="flex items-start gap-2 overflow-hidden rounded-md border border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning p-3 text-sm text-warning"
                        >
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                            Esta oferta está sendo divulgada por campanha em andamento: produtos, preços e vigência não podem mudar. Você ainda pode desativá-la ou criar outra oferta.
                        </motion.p>
                    )}
                </AnimatePresence>

                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
                    <div className="flex min-w-0 flex-col gap-6">
                        <section className="rounded-md border bg-card p-6 shadow-sm">
                            <h2 className="mb-4 text-base font-semibold">Dados da oferta</h2>
                            <OfferHeaderFields disabled={readOnly || busy} showActive={false} />
                        </section>
                        <OfferItemsEditor
                            products={products}
                            onProductAdded={state.addProduct}
                            disabled={readOnly || busy}
                        />
                    </div>
                    <aside className="flex flex-col gap-6 lg:sticky lg:top-6">
                        <OfferActiveToggle offer={offer} locked={locked} canEdit={canEdit} disabled={readOnly || busy} endedAt={state.endedAt} setActive={setActive} />
                        <OfferSummaryPanel situacao={situacao} produtos={itens?.length ?? 0} campanhas={offer?.campanhasVinculadas ?? []} />
                    </aside>
                </div>

                <FormFooter>
                    <Button onClick={state.cancel} disabled={busy}>
                        {readOnly ? "Fechar" : "Cancelar"}
                    </Button>
                    {!readOnly && (
                        <Button type="submit" appearance="primary" iconBefore="save" isLoading={busy} disabled={!busy && Boolean(offer) && !form.formState.isDirty} className="min-w-28">
                            {offer ? "Salvar" : "Criar oferta"}
                        </Button>
                    )}
                </FormFooter>
            </form>
            {offer && <OfferDeleteDialog offer={deleting ? offer : null} onOpenChange={(open) => !open && setDeleting(false)} onDeleted={() => router.replace(`/${slug}${OFFERS_PATH}`)} />}
            <UnsavedChangesDialog {...state.leaveDialog} saveLabel="Salvar e continuar" />
        </FormProvider>
    )
}
