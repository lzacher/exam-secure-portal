import React from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { trpc } from "@/lib/trpc";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileText,
  Loader2,
  Phone,
  RefreshCw,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

// ── Tipos ──────────────────────────────────────────────────────────────────────

type ClinicalStatus = "received" | "downloaded" | "pending" | "in_review" | "completed";

const STATUS_MAP: Record<ClinicalStatus, { label: string; color: string; bg: string; border: string; icon: React.ElementType }> = {
  received:   { label: "Recebido",   color: "text-slate-600",  bg: "bg-slate-100",  border: "border-slate-300",  icon: Clock },
  downloaded: { label: "Baixado",    color: "text-blue-700",   bg: "bg-blue-50",    border: "border-blue-300",   icon: Download },
  pending:    { label: "Pendente",   color: "text-amber-700",  bg: "bg-amber-50",   border: "border-amber-300",  icon: AlertCircle },
  in_review:  { label: "Em Análise", color: "text-violet-700", bg: "bg-violet-50",  border: "border-violet-300", icon: FileText },
  completed:  { label: "Concluído",  color: "text-green-700",  bg: "bg-green-50",   border: "border-green-300",  icon: CheckCircle2 },
};

// ── Helpers ────────────────────────────────────────────────────────────────────

function formatCpf(cpf: string | null | undefined): string {
  if (!cpf) return "—";
  const d = cpf.replace(/\D/g, "");
  if (d.length !== 11) return cpf;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

function formatPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (d.length === 13) return `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, 9)}-${d.slice(9)}`;
  return phone.replace("whatsapp:", "");
}

function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  return new Date(date).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function mimeIcon(mime: string): string {
  if (mime.includes("pdf")) return "📄";
  if (mime.includes("jpeg") || mime.includes("jpg")) return "🖼️";
  if (mime.includes("png")) return "🖼️";
  return "📎";
}

// ── Componente de status badge ─────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_MAP[status as ClinicalStatus] ?? STATUS_MAP.received;
  const Icon = s.icon;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${s.bg} ${s.color} ${s.border}`}>
      <Icon className="h-3 w-3" />
      {s.label}
    </span>
  );
}

// ── Componente de linha de exame ───────────────────────────────────────────────

function ExamRow({ exam, onRefetch }: {
  exam: any;
  onRefetch: () => void;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [fileData, setFileData] = useState<{ base64: string; mimeType: string; filename: string } | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);

  const utils = trpc.useUtils();

  const updateStatus = trpc.exams.updateClinicalStatus.useMutation({
    onSuccess: () => { onRefetch(); utils.patients.getHistory.invalidate(); },
    onError: (e) => toast.error(`Erro ao atualizar status: ${e.message}`),
  });

  const deleteFile = trpc.exams.deleteFile.useMutation({
    onSuccess: () => { toast.success("Arquivo removido com sucesso."); onRefetch(); utils.patients.getHistory.invalidate(); },
    onError: (e) => toast.error(`Erro ao remover arquivo: ${e.message}`),
  });

  const getFileData = trpc.exams.getFileData.useQuery(
    { id: exam.id },
    { enabled: false }
  );

  const isDeleted = !!exam.deletedAt;
  // Exame aguardando download sob demanda (Opção C): s3Key é null mas twilioMediaUrl existe
  const isPendingDownload = !exam.s3Key && !isDeleted && !!exam.twilioMediaUrl && exam.status !== "failed";
  // Exame com falha no download automático
  const isFailed = exam.status === "failed";
  const [loadingMessage, setLoadingMessage] = useState("");

  async function handleView() {
    setLoadingFile(true);
    if (isPendingDownload) {
      setLoadingMessage("Processando arquivo... (pode levar até 30s na primeira vez)");
    }
    try {
      const result = await utils.exams.getFileData.fetch({ id: exam.id });
      setFileData(result);
      setPreviewOpen(true);
      onRefetch();
    } catch (e: any) {
      toast.error(e.message ?? "Erro ao carregar arquivo.");
    } finally {
      setLoadingFile(false);
      setLoadingMessage("");
    }
  }

  async function handleDownload() {
    setLoadingFile(true);
    if (isPendingDownload) {
      setLoadingMessage("Processando arquivo... (pode levar até 30s na primeira vez)");
    }
    try {
      const result = await utils.exams.getFileData.fetch({ id: exam.id });
      const byteChars = atob(result.base64);
      const byteArr = new Uint8Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) byteArr[i] = byteChars.charCodeAt(i);
      const blob = new Blob([byteArr], { type: result.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = result.filename;
      a.click();
      URL.revokeObjectURL(url);
      onRefetch();
    } catch (e: any) {
      toast.error(e.message ?? "Erro ao baixar arquivo.");
    } finally {
      setLoadingFile(false);
      setLoadingMessage("");
    }
  }

  function handleDelete() {
    if (!confirm(`Remover arquivo do exame #${exam.id}? Os metadados serão preservados para auditoria.`)) return;
    deleteFile.mutate({ id: exam.id });
  }

  return (
    <>
      <div className="flex items-center gap-3 px-4 py-2.5 border-b last:border-0 hover:bg-muted/20 transition-colors group">
        {/* Ícone tipo */}
        <span className="text-base shrink-0">{mimeIcon(exam.mimeType ?? "")}</span>

        {/* Data */}
        <div className="w-36 shrink-0">
          <p className="text-xs text-muted-foreground">{formatDate(exam.createdAt)}</p>
        </div>

        {/* Arquivo */}
        <div className="flex-1 min-w-0">
          <p className="text-xs font-mono text-foreground truncate">
            {exam.originalFilename ?? `Exame #${exam.id}`}
          </p>
          {isDeleted && (
            <p className="text-xs text-orange-500 mt-0.5">Arquivo removido</p>
          )}
          {isFailed && (
            <div className="mt-1 flex flex-col gap-0.5">
              <p className="text-xs font-semibold text-red-600 flex items-center gap-1">
                <AlertCircle className="h-3 w-3 shrink-0" />
                Falha no download automático
              </p>
              <p className="text-xs text-red-500">
                Entre em contato com o paciente e solicite o reenvio do arquivo.
              </p>
              {(exam.patientName || exam.patientPhone) && (
                <p className="text-xs text-red-400 font-mono">
                  {exam.patientName ? `${exam.patientName} — ` : ""}{formatPhone(exam.patientPhone)}
                </p>
              )}
              {exam.errorMessage && (
                <p className="text-xs text-muted-foreground italic truncate" title={exam.errorMessage}>
                  {exam.errorMessage}
                </p>
              )}
            </div>
          )}
          {isPendingDownload && !loadingFile && (
            <p className="text-xs text-amber-600 mt-0.5">Ag. download — clique para processar</p>
          )}
          {loadingMessage && (
            <p className="text-xs text-blue-600 mt-0.5 flex items-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin inline" />
              {loadingMessage}
            </p>
          )}
        </div>

        {/* Status selector */}
        <div className="shrink-0">
          <Select
            value={exam.clinicalStatus ?? "received"}
            onValueChange={(val) => updateStatus.mutate({ id: exam.id, clinicalStatus: val as ClinicalStatus })}
            disabled={updateStatus.isPending}
          >
            <SelectTrigger className="h-7 text-xs border-0 bg-transparent p-0 gap-1 focus:ring-0 w-auto">
              <SelectValue>
                <StatusBadge status={exam.clinicalStatus ?? "received"} />
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(Object.entries(STATUS_MAP) as [ClinicalStatus, typeof STATUS_MAP[ClinicalStatus]][]).map(([key, val]) => (
                <SelectItem key={key} value={key} className="text-xs">
                  <span className="flex items-center gap-1.5">
                    <val.icon className="h-3 w-3" />
                    {val.label}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Ações */}
        <TooltipProvider delayDuration={300}>
          <div className="flex items-center gap-1 shrink-0">
            {/* Visualizar */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  disabled={isDeleted || loadingFile}
                  onClick={handleView}
                >
                  {loadingFile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>Visualizar</TooltipContent>
            </Tooltip>

            {/* Baixar */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  disabled={isDeleted || loadingFile}
                  onClick={handleDownload}
                >
                  <Download className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Baixar</TooltipContent>
            </Tooltip>

            {/* Remover */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                  disabled={isDeleted || deleteFile.isPending}
                  onClick={handleDelete}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{isDeleted ? "Arquivo já removido" : "Remover arquivo"}</TooltipContent>
            </Tooltip>
          </div>
        </TooltipProvider>
      </div>

      {/* Modal de visualização */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-medium">
              <FileText className="h-4 w-4" />
              {fileData?.filename ?? `Exame #${exam.id}`}
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-auto min-h-0">
            {fileData && (
              fileData.mimeType === "application/pdf" ? (
                <iframe
                  src={`data:application/pdf;base64,${fileData.base64}`}
                  className="w-full h-[70vh] rounded border"
                  title="Visualização do exame"
                />
              ) : (
                <img
                  src={`data:${fileData.mimeType};base64,${fileData.base64}`}
                  alt="Exame"
                  className="max-w-full mx-auto rounded border"
                />
              )
            )}
          </div>
          <div className="flex justify-end pt-2 border-t">
            <Button size="sm" onClick={handleDownload} disabled={loadingFile}>
              <Download className="h-4 w-4 mr-2" />
              Baixar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Componente de linha de paciente (expansível) ───────────────────────────────

function PatientRow({ patient }: { patient: any }) {
  const [expanded, setExpanded] = useState(false);

  const { data: history, isLoading, refetch } = trpc.patients.getHistory.useQuery(
    { phone: patient.phone },
    { enabled: expanded }
  );

  const pending = Number(patient.pendingExams ?? 0);

  return (
    <>
      {/* Linha do paciente */}
      <div
        className="grid grid-cols-12 gap-2 px-4 py-3 border-b hover:bg-muted/30 transition-colors cursor-pointer items-center select-none"
        onClick={() => setExpanded((v) => !v)}
      >
        {/* Chevron + nome */}
        <div className="col-span-4 flex items-center gap-2">
          {expanded
            ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
            : <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />}
          <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <User className="h-4 w-4 text-primary" />
          </div>
          <p className="text-sm font-medium truncate">{patient.patientName ?? "—"}</p>
        </div>

        {/* CPF */}
        <div className="col-span-2 text-xs font-mono text-muted-foreground">
          {formatCpf(patient.cpf)}
        </div>

        {/* Telefone */}
        <div className="col-span-3 flex items-center gap-1 text-xs text-muted-foreground">
          <Phone className="h-3 w-3 shrink-0" />
          <span className="truncate">{formatPhone(patient.phone)}</span>
        </div>

        {/* Exames */}
        <div className="col-span-2 flex items-center gap-2 justify-center">
          <span className="text-sm font-semibold">{Number(patient.totalExams)}</span>
          {pending > 0 && (
            <Badge variant="secondary" className="text-xs px-1.5 py-0">
              {pending} pend.
            </Badge>
          )}
        </div>

        {/* Último envio */}
        <div className="col-span-1 text-xs text-muted-foreground text-right">
          {patient.lastExamAt
            ? new Date(patient.lastExamAt).toLocaleDateString("pt-BR")
            : "—"}
        </div>
      </div>

      {/* Exames expandidos */}
      {expanded && (
        <div className="bg-muted/10 border-b">
          {isLoading ? (
            <div className="flex items-center gap-2 px-10 py-3 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Carregando exames...
            </div>
          ) : !history?.items?.length ? (
            <div className="px-10 py-3 text-xs text-muted-foreground">
              Nenhum exame encontrado.
            </div>
          ) : (
            <div className="ml-10">
              {/* Cabeçalho dos exames */}
              <div className="flex items-center gap-3 px-4 py-1.5 text-xs font-medium text-muted-foreground border-b bg-muted/20">
                <span className="w-4 shrink-0" />
                <span className="w-36 shrink-0">Data/Hora</span>
                <span className="flex-1">Arquivo</span>
                <span className="w-32 shrink-0">Status</span>
                <span className="w-24 shrink-0 text-right">Ações</span>
              </div>
              {history.items.map((exam) => (
                <ExamRow key={exam.id} exam={exam} onRefetch={refetch} />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

// ── Página principal ───────────────────────────────────────────────────────────

export default function Patients() {
  const utils = trpc.useUtils();
  const { data: patients, isLoading, refetch } = trpc.patients.list.useQuery();
  const [isRefreshing, setIsRefreshing] = React.useState(false);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([
      refetch(),
      utils.patients.getHistory.invalidate(),
    ]);
    setIsRefreshing(false);
  };

  return (
    <DashboardLayout>
      <div className="space-y-4 max-w-6xl">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Users className="h-6 w-6 text-primary" />
              Pacientes
            </h1>
            <p className="text-muted-foreground text-sm mt-1">
              Exames agrupados por paciente — clique para expandir
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isRefreshing}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? 'animate-spin' : ''}`} />
            {isRefreshing ? 'Atualizando...' : 'Atualizar'}
          </Button>
        </div>

        {/* Tabela */}
        <div className="rounded-lg border bg-card overflow-hidden">
          {/* Cabeçalho da tabela */}
          <div className="grid grid-cols-12 gap-2 px-4 py-2.5 border-b bg-muted/40 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            <div className="col-span-4">Paciente</div>
            <div className="col-span-2">CPF</div>
            <div className="col-span-3">Telefone</div>
            <div className="col-span-2 text-center">Exames</div>
            <div className="col-span-1 text-right">Último</div>
          </div>

          {isLoading ? (
            <div className="p-6 space-y-3">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-12 bg-muted animate-pulse rounded-lg" />
              ))}
            </div>
          ) : !patients?.length ? (
            <div className="text-center py-16 text-muted-foreground">
              <Users className="h-12 w-12 mx-auto mb-4 opacity-20" />
              <p className="font-medium">Nenhum paciente encontrado</p>
              <p className="text-xs mt-1">
                Os pacientes aparecerão aqui após enviarem exames via WhatsApp.
              </p>
            </div>
          ) : (
            patients.map((patient) => (
              <PatientRow key={patient.phone} patient={patient} />
            ))
          )}
        </div>

        {/* Legenda de status */}
        <div className="flex flex-wrap gap-3 pt-1">
          {(Object.entries(STATUS_MAP) as [ClinicalStatus, typeof STATUS_MAP[ClinicalStatus]][]).map(([key, val]) => {
            const Icon = val.icon;
            return (
              <span key={key} className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${val.bg} ${val.color} ${val.border}`}>
                <Icon className="h-3 w-3" />
                {val.label}
              </span>
            );
          })}
          <span className="text-xs text-muted-foreground self-center">← clique no status para alterar</span>
        </div>
      </div>
    </DashboardLayout>
  );
}
