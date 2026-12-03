// =========================================================================
// HABE · AQS e NSP — teste de ponta a ponta no navegador (demo.html)
// Abre a demonstração no Chromium (Playwright), no computador (1280 px) e
// no celular (390 px), e percorre o uso real. Falha em erro de console,
// erro de página ou rolagem horizontal no celular.
// Uso:  node testes/e2e.mjs [pasta-das-capturas] [--docs]
//   --docs  copia as capturas principais para docs/capturas/
// =========================================================================

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
const require = createRequire(process.env.PLAYWRIGHT_DIR || '/opt/node-tools/node_modules/');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const DOCS = args.includes('--docs');
const CAPTURAS = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(os.tmpdir(), 'aqs-capturas'));
fs.mkdirSync(CAPTURAS, { recursive: true });

execFileSync('node', [path.join(RAIZ, 'scripts', 'gerar-demo.mjs')], { stdio: 'inherit' });
const URL_DEMO = 'file://' + path.join(RAIZ, 'demo.html');

let ok = 0;
const falhas = [];
function confere(cond, msg) { if (cond) { ok++; } else { falhas.push(msg); console.log('  ✗ ' + msg); } }

async function rodar(nome, viewport, celular) {
  console.log('== ' + nome);
  let pagina = null;
  try { await percorrer(nome, viewport, celular, (p) => { pagina = p; }); } catch (e) {
    falhas.push(nome + ': ' + e.message.split('\n')[0]);
    console.log('  ✗ ' + e.message.split('\n')[0]);
    if (pagina) {
      await pagina.screenshot({ path: path.join(CAPTURAS, nome + '-ERRO.png') }).catch(() => {});
      console.log('  tela: ' + (await pagina.textContent('body').catch(() => '')).replace(/\s+/g, ' ').slice(0, 300));
      await pagina.context().browser().close().catch(() => {});
    }
  }
}

async function percorrer(nome, viewport, celular, registrar) {
  const navegador = await chromium.launch();
  const ctx = await navegador.newContext({ viewport, isMobile: celular, hasTouch: celular, acceptDownloads: true });
  const p = await ctx.newPage();
  registrar(p);
  const erros = [];
  p.on('console', (m) => { if (m.type() === 'error') { erros.push(m.text()); console.log('  [console] ' + m.text()); } });
  p.on('pageerror', (e) => { erros.push('pageerror: ' + e.message); console.log('  [pageerror] ' + e.message); });
  p.on('dialog', (d) => d.accept());
  const foto = (n) => p.screenshot({ path: path.join(CAPTURAS, nome + '-' + n + '.png') });
  const semRolagemLateral = async (onde) => {
    if (!celular) { return; }
    const largo = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    confere(!largo, nome + ': sem rolagem lateral em ' + onde);
  };
  const irPara = async (aba) => {
    await p.click((celular ? '.barra-baixo' : '.abas') + ' [data-aba="' + aba + '"]');
    await p.waitForTimeout(150);
  };
  const esperarToast = (texto) => p.waitForSelector('.torrada:has-text("' + texto + '")', { timeout: 8000 });

  await p.goto(URL_DEMO);
  await p.evaluate(() => sessionStorage.clear());
  await p.goto(URL_DEMO);
  await p.waitForSelector('.cartao-login');
  await foto('00-login');
  await semRolagemLateral('login');

  // ---- senha errada
  await p.fill('#loEmail', 'souza@demo.local');
  await p.fill('#loSenha', 'errada');
  await p.click('form[data-form=login] [type=submit]');
  await p.waitForSelector('#erroForm:has-text("incorretos")');
  confere(true, 'senha errada recusada');

  // ---- adjunto
  await p.click('.demo-perfis button:has-text("Ten Souza")');
  await p.waitForSelector('.saudacao');
  confere(await p.isVisible('text=Boa'), nome + ': saudação');
  confere(await p.locator('.numero').count() === 4, nome + ': 4 números do mês');
  await foto('01-inicio');
  await semRolagemLateral('início');

  // ciente no aviso
  const cientes = await p.locator('[data-acao=ciente]').count();
  await p.click('[data-acao=ciente] >> nth=0');
  await esperarToast('Ciente registrado');
  await p.waitForTimeout(200);
  confere(await p.locator('[data-acao=ciente]').count() === cientes - 1, nome + ': ciente some do Início');

  // concluir uma tarefa num toque
  const antes = await p.locator('.marcar--feito').count();
  await p.click('.tarefa:not(.tarefa--feita) .marcar:not([disabled]) >> nth=0');
  await esperarToast('Concluída');
  await p.waitForTimeout(200);
  confere(await p.locator('.marcar--feito').count() > antes, nome + ': tarefa concluída num toque');

  // detalhe: comentário, observação, anexo, abrir anexo
  await p.click('.tarefa >> nth=0');
  await p.waitForSelector('.painel');
  await p.waitForSelector('#listaArquivos .arquivo, #listaArquivos p');
  await p.fill('#novoComentario', 'Teste <b>sem negrito</b> & "aspas"');
  await p.click('[data-acao=comentar]');
  await esperarToast('Comentário enviado');
  await p.waitForSelector('.comentario:has-text("<b>sem negrito</b>")');
  confere(await p.locator('.comentario b:has-text("sem negrito")').count() === 0, nome + ': comentário escapado (sem HTML)');
  await p.fill('#observacao', 'Feito conforme o protocolo.');
  await p.click('[data-acao=salvar-obs]');
  await esperarToast('Observação salva');
  await p.setInputFiles('#arquivos', { name: 'Relatorio-teste.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%teste\n') });
  await esperarToast('anexado');
  await p.waitForSelector('.arquivo:has-text("Relatorio-teste.pdf")');
  confere(true, nome + ': arquivo anexado');
  const [download] = await Promise.all([p.waitForEvent('download'), p.click('.arquivo:has-text("Relatorio-teste.pdf") [data-acao=baixar]')]);
  confere(download.suggestedFilename() === 'Relatorio-teste.pdf', nome + ': arquivo baixado com o nome certo');
  await p.setInputFiles('#arquivos', { name: 'virus.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
  await esperarToast('tipo não aceito');
  confere(true, nome + ': .exe recusado');
  await foto('02-detalhe');
  await semRolagemLateral('detalhe');
  await p.click('[data-acao=fechar]');

  // registrar execução sob demanda
  await p.click('[data-acao=registrar] >> nth=0');
  await p.fill('#exTitulo', 'Incidente 099 — teste');
  await p.click('form[data-form=execucao] [type=submit]');
  await esperarToast('Execução registrada');
  await p.waitForSelector('.painel h2:has-text("Incidente 099")');
  confere(true, nome + ': execução registrada e aberta');
  await p.click('[data-acao=fechar]');

  // equipe e progresso
  await irPara('equipe');
  await p.waitForSelector('.pessoa');
  confere(await p.locator('.pessoa').count() >= 3, nome + ': progresso por pessoa');
  await p.click('[data-acao=filtro-situacao][data-valor=todas]');
  confere(await p.locator('.tarefa').count() > 5, nome + ': lista da equipe');
  await foto('03-equipe');
  await semRolagemLateral('equipe');
  await irPara('avisos');
  await foto('04-avisos');
  confere(await p.locator('[data-acao=novo-aviso]').count() === 0, nome + ': adjunto não publica aviso');
  confere(await p.locator('[data-aba=gerenciar]').count() === 0, nome + ': adjunto sem Gerenciar');
  await p.click('[data-acao=sair]');
  await p.waitForSelector('.cartao-login');

  // ---- chefia
  await p.click('.demo-perfis button:has-text("Maj Oliveira")');
  await p.waitForSelector('.saudacao');
  await irPara('avisos');
  await p.click('[data-acao=novo-aviso]');
  await p.fill('#avTitulo', 'Reunião do NSP na sexta');
  await p.fill('#avMensagem', 'Todos às 9h na sala da AQS.');
  await p.check('[name=urgente]');
  await p.click('form[data-form=aviso] [type=submit]');
  await esperarToast('Aviso publicado');
  await p.waitForSelector('.aviso:has-text("Reunião do NSP na sexta")');
  confere(await p.isVisible('text=Ciente: '), nome + ': chefia acompanha a ciência');

  await irPara('gerenciar');
  await p.click('[data-acao=nova-atividade]');
  await p.fill('#atTitulo', 'Auditoria de quedas');
  await p.click('[data-acao=tipo][data-valor=semanal]');
  confere(await p.isVisible('#atSemana'), nome + ': campo do dia da semana aparece');
  await p.selectOption('#atSemana', '3');
  await p.check('form[data-form=atividade] input[name=responsaveis] >> nth=1');
  await foto('05-nova-atividade');
  await p.click('form[data-form=atividade] [type=submit]');
  await esperarToast('Atividade criada');
  await p.waitForSelector('.linha-item:has-text("Auditoria de quedas")');
  confere(true, nome + ': atividade criada');

  await p.click('[data-acao=gerenciar][data-valor=pessoas]');
  await p.click('[data-acao=nova-pessoa]');
  await p.fill('#peNome', 'Ten Ramos');
  await p.fill('#peEmail', 'ramos@demo.local');
  await p.click('form[data-form=pessoa] [type=submit]');
  await p.waitForSelector('#senhaGerada');
  const senha = (await p.textContent('#senhaGerada')).trim();
  confere(/^[A-Za-z2-9]{10}$/.test(senha), nome + ': senha provisória exibida');
  await foto('06-senha-provisoria');
  await p.click('.painel [data-acao=fechar]');
  await foto('07-pessoas');
  await semRolagemLateral('pessoas');

  // excluir a si mesma é impossível (o botão nem aparece)
  await p.click('.linha-item:has-text("Maj Oliveira") [data-acao=editar-pessoa]');
  confere(await p.locator('[data-acao=excluir-pessoa]').count() === 0, nome + ': chefia não exclui a si mesma');
  await p.click('[data-acao=fechar]');
  await p.click('[data-acao=sair]');

  // ---- novo usuário: senha provisória → troca obrigatória
  await p.fill('#loEmail', 'ramos@demo.local');
  await p.fill('#loSenha', senha);
  await p.click('form[data-form=login] [type=submit]');
  await p.waitForSelector('form[data-form=trocar]');
  await p.fill('#tsNova', 'curta');
  await p.fill('#tsConf', 'curta');
  await p.click('form[data-form=trocar] [type=submit]');
  await p.waitForSelector('#erroForm:has-text("8 caracteres")');
  await p.fill('#tsNova', 'Ramos2026ok');
  await p.fill('#tsConf', 'Ramos2026ok');
  await p.click('form[data-form=trocar] [type=submit]');
  await p.waitForSelector('.saudacao:has-text("Ten Ramos")');
  confere(true, nome + ': troca de senha obrigatória');
  if (!celular) {
    await p.evaluate(() => document.documentElement.setAttribute('data-x', '1'));
  }

  confere(erros.length === 0, nome + ': sem erros de console (' + erros.join(' | ') + ')');
  await navegador.close();
}

await rodar('computador', { width: 1280, height: 860 }, false);
await rodar('celular', { width: 390, height: 844 }, true);

if (DOCS) {
  const destino = path.join(RAIZ, 'docs', 'capturas');
  fs.mkdirSync(destino, { recursive: true });
  for (const [de, para] of [['computador-01-inicio', 'inicio-computador'], ['celular-01-inicio', 'inicio-celular'],
    ['computador-03-equipe', 'equipe-computador'], ['celular-02-detalhe', 'detalhe-celular']]) {
    fs.copyFileSync(path.join(CAPTURAS, de + '.png'), path.join(destino, para + '.png'));
  }
  console.log('Capturas copiadas para docs/capturas/.');
}

console.log((falhas.length ? '✗' : '✓') + ' e2e.mjs: ' + ok + ' verificações aprovadas, ' + falhas.length + ' com falha. Capturas: ' + CAPTURAS);
process.exit(falhas.length ? 1 : 0);
