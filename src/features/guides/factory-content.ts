import { companyTabGuideId, dashboardTabGuideId, menuItemGuideId } from "./catalog/targets"
import type { GuideContent } from "./schemas"

/**
 * Guias de fábrica (ZC-24), semeados uma vez em cada ambiente (`guide-factory.ts`) e depois mantidos pelo dono na
 * integração "Guias". Textos curtos, em primeira pessoa, na voz do agente assistente (o nome entra por `{{agente}}`).
 * Conferidos contra as telas reais: Dashboard (`DashboardView`), Cadastros › Empresa (`CompanyDataPage`) e Clientes
 * (`ClientList` + `ClientFormDialog`, ZC-43).
 */
export interface FactoryGuide {
    chave: string
    rota: string
    conteudo: GuideContent
}

const tab = (id: string, titulo: string, texto: string) => ({ id: `dashboard-${id}`, titulo, texto, alvos: [dashboardTabGuideId(id)], pularSemAlvo: true, acoes: [] })

export const FACTORY_GUIDES: readonly FactoryGuide[] = [
    {
        chave: "dashboard",
        rota: "/{empresa}/dashboard",
        conteudo: {
            titulo: "Conhecendo o dashboard",
            passos: [
                {
                    id: "dashboard-boas-vindas",
                    titulo: "Oi, eu sou {{agente}}!",
                    texto: "Este é o seu dashboard. Vou te mostrar rapidinho onde ficam os números da empresa. As abas mudam conforme o seu perfil.",
                    alvos: ["dashboard.abas"],
                    pularSemAlvo: false,
                    acoes: [],
                },
                {
                    id: "dashboard-filtros",
                    titulo: "Filtros",
                    texto: "Escolha aqui o período, a campanha ou a filial. Os números e gráficos da aba aberta seguem esses filtros.",
                    alvos: ["dashboard.filtros"],
                    pularSemAlvo: true,
                    acoes: [],
                },
                tab("meu-dia", "Minhas filas", "Suas conversas por fila, as próximas ações e os leads quentes para você atender agora."),
                tab("meus-resultados", "Meus resultados", "O que você converteu, suas respostas, o tempo médio e o caminho do potencial ao convertido."),
                tab("time", "Time", "A carga de cada vendedor, quem está aguardando, SLA estourado e leads sem responsável."),
                tab("resultados", "Resultados", "O convertido da empresa, o funil por etapa e o desempenho de cada filial."),
                tab("base", "Base", "Como está a sua base de clientes e quantos você alcança pelo WhatsApp."),
                tab("campanhas", "Campanhas", "O andamento dos disparos, o convertido e a taxa de resposta de cada campanha."),
                tab("por-campanha", "Por campanha", "Escolha uma campanha e veja metas, funil, entrega e evolução dia a dia."),
                tab("agente-vendedor", "Aba do agente", "Os atendimentos feitos pelo agente de IA: funil, motivos e resultados."),
                {
                    id: "dashboard-graficos",
                    titulo: "Gráficos",
                    texto: "Os indicadores e gráficos da aba aberta ficam aqui. Passe o mouse sobre eles para ver os valores.",
                    alvos: ["dashboard.painel"],
                    pularSemAlvo: true,
                    acoes: [],
                },
                {
                    id: "dashboard-empresa",
                    titulo: "Agora, a sua empresa",
                    texto: "Que tal deixar a empresa com a sua cara? Vamos ao cadastro: eu continuo aqui com você.",
                    alvos: [],
                    pularSemAlvo: false,
                    acoes: [{ rotulo: "Ir para o cadastro da empresa", destino: "/{empresa}/empresa", complemento: "" }],
                },
            ],
        },
    },
    {
        chave: "cadastro-empresa",
        rota: "/{empresa}/empresa",
        conteudo: {
            titulo: "Cadastro da empresa",
            passos: [
                {
                    id: "empresa-abas",
                    titulo: "O cadastro da sua empresa",
                    texto: "Aqui você configura a empresa em quatro abas. Vou passar por cada uma.",
                    alvos: ["empresa.abas"],
                    pularSemAlvo: false,
                    acoes: [],
                },
                { id: "empresa-dados", titulo: "Dados gerais", texto: "Nome e identificador da empresa, além do resumo do seu plano.", alvos: [companyTabGuideId("dados")], pularSemAlvo: true, acoes: [] },
                { id: "empresa-tema", titulo: "Tema", texto: "As cores e o logo que deixam o CRM com a identidade da empresa.", alvos: [companyTabGuideId("tema")], pularSemAlvo: true, acoes: [] },
                { id: "empresa-regionais", titulo: "Regionais", texto: "Agrupe as filiais por região para acompanhar os números de cada uma.", alvos: [companyTabGuideId("regionais")], pularSemAlvo: true, acoes: [] },
                { id: "empresa-filiais", titulo: "Filiais", texto: "Cadastre as filiais: elas organizam clientes, estoque e equipe.", alvos: [companyTabGuideId("filiais")], pularSemAlvo: true, acoes: [] },
                {
                    id: "empresa-proximos-passos",
                    titulo: "Próximos passos",
                    texto: "Depois, cadastre seus produtos e, em Configurações, conecte o WhatsApp e configure o agente.",
                    alvos: [menuItemGuideId("/produtos"), menuItemGuideId("/configuracoes")],
                    pularSemAlvo: false,
                    acoes: [
                        { rotulo: "Cadastrar produtos", destino: "/{empresa}/produtos", complemento: "" },
                        { rotulo: "Conectar o WhatsApp", destino: "/{empresa}/configuracoes/whatsapp/meta", complemento: "" },
                        { rotulo: "Configurar o agente", destino: "/{empresa}/configuracoes/agente/geral", complemento: "" },
                    ],
                },
            ],
        },
    },
    {
        chave: "clientes",
        rota: "/{empresa}/clientes",
        conteudo: {
            titulo: "Seus clientes",
            passos: [
                {
                    id: "clientes-lista",
                    titulo: "A sua base de clientes",
                    texto: "Aqui ficam os clientes da empresa e os contatos de cada um. Clique em um cliente para abrir a ficha dele.",
                    alvos: ["clientes.lista"],
                    pularSemAlvo: false,
                    acoes: [],
                },
                {
                    id: "clientes-filtros",
                    titulo: "Busca e filtros",
                    texto: "Busque pelo nome, pelo documento ou pela cidade e filtre por filial, vendedor e situação de compra.",
                    alvos: ["clientes.filtros"],
                    pularSemAlvo: true,
                    acoes: [],
                },
                {
                    id: "clientes-novo",
                    titulo: "Cadastrar um cliente",
                    texto: "Escolha pessoa física ou jurídica. CNPJ e CPF são opcionais. Na empresa, basta a razão social ou o nome fantasia; na pessoa física, o nome completo.",
                    alvos: ["clientes.novo"],
                    pularSemAlvo: true,
                    acoes: [],
                },
                {
                    id: "clientes-importar",
                    titulo: "Importar uma planilha",
                    texto: "Tem muitos clientes? Baixe o modelo, preencha uma linha por contato e importe. Sem documento, reconheço o cliente pelo nome.",
                    alvos: ["clientes.importar"],
                    pularSemAlvo: true,
                    acoes: [],
                },
            ],
        },
    },
    {
        // ZC-50: Configurações › Agente Garimpeiro (`GarimpeiroSettingsTab`).
        chave: "garimpeiro",
        rota: "/{empresa}/configuracoes/garimpeiro",
        conteudo: {
            titulo: "Conhecendo o Agente Garimpeiro",
            passos: [
                {
                    id: "garimpeiro-ativo",
                    titulo: "O Agente Garimpeiro",
                    texto: "Ele procura na web empresas com o perfil que você definir e entrega, a cada execução, no máximo uma empresa nova como cliente e lead no funil. Para ligar, resolva as pendências listadas aqui.",
                    alvos: ["garimpeiro.ativo"],
                    pularSemAlvo: false,
                    acoes: [],
                },
                {
                    id: "garimpeiro-criterios",
                    titulo: "Empresa alvo ideal",
                    texto: "Cadastre o que faz uma empresa ser boa cliente e quantos pontos cada critério vale. Arraste para reordenar; critério que já pontuou é arquivado, não excluído.",
                    alvos: ["garimpeiro.criterios"],
                    pularSemAlvo: true,
                    acoes: [],
                },
                {
                    id: "garimpeiro-minima",
                    titulo: "Pontuação mínima",
                    texto: "Só entram as empresas que somam pelo menos esta pontuação. Ela não pode passar do total possível dos critérios ativos.",
                    alvos: ["garimpeiro.minima"],
                    pularSemAlvo: true,
                    acoes: [],
                },
                {
                    id: "garimpeiro-coluna",
                    titulo: "Onde o lead entra",
                    texto: "Escolha a coluna do funil em que o lead garimpado nasce e, se quiser, quem fica responsável por ele.",
                    alvos: ["garimpeiro.coluna"],
                    pularSemAlvo: true,
                    acoes: [],
                },
                {
                    id: "garimpeiro-desqualificacao",
                    titulo: "Desqualificação",
                    texto: "Cadastre aqui o que não serve como cliente para o agente já começar evitando essas empresas. No funil, o botão Desqualificar também pede o motivo. Aqui você escolhe o que acontece com o lead e edita os motivos que o agente evita.",
                    alvos: ["garimpeiro.desqualificacao.acao", "garimpeiro.motivos"],
                    pularSemAlvo: true,
                    acoes: [],
                },
                {
                    id: "garimpeiro-execucoes",
                    titulo: "Execuções",
                    texto: "Cada execução mostra as empresas avaliadas, a pontuação de cada critério e o que foi entregue. As recusadas não contam no plano.",
                    alvos: ["garimpeiro.execucoes"],
                    pularSemAlvo: true,
                    acoes: [],
                },
            ],
        },
    },
]
