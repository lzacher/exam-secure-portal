import { useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Bot, User, Search, MessageSquare, Phone, Clock, ChevronLeft } from "lucide-react";

function formatPhone(phone: string) {
  return phone.replace("whatsapp:", "").replace(/(\+55)(\d{2})(\d{5})(\d{4})/, "$1 ($2) $3-$4");
}

function formatDateTime(date: Date | string | null) {
  if (!date) return "—";
  return new Date(date).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function formatTime(date: Date | string | null) {
  if (!date) return "";
  return new Date(date).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export default function AIConversations() {
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  // Lista de pacientes com conversas
  const { data: patients, isLoading: loadingPatients } = trpc.aiConversations.patients.useQuery();

  // Mensagens do paciente selecionado
  const { data: conversation, isLoading: loadingConversation } = trpc.aiConversations.list.useQuery(
    { phone: selectedPhone!, limit: 200 },
    { enabled: !!selectedPhone }
  );

  const filteredPatients = patients?.filter((p) => {
    const q = search.toLowerCase();
    return (
      (p.patientName ?? "").toLowerCase().includes(q) ||
      (p.patientPhone ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <DashboardLayout>
      <div className="flex h-[calc(100vh-4rem)] overflow-hidden">
        {/* Painel esquerdo — lista de pacientes */}
        <div className={`flex flex-col border-r bg-background ${selectedPhone ? "hidden md:flex" : "flex"} w-full md:w-80 lg:w-96 flex-shrink-0`}>
          <div className="p-4 border-b">
            <div className="flex items-center gap-2 mb-3">
              <MessageSquare className="h-5 w-5 text-primary" />
              <h1 className="text-lg font-semibold">Conversas IA</h1>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar paciente..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <ScrollArea className="flex-1">
            {loadingPatients ? (
              <div className="p-4 space-y-3">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="h-16 rounded-lg bg-muted animate-pulse" />
                ))}
              </div>
            ) : filteredPatients?.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">
                <MessageSquare className="h-10 w-10 mx-auto mb-2 opacity-30" />
                <p className="text-sm">Nenhuma conversa encontrada</p>
                {!patients?.length && (
                  <p className="text-xs mt-1">As conversas aparecerão aqui quando pacientes interagirem com a IA</p>
                )}
              </div>
            ) : (
              <div className="p-2 space-y-1">
                {filteredPatients?.map((p) => (
                  <button
                    key={p.patientPhone}
                    onClick={() => setSelectedPhone(p.patientPhone)}
                    className={`w-full text-left rounded-lg px-3 py-3 transition-colors hover:bg-accent/60 ${
                      selectedPhone === p.patientPhone ? "bg-accent" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">
                          {p.patientName ?? "Paciente desconhecido"}
                        </p>
                        <p className="text-xs text-muted-foreground truncate flex items-center gap-1 mt-0.5">
                          <Phone className="h-3 w-3" />
                          {formatPhone(p.patientPhone ?? "")}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 flex-shrink-0">
                        <Badge variant="secondary" className="text-xs px-1.5 py-0">
                          {Number(p.totalMessages)} msg
                        </Badge>
                        {Number(p.aiMessages) > 0 && (
                          <Badge variant="outline" className="text-xs px-1.5 py-0 text-primary border-primary/30">
                            <Bot className="h-2.5 w-2.5 mr-0.5" />
                            {Number(p.aiMessages)} IA
                          </Badge>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatDateTime(p.lastMessageAt)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>

        {/* Painel direito — conversa */}
        <div className={`flex flex-col flex-1 min-w-0 ${selectedPhone ? "flex" : "hidden md:flex"}`}>
          {!selectedPhone ? (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              <div className="text-center">
                <MessageSquare className="h-16 w-16 mx-auto mb-3 opacity-20" />
                <p className="text-base font-medium">Selecione uma conversa</p>
                <p className="text-sm mt-1">Escolha um paciente na lista para ver o histórico</p>
              </div>
            </div>
          ) : (
            <>
              {/* Header da conversa */}
              <div className="flex items-center gap-3 p-4 border-b bg-background">
                <Button
                  variant="ghost"
                  size="icon"
                  className="md:hidden"
                  onClick={() => setSelectedPhone(null)}
                >
                  <ChevronLeft className="h-5 w-5" />
                </Button>
                <div className="flex-1 min-w-0">
                  {(() => {
                    const patient = patients?.find((p) => p.patientPhone === selectedPhone);
                    return (
                      <>
                        <p className="font-semibold truncate">
                          {patient?.patientName ?? "Paciente desconhecido"}
                        </p>
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <Phone className="h-3 w-3" />
                          {formatPhone(selectedPhone)}
                          {patient && (
                            <span className="ml-2">
                              · {Number(patient.totalMessages)} mensagens
                              · {Number(patient.aiMessages)} respostas da IA
                            </span>
                          )}
                        </p>
                      </>
                    );
                  })()}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden md:flex"
                  onClick={() => setSelectedPhone(null)}
                >
                  <ChevronLeft className="h-4 w-4 mr-1" />
                  Voltar
                </Button>
              </div>

              {/* Mensagens */}
              <ScrollArea className="flex-1 p-4">
                {loadingConversation ? (
                  <div className="space-y-4">
                    {[...Array(6)].map((_, i) => (
                      <div key={i} className={`flex gap-2 ${i % 2 === 0 ? "" : "justify-end"}`}>
                        <div className={`h-12 rounded-2xl bg-muted animate-pulse ${i % 2 === 0 ? "w-2/3" : "w-1/2"}`} />
                      </div>
                    ))}
                  </div>
                ) : conversation?.items?.length === 0 ? (
                  <div className="text-center text-muted-foreground py-12">
                    <MessageSquare className="h-10 w-10 mx-auto mb-2 opacity-30" />
                    <p className="text-sm">Nenhuma mensagem encontrada</p>
                  </div>
                ) : (
                  <div className="space-y-3 pb-4">
                    {[...(conversation?.items ?? [])].reverse().map((msg, idx, arr) => {
                      const isAI = msg.wasAiResponse;
                      const prevMsg = arr[idx - 1];
                      const showDateSeparator =
                        !prevMsg ||
                        new Date(msg.createdAt!).toDateString() !==
                          new Date(prevMsg.createdAt!).toDateString();

                      return (
                        <div key={msg.id}>
                          {showDateSeparator && (
                            <div className="flex items-center gap-2 my-4">
                              <Separator className="flex-1" />
                              <span className="text-xs text-muted-foreground px-2 bg-background">
                                {new Date(msg.createdAt!).toLocaleDateString("pt-BR", {
                                  weekday: "long", day: "2-digit", month: "long",
                                })}
                              </span>
                              <Separator className="flex-1" />
                            </div>
                          )}
                          <div className={`flex gap-2 items-end ${isAI ? "justify-start" : "justify-end"}`}>
                            {isAI && (
                              <div className="flex-shrink-0 w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center mb-1">
                                <Bot className="h-4 w-4 text-primary" />
                              </div>
                            )}
                            <div className={`max-w-[75%] ${isAI ? "" : "order-first"}`}>
                              <div
                                className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                                  isAI
                                    ? "bg-muted text-foreground rounded-bl-sm"
                                    : "bg-primary text-primary-foreground rounded-br-sm"
                                }`}
                              >
                                <p className="whitespace-pre-wrap break-words">{isAI ? msg.botResponse : msg.userMessage}</p>
                              </div>
                              <p className={`text-xs text-muted-foreground mt-1 ${isAI ? "text-left" : "text-right"}`}>
                                {isAI ? (
                                  <span className="flex items-center gap-1">
                                    <Bot className="h-2.5 w-2.5" />
                                    Gemini · {formatTime(msg.createdAt)}
                                  </span>
                                ) : (
                                  <span>{msg.patientName ?? "Paciente"} · {formatTime(msg.createdAt)}</span>
                                )}
                              </p>
                            </div>
                            {!isAI && (
                              <div className="flex-shrink-0 w-7 h-7 rounded-full bg-secondary flex items-center justify-center mb-1">
                                <User className="h-4 w-4 text-secondary-foreground" />
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </ScrollArea>
            </>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
