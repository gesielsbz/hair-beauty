import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, CheckCircle2, QrCode as QrCodeIcon, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, AdminOnly } from "@/components/app-shell";
import { ConnectQrCode } from "@/components/connect-qr";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getConnectStatus,
  requestConnectLink,
  cancelConnectLink,
} from "@/lib/whatsapp/connect.functions";
import { normalizePhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/whatsapp-conexao")({
  head: () => ({
    meta: [
      { title: "Conectar WhatsApp — AgendaPro" },
      { name: "description", content: "Vincule o WhatsApp por QR code ou número do celular." },
      { property: "og:title", content: "Conectar WhatsApp — AgendaPro" },
      {
        property: "og:description",
        content: "Vincule o WhatsApp por QR code ou número do celular.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AdminOnly>
      <ConnectWhatsApp />
    </AdminOnly>
  ),
});

const reasons: Record<string, string> = {
  link_expired: "O tempo para vincular acabou. Gere um novo código.",
  link_failed: "O WhatsApp encerrou a tentativa. Gere um novo código.",
  pairing_code_failed: "O WhatsApp não emitiu o código. Confira o número ou use o QR code.",
  invalid_phone: "Informe o número com código do país e DDD.",
  busy: "O serviço está ocupado. Aguarde e tente novamente.",
  already_linked: "Este WhatsApp já está vinculado.",
  forbidden: "O WhatsApp recusou esta sessão.",
};

function ConnectWhatsApp() {
  const qc = useQueryClient();
  const getStatus = useServerFn(getConnectStatus);
  const requestLink = useServerFn(requestConnectLink);
  const cancelLink = useServerFn(cancelConnectLink);
  const status = useQuery({
    queryKey: ["wa-connect"],
    queryFn: () => getStatus(),
    refetchInterval: 3000,
  });
  const [method, setMethod] = useState<"qr" | "code">("qr");
  const [phone, setPhone] = useState("");
  const start = useMutation({
    mutationFn: requestLink,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa-connect"] }),
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Não foi possível solicitar o vínculo."),
  });
  const cancel = useMutation({
    mutationFn: () => cancelLink(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa-connect"] }),
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Não foi possível cancelar o vínculo."),
  });

  const connection = status.data?.connection;
  const active =
    Boolean(status.data?.linkPending) ||
    Boolean(connection?.linkExpiresAt && connection.linkExpiresAt > Date.now());
  const connected = Boolean(status.data?.online);
  const bridgeReady = Boolean(status.data?.bridgeOnline);
  const reason = connection?.reason
    ? (reasons[connection.reason] ?? "Não foi possível concluir o vínculo. Tente novamente.")
    : null;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (method === "qr") return start.mutate({ data: { method: "qr" } });
    const normalized = normalizePhone(phone);
    if (!normalized)
      return toast.error(
        "Informe o número com código do país e DDD, por exemplo +55 11 98765-4321.",
      );
    start.mutate({ data: { method: "code", phone: normalized } });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Conectar WhatsApp"
        subtitle="Escolha QR code ou número do celular para vincular o aparelho."
      >
        <Button asChild variant="outline">
          <Link to="/whatsapp">
            <ArrowLeft /> Voltar ao WhatsApp
          </Link>
        </Button>
      </PageHeader>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="font-display text-2xl">Vincular aparelho</CardTitle>
            {connected ? <Badge>Conectado</Badge> : <Badge variant="outline">Não conectado</Badge>}
          </div>
          <CardDescription>
            O serviço continua protegido no servidor dedicado. Não compartilhe o QR code ou o código
            de pareamento.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {status.isError && (
            <p role="alert" className="text-sm text-destructive">
              Não foi possível consultar a ponte. Use Verificar conexão para tentar novamente.
            </p>
          )}
          {status.data && !bridgeReady && (
            <div role="status" className="space-y-2 rounded-md bg-muted p-3 text-sm">
              <p className="font-medium">
                {status.data.last_seen_at
                  ? "A ponte do servidor está offline."
                  : "A ponte ainda não se conectou à Agenda."}
              </p>
              <p>
                O QR code é emitido pelo WhatsApp no servidor dedicado. Sem a ponte funcionando,
                a Agenda não consegue recebê-lo. Ativar a integração não inicia o servidor.
              </p>
              <details open={start.isError}>
                <summary className="cursor-pointer font-medium">Como liberar a geração do código</summary>
                <ol className="mt-2 list-decimal space-y-1 pl-5">
                  <li>Instale e inicie o Connect WhatsApp e a ponte da Agenda no servidor dedicado.</li>
                  <li>Configure a ponte com o endereço da Agenda publicada e a mesma chave secreta da Agenda. Não compartilhe essa chave.</li>
                  <li>Mantenha o Connect acessível apenas dentro do servidor; não abra a porta 3000 ao público.</li>
                  <li>Use Verificar conexão. Quando a ponte estiver online, clique em Gerar QR code.</li>
                </ol>
              </details>
            </div>
          )}
          {(!bridgeReady || status.isError) && (
            <Button variant="outline" disabled={status.isFetching} onClick={() => void status.refetch()}>
              {status.isFetching ? "Verificando conexão…" : "Verificar conexão"}
            </Button>
          )}
          {connected ? (
            <div className="flex items-center gap-3 rounded-md bg-muted p-4" role="status">
              <CheckCircle2 className="text-primary" aria-hidden />
              <div>
                <p className="font-medium">WhatsApp conectado</p>
                <p className="text-sm text-muted-foreground">
                  {connection?.user?.phone ?? "Aparelho vinculado"}
                  {connection?.user?.name ? ` · ${connection.user.name}` : ""}
                </p>
              </div>
            </div>
          ) : (
            <>
              <div role="tablist" aria-label="Forma de vincular" className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  role="tab"
                  id="tab-qr"
                  aria-selected={method === "qr"}
                  aria-controls="link-panel"
                  disabled={active}
                  onClick={() => setMethod("qr")}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-md border px-3 py-3 text-sm font-medium",
                    method === "qr"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-background",
                  )}
                >
                  <QrCodeIcon aria-hidden /> QR code
                </button>
                <button
                  type="button"
                  role="tab"
                  id="tab-code"
                  aria-selected={method === "code"}
                  aria-controls="link-panel"
                  disabled={active}
                  onClick={() => setMethod("code")}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-md border px-3 py-3 text-sm font-medium",
                    method === "code"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-background",
                  )}
                >
                  <Smartphone aria-hidden /> Número do celular
                </button>
              </div>
              <div
                id="link-panel"
                role="tabpanel"
                aria-labelledby={`tab-${method}`}
                className="space-y-4"
              >
                <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                  <li>
                    No celular, abra o WhatsApp e entre em <strong>Aparelhos conectados</strong>.
                  </li>
                  <li>
                    Toque em <strong>Conectar um aparelho</strong>.
                  </li>
                  <li>
                    {method === "qr"
                      ? "Aponte a câmera para o QR code."
                      : "Escolha Conectar com número de telefone e digite o código exibido."}
                  </li>
                </ol>
                {reason && !active && (
                  <p
                    role="alert"
                    className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
                  >
                    {reason}
                  </p>
                )}
                {start.isError && !active && (
                  <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                    {start.error instanceof Error ? start.error.message : "Não foi possível solicitar o vínculo."}
                  </p>
                )}
                {active ? (
                  <div className="flex flex-col items-center gap-4 rounded-lg border p-4 text-center">
                    {connection?.status === "waiting_qr" && connection.qr ? (
                      <ConnectQrCode value={connection.qr} />
                    ) : connection?.status === "waiting_code" && connection.pairingCode ? (
                      <p
                        className="font-mono text-4xl tracking-[0.2em]"
                        role="status"
                        aria-label={`Código de pareamento: ${connection.pairingCode}`}
                      >
                        {connection.pairingCode.slice(0, 4)}-{connection.pairingCode.slice(4)}
                      </p>
                    ) : (
                      <p role="status" className="text-sm text-muted-foreground">
                        Aguardando o serviço gerar o vínculo…
                      </p>
                    )}
                    <p className="text-sm text-muted-foreground">
                      A tentativa expira em até 3 minutos.
                    </p>
                    <Button
                      variant="outline"
                      disabled={cancel.isPending}
                      onClick={() => cancel.mutate()}
                    >
                      Cancelar tentativa
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={submit} className="space-y-3">
                    {method === "code" && (
                      <div className="space-y-1">
                        <Label htmlFor="connect-phone">Número deste WhatsApp</Label>
                        <Input
                          id="connect-phone"
                          type="tel"
                          autoComplete="tel"
                          placeholder="+55 11 98765-4321"
                          value={phone}
                          onChange={(event) => setPhone(event.target.value)}
                        />
                      </div>
                    )}
                    <Button type="submit" disabled={status.isLoading || start.isPending}>
                      {start.isPending
                        ? "Solicitando…"
                        : method === "qr"
                          ? "Gerar QR code"
                          : "Gerar código de pareamento"}
                    </Button>
                  </form>
                )}
              </div>
            </>
          )}
          <p className="text-xs text-muted-foreground">
            Este serviço usa uma API não oficial. O WhatsApp pode restringir a conta; o modo de
            teste continua ativo até ser desativado expressamente.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
