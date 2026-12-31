"use client"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useFieldArray, Controller, useWatch } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { useStageMutation, useStageOptions } from "../../hooks/useMetaConversionLeads"
import type { ConnectionDto } from "../../conversions/destinations/meta-conversion-leads/types"
import { SUGGESTIONS } from "../../conversions/destinations/meta-conversion-leads/constants"
import { connectionCreateSchema, connectionUpdateSchema, connectionTestSchema, connectionReconnectSchema } from "../../conversions/destinations/meta-conversion-leads/schemas"

const editor = z.union([connectionCreateSchema, connectionUpdateSchema])
type Values = z.infer<typeof editor>
export function ConnectionEditor({ doc, close }: { doc?: ConnectionDto; close: () => void }) {
    const options = useStageOptions(),
        save = useStageMutation()
    const form = useForm<Values>({
        mode: "onChange",
        resolver: zodResolver(editor),
        defaultValues: doc
            ? { nome: doc.nome, datasetId: doc.datasetId, formularios: doc.formularios, etapas: doc.etapas, revisao: doc.revisao }
            : { nome: "", datasetId: "", formularios: [], credencial: "", etapas: [{ eventoId: "", nome: "Lead" }] },
    })
    const stages = useFieldArray({ control: form.control, name: "etapas" })
    const submit = form.handleSubmit((body) => save.mutate({ id: doc?.id, action: doc ? "edit" : "create", body }, { onSuccess: close }))
    const { errors } = form.formState,
        data = options.data
    const fieldUnavailable = useWatch({ control: form.control, name: "formularios" }).some((id) => !data?.formularios.some((f) => f.id === id))
    return (
        <Modal
            open
            onOpenChange={(v) => !v && !save.isPending && close()}
            title={doc ? "Editar destino" : "Novo destino de CRM"}
            description="Salvar inicia a simulação local e exige nova verificação, teste externo e ativação. Escolha os estágios na ordem comercial."
        >
            {options.isError && <ErrorState title="Não foi possível atualizar as opções" description="Tente novamente." onRetry={() => void options.refetch()} />}
            {options.isLoading && <Skeleton shape="rect" height="9rem" />}
            {data && (
                <form noValidate onSubmit={submit} className="space-y-4">
                    <TextField label="Nome do destino" error={errors.nome?.message} {...form.register("nome")} />
                    <TextField label="Identificador do conjunto de dados" error={errors.datasetId?.message} {...form.register("datasetId")} />
                    {!doc && (
                        <TextField
                            type="password"
                            autoComplete="new-password"
                            label="Token exclusivo do CRM"
                            error={form.getFieldState("credencial").error?.message}
                            {...form.register("credencial")}
                        />
                    )}
                    <fieldset className="space-y-2">
                        <legend>Páginas e formulários ativos</legend>
                        {!data.formularios.length && <p>Ative um formulário nesta aba para continuar.</p>}
                        <Controller
                            control={form.control}
                            name="formularios"
                            render={({ field }) => (
                                <>
                                    {data.formularios.map((f) => (
                                        <label key={f.id} className="flex gap-2">
                                            <input
                                                type="checkbox"
                                                checked={field.value.includes(f.id)}
                                                onChange={(e) => field.onChange(e.target.checked ? [...field.value, f.id] : field.value.filter((id) => id !== f.id))}
                                            />
                                            {f.nome}
                                        </label>
                                    ))}
                                    {field.value
                                        .filter((id) => !data.formularios.some((f) => f.id === id))
                                        .map((id) => (
                                            <label key={id}>
                                                <input type="checkbox" checked onChange={() => field.onChange(field.value.filter((value) => value !== id))} /> Formulário
                                                indisponível · desmarque para remover
                                            </label>
                                        ))}
                                </>
                            )}
                        />
                        {errors.formularios?.message}
                    </fieldset>
                    <AnimatePresence initial={false}>
                        {stages.fields.map((stage, i) => (
                            <motion.section key={stage.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="space-y-2 rounded-lg border p-3">
                                <Controller
                                    control={form.control}
                                    name={`etapas.${i}.eventoId`}
                                    render={({ field }) => (
                                        <Select
                                            label={i ? `Evento ${i + 1}` : "Recebimento inicial · criação do lead"}
                                            value={field.value}
                                            options={data.eventos.filter((e) => (e.acontecimento === "criacao_lead") === (i === 0)).map((e) => ({ value: e.id, label: e.nome }))}
                                            onValueChange={(id) => {
                                                field.onChange(id)
                                                const event = data.eventos.find((e) => e.id === id)
                                                if (event) form.setValue(`etapas.${i}.nome`, SUGGESTIONS[event.acontecimento], { shouldValidate: true })
                                            }}
                                        />
                                    )}
                                />
                                <TextField label="Estágio na Meta" error={errors.etapas?.[i]?.nome?.message} {...form.register(`etapas.${i}.nome`)} />
                                {i > 0 && (
                                    <Button type="button" onClick={() => stages.remove(i)}>
                                        Remover estágio
                                    </Button>
                                )}
                            </motion.section>
                        ))}
                    </AnimatePresence>
                    <p>{errors.etapas?.root?.message ?? errors.etapas?.message ?? "Se faltar um evento, ative-o em Marketing › Conversões."}</p>
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" onClick={() => stages.append({ eventoId: "", nome: "" })}>
                            Adicionar estágio
                        </Button>
                        <Button type="submit" appearance="primary" isLoading={save.isPending} disabled={!form.formState.isValid || fieldUnavailable}>
                            Salvar em simulação
                        </Button>
                    </div>
                </form>
            )}
        </Modal>
    )
}
const change = z.union([connectionTestSchema, connectionReconnectSchema])
export function SecretOrTest({ doc, test, close }: { doc: ConnectionDto; test: boolean; close: () => void }) {
    const save = useStageMutation()
    const form = useForm<z.infer<typeof change>>({
        resolver: zodResolver(change),
        mode: "onChange",
        defaultValues: { revisao: doc.revisao, ...(test ? { recebimentoId: "", codigoTeste: "" } : { credencial: "" }) },
    })
    const submit = form.handleSubmit((body) => save.mutate({ id: doc.id, action: test ? "test" : "reconnect", body }, { onSuccess: close }))
    return (
        <Modal
            open
            onOpenChange={(v) => !v && !save.isPending && close()}
            title={`${test ? "Testar" : "Reconectar"} ${doc.nome}`}
            description={
                test
                    ? `Destino: ${doc.datasetId} · Estágio: ${doc.etapas[0]?.nome}. Gere um lead na ferramenta de testes da Meta após salvar o destino. Copie o número interno em Recebimentos. Somente o estágio inicial e o identificador autorizado irão para Testar eventos.`
                    : "A transmissão será interrompida. Verifique e teste novamente após trocar o token."
            }
        >
            <form noValidate className="space-y-3" onSubmit={submit}>
                {test ? (
                    <>
                        <TextField label="Identificador interno do recebimento" {...form.register("recebimentoId")} />
                        <TextField label="Código de Testar eventos" placeholder="TEST12345" {...form.register("codigoTeste")} />
                    </>
                ) : (
                    <TextField type="password" autoComplete="new-password" label="Novo token exclusivo do CRM" {...form.register("credencial")} />
                )}
                <Button type="submit" appearance="primary" disabled={!form.formState.isValid} isLoading={save.isPending}>
                    {test ? "Confirmar envio de teste" : "Substituir credencial"}
                </Button>
            </form>
        </Modal>
    )
}
