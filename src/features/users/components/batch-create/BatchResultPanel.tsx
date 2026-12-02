"use client"

import { useState } from "react"
import Link from "next/link"
import { CheckCircle2, MailCheck, RotateCcw } from "lucide-react"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { toast } from "sonner"
import type { BatchCreateInput } from "../../schemas"
import type { BatchResultDto } from "../../services/batch-create-service"
import { useRetryBatch } from "../../hooks/useBatchCreate"
import { BatchPasswordsList } from "./BatchPasswordsList"

interface BatchResultPanelProps {
    result: BatchResultDto
    /** Os acessos do envio, reaproveitados no "Tentar de novo". */
    input: BatchCreateInput
    onRestart: () => void
}

function EmailList({ emails }: { emails: readonly string[] }) {
    return (
        <details className="mt-1 text-xs">
            <summary className="cursor-pointer select-none">Ver os e-mails</summary>
            <ul className="mt-1 max-h-48 space-y-0.5 overflow-auto font-mono">
                {emails.map((email) => (
                    <li key={email}>{email}</li>
                ))}
            </ul>
        </details>
    )
}

/**
 * Resultado do cadastro em lote. Fica na tela (não é um toast que some): as senhas temporárias de
 * quem foi criado (uma única vez), quem não foi cadastrado, por quê e o "Tentar de novo" só para essas pessoas.
 */
export function BatchResultPanel({ result, input, onRestart }: BatchResultPanelProps) {
    const retry = useRetryBatch()
    const [criados, setCriados] = useState(result.criados)
    const [falhos, setFalhos] = useState(result.falhos)
    const [jaCadastrados, setJaCadastrados] = useState(0)
    const motivos = [...new Set(falhos.map((item) => item.motivo))]
    const convidados = criados.filter((item) => item.convite).length

    const tentarDeNovo = async () => {
        const pessoas = falhos.map(({ nome, email, telefone }) => ({ nome, email, telefone }))
        const res = await retry.mutateAsync({ pessoas, cargos: input.cargos, empresas: input.empresas, acesso: input.acesso }).catch(() => null)
        if (!res) return
        setCriados((atuais) => [...atuais, ...res.criados])
        setFalhos(res.falhos)
        setJaCadastrados((total) => total + res.jaCadastrados.length)
        const feitos = res.criados.length
        if (res.falhos.length === 0 && feitos > 0) toast.success(`${feitos} pessoa(s) cadastrada(s)`)
    }

    return (
        <Card title={falhos.length > 0 ? "Cadastro feito, com pendências" : "Pronto"} headingLevel={2} description="O que aconteceu com cada pessoa da lista.">
            <div className="flex flex-col gap-4 text-sm">
                <p className="flex items-start gap-2" data-testid="lote-resumo">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                    <span>
                        <strong>{criados.length}</strong> usuário(s) cadastrado(s).
                    </span>
                </p>

                {convidados > 0 && (
                    <Alert appearance="information" title={`Convite por e-mail em envio para ${convidados} pessoa(s)`}>
                        <p className="flex items-start gap-2" data-testid="lote-convites">
                            <MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                                Os e-mails saem em segundo plano, com o link para cada pessoa definir a própria senha. Quem não receber aparece como “Aguardando definir senha” na lista de
                                usuários, com “Reenviar convite”.
                            </span>
                        </p>
                    </Alert>
                )}

                <BatchPasswordsList criados={criados} />

                {falhos.length > 0 && (
                    <Alert
                        appearance="warning"
                        title={`${falhos.length} pessoa(s) não foram cadastradas`}
                        actions={
                            <Button iconBefore={RotateCcw} onClick={() => void tentarDeNovo()} isLoading={retry.isPending}>
                                Tentar de novo ({falhos.length})
                            </Button>
                        }
                    >
                        <p>Motivo: {motivos.join(" ")}</p>
                        <EmailList emails={falhos.map((item) => `${item.email} — ${item.motivo}`)} />
                    </Alert>
                )}

                {jaCadastrados > 0 && <p className="text-xs text-muted-foreground">{jaCadastrados} não foram cadastradas de novo: já estavam no CRM.</p>}

                {result.ignorados.length > 0 && (
                    <div>
                        <p className="font-medium">Ficaram de fora ({result.ignorados.length})</p>
                        <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                            {result.ignorados.map((item) => (
                                <li key={`${item.linha}-${item.original}`}>
                                    <span className="font-mono">Linha {item.linha}: {item.original}</span> — {item.motivo}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                <div className="flex flex-wrap gap-2">
                    <Button appearance="primary" asChild>
                        <Link href="/administracao/usuarios">Ver usuários</Link>
                    </Button>
                    <Button onClick={onRestart}>Cadastrar outra lista</Button>
                </div>
            </div>
        </Card>
    )
}
