# Licitalvo · API

Procura licitações públicas abertas, usa IA para dar uma nota de quanto cada uma combina com a empresa e avisa no Telegram todos os dias.

> O site fica em [publicai-monitor-web](https://github.com/paulobrandao26/publicai-monitor-web).

## O problema

Quem vende para o governo precisa procurar licitação todo dia, e a maior parte do que aparece é de outro ramo. Aqui a empresa descreve o que vende uma vez e passa a receber só o que combina.

## Como funciona

```
 Cloudflare Cron (todo dia, 7h17)
        │
        ▼
 perfis com alerta ─► PNCP (licitações abertas nos estados do perfil)
                          │
                          ▼
              filtro por palavra e valor ─► IA (nota de 0 a 10) ─► Telegram
                                                  │
                                                  ▼
                                     Postgres: não repete licitação
```

| Pasta | O que faz |
|---|---|
| `src/licitacoes` | Consulta o PNCP, filtra e pede a nota para a IA |
| `src/perfis` | Cadastro da empresa: ramo, palavras, estados e faixa de valor |
| `src/editais` | Lê o edital (PDF e Word), acha os trechos certos e responde perguntas citando a página |
| `src/alertas` | Robô do Telegram e envio diário |
| `cloudflare` | Entrada da API no Cloudflare Workers |
| `src/banco` | Conexão com o Postgres e criação das tabelas |

## Decisões e por quê

- **Filtro simples antes da IA.** Palavra e valor cortam a maior parte de graça. A IA só avalia até 20 licitações por perfil.
- **10 licitações por chamada de IA.** Gasta menos do limite gratuito do que uma chamada para cada.
- **"Sem nota" é diferente de "nota 0".** Se a IA falhar, a licitação não é descartada e volta no próximo alerta.
- **NestJS dentro de um Durable Object do Cloudflare.** Não hiberna como outros planos grátis. O Worker comum só tem 10 ms de processamento por pedido, pouco para ler um edital; o Durable Object tem 30 s. O agendamento diário também é do Cloudflare.
- **A resposta sobre o edital sempre mostra a fonte.** Sem trecho que comprove, a API diz que não achou, em vez de completar com o que a IA "sabe".
- **Perfil sem login, por enquanto.** O endereço do perfil é um código aleatório (UUID), e nenhuma rota lista perfis.

## Rotas

| Rota | Para que serve |
|---|---|
| `GET /` | Mostra o que está ligado (banco, IA, Telegram) |
| `GET /licitacoes/buscar?palavra=&uf=` | Busca avulsa |
| `POST /editais/:cnpj/:ano/:sequencial/perguntas` | Pergunta sobre o edital |
| `POST /perfis` · `GET`, `PUT`, `DELETE /perfis/:id` | Perfil da empresa |
| `GET /perfis/:id/oportunidades` | Licitações abertas que combinam com o perfil |
| `POST /alertas/executar` | Envio diário (exige `x-cron-secret`) |
| `POST /telegram/webhook` | Mensagens do robô (exige o segredo do Telegram) |

## Rodar na sua máquina

```bash
npm install
cp .env.example .env   # preencha as chaves; o arquivo explica cada uma
npm run start:dev
```

Só a busca funciona sem banco. Para perfis e alertas, preencha `DATABASE_URL`.

## Publicar

O Cloudflare publica sozinho a cada envio para a `main`. As chaves ficam em **Settings > Variables and Secrets** do Worker.

## Testes

```bash
npm test           # busca por palavra
npm run test:e2e   # API completa, com Postgres de verdade; PNCP, IA e Telegram simulados
```

Os testes de integração **apagam a tabela de perfis**: use um banco só para teste em `DATABASE_URL`.

## Limites conhecidos

- Só consulta o PNCP, em pregão eletrônico e dispensa. Outros portais ficam de fora.
- A nota se baseia no título da licitação, não no edital.
- A busca dos trechos do edital é por palavras (BM25). O próximo passo é usar embeddings.
- Edital escaneado (foto) e arquivo .zip ainda não são lidos.
