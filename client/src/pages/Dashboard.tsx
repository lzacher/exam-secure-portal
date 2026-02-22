import DashboardLayout from "@/components/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { Activity, AlertCircle, CheckCircle2, Clock, FileText, Lock, Send } from "lucide-react";

function StatCard({
  title,
  value,
  icon: Icon,
  color,
  bg,
}: {
  title: string;
  value: number | string;
  icon: React.ElementType;
  color: string;
  bg: string;
}) {
  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground mb-1">{title}</p>
            <p className="text-3xl font-bold">{value}</p>
          </div>
          <div className={`h-12 w-12 rounded-xl ${bg} flex items-center justify-center`}>
            <Icon className={`h-6 w-6 ${color}`} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const { data: stats, isLoading } = trpc.exams.stats.useQuery();
  const { data: examsList } = trpc.exams.list.useQuery({ limit: 5, offset: 0 });
  const { data: config } = trpc.config.get.useQuery();

  const statusLabel: Record<string, string> = {
    received: "Recebido",
    encrypted: "Criptografado",
    sent: "Enviado",
    error: "Erro",
  };

  const statusClass: Record<string, string> = {
    received: "bg-blue-100 text-blue-700",
    encrypted: "bg-purple-100 text-purple-700",
    sent: "bg-green-100 text-green-700",
    error: "bg-red-100 text-red-700",
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-6xl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Visão geral do sistema de recebimento de exames
            </p>
          </div>
          {config && (
            <div className="hidden md:flex items-center gap-2 text-sm text-muted-foreground bg-muted px-3 py-2 rounded-lg">
              <Activity className="h-4 w-4 text-green-500" />
              <span>Encaminhando para <strong>{config.doctorEmail}</strong></span>
            </div>
          )}
        </div>

        {/* LGPD Banner */}
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3">
          <Lock className="h-5 w-5 text-blue-600 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-blue-800">Sistema em conformidade com a LGPD</p>
            <p className="text-xs text-blue-600 mt-0.5">
              Todos os exames são criptografados com AES-256-GCM antes do armazenamento.
              Logs de auditoria registram cada operação conforme a Lei 13.709/2018.
            </p>
          </div>
        </div>

        {/* Stats */}
        {isLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => (
              <Card key={i}>
                <CardContent className="p-6">
                  <div className="h-16 bg-muted animate-pulse rounded" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard title="Total de Exames" value={stats?.total ?? 0} icon={FileText} color="text-blue-600" bg="bg-blue-50" />
            <StatCard title="Enviados" value={stats?.sent ?? 0} icon={Send} color="text-green-600" bg="bg-green-50" />
            <StatCard title="Processando" value={(stats?.received ?? 0) + (stats?.encrypted ?? 0)} icon={Clock} color="text-yellow-600" bg="bg-yellow-50" />
            <StatCard title="Com Erro" value={stats?.error ?? 0} icon={AlertCircle} color="text-red-600" bg="bg-red-50" />
          </div>
        )}

        {/* Recent Exams */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Exames Recentes
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!examsList?.items?.length ? (
              <div className="text-center py-8 text-muted-foreground">
                <FileText className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm">Nenhum exame recebido ainda.</p>
                <p className="text-xs mt-1">Os exames aparecerão aqui quando forem enviados via WhatsApp.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {examsList.items.map((exam) => (
                  <div key={exam.id} className="flex items-center justify-between p-3 rounded-lg hover:bg-muted/50 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="h-8 w-8 rounded-lg bg-blue-50 flex items-center justify-center">
                        <FileText className="h-4 w-4 text-blue-600" />
                      </div>
                      <div>
                        <p className="text-sm font-medium">{exam.patientName ?? exam.patientPhone}</p>
                        <p className="text-xs text-muted-foreground">
                          {exam.mimeType} · {exam.fileSize ? `${(exam.fileSize / 1024).toFixed(1)} KB` : "—"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusClass[exam.status] ?? "bg-gray-100 text-gray-600"}`}>
                        {statusLabel[exam.status] ?? exam.status}
                      </span>
                      <p className="text-xs text-muted-foreground hidden md:block">
                        {new Date(exam.createdAt).toLocaleString("pt-BR")}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Webhook Info */}
        <Card className="border-dashed">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              Configuração do Webhook Twilio
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-3">
              Configure o seguinte URL no painel do Twilio como webhook de mensagens recebidas (WhatsApp):
            </p>
            <div className="bg-muted rounded-lg p-3 font-mono text-sm break-all select-all">
              {window.location.origin}/api/webhook/twilio
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Método: <strong>HTTP POST</strong> · Configure também o <strong>TWILIO_ACCOUNT_SID</strong> e <strong>TWILIO_AUTH_TOKEN</strong> nas configurações de segredos.
            </p>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
