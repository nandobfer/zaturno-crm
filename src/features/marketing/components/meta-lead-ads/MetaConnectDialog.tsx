"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Plug } from "lucide-react"
import { toast } from "sonner"
import { tabSwap } from "@/components/motion/presets"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { apiErrorMessage } from "@/lib/api"
import { useConnectPage } from "../../hooks/useMetaLeadAds"
import type { AuthorizedPageDto, LeadAdsLoginConfigDto } from "../../meta-lead-ads/types"
import { useMetaPageLogin } from "./useMetaPageLogin"

export function MetaConnectDialog({ login, onClose }: { login: LeadAdsLoginConfigDto; onClose: () => void }) {
    const { state, open, retry, canRetry } = useMetaPageLogin(login)
    const waiting = state.fase === "preparando" || state.fase === "aguardando" || state.fase === "conferindo"
    return (
        <Modal
            open
            onOpenChange={(next) => !next && onClose()}
            icon={Plug}
            title="Conectar página da Meta"
            description="Entre com a conta que administra a página e libere o acesso aos leads."
            footer={
                <>
                    <Button type="button" onClick={onClose}>
                        Fechar
                    </Button>
                    {state.fase === "falha" && canRetry && (
                        <Button type="button" appearance="primary" onClick={retry}>
                            Tentar de novo
                        </Button>
                    )}
                    {(state.fase === "pronto" || waiting) && (
                        <Button type="button" appearance="primary" isLoading={waiting} onClick={open}>
                            Entrar com a Meta
                        </Button>
                    )}
                </>
            }
        >
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={state.fase === "paginas" || state.fase === "falha" ? state.fase : "entrar"} variants={tabSwap} initial="hidden" animate="visible" exit="exit">
                    {state.fase === "falha" ? (
                        <Alert appearance="danger" isAnnounced>
                            {state.mensagem}
                        </Alert>
                    ) : state.fase === "paginas" ? (
                        <PagePicker sessaoId={state.sessaoId} pages={state.paginas} />
                    ) : (
                        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                            <li>Escolha na janela da Meta as páginas que o Zaturno pode ler.</li>
                            <li>Depois, conecte aqui cada página que esta empresa vai usar.</li>
                            <li>Nenhum formulário é ativado sozinho.</li>
                        </ul>
                    )}
                </motion.div>
            </AnimatePresence>
        </Modal>
    )
}

function PagePicker({ sessaoId, pages }: { sessaoId: string; pages: AuthorizedPageDto[] }) {
    return (
        <ul className="space-y-2" aria-label="Páginas liberadas">
            {pages.map((page) => (
                <PageOption key={page.pageId} page={page} sessaoId={sessaoId} />
            ))}
        </ul>
    )
}

function PageOption({ page, sessaoId }: { page: AuthorizedPageDto; sessaoId: string }) {
    const connect = useConnectPage()
    const run = () =>
        connect.mutate(
            { sessaoId, pageId: page.pageId },
            { onSuccess: () => void toast.success(`Página ${page.nome} conectada`), onError: (error) => void toast.error(apiErrorMessage(error, "Não foi possível conectar a página.")) },
        )
    return (
        <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
            <span className="min-w-0 text-sm font-medium wrap-anywhere">{page.nome}</span>
            {connect.isSuccess ? (
                <span className="text-xs text-muted-foreground" role="status">
                    Conectada
                </span>
            ) : (
                <Button type="button" size="sm" appearance="primary" isLoading={connect.isPending} onClick={run}>
                    {page.conectada ? "Reconectar" : "Conectar"}
                </Button>
            )}
        </li>
    )
}
