"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { useRouter } from "next/navigation"
import { useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { PRODUCT_SCREEN_TABS, PRODUCTS_PATH } from "../constants"
import type { ProductData } from "../schemas"
import type { ProductDto } from "../types"
import { productFormResolver, toProductForm, type ProductFormContext, type ProductFormValues } from "../components/form/product-form-resolver"
import { useProductImage, useSaveProduct } from "./useProducts"

export type ProductTab = (typeof PRODUCT_SCREEN_TABS)[number]["id"]

/** Caminho do produto ou de uma aba dele (`/{empresa}/produtos/{id}/estoque`, ZC-27). */
export const productPath = (slug: string, id: string, tab?: ProductTab) => `/${slug}${PRODUCTS_PATH}/${id}${tab ? `/${tab}` : ""}`

/** Campos que o servidor pode apontar ao salvar (ex.: SKU duplicado). */
const SERVER_FIELDS = ["sku", "nome", "categoria", "unidade", "preco", "descricao", "campos"] as const

interface UseProductFormOptions {
    product: ProductDto | null
    defs: CustomFieldDto[]
    /** Abas do produto salvo que a pessoa vê (`null` enquanto carregam; produto novo só tem a Geral). */
    visibleTabs: readonly ProductTab[] | null
    /** Foco no primeiro campo com erro (`useErrorFocus` da página). */
    focusError?: () => void
}

/**
 * Estado da página do produto: formulário (mesmo resolver da API), aba (no caminho do produto salvo, ZC-27), imagem pendente do
 * cadastro e proteção de alterações não salvas ("Salvar e continuar"/"Descartar"/"Continuar
 * editando" ao trocar de aba ou sair da tela). A imagem escolhida no cadastro conta como alteração.
 */
export function useProductForm({ product, defs, visibleTabs, focusError = () => {} }: UseProductFormOptions) {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can } = usePermissions()
    const readOnly = !can("products.edit")
    const route = useTabRoute<ProductTab>(product ? productPath(slug, product.id) : "", product ? visibleTabs : null, { legacyParam: "aba" })
    const tab: ProductTab = (product && route.active) || "geral"
    const [pendingImage, setPendingImage] = useState<File | null>(null)
    const form = useForm<ProductFormValues, ProductFormContext, ProductData>({
        resolver: productFormResolver,
        context: { campos: defs },
        defaultValues: toProductForm(product, defs),
        mode: "onChange",
    })
    const save = useSaveProduct(product?.id ?? null)
    const image = useProductImage()
    const ativo = useWatch({ control: form.control, name: "ativo" })
    const busy = save.isPending || form.formState.isSubmitting
    const dirty = form.formState.isDirty || Boolean(pendingImage)

    // Ligar/desligar "Produto ativo" revalida o preço na hora (ativo exige preço; R$ 0,00 = grátis).
    const lastAtivo = useRef(ativo)
    useEffect(() => {
        if (lastAtivo.current === ativo) return
        lastAtivo.current = ativo
        void form.trigger("preco")
    }, [ativo, form])

    const changeTab = (next: ProductTab) => {
        if (product) route.go(next)
    }

    /** Leva à aba Geral (onde ficam os campos) e ao primeiro campo com erro. */
    const showErrors = () => {
        if (tab !== "geral") changeTab("geral")
        focusError()
    }

    /** Salva; `stay` não leva ao produto recém-criado (o aviso segue para onde a pessoa pediu). */
    const persist = async ({ thenOffers = false, stay = false }: { thenOffers?: boolean; stay?: boolean } = {}): Promise<boolean> => {
        let ok = false
        await form.handleSubmit(async (data) => {
            // Erro de campo do servidor (ex.: SKU duplicado) aparece abaixo do campo, com o foco nele.
            const saved = await save.mutateAsync(data).catch((error: unknown) => {
                if (applyServerFieldErrors(form.setError, error, SERVER_FIELDS)) showErrors()
                return null
            })
            if (!saved) return
            form.reset(toProductForm(saved, defs))
            ok = true
            if (product) {
                toast.success("Produto atualizado")
                return
            }
            // Cadastro: a imagem escolhida vai depois do produto existir.
            if (pendingImage) await image.mutateAsync({ id: saved.id, file: pendingImage }).catch(() => null)
            setPendingImage(null)
            toast.success(`Produto ${saved.sku} cadastrado`)
            if (!stay) leave.settle(() => router.replace(productPath(slug, saved.id, thenOffers ? "ofertas" : "geral")))
        }, showErrors)()
        return ok
    }

    const discard = useCallback(() => {
        form.reset(toProductForm(product, defs))
        setPendingImage(null)
    }, [defs, form, product])

    const leave = useUnsavedChangesGuard({ dirty, enabled: !readOnly, onDiscard: discard, onSave: () => persist({ stay: true }) })

    return {
        form,
        readOnly,
        tab,
        requestTab: (next: ProductTab) => leave.guard(() => changeTab(next)),
        pendingImage,
        setPendingImage,
        image,
        busy,
        submit: (thenOffers: boolean) => void persist({ thenOffers }),
        cancel: () => leave.guard(() => router.push(`/${slug}${PRODUCTS_PATH}`)),
        leaveDialog: leave.dialog,
        canCreateOffers: can("offers.edit"),
        slug,
        router,
    }
}
