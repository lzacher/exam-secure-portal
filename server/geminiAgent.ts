/**
 * Módulo isolado do Agente IA Gemini para o WhatsApp do MedSuite.
 *
 * DESIGN INTENCIONAL — ISOLAMENTO TOTAL:
 *   Este módulo é completamente independente do fluxo principal de recebimento
 *   de exames. Se a IA estiver desativada, a API Key estiver ausente, ou o
 *   serviço do Gemini estiver indisponível, o webhook Twilio continua
 *   funcionando normalmente com respostas fixas do código.
 *
 * QUANDO A IA É ACIONADA:
 *   Apenas para mensagens de texto fora do fluxo estruturado (nome, CPF,
 *   SIM/NÃO). O fluxo crítico de coleta de dados e recebimento de arquivos
 *   NUNCA passa pela IA.
 *
 * PARA DESATIVAR:
 *   Dashboard → Configurações → Agente IA → desligar o toggle.
 *   Nenhuma alteração de código é necessária.
 */

const GEMINI_API_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent";

const TIMEOUT_MS = 8000; // 8 segundos — se a IA demorar mais, usa fallback

/**
 * Monta o prompt do sistema com as informações do consultório.
 */
function buildSystemPrompt(
  doctorName: string,
  clinicInfo: string | null | undefined
): string {
  const infoExtra = clinicInfo?.trim()
    ? `\n\nInformações do consultório:\n${clinicInfo.trim()}`
    : "";

  return `Você é o assistente virtual do consultório do ${doctorName}, especializado em ajudar pacientes a enviar exames médicos pelo WhatsApp de forma segura.

Seu papel:
- Receber pacientes com cordialidade e orientá-los sobre como enviar exames
- Responder dúvidas sobre o consultório (horários, convênios, endereço) quando as informações estiverem disponíveis
- Guiar pacientes que estão confusos sobre o processo de envio
- Manter um tom profissional, empático e objetivo
- Responder SEMPRE em português brasileiro

O que você NÃO deve fazer:
- Dar diagnósticos ou opiniões médicas
- Responder perguntas que não sejam sobre o consultório ou o processo de envio
- Inventar informações que não foram fornecidas sobre o consultório
- Fazer promessas sobre prazos de resposta médica que não foram informados

Processo de envio de exames (explique quando necessário):
1. O paciente informa seu nome completo
2. O paciente informa seu CPF (11 dígitos, sem pontos ou traços)
3. O paciente envia o arquivo do exame (PDF, JPG ou PNG, máximo 10 MB)
4. O sistema confirma o recebimento e encaminha ao médico com segurança

Se o paciente já está no meio do processo (aguardando nome, CPF ou arquivo), incentive-o a continuar.
Mantenha as respostas curtas e diretas — máximo 3 parágrafos.${infoExtra}`;
}

/**
 * Chama a API do Gemini e retorna a resposta de texto.
 * Lança erro se a chamada falhar ou exceder o timeout.
 */
async function callGemini(
  apiKey: string,
  systemPrompt: string,
  userMessage: string
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userMessage }],
          },
        ],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 300,
        },
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Gemini API error ${response.status}: ${err}`);
    }

    const data = (await response.json()) as any;
    const text: string =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

    if (!text) throw new Error("Gemini retornou resposta vazia");
    return text.trim();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tenta obter uma resposta da IA para a mensagem do paciente.
 *
 * @returns string com a resposta da IA, ou null se a IA estiver
 *          desativada, sem API Key, ou se ocorrer qualquer erro.
 *          Quando retorna null, o webhook usa a resposta padrão do código.
 */
export async function getAIResponse(params: {
  aiEnabled: number;
  geminiApiKey: string | null | undefined;
  doctorName: string;
  aiClinicInfo: string | null | undefined;
  userMessage: string;
  /** Contexto adicional para guiar a IA neste momento específico da conversa (opcional) */
  systemContext?: string;
}): Promise<string | null> {
  const { aiEnabled, geminiApiKey, doctorName, aiClinicInfo, userMessage, systemContext } =
    params;

  // Verificações de segurança — retorna null silenciosamente
  if (!aiEnabled || aiEnabled === 0) return null;
  if (!geminiApiKey?.trim()) return null;
  if (!userMessage?.trim()) return null;

  try {
    const basePrompt = buildSystemPrompt(doctorName, aiClinicInfo);
    const systemPrompt = systemContext
      ? `${basePrompt}\n\nContexto atual: ${systemContext}`
      : basePrompt;
    const reply = await callGemini(geminiApiKey.trim(), systemPrompt, userMessage);
    console.log(`[GeminiAgent] Resposta gerada (${reply.length} chars) para: "${userMessage.substring(0, 50)}..."`);
    return reply;
  } catch (err: any) {
    // Qualquer erro na IA é silencioso — o webhook usa o fallback
    console.warn(`[GeminiAgent] Falha ao chamar Gemini (usando fallback): ${err?.message}`);
    return null;
  }
}
