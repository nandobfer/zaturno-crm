"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { CalendarClock, FileSpreadsheet, Info } from "lucide-react"
import { Checkbox } from "@/components/zaturno/checkbox"
import { Lozenge } from "@/components/zaturno/lozenge"
import { cn } from "@/lib/utils"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import type { PaymentConditionDto, PriceImportPreviewDto, PriceImportSheetDto } from "../../types"
import { dayLabel, ufLabel } from "../../utils/price-groups"
import { PriceImportSheetTable } from "./PriceImportSheetTable"

interface PriceImportPreviewProps {
    preview: PriceImportPreviewDto
    arquivoNome: string
    conditions: PaymentConditionDto[]
    ufs: string[]
    onToggleUf: (uf: string) => void
}

const writable = (sheet: PriceImportSheetDto) => sheet.totais.nova + sheet.totais.atualizacao

function summary(sheet: PriceImportSheetDto): string {
    const { nova, atualizacao, sem_alteracao, erro, avisos } = sheet.totais
    const parts = [nova && `${nova} novos`, atualizacao && `${atualizacao} alterados`, sem_alteracao && `${sem_alteracao} sem alteração`, erro && `${erro} com erro`, avisos && `${avisos} com alerta`].filter(Boolean)
    return parts.length ? parts.join(" · ") : "Sem linhas"
}

/** Passo 2: uma aba por UF (marque as que entram), as abas ignoradas e as linhas da aba escolhida. */
export function PriceImportPreview({ preview, arquivoNome, conditions, ufs, onToggleUf }: PriceImportPreviewProps) {
    const valid = preview.abas.filter((sheet) => sheet.uf)
    const skipped = preview.abas.filter((sheet) => !sheet.uf)
    const [current, setCurrent] = useState(valid[0]?.uf ?? "")
    const sheet = valid.find((item) => item.uf === current)

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="flex items-center gap-1.5 font-medium">
                    <FileSpreadsheet className="h-4 w-4 text-primary" aria-hidden />
                    {arquivoNome}
                </span>
                <span className="flex items-center gap-1.5 text-muted-foreground">
                    <CalendarClock className="h-4 w-4" aria-hidden />A partir de {dayLabel(preview.vigenteDesde)}
                    <Lozenge appearance={preview.agendada ? "warning" : "success"}>{preview.agendada ? "Agendada" : "Vale hoje"}</Lozenge>
                </span>
            </div>

            {valid.length === 0 ? (
                <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">Nenhuma aba com UF e colunas reconhecidas. Confira o nome das abas e o cabeçalho (SKU ou CAI e as condições de pagamento).</p>
            ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="list" aria-label="UFs da planilha">
                    {valid.map((item) => (
                        <div key={item.uf} role="listitem" className={cn("flex items-start gap-2 rounded-xl border p-3 transition-colors", item.uf === current ? "border-primary bg-primary/5" : "hover:bg-muted/50")}>
                            <Checkbox label={`Importar ${ufLabel(item.uf!)}`} isLabelHidden checked={ufs.includes(item.uf!)} disabled={writable(item) === 0} onCheckedChange={() => onToggleUf(item.uf!)} />
                            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setCurrent(item.uf!)} aria-pressed={item.uf === current}>
                                <span className="block text-sm font-semibold">{ufLabel(item.uf!)}</span>
                                <span className="block truncate text-[11px] text-muted-foreground" title={item.nome}>
                                    {item.nome}
                                </span>
                                <span className="mt-1 block text-[11px]">{summary(item)}</span>
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {skipped.length > 0 && (
                <div className="rounded-xl border bg-muted/30 p-3 text-xs text-muted-foreground">
                    <p className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
                        <Info className="h-3.5 w-3.5" aria-hidden />
                        Abas ignoradas
                    </p>
                    {skipped.map((item) => (
                        <p key={item.nome}>
                            <span className="font-medium">{item.nome}</span>: {item.motivo}
                        </p>
                    ))}
                </div>
            )}

            <AnimatePresence mode="wait">
                {sheet && (
                    <motion.div key={sheet.uf} {...tabMotionProps} className="space-y-2">
                        {sheet.condicoesMantidas.length > 0 && (
                            <p className="flex items-center gap-1.5 text-[11px] text-warning">
                                <Info className="h-3 w-3 shrink-0" aria-hidden />
                                Sem coluna na planilha (mantém o preço atual da UF): {sheet.condicoesMantidas.join(", ")}
                            </p>
                        )}
                        {sheet.colunasIgnoradas.length > 0 && <p className="text-[11px] text-muted-foreground">Colunas ignoradas (nunca gravadas): {sheet.colunasIgnoradas.join(", ")}</p>}
                        <PriceImportSheetTable sheet={sheet} conditions={conditions} />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
