"use client"

import { useEffect, useRef, useState } from "react"
import { useForm, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { fadeUp } from "@/components/motion/presets"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { BATCH_CREATE_LIMIT, batchCreateSchema, type BatchCreateInput } from "../../schemas"
import type { BatchResultDto, BatchReviewDto } from "../../services/batch-create-service"
import { useCreateBatch, useReviewBatch } from "../../hooks/useBatchCreate"
import { countByStatus, removeLine, removeReviewLine } from "../../utils/batch-create-parser"
import { BatchAccessStep } from "./BatchAccessStep"
import { BatchListStep } from "./BatchListStep"
import { BatchResultPanel } from "./BatchResultPanel"
import { BatchReviewTable } from "./BatchReviewTable"

// ZC-82: convite por e-mail por padrão; sem convite disponível, o campo do acesso cai em senha temporária.
const EMPTY: BatchCreateInput = { texto: "", cargos: [], empresas: [], acesso: "convite" }

/**
 * Cadastro em lote (#246, criação direta #297): acessos → lista → revisão no servidor → cadastrar →
 * resultado. Qualquer mudança nos acessos ou na lista descarta a revisão: cadastrar com a revisão de outra
 * lista seria gravar o que ninguém conferiu (e o servidor classifica de novo no envio).
 */
export function BatchCreateView() {
    const form = useForm<BatchCreateInput>({ resolver: zodResolver(batchCreateSchema) as unknown as Resolver<BatchCreateInput>, defaultValues: EMPTY, mode: "onChange" })
    const review = useReviewBatch()
    const create = useCreateBatch()
    const [revisao, setRevisao] = useState<BatchReviewDto | null>(null)
    const [resultado, setResultado] = useState<{ result: BatchResultDto; input: BatchCreateInput } | null>(null)
    const [confirming, setConfirming] = useState(false)

    // Texto gravado pelo "×" da revisão: essa mudança não descarta a revisão (ela é atualizada no lugar).
    const textoDaRemocao = useRef<string | null>(null)

    useEffect(
        () =>
            form.subscribe({
                formState: { values: true },
                callback: ({ values, name }) => {
                    if (name === "texto" && values.texto === textoDaRemocao.current) return
                    setRevisao(null)
                },
            }),
        [form],
    )

    const revisar = form.handleSubmit(async (data) => {
        const result = await review.mutateAsync(data).catch(() => null)
        if (result) setRevisao(result)
    })

    /**
     * O "×" tira a linha da tabela na hora (com a animação de saída) e revisa de novo por baixo, sem
     * fechar o cartão: a nova revisão corrige o que depende da lista inteira (ex.: o repetido que
     * vira válido quando a primeira ocorrência sai).
     */
    const removerLinha = (linha: number) => {
        const texto = removeLine(form.getValues("texto"), linha)
        textoDaRemocao.current = texto
        form.setValue("texto", texto, { shouldValidate: true, shouldDirty: true })
        if (!texto.trim()) {
            setRevisao(null)
            return
        }
        setRevisao((atual) => {
            if (!atual) return atual
            const linhas = removeReviewLine(atual.linhas, linha)
            return { ...atual, linhas, contagem: countByStatus(linhas) }
        })
        void revisar()
    }

    const aGravar = revisao ? revisao.contagem.cadastrar : 0

    const cadastrar = async () => {
        const input = form.getValues()
        const result = await create.mutateAsync(input).catch(() => null)
        setConfirming(false)
        if (result) setResultado({ result, input })
    }

    const recomecar = () => {
        form.setValue("texto", "")
        setResultado(null)
    }

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Cadastrar várias pessoas"
                description={`Os mesmos perfis e empresas para uma lista de pessoas, até ${BATCH_CREATE_LIMIT} por envio, revisadas antes de gravar.`}
                trail={{ label: PAGE_TITLES.users, href: "/administracao/usuarios" }}
            />
            <AnimatePresence mode="wait">
                {resultado ? (
                    <motion.div key="resultado" {...tabMotionProps}>
                        <BatchResultPanel result={resultado.result} input={resultado.input} onRestart={recomecar} />
                    </motion.div>
                ) : (
                    <motion.div key="formulario" {...tabMotionProps}>
                        <form onSubmit={revisar} noValidate className="flex flex-col gap-6">
                            <BatchAccessStep form={form} />
                            <BatchListStep form={form} isReviewing={review.isPending} />
                            <AnimatePresence>
                                {revisao && (
                                    <motion.div key="revisao" variants={fadeUp} initial="hidden" animate="visible" exit="hidden">
                                        <BatchReviewTable
                                            review={revisao}
                                            toSave={aGravar}
                                            busy={review.isPending || create.isPending}
                                            onRemove={removerLinha}
                                            onCreate={() => setConfirming(true)}
                                        />
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </form>
                    </motion.div>
                )}
            </AnimatePresence>
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                appearance="primary"
                title={`Cadastrar ${aGravar} pessoa(s)?`}
                description={
                    form.getValues("acesso") === "convite"
                        ? "Todos ficam com os perfis e empresas escolhidos e recebem por e-mail o convite para definir a própria senha."
                        : "Todos ficam com os perfis e empresas escolhidos. As senhas temporárias aparecem uma única vez no resultado."
                }
                confirmLabel={`Cadastrar ${aGravar}`}
                onConfirm={cadastrar}
            />
        </div>
    )
}
