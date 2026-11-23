"use client"

import { useState } from "react"
import { Copy } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { TextArea } from "@/components/zaturno/textarea"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { parseAssistantAvatarJson } from "@/features/ai/schemas"
import type { AssistantAvatarSettings } from "../../avatar"

interface AssistantAvatarJsonDialogProps {
    mode: "import" | "export"
    /** JSON do avatar no formulário (exportação). */
    json: string
    onClose: () => void
    onImport: (avatar: AssistantAvatarSettings) => void
}

/**
 * Exportar/importar o avatar das respostas em JSON. Importar valida com o mesmo schema da API e da tela e
 * lista os erros por campo; um JSON inválido não altera nada. Exportar mostra o que está no formulário,
 * mesmo antes de salvar. Montado só enquanto aberto: o estado nasce da prop (sem efeito de inicialização).
 */
export function AssistantAvatarJsonDialog({ mode, json, onClose, onImport }: AssistantAvatarJsonDialogProps) {
    const exporting = mode === "export"
    const [text, setText] = useState(exporting ? json : "")
    const [errors, setErrors] = useState<string[]>([])

    const submit = () => {
        const result = parseAssistantAvatarJson(text)
        if (!result.ok) {
            setErrors(result.errors)
            return
        }
        onImport(result.avatar)
        onClose()
    }

    const copy = async () => {
        if (!navigator.clipboard) {
            toast.error("Não foi possível copiar o JSON neste navegador.")
            return
        }
        try {
            await navigator.clipboard.writeText(text)
            toast.success("JSON copiado")
        } catch {
            toast.error("Não foi possível copiar o JSON.")
        }
    }

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-xl">
                <DialogHeader>
                    <DialogTitle>{exporting ? "Exportar avatar em JSON" : "Importar avatar em JSON"}</DialogTitle>
                    <DialogDescription>
                        {exporting ? "Esta é a configuração do avatar que está no formulário, mesmo antes de salvar." : "Cole o JSON do avatar. Chaves ausentes assumem o padrão; campo desconhecido ou valor fora da faixa é recusado."}
                    </DialogDescription>
                </DialogHeader>
                <TextArea
                    id="assistant-avatar-json"
                    label="JSON do avatar"
                    rows={12}
                    value={text}
                    readOnly={exporting}
                    onChange={(event) => setText(event.target.value)}
                    helperText={exporting ? undefined : "Exemplo: {\"size\": 28, \"markWidth\": 85, \"background\": \"soft\"}"}
                />
                {errors.length > 0 && (
                    <div role="alert" className="rounded-md border border-danger/40 bg-danger/10 p-2.5 text-body-small text-danger">
                        <p className="font-medium">Não foi possível importar:</p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4">
                            {errors.map((error, index) => (
                                <li key={`${index}-${error}`}>{error}</li>
                            ))}
                        </ul>
                    </div>
                )}
                <DialogFooter className="gap-2">
                    {exporting ? (
                        <>
                            <Button size="sm" iconBefore={Copy} onClick={() => void copy()}>
                                Copiar
                            </Button>
                            <Button size="sm" appearance="subtle" onClick={onClose}>
                                Fechar
                            </Button>
                        </>
                    ) : (
                        <>
                            <Button size="sm" appearance="subtle" onClick={onClose}>
                                Cancelar
                            </Button>
                            <Button size="sm" appearance="primary" onClick={submit}>
                                Importar
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
