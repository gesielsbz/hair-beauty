# Connect WhatsApp na Agenda — guia de instalação e proteção

Este guia instala o **Connect WhatsApp** e a **ponte da Agenda** no mesmo servidor dedicado Linux. O serviço usa Baileys e não é a API oficial da Meta. O número pode ser restringido ou banido; use um número que você possa perder e mantenha o modo de teste ativo até autorizar um teste real.

## 1. Como as partes se comunicam

```text
Celular/WhatsApp
       │
       ▼
Connect WhatsApp (127.0.0.1:3000, sem acesso público)
       │  somente loopback
       ▼
Ponte Agenda (Node.js, usuário próprio)
       │  HTTPS + chave da ponte
       ▼
Agenda publicada → fila, atendimento e lembretes
```

A porta `3000` não deve ser aberta no firewall, em um proxy reverso, em um túnel público ou em um serviço de exposição de portas. A tela **WhatsApp → Conectar por QR ou número** da Agenda envia os pedidos à ponte; não é necessário liberar a porta do Connect para usar QR code ou código de pareamento.

## 2. Pré-requisitos

- Servidor Linux com `systemd`, acesso SSH de administrador e Node.js **22 ou mais recente**.
- Um celular com WhatsApp ativo e um número que possa ser vinculado como aparelho conectado.
- Uma única instância do Connect e uma única ponte por instalação.
- Uma chave da ponte gerada e guardada em **Project Settings → Secrets** no Lovable. Não envie essa chave pelo chat, Git, terminal compartilhado ou captura de tela.
- A Agenda publicada para que o servidor alcance `/api/public/whatsapp/connect` na versão pública.

Confira as versões e os caminhos antes de criar os serviços:

```bash
node --version
npm --version
command -v node
command -v npm
```

## 3. Instalar o Connect WhatsApp

Os comandos abaixo usam `/opt/connect-whatsapp/app` e o usuário `connect-whatsapp`. Ajuste os caminhos se o seu servidor usar outra organização.

```bash
sudo adduser --system --group --home /opt/connect-whatsapp connect-whatsapp
sudo git clone https://github.com/gesielsbz/connect-whatsapp /opt/connect-whatsapp/app
sudo chown -R connect-whatsapp:connect-whatsapp /opt/connect-whatsapp
cd /opt/connect-whatsapp/app
sudo -u connect-whatsapp npm ci
sudo -u connect-whatsapp npm run build
sudo install -d -o connect-whatsapp -g connect-whatsapp -m 0700 /var/lib/connect-whatsapp
```

Antes de instalar, revise o repositório e registre a revisão que foi aprovada:

```bash
cd /opt/connect-whatsapp/app
sudo -u connect-whatsapp git rev-parse HEAD
```

Para uma implantação reproduzível, fixe essa revisão em vez de acompanhar automaticamente a branch principal. Não execute duas cópias usando a mesma pasta de sessão.

### Serviço automático do Connect

Crie `/etc/systemd/system/connect-whatsapp.service` com o conteúdo abaixo. Confirme se `/usr/bin/npm` existe; se não existir, substitua pelo caminho informado por `command -v npm`.

```ini
[Unit]
Description=Connect WhatsApp local da Agenda
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=connect-whatsapp
Group=connect-whatsapp
WorkingDirectory=/opt/connect-whatsapp/app
Environment=WHATSAPP_DATA_DIR=/var/lib/connect-whatsapp
Environment=LOG_LEVEL=info
ExecStart=/usr/bin/npm start
Restart=on-failure
RestartSec=5
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/connect-whatsapp

[Install]
WantedBy=multi-user.target
```

Ative e verifique:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now connect-whatsapp
sudo systemctl status connect-whatsapp --no-pager
sudo ss -ltnp | rg '127\.0\.0\.1:3000'
```

O último comando deve mostrar `127.0.0.1:3000` (ou `::1` em uma configuração IPv6 local), nunca `0.0.0.0:3000` ou `[::]:3000`. Se a porta estiver ouvindo em todas as interfaces, pare o serviço e corrija a configuração antes de continuar.

A sessão fica em `/var/lib/connect-whatsapp/whatsapp-session`. Ela contém credenciais sem criptografia: quem copiar essa pasta pode acessar a conta. Não a envie para backup comum, nuvem, repositório ou suporte.

## 4. Instalar a ponte da Agenda

Copie os arquivos do projeto para o servidor, preservando os nomes:

- `scripts/connect-whatsapp/bridge.mjs`
- `scripts/connect-whatsapp/agenda-bridge.service`
- `scripts/connect-whatsapp/agenda-bridge.env.example`

Depois execute:

```bash
sudo install -d -o root -g root -m 0755 /opt/agenda-bridge
sudo cp bridge.mjs /opt/agenda-bridge/bridge.mjs
sudo adduser --system --group --home /var/lib/agenda-bridge agenda-bridge
sudo install -d -o agenda-bridge -g agenda-bridge -m 0700 /var/lib/agenda-bridge
sudo cp agenda-bridge.env.example /etc/agenda-bridge.env
sudo chown root:root /etc/agenda-bridge.env
sudo chmod 0600 /etc/agenda-bridge.env
sudoedit /etc/agenda-bridge.env
```

Preencha o arquivo sem colocar a chave na linha de comando:

```ini
AGENDA_URL=https://hair-beauty.lovable.app
CONNECT_WHATSAPP_LOCAL_URL=http://127.0.0.1:3000
CONNECT_WHATSAPP_BRIDGE_TOKEN=COLE_A_MESMA_CHAVE_DO_FORMULARIO_SEGURO
AGENDA_BRIDGE_DATA_DIR=/var/lib/agenda-bridge
```

`AGENDA_URL` deve ser HTTPS, sem usuário, senha, caminho ou parâmetros. `CONNECT_WHATSAPP_LOCAL_URL` deve permanecer em loopback. A chave precisa ser exatamente a mesma configurada no Lovable; não use uma chave de exemplo.

Instale e inicie a ponte:

```bash
sudo cp agenda-bridge.service /etc/systemd/system/agenda-bridge.service
sudo systemctl daemon-reload
sudo systemctl enable --now agenda-bridge
sudo systemctl status agenda-bridge --no-pager
sudo journalctl -u agenda-bridge -n 50 --no-pager
```

A ponte não precisa de pacotes npm adicionais. O diário `/var/lib/agenda-bridge/journal.json` contém eventos e destinatários; mantenha-o em volume privado, com permissão `0700` na pasta e `0600` no arquivo. Defina retenção e backup criptografado conforme sua política.

## 5. Vincular por QR code ou número do celular

1. Na Agenda, entre como **administrador** e abra **WhatsApp**.
2. Clique em **Conectar por QR ou número**.
3. Confirme que a ponte está respondendo. Se estiver offline, inicie `agenda-bridge` e `connect-whatsapp` no servidor.
4. Escolha uma opção:
   - **QR code**: clique em **Gerar QR code**. No celular, abra WhatsApp → **Aparelhos conectados** → **Conectar um aparelho** e aponte a câmera.
   - **Número do celular**: informe o número com código do país e DDD, por exemplo `+55 11 98765-4321`, e clique em **Gerar código de pareamento**. No celular, escolha **Conectar com número de telefone** e digite os 8 caracteres exibidos.
5. Aguarde a confirmação de **Conectado**. A tentativa expira em até 3 minutos; se expirar, cancele e gere outra.
6. Não compartilhe o QR, o código ou a pasta da sessão. Eles permitem vincular ou usar a conta.
7. Selecionar Connect WhatsApp no painel não desativa o modo de teste. Só desative o modo de teste quando estiver autorizado a fazer um teste real.

A tela da Agenda é o caminho recomendado. A interface local do Connect pode ser usada para diagnóstico por um túnel SSH **privado**, nunca por um proxy público:

```bash
ssh -N -L 3000:127.0.0.1:3000 usuario@seu-servidor
```

Com o túnel ativo, abra `http://127.0.0.1:3000` somente no seu computador. Encerre o túnel ao terminar.

## 6. Proteções obrigatórias

- **Rede:** não crie regra de entrada para a porta `3000`; se houver firewall ou grupo de segurança, confirme que ela não está liberada. Restrinja o SSH a administradores e, quando possível, a IPs confiáveis.
- **Contas:** use os usuários `connect-whatsapp` e `agenda-bridge`, sem sudo e sem compartilhar credenciais entre eles.
- **Arquivos:** mantenha `/etc/agenda-bridge.env` como `root:root` e `0600`; a pasta da sessão e o diário devem ser `0700`/`0600` e pertencer aos usuários correspondentes.
- **Publicação:** não coloque chaves, sessões ou o diário em `public`, no Git, em variáveis `VITE_*` ou em logs.
- **Execução:** mantenha `NoNewPrivileges`, `ProtectSystem`, `ProtectHome`, `PrivateTmp` e `UMask` nos serviços. Não execute como root.
- **Disponibilidade:** uma queda da ponte não significa que uma mensagem foi entregue. Envios interrompidos ficam `unknown` e trabalho de atendimento interrompido fica `needs_review`; não reenvie automaticamente.
- **Atualizações:** revise e teste uma revisão antes de atualizar. Não execute atualização automática não revisada do Connect ou do Baileys.

Para verificar portas e regras no servidor:

```bash
sudo ss -ltnp
sudo ufw status
```

Não execute `ufw enable` sem antes garantir que o SSH de administração continuará liberado; uma regra incorreta pode bloquear seu próprio acesso.

## 7. Validação sem alterar dados reais

Os testes automatizados da Agenda usam respostas simuladas e não enviam WhatsApp. Antes de uso real, valide separadamente:

1. A ponte aparece online e o estado muda para `waiting_qr` ou `waiting_code` ao solicitar um vínculo.
2. O QR ou código é exibido somente para administrador; anônimos e profissionais não recebem esses dados.
3. Uma mensagem de teste autorizada é recebida uma única vez, inclusive quando o evento é repetido.
4. Uma reserva real controlada usa os mesmos horários e regras da Agenda.
5. Envio, entrega, leitura, falha e lembrete real são conferidos no celular e no painel; `queued` não significa enviado.
6. Após a validação, remova apenas os registros temporários identificados e confirme que nenhum dado real foi alterado.

A implantação no servidor, o vínculo do número, o recebimento real, a reserva real, a entrega/leitura e o lembrete real ainda precisam ser comprovados no seu ambiente.

## 8. Diagnóstico rápido

| Sintoma | Verificação |
|---|---|
| A ponte está offline | `systemctl status agenda-bridge connect-whatsapp`; confira `AGENDA_URL`, chave e HTTPS. |
| QR ou código não aparece | `journalctl -u agenda-bridge -n 50 --no-pager`; confirme que `/api/session/link` responde localmente e que o serviço não está ocupado. |
| Serviço reinicia | `journalctl -u connect-whatsapp -n 50 --no-pager`; confirme permissões de `/var/lib/connect-whatsapp`. |
| Número recusado | Confira código do país e DDD; tente QR. Algumas contas exigem passkey, que este serviço não suporta. |
| Mensagem ficou desconhecida | Confira o celular antes de qualquer reenvio; o estado `unknown` exige revisão manual. |
| Precisa desconectar | Use a interface local pelo túnel SSH privado e remova o aparelho também no celular. Troque a chave da ponte se suspeitar de exposição. |

Não confunda heartbeat da ponte com entrega ao destinatário. A integração não elimina os riscos do Baileys nem comprova certificação de privacidade ou conformidade do serviço.
