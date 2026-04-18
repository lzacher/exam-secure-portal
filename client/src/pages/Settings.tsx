import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { trpc } from "@/lib/trpc";
import { CheckCircle2, Mail, Settings as SettingsIcon, Shield, User } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export default function Settings() {
  const { data: config, isLoading, refetch } = trpc.config.get.useQuery();

  const [form, setForm] = useState({
    doctorName: "",
    doctorEmail: "",
    doctorCrm: "",
    specialty: "",
    fromEmail: "exames@noreply.com",
    fromName: "Portal Seguro de Exames",
    maxFileSizeMB: 10,
    pushNotificationsEnabled: true,
    emailNotificationEnabled: true,
    emailAttachmentEnabled: true,
    autoDeleteDays: 0,
  });

  useEffect(() => {
    if (config) {
      setForm({
        doctorName: config.doctorName ?? "",
        doctorEmail: config.doctorEmail ?? "",
        doctorCrm: config.doctorCrm ?? "",
        specialty: config.specialty ?? "",
        fromEmail: config.fromEmail ?? "onboarding@resend.dev",
        fromName: config.fromName ?? "Portal Seguro de Exames",
        maxFileSizeMB: config.maxFileSizeBytes ? config.maxFileSizeBytes / (1024 * 1024) : 10,
        pushNotificationsEnabled: config.pushNotificationsEnabled === 1,
        emailNotificationEnabled: config.emailNotificationEnabled !== 0,
        emailAttachmentEnabled: config.emailAttachmentEnabled !== 0,
        autoDeleteDays: config.autoDeleteDays ?? 0,
      });
    }
  }, [config]);

  const upsertMutation = trpc.config.upsert.useMutation({
    onSuccess: () => {
      toast.success("Configurações salvas com sucesso!");
      refetch();
    },
    onError: (err) => toast.error(`Erro ao salvar: ${err.message}`),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    upsertMutation.mutate({
      doctorName: form.doctorName,
      doctorEmail: form.doctorEmail,
      doctorCrm: form.doctorCrm || undefined,
      specialty: form.specialty || undefined,
      fromEmail: form.fromEmail,
      fromName: form.fromName,
      maxFileSizeBytes: Math.round(form.maxFileSizeMB * 1024 * 1024),
      pushNotificationsEnabled: form.pushNotificationsEnabled,
      emailNotificationEnabled: form.emailNotificationEnabled,
      emailAttachmentEnabled: form.emailAttachmentEnabled,
      autoDeleteDays: form.autoDeleteDays,
    });
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-2xl">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <SettingsIcon className="h-6 w-6" />
            Configurações
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Configure o médico destinatário e as preferências do sistema
          </p>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-32 bg-muted animate-pulse rounded-xl" />
            ))}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Dados do Médico */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <User className="h-4 w-4" />
                  Dados do Médico Destinatário
                </CardTitle>
                <CardDescription>
                  Os exames recebidos serão encaminhados para este médico
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="col-span-2 space-y-1.5">
                    <Label htmlFor="doctorName">Nome completo *</Label>
                    <Input
                      id="doctorName"
                      value={form.doctorName}
                      onChange={(e) => setForm((f) => ({ ...f, doctorName: e.target.value }))}
                      placeholder="Dr. João Silva"
                      required
                    />
                  </div>
                  <div className="col-span-2 space-y-1.5">
                    <Label htmlFor="doctorEmail">Email de destino *</Label>
                    <Input
                      id="doctorEmail"
                      type="email"
                      value={form.doctorEmail}
                      onChange={(e) => setForm((f) => ({ ...f, doctorEmail: e.target.value }))}
                      placeholder="medico@clinica.com.br"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="doctorCrm">CRM</Label>
                    <Input
                      id="doctorCrm"
                      value={form.doctorCrm}
                      onChange={(e) => setForm((f) => ({ ...f, doctorCrm: e.target.value }))}
                      placeholder="CRM/SP 123456"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="specialty">Especialidade</Label>
                    <Input
                      id="specialty"
                      value={form.specialty}
                      onChange={(e) => setForm((f) => ({ ...f, specialty: e.target.value }))}
                      placeholder="Cardiologia"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Email Remetente */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Mail className="h-4 w-4" />
                  Configurações de Email (Resend)
                </CardTitle>
                <CardDescription>
                  Configure o remetente dos emails enviados ao médico
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="fromName">Nome do remetente</Label>
                  <Input
                    id="fromName"
                    value={form.fromName}
                    onChange={(e) => setForm((f) => ({ ...f, fromName: e.target.value }))}
                    placeholder="Portal Seguro de Exames"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="fromEmail">Email remetente</Label>
                  <Input
                    id="fromEmail"
                    type="email"
                    value={form.fromEmail}
                    onChange={(e) => setForm((f) => ({ ...f, fromEmail: e.target.value }))}
                    placeholder="exames@seudominio.com"
                  />
                  <p className="text-xs text-muted-foreground">
                    O domínio deve estar verificado no Resend.
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Segurança e Limites */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Shield className="h-4 w-4" />
                  Segurança e Limites
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="maxSize">Tamanho máximo de arquivo (MB)</Label>
                  <Input
                    id="maxSize"
                    type="number"
                    min={1}
                    max={50}
                    value={form.maxFileSizeMB}
                    onChange={(e) => setForm((f) => ({ ...f, maxFileSizeMB: Number(e.target.value) }))}
                  />
                  <p className="text-xs text-muted-foreground">
                    Arquivos aceitos: PDF, JPG, PNG. Máximo recomendado: 10 MB.
                  </p>
                </div>
                <div className="flex items-center justify-between rounded-lg border p-4">
                  <div>
                    <p className="text-sm font-medium">Notificações push</p>
                    <p className="text-xs text-muted-foreground">
                      Receber notificação quando um novo exame chegar
                    </p>
                  </div>
                  <Switch
                    checked={form.pushNotificationsEnabled}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, pushNotificationsEnabled: v }))}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-4">
                  <div>
                    <p className="text-sm font-medium">Notificação por e-mail ao receber exame</p>
                    <p className="text-xs text-muted-foreground">
                      Quando desativado, nenhum e-mail é enviado — acesse o Dashboard para ver os exames
                    </p>
                  </div>
                  <Switch
                    checked={form.emailNotificationEnabled}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, emailNotificationEnabled: v }))}
                  />
                </div>
                {form.emailNotificationEnabled && (
                  <div className="flex items-center justify-between rounded-lg border p-4">
                    <div>
                      <p className="text-sm font-medium">Enviar exame em anexo no e-mail</p>
                      <p className="text-xs text-muted-foreground">
                        Quando desativado, o e-mail é apenas uma notificação leve com link para o Dashboard
                      </p>
                    </div>
                    <Switch
                      checked={form.emailAttachmentEnabled}
                      onCheckedChange={(v) => setForm((f) => ({ ...f, emailAttachmentEnabled: v }))}
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="autoDeleteDays">Deleção automática de arquivos (dias)</Label>
                  <Input
                    id="autoDeleteDays"
                    type="number"
                    min={0}
                    max={30}
                    value={form.autoDeleteDays}
                    onChange={(e) => setForm((f) => ({ ...f, autoDeleteDays: Number(e.target.value) }))}
                  />
                  <p className="text-xs text-muted-foreground">
                    Arquivos de exames <strong>concluídos</strong> são removidos automaticamente após este prazo.
                    Defina <strong>0</strong> para desativar. Os metadados de auditoria são sempre preservados.
                  </p>
                </div>
              </CardContent>
            </Card>

            <Button type="submit" className="w-full" disabled={upsertMutation.isPending}>
              <CheckCircle2 className="h-4 w-4 mr-2" />
              {upsertMutation.isPending ? "Salvando..." : "Salvar Configurações"}
            </Button>
          </form>
        )}

        {/* Webhook Info */}
        <Card className="border-dashed bg-muted/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Variáveis de ambiente necessárias</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 text-xs font-mono">
              {[
                ["TWILIO_ACCOUNT_SID", "Account SID do Twilio"],
                ["TWILIO_AUTH_TOKEN", "Auth Token do Twilio"],
                ["RESEND_API_KEY", "Chave de API do Resend"],
                ["ENCRYPTION_KEY", "Chave de criptografia AES-256 (64 hex chars)"],
              ].map(([key, desc]) => (
                <div key={key} className="flex items-start gap-2">
                  <span className="text-primary font-semibold">{key}</span>
                  <span className="text-muted-foreground">— {desc}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
