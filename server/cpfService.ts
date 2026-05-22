/**
 * cpfService.ts — Consulta de CPF via API FonteData
 *
 * Responsabilidades:
 *   1. Validar CPF localmente (mod-11) — gratuito, sem chamada externa
 *   2. Consultar a API FonteData para obter nome oficial e situação cadastral
 *   3. Retornar nome formatado para saudação no WhatsApp
 *
 * Variáveis de ambiente:
 *   FONTEDATA_API_KEY=fd_live_xxx   → ativa consulta real à Receita Federal
 *   CPF_SANDBOX=true                → ativa modo sandbox com CPFs de teste
 *
 * Prioridade:
 *   CPF_SANDBOX=true  → usa base local de teste (sem chamada externa)
 *   FONTEDATA_API_KEY → consulta API real
 *   nenhuma das duas  → fallback local (aceita CPF válido sem nome)
 */

const FONTEDATA_API_URL = "https://app.fontedata.com/api/v1/consulta/cadastro-rf-pf";

// ── Tipos ────────────────────────────────────────────────────────────────────

export type CpfConsultaResult =
  | { ok: true;  nome: string; nomeSocial: string | null; situacao: string; sexo?: string }
  | { ok: false; motivo: "invalido" | "irregular" | "api_indisponivel" | "nao_encontrado" };

interface FonteDataReceita {
  nomePessoaFisica?: string;
  nomeSocial?: string | null;
  situacaoCadastral?: string;
}
interface FonteDataCadastro {
  nome?: string;
  sexo?: string;
}
interface FonteDataResponse {
  receita?: FonteDataReceita;
  cadastro?: FonteDataCadastro;
}

// ── Validação local (mod-11) ─────────────────────────────────────────────────

export function validarCpfLocal(cpf: string): boolean {
  const n = cpf.replace(/\D/g, "");
  if (n.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(n)) return false;
  const calc = (base: string, peso: number): number => {
    const s = base.split("").reduce((a, d, i) => a + parseInt(d) * (peso - i), 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = calc(n.slice(0, 9), 10);
  const d2 = calc(n.slice(0, 10), 11);
  return parseInt(n[9]) === d1 && parseInt(n[10]) === d2;
}

// ── Formatação ───────────────────────────────────────────────────────────────

const PREPOSICOES = new Set(["de", "da", "do", "das", "dos", "e", "a", "o"]);

export function formatarNome(nomeUpperCase: string): string {
  return nomeUpperCase
    .trim()
    .toLowerCase()
    .split(" ")
    .map((palavra, index) => {
      if (index > 0 && PREPOSICOES.has(palavra)) return palavra;
      return palavra.charAt(0).toUpperCase() + palavra.slice(1);
    })
    .join(" ");
}

export function pronome(sexo?: string): string {
  if (!sexo) return "Sr./Sra.";
  const s = sexo.toLowerCase();
  if (s.includes("masc") || s === "m") return "Sr.";
  if (s.includes("fem")  || s === "f") return "Sra.";
  return "Sr./Sra.";
}

// ── Situações que bloqueiam atendimento ──────────────────────────────────────

const SITUACOES_BLOQUEIO = new Set([
  "CANCELADA",
  "CANCELADA POR MULTIPLICIDADE",
  "CANCELADA DE OFICIO",
  "NULA",
  "TITULAR FALECIDO",
]);

// ── SANDBOX ──────────────────────────────────────────────────────────────────
//
// CPFs fictícios para testes — matematicamente válidos (mod-11), mas
// NÃO correspondem a pessoas reais.
//
// Ative com: CPF_SANDBOX=true no seu .env
//
// Cenários cobertos:
//   ✅ Regular masculino   → saudação "Sr."
//   ✅ Regular feminino    → saudação "Sra."
//   ✅ Nome social         → saudação pelo nome social
//   ✅ Regular sem sexo    → saudação "Sr./Sra."
//   ⚠️  CPF suspenso       → mensagem de situação irregular
//   ❌  CPF não encontrado → mensagem de CPF não localizado
//
// Para adicionar seus próprios CPFs de teste, siga o padrão abaixo.
// Gere CPFs válidos em: https://www.geradordecpf.org (apenas para testes!)

interface SandboxEntry {
  nome: string;
  nomeSocial?: string;
  situacao: string;
  sexo?: string;
}

const SANDBOX_CPFs: Record<string, SandboxEntry> = {
  // ✅ Paciente masculino — Regular
  "52998224725": {
    nome:     "CARLOS ALBERTO SOUZA",
    situacao: "REGULAR",
    sexo:     "Masculino",
  },
  // ✅ Paciente feminina — Regular
  "40044317352": {
    nome:     "MARIA APARECIDA DOS SANTOS",
    situacao: "REGULAR",
    sexo:     "Feminino",
  },
  // ✅ Paciente com nome social (pronome neutro → usa nome social)
  "73807620362": {
    nome:       "JOÃO PEDRO LIMA",
    nomeSocial: "Jordan Lima",
    situacao:   "REGULAR",
  },
  // ✅ Regular sem sexo definido → "Sr./Sra."
  "11853244708": {
    nome:     "ALEX FERREIRA COSTA",
    situacao: "REGULAR",
  },
  // ⚠️  CPF suspenso — bloqueia atendimento
  "26256243960": {
    nome:     "ROBERTO MENDES PEREIRA",
    situacao: "SUSPENSA",
    sexo:     "Masculino",
  },
  // ❌  CPF não encontrado na base — simula 404
  "98275623049": {
    nome:     "",
    situacao: "NAO_ENCONTRADO",
  },
};

function consultarSandbox(cpfLimpo: string): CpfConsultaResult | null {
  const entry = SANDBOX_CPFs[cpfLimpo];
  if (!entry) return null; // CPF não está no sandbox → deixa passar para API real ou fallback

  if (entry.situacao === "NAO_ENCONTRADO") {
    console.log(`[CpfService][SANDBOX] CPF ${cpfLimpo} → não encontrado`);
    return { ok: false, motivo: "nao_encontrado" };
  }

  if (SITUACOES_BLOQUEIO.has(entry.situacao)) {
    console.log(`[CpfService][SANDBOX] CPF ${cpfLimpo} → situação: ${entry.situacao}`);
    return { ok: false, motivo: "irregular" };
  }

  const nomeFormatado = formatarNome(entry.nome);
  const nomeSocial    = entry.nomeSocial ? formatarNome(entry.nomeSocial) : null;
  console.log(`[CpfService][SANDBOX] CPF ${cpfLimpo} → ${nomeFormatado} (${entry.situacao})`);
  return { ok: true, nome: nomeFormatado, nomeSocial, situacao: entry.situacao, sexo: entry.sexo };
}

// ── Consulta principal ───────────────────────────────────────────────────────

/**
 * Consulta o CPF — sandbox, API real ou fallback local, nessa ordem.
 */
export async function consultarCpf(cpf: string): Promise<CpfConsultaResult> {
  const cpfLimpo = cpf.replace(/\D/g, "");

  // 1. Validação local (mod-11) — sempre executada primeiro
  if (!validarCpfLocal(cpfLimpo)) {
    return { ok: false, motivo: "invalido" };
  }

  // 2. Modo sandbox (CPF_SANDBOX=true)
  if (process.env.CPF_SANDBOX === "true") {
    const sandboxResult = consultarSandbox(cpfLimpo);
    if (sandboxResult) return sandboxResult;

    // CPF válido mas não cadastrado no sandbox → simula "não encontrado"
    console.log(`[CpfService][SANDBOX] CPF ${cpfLimpo} não cadastrado no sandbox`);
    return { ok: false, motivo: "nao_encontrado" };
  }

  // 3. API real (FONTEDATA_API_KEY configurada)
  const apiKey = process.env.FONTEDATA_API_KEY;
  if (apiKey) {
    try {
      const response = await fetch(`${FONTEDATA_API_URL}?cpf=${cpfLimpo}`, {
        method: "GET",
        headers: { "X-API-Key": apiKey, "Accept": "application/json" },
        signal: AbortSignal.timeout(8000),
      });

      if (response.status === 404) return { ok: false, motivo: "nao_encontrado" };

      if (!response.ok) {
        console.error(`[CpfService] API retornou status ${response.status}`);
        return { ok: false, motivo: "api_indisponivel" };
      }

      const data: FonteDataResponse = await response.json();
      const receita = data?.receita;

      if (!receita?.nomePessoaFisica) return { ok: false, motivo: "nao_encontrado" };

      const situacao = (receita.situacaoCadastral ?? "").toUpperCase().trim();
      if (SITUACOES_BLOQUEIO.has(situacao)) {
        console.log(`[CpfService] CPF ${cpfLimpo} bloqueado — situação: ${situacao}`);
        return { ok: false, motivo: "irregular" };
      }

      const nomeFormatado   = formatarNome(receita.nomePessoaFisica);
      const nomeSocialBruto = receita.nomeSocial ?? data?.cadastro?.nome ?? null;
      const nomeSocial      = nomeSocialBruto ? formatarNome(nomeSocialBruto) : null;
      const sexo            = data?.cadastro?.sexo;

      console.log(`[CpfService] CPF ${cpfLimpo} OK — ${nomeFormatado} (${situacao})`);
      return { ok: true, nome: nomeFormatado, nomeSocial, situacao, sexo };

    } catch (error: any) {
      const isTimeout = error?.name === "TimeoutError" || error?.name === "AbortError";
      console.error(`[CpfService] Erro ao consultar CPF: ${isTimeout ? "timeout" : error?.message}`);
      return { ok: false, motivo: "api_indisponivel" };
    }
  }

  // 4. Fallback — nenhuma configuração ativa
  console.warn("[CpfService] Sem API configurada — aceitando CPF localmente sem nome.");
  return { ok: true, nome: "", nomeSocial: null, situacao: "REGULAR" };
}
