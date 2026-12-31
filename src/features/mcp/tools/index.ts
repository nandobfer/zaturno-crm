import type { McpToolDef } from "./define"
import { geralTools } from "./geral"
import { docTools } from "./docs"
import { dashboardTools, meuDiaTools } from "./paineis"
import { alertasTools, classificadorTools, visitasTools } from "./paineis-2"
import { funilTools } from "./funil"
import { clientesTools } from "./clientes"
import { clientes2Tools } from "./clientes-2"
import { carteirasTools } from "./carteiras"
import { agendaTools } from "./agenda"
import { cotacoesTools } from "./cotacoes"
import { propostasTools } from "./propostas"
import { atendimentoTools } from "./atendimento"
import { campanhasTools } from "./campanhas"
import { campanhas2Tools } from "./campanhas-2"
import { produtosTools } from "./produtos"
import { estoqueTools, ofertasTools } from "./ofertas-estoque"
import { configuracoesTools } from "./configuracoes"
import { configuracoesEdicaoTools } from "./configuracoes-edicao"
import { agentesTools } from "./agentes"
import { garimpeiroTools } from "./garimpeiro"
import { auditoriaTools, empresasTools, perfisTools, usuariosTools } from "./admin"
import { guiasTools } from "./guias"
import { landingTools } from "./landing"
import { perfixTools } from "./perfix"
import { marketingTools } from "./marketing"
import { relatoriosTools } from "./relatorios"
import { whatsappCustosTools } from "./whatsapp-custos"
import { whatsappWebTools } from "./whatsapp-web"

/**
 * Registro das ferramentas do MCP do Zaturno (ZC-19), por domínio. O mapa permissão → ferramenta e o que fica
 * de fora estão em `aicontext/modules/mcp.md`; o teste `tools-registry` confere nomes, permissões e rotas.
 */
export const MCP_TOOLS: readonly McpToolDef[] = [
    ...geralTools,
    ...docTools,
    ...dashboardTools,
    ...meuDiaTools,
    ...alertasTools,
    ...funilTools,
    ...clientesTools,
    ...clientes2Tools,
    ...carteirasTools,
    ...agendaTools,
    ...visitasTools,
    ...cotacoesTools,
    ...propostasTools,
    ...atendimentoTools,
    ...classificadorTools,
    ...campanhasTools,
    ...campanhas2Tools,
    ...produtosTools,
    ...estoqueTools,
    ...ofertasTools,
    ...configuracoesTools,
    ...configuracoesEdicaoTools,
    ...whatsappCustosTools,
    ...whatsappWebTools,
    ...agentesTools,
    ...garimpeiroTools,
    ...marketingTools,
    ...empresasTools,
    ...usuariosTools,
    ...perfisTools,
    ...perfixTools,
    ...auditoriaTools,
    ...guiasTools,
    ...landingTools,
    ...relatoriosTools,
]
