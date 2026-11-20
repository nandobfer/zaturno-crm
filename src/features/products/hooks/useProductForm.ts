"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { PRODUCTS_PATH } from "../constants"
import type { ProductData } from "../schemas"
import type { ProductDto } from "../types"
import { productFormResolver, toProductForm, type ProductFormContext } from "../components/form/product-form-resolver"
import { useProductImage, useSaveProduct } from "./useProducts"

export type ProductTab = "geral" | "precos" | "ofertas" | "estoque"

const TAB_QUERY: Record<ProductTab, string> = { geral: "", precos: "?aba=precos", ofertas: "?aba=ofertas", estoque: "?aba=estoque" }

/** Campos que o servidor pode apontar ao salvar (ex.: SKU duplicado). */
const SERVER_FIELDS = ["sku", "nome", "categoria", "unidade", "preco", "descricao", "campos"] as const

interface UseProductFormOptions {
    product: ProductDto | null
    defs: CustomFieldDto[]
    initialTab: ProductTab
    /** Foco no primeiro campo com erro (`useErrorFocus` da página). */
    focusError?: () => void
}

/**
 * Estado da página do produto: formulário (mesmo resolver da API), aba, imagem pendente do
 * cadastro e proteção de alterações não salvas ("Salvar e continuar"/"Descartar"/"Continuar
 * editando" ao trocar de aba ou sair da tela). A imagem escolhida no cadastro conta como alteração.
 */
export function useProductForm({ product, defs, initialTab, focusError = () => {} }: UseProductFormOptions) {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can } = usePermissions()
    const readOnly = !can("products.edit")
    const [tab, setTab] = useState<ProductTab>(product ? initialTab : "geral")
    const [pendingImage, setPendingImage] = useState<File | null>(null)
    const form = useForm<ProductData, ProductFormContext, ProductData>({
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

    // Ligar/desligar "Produto ativo" revalida o preço na hora (ativo exige preço > 0, #54).
    const lastAtivo = useRef(ativo)
    useEffect(() => {
        if (lastAtivo.current === ativo) return
        lastAtivo.current = ativo
        void form.trigger("preco")
    }, [ativo, form])

    const changeTab = (next: ProductTab) => {
        setTab(next)
        if (product) window.history.replaceState(null, "", `/${slug}${PRODUCTS_PATH}/${product.id}${TAB_QUERY[next]}`)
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
            if (!stay) router.replace(`/${slug}${PRODUCTS_PATH}/${saved.id}${thenOffers ? "?aba=ofertas" : ""}`)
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
