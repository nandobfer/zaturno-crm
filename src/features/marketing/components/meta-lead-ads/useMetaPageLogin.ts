"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { apiErrorMessage } from "@/lib/api"
import { useFacebookSdk } from "@/features/settings/components/whatsapp/embedded-signup/useFacebookSdk"
import { useCompleteAuthorization, useStartAuthorization } from "../../hooks/useMetaLeadAds"
import type { AuthorizedPageDto, LeadAdsLoginConfigDto } from "../../meta-lead-ads/types"

/**
 * Autorização da Meta para as páginas (ZC-96). A sessão é aberta antes, para o `FB.login` rodar direto no clique (fora
 * dele o navegador bloqueia a janela); cada sessão serve para uma tentativa só.
 */
export type PageLoginState = { fase: "preparando" } | { fase: "pronto" } | { fase: "aguardando" } | { fase: "conferindo" } | { fase: "paginas"; sessaoId: string; paginas: AuthorizedPageDto[] } | { fase: "falha"; mensagem: string }

const SDK_FAILED = "Não foi possível carregar a conexão da Meta. Libere o Facebook no bloqueador do navegador e recarregue a página."
const CANCELLED = "A janela da Meta foi fechada antes de concluir."

export function useMetaPageLogin(login: LeadAdsLoginConfigDto) {
    const sdk = useFacebookSdk(login.appId, login.sdkVersion)
    const { mutateAsync: start } = useStartAuthorization()
    const { mutateAsync: complete } = useCompleteAuthorization()
    const [state, setState] = useState<PageLoginState>({ fase: "preparando" })
    const session = useRef<string | null>(null)
    const mounted = useRef(true)

    const prepare = useCallback(async () => {
        session.current = null
        try {
            const { sessaoId } = await start()
            if (!mounted.current) return
            session.current = sessaoId
            setState({ fase: "pronto" })
        } catch (error) {
            if (mounted.current) setState({ fase: "falha", mensagem: apiErrorMessage(error, "Não foi possível iniciar a conexão.") })
        }
    }, [start])

    useEffect(() => {
        mounted.current = true
        // eslint-disable-next-line react-hooks/set-state-in-effect -- o estado só muda depois da resposta do servidor
        void prepare()
        return () => {
            mounted.current = false
        }
    }, [prepare])

    const finish = async (sessaoId: string, code: string) => {
        setState({ fase: "conferindo" })
        try {
            const paginas = await complete({ sessaoId, code })
            if (mounted.current) setState({ fase: "paginas", sessaoId, paginas })
        } catch (error) {
            if (mounted.current) setState({ fase: "falha", mensagem: apiErrorMessage(error, "Não foi possível conferir a autorização.") })
        }
    }

    const open = () => {
        const sessaoId = session.current
        if (!window.FB || !sessaoId || !login.configId) return
        session.current = null
        setState({ fase: "aguardando" })
        // O SDK recusa callback `async`: a função é síncrona e o trabalho segue numa promise solta.
        window.FB.login(
            (response) => {
                if (!mounted.current) return
                const code = response?.authResponse?.code
                if (code) void finish(sessaoId, code)
                else setState({ fase: "falha", mensagem: CANCELLED })
            },
            { config_id: login.configId, response_type: "code", override_default_response_type: true },
        )
    }

    const retry = () => {
        setState({ fase: "preparando" })
        void prepare()
    }

    const current: PageLoginState = sdk === "erro" ? { fase: "falha", mensagem: SDK_FAILED } : state.fase === "pronto" && sdk !== "pronto" ? { fase: "preparando" } : state
    return { state: current, open, retry, canRetry: sdk !== "erro" }
}
