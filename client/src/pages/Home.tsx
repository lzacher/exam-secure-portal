import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getLoginUrl } from "@/const";
import { Activity, FileText, Lock, MessageCircle, Send, Shield, ShieldCheck } from "lucide-react";
import { useLocation } from "wouter";

export default function Home() {
  const [, setLocation] = useLocation();

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 text-white">
      {/* Header */}
      <header className="border-b border-white/10 backdrop-blur-sm sticky top-0 z-50 bg-slate-900/80">
        <div className="container flex items-center justify-between h-16">
          <div className="flex items-center gap-2">
            <Activity className="h-6 w-6 text-blue-400" />
            <span className="font-semibold text-lg">Portal Seguro de Exames</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="border-white/20 text-white hover:bg-white/10 bg-transparent"
         onClick={() => { window.location.href = getLoginUrl(); }}  >
            Acesso Médico
          </Button>
        </div>
      </header>

      {/* Hero */}
      <section className="py-20 px-4">
        <div className="container max-w-4xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 bg-blue-500/10 border border-blue-500/20 rounded-full px-4 py-1.5 text-sm text-blue-300 mb-6">
            <ShieldCheck className="h-4 w-4" />
            Conformidade total com a LGPD
          </div>
          <h1 className="text-4xl md:text-5xl font-bold leading-tight mb-6">
            Envie seus exames com{" "}
            <span className="text-blue-400">segurança total</span>
          </h1>
          <p className="text-lg text-slate-300 max-w-2xl mx-auto mb-10">
            Transmita seus exames médicos diretamente pelo WhatsApp. Seus arquivos são
            criptografados com AES-256 e encaminhados ao seu médico de forma segura e
            privada, em conformidade com a LGPD.
          </p>

          {/* WhatsApp CTA */}
          <div className="bg-white/5 border border-white/10 rounded-2xl p-8 max-w-lg mx-auto">
            <div className="flex items-center justify-center gap-3 mb-4">
              <div className="h-12 w-12 rounded-full bg-green-500/20 flex items-center justify-center">
                <MessageCircle className="h-6 w-6 text-green-400" />
              </div>
              <div className="text-left">
                <p className="font-semibold text-white">Envie pelo WhatsApp</p>
                <p className="text-sm text-slate-400">Simples, rápido e seguro</p>
              </div>
            </div>
            <div className="space-y-3 text-sm text-slate-300">
              <div className="flex items-start gap-3">
                <span className="h-6 w-6 rounded-full bg-blue-500/20 text-blue-300 flex items-center justify-center text-xs font-bold shrink-0">1</span>
                <div className="text-left">
                  <p>Abra o WhatsApp e envie seu exame (PDF, JPG ou PNG) para o número do consultório:</p>
                  <a
                    href="https://wa.me/555199646586"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 mt-2 bg-green-500/20 hover:bg-green-500/30 border border-green-500/30 text-green-300 font-bold text-sm rounded-lg px-3 py-1.5 transition-colors"
                  >
                    <MessageCircle className="h-4 w-4" />
                    +55 (51) 9964-6586
                  </a>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="h-6 w-6 rounded-full bg-blue-500/20 text-blue-300 flex items-center justify-center text-xs font-bold shrink-0">2</span>
                <p>Seu arquivo é automaticamente criptografado com AES-256-GCM</p>
              </div>
              <div className="flex items-start gap-3">
                <span className="h-6 w-6 rounded-full bg-blue-500/20 text-blue-300 flex items-center justify-center text-xs font-bold shrink-0">3</span>
                <p>O médico recebe o exame por email de forma segura em segundos</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-16 px-4">
        <div className="container max-w-5xl mx-auto">
          <h2 className="text-2xl font-bold text-center mb-10 text-white">
            Segurança e privacidade em cada etapa
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                icon: Lock,
                title: "Criptografia AES-256",
                desc: "Todos os arquivos são criptografados com AES-256-GCM antes do armazenamento, garantindo confidencialidade total.",
                color: "text-purple-400",
                bg: "bg-purple-500/10",
              },
              {
                icon: Shield,
                title: "Conformidade LGPD",
                desc: "Sistema projetado para atender à Lei Geral de Proteção de Dados (Lei 13.709/2018) com logs de auditoria completos.",
                color: "text-blue-400",
                bg: "bg-blue-500/10",
              },
              {
                icon: Send,
                title: "Entrega Segura",
                desc: "Exames encaminhados diretamente ao email do médico via canal criptografado, sem intermediários.",
                color: "text-green-400",
                bg: "bg-green-500/10",
              },
            ].map((f) => (
              <Card key={f.title} className="bg-white/5 border-white/10 text-white">
                <CardContent className="p-6">
                  <div className={`h-10 w-10 rounded-lg ${f.bg} flex items-center justify-center mb-4`}>
                    <f.icon className={`h-5 w-5 ${f.color}`} />
                  </div>
                  <h3 className="font-semibold mb-2">{f.title}</h3>
                  <p className="text-sm text-slate-400">{f.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Accepted files */}
      <section className="py-12 px-4">
        <div className="container max-w-3xl mx-auto">
          <div className="bg-white/5 border border-white/10 rounded-xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <FileText className="h-5 w-5 text-blue-400" />
              <h3 className="font-semibold">Formatos aceitos</h3>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                { ext: "PDF", desc: "Laudos e relatórios", color: "bg-red-500/10 text-red-300 border-red-500/20" },
                { ext: "JPG", desc: "Fotos de exames", color: "bg-yellow-500/10 text-yellow-300 border-yellow-500/20" },
                { ext: "PNG", desc: "Imagens de alta qualidade", color: "bg-blue-500/10 text-blue-300 border-blue-500/20" },
              ].map((f) => (
                <div key={f.ext} className={`border rounded-lg p-3 text-center ${f.color}`}>
                  <p className="font-bold text-lg">.{f.ext}</p>
                  <p className="text-xs mt-1 opacity-80">{f.desc}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500 mt-4">Tamanho máximo: 10 MB por arquivo</p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 py-8 px-4">
        <div className="container flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-slate-400 text-sm">
            <Activity className="h-4 w-4" />
            <span>Portal Seguro de Exames</span>
          </div>
          <p className="text-xs text-slate-500 text-center">
            Dados protegidos por criptografia AES-256-GCM · Conformidade LGPD (Lei 13.709/2018)
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="text-slate-400 hover:text-white"
            onClick={() => window.location.href = getLoginUrl()}
          >
            Acesso Médico →
          </Button>
        </div>
      </footer>
    </div>
  );
}
