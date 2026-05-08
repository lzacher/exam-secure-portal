import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { Bot, CheckCircle2, Eye, EyeOff, Settings as SettingsIcon, Shield, User } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export default function Settings() {
  const { data: config, isLoading, refetch } = trpc.config.get.useQuery();

  const [form, setForm] = useState({
    doctorName: "",
    doctorEmail: "",
    doctorCrm: "",
    specialty: "",
    maxFileSizeMB: 10,
    autoDeleteDays: 0,
  });

  // Estado do painel de IA
  const [aiEnabled, setAiEnabled] = useState(false);
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [aiClinicInfo, setAiClinicInfo] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);

  useEffect(() => {
    if (config) {
      setForm({
        doctorName: config.doctorName ?? "",
        doctorEmail: config.doctorEmail ?? "",
        doctorCrm: config.doctorCrm ?? "",
        specialty: config.specialty ?? "",
        maxFileSizeMB: config.maxFileSizeBytes ? config.maxFileSizeBytes / (1024 * 1024) : 10,
        autoDeleteDays: config.autoDeleteDays ?? 0,
      });
      setAiEnabled((config as any).aiEnabled === 1);
      setGeminiApiKey((config as any).geminiApiKey ?? "");
      setAiClinicInfo((config as any).aiClinicInfo ?? "");
    }
  }, [config]);

  const upsertMutation = trpc.config.upsert.useMutation({
    onSuccess: () => {
      toast.success("Configurações salvas com sucesso!");
      refetch();
    },
    onError: (err) => toast.error(`Erro ao salvar: ${err.message}`),
  });

  const aiMutation = trpc.config.updateAiConfig.useMutation({
    onSuccess: () => {
      toast.success(aiEnabled ? "Agente IA ativado com sucesso!" : "Agente IA desativado.");
      refetch();
    },
    onError: (err) => toast.error(`Erro ao salvar configuração da IA: ${err.message}`),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    upsertMutation.mutate({
      doctorName: form.doctorName,
      doctorEmail: form.doctorEmail,
      doctorCrm: form.doctorCrm || undefined,
      specialty: form.specialty || undefined,
      maxFileSizeBytes: Math.round(form.maxFileSizeMB * 1024 * 1024),
      autoDeleteDays: form.autoDeleteDays,
    });
  };

  const handleSaveAi = () => {
    aiMutation.mutate({
      aiEnabled,
      geminiApiKey: geminiApiKey || undefined,
      aiClinicInfo: aiClinicInfo || undefined,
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
            Configure os dados do médico e as preferências do sistema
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
                  Dados do Médico
                </CardTitle>
                <CardDescription>
                  Informações de identificação do médico responsável pelo portal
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
                    <Label htmlFor="doctorEmail">Email de contato</Label>
                    <Input
                      id="doctorEmail"
                      type="email"
                      value={form.doctorEmail}
                      onChange={(e) => setForm((f) => ({ ...f, doctorEmail: e.target.value }))}
                      placeholder="medico@clinica.com.br"
                    />
                    <p className="text-xs text-muted-foreground">
                      Usado apenas para identificação — nenhum email é enviado automaticamente nesta versão.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="doctorCrm">CRM</Label>
                    <Input
                      id="doctorCrm"
                      value={form.doctorCrm}
                      onChange={(e) => setForm((f) => ({ ...f, doctorCrm: e.target.value }))}
                      placeholder="CRM/RS 123456"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="specialty">Especialidade</Label>
                    <Input
                      id="specialty"
                      value={form.specialty}
                      onChange={(e) => setForm((f) => ({ ...f, specialty: e.target.value }))}
                      placeholder="Urologia"
                    />
                  </div>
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
                <div className="space-y-1.5">
                  <Label htmlFor="autoDeleteDays">Deleção automática de arquivos (dias)</Label>
                  <Input
                    id="autoDeleteDays"
                    type="number"
                    min={0}
                    max={365}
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

        {/* ── Agente IA ─────────────────────────────────────────────────────── */}
        <Card className={aiEnabled ? "border-primary/40 bg-primary/5" : ""}>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Bot className="h-4 w-4" />
              Agente IA — WhatsApp
              <span className={`ml-auto text-xs font-medium px-2 py-0.5 rounded-full ${aiEnabled ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-muted text-muted-foreground"}`}>
                {aiEnabled ? "Ativo" : "Inativo"}
              </span>
            </CardTitle>
            <CardDescription>
              Usa o Gemini (Google AI Studio) para responder perguntas dos pacientes no WhatsApp.
              O fluxo de envio de exames continua funcionando normalmente mesmo com a IA desativada.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Toggle IA */}
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">Habilitar Agente IA</p>
                <p className="text-xs text-muted-foreground">
                  Quando desativado, o bot usa respostas fixas (comportamento original)
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={aiEnabled}
                onClick={() => setAiEnabled((v) => !v)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 ${aiEnabled ? "bg-primary" : "bg-muted-foreground/30"}`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${aiEnabled ? "translate-x-6" : "translate-x-1"}`} />
              </button>
            </div>

            {/* API Key */}
            <div className="space-y-1.5">
              <Label htmlFor="geminiApiKey">API Key do Gemini (Google AI Studio)</Label>
              <div className="relative">
                <Input
                  id="geminiApiKey"
                  type={showApiKey ? "text" : "password"}
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Obtenha gratuitamente em{" "}
                <a href="https://aistudio.google.com" target="_blank" rel="noopener noreferrer" className="text-primary underline">
                  aistudio.google.com
                </a>
                {" "}→ Get API key → Create API key
              </p>
            </div>

            {/* Informações do consultório */}
            <div className="space-y-1.5">
              <Label htmlFor="aiClinicInfo">Informações do consultório (para a IA)</Label>
              <Textarea
                id="aiClinicInfo"
                value={aiClinicInfo}
                onChange={(e) => setAiClinicInfo(e.target.value)}
                placeholder={`Horário de atendimento: Segunda a sexta, 8h às 18h\nEndereço: Rua das Flores, 123 — Porto Alegre/RS\nConvênios aceitos: Unimed, SulAmérica, Bradesco Saúde\nTelefone: (51) 3333-4444\nTempo médio de resposta: até 24 horas úteis`}
                rows={6}
                maxLength={2000}
                className="resize-none text-sm"
              />
              <p className="text-xs text-muted-foreground">
                Essas informações são usadas pela IA para responder perguntas dos pacientes sobre o consultório.
                Máximo 2.000 caracteres. ({aiClinicInfo.length}/2000)
              </p>
            </div>

            <Button
              type="button"
              onClick={handleSaveAi}
              disabled={aiMutation.isPending}
              variant={aiEnabled ? "default" : "outline"}
              className="w-full"
            >
              <Bot className="h-4 w-4 mr-2" />
              {aiMutation.isPending ? "Salvando..." : "Salvar Configuração da IA"}
            </Button>

            {/* Aviso de isolamento */}
            <div className="rounded-lg bg-muted/50 border border-dashed p-3 text-xs text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">Como funciona o isolamento da IA:</p>
              <p>• O fluxo de coleta de nome, CPF e recebimento de arquivos <strong>nunca</strong> passa pela IA</p>
              <p>• A IA só responde mensagens de texto fora do fluxo estruturado (perguntas, saudações)</p>
              <p>• Se a IA estiver indisponível ou desativada, o bot usa respostas fixas automaticamente</p>
              <p>• Para desativar: basta desligar o toggle acima e salvar — sem necessidade de rebuild</p>
            </div>
          </CardContent>
        </Card>

        {/* Variáveis de ambiente */}
        <Card className="border-dashed bg-muted/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Variáveis de ambiente necessárias</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 text-xs font-mono">
              {[
                ["TWILIO_ACCOUNT_SID", "Account SID do Twilio"],
                ["TWILIO_AUTH_TOKEN", "Auth Token do Twilio"],
                ["TWILIO_WHATSAPP_FROM", "Número WhatsApp Business (ex: whatsapp:+5551...)"],
                ["ENCRYPTION_KEY", "Chave de criptografia AES-256 (64 hex chars)"],
                ["DATABASE_URL", "String de conexão MySQL/MariaDB"],
                ["JWT_SECRET", "Segredo para assinatura dos cookies de sessão"],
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
