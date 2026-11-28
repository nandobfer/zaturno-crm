"use client"

import { motion } from "framer-motion"
import { cardMotion, type Draft } from "@nandobfer/integracoes/react"
import type { IntegrationDetailDto } from "@nandobfer/integracoes"
import { Card } from "@/components/zaturno/card"
import { Lozenge } from "@/components/zaturno/lozenge"
import { guideTarget } from "@/features/guides/catalog/targets"
import { effectiveSignInMethods } from "@/features/auth/services/sign-in-methods"

/**
 * "Provedores de entrada" na Autenticação (ZC-71): como a tela de entrada fica com os interruptores e as credenciais
 * do rascunho. Ao menos um método fica ligado: sem o Google utilizável, e-mail e senha não desligam.
 */
export function AuthMethodsCard({ data, draft }: { data: IntegrationDetailDto; draft: Draft }) {
    const value = (key: string) => draft.publicValues[key] ?? data.publicValues[key]
    const clientId = String(value("clientId") ?? "").trim()
    const secret = draft.secrets.clientSecret
    const secretSet = secret?.action === "set" ? Boolean(secret.value.trim()) : secret?.action === "clear" ? false : Boolean(data.secrets.clientSecret?.configured)
    const methods = effectiveSignInMethods({ emailPasswordEnabled: value("emailPasswordEnabled") !== false, googleEnabled: value("googleEnabled") !== false, googleConfigured: Boolean(clientId && secretSet) })
    const googleState = value("googleEnabled") === false ? "Desligado" : methods.google ? "Ativo" : "Não configurado"

    return (
        <motion.div {...cardMotion} {...guideTarget("auth.provedores")}>
            <Card title="Provedores de entrada" description="O que a tela de entrada mostra com a configuração abaixo (depois de salvar).">
                <ul className="divide-y divide-default">
                    <li className="flex items-center justify-between gap-200 py-200">
                        <span className="font-medium">E-mail e senha</span>
                        <Lozenge appearance={methods.emailPassword ? "success" : "neutral"}>{methods.emailPassword ? "Ativo" : "Desligado"}</Lozenge>
                    </li>
                    <li className="flex items-center justify-between gap-200 py-200">
                        <span className="font-medium">Google</span>
                        <Lozenge appearance={methods.google ? "success" : googleState === "Desligado" ? "neutral" : "warning"}>{googleState}</Lozenge>
                    </li>
                </ul>
            </Card>
        </motion.div>
    )
}
