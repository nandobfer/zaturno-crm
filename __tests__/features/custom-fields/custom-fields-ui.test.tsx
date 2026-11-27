/** @vitest-environment happy-dom */

import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { framerMotionMock } from "../../helpers/framer-motion"
import { tabRouter } from "../../helpers/tab-route"

const mocks = vi.hoisted(() => ({ create: vi.fn(), can: vi.fn(), settings: vi.fn(), active: vi.fn(), archive: vi.fn(), reorder: vi.fn(), panels: vi.fn(), toast: vi.fn() }))
vi.mock("next/navigation", async () => (await import("../../helpers/tab-route")).nextNavigationMock())
vi.mock("@/features/companies/hooks/useCompanySlug", () => ({ useCompanySlug: () => "acme" }))
vi.mock("sonner", () => ({ toast: { success: mocks.toast, error: vi.fn() } }))
vi.mock("@/features/users/hooks/usePermissions", () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock("@/features/clients/components/settings/PurchaseStatusCard", () => ({ PurchaseStatusCard: () => <p>Card da situação de compra</p> }))
vi.mock("@/features/clients/components/settings/PurchaseProfileCard", () => ({ PurchaseProfileCard: () => <p>Card do perfil de compra</p> }))
vi.mock("@/features/custom-fields/hooks/useCustomFields", () => ({
    useCustomFieldSettings: () => mocks.settings(),
    useActiveCustomFields: () => mocks.active(),
    useCustomFieldsRealtime: vi.fn(),
    useReorderCustomFields: () => ({ mutate: mocks.reorder }),
    useUpdateClientPanels: () => ({ mutate: mocks.panels }),
    useArchiveCustomField: () => ({ mutate: mocks.archive, isPending: false }),
    useCreateCustomField: () => ({ mutateAsync: vi.fn(), mutate: mocks.create, isPending: false }),
    useUpdateCustomField: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock("framer-motion", () => framerMotionMock())

import { ClientProfileTab } from "@/features/custom-fields/components/settings/ClientProfileTab"
import { ClientCustomFieldsSection } from "@/features/custom-fields/components/client/ClientCustomFieldsSection"
import { ClientHighlights } from "@/features/custom-fields/components/client/ClientHighlights"
import { CustomFieldControl, toFormValue } from "@/features/custom-fields/components/client/CustomFieldControl"
import { CustomFieldFormDialog } from "@/features/custom-fields/components/settings/CustomFieldFormDialog"

const field = (overrides: Partial<CustomFieldDto>): CustomFieldDto => ({
    id: "f1",
    entidade: "clientes",
    chave: "categoria",
    rotulo: "Categoria do cliente",
    descricao: "",
    tipo: "lista",
    opcoes: ["AGRO", "TRANSPORTADORA"],
    preenchidoPor: "fonte",
    colunaFonte: "categoria",
    permissao: null,
    apresentacao: { destaque: true, tom: "neutro", tempoDecorrido: false },
    obrigatorio: false,
    grupo: "",
    ordem: 1,
    usos: { lista: false, filtro: false, funil: false },
    arquivado: false,
    ...overrides,
})

const COLUNAS = [
    { coluna: "categoria", rotulo: "Categoria do cliente", tipo: "lista" as const, descricao: "Categoria do cadastro", permissao: null, padrao: { destaque: true } },
    { coluna: "titulos_vencidos", rotulo: "Títulos vencidos", tipo: "sim_nao" as const, descricao: "Título vencido", permissao: "clients.credit.view" as const, padrao: { destaque: true, tom: "alerta" as const } },
    { coluna: "veiculos", rotulo: "Veículos na frota", tipo: "numero" as const, descricao: "Veículos do cliente", permissao: null, padrao: { destaque: true } },
]

const FIELDS = [
    field({}),
    field({ id: "f2", chave: "veiculos", rotulo: "Veículos na frota", tipo: "numero", opcoes: [], colunaFonte: "veiculos", arquivado: true }),
    field({ id: "f3", chave: "potencial", rotulo: "Potencial", tipo: "texto", opcoes: [], preenchidoPor: "usuarios", colunaFonte: null, obrigatorio: true, apresentacao: { destaque: false, tom: "neutro", tempoDecorrido: false } }),
    field({ id: "f4", chave: "ramo", rotulo: "Ramo", tipo: "texto", opcoes: [], preenchidoPor: "usuarios", colunaFonte: null, arquivado: true, apresentacao: { destaque: false, tom: "neutro", tempoDecorrido: false } }),
]

const PAINEIS = [
    { painel: "compras" as const, ativo: true },
    { painel: "credito" as const, ativo: true },
    { painel: "frota" as const, ativo: false },
]

beforeEach(() => {
    vi.clearAllMocks()
    mocks.can.mockReturnValue(true)
    mocks.settings.mockReturnValue({ data: { campos: FIELDS, fonteClientes: { nome: "ERP", conector: "api", colunas: COLUNAS, paineis: PAINEIS }, limite: 50 }, isLoading: false, isError: false })
    mocks.active.mockReturnValue({ data: FIELDS.filter((item) => !item.arquivado) })
})

const BASE = "/acme/configuracoes/ficha"
const renderTab = () => render(<ClientProfileTab />)
beforeEach(() => tabRouter.reset(BASE))

// Abas do Radix (DS) trocam no mouseDown.
const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }))

describe("aba Ficha do cliente", () => {
    it("sub-abas: abre na da fonte (ERP); Campos da empresa e Situação de compra em abas próprias", () => {
        renderTab()
        expect(screen.getAllByRole("tab").map((tab) => tab.textContent?.trim())).toEqual(["ERP", "Campos da empresa", "Situação de compra"])
        expect(screen.getByText("Painéis do ERP")).toBeTruthy()
        expect(screen.queryByText("Potencial")).toBeNull()
        openTab("Situação de compra")
        expect(screen.getByText("Card da situação de compra")).toBeTruthy()
        expect(screen.queryByText("Dados do ERP")).toBeNull()
        // Cada sub-aba no caminho (ZC-27): a base redireciona para a da fonte; trocar navega.
        expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/fonte`)
        expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/situacao`)
    })

    it("Dados do ERP: um interruptor por coluna; ligado = campo ativo, com o aviso da permissão própria", () => {
        renderTab()
        expect(screen.getByText("Dados do ERP")).toBeTruthy()
        expect(screen.getByRole("switch", { name: "Mostrar Categoria do cliente" }).getAttribute("aria-checked")).toBe("true")
        expect(screen.getByRole("switch", { name: "Mostrar Veículos na frota" }).getAttribute("aria-checked")).toBe("false")
        expect(screen.getByText(/Só para quem vê o crédito do cliente/)).toBeTruthy()
    })

    it("ligar restaura o campo desligado ou cria com os padrões do conector; desligar arquiva", () => {
        renderTab()
        fireEvent.click(screen.getByRole("switch", { name: "Mostrar Veículos na frota" }))
        expect(mocks.archive).toHaveBeenCalledWith({ field: FIELDS[1], arquivado: false })

        fireEvent.click(screen.getByRole("switch", { name: "Mostrar Títulos vencidos" }))
        expect(mocks.create).toHaveBeenCalledWith(
            expect.objectContaining({ rotulo: "Títulos vencidos", tipo: "sim_nao", preenchidoPor: "fonte", colunaFonte: "titulos_vencidos", apresentacao: { destaque: true, tom: "alerta", tempoDecorrido: false } }),
            expect.anything(),
        )

        fireEvent.click(screen.getByRole("switch", { name: "Mostrar Categoria do cliente" }))
        expect(mocks.archive).toHaveBeenCalledWith({ field: FIELDS[0], arquivado: true })
    })

    it("Campos da empresa: só os das pessoas (os do ERP ficam na seção própria); arquivados recolhidos com restaurar", () => {
        renderTab()
        openTab("Campos da empresa")
        expect(screen.getByText("Potencial")).toBeTruthy()
        expect(screen.getByText("2 de 50 campos ativos.", { exact: false })).toBeTruthy()
        expect(screen.queryByText("Ramo")).toBeNull()
        fireEvent.click(screen.getByRole("button", { name: "Arquivados (1)" }))
        fireEvent.click(screen.getByRole("button", { name: "Restaurar campo" }))
        expect(mocks.archive).toHaveBeenCalledWith({ field: FIELDS[3], arquivado: false })
    })

    it("sem settings.clientprofile.manage: só leitura (interruptores bloqueados, sem novo, editar nem arrastar)", () => {
        mocks.can.mockImplementation((key: string) => key === "settings.clientprofile.view")
        renderTab()
        expect(screen.getByRole("switch", { name: "Mostrar Categoria do cliente" }).hasAttribute("disabled")).toBe(true)
        openTab("Campos da empresa")
        expect(screen.getByText("Potencial")).toBeTruthy()
        expect(screen.queryByRole("button", { name: /Novo campo/ })).toBeNull()
        expect(screen.queryByRole("button", { name: /Editar/ })).toBeNull()
        expect(screen.queryByRole("button", { name: /Mover/ })).toBeNull()
    })

    it("empresa sem fonte com colunas: sem a sub-aba do ERP, abre em Campos; sem campos, estado vazio apontando o Novo campo", () => {
        mocks.settings.mockReturnValue({ data: { campos: [], fonteClientes: null, limite: 50 }, isLoading: false, isError: false })
        renderTab()
        expect(screen.queryByRole("tab", { name: "ERP" })).toBeNull()
        expect(screen.queryByText(/Dados do/)).toBeNull()
        expect(screen.getByText("Nenhum campo da empresa")).toBeTruthy()
        expect(screen.getAllByRole("button", { name: /Novo campo/ })).toHaveLength(1)
    })
})

describe("aba Ficha do cliente: integração desligada pela empresa", () => {
    const paused = () =>
        mocks.settings.mockReturnValue({ data: { campos: FIELDS, fonteClientes: null, fontePausada: { nome: "ERP", conector: "api", colunas: COLUNAS, motivo: "desligada" }, limite: 50 }, isLoading: false, isError: false })

    it("sem a seção de painéis (nada a ler); Dados do ERP pausado só com os ligados, que dá para desligar", () => {
        paused()
        renderTab()
        expect(screen.queryByText(/Painéis do/)).toBeNull()
        expect(screen.getByText("Pausado")).toBeTruthy()
        expect(screen.queryByRole("switch", { name: "Mostrar Títulos vencidos" })).toBeNull()
        expect(screen.queryByRole("button", { name: /Editar Categoria/ })).toBeNull()
        fireEvent.click(screen.getByRole("switch", { name: "Mostrar Categoria do cliente" }))
        expect(mocks.archive).toHaveBeenCalledWith({ field: FIELDS[0], arquivado: true })
        expect(mocks.create).not.toHaveBeenCalled()
    })

    it("fonte trocada (API dona dos clientes): sem a seção de painéis; campos do ERP explicam que voltam pela tela de Fontes de dados", () => {
        mocks.settings.mockReturnValue({
            data: { campos: FIELDS, fonteClientes: { nome: "API de entrada", conector: "api", colunas: [], paineis: [] }, fontePausada: { nome: "ERP", conector: "api", colunas: COLUNAS, motivo: "outra_fonte" }, limite: 50 },
            isLoading: false,
            isError: false,
        })
        renderTab()
        expect(screen.queryByText(/Painéis do/)).toBeNull()
        expect(screen.getByText(/volte a usá-lo em Fontes de dados/)).toBeTruthy()
        expect(screen.getByRole("switch", { name: "Mostrar Categoria do cliente" })).toBeTruthy()
    })
})

describe("aba Ficha do cliente: painéis da fonte", () => {
    it("um interruptor por painel, na ordem da empresa; ligar/desligar manda a lista inteira", () => {
        renderTab()
        expect(screen.getByText("Painéis do ERP")).toBeTruthy()
        const frota = screen.getByRole("switch", { name: "Mostrar Frota na ficha" })
        expect(frota.getAttribute("aria-checked")).toBe("false")
        fireEvent.click(frota)
        expect(mocks.panels).toHaveBeenCalledWith([PAINEIS[0], PAINEIS[1], { painel: "frota", ativo: true }], expect.anything())
        mocks.panels.mock.calls[0]![1].onSuccess()
        expect(mocks.toast).toHaveBeenCalledWith('"Frota" ligado: aparece na ficha.')
        fireEvent.click(screen.getByRole("switch", { name: "Mostrar Histórico de compras na ficha" }))
        expect(mocks.panels).toHaveBeenLastCalledWith([{ painel: "compras", ativo: false }, PAINEIS[1], PAINEIS[2]], expect.anything())
        mocks.panels.mock.calls[1]![1].onSuccess()
        expect(mocks.toast).toHaveBeenLastCalledWith('"Histórico de compras" desligado: some da ficha para todos.')
    })

    it("sem gerenciar: interruptores bloqueados e sem arrastar; empresa sem integração com painéis não vê a seção", () => {
        mocks.can.mockImplementation((key: string) => key === "settings.clientprofile.view")
        const { unmount } = renderTab()
        expect(screen.getByRole("switch", { name: "Mostrar Frota na ficha" }).hasAttribute("disabled")).toBe(true)
        expect(screen.queryByRole("button", { name: "Mover Frota" })).toBeNull()
        unmount()

        mocks.settings.mockReturnValue({ data: { campos: [], fonteClientes: { nome: "API de entrada", conector: "api", colunas: [], paineis: [] }, limite: 50 }, isLoading: false, isError: false })
        renderTab()
        expect(screen.queryByText(/Painéis d/)).toBeNull()
    })
})

describe("ficha: destaques e informações adicionais", () => {
    it("destaques abaixo do nome: lista como selo, sim/não com o tom, número com o rótulo; vazio some", () => {
        mocks.active.mockReturnValue({
            data: [
                field({}),
                field({ id: "f5", chave: "vencidos", rotulo: "Títulos vencidos", tipo: "sim_nao", opcoes: [], apresentacao: { destaque: true, tom: "alerta", tempoDecorrido: false } }),
                field({ id: "f6", chave: "veiculos", rotulo: "Veículos na frota", tipo: "numero", opcoes: [] }),
                field({ id: "f7", chave: "desde", rotulo: "Cliente desde", tipo: "data", opcoes: [], apresentacao: { destaque: true, tom: "neutro", tempoDecorrido: true } }),
            ],
        })
        render(<ClientHighlights campos={{ categoria: "TRANSPORTADORA", vencidos: true, veiculos: 12 }} />)
        const items = screen.getAllByRole("listitem").map((item) => item.textContent)
        expect(items).toEqual(["Categoria do cliente: TRANSPORTADORA", "Títulos vencidos", "Veículos na frota: 12"])
        expect(screen.getByText("Títulos vencidos").closest("li")!.className).toMatch(/danger/)
    })

    it("informações adicionais: só os campos não destacados, formatados e por grupo; sem campos, nada", () => {
        mocks.active.mockReturnValue({
            data: [field({}), field({ id: "f3", chave: "potencial", rotulo: "Potencial", tipo: "moeda", opcoes: [], preenchidoPor: "usuarios", colunaFonte: null, grupo: "Comercial", apresentacao: { destaque: false, tom: "neutro", tempoDecorrido: false } })],
        })
        const { container, rerender } = render(<ClientCustomFieldsSection campos={{ categoria: "AGRO", potencial: 50000 }} lockedSource="ERP" />)
        expect(screen.queryByText("AGRO")).toBeNull()
        expect(screen.getByText(/^R\$ 50\.000,00$/)).toBeTruthy()
        expect(screen.getByText("Comercial")).toBeTruthy()
        mocks.active.mockReturnValue({ data: [field({})] })
        rerender(<ClientCustomFieldsSection campos={{}} lockedSource={null} />)
        expect(container.textContent).toBe("")
    })

    const website = (destaque: boolean) => field({ id: "f9", chave: "website", rotulo: "Website", tipo: "texto", opcoes: [], preenchidoPor: "usuarios", colunaFonte: null, apresentacao: { destaque, tom: "neutro", tempoDecorrido: false } })
    const obs = (destaque: boolean) => field({ id: "f10", chave: "obs", rotulo: "Observação", tipo: "texto", opcoes: [], preenchidoPor: "usuarios", colunaFonte: null, apresentacao: { destaque, tom: "neutro", tempoDecorrido: false } })

    it("destaque de campo Texto com site: 'Rótulo: ' + link em nova guia; frase continua texto (ZC-68)", () => {
        mocks.active.mockReturnValue({ data: [website(true), obs(true)] })
        render(<ClientHighlights campos={{ website: "zaturno.com.br", obs: "Visita toda segunda" }} />)
        const link = screen.getByRole("link", { name: /zaturno\.com\.br/ })
        expect(link.getAttribute("href")).toBe("https://zaturno.com.br")
        expect(link.getAttribute("target")).toBe("_blank")
        expect(link.getAttribute("rel")).toContain("noopener")
        expect(link.closest("li")!.textContent).toBe("Website: zaturno.com.br (abre em nova guia)")
        expect(screen.getByText("Observação: Visita toda segunda")).toBeTruthy()
        expect(screen.getAllByRole("link")).toHaveLength(1)
    })

    it("informações adicionais: site vira link com o valor gravado; vazio continua com o texto de vazio, sem link (ZC-68)", () => {
        mocks.active.mockReturnValue({ data: [website(false), obs(false)] })
        const { rerender } = render(<ClientCustomFieldsSection campos={{ website: "https://www.zaturno.com.br" }} lockedSource={null} />)
        const link = screen.getByRole("link", { name: /https:\/\/www\.zaturno\.com\.br/ })
        expect(link.getAttribute("href")).toBe("https://www.zaturno.com.br")
        expect(link.getAttribute("target")).toBe("_blank")
        expect(screen.getByText("—")).toBeTruthy()
        rerender(<ClientCustomFieldsSection campos={{}} lockedSource={null} emptyLabel="Não informado" />)
        expect(screen.queryByRole("link")).toBeNull()
        expect(screen.getAllByText("Não informado")).toHaveLength(2)
    })
})

describe("campo Moeda no formulário do cliente (#58)", () => {
    const moeda = field({ id: "f8", chave: "limite", rotulo: "Limite de crédito", tipo: "moeda", opcoes: [] })

    function MoneyForm({ initial, onValue }: { initial: unknown; onValue: (value: unknown) => void }) {
        const [value, setValue] = React.useState<unknown>(initial)
        return (
            <CustomFieldControl
                def={moeda}
                id="limite"
                value={value}
                onChange={(next) => {
                    onValue(next)
                    setValue(next)
                }}
            />
        )
    }

    it("usa a digitação bancária: digitar sobre o valor selecionado substitui e o formulário recebe texto pt-BR", () => {
        const onValue = vi.fn()
        render(<MoneyForm initial={toFormValue(moeda, 4363.9)} onValue={onValue} />)
        const input = document.getElementById("limite") as HTMLInputElement
        expect(input.value).toBe("4.363,90")
        React.act(() => input.focus())
        fireEvent.keyDown(input, { key: "1" })
        expect(input.value).toBe("0,01")
        expect(onValue).toHaveBeenLastCalledWith("0,01")
        fireEvent.paste(input, { clipboardData: { getData: () => "R$ 4.363,90" } })
        expect(onValue).toHaveBeenLastCalledWith("4.363,90")
    })

    it("vazio aparece vazio (não 0,00) sem mudar o formulário até a pessoa digitar", () => {
        const onValue = vi.fn()
        render(<MoneyForm initial={toFormValue(moeda, null)} onValue={onValue} />)
        expect((document.getElementById("limite") as HTMLInputElement).value).toBe("")
        expect(onValue).not.toHaveBeenCalled()
    })

    it("apagar todos os dígitos deixa o campo vazio; digitar 0 é 0,00", () => {
        const onValue = vi.fn()
        render(<MoneyForm initial={toFormValue(moeda, 1500)} onValue={onValue} />)
        const input = document.getElementById("limite") as HTMLInputElement
        React.act(() => input.focus())
        fireEvent.keyDown(input, { key: "Backspace" })
        expect(onValue).toHaveBeenLastCalledWith("")
        expect(input.value).toBe("")
        fireEvent.keyDown(input, { key: "0" })
        expect(onValue).toHaveBeenLastCalledWith("0,00")
        expect(input.value).toBe("0,00")
    })

    it("valor salvo negativo e gigante aparece como foi gravado (com o sinal), para o erro pedir a correção", () => {
        render(<MoneyForm initial={toFormValue(moeda, -12345678901234568)} onValue={vi.fn()} />)
        expect((document.getElementById("limite") as HTMLInputElement).value).toBe("-12.345.678.901.234.568,00")
    })
})

describe("campo Número no formulário do cliente", () => {
    function NumberForm({ def, initial, onValue }: { def: CustomFieldDto; initial: unknown; onValue: (value: unknown) => void }) {
        const [value, setValue] = React.useState<unknown>(initial)
        return (
            <CustomFieldControl
                def={def}
                id="numero"
                value={value}
                onChange={(next) => {
                    onValue(next)
                    setValue(next)
                }}
            />
        )
    }
    const notas = field({ id: "f9", chave: "notas", rotulo: "Notas em 12 meses", tipo: "numero", opcoes: [], casasDecimais: "inteiro" })
    const peso = field({ id: "f10", chave: "peso", rotulo: "Peso", tipo: "numero", opcoes: [], casasDecimais: "decimal", preenchidoPor: "usuarios", colunaFonte: null })

    it("máscara: ponto de milhar automático, sem sinal; inteiro sem vírgula e decimal com até 2 casas", () => {
        const onValue = vi.fn()
        const { unmount } = render(<NumberForm def={notas} initial="" onValue={onValue} />)
        fireEvent.change(document.getElementById("numero")!, { target: { value: "-3,5e9" } })
        expect(onValue).toHaveBeenLastCalledWith("359")
        unmount()
        render(<NumberForm def={peso} initial="" onValue={onValue} />)
        fireEvent.change(document.getElementById("numero")!, { target: { value: "3500,456" } })
        expect(onValue).toHaveBeenLastCalledWith("3.500,45")
    })

    it("valor salvo negativo aparece com o sinal e sem notação científica", () => {
        render(<NumberForm def={notas} initial={toFormValue(notas, -3.5e9)} onValue={vi.fn()} />)
        expect((document.getElementById("numero") as HTMLInputElement).value).toBe("-3.500.000.000")
    })
})

describe("Casas decimais na configuração do campo", () => {
    it("só aparece para Número, com Inteiro como padrão de campo novo", () => {
        const { unmount } = render(<CustomFieldFormDialog open onOpenChange={vi.fn()} source={null} field={field({ tipo: "numero", opcoes: [], casasDecimais: "decimal", preenchidoPor: "usuarios", colunaFonte: null })} />)
        const group = screen.getByRole("radiogroup", { name: "Casas decimais" })
        expect(screen.getByRole("radio", { name: "Decimal (até 2 casas)" }).getAttribute("aria-checked")).toBe("true")
        expect(group).toBeTruthy()
        unmount()
        render(<CustomFieldFormDialog open onOpenChange={vi.fn()} source={null} field={field({ tipo: "texto", opcoes: [], preenchidoPor: "usuarios", colunaFonte: null })} />)
        expect(screen.queryByRole("radiogroup", { name: "Casas decimais" })).toBeNull()
    })
})

describe('"Onde usar": card do funil (ZC-46)', () => {
    it("campo de cliente mostra o uso desligado no campo novo; editar mostra o valor gravado", () => {
        const { unmount } = render(<CustomFieldFormDialog open onOpenChange={vi.fn()} source={null} />)
        const novo = screen.getByRole("checkbox", { name: "Card do funil de vendas" })
        expect(novo.getAttribute("aria-checked") ?? String((novo as HTMLInputElement).checked)).toBe("false")
        expect(screen.getByRole("checkbox", { name: "Coluna na lista de clientes" })).toBeTruthy()
        unmount()
        render(<CustomFieldFormDialog open onOpenChange={vi.fn()} source={null} field={field({ tipo: "texto", opcoes: [], preenchidoPor: "usuarios", colunaFonte: null, usos: { lista: false, filtro: false, funil: true } })} />)
        const ligado = screen.getByRole("checkbox", { name: "Card do funil de vendas" })
        expect(ligado.getAttribute("aria-checked") ?? String((ligado as HTMLInputElement).checked)).toBe("true")
    })

    it("produto e contato não oferecem o uso", () => {
        const { unmount } = render(<CustomFieldFormDialog open onOpenChange={vi.fn()} source={null} entidade="produtos" />)
        expect(screen.queryByRole("checkbox", { name: "Card do funil de vendas" })).toBeNull()
        expect(screen.getByRole("checkbox", { name: "Coluna na lista de produtos" })).toBeTruthy()
        unmount()
        render(<CustomFieldFormDialog open onOpenChange={vi.fn()} source={null} entidade="contatos" />)
        expect(screen.queryByRole("checkbox", { name: "Card do funil de vendas" })).toBeNull()
    })
})
