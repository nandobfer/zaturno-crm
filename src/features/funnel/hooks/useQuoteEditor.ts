"use client"

import { useEffect, useMemo, useState } from "react"
import { useFieldArray, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { quoteCreateSchema, type QuoteCreateInput } from "../schemas"
import type { QuoteCatalogItemDto, QuoteDto } from "../types"
import { useSaveQuote } from "./useQuotes"

/** Dados de exibição de uma linha (congelados no servidor; aqui só para a tela). */
export interface QuoteLineInfo {
    descricao: string
    unidade: string
    imagemUrl: string | null
    ofertaNome: string | null
    precoTabela: number | null
    /** Preço de entrada = piso do preço negociado. */
    piso: number
}

const round2 = (value: number) => Math.round(value * 100) / 100
const lineKey = (item: { id?: string; productId?: string }) => item.productId ?? item.id ?? ""

/**
 * Estado do editor de cotação (RN-003 a RN-007): itens de todo o catálogo, vários por cotação,
 * quantidade e preço negociado (nunca abaixo do piso). Total e economia exibidos são os mesmos que
 * o servidor recalcula. Mesmo schema Zod da API.
 */
export function useQuoteEditor({ leadId, quote, open }: { leadId: string; quote: QuoteDto | null; open: boolean }) {
    const save = useSaveQuote(leadId)
    const [info, setInfo] = useState<Record<string, QuoteLineInfo>>({})
    /** Filial da venda escolhida; `undefined` = a da cotação ou a padrão (a do cliente). */
    const [filialVendaId, setFilialVendaId] = useState<string | undefined>(undefined)
    const form = useForm<QuoteCreateInput>({ resolver: zodResolver(quoteCreateSchema), defaultValues: { itens: [] }, mode: "onChange" })
    const { fields, append, remove } = useFieldArray({ control: form.control, name: "itens" })
    const itens = form.watch("itens")

    useEffect(() => {
        if (!open) return
        setFilialVendaId(quote?.filialVenda?.id)
        const lines = quote?.itens ?? []
        setInfo(
            Object.fromEntries(
                lines.map((item) => [
                    item.productId ?? item.id,
                    { descricao: item.descricao, unidade: item.unidade, imagemUrl: null, ofertaNome: item.ofertaNome, precoTabela: item.precoTabela, piso: item.pisoPreco },
                ]),
            ),
        )
        form.reset({ itens: lines.map((item) => ({ id: item.id, ...(item.productId ? { productId: item.productId } : {}), quantidade: item.quantidade, precoUnitario: item.precoUnitario })) })
    }, [open, quote, form])

    const selected = useMemo(() => new Set(itens.map((item) => item.productId).filter((id): id is string => Boolean(id))), [itens])

    const add = (product: QuoteCatalogItemDto) => {
        if (selected.has(product.productId)) return
        setInfo((current) => ({
            ...current,
            [product.productId]: {
                descricao: `${product.sku} · ${product.nome}`,
                unidade: product.unidade,
                imagemUrl: product.imagemUrl,
                ofertaNome: product.oferta?.nome ?? null,
                precoTabela: product.precoTabela,
                piso: product.preco,
            },
        }))
        append({ productId: product.productId, quantidade: 1, precoUnitario: product.preco }, { shouldFocus: false })
    }

    const lines = itens.map((item) => {
        const line = info[lineKey(item)]
        const quantidade = Number(item.quantidade) || 0
        const preco = Number(item.precoUnitario ?? line?.piso ?? 0)
        return { info: line, quantidade, preco, subtotal: round2(preco * quantidade), abaixoDoPiso: line ? preco + 1e-9 < line.piso : false }
    })
    const total = round2(lines.reduce((sum, line) => sum + line.subtotal, 0))
    const economia = round2(lines.reduce((sum, line) => (line.info?.precoTabela == null ? sum : sum + Math.max(0, line.info.precoTabela - line.preco) * line.quantidade), 0))
    const invalid = lines.some((line) => line.abaixoDoPiso || line.quantidade <= 0)

    /** Trocar a filial da venda: o servidor recalcula todos os itens pela UF dela ao salvar (D-P6). */
    const changeBranch = (branch: { id: string }) => setFilialVendaId(branch.id)

    const submit = (onSaved: (saved: QuoteDto) => void) =>
        form.handleSubmit(async (data) => {
            const input = filialVendaId ? { ...data, filialVendaId } : data
            const saved = await save.mutateAsync({ quoteId: quote?.id, input }).catch(() => null)
            if (saved) onSaved(saved)
        })

    return { form, fields, remove, add, selected, lines, total, economia, invalid, dirty: form.formState.isDirty, save, submit, filialVendaId, changeBranch }
}
