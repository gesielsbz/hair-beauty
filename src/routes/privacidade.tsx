import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/privacidade")({
  head: () => ({ meta: [{ title: "Privacidade (LGPD) — AgendaPro" }, { name: "description", content: "Quais dados guardamos, por quê e por quanto tempo." }, { property: "og:title", content: "Privacidade (LGPD) — AgendaPro" }, { property: "og:description", content: "Quais dados guardamos, por quê e por quanto tempo." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => (
    <div className="mx-auto max-w-2xl space-y-4 p-6 md:p-12">
      <h1 className="text-4xl">Privacidade e proteção de dados</h1>
      <p>Tratamos dados pessoais apenas para agendar e lembrar atendimentos (finalidade e minimização, conforme a LGPD).</p>
      <h2 className="text-2xl">Dados armazenados</h2>
      <ul className="list-disc space-y-1 pl-6">
        <li><b>Clientes:</b> nome, telefone (WhatsApp), e-mail opcional, observações operacionais e consentimento para comunicações — mantidos enquanto o cadastro estiver ativo ou até pedido de exclusão.</li>
        <li><b>Agendamentos:</b> serviço, profissional, data e status — mantidos por até 5 anos para histórico.</li>
        <li><b>WhatsApp:</b> resumo curto das mensagens e status de entrega — 180 dias. Contexto de conversa expira em 30 minutos.</li>
        <li><b>Registros de auditoria:</b> ações administrativas, sem dados pessoais desnecessários — 1 ano.</li>
      </ul>
      <h2 className="text-2xl">Seus direitos</h2>
      <p>Você pode solicitar acesso, correção ou exclusão dos seus dados e deixar de receber mensagens promocionais respondendo “6” no WhatsApp para falar com um atendente, ou pelo telefone do estabelecimento.</p>
    </div>
  ),
});
