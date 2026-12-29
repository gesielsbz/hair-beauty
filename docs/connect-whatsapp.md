# Connect WhatsApp na Agenda — servidor dedicado

## O que esta integração faz

A Agenda guarda mensagens recebidas e envios pendentes no Lovable Cloud. Uma ponte Node.js no mesmo servidor do Connect WhatsApp consulta a Agenda por HTTPS e acessa o serviço exclusivamente em `127.0.0.1:3000`. Não abra essa porta na internet. A ponte usa o contrato público do repositório: `GET /api/events`, `GET /api/messages`, `POST /api/chats` e `POST /api/messages`.

A API oficial continua disponível quando a opção Connect WhatsApp está desativada. Lembretes do Connect são textos comuns, não templates da Meta. A fila não comprova envio: os estados são `queued`, `sending`, `sent`, `delivered`, `read`, `failed`, `unknown` e `expired`.

## Instalação (administrador do servidor, Linux, Node.js 22+)

1. Instale e execute https://github.com/gesielsbz/connect-whatsapp seguindo seu README. Mantenha uma única instância com sessão persistente em armazenamento privado e escutando somente em loopback. Fixe uma revisão do repositório revisada antes da implantação.
2. Vincule o número pela tela local do serviço usando um túnel SSH **privado**, não um proxy público: `ssh -L 3000:127.0.0.1:3000 usuario@seu-servidor`. Abra `http://127.0.0.1:3000` no seu computador e conecte o aparelho.
3. Copie `scripts/connect-whatsapp/bridge.mjs` para `/opt/agenda-bridge/bridge.mjs`. Ele não precisa de pacotes adicionais. Crie o usuário de sistema `agenda-bridge` e a pasta `/var/lib/agenda-bridge`, com acesso apenas desse usuário.
4. Copie `agenda-bridge.env.example` para `/etc/agenda-bridge.env`; preencha a **mesma chave** que você copiou do formulário seguro no Lovable. Proteja o arquivo com permissão 0600 para root. Não coloque a chave no chat, no Git ou na linha de comando.
5. Confirme que `/usr/bin/node` é Node.js 22+; ajuste o caminho no serviço se necessário. Instale `agenda-bridge.service` em `/etc/systemd/system/`, execute `sudo systemctl daemon-reload` e `sudo systemctl enable --now agenda-bridge`. O usuário dedicado só precisa de acesso à pasta de estado da ponte; não precisa acessar as credenciais do Baileys.
6. Publique a Agenda para disponibilizar `/api/public/whatsapp/connect` e a chave no site publicado. A chave já fica disponível na prévia ao ser salva; publicar é necessário para a versão pública.
7. Na Agenda → WhatsApp, confirme a presença da ponte e a conexão local. Selecione Connect WhatsApp. O modo de teste continua ativo até você desativá-lo expressamente. Autorize separadamente um teste real com um número de teste.

A rotina automática de lembretes já existente executa a cada 15 minutos (96 vezes por dia); esta integração não muda essa frequência. Com Connect selecionado, a rotina coloca textos na fila, e o servidor dedicado os envia. Não há garantia de pontualidade enquanto o servidor estiver desligado.

## Proteções e limites

- Apenas chamadas com a chave da ponte acessam a fila; administradores ativos consultam e selecionam a integração. Anônimos e profissionais não têm acesso às filas.
- Mensagens recebidas são guardadas antes do processamento. IDs repetidos não criam trabalho duplicado. O atendimento usa as mesmas operações transacionais de reserva, reagendamento e cancelamento da Agenda.
- A ponte só encaminha textos individuais com número de telefone explícito. Grupos, LIDs sem número resolvido, mídias, edições e mensagens anteriores à primeira instalação não iniciam atendimento.
- Se a conexão cair, o diário privado guarda eventos já recebidos pela ponte. Após reconectar, também consulta o histórico em memória do serviço desde a instalação. O serviço original limita seu histórico e perde mensagens em memória ao reiniciar; **não há garantia de recuperar mensagens que o serviço descartou antes de a ponte recebê-las**.
- Envios expiram após uma hora na fila. Um envio interrompido fica `unknown`, sem reenvio automático: um administrador deve conferir pelo celular. Trabalho do atendimento interrompido fica `needs_review`, sem repetir reservas ou respostas às cegas. Essas pendências aparecem como contagem no painel; a consulta detalhada pode ser feita no Lovable Cloud.
- Execute apenas uma ponte por instalação. O diário local contém mensagens e destinatários: armazenamento privado, volume protegido e política de retenção são responsabilidade do servidor.
- O Baileys não é a API oficial. O README alerta para restrição/banimento do número e sessão sem criptografia em disco. Esta ponte não elimina esses riscos. Não foi verificada nenhuma certificação de privacidade ou conformidade do serviço.

## Validação antes do uso real

Os testes locais usam respostas simuladas e não enviam WhatsApp. A implantação no seu servidor, vínculo do número, recebimento real, reserva real, entrega/leitura e lembrete real ainda precisam ser comprovados. Não confunda heartbeat da ponte com entrega ao destinatário.
