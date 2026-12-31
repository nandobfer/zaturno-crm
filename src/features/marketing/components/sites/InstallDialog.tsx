"use client"

import { useState, type ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Code } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { MarketingSiteDto, MarketingSitesDto } from "../../sites/types"
import { apiSnippet, confirmSnippet, consentSnippet, dataLayerSnippet, gtmSnippet, hiddenFieldsSnippet, scriptSnippet, whatsappSnippet, whatsappUrlSnippet, type SnippetContext } from "../../sites/utils/snippets"
import { CopyBlock } from "../CopyBlock"

const GUIDES = [
    { value: "direta", label: "Direta" },
    { value: "gtm", label: "Tag Manager" },
    { value: "javascript", label: "JavaScript" },
    { value: "ocultos", label: "Campos ocultos" },
    { value: "whatsapp", label: "WhatsApp" },
    { value: "api", label: "API" },
    { value: "ajuda", label: "Ajuda" },
] as const
type Guide = (typeof GUIDES)[number]["value"]

function Step({ title, children }: { title: string; children: ReactNode }) {
    return (
        <li className="space-y-2">
            <h3 className="text-body font-bold">{title}</h3>
            <div className="space-y-2 text-sm text-subtle">{children}</div>
        </li>
    )
}

function Consent({ context }: { context: SnippetContext }) {
    return (
        <Step title="Informe a escolha do visitante">
            <p>Sem autorização, o formulário chega normalmente e a origem publicitária não é guardada. Envie a versão do texto que o visitante aceitou.</p>
            <CopyBlock label="Código do consentimento" value={consentSnippet(context)} />
        </Step>
    )
}

function GuideSteps({ guide, context }: { guide: Guide; context: SnippetContext }) {
    if (guide === "direta") {
        return (
            <>
                <Step title="Cole o script em todas as páginas">
                    <p>Antes de fechar o head. Ele carrega sem atrasar a página.</p>
                    <CopyBlock label="Código do script" value={scriptSnippet(context)} />
                </Step>
                <Consent context={context} />
            </>
        )
    }
    if (guide === "gtm") {
        return (
            <>
                <Step title="Crie uma tag de HTML personalizado">
                    <p>Use o acionador Inicialização, em todas as páginas. Não instale também o script direto.</p>
                    <CopyBlock label="Tag do script" value={gtmSnippet(context)} />
                </Step>
                <Step title="Crie a tag do consentimento">
                    <p>Dispare em todas as páginas, assim que o seu aviso de cookies liberar a categoria de publicidade.</p>
                    <CopyBlock label="Tag do consentimento" value={consentSnippet(context)} />
                </Step>
                <Step title="Avise o sucesso do formulário">
                    <p>Escolha Evento do Google Tag Manager no cadastro do formulário e use o mesmo nome. O clique no botão não é sucesso.</p>
                    <CopyBlock label="Evento de sucesso" value={dataLayerSnippet(context)} />
                </Step>
            </>
        )
    }
    if (guide === "javascript") {
        return (
            <>
                <Consent context={context} />
                <Step title="Confirme o envio aceito">
                    <p>O script lê só os campos mapeados quando o formulário é enviado e os manda ao CRM depois desta confirmação. O identificador garante que só a tentativa aceita seja registrada.</p>
                    <CopyBlock label="Código da confirmação" value={confirmSnippet(context)} />
                </Step>
            </>
        )
    }
    if (guide === "ocultos") {
        return (
            <Step title="Leve a origem até o seu servidor">
                <p>Use com a confirmação pela API. O script preenche os dois campos; o seu servidor os repassa sem alterar.</p>
                <CopyBlock label="Campos ocultos" value={hiddenFieldsSnippet(context)} />
            </Step>
        )
    }
    if (guide === "whatsapp") {
        return (
            <>
                <Step title="Marque o link de WhatsApp">
                    <p>Use o identificador do botão cadastrado ou informe o seletor no cadastro. O script e o consentimento precisam estar instalados na página.</p>
                    <CopyBlock label="Link de WhatsApp" value={whatsappSnippet(context)} />
                </Step>
                <Step title="Botão aberto por código">
                    <p>Se o site abre o WhatsApp por JavaScript, peça o endereço ao script. Sem autorização ou sem campanha, ele devolve o endereço original.</p>
                    <CopyBlock label="Código do botão" value={whatsappUrlSnippet(context)} />
                </Step>
            </>
        )
    }
    if (guide === "api") {
        return (
            <Step title="Envie pelo servidor do site">
                <p>Gere a credencial privada no cartão do site e guarde-a só no servidor. Em caso de falha, repita com o mesmo submissaoId: nada é duplicado.</p>
                <CopyBlock label="Exemplo da API" value={apiSnippet(context)} />
                <Button asChild appearance="link">
                    <a href="/api/docs" target="_blank" rel="noreferrer">
                        Abrir a documentação da API
                    </a>
                </Button>
            </Step>
        )
    }
    return (
        <>
            <Step title="Conferir a instalação">
                <p>Abra o site em uma aba nova. A situação muda para Script detectado ou Aguardando formulário. O teste do cadastro não conta como recebimento.</p>
            </Step>
            <Step title="A situação não muda">
                <p>Confira se o endereço do site está autorizado, com https e www quando houver, e se um bloqueador de anúncios não impediu o script. Para não depender do navegador, use a API.</p>
            </Step>
            <Step title="A origem não aparece">
                <p>Ela só é guardada depois da autorização e quando o link tem parâmetros de campanha. O aviso de cookies precisa informar a escolha em todas as páginas. Entre endereços autorizados do mesmo site, a origem acompanha os links; em redirecionamento por código, use zaturnoMarketing.transferir.</p>
            </Step>
            <Step title="Remover a integração">
                <p>Pause o site aqui e retire o script (ou a tag) do site. Se usou a API, revogue a credencial.</p>
            </Step>
        </>
    )
}

/** Instruções copiáveis de instalação. A credencial privada nunca aparece aqui. */
export function InstallDialog({ site, data, onClose }: { site: MarketingSiteDto; data: MarketingSitesDto; onClose: () => void }) {
    const empresa = useCompanySlug()
    const [guide, setGuide] = useState<Guide>("direta")
    const [formId, setFormId] = useState(site.formularios[0]?.id ?? "")
    const form = site.formularios.find((item) => item.id === formId) ?? null
    const context: SnippetContext = { site, form, botao: site.botoes[0] ?? null, empresa, instalacao: data.instalacao, textos: data.textos }
    return (
        <Modal open size="lg" onOpenChange={(open) => !open && onClose()} icon={Code} title={`Instalar em ${site.nome}`} description="Escolha como o site vai falar com o CRM." footer={<Button type="button" onClick={onClose}>Fechar</Button>}>
            <div className="space-y-4">
                {data.origemIndisponivel && <Alert appearance="warning">{data.origemIndisponivel}</Alert>}
                <OptionTabs options={GUIDES} value={guide} onChange={setGuide} aria-label="Forma de instalação" />
                {site.formularios.length > 1 && guide !== "direta" && guide !== "whatsapp" && guide !== "ajuda" && <Select label="Formulário do exemplo" options={site.formularios.map((item) => ({ value: item.id, label: item.nome }))} value={formId} onValueChange={setFormId} />}
                <AnimatePresence mode="wait" initial={false}>
                    <motion.ol key={guide} className="space-y-5" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                        <GuideSteps guide={guide} context={context} />
                    </motion.ol>
                </AnimatePresence>
            </div>
        </Modal>
    )
}
