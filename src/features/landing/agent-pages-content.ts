import { SALES_AGENT_NAME } from "@/features/sales-agent/constants"
import type { AgentPagesContent } from "./agent-schemas"

/**
 * Conteúdo de FÁBRICA das páginas dos agentes (ZC-58). Os textos vigentes vêm da integração "Landing Page"; este vale
 * enquanto nada foi publicado, quando a versão publicada é anterior às páginas e como ponto de partida do rascunho.
 * Descreve o que cada agente faz hoje (`aicontext/modules/{sales-agent,classificador,assistant,garimpeiro}.md`).
 */
export const DEFAULT_AGENT_PAGES: AgentPagesContent = {
    menu: { rotulo: "Agentes" },
    atendente: {
        seo: {
            titulo: `${SALES_AGENT_NAME}: atendimento por IA no WhatsApp | Zaturno`,
            descricao: "Um agente que atende no WhatsApp, entende o pedido, qualifica, recomenda do seu catálogo e passa a venda ao vendedor com resumo e cotação.",
        },
        rotuloMenu: SALES_AGENT_NAME,
        inicio: {
            chamada: SALES_AGENT_NAME,
            titulo: "Cada mensagem respondida na hora,",
            destaque: "e a venda chega pronta ao vendedor.",
            subtitulo:
                "O agente recebe o cliente no WhatsApp, entende o que ele procura, faz as perguntas certas e recomenda produtos do seu catálogo. Quando a venda está madura, passa a conversa ao vendedor com o resumo e a cotação montada.",
            destaques: [
                { id: "destaque-1", texto: "Atende 24 horas" },
                { id: "destaque-2", texto: "Fala do jeito da sua empresa" },
                { id: "destaque-3", texto: "Passa ao vendedor na hora certa" },
            ],
        },
        demonstracao: {
            rotuloMenu: "Demonstração",
            chamada: "Veja em ação",
            titulo: "Da primeira mensagem ao vendedor, sem espera",
            descricao: "Uma conversa de exemplo: o agente entende, qualifica, recomenda e passa a venda com o resumo.",
            roteiro: {
                contato: "Marina Souza",
                mensagens: [
                    { id: "mensagem-1", autor: "cliente", texto: "Oi! Vocês têm pneu aro 15 para o meu carro?" },
                    { id: "mensagem-2", autor: "agente", texto: "Olá, Marina! Temos sim. Qual é o modelo do carro e a medida que está no pneu atual?" },
                    { id: "mensagem-3", autor: "cliente", texto: "É um Onix 2020, 185/65 R15. Preciso de quatro." },
                    { id: "mensagem-4", autor: "agente", texto: "Para o seu Onix, recomendo o modelo com melhor durabilidade na cidade. As quatro unidades saem por R$ 1.796, em até 6 vezes." },
                    { id: "mensagem-5", autor: "cliente", texto: "Gostei! Consigo instalar amanhã?" },
                    { id: "mensagem-6", autor: "agente", texto: "Vou chamar o Carlos, da nossa equipe, para confirmar o horário com você. Ele já recebe a cotação pronta." },
                    { id: "mensagem-7", autor: "aviso", texto: "Conversa passada ao vendedor com resumo e cotação" },
                ],
            },
        },
        passos: {
            rotuloMenu: "Como funciona",
            chamada: "Como funciona",
            titulo: "Recebe, entende, qualifica e passa adiante",
            itens: [
                { id: "passo-1", icone: "message", titulo: "Recebe", texto: "Responde na hora quem chega pelo WhatsApp, inclusive fora do horário comercial." },
                { id: "passo-2", icone: "sparkles", titulo: "Entende", texto: "Lê o pedido, consulta o catálogo, o estoque e a base de conhecimento da empresa." },
                { id: "passo-3", icone: "checklist", titulo: "Qualifica", texto: "Faz as perguntas que a sua empresa definiu e recomenda os produtos certos." },
                { id: "passo-4", icone: "handshake", titulo: "Passa ao vendedor", texto: "Entrega a conversa com o resumo e a cotação montada, no momento certo." },
            ],
        },
        recursos: {
            rotuloMenu: "Personalização",
            chamada: "Do seu jeito",
            titulo: "Você decide como o agente atende",
            descricao: "Tudo é configurado na tela do agente, sem programação, e vale só para a sua empresa.",
            itens: [
                { id: "recurso-1", icone: "users", titulo: "Nome e tom de voz", texto: "Escolha o nome, a saudação, o tom (formal, cordial ou descontraído) e se ele usa emojis." },
                { id: "recurso-2", icone: "checklist", titulo: "Perguntas de qualificação", texto: "Defina o que o agente precisa descobrir do cliente e em que ordem." },
                { id: "recurso-3", icone: "search", titulo: "Base de conhecimento", texto: "Envie documentos e fichas dos produtos para o agente responder com precisão." },
                { id: "recurso-4", icone: "shield", titulo: "Assuntos e passagem", texto: "Diga sobre o que ele pode falar e quando a conversa deve ir para a equipe." },
                { id: "recurso-5", icone: "trending", titulo: "Oportunidades", texto: "O agente usa o histórico de compras para oferecer o que faz sentido para cada cliente." },
                { id: "recurso-6", icone: "chart", titulo: "Resultados medidos", texto: "Acompanhe atendimentos, passagens e valor convertido no painel do agente." },
            ],
        },
        convite: {
            titulo: "Coloque um atendente que nunca deixa cliente esperando",
            texto: "Crie sua conta, configure o agente com a cara da sua empresa e veja as conversas virarem vendas.",
        },
    },
    classificador: {
        seo: {
            titulo: "Agente Classificador: recompra e oportunidades | Zaturno",
            descricao: "Classifica sua base de clientes, mostra quem está no momento de comprar de novo e indica na campanha quem tem mais chance de comprar.",
        },
        rotuloMenu: "Agente Classificador",
        inicio: {
            chamada: "Agente Classificador",
            titulo: "Saiba quem vai comprar de novo,",
            destaque: "antes do concorrente saber.",
            subtitulo:
                "O agente classifica a sua base nas classes que a sua empresa define, avisa quando um cliente chega ao momento de recompra e indica nas campanhas quem tem mais chance de comprar cada produto.",
            destaques: [
                { id: "destaque-1", texto: "Classes definidas por você" },
                { id: "destaque-2", texto: "Momento de recompra" },
                { id: "destaque-3", texto: "Indicação nas campanhas" },
            ],
        },
        demonstracao: {
            rotuloMenu: "Demonstração",
            chamada: "Veja em ação",
            titulo: "Sua base organizada por chance de compra",
            descricao: "Clientes de exemplo recebendo nota, classe e o sinal de recompra, com os indicados em destaque.",
            roteiro: {
                clientes: [
                    { id: "cliente-1", nome: "Auto Center Ribeiro", classe: "Ouro", nota: 92, sinal: "Momento de recompra", indicado: true },
                    { id: "cliente-2", nome: "Transportes Lima", classe: "Ouro", nota: 87, sinal: "Comprou produto afim", indicado: true },
                    { id: "cliente-3", nome: "Oficina do Pedro", classe: "Prata", nota: 71, sinal: "Recompra em breve", indicado: false },
                    { id: "cliente-4", nome: "Frota Bom Caminho", classe: "Prata", nota: 64, sinal: "Compra em dia", indicado: false },
                    { id: "cliente-5", nome: "Mecânica Avenida", classe: "Bronze", nota: 38, sinal: "Sem compra recente", indicado: false },
                ],
            },
        },
        passos: {
            rotuloMenu: "Como funciona",
            chamada: "Como funciona",
            titulo: "Regras claras, revisadas por você",
            itens: [
                { id: "passo-1", icone: "settings", titulo: "Você define as regras", texto: "Escolha os sinais, os pesos e as classes que fazem sentido para o seu negócio." },
                { id: "passo-2", icone: "filter", titulo: "A base é classificada", texto: "Todo dia cada cliente recebe nota e classe pelas regras, sem caixa-preta." },
                { id: "passo-3", icone: "clock", titulo: "A recompra é avisada", texto: "Pelo ritmo de compra de cada cliente, você sabe quem está no momento de comprar de novo." },
                { id: "passo-4", icone: "megaphone", titulo: "A campanha indica", texto: "Na hora de montar a campanha, os clientes com mais chance aparecem indicados." },
            ],
        },
        recursos: {
            rotuloMenu: "Recursos",
            chamada: "O que ele entrega",
            titulo: "Oportunidades que estavam escondidas na sua base",
            descricao: "A nota segue regras fixas; a inteligência artificial só sugere e explica, e nada vale sem a sua revisão.",
            itens: [
                { id: "recurso-1", icone: "kanban", titulo: "Classes da sua empresa", texto: "Nomes, cores e cortes de cada classe são seus, com histórico de quem subiu e quem caiu." },
                { id: "recurso-2", icone: "clock", titulo: "Momento de recompra", texto: "Quem está no prazo de comprar de novo aparece na ficha, na lista e na carteira." },
                { id: "recurso-3", icone: "handshake", titulo: "Produtos afins", texto: "Quem comprou um produto vira oportunidade para os produtos que costumam ir junto." },
                { id: "recurso-4", icone: "megaphone", titulo: "Indicação na campanha", texto: "Os indicados ficam congelados na aprovação, para medir o resultado depois." },
                { id: "recurso-5", icone: "sparkles", titulo: "O porquê de cada nota", texto: "Uma explicação curta mostra o que pesou na classificação de cada cliente." },
                { id: "recurso-6", icone: "chart", titulo: "Resultado acompanhado", texto: "Veja quanto as oportunidades e as indicações viraram em vendas." },
            ],
        },
        convite: {
            titulo: "Pare de adivinhar quem vai comprar",
            texto: "Ligue o Classificador e deixe a sua base mostrar onde estão as próximas vendas.",
        },
    },
    assistente: {
        seo: {
            titulo: "Agente Assistente: peça em português, o CRM faz | Zaturno",
            descricao: "Um assistente dentro do CRM que entende pedidos em linguagem natural, consulta e atualiza seus dados com as suas permissões.",
        },
        rotuloMenu: "Agente Assistente",
        inicio: {
            chamada: "Agente Assistente",
            titulo: "Peça do seu jeito,",
            destaque: "o CRM faz por você.",
            subtitulo:
                "O assistente fica a um clique em todas as telas. Ele entende pedidos em português, consulta o funil, os clientes e a agenda, faz as atualizações e mostra onde fica cada coisa na tela, sempre com as permissões de quem pede.",
            destaques: [
                { id: "destaque-1", texto: "Em todas as telas" },
                { id: "destaque-2", texto: "Respeita as suas permissões" },
                { id: "destaque-3", texto: "Confirma antes de agir" },
            ],
        },
        demonstracao: {
            rotuloMenu: "Demonstração",
            chamada: "Veja em ação",
            titulo: "Um pedido, várias ações, uma resposta clara",
            descricao: "Pedidos de exemplo virando consultas e atualizações no CRM.",
            roteiro: {
                cenas: [
                    {
                        id: "cena-1",
                        pedido: "Quais oportunidades acima de R$ 5 mil estão paradas há mais de uma semana?",
                        acoes: [
                            { id: "acao-1", texto: "Consultando o funil" },
                            { id: "acao-2", texto: "Filtrando por valor e última atividade" },
                        ],
                        resposta: "Encontrei 3 oportunidades paradas, somando R$ 21.400. A maior é da Transportes Lima, sem contato há 9 dias.",
                    },
                    {
                        id: "cena-2",
                        pedido: "Agende um retorno com a Transportes Lima para amanhã às 10h.",
                        acoes: [
                            { id: "acao-1", texto: "Consultando a agenda" },
                            { id: "acao-2", texto: "Criando a tarefa de retorno" },
                        ],
                        resposta: "Pronto! O retorno está na sua agenda amanhã às 10h, ligado à oportunidade.",
                    },
                ],
            },
        },
        passos: {
            rotuloMenu: "Como funciona",
            chamada: "Como funciona",
            titulo: "Converse como falaria com um colega",
            itens: [
                { id: "passo-1", icone: "message", titulo: "Você pede", texto: "Escreva o que precisa, em português, de qualquer tela do CRM." },
                { id: "passo-2", icone: "search", titulo: "Ele consulta", texto: "Busca nos clientes, no funil, na agenda e nos painéis o que você tem permissão de ver." },
                { id: "passo-3", icone: "shield", titulo: "Ele confirma", texto: "Antes de excluir, enviar ou disparar algo, pede a sua confirmação." },
                { id: "passo-4", icone: "sparkles", titulo: "Ele resolve", texto: "Faz a ação e responde com o resultado, sem termos técnicos." },
            ],
        },
        recursos: {
            rotuloMenu: "Recursos",
            chamada: "O que ele faz",
            titulo: "Um colega que conhece o CRM inteiro",
            descricao: "O assistente usa as mesmas regras da tela: o que você não pode fazer, ele também não faz.",
            itens: [
                { id: "recurso-1", icone: "search", titulo: "Responde sobre os seus dados", texto: "Clientes, oportunidades, cotações, campanhas e resultados em uma pergunta." },
                { id: "recurso-2", icone: "kanban", titulo: "Atualiza por você", texto: "Move cards, agenda tarefas e registra informações sem você trocar de tela." },
                { id: "recurso-3", icone: "checklist", titulo: "Mostra onde fica", texto: "Destaca na tela o botão ou o campo que você procura." },
                { id: "recurso-4", icone: "shield", titulo: "Seguro por padrão", texto: "Cada ação segue o seu perfil, e as irreversíveis sempre pedem confirmação." },
                { id: "recurso-5", icone: "clock", titulo: "Lembra do que importa", texto: "Guarda as suas preferências para atender cada vez melhor." },
                { id: "recurso-6", icone: "settings", titulo: "Configurável", texto: "Nome, aparência e as ferramentas que ele pode usar são definidos pela administração." },
            ],
        },
        convite: {
            titulo: "Trabalhe no CRM conversando",
            texto: "Crie sua conta e tenha um assistente que conhece cada tela e cada dado da sua empresa.",
        },
    },
    garimpeiro: {
        seo: {
            titulo: "Agente Garimpeiro: novos clientes achados na web | Zaturno",
            descricao: "Prospecta empresas na internet pelos critérios do seu cliente ideal e cadastra cada achado como cliente e lead no seu funil.",
        },
        rotuloMenu: "Agente Garimpeiro",
        inicio: {
            chamada: "Agente Garimpeiro",
            titulo: "Novos clientes encontrados na web,",
            destaque: "direto no seu funil.",
            subtitulo:
                "O agente busca empresas na internet, pontua cada uma pelo perfil do seu cliente ideal, descarta as que não servem e cadastra a melhor como cliente e lead, pronta para a sua equipe abordar.",
            destaques: [
                { id: "destaque-1", texto: "Prospecção todos os dias" },
                { id: "destaque-2", texto: "Critérios do seu cliente ideal" },
                { id: "destaque-3", texto: "Cliente e lead cadastrados" },
            ],
        },
        demonstracao: {
            rotuloMenu: "Demonstração",
            chamada: "Veja em ação",
            titulo: "Da busca ao lead, sem planilha",
            descricao: "Uma prospecção de exemplo: candidatas pontuadas e a melhor virando cliente e lead.",
            roteiro: {
                busca: "Distribuidoras de autopeças em Campinas com WhatsApp comercial",
                candidatas: [
                    { id: "candidata-1", nome: "Distribuidora Rota Sul", local: "Campinas, SP", nota: 91, aprovada: true },
                    { id: "candidata-2", nome: "Peças Nova Era", local: "Sumaré, SP", nota: 68, aprovada: false },
                    { id: "candidata-3", nome: "Auto Peças Central", local: "Campinas, SP", nota: 54, aprovada: false },
                    { id: "candidata-4", nome: "Mega Freios", local: "Valinhos, SP", nota: 33, aprovada: false },
                ],
                resultado: {
                    titulo: "Cliente e lead criados",
                    texto: "Distribuidora Rota Sul entrou no funil, na coluna de prospecção, com o WhatsApp e os dados encontrados.",
                },
            },
        },
        passos: {
            rotuloMenu: "Como funciona",
            chamada: "Como funciona",
            titulo: "Prospecção que roda sozinha",
            itens: [
                { id: "passo-1", icone: "settings", titulo: "Você descreve o ideal", texto: "Diga como é a empresa que você quer como cliente e o que desqualifica uma candidata." },
                { id: "passo-2", icone: "globe", titulo: "Ele busca na web", texto: "Pesquisa empresas na internet e lê o que cada uma publica." },
                { id: "passo-3", icone: "filter", titulo: "Ele pontua", texto: "Dá nota a cada candidata pelos seus critérios e descarta as que não servem." },
                { id: "passo-4", icone: "building", titulo: "Ele cadastra", texto: "A melhor vira cliente e lead na coluna do funil que você escolheu." },
            ],
        },
        recursos: {
            rotuloMenu: "Recursos",
            chamada: "O que dá para configurar",
            titulo: "Prospecção com o seu critério",
            descricao: "Cada empresa configura o próprio garimpo, e cada execução fica registrada.",
            itens: [
                { id: "recurso-1", icone: "checklist", titulo: "Empresa alvo ideal", texto: "Critérios do perfil que você procura e a nota mínima para aprovar." },
                { id: "recurso-2", icone: "shield", titulo: "Motivos de desqualificação", texto: "O que faz uma candidata ser descartada, e o que fazer com ela." },
                { id: "recurso-3", icone: "kanban", titulo: "Destino no funil", texto: "A coluna onde o lead entra e o responsável padrão." },
                { id: "recurso-4", icone: "users", titulo: "Sem cadastro repetido", texto: "Quem já é cliente ou já foi descartado não volta para a lista." },
                { id: "recurso-5", icone: "sparkles", titulo: "Memória do garimpo", texto: "O agente aprende com as execuções anteriores da sua empresa." },
                { id: "recurso-6", icone: "clock", titulo: "Execuções registradas", texto: "Veja o que foi buscado, quem foi aprovado e por quê." },
            ],
        },
        convite: {
            titulo: "Deixe os próximos clientes chegarem até você",
            texto: "Crie sua conta, descreva o seu cliente ideal e receba novos leads no funil todos os dias.",
        },
    },
}
