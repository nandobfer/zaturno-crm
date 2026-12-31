"use client"
import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Send } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Card } from "@/components/zaturno/card"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/zaturno/empty-state"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useStageConnections, useStageDiagnostics, useStageMutation } from "../../hooks/useMetaConversionLeads"
import { CONNECTION_MODE_LABELS } from "../../conversions/destinations/meta-whatsapp/constants"
import type { ConnectionDto } from "../../conversions/destinations/meta-conversion-leads/types"
import { formatWhen } from "../conversions/ConversionStatus"
import { ConnectionEditor, SecretOrTest } from "./ConnectionEditor"

export function ConversionLeadsSection() {
    const query = useStageConnections(),
        [creating, create] = useState(false)
    const data = query.data
    if (!data)
        return query.isLoading ? (
            <Skeleton shape="rect" height="9rem" />
        ) : (
            <ErrorState title="Não foi possível carregar a devolução de estágios" description="Tente novamente." onRetry={() => void query.refetch()} />
        )
    const add = data.podeConfigurar ? (
        <Button iconBefore="plus" onClick={() => create(true)}>
            Novo destino
        </Button>
    ) : undefined
    return (
        <Card
            icon={<Send />}
            title="Devolução de estágios à Meta"
            description="Informe à Meta o avanço dos leads dos formulários instantâneos do Facebook e Instagram. Cada destino começa em simulação local."
            actions={add}
            {...guideTarget("marketing.meta-estagios")}
        >
            <div className="space-y-4 text-sm">
                {query.isError && (
                    <ErrorState title="Os dados exibidos podem estar desatualizados" description="Seu rascunho está preservado." onRetry={() => void query.refetch()} />
                )}
                <p>
                    O envio compartilha o identificador original do lead, o estágio e o horário com a Meta. Exige autorizações de atribuição e compartilhamento. Nenhuma resposta,
                    telefone ou e-mail é enviado.
                </p>
                <details>
                    <summary>Como preparar a otimização de leads</summary>
                    <p>
                        Referências da Meta: 200 leads por mês, cobertura de pelo menos 60% e envios diários. Escolha um estágio alcançado em até 28 dias, com conversão entre 1% e
                        40%. Confira os critérios e a habilitação no Gerenciador de Eventos. O aceite técnico confirma apenas o recebimento.
                    </p>
                </details>
                {!data.conexoes.length && (
                    <EmptyState
                        icon="clipboard-list"
                        title="Nenhum destino cadastrado"
                        description="Crie o conjunto de dados de CRM no Gerenciador de Eventos e vincule um formulário ativo."
                    />
                )}
                <AnimatePresence initial={false}>
                    {data.conexoes.map((doc) => (
                        <motion.div variants={listItem} initial="hidden" animate="visible" exit="exit" key={doc.id}>
                            <Destination doc={doc} configure={data.podeConfigurar} manage={data.podeGerir} />
                        </motion.div>
                    ))}
                </AnimatePresence>
                {creating && <ConnectionEditor close={() => create(false)} />}
            </div>
        </Card>
    )
}
type Action = "activate" | "pause" | "edit" | "reconnect" | "test" | "verify"
function Destination({ doc, configure, manage }: { doc: ConnectionDto; configure: boolean; manage: boolean }) {
    const { can } = usePermissions(),
        mutation = useStageMutation()
    const [opened, open] = useState<{ doc: ConnectionDto; action: Action } | null>(null)
    const [show, toggle] = useState(false)
    const close = () => open(null),
        active = doc.modo === "transmissao"
    const button = (action: Action, label: string, disabled = false) => (
        <Button size="sm" disabled={disabled} onClick={() => open({ doc, action })}>
            {label}
        </Button>
    )
    return (
        <article className="space-y-2 rounded-lg border p-4">
            <h4 className="font-medium">
                {doc.nome} · {doc.requerAtencao ? "Requer atenção" : CONNECTION_MODE_LABELS[doc.modo]}
            </h4>
            <p>
                Conjunto {doc.datasetId} · Revisão {doc.revisao}
            </p>
            <p>{doc.etapas.map((s) => s.nome).join(" → ")}</p>
            {doc.ultimaVerificacao && (
                <p>
                    Verificação: {doc.verificada ? "confirmada" : "requer atenção"} em {formatWhen(doc.ultimaVerificacao)}
                </p>
            )}
            {doc.ultimoTeste && (
                <p>
                    Teste externo: {doc.resultado} em {formatWhen(doc.ultimoTeste)}
                </p>
            )}
            {doc.pendencias.map((text) => (
                <p key={text}>{text}</p>
            ))}
            <div className="flex flex-wrap gap-2">
                {configure && (
                    <>
                        {button("edit", "Editar")}
                        {button("reconnect", "Reconectar")}
                        {button("verify", "Verificar")}
                    </>
                )}
                {manage &&
                    (active ? (
                        button("pause", "Pausar")
                    ) : (
                        <>
                            {button("test", "Teste externo", !doc.verificada)}
                            {button("activate", "Ativar transmissão", !!doc.pendencias.length)}
                        </>
                    ))}
                {can("marketing.view") && (
                    <Button size="sm" onClick={() => toggle(!show)}>
                        Diagnóstico
                    </Button>
                )}
            </div>
            {show && <Diagnostics id={doc.id} />}
            {!!doc.historico.length && (
                <details>
                    <summary>Histórico de alterações</summary>
                    {doc.historico.map((h) => (
                        <p key={h.revisao}>
                            {formatWhen(h.em)} · {h.acao} · Revisão {h.revisao}
                        </p>
                    ))}
                </details>
            )}
            {opened &&
                (opened.action === "edit" ? (
                    <ConnectionEditor doc={opened.doc} close={close} />
                ) : opened.action === "test" || opened.action === "reconnect" ? (
                    <SecretOrTest doc={opened.doc} test={opened.action === "test"} close={close} />
                ) : (
                    <ConfirmDialog
                        open
                        onOpenChange={(v) => !v && close()}
                        title={`${opened.action === "activate" ? "Ativar" : opened.action === "pause" ? "Pausar" : "Verificar"} ${opened.doc.nome}?`}
                        description={
                            opened.action === "activate"
                                ? `A Meta receberá o identificador e os próximos estágios autorizados no conjunto ${opened.doc.datasetId}. Fatos anteriores ficam de fora.`
                                : opened.action === "pause"
                                  ? "Novos envios serão interrompidos. O histórico será mantido."
                                  : "A Meta será consultada. Se o acesso for recusado, a transmissão será pausada."
                        }
                        confirmLabel="Confirmar"
                        onConfirm={async () => {
                            await mutation.mutateAsync({ id: doc.id, action: opened.action, body: { revisao: opened.doc.revisao } })
                            close()
                        }}
                    />
                ))}
        </article>
    )
}
function Diagnostics({ id }: { id: string }) {
    const q = useStageDiagnostics(id)
    if (q.isLoading) return <Skeleton shape="rect" height="5rem" />
    if (q.isError) return <ErrorState title="Diagnóstico indisponível" description="Tente novamente." onRetry={() => void q.refetch()} />
    if (!q.data) return <p>Consulte o diagnóstico com acesso ao funil.</p>
    const d = q.data
    return (
        <div className="space-y-1">
            <p>
                Estágios em transmissão no seu alcance: {d.elegiveis} elegíveis · {d.enviados} enviados
            </p>
            <p>Último envio: {d.ultima ? formatWhen(d.ultima) : "nenhum"}</p>
            {d.situacoes.map((i) => (
                <p key={i.label}>
                    {i.label}: {i.total}
                </p>
            ))}
            {d.impedimentos.map((i) => (
                <p key={i.label}>
                    {i.label}: {i.total} {i.orientacao}
                </p>
            ))}
            <p>Confira envios incertos no Gerenciador de Eventos e registre a resposta no histórico do lead. O aceite confirma recebimento, sem garantir atribuição.</p>
        </div>
    )
}
