import { z } from "zod"
import { connectInstanceSchema, createInstanceSchema, instanceActiveSchema, instanceLeadsSchema, instanceReadReceiptSchema, phoneReplySchema, renameInstanceSchema } from "@/features/whatsapp/evolution/schemas"
import { objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"

/**
 * WhatsApp Web (ZC-47): espelha as rotas `/api/{slug}/settings/whatsapp/web/instances/**`. A rota aplica empresa (404),
 * permissão (403, R3: as mesmas chaves dos números da Meta), validação, limite do plano e auditoria; aqui só se declara
 * o contrato. Nenhuma ferramenta recebe ou devolve segredo (o do webhook nunca sai do servidor). Vocabulário: "WhatsApp
 * Web" — o servidor que está por trás não aparece para a pessoa.
 */

const instanciaId = { instanciaId: objectIdParam("Id da instância (campo id de configuracoes_whatsapp_web_instancias)") }
const base = "/[slug]/settings/whatsapp/web/instances"
const one = `${base}/[instanceId]`
const params = ({ instanciaId: instanceId }: { instanciaId: string }) => ({ instanceId })

export const whatsappWebTools: McpToolDef[] = [
    routeTool({
        name: "configuracoes_whatsapp_web_instancias",
        title: "Instâncias de WhatsApp Web",
        description:
            "Instâncias de WhatsApp Web da empresa (ativas primeiro): rótulo, ativo, estado da conexão (connected, waiting, disconnected), número e perfil do celular, recebimento de mensagens configurado, confirmação de leitura, regra de resposta pelo celular e criação de leads. Traz também se o WhatsApp Web está disponível e o uso do plano (usado e limite). Tela: /{empresa}/configuracoes/whatsapp/web.",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["settings.whatsapp.view"],
        input: z.object({}),
        method: "GET",
        path: base,
        load: () => import("@/app/api/[slug]/settings/whatsapp/web/instances/route"),
    }),
    routeTool({
        name: "configuracoes_whatsapp_web_instancia_criar",
        title: "Criar instância de WhatsApp Web",
        description:
            "Cria uma instância de WhatsApp Web com o rótulo informado e já configura o recebimento de mensagens. Ela nasce desconectada: conecte com configuracoes_whatsapp_web_instancia_conectar. Acima do limite do plano falha com PLAN_LIMIT_REACHED; com o WhatsApp Web fora do ar, WHATSAPP_WEB_UNAVAILABLE.",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["settings.whatsapp.edit"],
        input: z.object(shapeOf(createInstanceSchema)),
        method: "POST",
        path: base,
        load: () => import("@/app/api/[slug]/settings/whatsapp/web/instances/route"),
    }),
    routeTool({
        name: "configuracoes_whatsapp_web_instancia_conectar",
        title: "Conectar instância de WhatsApp Web",
        description:
            'Pede a conexão do celular. mode "pairing" com o numero (DDI + DDD, só dígitos) devolve o código de pareamento em instance.qr.pairingCode, para a pessoa digitar no WhatsApp › Dispositivos conectados › Conectar com número de telefone. mode "qr" gera o QR code, que só pode ser lido na tela: oriente a pessoa a abrir /{empresa}/configuracoes/whatsapp/web?instancia={id}.',
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["settings.whatsapp.edit"],
        input: z.object({ ...instanciaId, conexao: connectInstanceSchema }),
        method: "POST",
        path: `${one}/connect`,
        load: () => import("@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/connect/route"),
        request: ({ instanciaId: instanceId, conexao }) => ({ params: { instanceId }, body: conexao }),
    }),
    routeTool({
        name: "configuracoes_whatsapp_web_instancia_renomear",
        title: "Renomear instância de WhatsApp Web",
        description: "Troca o rótulo da instância (aparece nos seletores de número e no selo das conversas).",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["settings.whatsapp.edit"],
        input: z.object({ ...instanciaId, ...shapeOf(renameInstanceSchema) }),
        method: "PUT",
        path: one,
        load: () => import("@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/route"),
        request: ({ instanciaId: instanceId, ...body }) => ({ params: { instanceId }, body }),
    }),
    routeTool({
        name: "configuracoes_whatsapp_web_instancia_reiniciar",
        title: "Reiniciar instância de WhatsApp Web",
        description: "Reinicia a conexão da instância com o WhatsApp, sem desconectar o celular.",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["settings.whatsapp.edit"],
        input: z.object(instanciaId),
        method: "POST",
        path: `${one}/restart`,
        load: () => import("@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/restart/route"),
        request: (input) => ({ params: params(input) }),
    }),
    routeTool({
        name: "configuracoes_whatsapp_web_instancia_ativar",
        title: "Ativar ou desativar instância de WhatsApp Web",
        description:
            "Liga ou desliga o interruptor Ativo da instância. Desativada não envia nem recebe mensagens e libera a vaga do plano; reativar conta no limite (PLAN_LIMIT_REACHED no teto).",
        dominio: "configuracoes",
        risco: "destructive",
        permissoes: ["settings.whatsapp.select"],
        input: z.object({ ...instanciaId, ...shapeOf(instanceActiveSchema) }),
        method: "PUT",
        path: `${one}/active`,
        load: () => import("@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/active/route"),
        request: ({ instanciaId: instanceId, ...body }) => ({ params: { instanceId }, body }),
    }),
    routeTool({
        name: "configuracoes_whatsapp_web_instancia_desconectar",
        title: "Desconectar celular do WhatsApp Web",
        description: "Desconecta o celular da instância: as conversas continuam no Atendimento, mas sem resposta até conectar de novo.",
        dominio: "configuracoes",
        risco: "destructive",
        permissoes: ["settings.whatsapp.edit"],
        input: z.object(instanciaId),
        method: "POST",
        path: `${one}/logout`,
        load: () => import("@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/logout/route"),
        request: (input) => ({ params: params(input) }),
    }),
    routeTool({
        name: "configuracoes_whatsapp_web_instancia_excluir",
        title: "Excluir instância de WhatsApp Web",
        description: "Exclui a instância: sai dos seletores, o celular é desconectado e as conversas antigas ficam só para leitura. Não pode ser desfeito.",
        dominio: "configuracoes",
        risco: "destructive",
        permissoes: ["settings.whatsapp.edit"],
        input: z.object(instanciaId),
        method: "DELETE",
        path: one,
        load: () => import("@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/route"),
        request: (input) => ({ params: params(input) }),
    }),
    routeTool({
        name: "configuracoes_whatsapp_web_instancia_sincronizar_historico",
        title: "Sincronizar histórico do WhatsApp Web",
        description:
            "Importa as conversas individuais e as mensagens antigas do celular conectado, sem criar leads, sem acionar o agente e sem notificar. Roda em segundo plano; rodar de novo não duplica mensagens.",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["settings.whatsapp.edit"],
        input: z.object(instanciaId),
        method: "POST",
        path: `${one}/history-sync`,
        load: () => import("@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/history-sync/route"),
        request: (input) => ({ params: params(input) }),
    }),
    routeTool({
        name: "configuracoes_whatsapp_web_instancia_confirmacao_leitura_salvar",
        title: "Confirmação de leitura do WhatsApp Web",
        description: 'Define, para uma instância, quando o CRM confirma a leitura das mensagens recebidas e se mostra "digitando" ao cliente.',
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["settings.whatsapp.edit"],
        input: z.object({ ...instanciaId, ...shapeOf(instanceReadReceiptSchema) }),
        method: "PUT",
        path: `${one}/read-receipt`,
        load: () => import("@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/read-receipt/route"),
        request: ({ instanciaId: instanceId, ...body }) => ({ params: { instanceId }, body }),
    }),
    routeTool({
        name: "configuracoes_whatsapp_web_instancia_resposta_celular_salvar",
        title: "Resposta pelo celular no WhatsApp Web",
        description:
            'O que o Agente Atendente faz quando alguém responde direto pelo celular conectado: "passar_vendedor" (encerra o atendimento do agente e a conversa aguarda um vendedor), "pausar_turno" (descarta a resposta em preparo; o agente volta na próxima mensagem do cliente) ou "pausar_tempo" (sem responder por minutos).',
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["settings.whatsapp.edit"],
        input: z.object({ ...instanciaId, ...shapeOf(phoneReplySchema) }),
        method: "PUT",
        path: `${one}/phone-reply`,
        load: () => import("@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/phone-reply/route"),
        request: ({ instanciaId: instanceId, ...body }) => ({ params: { instanceId }, body }),
    }),
    routeTool({
        name: "configuracoes_whatsapp_web_instancia_leads_salvar",
        title: "Leads pelo WhatsApp Web",
        description: "Liga ou desliga a criação e o avanço de leads pelas mensagens recebidas na instância (ligado = igual ao número da Meta).",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["settings.whatsapp.edit"],
        input: z.object({ ...instanciaId, ...shapeOf(instanceLeadsSchema) }),
        method: "PUT",
        path: `${one}/leads`,
        load: () => import("@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/leads/route"),
        request: ({ instanciaId: instanceId, ...body }) => ({ params: { instanceId }, body }),
    }),
]
