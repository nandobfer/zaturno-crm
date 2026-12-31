"use client"

import { useFormContext, useWatch } from "react-hook-form"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Alert } from "@/components/zaturno/alert"
import { Select } from "@/components/zaturno/select"
import { CONSENT_PURPOSES, CONSENT_PURPOSE_LABELS } from "../../constants"
import type { MetaFormConfigInput } from "../../meta-lead-ads/schemas"
import type { MetaFormDetailDto } from "../../meta-lead-ads/types"

const NONE = "nenhum"

export function MetaFormMapping({ detail }: { detail: MetaFormDetailDto }) {
    const { control, setValue, formState } = useFormContext<MetaFormConfigInput>()
    const [campos, autorizacoes] = useWatch({ control, name: ["campos", "autorizacoes"] })
    const options = { shouldDirty: true, shouldValidate: true }
    const map = (pergunta: string, destino: string) => setValue("campos", [...campos.filter((item) => item.pergunta !== pergunta), ...(destino === NONE ? [] : [{ pergunta, destino }])], options)
    const relate = (aviso: string, finalidade: string) => {
        const purpose = CONSENT_PURPOSES.find((item) => item === finalidade)
        setValue("autorizacoes", [...autorizacoes.filter((item) => item.aviso !== aviso), ...(purpose ? [{ aviso, finalidade: purpose }] : [])], options)
    }
    const error = formState.errors.campos?.message ?? formState.errors.campos?.root?.message
    const boxError = formState.errors.autorizacoes?.message ?? formState.errors.autorizacoes?.root?.message
    return (
        <>
            <section className="space-y-3" aria-labelledby="meta-perguntas">
                <h3 id="meta-perguntas" className="text-sm font-semibold">
                    Perguntas
                </h3>
                <div className={FORM_GRID}>
                    {detail.perguntas.map((question) => {
                        const current = campos.find((item) => item.pergunta === question.chave)?.destino ?? NONE
                        // Cada campo do CRM recebe uma pergunta só: o que outra já usa sai da lista.
                        const free = detail.destinos.filter((target) => target.id === current || !campos.some((item) => item.destino === target.id))
                        return <Select key={question.chave} label={question.rotulo} options={[{ value: NONE, label: "Não usar" }, ...free.map((target) => ({ value: target.id, label: target.label }))]} value={current} onValueChange={(value) => map(question.chave, value)} />
                    })}
                </div>
                {error && (
                    <Alert appearance="danger" isAnnounced>
                        {error}
                    </Alert>
                )}
            </section>
            <section className="space-y-3" aria-labelledby="meta-autorizacoes">
                <h3 id="meta-autorizacoes" className="text-sm font-semibold">
                    Autorização publicitária
                </h3>
                <p className="text-xs text-muted-foreground">Enviar o formulário não autoriza o uso publicitário dos dados. Só vale a caixa que a pessoa marca, com o mesmo texto cadastrado em Marketing › Geral.</p>
                {detail.avisos.length === 0 ? (
                    <Alert appearance="information">Este formulário não tem caixa de autorização. As oportunidades entram normalmente, com a origem publicitária restrita.</Alert>
                ) : (
                    detail.avisos.map((box) => (
                        <div key={box.chave} className="space-y-2 rounded-lg border p-3">
                            <p className="text-xs wrap-anywhere">{box.texto}</p>
                            <Select
                                label="O que esta caixa comprova"
                                options={[{ value: NONE, label: "Nenhuma autorização publicitária" }, ...CONSENT_PURPOSES.map((value) => ({ value, label: CONSENT_PURPOSE_LABELS[value] }))]}
                                value={autorizacoes.find((item) => item.aviso === box.chave)?.finalidade ?? NONE}
                                disabled={box.premarcada}
                                helperText={box.premarcada ? "A caixa já vem marcada na Meta e por isso não comprova autorização." : undefined}
                                onValueChange={(value) => relate(box.chave, value)}
                            />
                        </div>
                    ))
                )}
                {boxError && (
                    <Alert appearance="danger" isAnnounced>
                        {boxError}
                    </Alert>
                )}
            </section>
        </>
    )
}
