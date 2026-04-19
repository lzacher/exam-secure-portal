import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileText,
  Lock,
  LogIn,
  Mail,
  RefreshCw,
  Settings,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useState } from "react";

const ACTION_MAP: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  exam_received:      { label: "Exame Recebido",       icon: FileText,    color: "text-blue-600" },
  exam_encrypted:     { label: "Criptografado",         icon: Lock,        color: "text-purple-600" },
  exam_uploaded_s3:   { label: "Armazenado (S3)",       icon: Upload,      color: "text-indigo-600" },
  exam_sent_email:    { label: "Email Enviado",          icon: Mail,        color: "text-green-600" },
  exam_resent_email:  { label: "Email Reenviado",        icon: Mail,        color: "text-teal-600" },
  exam_error:         { label: "Erro",                   icon: AlertCircle, color: "text-red-600" },
  config_updated:     { label: "Config. Atualizada",     icon: Settings,    color: "text-orange-600" },
  admin_login:        { label: "Login Admin",            icon: LogIn,       color: "text-slate-600" },
  admin_viewed_exam:  { label: "Exame Visualizado",      icon: Eye,         color: "text-slate-600" },
};

export default function AuditLogs() {
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 50;

  const { data, isLoading, refetch } = trpc.audit.list.useQuery({
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-6xl">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <ShieldCheck className="h-6 w-6" />
              Logs de Auditoria
            </h1>
            <p className="text-muted-foreground text-sm mt-1">
              Rastreabilidade completa de todas as operações — conformidade LGPD (Art. 37)
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Atualizar
          </Button>
        </div>

        {/* LGPD Note */}
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-amber-600 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-amber-800">Registro de Auditoria — LGPD Art. 37</p>
            <p className="text-xs text-amber-700 mt-0.5">
              O controlador e o operador devem manter registro das operações de tratamento de dados pessoais que realizarem.
              Este log registra todas as operações sobre dados de saúde dos pacientes.
            </p>
          </div>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              {data ? `${data.total} registro${data.total !== 1 ? "s" : ""}` : "Carregando..."}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 space-y-3">
                {[...Array(8)].map((_, i) => (
                  <div key={i} className="h-12 bg-muted animate-pulse rounded-lg" />
                ))}
              </div>
            ) : !data?.items?.length ? (
              <div className="text-center py-16 text-muted-foreground">
                <ShieldCheck className="h-12 w-12 mx-auto mb-4 opacity-20" />
                <p className="font-medium">Nenhum log registrado</p>
                <p className="text-sm mt-1">Os logs aparecerão aqui quando o sistema processar exames.</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-12 gap-2 px-4 py-2 text-xs font-medium text-muted-foreground border-b bg-muted/30">
                  <div className="col-span-1">#</div>
                  <div className="col-span-2">Ação</div>
                  <div className="col-span-4">Descrição</div>
                  <div className="col-span-2">Realizado por</div>
                  <div className="col-span-2">IP</div>
                  <div className="col-span-1">Data</div>
                </div>
                {data.items.map((log) => {
                  const action = ACTION_MAP[log.action] ?? { label: log.action, icon: FileText, color: "text-gray-600" };
                  const ActionIcon = action.icon;
                  return (
                    <div key={log.id} className="grid grid-cols-12 gap-2 px-4 py-3 border-b last:border-0 hover:bg-muted/20 transition-colors items-center text-sm">
                      <div className="col-span-1 text-xs text-muted-foreground font-mono">{log.id}</div>
                      <div className="col-span-2">
                        <div className={`flex items-center gap-1.5 ${action.color}`}>
                          <ActionIcon className="h-3.5 w-3.5 shrink-0" />
                          <span className="text-xs font-medium">{action.label}</span>
                        </div>
                        {log.examId && (
                          <span className="text-xs text-muted-foreground">Exame #{log.examId}</span>
                        )}
                      </div>
                      <div className="col-span-4 text-xs text-muted-foreground truncate" title={log.description ?? ""}>
                        {log.description ?? "—"}
                      </div>
                      <div className="col-span-2 text-xs text-muted-foreground truncate">
                        {log.performedBy ?? "sistema"}
                      </div>
                      <div className="col-span-2 text-xs text-muted-foreground font-mono">
                        {log.ipAddress ?? "—"}
                      </div>
                      <div className="col-span-1 text-xs text-muted-foreground whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleDateString("pt-BR")}
                        <br />
                        <span className="text-muted-foreground/60">
                          {new Date(log.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </CardContent>
        </Card>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Página {page + 1} de {totalPages}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>
                Anterior
              </Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage(p => p + 1)}>
                Próxima
              </Button>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
