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
  MessageCircle,
  MessageSquare,
  RefreshCw,
  Settings,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Timer,
  Upload,
  UserCheck,
  UserPlus,
  XCircle,
} from "lucide-react";
import { useState } from "react";

const ACTION_MAP: Record<string, { label: string; icon: React.ElementType; color: string; category: "exame" | "conversa" | "sistema" }> = {
  // ── Eventos de exame ──────────────────────────────────────────────────────────
  exam_received:       { label: "Exame Recebido",        icon: FileText,       color: "text-blue-600",    category: "exame" },
  exam_encrypted:      { label: "Criptografado",          icon: Lock,           color: "text-purple-600",  category: "exame" },
  exam_uploaded_s3:    { label: "Armazenado (S3)",        icon: Upload,         color: "text-indigo-600",  category: "exame" },
  exam_sent_email:     { label: "Email Enviado",           icon: Mail,           color: "text-green-600",   category: "exame" },
  exam_resent_email:   { label: "Email Reenviado",         icon: Mail,           color: "text-teal-600",    category: "exame" },
  exam_error:          { label: "Erro no Exame",           icon: AlertCircle,    color: "text-red-600",     category: "exame" },
  // ── Eventos de conversa WhatsApp ──────────────────────────────────────────────
  conv_first_contact:  { label: "Primeiro Contato",       icon: UserPlus,       color: "text-cyan-600",    category: "conversa" },
  conv_name_received:  { label: "Nome Coletado",           icon: UserCheck,      color: "text-cyan-700",    category: "conversa" },
  conv_name_invalid:   { label: "Nome Inválido",           icon: XCircle,        color: "text-orange-500",  category: "conversa" },
  conv_cpf_received:   { label: "CPF Coletado",            icon: UserCheck,      color: "text-cyan-700",    category: "conversa" },
  conv_cpf_invalid:    { label: "CPF Inválido",            icon: XCircle,        color: "text-orange-500",  category: "conversa" },
  conv_registered:     { label: "Paciente Cadastrado",     icon: CheckCircle2,   color: "text-green-600",   category: "conversa" },
  conv_file_received:  { label: "Arquivo Recebido",        icon: FileText,       color: "text-blue-600",    category: "conversa" },
  conv_file_invalid:   { label: "Arquivo Rejeitado",       icon: XCircle,        color: "text-red-500",     category: "conversa" },
  conv_debounce_start: { label: "Aguardando Agrupamento",  icon: Timer,          color: "text-slate-400",   category: "conversa" },
  conv_debounce_end:   { label: "Agrupamento Concluído",   icon: Timer,          color: "text-slate-600",   category: "conversa" },
  conv_sim_received:   { label: "Paciente: SIM",           icon: ThumbsUp,       color: "text-green-500",   category: "conversa" },
  conv_nao_received:   { label: "Paciente: NÃO",           icon: ThumbsDown,     color: "text-slate-500",   category: "conversa" },
  conv_unknown_text:   { label: "Texto Não Reconhecido",   icon: MessageSquare,  color: "text-yellow-600",  category: "conversa" },
  conv_reply_sent:     { label: "Resposta Enviada",        icon: MessageCircle,  color: "text-green-600",   category: "conversa" },
  conv_reply_error:    { label: "Erro na Resposta",        icon: AlertCircle,    color: "text-red-600",     category: "conversa" },
  // ── Eventos de sistema ────────────────────────────────────────────────────────
  config_updated:      { label: "Config. Atualizada",     icon: Settings,       color: "text-orange-600",  category: "sistema" },
  admin_login:         { label: "Login Admin",             icon: LogIn,          color: "text-slate-600",   category: "sistema" },
  admin_viewed_exam:   { label: "Exame Visualizado",       icon: Eye,            color: "text-slate-600",   category: "sistema" },
};

const CATEGORY_LABELS: Record<string, string> = {
  todos: "Todos",
  exame: "Exames",
  conversa: "Conversa WhatsApp",
  sistema: "Sistema",
};

/** Extrai o tempo decorrido da descrição: "[+1234ms]" → "1.2s" */
function extractElapsed(description: string | null): string | null {
  if (!description) return null;
  const match = description.match(/\[\\+(\d+)ms\]/);
  if (!match) return null;
  const ms = parseInt(match[1]);
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;
}

export default function AuditLogs() {
  const [page, setPage] = useState(0);
  const [category, setCategory] = useState<string>("todos");
  const PAGE_SIZE = 50;

  const { data, isLoading, refetch } = trpc.audit.list.useQuery({
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  // Filtrar por categoria no frontend
  const filteredItems = data?.items?.filter((log) => {
    if (category === "todos") return true;
    const mapped = ACTION_MAP[log.action];
    return mapped?.category === category;
  }) ?? [];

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

        {/* Filtro por categoria */}
        <div className="flex gap-2 flex-wrap">
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
            <Button
              key={key}
              variant={category === key ? "default" : "outline"}
              size="sm"
              onClick={() => { setCategory(key); setPage(0); }}
            >
              {label}
            </Button>
          ))}
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              {data
                ? `${filteredItems.length} registro${filteredItems.length !== 1 ? "s" : ""}${category !== "todos" ? ` (${CATEGORY_LABELS[category]})` : ` de ${data.total} total`}`
                : "Carregando..."}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 space-y-3">
                {[...Array(8)].map((_, i) => (
                  <div key={i} className="h-12 bg-muted animate-pulse rounded-lg" />
                ))}
              </div>
            ) : !filteredItems.length ? (
              <div className="text-center py-16 text-muted-foreground">
                <ShieldCheck className="h-12 w-12 mx-auto mb-4 opacity-20" />
                <p className="font-medium">Nenhum log registrado</p>
                <p className="text-sm mt-1">Os logs aparecerão aqui quando o sistema processar eventos.</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-12 gap-2 px-4 py-2 text-xs font-medium text-muted-foreground border-b bg-muted/30">
                  <div className="col-span-1">#</div>
                  <div className="col-span-2">Evento</div>
                  <div className="col-span-5">Descrição</div>
                  <div className="col-span-1">Tempo</div>
                  <div className="col-span-2">IP</div>
                  <div className="col-span-1">Data/Hora</div>
                </div>
                {filteredItems.map((log) => {
                  const action = ACTION_MAP[log.action] ?? { label: log.action, icon: FileText, color: "text-gray-600", category: "sistema" };
                  const ActionIcon = action.icon;
                  const elapsed = extractElapsed(log.description);
                  return (
                    <div key={log.id} className="grid grid-cols-12 gap-2 px-4 py-3 border-b last:border-0 hover:bg-muted/20 transition-colors items-center text-sm">
                      <div className="col-span-1 text-xs text-muted-foreground font-mono">{log.id}</div>
                      <div className="col-span-2">
                        <div className={`flex items-center gap-1.5 ${action.color}`}>
                          <ActionIcon className="h-3.5 w-3.5 shrink-0" />
                          <span className="text-xs font-medium leading-tight">{action.label}</span>
                        </div>
                        {log.examId && (
                          <span className="text-xs text-muted-foreground">Exame #{log.examId}</span>
                        )}
                      </div>
                      <div className="col-span-5 text-xs text-muted-foreground truncate" title={log.description ?? ""}>
                        {log.description ?? "—"}
                      </div>
                      <div className="col-span-1 text-xs font-mono">
                        {elapsed ? (
                          <Badge variant="outline" className={`text-xs px-1 py-0 ${parseInt(elapsed) > 5 ? "text-red-600 border-red-300" : "text-slate-600"}`}>
                            {elapsed}
                          </Badge>
                        ) : "—"}
                      </div>
                      <div className="col-span-2 text-xs text-muted-foreground font-mono truncate">
                        {log.ipAddress ?? "—"}
                      </div>
                      <div className="col-span-1 text-xs text-muted-foreground whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleDateString("pt-BR")}
                        <br />
                        <span className="text-muted-foreground/60">
                          {new Date(log.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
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
