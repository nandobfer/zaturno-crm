"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useNavigationGuardRegistry } from "../components/NavigationGuardProvider"
import { guardedLinkTarget } from "../utils/guard-link"

interface UseUnsavedChangesGuardOptions {
    /** Há algo diferente do que está salvo. */
    dirty: boolean
    /** Desligado em telas somente leitura. */
    enabled?: boolean
    /** Desfaz as alterações (volta aos valores salvos). */
    onDiscard: () => void
    /** Salva antes de sair; `false` (erro de validação ou do servidor) mantém a pessoa na tela. */
    onSave?: () => Promise<boolean>
}

/**
 * Protege a tela contra a perda de alterações não salvas em qualquer forma de sair: ações da
 * própria tela (`guard`, ex.: trocar de aba), cliques em links (menu lateral, voltar, seletor de
 * empresa), navegação por código (`useGuardedNavigation`) e o voltar do navegador. Fechar ou
 * recarregar a aba usa o aviso nativo (`beforeunload`).
 *
 * Voltar do navegador: com alterações, a mesma URL é empilhada uma vez no histórico (sentinela).
 * O voltar consome a sentinela sem sair da tela e abre o aviso; continuar editando a empilha de
 * novo; descartar/salvar segue com `history.back()`. A sentinela só existe enquanto há alteração
 * (ZC-59): a tela que fica limpa sem sair (salvou e ficou, desfez a edição) a tira do histórico, e
 * `settle` a tira antes de reescrever a entrada atual (trocar de aba, `router.replace` depois de salvar).
 */
export function useUnsavedChangesGuard({ dirty, enabled = true, onDiscard, onSave }: UseUnsavedChangesGuardOptions) {
    const router = useRouter()
    const registry = useNavigationGuardRegistry()
    const active = enabled && dirty
    const activeRef = useRef(active)
    const bypass = useRef(false)
    const sentinel = useRef(false)
    const sentinelHref = useRef<string | null>(null)
    const ignoredPop = useRef<(() => void) | null>(null)
    const pendingAction = useRef<(() => void) | null>(null)
    const [open, setOpen] = useState(false)
    const [saving, setSaving] = useState(false)
    const [revision, setRevision] = useState(0)

    // Layout effect: o clique em link (ouvinte nativo) pode chegar antes dos efeitos passivos.
    useLayoutEffect(() => {
        activeRef.current = active
        if (!active) bypass.current = false
    }, [active])

    const blocking = useCallback(() => activeRef.current && !bypass.current, [])

    /**
     * Tira a sentinela do histórico antes de seguir (evita uma entrada duplicada da tela). Quem chega com a remoção em
     * curso espera a mesma: um `replace` antes do fim do `history.back()` cairia na sentinela.
     */
    const dropping = useRef<Promise<void> | null>(null)
    const dropSentinel = useCallback((): Promise<void> => {
        if (dropping.current) return dropping.current
        if (!sentinel.current) return Promise.resolve()
        sentinel.current = false
        const promise = new Promise<void>((resolve) => {
            const done = () => {
                ignoredPop.current = null
                dropping.current = null
                resolve()
            }
            ignoredPop.current = done
            window.history.back()
            window.setTimeout(() => {
                if (ignoredPop.current === done) done()
            }, 400)
        })
        dropping.current = promise
        return promise
    }, [])

    const request = useCallback(
        (action: () => void) => {
            if (blocking()) {
                pendingAction.current = action
                setOpen(true)
            } else if (sentinel.current || dropping.current) void dropSentinel().then(action)
            else action()
        },
        [blocking, dropSentinel],
    )
    const requestRef = useRef(request)
    useLayoutEffect(() => {
        requestRef.current = request
    }, [request])

    /** Sem aviso: tira a sentinela (se houver) e roda a ação. */
    const settle = useCallback(
        (action: () => void) => {
            if (sentinel.current || dropping.current) void dropSentinel().then(action)
            else action()
        },
        [dropSentinel],
    )

    useEffect(() => registry.register({ request: (action) => requestRef.current(action), settle }), [registry, settle])

    useEffect(() => {
        if (!active || sentinel.current || bypass.current) return
        window.history.pushState(window.history.state, "", window.location.href)
        sentinel.current = true
        sentinelHref.current = window.location.href
    }, [active, revision])

    // Ficou limpa sem sair (salvou e ficou, desfez a edição): a sentinela não pode sobrar no histórico,
    // senão um toque no voltar "não faz nada". Só na mesma URL: depois de outra troca, quem trocou usa `settle`.
    useEffect(() => {
        if (active || !sentinel.current || pendingAction.current) return
        if (window.location.href !== sentinelHref.current) return
        void dropSentinel()
    }, [active, dropSentinel])

    useEffect(() => {
        if (!enabled) return
        const onClick = (event: MouseEvent) => {
            if (!blocking() && !sentinel.current && !dropping.current) return
            const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null
            const target = guardedLinkTarget(event, anchor, window.location)
            if (!target) return
            event.preventDefault()
            event.stopPropagation()
            requestRef.current(() => router.push(target))
        }
        const onPopState = () => {
            if (ignoredPop.current) return ignoredPop.current()
            if (!sentinel.current) return
            sentinel.current = false
            if (blocking()) {
                pendingAction.current = () => window.history.back()
                setOpen(true)
            } else window.history.back()
        }
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            if (!blocking()) return
            event.preventDefault()
            event.returnValue = ""
        }
        document.addEventListener("click", onClick, true)
        window.addEventListener("popstate", onPopState)
        window.addEventListener("beforeunload", onBeforeUnload)
        return () => {
            document.removeEventListener("click", onClick, true)
            window.removeEventListener("popstate", onPopState)
            window.removeEventListener("beforeunload", onBeforeUnload)
        }
    }, [enabled, blocking, router])

    const proceed = useCallback(async () => {
        const action = pendingAction.current
        pendingAction.current = null
        bypass.current = true
        setOpen(false)
        await dropSentinel()
        action?.()
    }, [dropSentinel])

    const onContinue = useCallback(() => {
        pendingAction.current = null
        setOpen(false)
        setRevision((value) => value + 1)
    }, [])

    const discard = useCallback(() => {
        onDiscard()
        void proceed()
    }, [onDiscard, proceed])

    const save = useCallback(async () => {
        if (!onSave) return
        setSaving(true)
        let ok = false
        try {
            ok = await onSave()
        } finally {
            setSaving(false)
        }
        if (ok) return void proceed()
        // Erro: o aviso fecha e a pessoa fica na tela, com os erros nos campos.
        onContinue()
    }, [onContinue, onSave, proceed])

    return {
        /** Executa a ação já ou depois do aviso, se houver alterações. */
        guard: request,
        /** Reescreve a entrada atual (ex.: `router.replace` para o item salvo) sem deixar a sentinela embaixo. */
        settle,
        dialog: { open, saving, onContinue, onDiscard: discard, onSave: onSave ? () => void save() : undefined },
    }
}
