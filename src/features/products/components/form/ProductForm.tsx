"use client"

import { useState } from "react"
import { FormProvider, useWatch } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { Lock } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Tabs } from "@/components/zaturno/tabs"
import { FormFooter } from "@/components/crm/form-footer"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { StatusPill } from "@/features/cadastros/components/StatusPill"
import { PRODUCTS_PATH } from "../../constants"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import type { ProductDto } from "../../types"
import { useProductForm, type ProductTab } from "../../hooks/useProductForm"
import { CatalogPageHeader } from "../CatalogPageHeader"
import { ProductDeleteDialog } from "../ProductDeleteDialog"
import { ProductOffersTab } from "../offers/ProductOffersTab"
import { ProductPricesTab } from "../prices/ProductPricesTab"
import { ProductOriginTag } from "../ProductOriginTag"
import { ProductCustomFieldsSection } from "./ProductCustomFieldsSection"
import { ProductGeneralFields } from "./ProductGeneralFields"
import { ProductImageField } from "./ProductImageField"
import { ProductSummaryCard } from "./ProductSummaryCard"
import { useErrorFocus } from "@/hooks/useErrorFocus"
import { useStockAccess } from "@/features/stock/hooks/useStock"
import { ProductStockTab } from "@/features/stock/components/ProductStockTab"

export type { ProductTab }

interface ProductFormProps {
    product: ProductDto | null
    /** Campos personalizados ativos do produto. */
    defs: CustomFieldDto[]
}

/**
 * Página do produto (padrão do cadastro de usuário/perfil): abas Geral | Preços | Ofertas com
 * `tabMotionProps`. Geral = dados, campos da empresa, imagem e resumo ao lado; Preços = preço por UF
 * e condição com vigência; Ofertas = as ofertas que contêm o produto; Estoque (com fonte de estoque e
 * `stock.view`) = o produto em todas as filiais. Preços e Ofertas liberam
 * depois do primeiro salvamento. Sair ou trocar de aba com alterações não salvas abre o aviso.
 */
export function ProductForm({ product, defs }: ProductFormProps) {
    const { ref: rootRef, focusError } = useErrorFocus<HTMLDivElement>()
    // Aba Estoque (issue #116): só com `stock.view` e a empresa com fonte de estoque.
    const stock = useStockAccess()
    const showStock = Boolean(product) && stock.enabled
    // Cada aba no caminho do produto (ZC-27); sem a aba Estoque, `/estoque` cai na Geral.
    const visibleTabs: ProductTab[] | null = stock.isLoading ? null : ["geral", "precos", "ofertas", ...(showStock ? (["estoque"] as const) : [])]
    const state = useProductForm({ product, defs, visibleTabs, focusError })
    const { form, readOnly, busy, image, pendingImage, setPendingImage, slug, router } = state
    const tab = state.tab
    const [deleting, setDeleting] = useState(false)
    const [nome, sku, preco, unidade, ativo] = useWatch({
        control: form.control,
        name: ["nome", "sku", "preco", "unidade", "ativo"],
    })
    const submit = state.submit
    // Todos os campos do formulário ficam na Geral: qualquer erro marca o ponto vermelho nela (como no cadastro de cliente).
    const hasErrors = Object.keys(form.formState.errors).length > 0

    return (
        <FormProvider {...form}>
            <div ref={rootRef} className="flex flex-col gap-6">
                <CatalogPageHeader
                    backPath={PRODUCTS_PATH}
                    backLabel="Produtos"
                    title={product ? product.nome : "Novo produto"}
                    description={
                        product
                            ? `SKU ${product.sku} · ${product.ofertas} ${product.ofertas === 1 ? "oferta" : "ofertas"}`
                            : "Cadastre os dados do produto. Depois de salvar, crie ou inclua o produto em ofertas."
                    }
                    badge={
                        product && (
                            <span className="flex items-center gap-2">
                                <StatusPill active={ativo} />
                                <ProductOriginTag origem={product.origem} />
                            </span>
                        )
                    }
                    actions={
                        product &&
                        !readOnly && (
                            <Button appearance="danger-subtle" iconBefore="trash-2" onClick={() => setDeleting(true)}>
                                Excluir
                            </Button>
                        )
                    }
                />

                <AnimatePresence initial={false}>
                    {readOnly && (
                        <motion.p
                            key="readonly"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            role="status"
                            className="flex items-start gap-2 overflow-hidden rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground"
                        >
                            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Você não tem permissão para editar produtos. Os dados aparecem somente para leitura.
                        </motion.p>
                    )}
                </AnimatePresence>

                {/* Ativação manual: trocar de aba com alterações não salvas passa pelo aviso de descarte. */}
                <Tabs
                    label="Seções do produto"
                    items={[
                        { value: "geral", label: "Geral", hasError: hasErrors },
                        { value: "precos", label: "Preços", disabled: !product, title: product ? undefined : "Salve o produto para cadastrar preços por UF" },
                        { value: "ofertas", label: "Ofertas", disabled: !product, title: product ? undefined : "Salve o produto para cadastrar ofertas", count: product && product.ofertas > 0 ? product.ofertas : undefined },
                        ...(showStock ? [{ value: "estoque", label: "Estoque" }] : []),
                    ]}
                    value={tab}
                    onValueChange={(value) => state.requestTab(value as ProductTab)}
                    activationMode="manual"
                    fullWidth
                    className="gap-6"
                >

                    <AnimatePresence mode="wait" initial={false}>
                        {tab === "geral" ? (
                            <motion.div key="geral" {...tabMotionProps} className="flex flex-col gap-6">
                                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
                                    <div className="flex min-w-0 flex-col gap-6">
                                        <Card className="min-w-0">
                                            <ProductGeneralFields disabled={readOnly || busy} />
                                        </Card>
                                        <ProductCustomFieldsSection defs={defs} disabled={readOnly || busy} />
                                    </div>
                                    <aside className="lg:sticky lg:top-6">
                                        <ProductSummaryCard
                                            nome={nome}
                                            sku={sku}
                                            preco={preco}
                                            unidade={unidade}
                                            product={product}
                                            image={
                                                <ProductImageField
                                                    imageUrl={product?.imagemUrl ?? null}
                                                    pendingFile={pendingImage}
                                                    onSelect={(file) => (product ? image.mutate({ id: product.id, file }) : setPendingImage(file))}
                                                    onRemove={() => (product ? image.mutate({ id: product.id, file: null }) : setPendingImage(null))}
                                                    uploading={image.isPending}
                                                    disabled={readOnly}
                                                />
                                            }
                                        />
                                    </aside>
                                </div>
                                <FormFooter>
                                    <Button onClick={state.cancel} disabled={busy}>
                                        {readOnly ? "Fechar" : "Cancelar"}
                                    </Button>
                                    {!readOnly && !product && state.canCreateOffers && (
                                        <Button onClick={() => submit(true)} disabled={busy}>
                                            Salvar e cadastrar ofertas
                                        </Button>
                                    )}
                                    {!readOnly && (
                                        <Button appearance="primary" iconBefore="save" onClick={() => submit(false)} isLoading={busy} disabled={!busy && Boolean(product) && !form.formState.isDirty} className="min-w-28">
                                            Salvar
                                        </Button>
                                    )}
                                </FormFooter>
                            </motion.div>
                        ) : tab === "precos" ? (
                            product && (
                                <motion.div key="precos" {...tabMotionProps}>
                                    <ProductPricesTab product={product} readOnly={readOnly} />
                                </motion.div>
                            )
                        ) : tab === "estoque" ? (
                            product &&
                            showStock && (
                                <motion.div key="estoque" {...tabMotionProps}>
                                    <ProductStockTab productId={product.id} />
                                </motion.div>
                            )
                        ) : (
                            product && (
                                <motion.div key="ofertas" {...tabMotionProps}>
                                    <ProductOffersTab product={product} />
                                </motion.div>
                            )
                        )}
                    </AnimatePresence>
                </Tabs>
            </div>
            {product && <ProductDeleteDialog product={deleting ? product : null} onOpenChange={(open) => !open && setDeleting(false)} onDeleted={() => router.replace(`/${slug}${PRODUCTS_PATH}`)} />}
            <UnsavedChangesDialog {...state.leaveDialog} saveLabel="Salvar e continuar" />
        </FormProvider>
    )
}
