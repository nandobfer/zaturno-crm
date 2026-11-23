"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { companySlugOfPath } from "@/features/users/hooks/useCurrentUser"
import { useAssistantUi } from "@/features/assistant/components/AssistantUiProvider"
import { openAssistantTab } from "@/features/assistant/hooks/useAssistantTabs"
import { routeHref } from "../catalog/routes"
import { GUIDE_PREVIEW_PARAM, GUIDE_PREVIEW_STORAGE_PREFIX } from "../constants"
import { guideContentSchema, type GuideAction } from "../schemas"
import type { GuideRuntimeDto } from "../types"
import { matchGuideRoute } from "../utils/route-match"
import { useFetchRuntimeGuide, useGuideForRoute, useMarkGuideOpened } from "./useGuideRuntime"

export interface ActiveGuide {
    guide: GuideRuntimeDto
    sessionId: string | null
    preview: boolean
    /** Muda a cada abertura: reinicia o tocador no 1º passo. */
    nonce: number
}

/** Prévia do editor: o conteúdo vem do `localStorage` (gravado pela aba do editor), sem marcar "já viu" nem sessão. */
export function readPreview(nonce: string): GuideRuntimeDto | null {
    try {
        const raw = window.localStorage.getItem(`${GUIDE_PREVIEW_STORAGE_PREFIX}${nonce}`)
        if (!raw) return null
        const parsed = JSON.parse(raw) as { rota?: unknown; conteudo?: unknown }
        const conteudo = guideContentSchema.safeParse(parsed.conteudo)
        if (!conteudo.success || typeof parsed.rota !== "string") return null
        return { id: "preview", rota: parsed.rota, versao: 0, conteudo: conteudo.data }
    } catch {
        return null
    }
}

/**
 * Orquestra o guia na tela (ZC-24): exibição automática na primeira visita, botão de ação que navega SEM fechar
 * (passa ao guia ativo do destino; sem guia lá, continua no mesmo passo), troca para o guia ainda não visto quando a
 * pessoa navega com o guia aberto, reabertura pela lista de sessões (leva à rota do guia, 1º passo da versão ativa)
 * e a prévia do editor. `ready`: o painel tem como aparecer (status do assistente carregado); antes disso nada abre
 * sozinho, para o "já viu" só ser gravado quando o guia aparece de fato.
 */
export function useGuideHost(ready: boolean) {
    const pathname = usePathname()
    const router = useRouter()
    const searchParams = useSearchParams()
    const ui = useAssistantUi()
    const slug = companySlugOfPath(pathname)
    const previewNonce = searchParams?.get(GUIDE_PREVIEW_PARAM) ?? null
    const current = useGuideForRoute(pathname, slug, !previewNonce)
    const mark = useMarkGuideOpened()
    const fetchRuntime = useFetchRuntimeGuide()
    const [active, setActive] = useState<ActiveGuide | null>(null)
    const dismissed = useRef(new Set<string>())
    const follow = useRef(false)
    const pendingOpen = useRef<GuideRuntimeDto | null>(null)
    const { mutate: markOpened } = mark

    const open = useCallback(
        (guide: GuideRuntimeDto, options: { preview?: boolean } = {}) => {
            const preview = Boolean(options.preview)
            setActive({ guide, sessionId: null, preview, nonce: Date.now() })
            if (preview) return
            markOpened(
                { id: guide.id, versao: guide.versao, slug },
                {
                    onSuccess: ({ sessaoId }) => {
                        // A sessão do guia também vira aba do chat (a lista de sessões já é invalidada pela mutação).
                        openAssistantTab(sessaoId)
                        setActive((value) => (value && value.guide.id === guide.id ? { ...value, sessionId: sessaoId } : value))
                    },
                },
            )
        },
        [markOpened, slug],
    )

    // Prévia aberta pelo editor: o conteúdo vem da outra aba; fechar a prévia só esconde nesta aba.
    const previewGuide = useMemo(() => (previewNonce && typeof window !== "undefined" ? readPreview(previewNonce) : null), [previewNonce])
    const [previewClosed, setPreviewClosed] = useState(false)
    useEffect(() => {
        if (previewNonce && !previewGuide) toast.error("Não encontrei a prévia. Abra de novo pelo editor do guia.")
    }, [previewNonce, previewGuide])

    const close = useCallback(() => {
        if (previewGuide) setPreviewClosed(true)
        setActive((value) => {
            if (value) dismissed.current.add(value.guide.id)
            return null
        })
    }, [previewGuide])

    // Abrir o chat (botão do assistente, atalho ou "Voltar à conversa") fecha o guia: o chat normal aparece sozinho.
    const chatOpen = ui?.chatOpen ?? false
    const wasChatOpen = useRef(chatOpen)
    useEffect(() => {
        const opened = chatOpen && !wasChatOpen.current
        wasChatOpen.current = chatOpen
        if (opened) close()
    }, [chatOpen, close])

    // Exibição automática, troca ao navegar com o guia aberto e o botão de ação.
    const data = current.data
    const loaded = current.isSuccess && !current.isFetching
    useEffect(() => {
        if (!ready || !loaded || previewNonce) return
        const guide = data?.guia ?? null
        const followed = follow.current
        follow.current = false
        if (!guide) return
        if (active && active.guide.id === guide.id) return
        if (active && active.preview) return
        if (followed || (data?.exibirAgora && !dismissed.current.has(guide.id))) open(guide)
        // `active` lido no momento da chegada dos dados da nova rota.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready, loaded, data, previewNonce, open])

    // Reabrir pela lista de sessões do assistente.
    const request = ui?.guideRequest ?? null
    useEffect(() => {
        if (!request) return
        let cancelled = false
        void fetchRuntime(request.guideId)
            .then((guide) => {
                if (cancelled) return
                if (matchGuideRoute(pathname)?.padrao === guide.rota) return open(guide)
                const href = routeHref(guide.rota, slug)
                if (!href) return void toast.info("Abra uma empresa para ver este guia na tela.")
                pendingOpen.current = guide
                router.push(href)
            })
            .catch(() => !cancelled && toast.error("Este guia não está mais disponível."))
        return () => {
            cancelled = true
        }
        // Só o pedido (nonce) dispara a reabertura.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [request?.nonce])

    useEffect(() => {
        const pending = pendingOpen.current
        if (pending && matchGuideRoute(pathname)?.padrao === pending.rota) {
            pendingOpen.current = null
            open(pending)
        }
    }, [pathname, open])

    const runAction = useCallback(
        (action: GuideAction) => {
            const href = routeHref(action.destino, slug, action.complemento)
            if (!href) return void toast.info("Abra uma empresa para seguir por aqui.")
            // Mesma tela (só muda a query): não há guia novo para seguir.
            follow.current = href.split("?")[0] !== pathname
            router.push(href)
        },
        [router, slug, pathname],
    )

    const shown: ActiveGuide | null = previewGuide && !previewClosed ? { guide: previewGuide, sessionId: null, preview: true, nonce: 0 } : active
    return { active: shown, open, close, runAction, slug }
}
