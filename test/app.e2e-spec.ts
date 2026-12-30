import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import axios from 'axios';
import { createHash } from 'node:crypto';
import request from 'supertest';

// Banco de verdade (DATABASE_URL de teste). PNCP, Telegram e IA são simulados.
process.env.TELEGRAM_BOT_TOKEN = '123:teste';
process.env.CRON_SECRET = 'segredo-do-cron';
process.env.PUBLIC_URL = 'https://api.teste';
process.env.GROQ_API_KEY = 'teste';

import { AppModule } from '../src/app.module';
import { BancoService } from '../src/banco/banco.service';
import { CacheService } from '../src/cache/cache.service';
import { configurar } from '../src/configurar';
import { AnaliseService } from '../src/licitacoes/analise.service';
import { PncpService } from '../src/licitacoes/pncp.service';

const SEGREDO = createHash('sha256').update('webhook:123:teste').digest('hex');
const futuro = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 19);

const compra = (seq: number, objetoCompra: string, extra = {}) => ({
  numeroControlePNCP: `111-1-${seq}/2026`,
  objetoCompra,
  orgaoEntidade: { cnpj: '111', razaoSocial: 'Prefeitura <Teste>' },
  unidadeOrgao: { municipioNome: 'Camaragibe', ufSigla: 'PE' },
  anoCompra: 2026,
  sequencialCompra: seq,
  valorTotalEstimado: 1000 * seq,
  dataEncerramentoProposta: futuro,
  dataPublicacaoPncp: `2026-12-${10 + seq}T08:00:00`,
  ...extra,
});

const perfil = {
  nome: 'Info & Cia',
  descricao: 'Vendemos computadores e notebooks',
  palavras: ['computador', 'notebook'],
  ufs: ['PE'],
};

describe('API', () => {
  let app: NestExpressApplication;
  let banco: BancoService;
  let compras: any[];
  let notas: (objeto: string) => number;
  let iaCaiu: boolean;
  let mensagens: { chat_id: string; text: string }[];
  let telegramErro: any;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    jest.spyOn(axios, 'get').mockImplementation(((_: string, cfg: any) =>
      Promise.resolve({
        data:
          cfg.params.codigoModalidadeContratacao === 6
            ? { data: compras, totalPaginas: 1 }
            : '',
      })) as any);
    jest.spyOn(axios, 'post').mockImplementation(((url: string, dados: any) => {
      if (url.endsWith('/getMe'))
        return Promise.resolve({ data: { result: { username: 'robo' } } });
      if (url.endsWith('/sendMessage')) {
        if (telegramErro) return Promise.reject(telegramErro);
        mensagens.push(dados);
      }
      return Promise.resolve({ data: { result: true } });
    }) as any);

    const modulo = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurar(app);
    await app.init();
    banco = app.get(BancoService);
    http = request(app.getHttpServer());

    (app.get(AnaliseService) as any).cliente = {
      chat: {
        completions: {
          create: ({ messages }: any) => {
            if (iaCaiu) return Promise.reject(new Error('429'));
            const { licitacoes } = JSON.parse(messages[1].content);
            const analises = licitacoes.map((l: any) => ({
              indice: l.indice,
              nota: notas(l.objeto),
              justificativa: 'motivo',
            }));
            return Promise.resolve({
              choices: [{ message: { content: JSON.stringify({ analises }) } }],
            });
          },
        },
      },
    };
  });

  beforeEach(async () => {
    await banco.consultar('TRUNCATE perfis CASCADE');
    (app.get(CacheService) as any).memoria.clear();
    const limites = app.get<any>(ThrottlerStorage);
    limites.storage.clear();
    limites.hitExpirations.clear();
    mensagens = [];
    telegramErro = null;
    iaCaiu = false;
    notas = () => 9;
    compras = [compra(1, 'Compra de computadores')];
  });

  afterAll(() => app.close());

  const criar = async (extra = {}) =>
    (await http.post('/perfis').send({ ...perfil, ...extra })).body;
  const conectar = (id: string, chat = 77) =>
    http
      .post('/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', SEGREDO)
      .send({
        message: { chat: { id: chat, type: 'private' }, text: `/start ${id}` },
      })
      .expect(200);
  const rodar = () =>
    http.post('/alertas/executar').set('x-cron-secret', 'segredo-do-cron');
  const esperar = async (n: number) => {
    for (let i = 0; i < 100 && mensagens.length < n; i++)
      await new Promise((ok) => setTimeout(ok, 20));
    await new Promise((ok) => setTimeout(ok, 50));
    expect(mensagens).toHaveLength(n);
  };

  it('mostra o que está ligado', () =>
    http
      .get('/')
      .expect(200, { ok: true, banco: true, ia: true, telegram: true }));

  it('busca por palavra, com link e fuso de Brasília', async () => {
    compras.push(compra(2, 'Reforma de parede'));
    const { body } = await http
      .get('/licitacoes/buscar')
      .query({ palavra: 'computador', uf: 'PE' })
      .expect(200);
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({
      nota: 9,
      prazo: `${futuro}-03:00`,
      link: 'https://pncp.gov.br/app/editais/111/2026/1',
    });
  });

  it('busca com várias palavras, estados, valor mínimo e só federais', async () => {
    const federal = {
      orgaoEntidade: { cnpj: '1', razaoSocial: 'UFPE', esferaId: 'F' },
    };
    compras = [
      compra(5, 'computador', federal),
      compra(6, 'impressora', federal),
      compra(1, 'computador barato', federal),
      compra(7, 'computador da prefeitura'),
    ];
    const { body } = await http
      .get('/licitacoes/buscar')
      .query({
        palavra: 'computador, impressora',
        uf: 'PE,SP',
        valorMin: 3000,
        soFederal: 'true',
      })
      .expect(200);
    expect(body.map((l: any) => l.objeto).sort()).toEqual([
      'computador',
      'impressora',
    ]);
  });

  it('diz quais oportunidades já foram avisadas', async () => {
    const { id } = await criar({ notaMinima: 8 });
    compras.push(compra(2, 'Compra de notebook'));
    notas = (o) => (o.includes('notebook') ? 5 : 9);
    await conectar(id);
    await esperar(2);
    const { body } = await http.get(`/perfis/${id}/oportunidades`).expect(200);
    expect(body.map((l: any) => l.avisada)).toEqual([true, false]);
  });

  it('recusa busca e perfil inválidos', async () => {
    await http.get('/licitacoes/buscar').query({ palavra: ' ' }).expect(400);
    await http
      .get('/licitacoes/buscar')
      .query({ palavra: 'pc', uf: 'XX' })
      .expect(400);
    await http
      .post('/perfis')
      .send({ ...perfil, ufs: [] })
      .expect(400);
    await http
      .post('/perfis')
      .send({ ...perfil, valorMin: 9, valorMax: 1 })
      .expect(400);
    await http.get('/perfis/abc').expect(400);
  });

  it('cria, edita e apaga o perfil sem expor o chat', async () => {
    const { id, linkTelegram } = await criar();
    expect(linkTelegram).toBe(`https://t.me/robo?start=${id}`);
    await http
      .put(`/perfis/${id}`)
      .send({ ...perfil, nome: 'Outro' })
      .expect(200);
    const { body } = await http.get(`/perfis/${id}`).expect(200);
    expect(body).toMatchObject({ nome: 'Outro', telegramConectado: false });
    expect(body).not.toHaveProperty('chatId');
    await http.delete(`/perfis/${id}`).expect(204);
    await http.get(`/perfis/${id}`).expect(404);
  });

  it('respeita a faixa de valor e deixa passar valor não informado', async () => {
    compras = [
      compra(1, 'computador barato'),
      compra(5, 'computador na faixa'),
      compra(9, 'computador caro'),
      compra(10, 'computador sigiloso', { valorTotalEstimado: 0 }),
    ];
    const { id } = await criar({ valorMin: 2000, valorMax: 6000 });
    const { body } = await http.get(`/perfis/${id}/oportunidades`).expect(200);
    expect(body.map((l: any) => l.objeto).sort()).toEqual([
      'computador na faixa',
      'computador sigiloso',
    ]);
  });

  it('conecta, manda o primeiro alerta e não repete no dia seguinte', async () => {
    const { id } = await criar();
    await conectar(id);
    await esperar(2);
    expect(mensagens[1].text).toContain('1 licitação nova para Info &amp; Cia');
    expect(mensagens[1].text).toContain('Prefeitura &lt;Teste&gt;');

    await rodar().expect(200, { perfis: 1, alertasEnviados: 0, falhas: 0 });
    compras.push(compra(2, 'Compra de notebook'));
    (app.get(CacheService) as any).memoria.clear();
    await rodar().expect(200, { perfis: 1, alertasEnviados: 1, falhas: 0 });
    expect(mensagens[2].text).toContain('notebook');
    expect(mensagens[2].text).not.toContain('computadores');
  });

  it('não envia nota baixa, mas reavalia quando o perfil muda', async () => {
    notas = () => 3;
    const { id } = await criar();
    await conectar(id);
    await esperar(2);
    expect(mensagens[1].text).toContain('não achei nada');
    notas = () => 9;
    await rodar().expect(200, { perfis: 1, alertasEnviados: 0, falhas: 0 });
    await http.put(`/perfis/${id}`).send(perfil).expect(200);
    await rodar().expect(200, { perfis: 1, alertasEnviados: 1, falhas: 0 });
  });

  it('manda 5 por vez e guarda o resto para o próximo alerta', async () => {
    compras = Array.from({ length: 7 }, (_, i) => compra(i + 1, 'computador'));
    const { id } = await criar();
    await conectar(id);
    await esperar(2);
    expect(mensagens[1].text).toContain('5 licitações novas');
    expect(mensagens[1].text.length).toBeLessThan(4096);
    await rodar().expect(200);
    expect(mensagens[2].text).toContain('2 licitações novas');
  });

  it('se a IA cair, não perde a licitação', async () => {
    iaCaiu = true;
    const { id } = await criar();
    await conectar(id);
    await esperar(2);
    await rodar().expect(200, { perfis: 1, alertasEnviados: 0, falhas: 1 });
    iaCaiu = false;
    await rodar().expect(200, { perfis: 1, alertasEnviados: 1, falhas: 0 });
  });

  it('desliga o alerta de quem bloqueou o robô', async () => {
    const { id } = await criar();
    telegramErro = {
      response: { status: 403, data: { description: 'bot was blocked' } },
    };
    await banco.consultar('UPDATE perfis SET telegram_chat_id = $1', ['77']);
    await rodar().expect(200, { perfis: 1, alertasEnviados: 0, falhas: 0 });
    expect((await http.get(`/perfis/${id}`)).body.telegramConectado).toBe(
      false,
    );
  });

  it('limita quem cria perfis sem parar', async () => {
    for (let i = 0; i < 5; i++)
      await http.post('/perfis').send(perfil).expect(201);
    await http.post('/perfis').send(perfil).expect(429);
  });

  it('/parar desliga os alertas', async () => {
    const { id } = await criar();
    await conectar(id);
    await esperar(2);
    await http
      .post('/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', SEGREDO)
      .send({ message: { chat: { id: 77, type: 'private' }, text: '/parar' } })
      .expect(200);
    await esperar(3);
    await rodar().expect(200, { perfis: 0, alertasEnviados: 0, falhas: 0 });
  });

  it('exige os segredos', async () => {
    await http.post('/alertas/executar').expect(401);
    await http.post('/alertas/executar').set('x-cron-secret', 'x').expect(401);
    await http.post('/telegram/webhook').send({}).expect(401);
  });
});
