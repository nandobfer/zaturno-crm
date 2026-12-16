"use client"

import { useEffect, useState } from "react"
import { guideTarget } from "@/features/guides/catalog/targets"
import { EMBEDDED_SIGNUP_OPEN_PARAM, EMBEDDED_SIGNUP_OPEN_VALUE } from "@/features/whatsapp/embedded-signup/types"
import { useEmbeddedSignupConfig } from "../../../hooks/useWhatsAppSettings"
import { EmbeddedSignupDialog } from "./EmbeddedSignupDialog"
import { MetaConnectButton } from "./MetaConnectButton"
import { useEmbeddedSignup } from "./useEmbeddedSignup"
import { useFacebookSdk } from "./useFacebookSdk"

/** Tirou o `?conectar=meta` da URL (link do assistente)? Abre o diálogo uma vez e limpa o parâmetro. */
function consumeOpenParam(): boolean {
    const url = new URL(window.location.href)
    if (url.searchParams.get(EMBEDDED_SIGNUP_OPEN_PARAM) !== EMBEDDED_SIGNUP_OPEN_VALUE) return false
    url.searchParams.delete(EMBEDDED_SIGNUP_OPEN_PARAM)
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`)
    return true
}

/**
 * "Conectar com a Meta" (Cadastro incorporado, ZC-81) no cabeçalho de "Números da empresa": o botão (azul da Meta, com a logo) abre
 * o `FB.login` no próprio clique e o diálogo acompanha a conexão. O SDK só carrega aqui, com o App ID, o Config ID e a
 * versão da integração Meta. Sem a integração configurada, o botão fica desabilitado com o motivo.
 */
export function EmbeddedSignupButton() {
    const info = useEmbeddedSignupConfig()
    const config = info.data?.config ?? null
    const sdk = useFacebookSdk(config?.disponivel ? config.appId : null, config?.sdkVersion ?? "")
    const flow = useEmbeddedSignup(config?.configId ?? null)
    const [open, setOpen] = useState(false)
    const ready = sdk === "pronto" && Boolean(config?.disponivel)

    // Depois da hidratação (o servidor não vê a URL do navegador): abre no próximo ciclo para não divergir do HTML.
    useEffect(() => {
        if (!consumeOpenParam()) return
        const timer = window.setTimeout(() => setOpen(true), 0)
        return () => window.clearTimeout(timer)
    }, [])

    const launch = () => {
        setOpen(true)
        flow.launch()
    }

    const close = () => {
        setOpen(false)
        flow.reset()
    }

    const reason = info.isError
        ? "Não foi possível consultar a configuração do Cadastro incorporado. Recarregue a página e tente de novo."
        : config && !config.disponivel
          ? config.motivo
          : sdk === "erro"
            ? "Não foi possível carregar o SDK da Meta. Recarregue a página e tente de novo."
            : null

    return (
        <>
            <MetaConnectButton onClick={launch} disabled={!ready} title={reason ?? undefined} aria-describedby={reason ? "embedded-signup-reason" : undefined} {...guideTarget("whatsapp.numeros.conectar_meta")} />
            {reason && (
                <p id="embedded-signup-reason" className="basis-full text-right text-xs text-muted-foreground">
                    {reason}
                </p>
            )}
            <EmbeddedSignupDialog open={open} state={flow.state} ready={ready} reason={reason} onLaunch={flow.launch} onCancel={flow.reset} onStateChange={flow.setState} onClose={close} onRestart={flow.restart} />
        </>
    )
}
