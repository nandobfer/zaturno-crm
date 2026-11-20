"use client"

import { useMemo, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { OptionTabs } from "@/components/crm/option-tabs"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { usePaymentConditions } from "../../hooks/usePaymentConditions"
import { usePriceImportWorkflow } from "../../hooks/usePriceImport"
import { PriceImportHistory } from "./PriceImportHistory"
import { PriceImportPreview } from "./PriceImportPreview"
import { PriceImportUpload } from "./PriceImportUpload"

type Tab = "importar" | "historico"
const TABS = [
    { value: "importar", label: "Importar" },
    { value: "historico", label: "Histórico" },
] as const

/** Importação da tabela de preços por UF (permissão `products.prices.import`); aberto pelo menu "Importar" da lista. */
export function PriceImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const [tab, setTab] = useState<Tab>("importar")
    const workflow = usePriceImportWorkflow(() => setTab("historico"))
    const { data } = usePaymentConditions()
    const conditions = useMemo(() => (data ?? []).filter((item) => !item.arquivado), [data])
    const preview = workflow.preview
    const total = preview?.abas.filter((sheet) => sheet.uf && workflow.ufs.includes(sheet.uf)).reduce((sum, sheet) => sum + sheet.totais.nova + sheet.totais.atualizacao, 0) ?? 0
    const close = (next: boolean) => {
        onOpenChange(next)
        if (!next) {
            workflow.reset()
            setTab("importar")
        }
    }
    const step = tab === "historico" ? "historico" : preview ? "previa" : "arquivo"

    return (
        <Modal
            open={open}
            onOpenChange={close}
            icon="table"
            title="Tabela de preços"
            description="Importa o preço por UF e condição de pagamento a partir de um dia. Não cria produto: o SKU precisa estar cadastrado."
            size="xl"
            className="max-h-[90vh]"
            footer={
                step === "previa" && (
                    <>
                        <Button onClick={workflow.reset} disabled={workflow.isConfirming}>
                            Trocar arquivo ou data
                        </Button>
                        <Button appearance="primary" onClick={workflow.confirm} isLoading={workflow.isConfirming} disabled={!workflow.isConfirming && total === 0} className="min-w-40">
                            Confirmar ({total} {total === 1 ? "preço" : "preços"} em {workflow.ufs.length} {workflow.ufs.length === 1 ? "UF" : "UFs"})
                        </Button>
                    </>
                )
            }
        >
            <div className="space-y-4 py-2">
                <OptionTabs options={TABS} value={tab} onChange={setTab} aria-label="Importar ou ver o histórico" className="w-full sm:w-72" />
                <AnimatePresence mode="wait">
                    <motion.div key={step} {...tabMotionProps}>
                        {step === "historico" && <PriceImportHistory active={open} />}
                        {step === "previa" && preview && <PriceImportPreview preview={preview} arquivoNome={workflow.arquivoNome} conditions={conditions} ufs={workflow.ufs} onToggleUf={workflow.toggleUf} />}
                        {step === "arquivo" && <PriceImportUpload vigenteDesde={workflow.vigenteDesde} onDateChange={workflow.setVigenteDesde} onFile={workflow.readFile} onDownloadTemplate={() => void workflow.downloadTemplate()} isReading={workflow.isReading} />}
                    </motion.div>
                </AnimatePresence>
            </div>
        </Modal>
    )
}
