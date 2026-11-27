/** @vitest-environment happy-dom */

import React, { useState } from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("framer-motion", () => {
    const MOTION_PROPS = new Set(["initial", "animate", "exit", "variants", "transition", "whileTap", "layout"])
    const passthrough = (tag: string) =>
        function Motion({ children, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
            const domProps = Object.fromEntries(Object.entries(props).filter(([key]) => !MOTION_PROPS.has(key)))
            return React.createElement(tag, domProps, children)
        }
    return {
        AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
        useReducedMotion: () => false,
        motion: { div: passthrough("div"), p: passthrough("p"), button: passthrough("button"), span: passthrough("span") },
    }
})

import { SecretField } from "@/features/integrations/components/SecretField"
import { IntegrationStatusDot } from "@/features/integrations/components/IntegrationBadges"
import { switchScheduleType } from "@/features/integrations/components/ScheduleEditor"
import { buildIntegrationPatch } from "@/features/integrations/components/IntegrationDetailPage"
import { MANAGED_SWAGGER_DESCRIPTION, SwaggerDocsField } from "@/features/integrations/components/SwaggerDocsField"
import { formatTestEvent } from "@/features/integrations/components/IntegrationTestDialog"
import { parseNdjsonChunk } from "@/features/integrations/hooks/useIntegrationTestStream"
import { getIntegrationDef, type PublicFieldValue } from "@/lib/integrations/catalog"
import { PublicFieldsCard } from "@/features/integrations/components/detail/PublicFieldsCard"
import type { PublicDraft } from "@/features/integrations/components/detail/draft"
import type { SecretAction } from "@/features/integrations/schemas/integration.schema"
import type { IntegrationDetailDto } from "@/features/integrations/types"

function SecretHarness({ configured, onAction }: { configured: boolean; onAction: (a: SecretAction | undefined) => void }) {
    const [action, setAction] = useState<SecretAction | undefined>()
    return (
        <SecretField
            field={{ key: "password", label: "Senha" }}
            state={{ configured, source: configured ? "db" : "none", unreadable: false }}
            action={action}
            onChange={(next) => {
                setAction(next)
                onAction(next)
            }}
            encryptionAvailable
        />
    )
}

describe("SecretField (issue #604)", () => {
    it("nunca mostra o valor salvo, só que está configurado", () => {
        render(<SecretHarness configured onAction={vi.fn()} />)
        expect(screen.getByText("Configurado")).toBeTruthy()
        expect(screen.queryByRole("textbox")).toBeNull()
    })

    it("substituir abre um campo vazio e emite a ação set", () => {
        const onAction = vi.fn()
        render(<SecretHarness configured onAction={onAction} />)
        fireEvent.click(screen.getByRole("button", { name: "Substituir" }))
        const input = screen.getByPlaceholderText(/Novo valor/) as HTMLInputElement
        expect(input.value).toBe("")
        expect(input.getAttribute("type")).toBe("password")
        fireEvent.change(input, { target: { value: "nova" } })
        expect(onAction).toHaveBeenLastCalledWith({ action: "set", value: "nova" })
    })

    it("limpar marca a remoção e desfazer volta a manter", () => {
        const onAction = vi.fn()
        render(<SecretHarness configured onAction={onAction} />)
        fireEvent.click(screen.getByRole("button", { name: "Limpar" }))
        expect(onAction).toHaveBeenLastCalledWith({ action: "clear" })
        expect(screen.getByText("Será removido ao salvar")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Desfazer" }))
        expect(onAction).toHaveBeenLastCalledWith(undefined)
    })

    it("ações são botões somente-ícone com rótulo acessível", () => {
        render(<SecretHarness configured onAction={vi.fn()} />)
        const substituir = screen.getByRole("button", { name: "Substituir" })
        expect(substituir.textContent).toBe("")
        expect(screen.getByRole("button", { name: "Limpar" }).textContent).toBe("")
    })

    it("sem valor configurado oferece Definir e não oferece Limpar", () => {
        render(<SecretHarness configured={false} onAction={vi.fn()} />)
        expect(screen.getByRole("button", { name: "Definir" })).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Limpar" })).toBeNull()
    })
})

describe("switchScheduleType", () => {
    it("preserva o horário ao trocar o tipo e aplica defaults razoáveis", () => {
        expect(switchScheduleType({ type: "daily", time: "17:30" }, "weekly")).toEqual({ type: "weekly", days: [1, 2, 3, 4, 5], time: "17:30" })
        expect(switchScheduleType({ type: "daily", time: "17:30" }, "monthly")).toEqual({ type: "monthly", day: 1, time: "17:30" })
        expect(switchScheduleType({ type: "daily", time: "17:30" }, "interval")).toEqual({ type: "interval", minutes: 60 })
        expect(switchScheduleType({ type: "interval", minutes: 5 }, "daily")).toEqual({ type: "daily", time: "08:00" })
    })

    it("preserva a janela de horário na troca de tipo; sem janela, a chave não aparece (ZC-64)", () => {
        const window = { start: "08:00", end: "18:00" }
        expect(switchScheduleType({ type: "interval", minutes: 120, window }, "daily")).toEqual({ type: "daily", time: "08:00", window })
        expect(switchScheduleType({ type: "daily", time: "09:00", window }, "interval")).toEqual({ type: "interval", minutes: 60, window })
        expect("window" in switchScheduleType({ type: "daily", time: "09:00" }, "weekly")).toBe(false)
    })
})

describe("buildIntegrationPatch", () => {
    const def = getIntegrationDef("smtp")
    const detail = {
        environment: "interno",
        debugMode: false,
        publicValues: { host: "smtp.a", port: 587, user: null, from: "x@y" },
    } as unknown as IntegrationDetailDto

    it("envia somente o que mudou, convertendo números", () => {
        const patch = buildIntegrationPatch(def.publicFields, detail, {
            environment: "externo",
            debugMode: false,
            swaggerUrl: "",
            publicValues: { host: "smtp.a", port: "465", user: "", from: "x@y" },
            secrets: { password: { action: "clear" } },
        })
        expect(patch).toEqual({ environment: "externo", publicValues: { port: 465 }, secrets: { password: { action: "clear" } } })
    })

    it("sem alterações devolve patch vazio", () => {
        const patch = buildIntegrationPatch(def.publicFields, detail, {
            environment: "interno",
            debugMode: false,
            swaggerUrl: "",
            publicValues: { host: "smtp.a", port: 587, user: "", from: "x@y" },
            secrets: {},
        })
        expect(patch).toEqual({})
    })

    it("documentação Swagger: envia só quando muda, sem espaços; vazio limpa", () => {
        const base = { environment: "interno" as const, debugMode: false, publicValues: { host: "smtp.a", port: 587, user: "", from: "x@y" }, secrets: {} }
        expect(buildIntegrationPatch(def.publicFields, detail, { ...base, swaggerUrl: " https://a/docs " })).toEqual({ swaggerUrl: "https://a/docs" })
        const saved = { ...detail, swaggerUrl: "https://a/docs" } as IntegrationDetailDto
        expect(buildIntegrationPatch(def.publicFields, saved, { ...base, swaggerUrl: "https://a/docs" })).toEqual({})
        expect(buildIntegrationPatch(def.publicFields, saved, { ...base, swaggerUrl: "" })).toEqual({ swaggerUrl: "" })
    })

    it("documentação gerenciada (issue #618) nunca entra no PATCH", () => {
        const base = { environment: "interno" as const, debugMode: false, publicValues: { host: "smtp.a", port: 587, user: "", from: "x@y" }, secrets: {} }
        const managed = { ...detail, swaggerUrl: "https://sd/api/openapi.json", swaggerUrlManaged: true } as IntegrationDetailDto
        expect(buildIntegrationPatch(def.publicFields, managed, { ...base, swaggerUrl: "https://outra/docs" })).toEqual({})
    })

})

describe("SwaggerDocsField gerenciado (issue #618)", () => {
    it("mostra a URL somente leitura com a explicação e mantém Explorar disponível", () => {
        const onChange = vi.fn()
        render(
            <SwaggerDocsField
                value="https://sd/api/openapi.json"
                onChange={onChange}
                savedUrl="https://sd/api/openapi.json"
                dirty={false}
                canExplore
                managed
                onExplore={vi.fn()}
            />,
        )
        const input = screen.getByLabelText(/Documentação Swagger/) as HTMLInputElement
        expect(input.readOnly).toBe(true)
        expect(screen.getByText(MANAGED_SWAGGER_DESCRIPTION)).toBeTruthy()
        expect(screen.getByRole("button", { name: /Explorar/ }).hasAttribute("disabled")).toBe(false)
    })
})

describe("stream do teste", () => {
    it("parseNdjsonChunk entrega linhas completas e guarda o resto", () => {
        const { events, rest } = parseNdjsonChunk('{"type":"log","level":"step","message":"a","ts":"t"}\n{"type":"res')
        expect(events).toHaveLength(1)
        expect(rest).toBe('{"type":"res')
    })

    it("resultado com falha vira linha vermelha no terminal", () => {
        const line = formatTestEvent("smtp", { type: "result", ok: false, latencyMs: 5, message: "Recusado", ts: "2026-09-22T15:00:00.000Z" })
        expect(line).toContain("\x1b[31m")
        expect(line).toContain("Recusado")
    })
})

describe("IntegrationStatusDot (issue #604)", () => {
    it("mostra a bolinha azul girando enquanto um teste roda", () => {
        render(<IntegrationStatusDot health={{ status: "ok", checking: true }} />)
        const dot = screen.getByLabelText("Verificando conexão...")
        expect(dot.getAttribute("data-status")).toBe("checking")
    })

    it("volta ao status real ao terminar", () => {
        render(<IntegrationStatusDot health={{ status: "error", checking: false }} />)
        expect(screen.getByLabelText("Falha na conexão").getAttribute("data-status")).toBe("error")
    })
})

function PusherFieldsHarness({ initial }: { initial: PublicDraft }) {
    const [values, setValues] = useState<PublicDraft>(initial)
    return (
        <PublicFieldsCard
            fields={getIntegrationDef("pusher").publicFields}
            data={{ publicValues: {} } as unknown as IntegrationDetailDto}
            publicValues={values}
            setPublic={(key: string, value: PublicFieldValue | "") => setValues((prev) => ({ ...prev, [key]: value }))}
            readOnly={false}
        />
    )
}

describe("Pusher: Conexão cluster/host próprio", () => {
    it("o controle segmentado troca Cluster pelas URLs e preserva o valor escondido", () => {
        render(<PusherFieldsHarness initial={{ mode: "cluster", cluster: "sa1" }} />)
        const cluster = screen.getByRole("radio", { name: "Cluster Pusher" })
        expect(cluster.getAttribute("aria-checked")).toBe("true")
        expect((screen.getByRole("textbox", { name: "Cluster" }) as HTMLInputElement).value).toBe("sa1")
        expect(screen.queryByLabelText(/URL do servidor/)).toBeNull()

        fireEvent.click(screen.getByRole("radio", { name: "Host próprio" }))
        expect(screen.queryByRole("textbox", { name: "Cluster" })).toBeNull()
        fireEvent.change(screen.getByLabelText(/URL do servidor/), { target: { value: "http://devteam-soketi:6001" } })
        expect(screen.getByLabelText(/URL pública do cliente/)).toBeTruthy()

        fireEvent.click(screen.getByRole("radio", { name: "Cluster Pusher" }))
        expect((screen.getByRole("textbox", { name: "Cluster" }) as HTMLInputElement).value).toBe("sa1")
        fireEvent.click(screen.getByRole("radio", { name: "Host próprio" }))
        expect((screen.getByLabelText(/URL do servidor/) as HTMLInputElement).value).toBe("http://devteam-soketi:6001")
    })

    it("sem modo salvo, mostra o padrão Cluster Pusher", () => {
        render(<PusherFieldsHarness initial={{}} />)
        expect(screen.getByRole("radio", { name: "Cluster Pusher" }).getAttribute("aria-checked")).toBe("true")
        expect(screen.queryByLabelText(/URL do servidor/)).toBeNull()
    })
})
