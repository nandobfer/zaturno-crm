"use client"

import { useCallback, useState, type BaseSyntheticEvent } from "react"
import { useRouter } from "next/navigation"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { addDays } from "date-fns"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { OFFERS_PATH } from "@/features/products/constants"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { brasiliaDay, brasiliaDayEnd, brasiliaDayStart, offerSituation } from "../constants"
import { offerItemErrors, periodFromForm, todayBrasilia } from "../pricing"
import { DEFAULT_OFFER_HEADER, offerInputSchema, type OfferData } from "../schemas"
import type { OfferDto } from "../types"
import type { ItemProductInfo } from "../components/form/OfferItemsEditor"
import { useSaveOffer, useSetOfferActive } from "./useOffers"
import { useOfferUfs } from "./useOfferUfs"
import { useOfferConditions } from "./useOfferConditions"
import { ufLabel } from "../lines"
import { ALL_UFS } from "@/features/products/pricing"
import { endedAtLabel } from "../utils/vigencia"

export function toOfferForm(offer: OfferDto | null): OfferData {
    if (!offer) {
        const today = new Date()
        return {
            ...DEFAULT_OFFER_HEADER,
            vigencia: {
                inicio: brasiliaDay(today),
                fim: brasiliaDay(addDays(today, 30)),
                indeterminada: false,
            },
            itens: [],
        }
    }
    return {
        nome: offer.nome,
        descricao: offer.descricao,
        ativa: offer.ativa,
        vigencia: offer.vigenciaDias,
        filiais: offer.filiais === "todas" ? "todas" : offer.filiais.map((branch) => branch.id),
        itens: offer.itens.map((item) => ({
            productId: item.productId,
            linhas: item.linhas,
        })),
    }
}

const productInfo = (offer: OfferDto | null): Record<string, ItemProductInfo> =>
    Object.fromEntries(
        (offer?.itens ?? []).map((item) => [
            item.productId,
            {
                id: item.productId,
                sku: item.sku,
                nome: item.nome,
                unidade: item.unidade,
                preco: item.precoCheio,
                precosBase: item.precosBase,
                precosCondicoes: item.precosCondicoes,
                ativo: item.produtoAtivo,
                imagemUrl: item.imagemUrl,
            },
        ]),
    )

/**
 * Estado da página da oferta: formulário (mesmo schema da API), produtos exibidos, situação ao
 * vivo, salvamento com a regra de preço final dos itens (#54) e proteção de alterações não salvas.
 * Oferta divulgada por campanha em andamento (ou sem permissão) fica em leitura, sem aviso.
 */
/** `focusError`: foco no primeiro campo com erro (`useErrorFocus` do formulário). */
export function useOfferForm(offer: OfferDto | null, focusError: () => void = () => {}) {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can } = usePermissions()
    const canEdit = can("offers.edit")
    const locked = Boolean(offer?.travada)
    const readOnly = !canEdit || locked
    const [products, setProducts] = useState(() => productInfo(offer))
    const form = useForm<OfferData>({
        resolver: zodResolver(offerInputSchema),
        defaultValues: toOfferForm(offer),
        mode: "onChange",
    })
    const save = useSaveOffer(offer?.id ?? null)
    const setActive = useSetOfferActive()
    const [ativa, vigencia, itens, filiais] = useWatch({
        control: form.control,
        name: ["ativa", "vigencia", "itens", "filiais"],
    })
    const ufs = useOfferUfs(filiais)
    const { rotulos } = useOfferConditions(!readOnly)
    const situacao = vigencia?.inicio
        ? offerSituation({
              ativa,
              vigencia: { inicio: brasiliaDayStart(vigencia.inicio), fim: vigencia.indeterminada || !vigencia.fim ? null : brasiliaDayEnd(vigencia.fim) },
          })
        : ativa
          ? "agendada"
          : "inativa"
    // Vigência do formulário já terminou: o interruptor trava até a vigência mudar (#78).
    const endedAt = vigencia?.fim && !vigencia.indeterminada ? endedAtLabel(brasiliaDayEnd(vigencia.fim)) : null

    /** Salva; `stay` não leva à oferta recém-criada (o aviso segue para onde a pessoa pediu). */
    const persist = async (stay = false): Promise<boolean> => {
        let ok = false
        await form.handleSubmit(async (data) => {
            // Mesma regra do servidor: linha incoerente com a tabela ou preço final R$ 0,00 não salva (#54, #267).
            const itemErrors = ufs ? offerItemErrors(data.itens, products, ufs, periodFromForm(data.vigencia), todayBrasilia(), rotulos) : new Map<number, Array<string | null>>()
            if (itemErrors.size) {
                for (const [index, lineErrors] of itemErrors) {
                    const position = lineErrors.findIndex(Boolean)
                    const line = data.itens[index]!.linhas[position]!
                    const prefix = data.itens[index]!.linhas.length > 1 || line.uf !== ALL_UFS ? `${ufLabel(line.uf)}: ` : ""
                    form.setError(`itens.${index}.linhas`, { type: "custom", message: `${prefix}${lineErrors[position]}` })
                }
                focusError()
                return
            }
            const saved = await save.mutateAsync(data).catch(() => null)
            if (!saved) return
            form.reset(toOfferForm(saved))
            setProducts(productInfo(saved))
            ok = true
            if (!offer && !stay) leave.settle(() => router.replace(`/${slug}${OFFERS_PATH}/${saved.id}`))
        }, focusError)()
        return ok
    }

    const discard = useCallback(() => {
        form.reset(toOfferForm(offer))
        setProducts(productInfo(offer))
    }, [form, offer])

    const leave = useUnsavedChangesGuard({ dirty: form.formState.isDirty, enabled: !readOnly, onDiscard: discard, onSave: () => persist(true) })

    return {
        form,
        canEdit,
        locked,
        readOnly,
        products,
        addProduct: (product: ItemProductInfo) => setProducts((current) => ({ ...current, [product.id]: product })),
        setActive,
        situacao,
        endedAt,
        itens,
        busy: save.isPending,
        submit: (event?: BaseSyntheticEvent) => {
            event?.preventDefault()
            void persist()
        },
        cancel: () => leave.guard(() => router.push(`/${slug}${OFFERS_PATH}`)),
        leaveDialog: leave.dialog,
        slug,
        router,
    }
}
