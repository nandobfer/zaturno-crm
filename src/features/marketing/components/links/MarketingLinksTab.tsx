"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Link2 } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, useWatch } from "react-hook-form"
import { FORM_GRID } from "@/components/crm/form-grid"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Alert } from "@/components/zaturno/alert"
import { Card } from "@/components/zaturno/card"
import { TextField } from "@/components/zaturno/text-field"
import { guideTarget } from "@/features/guides/catalog/targets"
import { buildCampaignLink } from "../../links/builder"
import { LINK_FIELD_LABELS, LINK_FIELDS, LINK_MACROS, LINK_PARAMS, LINK_PLATFORM_LABELS, LINK_PLATFORM_NOTES, LINK_PLATFORMS, LINK_PRESETS, type LinkPlatform } from "../../links/constants"
import { linkSchema, type LinkFormData, type LinkFormInput } from "../../links/schemas"
import { CopyBlock } from "../CopyBlock"

const PLATFORM_OPTIONS = LINK_PLATFORMS.map((value) => ({ value, label: LINK_PLATFORM_LABELS[value] }))

/** Configurações › Marketing › Gerador de links (ZC-94). Tudo é calculado na tela; nada é gravado. */
export function MarketingLinksTab() {
    const form = useForm<LinkFormInput, unknown, LinkFormData>({ resolver: zodResolver(linkSchema), mode: "onChange", defaultValues: { destino: "", plataforma: "google", ...LINK_PRESETS.google } })
    const { errors } = form.formState
    const parsed = linkSchema.safeParse(useWatch({ control: form.control }))
    const plataforma = useWatch({ control: form.control, name: "plataforma" })
    const macros = LINK_MACROS[plataforma]

    /** Troca só o que ainda está como a plataforma anterior preencheu: o que a pessoa escreveu fica. */
    const changePlatform = (next: LinkPlatform) => {
        const values = form.getValues()
        for (const field of LINK_FIELDS) if ((values[field] ?? "") === LINK_PRESETS[plataforma][field]) form.setValue(field, LINK_PRESETS[next][field])
        form.setValue("plataforma", next)
        if (form.formState.isDirty) void form.trigger()
    }

    return (
        <Card icon={<Link2 />} title="Gerador de links" description="Monte o link do anúncio para o CRM mostrar de qual campanha o contato veio." {...guideTarget("marketing.link-gerador")}>
            <form className="space-y-5" noValidate onSubmit={(event) => event.preventDefault()}>
                <Controller control={form.control} name="plataforma" render={({ field }) => <OptionTabs options={PLATFORM_OPTIONS} value={field.value} onChange={changePlatform} aria-label="Plataforma" />} />
                <Alert appearance="information">{LINK_PLATFORM_NOTES[plataforma]}</Alert>
                <TextField label="Página de destino" isRequired type="url" placeholder="https://empresa.com.br/oferta" helperText="Os parâmetros e a âncora que já existem são mantidos." error={errors.destino?.message} {...form.register("destino")} />
                <div className={FORM_GRID}>
                    {LINK_FIELDS.map((field) => (
                        <TextField key={field} label={LINK_FIELD_LABELS[field]} helperText={LINK_PARAMS[field]} error={errors[field]?.message} {...form.register(field)} />
                    ))}
                </div>
                {macros.length > 0 && (
                    <details className="rounded-lg border p-3 text-sm">
                        <summary className="cursor-pointer font-medium">Valores preenchidos pela plataforma</summary>
                        <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {macros.map((macro) => (
                                <div key={macro.valor}>
                                    <dt className="text-xs text-subtle">{macro.rotulo}</dt>
                                    <dd className="font-mono text-xs">{macro.valor}</dd>
                                </div>
                            ))}
                        </dl>
                    </details>
                )}
                <AnimatePresence mode="wait" initial={false}>
                    {parsed.success ? (
                        <motion.div key="link" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                            <CopyBlock label="Link gerado" value={buildCampaignLink(parsed.data)} />
                        </motion.div>
                    ) : (
                        <motion.p key="vazio" className="text-sm text-subtle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                            Preencha a página de destino para ver o link.
                        </motion.p>
                    )}
                </AnimatePresence>
            </form>
        </Card>
    )
}
