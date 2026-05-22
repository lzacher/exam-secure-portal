/**
 * amigoService.ts — Integração com a API do AMIGOapp (prontuário eletrônico)
 *
 * Descoberta do código real (amigoapp-patient-search):
 *   - A API NÃO suporta busca por nome — apenas CPF e telefone via /patients/exists
 *   - Resposta pode ser objeto único (HTTP 200) ou array (HTTP 201)
 *   - Autenticação: Bearer Token no header Authorization
 *   - Variável de ambiente: AMIGOAPP_API_KEY (não API_TOKEN)
 *
 * Fluxo de busca:
 *   1. Busca por CPF  → GET /patients/exists?cpf=<cpf>
 *   2. Busca por telefone (número WhatsApp do paciente) → GET /patients/exists?contact_cellphone=<tel>
 *   3. Não encontrado em nenhum → paciente não cadastrado
 *
 * Variáveis de ambiente necessárias:
 *   AMIGOAPP_API_URL=https://amigobot-api.amigoapp.com.br
 *   AMIGOAPP_API_KEY=eyJ0eXAiOiJKV1QiLCJhbGci...
 */

import axios from "axios";

const AMIGO_BASE_URL = process.env.AMIGOAPP_API_URL ?? "https://amigobot-api.amigoapp.com.br";
const TIMEOUT_MS     = 8000;

// ── Tipos ────────────────────────────────────────────────────────────────────

export interface AmigoPatient {
  id:                             number;
  name:                           string;
  contact_cellphone:              string | null;
  contact_cellphone_dial_code:    string | null;
  contact_cellphone_country_code: string | null;
  insurance_id:                   number | null;
  email:                          string | null;
  cpf:                            string | null;
  insurance_number:               string | null;
  born:                           string | null;
  jobrole:                        string | null;
  mother_name:                    string | null;
  allergy:                        string | null;
}

export type AmigoBuscaResult =
  | { encontrado: true;  paciente: AmigoPatient; via: "cpf" | "telefone" }
  | { encontrado: false; motivo: "nao_cadastrado" | "api_indisponivel" };

// ── Autenticação ─────────────────────────────────────────────────────────────

function buildHeaders(): Record<string, string> {
  const key = process.env.AMIGOAPP_API_KEY;
  if (!key) {
    console.warn("[AmigoService] AMIGOAPP_API_KEY não configurada.");
    return { "Content-Type": "application/json" };
  }
  return {
    Authorization:  `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Extrai o primeiro paciente de uma resposta /patients/exists.
 * A API retorna:
 *   HTTP 200 → { data: { id, name, ... } }        objeto único
 *   HTTP 201 → { data: [ { id, name, ... }, ... ] } array
 *   HTTP 404 → paciente não encontrado
 */
function extrairPaciente(data: any): AmigoPatient | null {
  if (!data) return null;
  if (Array.isArray(data)) return data.length > 0 ? (data[0] as AmigoPatient) : null;
  if (data?.id) return data as AmigoPatient;
  return null;
}

/**
 * Normaliza o número de telefone para o formato esperado pela API:
 * Remove o prefixo "whatsapp:", código de país e mantém apenas DDD + número.
 * Ex: "whatsapp:+5551999774416" → "51999774416"
 */
function normalizarTelefone(from: string): string {
  return from
    .replace(/^whatsapp:/i, "")
    .replace(/^\+/, "")
    .replace(/^55/, "")   // remove código Brasil
    .replace(/\D/g, "");
}

/**
 * Chama GET /patients/exists com os parâmetros fornecidos.
 * Retorna o paciente encontrado ou null.
 */
async function buscarPorParams(
  params: Record<string, string>
): Promise<AmigoPatient | null | "erro"> {

  if (!process.env.AMIGOAPP_API_KEY) return "erro";

  try {
    const response = await axios.get(`${AMIGO_BASE_URL}/patients/exists`, {
      headers: buildHeaders(),
      params,
      timeout: TIMEOUT_MS,
    });

    const data = response.data?.data;
    return extrairPaciente(data);

  } catch (err) {
    if (axios.isAxiosError(err)) {
      if (err.response?.status === 404) return null;
      if (err.response?.status === 401) {
        console.error("[AmigoService] Token inválido ou expirado (401).");
        return "erro";
      }
      console.error(`[AmigoService] Erro HTTP ${err.response?.status}: ${err.response?.data?.message ?? err.message}`);
      return "erro";
    }
    const isTimeout = err instanceof Error && err.message.includes("timeout");
    console.error(`[AmigoService] ${isTimeout ? "Timeout" : "Erro"}: ${(err as Error).message}`);
    return "erro";
  }
}

// ── Busca principal ──────────────────────────────────────────────────────────

/**
 * Busca paciente no AMIGOapp por CPF e depois por telefone (número WhatsApp).
 *
 * NOTA: A API do AMIGOapp NÃO suporta busca por nome.
 * O fallback é o telefone do WhatsApp do paciente — útil quando o CPF
 * ainda não foi cadastrado no prontuário.
 *
 * Retorna:
 *   { encontrado: true,  paciente, via: "cpf" | "telefone" }
 *   { encontrado: false, motivo: "nao_cadastrado" | "api_indisponivel" }
 */
export async function buscarPacienteAmigo(
  cpf:         string,
  telefoneWpp: string   // número bruto do Twilio, ex: "whatsapp:+5551999774416"
): Promise<AmigoBuscaResult> {

  // ── Modo sandbox ────────────────────────────────────────────────────────────
  if (process.env.AMIGO_SANDBOX === "true") {
    return buscarPacienteAmigoSandbox(cpf, telefoneWpp);
  }

  const cpfLimpo = cpf.replace(/\D/g, "");

  // ── 1. Busca por CPF ────────────────────────────────────────────────────────
  console.log(`[AmigoService] Buscando por CPF: ${cpfLimpo}`);
  const porCpf = await buscarPorParams({ cpf: cpfLimpo });

  if (porCpf === "erro") return { encontrado: false, motivo: "api_indisponivel" };

  if (porCpf) {
    console.log(`[AmigoService] Encontrado por CPF: ${porCpf.name} (id=${porCpf.id})`);
    return { encontrado: true, paciente: porCpf, via: "cpf" };
  }

  // ── 2. Fallback: busca por telefone WhatsApp ────────────────────────────────
  // A API não suporta busca por nome — usamos o telefone como segundo critério.
  // Pacientes com CPF não cadastrado no prontuário mas com telefone registrado
  // serão encontrados aqui.
  const tel = normalizarTelefone(telefoneWpp);
  if (!tel || tel.length < 10) {
    console.log(`[AmigoService] Telefone inválido para fallback: "${tel}"`);
    return { encontrado: false, motivo: "nao_cadastrado" };
  }

  console.log(`[AmigoService] CPF não encontrado — buscando por telefone: ${tel}`);
  const porTel = await buscarPorParams({ contact_cellphone: tel });

  if (porTel === "erro") return { encontrado: false, motivo: "api_indisponivel" };

  if (porTel) {
    console.log(`[AmigoService] Encontrado por telefone: ${porTel.name} (id=${porTel.id})`);
    return { encontrado: true, paciente: porTel, via: "telefone" };
  }

  console.log(`[AmigoService] Paciente não encontrado: CPF=${cpfLimpo}, tel=${tel}`);
  return { encontrado: false, motivo: "nao_cadastrado" };
}

// ── SANDBOX ──────────────────────────────────────────────────────────────────
//
// Ative com: AMIGO_SANDBOX=true
// Mesmos CPFs do cpfService.ts para testes end-to-end consistentes.

const SANDBOX_PACIENTES: Record<string, AmigoPatient | null> = {
  // ✅ Cadastrado — encontrado por CPF
  "52998224725": {
    id: 10001, name: "Carlos Alberto Souza",
    contact_cellphone: "51999990001", contact_cellphone_dial_code: "55",
    contact_cellphone_country_code: "BR", insurance_id: null,
    email: "carlos@teste.com", cpf: "52998224725",
    insurance_number: null, born: "1975-03-15",
    jobrole: null, mother_name: null, allergy: null,
  },
  // ✅ Cadastrado — encontrado por CPF
  "40044317352": {
    id: 10002, name: "Maria Aparecida dos Santos",
    contact_cellphone: "51999990002", contact_cellphone_dial_code: "55",
    contact_cellphone_country_code: "BR", insurance_id: 76,
    email: "maria@teste.com", cpf: "40044317352",
    insurance_number: "12345", born: "1982-07-22",
    jobrole: null, mother_name: null, allergy: "Dipirona",
  },
  // ✅ Base incompleta — CPF não cadastrado, mas encontrado pelo telefone do WhatsApp
  "73807620362": null,
  // ❌ Não cadastrado — nem CPF nem telefone encontrado
  "11853244708": null,
};

// Telefones cadastrados no sandbox (para simular busca por telefone)
const SANDBOX_TELEFONES: Record<string, AmigoPatient> = {
  // Jordan Lima — CPF não cadastrado, mas telefone encontrado
  "51988880003": {
    id: 10003, name: "João Pedro Lima",
    contact_cellphone: "51988880003", contact_cellphone_dial_code: "55",
    contact_cellphone_country_code: "BR", insurance_id: null,
    email: null, cpf: null,
    insurance_number: null, born: "1990-05-10",
    jobrole: null, mother_name: null, allergy: null,
  },
};

async function buscarPacienteAmigoSandbox(
  cpf:         string,
  telefoneWpp: string
): Promise<AmigoBuscaResult> {

  const cpfLimpo = cpf.replace(/\D/g, "");
  const entry    = SANDBOX_PACIENTES[cpfLimpo];

  // CPF encontrado no sandbox
  if (entry !== undefined && entry !== null) {
    console.log(`[AmigoService][SANDBOX] Encontrado por CPF: ${entry.name}`);
    return { encontrado: true, paciente: entry, via: "cpf" };
  }

  // CPF com entrada null → simula base incompleta, tenta telefone
  if (entry === null) {
    const tel = normalizarTelefone(telefoneWpp);
    const porTel = SANDBOX_TELEFONES[tel];
    if (porTel) {
      console.log(`[AmigoService][SANDBOX] Encontrado por telefone: ${porTel.name}`);
      return { encontrado: true, paciente: porTel, via: "telefone" };
    }
    // telefone também não encontrado
    console.log(`[AmigoService][SANDBOX] Não encontrado: CPF=${cpfLimpo}, tel=${tel}`);
    return { encontrado: false, motivo: "nao_cadastrado" };
  }

  // CPF não está no sandbox — não cadastrado
  console.log(`[AmigoService][SANDBOX] CPF ${cpfLimpo} fora do sandbox — não cadastrado`);
  return { encontrado: false, motivo: "nao_cadastrado" };
}
