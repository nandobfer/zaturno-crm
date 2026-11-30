import { z } from "zod"
import { landingPublishSchema } from "@/features/landing/schemas"
import { routeTool, shapeOf, type McpToolDef } from "./define"

/**
 * Integração "Landing Page" (ZC-14, ferramentas na ZC-58): o conteúdo da página de apresentação (`/`) e das páginas
 * dos agentes, espelhando `/api/integrations/landing/versions` (mesmas permissões, auditoria com a origem e evento).
 * Publicar muda o site público na hora: é destrutiva, sempre com confirmação.
 */

// Rota do módulo `/landing` da biblioteca (ZC-76), pela central.
const load = () => import("../server/central-route").then((module) => module.centralRouteModule())

export const landingTools: McpToolDef[] = [
    routeTool({
        name: "landing_conteudo_ler",
        title: "Ver conteúdo da página de apresentação",
        description:
            "Sem `versao`: a versão vigente (conteúdo inteiro da página de apresentação e das páginas dos agentes) e o histórico. Com `versao`: o conteúdo daquela versão publicada.",
        dominio: "landing",
        risco: "read",
        permissoes: ["integrations.landing.view"],
        input: z.object({ versao: z.number().int().min(1).optional().describe("Número de uma versão do histórico") }),
        method: "GET",
        path: "/integrations/landing/versions",
        load,
    }),
    routeTool({
        name: "landing_publicar",
        title: "Publicar nova versão da página de apresentação",
        description:
            "Publica uma versão nova (imutável) com o conteúdo INTEIRO: leia a vigente com landing_conteudo_ler, altere só o pedido e envie tudo (inclusive `destaqueAgentes`, o destaque animado do botão Agentes do topo). A página pública muda na hora. Conteúdo igual ao vigente volta 400 (LANDING_UNCHANGED); publicação concorrente, 409 (VERSION_CONFLICT).",
        dominio: "landing",
        risco: "destructive",
        permissoes: ["integrations.landing.edit"],
        input: z.object(shapeOf(landingPublishSchema)),
        method: "POST",
        path: "/integrations/landing/versions",
        load,
    }),
]
