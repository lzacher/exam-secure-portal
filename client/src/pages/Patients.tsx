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
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  FlaskConical,
  Phone,
  RefreshCw,
  User,
  Users,
} from "lucide-react";
import { useState } from "react";

/** Formata CPF: 12345678901 → 123.456.789-01 */
function formatCpf(cpf: string | null | undefined): string {
  if (!cpf) return "—";
  const digits = cpf.replace(/\D/g, "");
  if (digits.length !== 11) return cpf;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

/** Formata telefone: whatsapp:+5551999646586 → +55 (51) 99964-6586 */
function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 13) {
    return `+${digits.slice(0, 2)} (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  return phone.replace("whatsapp:", "");
}

const CLINICAL_STATUS_MAP: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ElementType }> = {
  received:  { label: "Recebido",   color: "text-slate-600", bg: "bg-slate-100", border: "border-slate-300", icon: Clock },
  in_review: { label: "Em Análise", color: "text-amber-700", bg: "bg-amber-50",  border: "border-amber-300", icon: FlaskConical },
  completed: { label: "Concluído",  color: "text-green-700", bg: "bg-green-50",  border: "border-green-300", icon: CheckCircle2 },
};

export default function Patients() {
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);

  const { data: patients, isLoading, refetch } = trpc.patients.list.useQuery();

  const { data: history, isLoading: loadingHistory } = trpc.patients.getHistory.useQuery(
    { phone: selectedPhone ?? "" },
    { enabled: !!selectedPhone }
  );

  const selectedPatient = patients?.find((p) => p.phone === selectedPhone);

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-5xl">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Users className="h-6 w-6 text-primary" />
              Pacientes
            </h1>
            <p className="text-muted-foreground text-sm mt-1">
              Pacientes que enviaram exames via WhatsApp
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
              {patients
                ? `${patients.length} paciente${patients.length !== 1 ? "s" : ""} cadastrado${patients.length !== 1 ? "s" : ""}`
                : "Carregando..."}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 space-y-3">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="h-16 bg-muted animate-pulse rounded-lg" />
                ))}
              </div>
            ) : !patients?.length ? (
              <div className="text-center py-16 text-muted-foreground">
                <Users className="h-12 w-12 mx-auto mb-4 opacity-20" />
                <p className="font-medium">Nenhum paciente cadastrado</p>
                <p className="text-xs mt-1">
                  Os pacientes aparecerão aqui após enviarem exames via WhatsApp.
                </p>
              </div>
            ) : (
              <>
                {/* Header */}
                <div className="grid grid-cols-12 gap-2 px-4 py-2 border-b bg-muted/30 text-xs font-medium text-muted-foreground">
                  <div className="col-span-3">Paciente</div>
                  <div className="col-span-2">CPF</div>
                  <div className="col-span-3">Telefone</div>
                  <div className="col-span-2 text-center">Total de Exames</div>
                  <div className="col-span-2">Último Envio</div>
                </div>

                {patients.map((patient) => {
                  const pending = Number(patient.pendingExams ?? 0);
                  return (
                    <div
                      key={patient.phone}
                      className="grid grid-cols-12 gap-2 px-4 py-3 border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer items-center"
                      onClick={() => setSelectedPhone(patient.phone)}
                    >
                      <div className="col-span-3 flex items-center gap-2">
                        <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                          <User className="h-4 w-4 text-primary" />
                        </div>
                        <p className="text-sm font-medium truncate">
                          {patient.patientName ?? "—"}
                        </p>
                      </div>
                      <div className="col-span-2 text-xs font-mono text-muted-foreground">
                        {formatCpf(patient.cpf)}
                      </div>
                      <div className="col-span-3 flex items-center gap-1 text-xs text-muted-foreground">
                        <Phone className="h-3 w-3 shrink-0" />
                        <span className="truncate">{formatPhone(patient.phone)}</span>
                      </div>
                      <div className="col-span-2 flex items-center justify-center gap-2">
                        <span className="text-sm font-semibold">{Number(patient.totalExams)}</span>
                        {pending > 0 && (
                          <Badge variant="secondary" className="text-xs px-1.5 py-0">
                            {pending} pendente{pending !== 1 ? "s" : ""}
                          </Badge>
                        )}
                      </div>
                      <div className="col-span-2 text-xs text-muted-foreground">
                        {patient.lastExamAt
                          ? new Date(patient.lastExamAt).toLocaleDateString("pt-BR")
                          : "—"}
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ─── Modal: Histórico do Paciente ─────────────────────────────────────── */}
      <Dialog open={!!selectedPhone} onOpenChange={(open) => !open && setSelectedPhone(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <User className="h-5 w-5 text-primary" />
              {selectedPatient?.patientName ?? "Paciente"}
              {history?.cpf && (
                <span className="text-sm font-normal text-muted-foreground ml-1">
                  CPF: {formatCpf(history.cpf)}
                </span>
              )}
            </DialogTitle>
          </DialogHeader>

          {/* Resumo do paciente */}
          {selectedPatient && (
            <div className="grid grid-cols-3 gap-3 text-sm">
              <div className="bg-muted/50 rounded-lg p-3">
                <p className="text-xs text-muted-foreground mb-1">Telefone</p>
                <p className="font-medium font-mono text-xs">{formatPhone(selectedPatient.phone)}</p>
              </div>
              <div className="bg-muted/50 rounded-lg p-3">
                <p className="text-xs text-muted-foreground mb-1">Total de Exames</p>
                <p className="font-semibold text-lg">{Number(selectedPatient.totalExams)}</p>
              </div>
              <div className="bg-muted/50 rounded-lg p-3">
                <p className="text-xs text-muted-foreground mb-1">Pendentes</p>
                <p className={`font-semibold text-lg ${Number(selectedPatient.pendingExams) > 0 ? "text-amber-600" : "text-green-600"}`}>
                  {Number(selectedPatient.pendingExams ?? 0)}
                </p>
              </div>
            </div>
          )}

          {/* Lista de exames do paciente */}
          <div className="space-y-2">
            <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
              Histórico de Exames
            </p>

            {loadingHistory ? (
              <div className="space-y-2">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="h-14 bg-muted animate-pulse rounded-lg" />
                ))}
              </div>
            ) : !history?.items?.length ? (
              <div className="text-center py-8 text-muted-foreground">
                <FileText className="h-8 w-8 mx-auto mb-2 opacity-20" />
                <p className="text-sm">Nenhum exame encontrado</p>
              </div>
            ) : (
              history.items.map((exam) => {
                const cs = CLINICAL_STATUS_MAP[(exam as any).clinicalStatus ?? "received"];
                const CsIcon = cs?.icon ?? Clock;
                const isDeleted = !!(exam as any).deletedAt;
                return (
                  <div
                    key={exam.id}
                    className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-8 w-8 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
                        <FileText className="h-4 w-4 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate font-mono text-primary">
                          {exam.originalFilename ?? `Exame #${exam.id}`}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(exam.createdAt).toLocaleString("pt-BR")}
                          {isDeleted && (
                            <span className="ml-2 text-orange-500">· Arquivo removido</span>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {(exam as any).replySent ? (
                        <Badge variant="default" className="text-xs gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Respondido
                        </Badge>
                      ) : null}
                      <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full border ${cs?.bg} ${cs?.color} ${cs?.border}`}>
                        <CsIcon className="h-3 w-3" />
                        {cs?.label ?? "Recebido"}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
