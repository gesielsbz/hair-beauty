# AgendaPro Hairstyles & Beauty Salons — Plano técnico

O documento pede um plano antes da implementação. Construção em etapas, com o app funcionando ao fim de cada uma.

## Escolhas e ajustes ao documento
- **Backend:** Lovable Cloud (banco PostgreSQL, login, armazenamento e funções de servidor), usado em todo o projeto.
- **Funções de servidor:** a plataforma usa funções de servidor da própria aplicação no lugar de "Edge Functions". As responsabilidades pedidas (webhook, envio, processamento, lembretes, status) ficam iguais, só muda onde rodam.
- **WhatsApp:** API oficial da Meta pelo conector WhatsApp do Lovable. Os tokens ficam guardados pelo Lovable e você não precisa criar app nem colar credenciais da Meta. A assinatura dos webhooks é validada. Se você quiser mesmo usar seus próprios tokens da Meta (WHATSAPP_ACCESS_TOKEN etc.), me avise.
- **Modo de teste:** um simulador de WhatsApp no painel, identificado como "Modo de teste", que nunca marca mensagens como entregues pela Meta.
- **Visual:** tons grafite e marfim com detalhe em bronze, títulos com serifa elegante e texto em sans legível. Menu lateral no desktop e barra inferior no celular.

## Etapa 1 — Fundação
- Login por e-mail e senha, recuperação de senha, logout e páginas protegidas.
- Perfis administrador e profissional (permissões guardadas numa tabela separada). Sem cadastro público: o primeiro usuário vira administrador e depois só o administrador cria usuários.
- Todas as tabelas do documento: business_settings, customers, professionals, services, professional_services, working_hours, availability_blocks, appointments, whatsapp_conversations, whatsapp_messages, whatsapp_webhook_events, notification_jobs e audit_logs.
- RLS em todas as tabelas. O profissional vê apenas a própria agenda e os dados mínimos dos clientes dele.
- Dashboard com indicadores calculados a partir dos dados reais.

## Etapa 2 — Cadastros e agenda
- Clientes (telefone em formato E.164 e sem duplicados), serviços (preço em centavos, buffers), profissionais (jornada, pausas, folgas, bloqueios) e configurações do estabelecimento.
- Agenda com visões de dia, semana e mês, filtros e novo agendamento ao clicar num horário livre.
- Reserva atômica no banco: uma restrição de exclusão (btree_gist) sobre o intervalo ocupado com buffers, valendo para os status pending e confirmed. Uma única função no banco faz validar e reservar juntos. Quando o horário não está livre, ela informa o motivo e sugere alternativas.
- Reagendamento e cancelamento atômicos, sem repetir a operação, e com registro na auditoria.
- Relatórios por período com exportação em CSV, separando "faturamento estimado" de pagamento recebido.

## Etapa 3 — WhatsApp (teste)
- Webhook em `/api/public/whatsapp/webhook`, com assinatura verificada, caixa de entrada sem duplicados e reprocessamento seguro.
- Conversa com estado e expiração: menu de 6 opções, agendar, consultar, reagendar, cancelar, ver preços e falar com atendente. Só confirma depois de reservar de fato no banco.
- Atualização dos status de envio, entrega, leitura e falha.

## Etapa 4 — Confirmações e lembretes
- Fila notification_jobs com chave de idempotência única e controle de tentativas.
- Execução periódica no servidor (pg_cron chamando uma rota protegida), com templates quando a janela de 24h estiver fechada.

## Etapa 5 — Qualidade e segurança
- Testes automatizados das regras de disponibilidade, fuso horário, telefone e concorrência (duas reservas simultâneas e sobreposição parcial de 10h–10h30 com 10h15–10h45), além de webhook, idempotência e permissões.
- Varredura de segurança e página de privacidade (LGPD) listando os dados guardados e por quanto tempo.

## Etapa 6 — Produção
Depende de você: conectar o número de WhatsApp Business, aprovar os templates na Meta e fazer um agendamento real controlado. Não vou declarar a integração concluída sem uma comunicação real comprovada.

## Detalhes técnicos
- Horários em timestamptz (UTC), exibidos e interpretados em America/Sao_Paulo com date-fns-tz.
- Funções de servidor com `requireSupabaseAuth`. O webhook usa `@lovable.dev/webhooks-js`.
- Os serviços de exemplo (Penteados 30min, Cursos 120min, etc.) entram como dados editáveis e sem preço definitivo.
