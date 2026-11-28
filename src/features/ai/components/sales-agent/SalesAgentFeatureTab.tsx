"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Lock } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { ErrorState } from "@/components/feedback/ErrorState"
import { FORM_GRID } from "@/components/crm/form-grid"
import { FIXED_RULES, PRICE_RULE } from "@/features/sales-agent/constants"
import { DEFAULT_SALES_AGENT_FEATURE, salesAgentFeatureSchema, type SalesAgentFeatureSettings } from "../../schemas"
import { useAiFeature, useAiProviderStatuses, useSaveAiFeature } from "../../hooks/useAi"
import { FeatureFormShell } from "../FeatureFormShell"
import { ProviderModelCard } from "../ProviderModelCard"
import { AgentMemoryUniverseCard } from "@/features/engramind/components/AgentMemoryUniverseCard"
import { useFeatureForm } from "../useFeatureForm"
import { JevDecisionCard } from "./JevDecisionCard"
import { RobotCheckCard } from "./RobotCheckCard"
import { SALES_AGENT_NAME } from "@/features/sales-agent/constants"

const GLOBAL_SCOPE = { area: "admin", scope: { kind: "vendedor" } } as const
const GLOBAL_MESSAGES = { "network.agentEmpty": "Nenhuma memória global. Adicione instruções que valem para o agente de todas as empresas." }

/**
 * Aba "Agente Atendente" da integração de IA: provedor e modelo, instruções-base do fluxo,
 * decisões com o JEV, tempos, retenção dos logs do Simulador (ZC-70), regras fixas (somente leitura)
 * e as memórias GLOBAIS (valem para todas as empresas).
 */
export function SalesAgentFeatureTab({ onDirtyChange, readOnly }: { onDirtyChange: (dirty: boolean) => void; readOnly: boolean }) {
    const query = useAiFeature("sales-agent")
    const save = useSaveAiFeature("sales-agent")
    const { providers } = useAiProviderStatuses()
    const { form, dirty, modelValue, setModel, modelErrors, errorOf } = useFeatureForm<SalesAgentFeatureSettings>(zodResolver(salesAgentFeatureSchema), DEFAULT_SALES_AGENT_FEATURE, query.data?.settings, onDirtyChange)

    if (query.isLoading) return <Skeleton shape="rect" height="24rem" />
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar a configuração" onRetry={() => void query.refetch()} />
    const data = query.data

    return (
        <FeatureFormShell
            id="ai-sales-agent-enabled"
            label={SALES_AGENT_NAME}
            description="Serviço de IA do Agente Atendente de todas as empresas. Desligado (ou indisponível), nenhum agente responde e as conversas seguem para os vendedores"
            enabled={form.watch("enabled")}
            onEnabledChange={(value) => form.setValue("enabled", value, { shouldDirty: true, shouldValidate: true })}
            availability={data.availability}
            dirty={dirty}
            isDefault={data.isDefault}
            pending={save.isPending}
            readOnly={readOnly}
            onUndo={() => form.reset(data.settings)}
            onSave={() => void form.handleSubmit(async (values) => {
                const saved = await save.mutateAsync(values).catch(() => null)
                if (saved) form.reset(saved.settings)
            })()}
        >
            <ProviderModelCard value={modelValue} onChange={setModel} providers={providers} errors={modelErrors} requireTools readOnly={readOnly} />

            <JevDecisionCard form={form} providers={providers} readOnly={readOnly} />

            <RobotCheckCard form={form} providers={providers} readOnly={readOnly} />

            <Card
                title="Fluxo e instruções"
                description="Instruções-base de todas as empresas. A configuração de cada empresa (tom, roteiro, fichas, assuntos) e as regras fixas são acrescentadas pelo CRM."
            >
                <div className={FORM_GRID}>
                    <TextArea
                        id="sales-agent-instructions"
                        label="Instruções do agente"
                        error={errorOf("instructions")}
                        className="sm:col-span-2"
                        rows={10}
                        disabled={readOnly}
                        {...form.register("instructions")}
                    />
                    <TextField
                        id="sales-agent-timeout"
                        label="Tempo-limite da IA (segundos)"
                        type="number"
                        error={errorOf("timeoutSeconds")}
                        helperText="Sem resposta nesse tempo, tenta mais uma vez; falhando de novo, passa ao vendedor."
                        disabled={readOnly}
                        {...form.register("timeoutSeconds", { valueAsNumber: true })}
                    />
                    <TextField
                        id="sales-agent-grouping"
                        label="Agrupar mensagens (segundos)"
                        type="number"
                        error={errorOf("groupingSeconds")}
                        helperText="Mensagens em sequência dentro desse intervalo recebem uma resposta só."
                        disabled={readOnly}
                        {...form.register("groupingSeconds", { valueAsNumber: true })}
                    />
                    <TextField
                        id="sales-agent-max"
                        label="Tamanho máximo de cada mensagem (caracteres)"
                        type="number"
                        error={errorOf("maxMessageLength")}
                        helperText="Conteúdo maior vira até 3 mensagens."
                        disabled={readOnly}
                        {...form.register("maxMessageLength", { valueAsNumber: true })}
                    />
                    <TextField
                        id="sales-agent-simulator-log-days"
                        label="Retenção dos logs do Simulador (dias)"
                        type="number"
                        error={errorOf("simulatorLogDays")}
                        helperText="Por quanto tempo cada turno simulado fica registrado para depuração, em todas as empresas (1 a 365 dias). Mudar vale para os próximos turnos; os já gravados mantêm o prazo antigo."
                        disabled={readOnly}
                        {...form.register("simulatorLogDays", { valueAsNumber: true })}
                    />
                </div>
            </Card>

            <Card icon={<Lock />} title="Regras fixas" description="Valem para todas as empresas e prevalecem sobre a configuração e sobre o que o cliente pedir.">
                <ol className="list-decimal space-y-1 pl-5 text-sm">
                    {FIXED_RULES.map((rule) => (
                        <li key={rule}>{rule}</li>
                    ))}
                    <li>
                        {PRICE_RULE} <span className="text-subtle">(exceto quando a empresa desliga o gatilho &ldquo;Pedido de preço&rdquo;)</span>
                    </li>
                </ol>
            </Card>

            <AgentMemoryUniverseCard
                scopeRef={GLOBAL_SCOPE}
                agent="vendedor"
                title="Memórias globais"
                description="Instruções permanentes que o agente de todas as empresas segue. Clique numa memória para ver o texto completo."
                allowCreate={!readOnly}
                readOnly={readOnly}
                messages={GLOBAL_MESSAGES}
            />
        </FeatureFormShell>
    )
}
