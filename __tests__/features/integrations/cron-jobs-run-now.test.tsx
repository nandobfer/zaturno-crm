/** @vitest-environment happy-dom */

import React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ mutateAsync: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() }))

vi.mock("framer-motion", () => {
    const MOTION_PROPS = new Set(["initial", "animate", "exit", "variants", "transition", "whileTap", "layout"])
    const passthrough = (tag: string) =>
        function Motion({ children, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
            const domProps = Object.fromEntries(Object.entries(props).filter(([key]) => !MOTION_PROPS.has(key)))
            return React.createElement(tag, domProps, children)
        }
    return {
        AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
        motion: { div: passthrough("div"), p: passthrough("p"), button: passthrough("button"), span: passthrough("span") },
    }
})
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }))
vi.mock("@/features/integrations/hooks/useIntegrations", () => ({
    useRunCronJob: () => ({ mutateAsync: mocks.mutateAsync }),
    integrationErrorMessage: (_e: unknown, fallback: string) => fallback,
}))

import { CronJobsEditor, runNowBlockReason } from "@/features/integrations/components/CronJobsEditor"
import { CONTROL, ScheduleEditor } from "@/features/integrations/components/ScheduleEditor"
import { FIELD_GRID } from "@/features/integrations/components/IntegrationDetailPage"
import type { CronJobConfig } from "@/lib/integrations/catalog"

const job: CronJobConfig = {
    id: "cancel",
    label: "Cancelar negociações",
    kind: "http",
    path: "/api/routines/cancel-pending-or-rejected-negotiations",
    schedule: { type: "daily", time: "17:30" },
    enabled: true,
}

beforeEach(() => vi.clearAllMocks())

describe("runNowBlockReason", () => {
    it("libera a rotina salva e sem alterações", () => {
        expect(runNowBlockReason(job, [job], true, false)).toBeNull()
    })

    it("bloqueia sem permissão, em execução, não salva ou com alterações pendentes", () => {
        expect(runNowBlockReason(job, [job], false, false)).toBe("Sem permissão para executar rotinas")
        expect(runNowBlockReason(job, [job], true, true)).toBe("A rotina já está em execução")
        expect(runNowBlockReason(job, [], true, false)).toBe("Salve as alterações antes de executar")
        expect(runNowBlockReason({ ...job, schedule: { type: "daily", time: "18:00" } }, [job], true, false)).toBe(
            "Salve as alterações antes de executar",
        )
    })
})

describe("CronJobsEditor — celular (ZC-57)", () => {
    it("o nome da rotina ocupa a primeira linha inteira, sem corte, e as ações descem para a segunda", () => {
        const internal: CronJobConfig = { id: "status", label: "Verificação de status das integrações", kind: "internal", schedule: { type: "daily", time: "03:00" }, enabled: true }
        render(<CronJobsEditor value={[internal]} onChange={vi.fn()} savedJobs={[internal]} canRun />)
        const name = screen.getByTestId("cron-job-name")
        expect(name.classList.contains("max-sm:basis-full")).toBe(true)
        const label = screen.getByText("Verificação de status das integrações")
        expect(label.classList.contains("truncate")).toBe(false)
        expect(label.classList.contains("sm:truncate")).toBe(true)
        const actions = screen.getByTestId("cron-job-actions")
        expect(actions.classList.contains("max-sm:w-full")).toBe(true)
        expect(actions.contains(screen.getByRole("button", { name: /Executar agora/ }))).toBe(true)
        expect(name.parentElement!.classList.contains("max-sm:flex-wrap")).toBe(true)
    })
})

describe("CronJobsEditor — Executar agora (issue #604)", () => {
    it("pede confirmação e executa a rotina salva, com toast de sucesso", async () => {
        mocks.mutateAsync.mockResolvedValue({ ok: true, message: "HTTP 200", durationMs: 12 })
        render(<CronJobsEditor value={[job]} onChange={vi.fn()} savedJobs={[job]} canRun disabled />)

        fireEvent.click(screen.getByRole("button", { name: "Executar agora: Cancelar negociações" }))
        expect(mocks.mutateAsync).not.toHaveBeenCalled()
        expect(screen.getByText("Executar “Cancelar negociações” agora?")).toBeTruthy()

        fireEvent.click(screen.getByRole("button", { name: "Executar agora" }))
        await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith("cancel"))
        await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled())
    })

    it("falha da rotina mostra toast de erro", async () => {
        mocks.mutateAsync.mockResolvedValue({ ok: false, message: "HTTP 500", durationMs: 5 })
        render(<CronJobsEditor value={[job]} onChange={vi.fn()} savedJobs={[job]} canRun />)
        fireEvent.click(screen.getByRole("button", { name: "Executar agora: Cancelar negociações" }))
        fireEvent.click(screen.getByRole("button", { name: "Executar agora" }))
        await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('"Cancelar negociações" falhou: HTTP 500'))
    })

    it("sem permissão o botão fica desabilitado (com motivo no tooltip)", () => {
        render(<CronJobsEditor value={[job]} onChange={vi.fn()} savedJobs={[job]} canRun={false} />)
        const button = screen.getByRole("button", { name: "Executar agora: Cancelar negociações" })
        expect(button.hasAttribute("disabled")).toBe(true)
        expect(screen.getByTestId("run-now-blocked")).toBeTruthy()
    })
})

describe("janela de horário (ZC-64)", () => {
    const windowed: CronJobConfig = { ...job, schedule: { type: "interval", minutes: 120, window: { start: "08:00", end: "18:00" } } }
    const at = (iso: string) => vi.setSystemTime(new Date(`${iso}-03:00`))

    beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }))
    afterEach(() => vi.useRealTimers())

    it("o interruptor nasce desligado; ligado, grava a janela padrão 08:00–18:00", () => {
        const onChange = vi.fn()
        render(<ScheduleEditor value={{ type: "interval", minutes: 120 }} onChange={onChange} />)
        const toggle = screen.getByRole("switch", { name: "Limitar a uma janela de horário" })
        expect(toggle.getAttribute("aria-checked")).toBe("false")
        expect(screen.queryByLabelText("Das")).toBeNull()
        fireEvent.click(toggle)
        expect(onChange).toHaveBeenCalledWith({ type: "interval", minutes: 120, window: { start: "08:00", end: "18:00" } })
    })

    it("ligado, mostra Das/Às e o resumo com a janela; desligar tira a chave", () => {
        const onChange = vi.fn()
        render(<ScheduleEditor value={windowed.schedule} onChange={onChange} />)
        expect((screen.getByLabelText("Das") as HTMLInputElement).value).toBe("08:00")
        expect((screen.getByLabelText("Às") as HTMLInputElement).value).toBe("18:00")
        expect(screen.getByText("A cada 2 horas, das 08:00 às 18:00 (horário de Brasília)")).toBeTruthy()
        fireEvent.click(screen.getByRole("switch", { name: "Limitar a uma janela de horário" }))
        const next = onChange.mock.calls[0][0]
        expect(next).toEqual({ type: "interval", minutes: 120 })
        expect("window" in next).toBe(false)
    })

    it("horário fora da janela aparece como erro no editor", () => {
        render(<ScheduleEditor value={{ type: "daily", time: "07:00", window: { start: "08:00", end: "18:00" } }} onChange={vi.fn()} />)
        expect(screen.getByText("O horário 07:00 está fora da janela (08:00 às 18:00). Ajuste o horário ou a janela.")).toBeTruthy()
    })

    it("selo 'Fora da janela' só com a rotina ligada e o relógio fora da janela", () => {
        at("2026-09-26T20:00:00")
        const { unmount } = render(<CronJobsEditor value={[windowed]} onChange={vi.fn()} savedJobs={[windowed]} />)
        expect(screen.getByTestId("cron-outside-window")).toBeTruthy()
        unmount()

        render(<CronJobsEditor value={[{ ...windowed, enabled: false }]} onChange={vi.fn()} savedJobs={[]} />)
        expect(screen.queryByTestId("cron-outside-window")).toBeNull()
    })

    it("dentro da janela não há selo", () => {
        at("2026-09-26T10:30:00")
        render(<CronJobsEditor value={[windowed]} onChange={vi.fn()} savedJobs={[windowed]} />)
        expect(screen.queryByTestId("cron-outside-window")).toBeNull()
    })

    it("selo 'Rotina interna' só nas rotinas do código", () => {
        const internal: CronJobConfig = { id: "status", label: "Status", kind: "internal", schedule: { type: "daily", time: "03:00" }, enabled: true }
        render(<CronJobsEditor value={[internal, job]} onChange={vi.fn()} savedJobs={[]} />)
        expect(screen.getAllByTestId("cron-internal")).toHaveLength(1)
    })
})

describe("largura dos campos", () => {
    it("o último campo de quantidade ímpar ocupa a linha inteira; pares dividem a linha", () => {
        expect(FIELD_GRID).toContain("sm:grid-cols-2")
        expect(FIELD_GRID).toContain("sm:[&>*:last-child:nth-child(odd)]:col-span-2")
    })

    it("os controles do agendamento dividem a largura, sem largura fixa", () => {
        render(<ScheduleEditor value={{ type: "monthly", day: 10, time: "08:00" }} onChange={vi.fn()} />)
        for (const label of ["Frequência", "Dia do mês", "Horário"]) {
            // A largura fica no contêiner do campo do DS (rótulo + caixa), não no input/gatilho.
            const className = screen.getByLabelText(label).closest("div.flex-col")?.getAttribute("class") ?? ""
            for (const cls of CONTROL.split(" ")) expect(className).toContain(cls)
            expect(className).not.toMatch(/\bw-\[|\bw-(20|24)\b/)
        }
    })
})
