"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Checkbox } from "@/components/zaturno/checkbox"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { AuthHeading } from "@/features/auth/components/AuthHeading"
import { signOut } from "@/features/auth/session-client"
import { LEGAL_VERSION_OUTDATED_CODE } from "../constants"
import { useAcceptLegal, useMyLegal } from "../hooks/useLegal"
import { formatLegalDateTime } from "../utils/format"
import { LegalTexts } from "./LegalTexts"

/**
 * Aceite obrigatório (ZC-9, cópia do Ciliar): no primeiro acesso depois do cadastro pelo Google e a cada nova versão
 * publicada, a pessoa só pode aceitar ou sair. Usa a moldura da entrada. Aceito, o servidor libera as telas e as APIs.
 */
export function TermsAcceptanceScreen() {
    const router = useRouter()
    const query = useMyLegal()
    const accept = useAcceptLegal()
    const [agreed, setAgreed] = useState(false)
    const nothingToAccept = Boolean(query.data) && !query.data!.aceiteNecessario
    // Já aceita (outra aba) ou sem versão publicada: relê a página e o bloqueio some.
    useEffect(() => {
        if (nothingToAccept) router.refresh()
    }, [nothingToAccept, router])

    const vigente = query.data?.vigente ?? null
    const renewal = query.data?.versaoAceita !== null && query.data?.versaoAceita !== undefined

    const submit = () => {
        if (!vigente) return
        accept.mutate(vigente.versao, {
            onSuccess: () => {
                toast.success("Termos aceitos")
                router.refresh()
            },
            onError: (error) => {
                toast.error(apiErrorMessage(error, "Não foi possível registrar o aceite"))
                if (apiErrorCode(error) === LEGAL_VERSION_OUTDATED_CODE) {
                    setAgreed(false)
                    void query.refetch()
                }
            },
        })
    }

    return (
        <AuthLayout>
            <AnimatePresence mode="wait" initial={false}>
                {query.isPending ? (
                    <motion.div key="loading" role="status" aria-label="Carregando termos">
                        <Skeleton shape="rect" height="24rem" />
                    </motion.div>
                ) : query.isError || !vigente ? (
                    <motion.div key="error">
                        <ErrorState title="Não foi possível carregar os termos" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                    </motion.div>
                ) : (
                    <motion.section key={`v-${vigente.versao}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} aria-labelledby="terms-acceptance-title" className="flex flex-col gap-300">
                        <AuthHeading
                            title={<span id="terms-acceptance-title">{renewal ? "Os termos foram atualizados" : "Termos de uso e privacidade"}</span>}
                            subtitle={renewal ? "Uma nova versão foi publicada. Leia e aceite para continuar." : "Para continuar, leia e aceite os termos de uso e a política de privacidade."}
                        />
                        <p className="text-body-small text-subtle">
                            Versão {vigente.versao}, publicada em {formatLegalDateTime(vigente.publicadoEm)}.
                        </p>
                        <LegalTexts termosDeUso={vigente.termosDeUso} politicaPrivacidade={vigente.politicaPrivacidade} scrollable />
                        <Checkbox
                            id="terms-acceptance-agree"
                            checked={agreed}
                            disabled={accept.isPending}
                            onCheckedChange={(checked) => setAgreed(checked === true)}
                            label={`Li e aceito os termos de uso e a política de privacidade (versão ${vigente.versao}).`}
                        />
                        <div className="flex flex-wrap justify-end gap-100">
                            <Button type="button" appearance="subtle" iconBefore="log-out" disabled={accept.isPending} onClick={() => void signOut()}>
                                Sair
                            </Button>
                            <Button type="button" appearance="primary" disabled={!agreed} isLoading={accept.isPending} onClick={submit}>
                                Aceitar e continuar
                            </Button>
                        </div>
                    </motion.section>
                )}
            </AnimatePresence>
        </AuthLayout>
    )
}
