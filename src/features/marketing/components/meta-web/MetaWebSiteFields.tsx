"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Controller, useWatch, type UseFormReturn } from "react-hook-form"
import { Checkbox } from "@/components/zaturno/checkbox"
import { MultiSelect } from "@/components/zaturno/combobox"
import { RadioGroup } from "@/components/zaturno/radio-group"
import { TextField } from "@/components/zaturno/text-field"
import { PIXEL_MODE_LABELS, PIXEL_MODES } from "../../conversions/destinations/meta-web/constants"
import type { MetaWebOptionsDto } from "../../conversions/destinations/meta-web/types"
import type { MetaWebFormData, MetaWebFormInput } from "./MetaWebDialog"

const PIXEL_HELP = {
    ausente: "Só o CRM informa os formulários à Meta.",
    existente: "Os dois informam o mesmo envio. O site precisa passar ao Pixel o identificador do envio, como no código de exemplo.",
} as const

interface MetaWebSiteFieldsProps {
    form: UseFormReturn<MetaWebFormInput, unknown, MetaWebFormData>
    sites: MetaWebOptionsDto["sites"]
    isLoading: boolean
}

/** Sites atendidos e o Pixel que eles já usam. */
export function MetaWebSiteFields({ form, sites, isLoading }: MetaWebSiteFieldsProps) {
    const { errors } = form.formState
    const pixel = useWatch({ control: form.control, name: "pixel.modo" })
    const hasSites = useWatch({ control: form.control, name: "siteIds" }).length > 0
    return (
        <>
            <Controller
                control={form.control}
                name="siteIds"
                render={({ field }) => (
                    <MultiSelect
                        label="Sites atendidos"
                        options={sites.map((site) => ({ value: site.id, label: site.ativo ? site.nome : `${site.nome} (desativado)` }))}
                        value={field.value}
                        onValueChange={field.onChange}
                        isLoading={isLoading}
                        emptyText="Nenhum site cadastrado"
                        helperText="Sem site, o vínculo envia só os eventos do CRM."
                        error={errors.siteIds?.message}
                    />
                )}
            />
            <AnimatePresence initial={false}>
                {hasSites && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }}>
                        <Controller
                            control={form.control}
                            name="semSite"
                            render={({ field }) => (
                                <Checkbox
                                    label="Enviar também resultados de leads sem site de origem"
                                    helperText="Por exemplo, a venda de um lead criado à mão. Só um vínculo pode receber cada evento desses."
                                    checked={field.value}
                                    onCheckedChange={(checked) => field.onChange(checked === true)}
                                />
                            )}
                        />
                    </motion.div>
                )}
            </AnimatePresence>
            <Controller
                control={form.control}
                name="pixel.modo"
                render={({ field }) => (
                    <RadioGroup label="Pixel da Meta" options={PIXEL_MODES.map((value) => ({ value, label: PIXEL_MODE_LABELS[value], description: PIXEL_HELP[value] }))} value={field.value} onValueChange={field.onChange} />
                )}
            />
            <AnimatePresence initial={false}>
                {pixel === "existente" && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }}>
                        <TextField label="ID do Pixel do site" isRequired inputMode="numeric" helperText="Precisa ser o mesmo conjunto de dados do vínculo." error={errors.pixel?.pixelId?.message} {...form.register("pixel.pixelId")} />
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    )
}
