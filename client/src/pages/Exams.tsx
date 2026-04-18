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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  FlaskConical,
  MessageCircle,
  RefreshCw,
  Reply,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_MAP: Record<
  string,
  {
    label: string;
    variant: "default" | "secondary" | "destructive" | "outline";
    icon: React.ElementType;
  }
> = {
  received: { label: "Recebido", variant: "secondary", icon: Clock },
  encrypted: { label: "Criptografado", variant: "outline", icon: FileText },
  sent: { label: "Enviado", variant: "default", icon: CheckCircle2 },
  error: { label: "Erro", variant: "destructive", icon: AlertCircle },
};

/** Formata CPF: 12345678901 → 123.456.789-01 */
function formatCpf(cpf: string | null | undefined): string {
  if (!cpf) return "";
  const digits = cpf.replace(/\D/g, "");
  if (digits.length !== 11) return cpf;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

/** Status clínico visível ao médico no Dashboard */
const CLINICAL_STATUS_MAP: Record<
  string,
  {
    label: string;
    color: string;
    bg: string;
    border: string;
    icon: React.ElementType;
  }
> = {
  received:  { label: "Recebido",   color: "text-slate-600",  bg: "bg-slate-100",  border: "border-slate-300",  icon: Clock },
  in_review: { label: "Em Análise", color: "text-amber-700",  bg: "bg-amber-50",   border: "border-amber-300",  icon: FlaskConical },
  completed: { label: "Concluído",  color: "text-green-700",  bg: "bg-green-50",   border: "border-green-300",  icon: CheckCircle2 },
};

export default function Exams() {
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [replyMessage, setReplyMessage] = useState("");
  const [loadingFile, setLoadingFile] = useState(false);
  const [fileData, setFileData] = useState<{
    base64: string;
    mimeType: string;
    filename: string;
  } | null>(null);

  const PAGE_SIZE = 20;

  const { data, isLoading, refetch } = trpc.exams.list.useQuery({
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  const { data: detail } = trpc.exams.getById.useQuery(
    { id: selectedId! },
    { enabled: selectedId !== null }
  );

  const { data: patientHistory } = trpc.patients.getHistory.useQuery(
    { phone: detail?.patientPhone ?? "" },
    { enabled: !!detail?.patientPhone }
  );

  const utils = trpc.useUtils();

  const resendMutation = trpc.exams.resend.useMutation({
    onSuccess: () => {
      toast.success("Exame reenviado com sucesso!");
      refetch();
    },
    onError: (err) => toast.error(`Erro ao reenviar: ${err.message}`),
  });

  const replyMutation = trpc.exams.replyToPatient.useMutation({
    onSuccess: () => {
      toast.success("Resposta enviada ao paciente via WhatsApp!");
      setReplyMessage("");
      utils.exams.getById.invalidate({ id: selectedId! });
      refetch();
    },
    onError: (err) => toast.error(`Erro ao enviar resposta: ${err.message}`),
  });

  const deleteFileMutation = trpc.exams.deleteFile.useMutation({
    onSuccess: () => {
      toast.success("Arquivo removido. Metadados de auditoria preservados.");
      utils.exams.getById.invalidate({ id: selectedId! });
      refetch();
    },
    onError: (err) => toast.error(`Erro ao remover arquivo: ${err.message}`),
  });

  const clinicalStatusMutation = trpc.exams.updateClinicalStatus.useMutation({
    onSuccess: (_data, variables) => {
      const label = CLINICAL_STATUS_MAP[variables.clinicalStatus]?.label ?? variables.clinicalStatus;
      toast.success(`Status atualizado para "${label}"`);
      utils.exams.getById.invalidate({ id: selectedId! });
      refetch();
    },
    onError: (err) => toast.error(`Erro ao atualizar status: ${err.message}`),
  });

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  function handleOpenExam(id: number) {
    setSelectedId(id);
    setFileData(null);
    setReplyMessage("");
  }

  function handleCloseExam() {
    setSelectedId(null);
    setFileData(null);
    setReplyMessage("");
  }

  async function handleLoadFile() {
    if (!selectedId) return;
    setLoadingFile(true);
    try {
      const result = await utils.exams.getFileData.fetch({ id: selectedId });
      setFileData(result);
    } catch (err: any) {
      toast.error(`Erro ao carregar arquivo: ${err.message}`);
    } finally {
      setLoadingFile(false);
    }
  }

  function handleDownload() {
    if (!fileData) return;
    const byteChars = atob(fileData.base64);
    const byteNumbers = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteNumbers[i] = byteChars.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], { type: fileData.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileData.filename;
    a.click();
    URL.revokeObjectURL(url);
  }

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
              {data
                ? `${data.total} exame${data.total !== 1 ? "s" : ""} no total`
                : "Carregando..."}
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
                <p className="text-xs mt-1">
                  Os exames aparecerão aqui quando enviados via WhatsApp.
                </p>
              </div>
            ) : (
              <>
                {/* Header */}
                <div className="grid grid-cols-12 gap-2 px-4 py-2 border-b bg-muted/30 text-xs font-medium text-muted-foreground">
                  <div className="col-span-1">#</div>
                  <div className="col-span-2">Paciente</div>
                  <div className="col-span-2">Arquivo</div>
                  <div className="col-span-1">Tipo</div>
                  <div className="col-span-1">Tam.</div>
                  <div className="col-span-2">Status Sist.</div>
                  <div className="col-span-2">Status Clínico</div>
                  <div className="col-span-1">Data</div>
                </div>
                {data.items.map((exam) => {
                  const s = STATUS_MAP[exam.status] ?? STATUS_MAP.received;
                  const StatusIcon = s.icon;
                  return (
                    <div
                      key={exam.id}
                      className="grid grid-cols-12 gap-2 px-4 py-3 border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer items-center"
                      onClick={() => handleOpenExam(exam.id)}
                    >
                      <div className="col-span-1 text-xs text-muted-foreground font-mono">
                        #{exam.id}
                      </div>
                      <div className="col-span-2">
                        <p className="text-sm font-medium truncate">
                          {exam.patientName ?? "—"}
                        </p>
                        <p className="text-xs text-muted-foreground truncate font-mono">
                          {exam.patientPhone}
                        </p>
                      </div>
                      <div className="col-span-2 text-xs text-primary font-mono truncate" title={exam.originalFilename ?? undefined}>
                        {exam.originalFilename ?? "—"}
                      </div>
                      <div className="col-span-1 text-xs text-muted-foreground">
                        {exam.mimeType === "application/pdf"
                          ? "PDF"
                          : exam.mimeType.split("/")[1]?.toUpperCase() ?? "—"}
                      </div>
                      <div className="col-span-1 text-xs text-muted-foreground">
                        {exam.fileSize
                          ? `${(exam.fileSize / 1024).toFixed(1)} KB`
                          : "—"}
                      </div>
                      <div className="col-span-2">
                        <Badge variant={s.variant} className="text-xs gap-1">
                          <StatusIcon className="h-3 w-3" />
                          {s.label}
                        </Badge>
                      </div>
                      <div className="col-span-2">
                        {(() => {
                          const cs = CLINICAL_STATUS_MAP[(exam as any).clinicalStatus ?? "received"];
                          const CsIcon = cs?.icon ?? Clock;
                          return (
                            <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full border ${cs?.bg} ${cs?.color} ${cs?.border}`}>
                              <CsIcon className="h-3 w-3" />
                              {cs?.label ?? "Recebido"}
                            </span>
                          );
                        })()}
                      </div>
                      <div className="col-span-1 text-xs text-muted-foreground">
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
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
              >
                Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages - 1}
                onClick={() => setPage((p) => p + 1)}
              >
                Próxima
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* ─── Modal de Detalhes do Exame ─────────────────────────────────────── */}
      <Dialog open={selectedId !== null} onOpenChange={(open) => !open && handleCloseExam()}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              Exame #{selectedId}
              {detail?.replySent ? (
                <Badge variant="default" className="text-xs gap-1 ml-2">
                  <CheckCircle2 className="h-3 w-3" /> Respondido
                </Badge>
              ) : null}
            </DialogTitle>
          </DialogHeader>

          {detail ? (
            <Tabs defaultValue="details" className="w-full">
              <TabsList className="w-full grid grid-cols-3">
                <TabsTrigger value="details" className="gap-1.5">
                  <FileText className="h-3.5 w-3.5" /> Detalhes
                </TabsTrigger>
                <TabsTrigger value="file" className="gap-1.5">
                  <Eye className="h-3.5 w-3.5" /> Visualizar Arquivo
                </TabsTrigger>
                <TabsTrigger value="reply" className="gap-1.5">
                  <Reply className="h-3.5 w-3.5" /> Responder Paciente
                </TabsTrigger>
              </TabsList>

              {/* ── Aba: Detalhes ─────────────────────────────────────────── */}
              <TabsContent value="details" className="space-y-4 mt-4">

                {/* Status Clínico — controle interativo */}
                {(() => {
                  const cs = CLINICAL_STATUS_MAP[(detail as any).clinicalStatus ?? "received"];
                  return (
                    <div className={`rounded-lg p-3 border ${cs.bg} ${cs.border}`}>
                      <p className={`text-xs font-semibold mb-2 flex items-center gap-1.5 ${cs.color}`}>
                        <cs.icon className="h-3.5 w-3.5" />
                        Status Clínico: {cs.label}
                      </p>
                      <div className="flex gap-2 flex-wrap">
                        {(["received", "in_review", "completed"] as const).map((st) => {
                          const opt = CLINICAL_STATUS_MAP[st];
                          const isActive = ((detail as any).clinicalStatus ?? "received") === st;
                          return (
                            <button
                              key={st}
                              disabled={isActive || clinicalStatusMutation.isPending}
                              onClick={() => clinicalStatusMutation.mutate({ id: detail.id, clinicalStatus: st })}
                              className={`inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full border transition-all
                                ${ isActive
                                  ? `${opt.bg} ${opt.color} ${opt.border} opacity-100 cursor-default ring-2 ring-offset-1 ring-current`
                                  : "bg-white text-slate-500 border-slate-200 hover:border-slate-400 cursor-pointer"
                                }`}
                            >
                              <opt.icon className="h-3 w-3" />
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-2 gap-3 text-sm">
                  {/* Nome do arquivo em destaque, ocupando as 2 colunas */}
                  <div className="col-span-2 bg-muted/50 rounded-lg p-3" style={{ gridColumn: "span 2" }}>
                    <p className="text-xs text-muted-foreground mb-1">Nome do Arquivo</p>
                    <p className="font-medium text-sm font-mono text-primary break-all">
                      {detail.originalFilename ?? "—"}
                    </p>
                  </div>
                  {[
                    ["Paciente", detail.patientName ?? "—"],
                    ["CPF", formatCpf(patientHistory?.cpf) || "—"],
                    ["Telefone", detail.patientPhone],
                    [
                      "Tipo de Arquivo",
                      detail.mimeType === "application/pdf"
                        ? "PDF"
                        : detail.mimeType.split("/")[1]?.toUpperCase() ?? detail.mimeType,
                    ],
                    [
                      "Tamanho",
                      detail.fileSize
                        ? `${(detail.fileSize / 1024).toFixed(1)} KB`
                        : "—",
                    ],
                    ["Status", STATUS_MAP[detail.status]?.label ?? detail.status],
                    ["Enviado para", detail.sentToEmail ?? "—"],
                    [
                      "Enviado em",
                      detail.sentAt
                        ? new Date(detail.sentAt).toLocaleString("pt-BR")
                        : "—",
                    ],
                    ["Recebido em", new Date(detail.createdAt).toLocaleString("pt-BR")],
                  ].map(([label, value]) => (
                    <div key={label} className="bg-muted/50 rounded-lg p-3">
                      <p className="text-xs text-muted-foreground mb-1">{label}</p>
                      <p className="font-medium text-sm break-all">{value}</p>
                    </div>
                  ))}
                </div>

                {/* Mensagem do paciente */}
                {detail.messageBody && (
                  <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                    <p className="text-xs font-medium text-green-700 mb-2 flex items-center gap-1">
                      <MessageCircle className="h-3.5 w-3.5" /> Mensagem do Paciente (WhatsApp)
                    </p>
                    <p className="text-sm text-green-900 whitespace-pre-wrap">
                      {detail.messageBody}
                    </p>
                  </div>
                )}

                {/* Resposta enviada */}
                {detail.replySent && detail.replyText && (
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                    <p className="text-xs font-medium text-blue-700 mb-2 flex items-center gap-1">
                      <Reply className="h-3.5 w-3.5" /> Resposta Enviada ao Paciente
                      {detail.repliedAt && (
                        <span className="ml-auto text-blue-500 font-normal">
                          {new Date(detail.repliedAt).toLocaleString("pt-BR")}
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-blue-900 whitespace-pre-wrap">
                      {detail.replyText}
                    </p>
                  </div>
                )}

                {detail.encryptionIv && (
                  <div className="bg-purple-50 border border-purple-200 rounded-lg p-3">
                    <p className="text-xs font-medium text-purple-700 mb-1 flex items-center gap-1">
                      <FileText className="h-3 w-3" /> Criptografia AES-256-GCM
                    </p>
                    <p className="text-xs text-purple-600 font-mono break-all">
                      IV: {detail.encryptionIv}
                    </p>
                  </div>
                )}

                {detail.errorMessage && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                    <p className="text-xs font-medium text-red-700 mb-1">Mensagem de Erro</p>
                    <p className="text-xs text-red-600">{detail.errorMessage}</p>
                  </div>
                )}

{/* Indicador de arquivo removido */}
                {!(detail as any).s3Key && (detail as any).deletedAt && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex items-center gap-2">
                    <Trash2 className="h-4 w-4 text-slate-400 shrink-0" />
                    <div>
                      <p className="text-xs font-medium text-slate-600">Arquivo removido</p>
                      <p className="text-xs text-slate-500">
                        Removido em {new Date((detail as any).deletedAt).toLocaleString("pt-BR")} · Metadados preservados para auditoria
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex gap-2 pt-2">
                  <Button
                    className="flex-1"
                    variant="outline"
                    disabled={resendMutation.isPending || !(detail as any).s3Key}
                    onClick={() => resendMutation.mutate({ id: detail.id })}
                  >
                    <Send className="h-4 w-4 mr-2" />
                    {resendMutation.isPending
                      ? "Reenviando..."
                      : "Reenviar por Email (com anexo)"}
                  </Button>
                  {(detail as any).clinicalStatus === "completed" && (detail as any).s3Key && (
                    <Button
                      variant="outline"
                      className="gap-1.5 text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                      disabled={deleteFileMutation.isPending}
                      onClick={() => {
                        if (confirm("Remover o arquivo deste exame? Os metadados de auditoria serão preservados.")) {
                          deleteFileMutation.mutate({ id: detail.id });
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                      {deleteFileMutation.isPending ? "Removendo..." : "Remover Arquivo"}
                    </Button>
                  )}
                </div>
              </TabsContent>

              {/* ── Aba: Visualizar Arquivo ───────────────────────────────── */}
              <TabsContent value="file" className="mt-4 space-y-4">
                {!fileData ? (
                  <div className="flex flex-col items-center justify-center py-10 gap-4 text-center">
                    <div className="h-16 w-16 rounded-full bg-blue-50 flex items-center justify-center">
                      <Eye className="h-8 w-8 text-blue-500" />
                    </div>
                    <div>
                      <p className="font-medium text-sm">
                        Arquivo disponível para visualização
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        O arquivo será descriptografado de forma segura e exibido aqui.
                      </p>
                    </div>
                    <Button
                      onClick={handleLoadFile}
                      disabled={loadingFile}
                      className="gap-2"
                    >
                      {loadingFile ? (
                        <>
                          <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          Descriptografando...
                        </>
                      ) : (
                        <>
                          <Eye className="h-4 w-4" />
                          Carregar e Visualizar Arquivo
                        </>
                      )}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium text-muted-foreground">
                        {fileData.filename} —{" "}
                        {detail.mimeType === "application/pdf"
                          ? "PDF"
                          : detail.mimeType.split("/")[1]?.toUpperCase()}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleDownload}
                        className="gap-1.5"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Baixar
                      </Button>
                    </div>

                    {/* Renderização do arquivo */}
                    {detail.mimeType === "application/pdf" ? (
                      <div
                        className="border rounded-lg overflow-hidden bg-gray-50"
                        style={{ height: "500px" }}
                      >
                        <iframe
                          src={`data:application/pdf;base64,${fileData.base64}`}
                          className="w-full h-full"
                          title="Visualizador de PDF"
                        />
                      </div>
                    ) : (
                      <div className="border rounded-lg overflow-hidden bg-gray-50 flex items-center justify-center p-4">
                        <img
                          src={`data:${detail.mimeType};base64,${fileData.base64}`}
                          alt="Imagem do exame"
                          className="max-w-full max-h-[450px] object-contain rounded"
                        />
                      </div>
                    )}

                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                      <p className="text-xs text-amber-700">
                        <strong>Aviso LGPD:</strong> Este arquivo contém dados de saúde
                        protegidos. Não compartilhe ou salve em dispositivos não autorizados.
                      </p>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* ── Aba: Responder Paciente ───────────────────────────────── */}
              <TabsContent value="reply" className="mt-4 space-y-4">
                <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                  <p className="text-sm font-medium text-green-800 flex items-center gap-2">
                    <MessageCircle className="h-4 w-4" />
                    Responder via WhatsApp
                  </p>
                  <p className="text-xs text-green-700 mt-1">
                    A mensagem será enviada diretamente para{" "}
                    <strong>{detail.patientPhone}</strong> via WhatsApp.
                  </p>
                </div>

                {/* Mensagem original do paciente */}
                {detail.messageBody && (
                  <div className="bg-muted/40 rounded-lg p-3 border-l-4 border-green-400">
                    <p className="text-xs font-medium text-muted-foreground mb-1">
                      Mensagem original do paciente:
                    </p>
                    <p className="text-sm text-foreground whitespace-pre-wrap">
                      {detail.messageBody}
                    </p>
                  </div>
                )}

                {/* Resposta já enviada */}
                {detail.replySent && detail.replyText && (
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                    <p className="text-xs font-medium text-blue-700 mb-1 flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Última resposta enviada
                      {detail.repliedAt && (
                        <span className="ml-auto font-normal text-blue-500">
                          {new Date(detail.repliedAt).toLocaleString("pt-BR")}
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-blue-900 whitespace-pre-wrap">
                      {detail.replyText}
                    </p>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-sm font-medium">
                    Sua resposta ao paciente:
                  </label>
                  <Textarea
                    placeholder="Digite aqui a resposta para o paciente..."
                    value={replyMessage}
                    onChange={(e) => setReplyMessage(e.target.value)}
                    rows={5}
                    className="resize-none"
                    maxLength={4096}
                  />
                  <p className="text-xs text-muted-foreground text-right">
                    {replyMessage.length}/4096 caracteres
                  </p>
                </div>

                <Button
                  className="w-full gap-2"
                  disabled={!replyMessage.trim() || replyMutation.isPending}
                  onClick={() =>
                    replyMutation.mutate({
                      id: detail.id,
                      message: replyMessage.trim(),
                    })
                  }
                >
                  {replyMutation.isPending ? (
                    <>
                      <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Enviando...
                    </>
                  ) : (
                    <>
                      <MessageCircle className="h-4 w-4" />
                      Enviar Resposta via WhatsApp
                    </>
                  )}
                </Button>
              </TabsContent>
            </Tabs>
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
