# AgendaPro — Revisão da arquitetura e liberação por etapas

## Parecer
**Arquitetura aprovada para continuidade por etapas, com ajustes obrigatórios; não aprovada ainda para uso real.**

O aplicativo já foi construído em grande parte. Não será reconstruído: as próximas etapas corrigem e validam o que existe. A aprovação deste plano autoriza essa sequência de trabalho, não a publicação nem o envio de mensagens reais.

## O que está adequado
- Lovable Cloud concentra contas, dados, auditoria e filas persistentes.
- Reservas e reagendamentos usam funções no PostgreSQL, trava por profissional e restrição de exclusão contra sobreposição. A listagem de horários não substitui a validação final no banco.
- Papéis ficam separados dos perfis; operações administrativas verificam o papel no servidor antes de usar acesso privilegiado.
- WhatsApp utiliza o conector oficial, com assinatura verificada e armazenamento da mensagem recebida antes do processamento.
- O modo de teste não contata a Meta.

## Evidência e limites desta revisão
- Foram executados novamente os **27 testes existentes**, todos aprovados: disponibilidade, telefone, fuso, regras básicas de WhatsApp e redirecionamento inicial.
- O histórico da validação anterior registra painel autenticado e disputa de reservas no banco com remoção dos dados temporários. Esses testes não foram repetidos nesta revisão e ainda precisam virar testes de integração reproduzíveis.
- Foram revisados plano arquivado, código e migrations. Configurações efetivas de cadastro, permissões do banco em uso, agendamento periódico e entrega real do WhatsApp não foram certificadas nesta revisão.
- Nenhum dado real foi alterado.

## Etapa 1 — Acesso e administração
**Liberada para correção e validação primeiro.**
- Garantir que duas solicitações simultâneas de primeiro acesso não criem dois administradores iniciais; encerrar o primeiro acesso após a configuração inicial. Apenas esconder o botão não é suficiente.
- Fazer contas desativadas perderem acesso também nas regras do banco e funções administrativas: hoje a verificação de papel de administrador não considera o perfil ativo.
- Verificar cada resultado de criação/edição de usuários, papéis, vínculos e auditoria. Usar operação atômica quando possível e compensação explícita quando envolver o serviço de contas.
- Garantir vínculo consistente entre conta e profissional, sem deixar vínculos antigos ou duplicados.
- Restringir o profissional à própria agenda e aos campos necessários do cliente; filtrar apenas a tela não protege campos sensíveis.

**Aceite:** testes de primeiro acesso concorrente, conta desativada, usuário sem papel, administrador e dois profissionais distintos; tentativas indevidas devem ser negadas no servidor e no banco.

## Etapa 2 — Agenda e integridade das reservas
**Liberada após o aceite da etapa 1.**
- Impedir alterações diretas de horários, intervalo ocupado e status que contornem as funções de reserva. Hoje há permissão de atualização direta de agendamentos; a restrição de sobreposição sozinha não valida jornada nem a coerência do intervalo ocupado.
- Manter a validação de horários do painel e do banco sincronizada, inclusive buffers, pausas, bloqueios e limites de antecedência.
- Aplicar a antecedência de cancelamento/reagendamento na operação final do banco, conforme a regra vigente. Hoje o atendimento verifica essa antecedência antes da confirmação, mas as funções finais não a impõem.
- Validar lembretes somente futuros, inclusive após reagendamento. A correção já existe na migration, mas falta um teste específico reproduzível.
- Preservar auditoria e comportamento sem duplicação em operações repetidas.

**Aceite:** teste diretamente no banco com duas conexões concorrentes: exatamente uma reserva aceita para o mesmo horário; bloquear 10h–10h30 versus 10h15–10h45; permitir horários adjacentes sem buffer; testar buffers, atualização direta indevida e reagendamento/cancelamento concorrentes.

## Etapa 3 — Atendimento WhatsApp em teste
**Liberada após o aceite da etapa 2; sem mensagens reais.**
- Separar o recebimento da mensagem da conclusão da resposta: uma mensagem já registrada não pode fazer uma resposta interrompida desaparecer nas novas tentativas.
- Persistir trabalho de resposta, resultado e identificador de envio; tratar resultado de envio incerto sem reenvio automático cego.
- Conferir erros de todas as leituras e gravações antes de concluir o processamento.
- Reconciliar status tanto quando chegam antes quanto depois do registro do envio; preservar erros completos e horários informados pela Meta, sem regressão de entregue/lido para enviado.
- Recuperar trabalho pendente de forma justa, sem abandonar silenciosamente eventos após o limite de tentativas; manter falhas finais visíveis para revisão.
- Manter o recebimento dentro do prazo do conector, com processamento durável fora do caminho demorado quando necessário.
- Não prometer atendimento humano sem uma caixa de conversas e resposta manual funcional; completar o encaminhamento previsto no menu.

**Aceite:** recebimento assinado persistido, assinatura inválida rejeitada, duplicação, falha entre recebimento e resposta, retomada, status fora de ordem e callback anterior ao envio. O simulador não pode contatar a Meta nem marcar entrega real.

## Etapa 4 — Confirmações e lembretes
**Liberada após o aceite da etapa 3.**
- Implementar reserva exclusiva do trabalho de envio, com prazo de recuperação: aumentar o contador de tentativas não impede outro executor de assumir o mesmo envio ainda em andamento.
- Guardar identificador e resultado de cada envio, mesmo quando o cliente ainda não possui conversa registrada. Hoje o lembrete só registra a mensagem de saída se houver conversa.
- Completar confirmações, cancelamentos e reagendamentos previstos, além dos lembretes; a fila atual cria principalmente os lembretes.
- Consultar o modelo aprovado para conferir idioma e parâmetros antes de usá-lo fora da janela de 24 horas.
- Verificar a execução periódica e proteger a chamada; nenhuma mensagem simulada deve virar entrega real nos indicadores.

**Aceite:** dois executores simultâneos não enviam o mesmo trabalho; falhas e envios incertos são recuperáveis; reagendamento remove lembretes antigos; não há lembretes já atrasados; todo envio aceito tem registro para acompanhar o retorno.

## Etapa 5 — Qualidade, privacidade e acabamento
**Liberada após o aceite da etapa 4.**
- Consolidar testes de integração para permissões, reservas, respostas e filas, além dos 27 testes atuais.
- Fazer a revisão de segurança e verificar navegação, formulários e estados de erro com conta autenticada.
- Revisar a página de privacidade: ela cita resumos de mensagens, mas a caixa de recebimento guarda o conteúdo integral. Os prazos exibidos não comprovam uma rotina de exclusão. Ajustar a informação ao armazenamento real e validar os prazos com o responsável antes de implementar limpeza.
- Completar os dados de compartilhamento de cada página, incluindo tipo de página e cartão de prévia, preservando seus títulos e descrições próprios.

**Aceite:** nenhuma falha bloqueante, acesso indevido negado, política de privacidade compatível com a retenção efetiva e resultados de testes registrados por etapa.

## Etapa 6 — Uso real
**Não liberada automaticamente pela aprovação deste plano.**
- Depende de autorização explícita para publicar, número WhatsApp Business conectado, modelos aprovados e escolha deste projeto como destino das mensagens recebidas.
- Trocar o destino das mensagens recebidas retira esse recebimento do projeto anterior; explicar isso antes da alteração.
- Validar uma mensagem recebida com assinatura no endereço publicado e um envio pelo aplicativo com retorno real de entrega persistido.
- Fazer um agendamento controlado autorizado. Aceitação pela Meta ou envio pelo aplicativo de celular não comprovam a entrega pelo AgendaPro.

**Aceite:** fluxo real comprovado de ponta a ponta, sem pendências críticas das etapas anteriores.

## Regras de execução
- Usar apenas dados temporários identificados em ambiente isolado para testes destrutivos; nunca alterar nem apagar dados reais para validar.
- Cada etapa termina com seus testes e um resumo do resultado. Não avançar sobre um requisito de aceite que falhou.
- Mudanças no banco devem ser preferencialmente aditivas, preservando a aplicação em uso; operações destrutivas exigem autorização específica.
- A aprovação autoriza iniciar pela etapa 1 e seguir na ordem acima conforme os aceites forem atendidos. Dependências externas ficam explicitamente pendentes; nada continua em segundo plano após uma resposta encerrada.

## Detalhes técnicos
- Preservar TanStack Start, TanStack Router e funções `createServerFn` autenticadas; não introduzir outro framework nem funções externas para lógica interna.
- Manter o envio do token em `src/start.ts`; acesso privilegiado só dentro de handlers após autorização. Webhook e tarefas externas permanecem em `/api/public/*`, com verificação própria do chamador.
- Toda tabela pública nova recebe GRANT explícito e RLS na mesma migration. Restringir EXECUTE das funções privilegiadas e validar seus chamadores; as funções de reserva existentes já revogam acesso público/anônimo.
- Manter horários UTC no banco e apresentação/interpretação no fuso configurado do salão; preservar `America/Sao_Paulo` como configuração atual.
- Registrar decisões estruturais em `AGENTS.md` durante a implementação, sem substituir as regras existentes.