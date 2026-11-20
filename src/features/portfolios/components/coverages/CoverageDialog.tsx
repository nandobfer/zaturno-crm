"use client"

import { useEffect } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useQuery } from "@tanstack/react-query"
import { AnimatePresence, motion } from "framer-motion"
import { CalendarRange, Info, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/crm/date-picker"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { brasiliaDay } from "@/features/offers/constants"
import { coverageInputSchema, type CoverageInput } from "../../schemas"
import type { CoveragePreviewDto, PortfolioSellerDto } from "../../types"
import { useCreateCoverage } from "../../hooks/usePortfolioMutations"

interface CoverageDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    sellers: PortfolioSellerDto[]
}

const fade = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.18 } }

function SellerSelect({ id, value, onChange, sellers, exclude, placeholder }: { id: string; value: string; onChange: (value: string) => void; sellers: PortfolioSellerDto[]; exclude?: string; placeholder: string }) {
    return (
        <Select value={value || undefined} onValueChange={onChange}>
            <SelectTrigger id={id} aria-label={placeholder}>
                <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
                {sellers
                    .filter((seller) => seller.id !== exclude)
                    .map((seller) => (
                        <SelectItem key={seller.id} value={seller.id}>
                            {seller.nome}
                        </SelectItem>
                    ))}
            </SelectContent>
        </Select>
    )
}

/**
 * Nova cobertura (issue #88): titular, provisório, início e fim (fim igual ou depois do início). O dono
 * não muda; durante o período o provisório vê e atende os clientes do titular.
 */
export function CoverageDialog({ open, onOpenChange, sellers }: CoverageDialogProps) {
    const slug = useCompanySlug()
    const { isVisible, panelProps } = useDialogPresence(open)
    const create = useCreateCoverage()
    const today = brasiliaDay(new Date())
    const form = useForm<CoverageInput>({ resolver: zodResolver(coverageInputSchema), defaultValues: { titularId: "", provisorioId: "", inicio: today, fim: "" }, mode: "onChange" })
    const { errors } = form.formState
    const [titularId, provisorioId, inicio] = useWatch({ control: form.control, name: ["titularId", "provisorioId", "inicio"] })
    const names = new Map(sellers.map((seller) => [seller.id, seller.nome]))
    const preview = useQuery({
        queryKey: ["portfolios", slug, "coverage-preview", titularId, provisorioId],
        queryFn: async () => unwrapApi((await api.post<ApiResponse<CoveragePreviewDto>>(`/${slug}/portfolios/coverages/preview`, { titularId, provisorioId })).data),
        enabled: open && Boolean(titularId && provisorioId && titularId !== provisorioId),
    })

    useEffect(() => {
        if (open) form.reset({ titularId: "", provisorioId: "", inicio: brasiliaDay(new Date()), fim: "" })
    }, [open, form])

    const submit = form.handleSubmit(async (values) => {
        if (await create.mutateAsync(values).catch(() => null)) onOpenChange(false)
    })

    return (
        <Dialog open={isVisible} onOpenChange={(next) => !create.isPending && onOpenChange(next)}>
            <DialogContent className="max-w-lg rounded-2xl p-0">
                <motion.div {...panelProps}>
                    <DialogHeader className="border-b border-border px-6 py-4">
                        <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
                            <CalendarRange className="h-5 w-5 text-primary" aria-hidden /> Nova cobertura
                        </DialogTitle>
                        <DialogDescription>O provisório vê os clientes do titular na Minha carteira e recebe as conversas deles. O dono não muda.</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4 px-6 py-4">
                        <div className={FORM_GRID}>
                            <Field labelClassName="text-xs font-semibold" id="coverage-titular" label="Vendedor titular" error={errors.titularId?.message}>
                                <Controller control={form.control} name="titularId" render={({ field }) => <SellerSelect id="coverage-titular" value={field.value} onChange={field.onChange} sellers={sellers} placeholder="Quem sai" />} />
                            </Field>
                            <Field labelClassName="text-xs font-semibold" id="coverage-provisorio" label="Vendedor provisório" error={errors.provisorioId?.message}>
                                <Controller
                                    control={form.control}
                                    name="provisorioId"
                                    render={({ field }) => <SellerSelect id="coverage-provisorio" value={field.value} onChange={field.onChange} sellers={sellers} exclude={titularId} placeholder="Quem cobre" />}
                                />
                            </Field>
                            <Field labelClassName="text-xs font-semibold" id="coverage-inicio" label="Início" error={errors.inicio?.message}>
                                <Controller control={form.control} name="inicio" render={({ field }) => <DatePicker id="coverage-inicio" value={field.value} onChange={(value) => { field.onChange(value); void form.trigger("fim") }} disabled={{ before: new Date(`${today}T12:00:00`) }} />} />
                            </Field>
                            <Field labelClassName="text-xs font-semibold" id="coverage-fim" label="Fim" error={errors.fim?.message}>
                                <Controller control={form.control} name="fim" render={({ field }) => <DatePicker id="coverage-fim" value={field.value} onChange={field.onChange} disabled={{ before: new Date(`${inicio || today}T12:00:00`) }} />} />
                            </Field>
                        </div>
                        <AnimatePresence initial={false}>
                            {preview.data && (
                                <motion.p key="preview" {...fade} className="flex gap-2 overflow-hidden rounded-lg border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                                    <span>
                                        {preview.data.clientes === 1 ? "1 cliente" : `${preview.data.clientes} clientes`} de {names.get(titularId) ?? "o titular"} ficam com {names.get(provisorioId) ?? "o provisório"} no período.
                                        {preview.data.foraDaFilial > 0 && ` ${preview.data.foraDaFilial === 1 ? "1 cliente de filial sem acesso do provisório fica" : `${preview.data.foraDaFilial} clientes de filial sem acesso do provisório ficam`} de fora.`}
                                    </span>
                                </motion.p>
                            )}
                        </AnimatePresence>
                        <DialogFooter className="gap-2">
                            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={create.isPending}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={create.isPending || !form.formState.isValid}>
                                {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                                Criar cobertura
                            </Button>
                        </DialogFooter>
                    </form>
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}
