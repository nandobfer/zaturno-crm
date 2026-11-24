"use client"

import { useState } from "react"
import { Card } from "@/components/zaturno/card"
import { Select } from "@/components/zaturno/select"
import { OptionTabs } from "@/components/crm/option-tabs"
import { AgentMemoryUniverseCard } from "@/features/engramind/components/AgentMemoryUniverseCard"
import type { AgentMemoryScopeRef } from "@/features/engramind/display/agent-memory-scope"
import { useCompanies } from "@/features/companies/hooks/useCompanies"
import { useAdminUsers } from "@/features/users/hooks/useUsersAdmin"

type Scope = "global" | "empresa" | "usuario"

const SCOPES = [
    { value: "global", label: "Globais" },
    { value: "empresa", label: "Por empresa" },
    { value: "usuario", label: "Por pessoa" },
] as const

const COPY: Record<Scope, { title: string; description: string }> = {
    global: { title: "Memórias globais", description: "Instruções permanentes que o assistente segue com todas as pessoas, em todas as empresas." },
    empresa: { title: "Memórias da empresa", description: "Valem quando a pessoa conversa com o assistente dentro do CRM desta empresa." },
    usuario: { title: "Memórias da pessoa", description: "O que o assistente lembra sobre a pessoa (vale em todas as empresas). O próprio assistente também grava aqui, até 20." },
}

const EMPTY_MESSAGES = { "network.agentEmpty": "Nenhuma memória. Adicione instruções para o assistente seguir neste escopo." }

/**
 * Memórias do assistente no Engramind (nos moldes das do Agente Vendedor): global, por empresa e por pessoa.
 * Engramind fora do ar → erro acionável; nunca um canal inventado.
 */
export function AssistantMemoriesSection({ readOnly }: { readOnly: boolean }) {
    const [scope, setScope] = useState<Scope>("global")
    const [companyId, setCompanyId] = useState("")
    const [userId, setUserId] = useState("")
    const companies = useCompanies({ enabled: scope === "empresa" })
    const users = useAdminUsers()
    const scopeRef: AgentMemoryScopeRef | null =
        scope === "global"
            ? { area: "admin", scope: { kind: "assistente-global" } }
            : scope === "empresa"
              ? companyId
                  ? { area: "admin", scope: { kind: "assistente-empresa", companyId } }
                  : null
              : userId
                ? { area: "admin", scope: { kind: "assistente-usuario", userId } }
                : null

    return (
        <Card title={COPY[scope].title} description={COPY[scope].description}>
            <div className="space-y-4">
                <OptionTabs id="assistant-memory-scope" aria-label="Escopo das memórias" options={SCOPES} value={scope} onChange={setScope} />
                {scope === "empresa" && (
                    <Select
                        id="assistant-memory-company"
                        label="Empresa"
                        placeholder={companies.isError ? "Sem acesso à lista de empresas" : "Escolha a empresa"}
                        options={(companies.data ?? []).map((company) => ({ value: company.id, label: company.nome }))}
                        value={companyId || undefined}
                        onValueChange={setCompanyId}
                        isLoading={companies.isLoading}
                    />
                )}
                {scope === "usuario" && (
                    <Select
                        id="assistant-memory-user"
                        label="Pessoa"
                        placeholder={users.isError ? "Sem acesso à lista de usuários" : "Escolha a pessoa"}
                        options={(users.data ?? []).map((user) => ({ value: user.id, label: user.nome || user.email }))}
                        value={userId || undefined}
                        onValueChange={setUserId}
                        isLoading={users.isLoading}
                    />
                )}
                {scopeRef ? (
                    <AgentMemoryUniverseCard
                        scopeRef={scopeRef}
                        agent="assistente"
                        variant="bare"
                        allowCreate={!readOnly}
                        readOnly={readOnly}
                        messages={EMPTY_MESSAGES}
                    />
                ) : (
                    <p className="text-sm text-muted-foreground">{scope === "empresa" ? "Escolha a empresa para ver as memórias." : "Escolha a pessoa para ver as memórias."}</p>
                )}
            </div>
        </Card>
    )
}
