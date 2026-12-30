# Etapa atual autorizada: Connect WhatsApp em servidor dedicado
- [x] Diagnosticar botão de QR bloqueado com ponte nunca conectada; mostrar erro ao solicitar, instruções e nova consulta sem alterar dados reais.
- [x] Analisar contrato e limitações do repositório e preservar sua API local protegida.
- [x] Guardar escolha do servidor dedicado e configurar chave compartilhada em formulário seguro.
- [x] Adicionar ponte autenticada, filas duráveis e seleção explícita do serviço no painel.
- [x] Preparar ponte Node.js e instruções de instalação no servidor dedicado.
- [x] Preparar guia passo a passo de instalação, proteção e diagnóstico da ponte no servidor dedicado.
- [x] Criar tela administrativa de vínculo por QR code ou número do celular, com cancelamento e estado de conexão.
- [x] Testar contrato, chamadas locais e tela desktop/celular sem enviar mensagens reais.
- [x] Testar autenticação, painel desktop/celular, recebimento duplicado, fila e modo de teste sem WhatsApp real; recibo antecipado, ordem e resultado desconhecido validados no PostgreSQL com registros temporários.
- [ ] Instalar no servidor do usuário, vincular o número e republicar; depende do acesso ao servidor e ação do usuário.
- [ ] Comprovar mensagem, agendamento e lembrete reais; depende da implantação e autorização para teste real.

## Pendências anteriores fora desta etapa
# Etapa autorizada: permissões
# Etapa atual autorizada: portfólio
- [x] Adicionar MCP protegido por OAuth e consultas respeitando permissões existentes; catálogo gerado com 3 ferramentas somente leitura.
- [x] Adicionar consulta da agenda para agentes no navegador; validar acesso autenticado, recusa de chamadas anônimas e tokens de sessão, retorno ao consentimento e 45 testes automatizados.
- [x] Consultar catálogo, agenda e disponibilidade real sem modificar dados; testar permitir/cancelar, falhas e redirecionamento já autorizado com respostas simuladas.
- [ ] Validar conexão OAuth completa com cliente externo após republicação; autorização real ainda não exercitada. Registro nativo WebMCP não disponível no navegador de testes.
- [x] Corrigir cadastro autorizado de acesso profissional e validar com conta temporária, mantendo cadastro público fechado.
- [x] Cadastrar fotos por profissional e exibir abaixo dos serviços.
- [x] Validar envio autenticado, visualização pública, legenda e remoção somente com registros temporários.

- [ ] Fechar configuração inicial com disputa segura de primeiro administrador.
- [ ] Negar acesso a contas inativas e sem papel no banco e no servidor.
- [ ] Tornar alterações de usuários, papéis, vínculos e auditoria atômicas; compensar criação de conta se falhar.
- [ ] Restringir profissionais à própria agenda e aos dados necessários dos clientes.
- [ ] Executar testes reproduzíveis e verificar painel autenticado usando apenas registros temporários.
- [ ] Relatar resultado e aguardar aprovação antes da etapa 2.

Fora desta etapa: regras de horários/cancelamento, processamento WhatsApp, lembretes e publicação.- [ ] Página pública de agendamento por profissional (modelo: pritweb link)

## Novo pedido: usuário Elton
- [ ] Criar conta Elton (eltons.souz@gmail.com) com perfil Administrador; bloqueado na senha — 123456789 recusada pelo backend por ser fácil de adivinhar.
