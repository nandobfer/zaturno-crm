"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Field } from "@/components/crm/field"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { apiErrorDetails, apiErrorMessage } from "@/lib/api"
import { OTHER_REASON_ID, VISIT_RESULT_LABELS, VISIT_RESULTS, type VisitResult } from "../constants"
import { NO_SALE_REASON_MESSAGE, OTHER_REASON_MESSAGE } from "../schemas"
import { useCheckOut, type CheckOutResult } from "../hooks/useVisitActions"
import { useVisitConfig, useVisitProposals } from "../hooks/useVisits"
import { visitAnswersSchema } from "../utils/visit-form"
import { answersForValidation, VisitFormFields, type VisitFormAnswers } from "./VisitFormFields"
import { VisitPhotosField } from "./VisitPhotosField"

export interface CheckOutTarget {
    id: string
    clientId: string
    clientNome: string
    /** Check-in ainda no aparelho: não dá para listar as propostas. */
    pendente?: boolean
    nivel?: string | null
}

const RESULT_OPTIONS = VISIT_RESULTS.map((value) => ({ value, label: VISIT_RESULT_LABELS[value] }))
const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/** Check-out (issue #51): resultado (obrigatório), motivo de "Sem venda", proposta, formulário da empresa e fotos. */
export function CheckOutForm({ target, onCancel, onDone }: { target: CheckOutTarget; onCancel: () => void; onDone: (result: CheckOutResult) => void }) {
    const config = useVisitConfig()
    const checkOut = useCheckOut()
    const [resultado, setResultado] = useState<VisitResult | "">("")
    const [motivo, setMotivo] = useState({ id: "", texto: "" })
    const [proposalId, setProposalId] = useState<string>("")
    const [answers, setAnswers] = useState<VisitFormAnswers>({ values: {}, photos: {} })
    const [photos, setPhotos] = useState<Blob[]>([])
    const [errors, setErrors] = useState<Record<string, string | undefined>>({})
    const proposals = useVisitProposals(target.id, resultado === "proposta" && !target.pendente)
    const fields = config.data?.formulario ?? []

    const validate = (): boolean => {
        const next: Record<string, string | undefined> = {}
        if (!resultado) next.resultado = "Escolha o resultado"
        if (resultado === "sem_venda") {
            if (!motivo.id) next["motivo.id"] = NO_SALE_REASON_MESSAGE
            else if (motivo.id === OTHER_REASON_ID && !motivo.texto.trim()) next["motivo.texto"] = OTHER_REASON_MESSAGE
        }
        const parsed = visitAnswersSchema(fields).safeParse(answersForValidation(fields, answers))
        if (!parsed.success) for (const issue of parsed.error.issues) next[`respostas.${String(issue.path[0])}`] ??= issue.message
        setErrors(next)
        return Object.keys(next).length === 0
    }

    const submit = async () => {
        if (!validate() || !resultado) return
        const values = answersForValidation(fields, answers)
        const respostas = Object.fromEntries(fields.filter((field) => field.tipo !== "fotos").map((field) => [field.id, values[field.id] ?? null]))
        const formPhotos = fields.filter((field) => field.tipo === "fotos").flatMap((field) => (answers.photos[field.id] ?? []).map((blob) => ({ field: `respostas.${field.id}`, blob })))
        try {
            const result = await checkOut.mutateAsync({
                visit: target,
                resultado,
                motivo: resultado === "sem_venda" ? { id: motivo.id, texto: motivo.texto.trim() || undefined } : null,
                proposalId: proposalId || null,
                respostas,
                photos: [...photos.map((blob) => ({ field: "fotos", blob })), ...formPhotos],
                nivel: target.nivel,
            })
            onDone(result)
        } catch (error) {
            const fieldErrors = apiErrorDetails<{ fieldErrors?: Array<{ field: string; reason: string }> }>(error)?.fieldErrors
            if (fieldErrors?.length) setErrors(Object.fromEntries(fieldErrors.map((item) => [item.field, item.reason])))
            else toast.error(apiErrorMessage(error, "Não foi possível fazer o check-out. Tente de novo."))
        }
    }

    if (config.isLoading) return <Skeleton className="h-40 w-full" aria-label="Carregando o formulário da visita" />

    const answerErrors = Object.fromEntries(Object.entries(errors).flatMap(([key, value]) => (key.startsWith("respostas.") ? [[key.slice("respostas.".length), value]] : [])))

    return (
        <div className="space-y-4">
            <Field labelClassName="text-xs font-semibold" id="checkout-resultado" label="Resultado" error={errors.resultado}>
                <OptionTabs id="checkout-resultado" aria-label="Resultado" options={RESULT_OPTIONS} value={resultado as VisitResult} onChange={(value) => setResultado(value)} className="w-full" />
            </Field>
            <AnimatePresence initial={false}>
                {resultado === "sem_venda" && (
                    <motion.div key="motivo" {...reveal} className="space-y-4 overflow-hidden">
                        <Field labelClassName="text-xs font-semibold" id="checkout-motivo" label="Motivo" error={errors["motivo.id"]}>
                            <Select value={motivo.id || undefined} onValueChange={(id) => setMotivo({ ...motivo, id })}>
                                <SelectTrigger id="checkout-motivo" className="h-10 w-full" aria-invalid={Boolean(errors["motivo.id"]) || undefined}>
                                    <SelectValue placeholder="Escolha o motivo" />
                                </SelectTrigger>
                                <SelectContent>
                                    {(config.data?.motivosSemVenda ?? []).map((item) => (
                                        <SelectItem key={item.id} value={item.id}>
                                            {item.nome}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </Field>
                        <AnimatePresence initial={false}>
                            {motivo.id === OTHER_REASON_ID && (
                                <motion.div key="outro" {...reveal} className="overflow-hidden">
                                    <Field labelClassName="text-xs font-semibold" id="checkout-motivo-texto" label="Qual o motivo?" error={errors["motivo.texto"]}>
                                        <Textarea id="checkout-motivo-texto" value={motivo.texto} onChange={(event) => setMotivo({ ...motivo, texto: event.target.value })} maxLength={300} rows={2} />
                                    </Field>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                )}
                {resultado === "proposta" && (
                    <motion.div key="proposta" {...reveal} className="overflow-hidden">
                        <Field labelClassName="text-xs font-semibold" id="checkout-proposta" label="Proposta" error={errors.proposalId} hint={target.pendente || !proposals.data?.length ? "A proposta criada durante a visita é ligada automaticamente." : undefined}>
                            {!target.pendente && (proposals.data?.length ?? 0) > 0 && (
                                <Select value={proposalId || undefined} onValueChange={setProposalId}>
                                    <SelectTrigger id="checkout-proposta" className="h-10 w-full">
                                        <SelectValue placeholder="A mais recente da visita" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {proposals.data!.map((item) => (
                                            <SelectItem key={item.id} value={item.id}>
                                                {item.numero}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                        </Field>
                    </motion.div>
                )}
            </AnimatePresence>
            {fields.length > 0 && <VisitFormFields fields={fields} answers={answers} onChange={setAnswers} errors={answerErrors} />}
            <Field labelClassName="text-xs font-semibold" id="checkout-fotos" label="Fotos (opcional)" error={errors.fotos}>
                <VisitPhotosField id="checkout-fotos" value={photos} onChange={setPhotos} />
            </Field>
            <DialogFooter>
                <Button type="button" variant="outline" onClick={onCancel}>
                    Cancelar
                </Button>
                <Button type="button" onClick={() => void submit()} disabled={checkOut.isPending}>
                    {checkOut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                    Fazer check-out
                </Button>
            </DialogFooter>
        </div>
    )
}
