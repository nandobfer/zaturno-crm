"use client"

import { useState } from "react"
import type { UseFormReturn } from "react-hook-form"
import { useDropzone } from "react-dropzone"
import { AnimatePresence, motion } from "framer-motion"
import { Download, FileSpreadsheet, Search } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { TextArea } from "@/components/zaturno/textarea"
import { BATCH_CREATE_LIMIT, type BatchCreateInput } from "../../schemas"
import { downloadBatchTemplate, BatchSheetError, readBatchSpreadsheet } from "../../utils/batch-create-spreadsheet"

const PLACEHOLDER = "Ana Souza; ana.souza@empresa.com.br; (44) 99999-0001\nBruno Lima <bruno.lima@empresa.com.br> (44) 99999-0002\nCarla Dias\tcarla.dias@empresa.com.br\t44999990003"
const SHEET_TYPES = {
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
    "application/vnd.ms-excel": [".xls"],
    "text/csv": [".csv"],
}

/**
 * Passo 2 do cadastro em lote: a lista colada (inclusive três colunas copiadas do Excel) ou
 * importada de uma planilha — que só acrescenta as linhas ao campo, para revisar como as coladas.
 */
export function BatchListStep({ form, isReviewing }: { form: UseFormReturn<BatchCreateInput>; isReviewing: boolean }) {
    const texto = form.watch("texto")
    const error = form.formState.errors.texto?.message
    const [reading, setReading] = useState(false)

    const importar = async (file: File) => {
        setReading(true)
        try {
            const lines = await readBatchSpreadsheet(file)
            const atual = form.getValues("texto").trim()
            form.setValue("texto", [atual, ...lines].filter(Boolean).join("\n"), { shouldValidate: true, shouldDirty: true })
            toast.success(`${lines.length} linha(s) da planilha adicionada(s) à lista`, { description: "Confira e clique em Revisar." })
        } catch (cause) {
            toast.error(cause instanceof BatchSheetError ? cause.message : "Não foi possível ler a planilha.")
        } finally {
            setReading(false)
        }
    }

    const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
        onDrop: (files) => files[0] && void importar(files[0]),
        onDropRejected: () => toast.error("Use um arquivo .xlsx, .xls ou .csv."),
        accept: SHEET_TYPES,
        maxFiles: 1,
        noClick: true,
        noKeyboard: true,
        disabled: reading,
    })

    return (
        <Card
            title="2. Quem recebe"
            headingLevel={2}
            description={`Uma pessoa por linha, com nome, e-mail e celular (com DDD). Até ${BATCH_CREATE_LIMIT} por envio.`}
            actions={
                <div className="flex flex-wrap gap-2">
                    <Button size="sm" iconBefore={Download} onClick={downloadBatchTemplate}>
                        Baixar modelo
                    </Button>
                    <Button size="sm" iconBefore={FileSpreadsheet} onClick={open} isLoading={reading}>
                        Importar planilha
                    </Button>
                </div>
            }
        >
            <div className="flex flex-col gap-4">
                <div {...getRootProps({ className: "relative" })}>
                    <input {...getInputProps()} aria-label="Planilha com nome, e-mail e telefone" />
                    <TextArea
                        label="Pessoas"
                        rows={10}
                        className="w-full [&_textarea]:font-mono [&_textarea]:text-sm"
                        placeholder={PLACEHOLDER}
                        value={texto}
                        onChange={(event) => form.setValue("texto", event.target.value, { shouldValidate: true, shouldDirty: true })}
                        helperText="Aceita “Nome; e-mail; celular”, “Nome, e-mail, celular”, “Nome <e-mail> celular”, três colunas coladas do Excel ou uma planilha arrastada para cá. Cada pessoa precisa de um celular diferente."
                        error={error}
                        isRequired
                    />
                    <AnimatePresence>
                        {isDragActive && (
                            <motion.div
                                key="soltar"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.15 }}
                                className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-primary bg-primary/10 text-sm font-medium"
                            >
                                <FileSpreadsheet className="h-8 w-8 text-primary" aria-hidden="true" />
                                Solte a planilha para adicionar à lista
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
                <div className="flex justify-end">
                    <Button type="submit" appearance="primary" iconBefore={Search} isLoading={isReviewing}>
                        Revisar
                    </Button>
                </div>
            </div>
        </Card>
    )
}
