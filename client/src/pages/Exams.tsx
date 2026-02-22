import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { trpc } from "@/lib/trpc";
import { AlertCircle, CheckCircle2, Clock, FileText, RefreshCw, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline"; icon: React.ElementType }> = {
  received:  { label: "Recebido",      variant: "secondary",    icon: Clock },
  encrypted: { label: "Criptografado", variant: "outline",      icon: FileText },
  sent:      { label: "Enviado",       variant: "default",      icon: CheckCircle2 },
  error:     { label: "Erro",          variant: "destructive",  icon: AlertCircle },
};

export default function Exams() {
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const PAGE_SIZE = 20;

  const { data, isLoading, refetch } = trpc.exams.list.useQuery({
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  const { data: detail } = trpc.exams.getById.useQuery(
    { id: selectedId! },
    { enabled: selectedId !== null }
  );

  const resendMutation = trpc.exams.resend.useMutation({
    onSuccess: () => {
      toast.success("Exame reenviado com sucesso!");
      refetch();
    },
    onError: (err) => toast.error(`Erro ao reenviar: ${err.message}`),
  });

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-6xl">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Exames Recebidos</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Histórico de exames recebidos via WhatsApp
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Atualizar
          </Button>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              {data ? `${data.total} exame${data.total !== 1 ? "s" : ""} no total` : "Carregando..."}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 space-y-3">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="h-14 bg-muted animate-pulse rounded-lg" />
                ))}
              </div>
            ) : !data?.items?.length ? (
              <div className="text-center py-16 text-muted-foreground">
                <FileText className="h-12 w-12 mx-auto mb-4 opacity-20" />
                <p className="font-medium">Nenhum exame recebido</p>
                <p className="text-sm mt-1">Os exames aparecerão aqui quando forem enviados via WhatsApp.</p>
              </div>
            ) : (
              <>
                {/* Table header */}
                <div className="grid grid-cols-12 gap-2 px-4 py-2 text-xs font-medium text-muted-foreground border-b bg-muted/30">
                  <div className="col-span-1">#</div>
                  <div className="col-span-3">Paciente</div>
                  <div className="col-span-2">Tipo</div>
                  <div className="col-span-2">Tamanho</div>
                  <div className="col-span-2">Status</div>
                  <div className="col-span-2">Data</div>
                </div>
                {data.items.map((exam) => {
                  const s = STATUS_MAP[exam.status] ?? STATUS_MAP.received;
                  const StatusIcon = s.icon;
                  return (
                    <div
                      key={exam.id}
                      className="grid grid-cols-12 gap-2 px-4 py-3 border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer items-center"
                      onClick={() => setSelectedId(exam.id)}
                    >
                      <div className="col-span-1 text-xs text-muted-foreground font-mono">#{exam.id}</div>
                      <div className="col-span-3">
                        <p className="text-sm font-medium truncate">{exam.patientName ?? "—"}</p>
                        <p className="text-xs text-muted-foreground truncate">{exam.patientPhone}</p>
                      </div>
                      <div className="col-span-2 text-xs text-muted-foreground">
                        {exam.mimeType === "application/pdf" ? "PDF" : exam.mimeType.split("/")[1]?.toUpperCase() ?? "—"}
                      </div>
                      <div className="col-span-2 text-xs text-muted-foreground">
                        {exam.fileSize ? `${(exam.fileSize / 1024).toFixed(1)} KB` : "—"}
                      </div>
                      <div className="col-span-2">
                        <Badge variant={s.variant} className="text-xs gap-1">
                          <StatusIcon className="h-3 w-3" />
                          {s.label}
                        </Badge>
                      </div>
                      <div className="col-span-2 text-xs text-muted-foreground">
                        {new Date(exam.createdAt).toLocaleDateString("pt-BR")}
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

      {/* Detail Modal */}
      <Dialog open={selectedId !== null} onOpenChange={(open) => !open && setSelectedId(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Detalhes do Exame #{selectedId}</DialogTitle>
          </DialogHeader>
          {detail ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                {[
                  ["Paciente", detail.patientName ?? "—"],
                  ["Telefone", detail.patientPhone],
                  ["Tipo de Arquivo", detail.mimeType],
                  ["Tamanho", detail.fileSize ? `${(detail.fileSize / 1024).toFixed(1)} KB` : "—"],
                  ["Status", STATUS_MAP[detail.status]?.label ?? detail.status],
                  ["Enviado para", detail.sentToEmail ?? "—"],
                  ["Enviado em", detail.sentAt ? new Date(detail.sentAt).toLocaleString("pt-BR") : "—"],
                  ["Recebido em", new Date(detail.createdAt).toLocaleString("pt-BR")],
                ].map(([label, value]) => (
                  <div key={label} className="bg-muted/50 rounded-lg p-3">
                    <p className="text-xs text-muted-foreground mb-1">{label}</p>
                    <p className="font-medium text-sm break-all">{value}</p>
                  </div>
                ))}
              </div>

              {detail.encryptionIv && (
                <div className="bg-purple-50 border border-purple-200 rounded-lg p-3">
                  <p className="text-xs font-medium text-purple-700 mb-1 flex items-center gap-1">
                    <FileText className="h-3 w-3" /> Criptografia AES-256-GCM
                  </p>
                  <p className="text-xs text-purple-600 font-mono break-all">IV: {detail.encryptionIv}</p>
                </div>
              )}

              {detail.errorMessage && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                  <p className="text-xs font-medium text-red-700 mb-1">Mensagem de Erro</p>
                  <p className="text-xs text-red-600">{detail.errorMessage}</p>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <Button
                  className="flex-1"
                  variant="outline"
                  disabled={resendMutation.isPending}
                  onClick={() => resendMutation.mutate({ id: detail.id })}
                >
                  <Send className="h-4 w-4 mr-2" />
                  {resendMutation.isPending ? "Reenviando..." : "Reenviar por Email"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="py-8 text-center text-muted-foreground">
              <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
