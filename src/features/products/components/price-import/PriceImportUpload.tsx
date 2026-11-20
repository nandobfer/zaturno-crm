"use client"

import { useDropzone } from "react-dropzone"
import { FileSpreadsheet, Loader2 } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { DatePicker } from "@/components/crm/date-picker"
import { Field } from "@/components/crm/field"
import { brasiliaDay } from "@/features/offers/constants"
import { cn } from "@/lib/utils"
import { dayLabel } from "../../utils/price-groups"

interface PriceImportUploadProps {
    vigenteDesde: string
    onDateChange: (day: string) => void
    onFile: (file: File) => void
    onDownloadTemplate: () => void
    isReading: boolean
}

/** Passo 1: início de vigência e o arquivo (uma aba por UF). */
export function PriceImportUpload({ vigenteDesde, onDateChange, onFile, onDownloadTemplate, isReading }: PriceImportUploadProps) {
    const today = brasiliaDay(new Date())
    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop: (files) => files[0] && onFile(files[0]),
        accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"], "application/vnd.ms-excel": [".xls"] },
        maxFiles: 1,
        disabled: isReading,
    })

    return (
        <div className="space-y-4">
            <Field label="A partir de" id="price-import-desde" hint={vigenteDesde === today ? "Hoje: os preços valem assim que você confirmar." : `Agendada: os preços entram sozinhos em ${dayLabel(vigenteDesde)}; até lá vale a tabela atual.`}>
                <DatePicker id="price-import-desde" value={vigenteDesde} onChange={(day) => day && onDateChange(day)} disabled={{ before: new Date(`${today}T12:00:00`) }} fromDate={new Date(`${today}T12:00:00`)} />
            </Field>

            <div
                {...getRootProps()}
                role="button"
                aria-label="Escolher a planilha da tabela de preços"
                className={cn(
                    "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
                    isDragActive ? "border-primary bg-primary/10" : "border-border hover:bg-muted/50",
                    isReading && "cursor-wait opacity-60",
                )}
            >
                <input {...getInputProps()} />
                {isReading ? <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden /> : <FileSpreadsheet className="h-8 w-8 text-primary" aria-hidden />}
                <p className="text-sm font-medium">{isReading ? "Lendo e conferindo a planilha..." : isDragActive ? "Solte o arquivo" : "Arraste a planilha ou clique para escolher"}</p>
                <p className="max-w-md text-xs text-muted-foreground">
                    Uma aba por UF: a UF vem do começo do nome da aba (ex.: &quot;PR - Tabela outubro&quot;); a aba &quot;TODAS&quot; vale para todas as UFs. Colunas: SKU ou CAI, Descrição e uma por condição de pagamento. As demais (custo, markup…) são ignoradas.
                </p>
            </div>

            <Button size="sm" iconBefore="download" onClick={onDownloadTemplate}>
                Baixar modelo
            </Button>
        </div>
    )
}
