# Marketing › Devolução de estágios à Meta (ZC-101)

Em `/{empresa}/configuracoes/marketing/formularios-meta`, cadastre o conjunto de dados existente no Gerenciador de Eventos e um token exclusivo do CRM. Escolha os formulários ativos das páginas operacionais e os eventos de Conversões na ordem do negócio. O primeiro é a criação do lead. Nomes externos são editáveis e independentes dos nomes das colunas. Cada edição encerra a vigência anterior, preserva a versão e volta à simulação. O índice parcial único por empresa e formulário permite apenas um destino em transmissão.

## Ativação e teste

1. Verifique o acesso ao conjunto. Gere um lead na ferramenta de testes da Meta depois de configurar a simulação. Aguarde o vínculo, as autorizações e o processamento da criação.
2. Em Teste externo informe o id interno exibido em Recebimentos e o código de Testar eventos. O token deve permitir consultar `/{formId}/test_leads` e enviar ao conjunto. Só uma submissão encontrada na lista pode sair com `test_event_code`. O uso em teste a exclui da produção.
3. Confira o recebimento e confirme a ativação. A prova vale por cinco minutos, uma vez, na sessão e revisão que a solicitaram. No MCP vale a confirmação obrigatória. Pausar impede novas saídas e espera as autorizadas. Reconectar exige nova verificação, teste e ativação. Nenhuma ativação recupera fatos anteriores.

As rotas autenticadas `marketing/meta-conversion-leads/connections` usam `marketing.view` ou `marketing.configure` para leitura. `marketing.manage_sends` isolada mostra a situação operacional. Cadastrar, editar (PATCH), reconectar e verificar exigem configuração; testar, ativar e pausar exigem gestão. Ações de empresa exigem alcance integral. O diagnóstico filtra funil, Marketing e Agenda. Simulação individual e histórico exigem leitura e alcance do lead; reprocessamento e conferência usam as ações comuns da Meta e exigem gestão.

## Envio e privacidade

O teste reserva atomicamente o conjunto e o estágio no recebimento antes da chamada. Aceite, interrupção ou resposta incerta impedem repetir o mesmo teste, inclusive em outra aba. Confira na Meta e use outro recebimento de teste. Uma recusa comprovada libera outra tentativa.

Em transmissão, qualificação e venda exigem o aceite inicial do mesmo recebimento, conexão e conjunto. A simulação anterior à ativação não vale como aceite. Após mescla, o vínculo original que criou o lead absorvido continua válido se a interação estiver no sobrevivente e não houver aquisição concorrente nem ambiguidade. Ao reabrir e reconverter, a jornada mantém o aceite da revisão anterior, sem reprocessamento.

A rotina separa Sites, WhatsApp e Formulários pelo canal. Sem canal, o subdocumento `formularioMeta` distingue os formulários dos registros antigos de WhatsApp. O cliente HTTP compartilhado preserva o JSON serializado com os dígitos exatos de `lead_id`.

O motor de Conversões registra uma entrega por revisão, destino e modo. A criação da oportunidade ou o vínculo de uma nova submissão à oportunidade existente determina o horário inicial. Cada entrada tem identidade própria. A progressão exige aquisição nativa inequívoca, interação e evidência vigentes, correspondência de empresa, contato, oportunidade, página e formulário, plano, evento e autorizações de atribuição e compartilhamento. A avaliação é repetida antes de sair. A origem pendente e os estágios anteriores ainda sem aceite aguardam; etapas opcionais ausentes não são criadas.

O servidor envia `POST /v27.0/{datasetId}/events`, `action_source=system_generated`, `event_source=crm`, `lead_event_source=Zaturno CRM`, nome e segundo Unix do fato. Apenas `user_data.lead_id` identifica a pessoa: inteiro decimal de 15–17 dígitos sem arredondar nem aplicar hash. O fato deve ser posterior à geração e ter menos de sete dias. Divergências entre a Graph e o webhook bloqueiam. Não há enriquecimento por telefone, respostas ou consulta posterior à submissão.

Em Origem e jornada › Conversões, acompanhe **Meta — Formulários**. `events_received: 1` confirma recebimento, sem garantia de atribuição ou otimização. Falha de conexão anterior à saída ou limitação permite nova tentativa. Recusa de acesso pausa o destino. Timeout, resposta ambígua e interrupção após reserva exigem conferência no Gerenciador de Eventos. O diagnóstico considera apenas transmissões dentro da retenção, soma uma vez cada ocorrência e prioriza o aceite e depois a incerteza em caso de revisões. A reserva compartilhada com WhatsApp impede novo envio de fato aceito ou incerto, inclusive em mesclas e reconversões.

[Referência da Meta](https://developers.facebook.com/documentation/ads-commerce/conversions-api/conversion-leads-integration): os critérios de otimização mostrados na tela são orientações, independentes da autorização técnica de transmissão.
