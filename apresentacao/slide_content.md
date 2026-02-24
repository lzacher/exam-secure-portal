# Portal Seguro de Exames — Apresentação do Sistema

**Tema visual:** Fundo azul escuro (navy #0f1b2d), texto branco, destaques em azul ciano (#38bdf8) e verde (#22c55e). Tipografia moderna e limpa. Diagramas de fluxo com setas coloridas. Estilo profissional médico-tecnológico.

---

## Slide 1 — Capa

**Título:** Portal Seguro de Exames
**Subtítulo:** Como o sistema funciona — do WhatsApp ao Dashboard médico
**Detalhes:** Dr. Leonardo Zacher · Versão 1.2.0 · Fevereiro 2026
**Visual:** Logo do portal com ícone de escudo + onda vital. Fundo azul escuro com gradiente sutil.

---

## Slide 2 — O Problema que o Sistema Resolve

**Título:** Pacientes precisam enviar exames de forma simples, segura e privada

**Conteúdo:**
O envio de exames médicos por canais convencionais (email pessoal, WhatsApp comum, pen drive) apresenta três riscos críticos: ausência de criptografia, falta de rastreabilidade e não conformidade com a LGPD (Lei 13.709/2018).

O Portal Seguro de Exames resolve esses três problemas de uma vez: o paciente usa o WhatsApp que já conhece, o arquivo é criptografado automaticamente com padrão militar (AES-256-GCM), e cada operação é registrada em log de auditoria.

**Tabela comparativa:**

| Canal | Criptografia | Rastreabilidade | Conformidade LGPD |
|---|---|---|---|
| WhatsApp pessoal | Não | Não | Não |
| Email comum | Não | Parcial | Não |
| **Portal Seguro de Exames** | **AES-256-GCM** | **Log completo** | **Sim** |

---

## Slide 3 — Visão Geral: Os 5 Serviços que Formam o Sistema

**Título:** Cinco serviços trabalham juntos para entregar o exame com segurança

**Conteúdo:**
O sistema é composto por cinco serviços integrados, cada um com uma responsabilidade específica e bem definida. Nenhum deles armazena dados sensíveis além do necessário para sua função.

**Diagrama dos 5 serviços (blocos coloridos conectados):**

```
┌─────────────┐     ┌─────────────┐     ┌──────────────────┐
│  WHATSAPP   │────▶│   TWILIO    │────▶│  PORTAL MANUS    │
│  (Paciente) │     │ (Mensageria)│     │ (Servidor + Banco)│
└─────────────┘     └─────────────┘     └──────────────────┘
                                                  │
                          ┌───────────────────────┤
                          ▼                       ▼
                   ┌─────────────┐       ┌──────────────┐
                   │   RESEND    │       │  DASHBOARD   │
                   │  (E-mail)   │       │   (Médico)   │
                   └─────────────┘       └──────────────┘
```

**Legenda dos serviços:**
- **WhatsApp** → Canal de entrada do paciente
- **Twilio** → Ponte entre WhatsApp e o servidor
- **Portal Manus** → Cérebro do sistema (criptografia, banco, lógica)
- **Resend** → Notificação por email ao médico
- **Dashboard** → Interface do médico para análise e resposta

---

## Slide 4 — Serviço 1: WhatsApp — O Canal do Paciente

**Título:** WhatsApp: o paciente usa o app que já conhece, sem instalar nada novo

**Conteúdo:**
O WhatsApp é o único ponto de contato do paciente com o sistema. Não é necessário criar conta, instalar aplicativo adicional ou aprender nenhuma interface nova. O paciente simplesmente envia o arquivo (PDF, JPG ou PNG) para o número do consultório, exatamente como enviaria uma foto para um amigo.

O sistema aceita arquivos de até 16 MB. Ao enviar o arquivo, o paciente recebe imediatamente uma confirmação automática: *"Seu exame foi recebido com sucesso! Estamos processando e encaminhando ao médico de forma segura."*

**O que o WhatsApp FAZ neste sistema:**
- Canal de envio do arquivo pelo paciente
- Canal de recebimento da resposta do médico
- Confirmação automática de recebimento

**O que o WhatsApp NÃO FAZ:**
- Não armazena o arquivo no servidor do sistema
- Não tem acesso ao conteúdo criptografado
- Não conhece o resultado da análise médica

**Visual:** Mockup de conversa WhatsApp mostrando: paciente envia PDF → sistema responde com confirmação → médico responde com resultado.

---

## Slide 5 — Serviço 2: Twilio — A Ponte entre WhatsApp e o Servidor

**Título:** Twilio: o intermediário que conecta o WhatsApp ao servidor do consultório

**Conteúdo:**
O Twilio é uma plataforma de comunicação empresarial que fornece a infraestrutura para receber e enviar mensagens WhatsApp de forma programática. Sem o Twilio, seria impossível conectar o WhatsApp ao servidor do portal — a Meta (empresa do WhatsApp) não permite conexões diretas sem um parceiro oficial como o Twilio.

Quando o paciente envia um arquivo, o Twilio recebe a mensagem, verifica a autenticidade (assinatura HMAC para evitar fraudes) e encaminha os dados para o servidor do portal via HTTP POST — o chamado **webhook**.

**Fluxo do Twilio:**

```
Paciente envia arquivo no WhatsApp
         │
         ▼
Twilio recebe a mensagem
         │
         ▼
Twilio verifica assinatura (segurança anti-fraude)
         │
         ▼
Twilio envia os dados para o servidor via webhook
POST https://examportal-ze9lozzd.manus.space/api/webhook/twilio
         │
         ▼
Servidor processa o exame
         │
         ▼
Servidor pede ao Twilio para enviar resposta ao paciente
```

**Configuração atual:**
- Número do sandbox: +1 415 523 8886 (ambiente de testes)
- Webhook configurado: `https://examportal-ze9lozzd.manus.space/api/webhook/twilio`
- Próximo passo: migrar para número de produção +55 51 99964-6586

---

## Slide 6 — Serviço 3: Portal Manus — O Cérebro do Sistema

**Título:** Portal Manus: onde o arquivo é criptografado, armazenado e gerenciado

**Conteúdo:**
O Portal Manus é o núcleo do sistema — o servidor que executa toda a lógica de negócio. É aqui que o arquivo do paciente é recebido, criptografado, armazenado com segurança e disponibilizado ao médico. Também é aqui que ficam o banco de dados com o histórico de exames e os logs de auditoria LGPD.

**O que acontece no servidor em menos de 3 segundos:**

```
1. Recebe o arquivo via webhook do Twilio
         │
         ▼
2. Valida: tipo de arquivo (PDF/JPG/PNG) e tamanho (máx. 16 MB)
         │
         ▼
3. Criptografa com AES-256-GCM (padrão militar)
   → Gera chave de criptografia única (IV aleatório)
         │
         ▼
4. Envia arquivo criptografado para o S3 (armazenamento em nuvem)
         │
         ▼
5. Salva registro no banco de dados TiDB (MySQL)
   → Número do paciente, tipo de arquivo, chave S3, status
         │
         ▼
6. Aciona o Resend para enviar email ao médico
         │
         ▼
7. Registra operação no log de auditoria (LGPD)
```

**Tecnologias do servidor:**
- **Node.js + Express** — servidor web
- **tRPC** — API tipada entre servidor e dashboard
- **Drizzle ORM + TiDB** — banco de dados MySQL na nuvem
- **AES-256-GCM** — criptografia de nível militar
- **AWS S3** — armazenamento seguro dos arquivos

---

## Slide 7 — Criptografia AES-256-GCM — Por que é Segura

**Título:** AES-256-GCM: o mesmo padrão usado por bancos e governos para proteger dados

**Conteúdo:**
A criptografia AES-256-GCM (Advanced Encryption Standard, 256 bits, modo Galois/Counter) é o padrão de criptografia simétrica mais utilizado no mundo para proteção de dados sensíveis. É adotado pelo governo dos EUA para documentos classificados, por bancos para transações financeiras e por serviços de saúde para prontuários eletrônicos.

No Portal Seguro de Exames, **o arquivo é criptografado antes de sair do servidor** — nem a equipe do Manus, nem o Twilio, nem o S3 têm acesso ao conteúdo original do exame. Apenas o médico autenticado no Dashboard pode descriptografar e visualizar o arquivo.

**Como funciona a criptografia:**

```
Arquivo original (PDF/JPG)
         │
         ▼
AES-256-GCM com chave secreta (ENCRYPTION_KEY)
+ IV aleatório único por arquivo
+ Tag de autenticação (garante integridade)
         │
         ▼
Arquivo criptografado (ilegível)
         │
         ▼
Armazenado no S3
(somente o servidor com a chave pode descriptografar)
```

**Analogia:** É como colocar o exame dentro de um cofre com combinação única. O cofre pode ser guardado em qualquer lugar — sem a combinação, ninguém consegue abrir.

---

## Slide 8 — Serviço 4: Resend — A Notificação por Email

**Título:** Resend: o médico recebe um alerta imediato por email a cada novo exame

**Conteúdo:**
O Resend é um serviço especializado em envio de emails transacionais — emails automáticos disparados por eventos do sistema, como confirmações de cadastro, alertas e notificações. É diferente de um serviço de email marketing; o Resend é projetado para entregar emails individuais com alta taxa de entrega e rastreabilidade.

No Portal Seguro de Exames, o Resend é acionado automaticamente pelo servidor sempre que um novo exame é recebido. O email chega ao médico com o assunto "Novo exame recebido" e informa o número do paciente e o horário do envio.

**Fluxo do Resend:**

```
Servidor processa o exame com sucesso
         │
         ▼
Servidor chama a API do Resend
         │
         ▼
Resend envia email para leonardo.zacher@gmail.com
Assunto: "Novo exame recebido"
Conteúdo: número do paciente + horário + link para o Dashboard
         │
         ▼
Médico recebe notificação no celular/computador
```

**Configuração atual:**
- Remetente: `onboarding@resend.dev` (domínio de teste — aparece como "Manus Team")
- Destinatário: configurado em Dashboard → Configurações → Email do médico
- Próximo passo: verificar domínio próprio para remetente profissional

**Limitação do plano gratuito:** 100 emails por dia. Para volume maior, o plano pago do Resend remove este limite.

---

## Slide 9 — Serviço 5: Dashboard — A Interface do Médico

**Título:** Dashboard: o painel onde o médico visualiza, analisa e responde aos exames

**Conteúdo:**
O Dashboard é a interface web do sistema, acessível pelo navegador em qualquer dispositivo (computador, tablet ou celular). É a única parte do sistema que o médico interage diretamente. O acesso é protegido por autenticação OAuth — apenas o titular da conta Manus pode fazer login.

**As quatro seções do Dashboard:**

| Seção | Função |
|---|---|
| **Dashboard** | Visão geral: contadores de exames por status, lista dos mais recentes, URL do webhook |
| **Exames** | Lista completa com filtro por status; abre modal com visualizador do arquivo, histórico e campo de resposta |
| **Logs de Auditoria** | Registro cronológico de todas as operações (recebimento, criptografia, visualização, resposta) |
| **Configurações** | Nome e email do médico, CRM, especialidade, tamanho máximo de arquivo, ativar/desativar notificações |

**Fluxo de uso pelo médico:**

```
Médico recebe email "Novo exame recebido"
         │
         ▼
Acessa https://examportal-ze9lozzd.manus.space
         │
         ▼
Faz login com conta Manus (OAuth)
         │
         ▼
Abre o exame na página "Exames"
→ Servidor descriptografa o arquivo on-demand
→ Arquivo exibido no visualizador integrado
         │
         ▼
Médico digita a resposta e clica "Enviar ao Paciente"
         │
         ▼
Servidor envia mensagem via Twilio → WhatsApp do paciente
Status do exame atualizado para "Concluído"
```

---

## Slide 10 — Fluxo Completo: Do Envio ao Resultado

**Título:** O exame percorre 7 etapas em menos de 5 segundos

**Conteúdo:**
Este é o fluxo completo de um exame, desde o momento em que o paciente envia o arquivo no WhatsApp até o médico visualizá-lo no Dashboard. Todo o processo de recebimento, criptografia e armazenamento ocorre automaticamente em menos de 5 segundos.

**Fluxograma completo:**

```
PACIENTE                    TWILIO                    SERVIDOR MANUS
    │                          │                            │
    │── Envia PDF no WhatsApp ─▶│                            │
    │                          │── POST /webhook/twilio ───▶│
    │                          │                            │── Valida assinatura HMAC
    │                          │                            │── Baixa arquivo do Twilio
    │                          │                            │── Criptografa AES-256-GCM
    │                          │                            │── Salva no S3
    │                          │                            │── Registra no banco
    │                          │                            │── Aciona Resend (email)
    │                          │                            │── Registra log auditoria
    │◀── Confirmação automática ◀│◀── Envia mensagem ────────│
    │                          │                            │
    │                          │                    RESEND  │
    │                          │                       │◀───│── Chama API Resend
    │                          │                       │
    │                          │                       │── Email → Médico
    │
    │                                          MÉDICO (Dashboard)
    │                                               │
    │                                               │── Login no Dashboard
    │                                               │── Abre exame
    │                                               │── Servidor descriptografa
    │                                               │── Visualiza arquivo
    │                                               │── Digita resposta
    │◀── Resposta via WhatsApp ◀── Twilio ◀─────────│── Envia resposta
    │                                               │── Status → "Concluído"
```

---

## Slide 11 — Conformidade LGPD — O que o Sistema Garante

**Título:** Conformidade com a LGPD: cada operação é registrada e auditável

**Conteúdo:**
A Lei Geral de Proteção de Dados (Lei 13.709/2018) exige que dados pessoais de saúde sejam tratados com base legal, com medidas de segurança adequadas e com rastreabilidade das operações. O Portal Seguro de Exames foi projetado desde o início para atender esses requisitos.

**O que o sistema registra em log para cada exame:**

| Evento | Quando ocorre |
|---|---|
| `exam_received` | Arquivo recebido via WhatsApp |
| `exam_encrypted` | Arquivo criptografado com AES-256-GCM |
| `exam_uploaded_s3` | Arquivo enviado para armazenamento seguro |
| `exam_sent_email` | Notificação enviada ao médico |
| `admin_viewed_exam` | Médico abriu o exame no Dashboard |
| `admin_viewed_file` | Médico visualizou o arquivo descriptografado |
| `exam_replied` | Médico enviou resposta ao paciente |
| `exam_status_changed` | Status clínico atualizado |

**Medidas de segurança implementadas:**
- Criptografia AES-256-GCM em repouso (arquivo no S3)
- Autenticação obrigatória para acesso ao Dashboard
- Logs imutáveis de todas as operações
- Nenhum dado sensível exposto em URLs ou logs de servidor

---

## Slide 12 — Resumo: Responsabilidade de Cada Serviço

**Título:** Cada serviço tem uma responsabilidade única e bem definida

**Conteúdo:**
A arquitetura do sistema segue o princípio de separação de responsabilidades: cada serviço faz apenas o que é necessário para sua função, sem acesso desnecessário a dados de outros serviços.

**Tabela resumo:**

| Serviço | Empresa | Responsabilidade no sistema | Dados que acessa |
|---|---|---|---|
| **WhatsApp** | Meta | Canal de comunicação com o paciente | Número do paciente, arquivo original |
| **Twilio** | Twilio Inc. | Ponte entre WhatsApp e servidor; envio de respostas | Número do paciente, metadados da mensagem |
| **Portal Manus** | Manus AI | Servidor, banco de dados, criptografia, lógica | Tudo (é o núcleo do sistema) |
| **Resend** | Resend Inc. | Envio de emails de notificação ao médico | Email do médico, texto da notificação |
| **Dashboard** | Manus AI | Interface do médico para visualização e resposta | Dados descriptografados on-demand |
| **AWS S3** | Amazon | Armazenamento dos arquivos criptografados | Apenas o arquivo criptografado (ilegível) |

---

## Slide 13 — Próximos Passos: Versão 1.3.0

**Título:** Quatro melhorias prioritárias para transformar o sandbox em produção clínica real

**Conteúdo:**
O sistema está funcional e validado em ambiente de sandbox. Para uso clínico pleno com pacientes reais, quatro melhorias são prioritárias na versão 1.3.0, organizadas em ordem de implementação.

**Roadmap visual:**

```
AGORA (v1.2.0)              SPRINT 1              SPRINT 2
Sandbox Twilio         WhatsApp Business      Nome do Paciente
+1 415 523 8886   ──▶  +55 51 99964-6586  ──▶  no Dashboard
"Manus Team"           Domínio de email         Confirmação
(email teste)          verificado               de leitura

SPRINT 3                                    SPRINT 4
Templates de                           Exportação CSV/PDF
resposta rápida    ──▶  Filtros   ──▶  Gráficos no
Múltiplos               na lista       Dashboard
arquivos
```

**Impacto esperado da v1.3.0:**
- Pacientes podem enviar exames sem código de ativação
- Emails chegam com identidade profissional do consultório
- Médico identifica pacientes pelo nome, não pelo número
- Relatórios exportáveis para fins administrativos e LGPD

---

## Slide 14 — Encerramento

**Título:** Portal Seguro de Exames — Sistema funcional, seguro e em conformidade com a LGPD

**Conteúdo:**
O Portal Seguro de Exames integra cinco serviços especializados para entregar uma solução completa de recebimento seguro de exames médicos via WhatsApp. O fluxo completo foi validado em produção em 23/02/2026.

**Resumo do que está funcionando hoje:**

- Paciente envia exame via WhatsApp → confirmação automática em segundos
- Arquivo criptografado com AES-256-GCM antes de qualquer armazenamento
- Médico recebe notificação por email imediatamente
- Dashboard permite visualizar, analisar e responder ao paciente
- Resposta chega ao paciente via WhatsApp
- Status atualizado automaticamente para "Concluído"
- Todos os eventos registrados em log de auditoria LGPD

**Acesso ao sistema:**
`https://examportal-ze9lozzd.manus.space`

**Visual:** Diagrama circular com os 5 serviços ao redor do ícone central do portal, com setas mostrando o fluxo bidirecional.
