"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion } from "framer-motion"
import { ShieldCheck } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"
import { ToggleCard } from "@/components/crm/toggle-card"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { TextArea } from "@/components/zaturno/textarea"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { guideTarget } from "@/features/guides/catalog/targets"
import { CONSENT_PURPOSE_HINTS, CONSENT_PURPOSE_LABELS, CONSENT_PURPOSES, type ConsentPurpose } from "../../constants"
import { useSaveMarketingSettings } from "../../hooks/useMarketing"
import { CONSENT_TEXT_MAX, marketingSettingsPatchSchema, type MarketingSettingsPatch } from "../../schemas"
import type { MarketingSettingsDto } from "../../types"

type TextValues = Partial<Record<ConsentPurpose, string>>

/** Texto vazio não é enviado: a API só recebe os que têm conteúdo. */
const filled = (value: unknown) => (typeof value === "string" && value.trim() === "" ? undefined : value)

/** Finalidades habilitadas e o texto apresentado ao contato em cada uma. Mudar um texto cria uma versão nova. */
export function MarketingPurposesForm({ data, canConfigure }: { data: MarketingSettingsDto; canConfigure: boolean }) {
    const save = useSaveMarketingSettings()
    const [historyOpen, setHistoryOpen] = useState(false)
    const form = useForm<MarketingSettingsPatch>({
        resolver: zodResolver(marketingSettingsPatchSchema),
        mode: "onChange",
        defaultValues: {
            versao: data.versao,
            finalidades: data.finalidades,
            textos: Object.fromEntries(CONSENT_PURPOSES.flatMap((purpose) => (data.textos[purpose] ? [[purpose, data.textos[purpose].texto]] : []))) as TextValues,
        },
    })
    const finalidades = useWatch({ control: form.control, name: "finalidades" }) ?? []
    const { errors, isDirty } = form.formState

    const toggle = (purpose: ConsentPurpose, enabled: boolean) =>
        form.setValue("finalidades", CONSENT_PURPOSES.filter((item) => (item === purpose ? enabled : finalidades.includes(item))), { shouldDirty: true, shouldValidate: true })

    const submit = form.handleSubmit(async (values) => {
        try {
            await save.mutateAsync(values)
            toast.success("Finalidades e textos salvos")
        } catch (error) {
            if (!applyServerFieldErrors(form.setError, error)) toast.error(apiErrorMessage(error, "Não foi possível salvar."))
        }
    })

    return (
        <Card icon={<ShieldCheck />} title="Autorização do contato" description="Para que os dados publicitários são usados e o texto que a equipe apresenta ao contato. O registro é feito na ficha, depois que ele se manifesta." {...guideTarget("marketing.finalidades")}>
            <form
                className="space-y-4"
                noValidate
                onSubmit={(event) => {
                    event.preventDefault()
                    if (canConfigure) void submit()
                }}
            >
                {CONSENT_PURPOSES.map((purpose) => (
                    <div key={purpose} className="space-y-2">
                        <ToggleCard
                            id={`marketing-finalidade-${purpose}`}
                            label={CONSENT_PURPOSE_LABELS[purpose]}
                            description={CONSENT_PURPOSE_HINTS[purpose]}
                            checked={finalidades.includes(purpose)}
                            onCheckedChange={(enabled) => toggle(purpose, enabled)}
                            disabled={!canConfigure || save.isPending}
                            onLabel="Habilitada"
                            offLabel="Desabilitada"
                        />
                        <TextArea
                            label={`Texto de ${CONSENT_PURPOSE_LABELS[purpose].toLowerCase()}`}
                            rows={4}
                            maxLength={CONSENT_TEXT_MAX}
                            disabled={!canConfigure}
                            helperText={data.textos[purpose] ? `Versão ${data.textos[purpose].versao}. Mudar o texto cria uma versão nova; as manifestações antigas guardam a versão apresentada.` : "Ainda não escrito."}
                            error={errors.textos?.[purpose]?.message}
                            {...form.register(`textos.${purpose}`, { setValueAs: filled })}
                        />
                    </div>
                ))}
                <div className="flex flex-wrap justify-end gap-2">
                    {data.historicoTextos.length > 0 && (
                        <Button type="button" appearance="subtle" aria-expanded={historyOpen} className="sm:mr-auto" onClick={() => setHistoryOpen((open) => !open)}>
                            {historyOpen ? "Ocultar versões" : `Versões dos textos (${data.historicoTextos.length})`}
                        </Button>
                    )}
                    {canConfigure && (
                        <>
                            <Button type="button" disabled={!isDirty || save.isPending} onClick={() => form.reset()}>
                                Desfazer
                            </Button>
                            <Button type="submit" appearance="primary" iconBefore="save" disabled={!isDirty} isLoading={save.isPending}>
                                Salvar
                            </Button>
                        </>
                    )}
                </div>
                <AnimatePresence initial={false}>
                    {historyOpen && (
                        <motion.ul key="versoes" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="space-y-3 overflow-hidden" aria-label="Versões dos textos">
                            {data.historicoTextos.map((item) => (
                                <li key={`${item.finalidade}-${item.versao}`} className="rounded-lg border p-3 text-sm">
                                    <p className="text-xs text-muted-foreground">
                                        {CONSENT_PURPOSE_LABELS[item.finalidade]} · versão {item.versao} · {format(new Date(item.criadoEm), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                                    </p>
                                    <p className="whitespace-pre-line wrap-anywhere">{item.texto}</p>
                                </li>
                            ))}
                        </motion.ul>
                    )}
                </AnimatePresence>
            </form>
        </Card>
    )
}
