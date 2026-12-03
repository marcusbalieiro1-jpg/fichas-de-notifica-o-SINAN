// =========================================================================
// HABE · AQS e NSP — testes do servidor (Codigo.gs) sobre o simulador
// Uso: node testes/servidor.mjs        (código de saída 0 = tudo certo)
// =========================================================================

import assert from 'node:assert/strict';
import { novoServidor, instalado } from './ambiente.mjs';

let aprovados = 0;
const falhas = [];
async function teste(nome, fn) {
  try { await fn(); aprovados++; } catch (e) { falhas.push(nome); console.log('✗ ' + nome + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 3).join('\n    ')); }
}
function erro(fn, padrao, msg) {
  assert.throws(fn, (e) => padrao.test(e.message), msg);
}

/* Instala, troca a senha da chefia e cria um adjunto com acesso. */
function cenario(agora) {
  const { s, chefia } = instalado(agora);
  let l = s.chamar('entrar', chefia.email, chefia.senha);
  s.chamar('trocarSenha', l.token, 'Chefia2026x');
  const tc = s.chamar('entrar', chefia.email, 'Chefia2026x').token;
  const dados = s.chamar('carregar', tc);
  const porNome = Object.fromEntries(dados.usuarios.map((u) => [u.nome, u]));
  const leticia = porNome['Ten Letícia'];
  const r = s.chamar('salvarUsuario', tc, { id: leticia.id, nome: 'Ten Letícia', email: 'leticia@teste.mil.br', papel: 'adjunto' });
  assert.ok(r.senha, 'ao receber e-mail, o adjunto ganha senha provisória');
  l = s.chamar('entrar', 'leticia@teste.mil.br', r.senha);
  s.chamar('trocarSenha', l.token, 'Leticia2026x');
  const ta = s.chamar('entrar', 'leticia@teste.mil.br', 'Leticia2026x').token;
  return { s, tc, ta, porNome, dados };
}

// ---------------------------------------------------------------- instalação
await teste('instalação cria abas, equipe, 16 atividades e feriados', () => {
  const { s, chefia } = instalado();
  for (const aba of ['Usuarios', 'Atividades', 'Tarefas', 'Comentarios', 'Evidencias', 'Avisos', 'Ciencias', 'Feriados', 'Registro']) {
    assert.ok(s.aba(aba), 'aba ' + aba);
  }
  assert.equal(s.aba('Usuarios').linhas.length - 1, 4);
  assert.equal(s.aba('Atividades').linhas.length - 1, 16);
  assert.equal(s.aba('Feriados').linhas.length - 1, 24);
  assert.match(chefia.senha, /^[A-Z][a-z][2-9][A-Za-z2-9]{7}$/);
  // tudo gravado como texto (datas não viram objetos Date)
  assert.ok(s.aba('Tarefas').linhas.slice(1).every((l) => l.every((v) => typeof v === 'string')));
});

await teste('menu Instalar pela planilha pede chefia e mostra a senha', () => {
  const s = novoServidor();
  s.amb.ui.respostas.push('Maj Fulano', 'fulano@teste.mil.br');
  s.interno('instalar');
  const alerta = s.amb.ui.alertas.at(-1);
  assert.match(alerta.titulo, /Instalação concluída/);
  assert.match(alerta.texto, /fulano@teste\.mil\.br/);
  // rodar de novo não apaga nada
  s.interno('instalar');
  assert.match(s.amb.ui.alertas.at(-1).titulo, /Tudo certo/);
  assert.equal(s.aba('Usuarios').linhas.length - 1, 4);
});

// ---------------------------------------------------------------- login e sessão
await teste('login: e-mail sem diferença de maiúsculas, senha errada recusada', () => {
  const { s, chefia } = instalado();
  assert.ok(s.chamar('entrar', '  CHEFIA@teste.MIL.br ', chefia.senha).token);
  erro(() => s.chamar('entrar', chefia.email, 'errada123'), /incorretos/);
  erro(() => s.chamar('entrar', 'ninguem@teste.mil.br', 'x1234567'), /incorretos/);
  erro(() => s.chamar('entrar', '', ''), /Informe/);
});

await teste('login: 5 erros bloqueiam por 15 minutos', () => {
  const { s, chefia } = instalado();
  for (let i = 0; i < 5; i++) { erro(() => s.chamar('entrar', chefia.email, 'errada' + i), /incorretos/); }
  erro(() => s.chamar('entrar', chefia.email, chefia.senha), /Muitas tentativas/);
  s.avancar(16);
  assert.ok(s.chamar('entrar', chefia.email, chefia.senha).token);
});

await teste('sessão: token falso, expiração por inatividade e saída', () => {
  const { s, tc } = cenario();
  erro(() => s.chamar('carregar', 'abc123'), /^SESSAO/);
  erro(() => s.chamar('carregar', ''), /^SESSAO/);
  s.avancar(29);
  assert.ok(s.chamar('carregar', tc));           // renova
  s.avancar(29);
  assert.ok(s.chamar('versao', tc) >= 0);         // versao não renova
  s.avancar(2);
  erro(() => s.chamar('carregar', tc), /^SESSAO/);
});

await teste('sessão: sair encerra o token', () => {
  const { s, tc } = cenario();
  s.chamar('sair', tc);
  erro(() => s.chamar('carregar', tc), /^SESSAO/);
});

await teste('troca de senha obrigatória e regras da senha', () => {
  const { s, chefia } = instalado();
  const t = s.chamar('entrar', chefia.email, chefia.senha).token;
  erro(() => s.chamar('carregar', t), /^TROCAR_SENHA/);
  erro(() => s.chamar('trocarSenha', t, 'curta1'), /8 caracteres/);
  erro(() => s.chamar('trocarSenha', t, 'semnumeros'), /letras e números/);
  s.chamar('trocarSenha', t, 'Valida2026');
  assert.ok(s.chamar('carregar', t).atividades.length);
  erro(() => s.chamar('entrar', chefia.email, chefia.senha), /incorretos/, 'a provisória deixa de valer');
});

await teste('senha guardada só como hash com sal', () => {
  const { s } = cenario();
  const cab = s.aba('Usuarios').linhas[0];
  const linha = s.aba('Usuarios').linhas.find((l) => l[cab.indexOf('email')] === 'leticia@teste.mil.br');
  assert.match(linha[cab.indexOf('senha_hash')], /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(s.aba('Usuarios').linhas).includes('Leticia2026x'));
  assert.ok(!JSON.stringify(s.aba('Registro').linhas).includes('Leticia2026x'));
});

await teste('funções internas não podem ser chamadas pela página', () => {
  const { s } = cenario();
  assert.throws(() => s.chamar('hashSenha_', 'a', 'b'), /interna/);
});

// ---------------------------------------------------------------- permissões
await teste('adjunto não gerencia atividades, usuários nem avisos', () => {
  const { s, ta, porNome } = cenario();
  erro(() => s.chamar('salvarAtividade', ta, { titulo: 'X', tipo: 'pontual', responsaveis: [porNome['Ten Letícia'].id] }), /chefia/);
  erro(() => s.chamar('salvarUsuario', ta, { nome: 'Ten Novo', papel: 'chefia' }), /chefia/);
  erro(() => s.chamar('excluirUsuario', ta, porNome['Ten Wallace'].id), /chefia/);
  erro(() => s.chamar('gerarSenhaProvisoria', ta, porNome['Ten Wallace'].id), /chefia/);
  erro(() => s.chamar('salvarAviso', ta, { titulo: 'Oi' }), /chefia/);
});

await teste('adjunto só altera tarefas das suas atividades', () => {
  const { s, ta, porNome } = cenario();
  const d = s.chamar('carregar', ta);
  const minhas = new Set(d.atividades.filter((a) => a.responsaveis.includes(porNome['Ten Letícia'].id)).map((a) => a.id));
  const minha = d.tarefas.find((t) => minhas.has(t.atividade_id));
  const alheia = d.tarefas.find((t) => !minhas.has(t.atividade_id));
  s.chamar('atualizarTarefa', ta, minha.id, { situacao: 'concluida' });
  erro(() => s.chamar('atualizarTarefa', ta, alheia.id, { situacao: 'concluida' }), /responsáveis/);
  const t = s.chamar('carregar', ta).tarefas.find((x) => x.id === minha.id);
  assert.equal(t.situacao, 'concluida');
  assert.ok(t.concluida_em && t.concluida_por === porNome['Ten Letícia'].id);
  s.chamar('atualizarTarefa', ta, minha.id, { situacao: 'pendente' });
  assert.equal(s.chamar('carregar', ta).tarefas.find((x) => x.id === minha.id).concluida_em, '');
  erro(() => s.chamar('atualizarTarefa', ta, minha.id, { situacao: 'qualquer' }), /inválida/);
});

await teste('adjunto não vê e-mails dos colegas; chefia vê', () => {
  const { s, ta, tc } = cenario();
  const doAdjunto = s.chamar('carregar', ta).usuarios;
  assert.ok(doAdjunto.filter((u) => u.nome !== 'Ten Letícia').every((u) => u.email === undefined));
  assert.ok(s.chamar('carregar', tc).usuarios.some((u) => u.email === 'leticia@teste.mil.br'));
  assert.ok(!JSON.stringify(doAdjunto).includes('senha'));
});

// ---------------------------------------------------------------- usuários
await teste('chefia inclui, altera e exclui usuários — inclusive outra chefia', () => {
  const { s, tc } = cenario();
  const nova = s.chamar('salvarUsuario', tc, { nome: 'Maj Nova', email: 'nova@teste.mil.br', papel: 'chefia' });
  assert.ok(nova.senha);
  const tn = s.chamar('entrar', 'nova@teste.mil.br', nova.senha).token;
  s.chamar('trocarSenha', tn, 'NovaChefe2026');
  // a nova chefia rebaixa a antiga e depois a exclui
  const antiga = s.chamar('carregar', tn).usuarios.find((u) => u.nome === 'Maj Teste');
  s.chamar('salvarUsuario', tn, { id: antiga.id, nome: 'Maj Teste', email: 'chefia@teste.mil.br', papel: 'adjunto' });
  s.chamar('excluirUsuario', tn, antiga.id);
  erro(() => s.chamar('carregar', tc), /^SESSAO/, 'quem foi excluído perde o acesso na hora');
  assert.ok(!s.chamar('carregar', tn).usuarios.some((u) => u.id === antiga.id));
});

await teste('trava: nunca fica sem chefia com acesso; ninguém exclui ou rebaixa a si mesmo', () => {
  const { s, tc } = cenario();
  const eu = s.chamar('carregar', tc).usuario;
  erro(() => s.chamar('excluirUsuario', tc, eu.id), /a si mesmo/);
  erro(() => s.chamar('salvarUsuario', tc, { id: eu.id, nome: eu.nome, email: eu.email, papel: 'adjunto' }), /próprio/);
  erro(() => s.chamar('salvarUsuario', tc, { id: eu.id, nome: eu.nome, email: eu.email, papel: 'chefia', ativo: false }), /próprio/);
  // segunda chefia sem acesso (sem e-mail) não conta
  const sem = s.chamar('salvarUsuario', tc, { nome: 'Cap Sem Acesso', email: '', papel: 'chefia' });
  assert.equal(sem.senha, undefined);
});

await teste('desativar e e-mail repetido', () => {
  const { s, tc, porNome } = cenario();
  erro(() => s.chamar('salvarUsuario', tc, { nome: 'Outro', email: 'leticia@teste.mil.br' }), /Já existe/);
  const l = porNome['Ten Letícia'];
  const ta = s.chamar('entrar', 'leticia@teste.mil.br', 'Leticia2026x').token;
  s.chamar('salvarUsuario', tc, { id: l.id, nome: l.nome, email: 'leticia@teste.mil.br', papel: 'adjunto', ativo: false });
  erro(() => s.chamar('carregar', ta), /^SESSAO/);
  erro(() => s.chamar('entrar', 'leticia@teste.mil.br', 'Leticia2026x'), /incorretos/);
});

await teste('trocar o e-mail invalida a senha antiga e gera provisória', () => {
  const { s, tc, porNome } = cenario();
  const l = porNome['Ten Letícia'];
  const r = s.chamar('salvarUsuario', tc, { id: l.id, nome: l.nome, email: 'leticia.nova@teste.mil.br', papel: 'adjunto' });
  assert.ok(r.senha);
  erro(() => s.chamar('entrar', 'leticia@teste.mil.br', 'Leticia2026x'), /incorretos/);
  assert.ok(s.chamar('entrar', 'leticia.nova@teste.mil.br', r.senha).trocarSenha);
});

await teste('excluir usuário tira das listas de responsáveis e mantém o nome nos comentários', () => {
  const { s, tc, ta, porNome } = cenario();
  const d = s.chamar('carregar', ta);
  const t = d.tarefas[0];
  s.chamar('comentar', ta, t.id, 'Comentário da Letícia');
  s.chamar('excluirUsuario', tc, porNome['Ten Letícia'].id);
  const depois = s.chamar('carregar', tc);
  assert.ok(depois.atividades.every((a) => !a.responsaveis.includes(porNome['Ten Letícia'].id)));
  const c = s.chamar('detalheTarefa', tc, t.id).comentarios[0];
  assert.equal(c.autor_nome, 'Ten Letícia');
});

await teste('menu da planilha: senha provisória para a linha selecionada (recuperação)', () => {
  const { s } = cenario();
  const cab = s.aba('Usuarios').linhas[0];
  const linha = s.aba('Usuarios').linhas.findIndex((l) => l[cab.indexOf('nome')] === 'Maj Teste') + 1;
  s.amb.ui.celulaAtiva = linha;
  s.interno('senhaProvisoriaDaLinha');
  const senha = /Senha provisória: (\S+)/.exec(s.amb.ui.alertas.at(-1).texto)[1];
  assert.ok(s.chamar('entrar', 'chefia@teste.mil.br', senha).trocarSenha);
});

// ---------------------------------------------------------------- atividades e recorrência
await teste('recorrência: dia 05 e 15, último dia, sexta com feriado, sem duplicar', () => {
  const { s, tc, porNome } = cenario('2026-11-10 08:00:00');
  const L = porNome['Ten Letícia'].id;
  const id = (titulo, tipo, dia) => s.chamar('salvarAtividade', tc, { titulo, tipo, dia, responsaveis: [L] });
  const prazos = (aid) => s.chamar('carregar', tc).tarefas.filter((t) => t.atividade_id === aid).map((t) => t.prazo).sort();
  assert.deepEqual(prazos(id('Dia cinco', 'mensal', 5)), ['2026-12-04'], '05/12/2026 é sábado → 04');
  assert.deepEqual(prazos(id('Dia quinze', 'mensal', 15)), ['2026-11-13'], '15/11/2026: domingo e feriado → sexta 13');
  assert.deepEqual(prazos(id('Último dia', 'mensal', 31)), ['2026-11-30']);
  assert.deepEqual(prazos(id('Toda sexta', 'semanal', 5)),
    ['2026-11-13', '2026-11-19', '2026-11-27', '2026-12-04', '2026-12-11'], '20/11 (Consciência Negra) → 19');
  const refs = s.chamar('carregar', tc).tarefas.filter((t) => t.referencia && t.referencia !== 'P')
    .map((t) => t.atividade_id + t.referencia);
  assert.equal(new Set(refs).size, refs.length, 'nenhuma tarefa duplicada');
});

await teste('recorrência: a diária pula feriado e só gera até hoje', () => {
  const { s, tc, porNome } = cenario('2026-11-02 08:00:00');
  const dia = s.chamar('salvarAtividade', tc, { titulo: 'Diária', tipo: 'diaria', responsaveis: [porNome['Ten Letícia'].id] });
  let token = tc;
  const diarias = () => s.chamar('carregar', token).tarefas.filter((t) => t.atividade_id === dia).map((t) => t.prazo);
  assert.deepEqual(diarias(), [], '02/11 é Finados');
  s.irPara('2026-11-04 08:00:00');   // dois dias depois: a sessão já expirou
  token = s.chamar('entrar', 'chefia@teste.mil.br', 'Chefia2026x').token;
  s.chamar('carregar', token); s.chamar('carregar', token);
  assert.deepEqual(diarias().sort(), ['2026-11-03', '2026-11-04']);
});

await teste('pontual cria uma tarefa e acompanha o prazo; mudar a regra remove só futuras vazias', () => {
  const { s, tc, porNome } = cenario();
  const L = porNome['Ten Letícia'].id;
  const p = s.chamar('salvarAtividade', tc, { titulo: 'Reunião única', tipo: 'pontual', prazo: '2026-12-20', responsaveis: [L] });
  let t = s.chamar('carregar', tc).tarefas.filter((x) => x.atividade_id === p);
  assert.equal(t.length, 1);
  assert.equal(t[0].prazo, '2026-12-20');
  s.chamar('salvarAtividade', tc, { id: p, titulo: 'Reunião única', tipo: 'pontual', prazo: '2026-12-22', responsaveis: [L] });
  assert.equal(s.chamar('carregar', tc).tarefas.find((x) => x.atividade_id === p).prazo, '2026-12-22');

  const sem = s.chamar('salvarAtividade', tc, { titulo: 'Semanal', tipo: 'semanal', dia: 5, responsaveis: [L] });
  const futuras = s.chamar('carregar', tc).tarefas.filter((x) => x.atividade_id === sem);
  s.chamar('comentar', tc, futuras[1].id, 'manter esta');
  s.chamar('salvarAtividade', tc, { id: sem, titulo: 'Semanal', tipo: 'semanal', dia: 3, responsaveis: [L] });
  const depois = s.chamar('carregar', tc).tarefas.filter((x) => x.atividade_id === sem);
  assert.ok(depois.some((x) => x.id === futuras[1].id), 'tarefa com comentário fica');
  assert.ok(depois.filter((x) => x.id !== futuras[1].id).every((x) => new Date(x.prazo + 'T12:00:00Z').getUTCDay() === 3));
});

await teste('validações da atividade', () => {
  const { s, tc, porNome } = cenario();
  const L = porNome['Ten Letícia'].id;
  erro(() => s.chamar('salvarAtividade', tc, { titulo: 'ab', tipo: 'pontual', responsaveis: [L] }), /título/);
  erro(() => s.chamar('salvarAtividade', tc, { titulo: 'Teste', tipo: 'xyz', responsaveis: [L] }), /tipo/);
  erro(() => s.chamar('salvarAtividade', tc, { titulo: 'Teste', tipo: 'semanal', dia: 6, responsaveis: [L] }), /semana/);
  erro(() => s.chamar('salvarAtividade', tc, { titulo: 'Teste', tipo: 'mensal', dia: 0, responsaveis: [L] }), /mês/);
  erro(() => s.chamar('salvarAtividade', tc, { titulo: 'Teste', tipo: 'pontual', responsaveis: [] }), /responsável/);
  erro(() => s.chamar('salvarAtividade', tc, { titulo: 'Teste', tipo: 'pontual', prazo: '2026-02-30', responsaveis: [L] }), /Prazo/);
});

await teste('sob demanda: registrar execução (responsável ou chefia)', () => {
  const { s, ta, tc, dados } = cenario();
  const dem = dados.atividades.find((a) => a.titulo.startsWith('Analisar incidentes'));
  const id = s.chamar('registrarExecucao', ta, dem.id, { titulo: 'Incidente 041 — queda', data: '2026-12-02', observacao: 'ok' });
  const t = s.chamar('carregar', ta).tarefas.find((x) => x.id === id);
  assert.equal(t.situacao, 'concluida');
  assert.equal(t.titulo, 'Incidente 041 — queda');
  const tw = dados.atividades.find((a) => a.titulo.startsWith('Realizar auditoria cirúrgica'));
  erro(() => s.chamar('registrarExecucao', ta, tw.id, { titulo: 'x' }), /sob demanda/);
  erro(() => s.chamar('registrarExecucao', ta, dem.id, { titulo: '' }), /Descreva/);
  assert.ok(s.chamar('registrarExecucao', tc, dem.id, { titulo: 'Pela chefia', situacao: 'pendente', data: '2026-12-10' }));
});

// ---------------------------------------------------------------- comentários, evidências, avisos
await teste('comentários: qualquer um comenta; só autor ou chefia apagam', () => {
  const { s, ta, tc, porNome } = cenario();
  const t = s.chamar('carregar', tc).tarefas[0];
  s.chamar('comentar', tc, t.id, 'Da chefia <b>negrito</b>');
  s.chamar('comentar', ta, t.id, 'Da Letícia');
  const cs = s.chamar('detalheTarefa', ta, t.id).comentarios;
  assert.equal(cs.length, 2);
  assert.equal(cs[0].autor_papel, 'chefia');
  assert.equal(cs[0].texto, 'Da chefia <b>negrito</b>', 'texto guardado como veio; a tela escapa');
  erro(() => s.chamar('excluirComentario', ta, cs[0].id), /autor ou a chefia/);
  s.chamar('excluirComentario', ta, cs[1].id);
  s.chamar('excluirComentario', tc, cs[0].id);
  assert.equal(s.chamar('detalheTarefa', ta, t.id).comentarios.length, 0);
  erro(() => s.chamar('comentar', ta, t.id, '   '), /Escreva/);
  assert.ok(porNome);
});

await teste('evidências: tipos aceitos, tamanho, só responsável envia, download só logado', () => {
  const { s, ta, tc, porNome } = cenario();
  const d = s.chamar('carregar', ta);
  const minhas = new Set(d.atividades.filter((a) => a.responsaveis.includes(porNome['Ten Letícia'].id)).map((a) => a.id));
  const minha = d.tarefas.find((t) => minhas.has(t.atividade_id));
  const alheia = d.tarefas.find((t) => !minhas.has(t.atividade_id));
  const b64 = Buffer.from('%PDF-1.4 teste').toString('base64');
  const ev = s.chamar('enviarEvidencia', ta, minha.id, { nome: '../../Relatório final.pdf', base64: b64 });
  assert.equal(ev.tipo_mime, 'application/pdf');
  assert.ok(!ev.nome.includes('/'));
  erro(() => s.chamar('enviarEvidencia', ta, alheia.id, { nome: 'a.pdf', base64: b64 }), /responsáveis/);
  erro(() => s.chamar('enviarEvidencia', ta, minha.id, { nome: 'virus.exe', base64: b64 }), /não aceito/);
  erro(() => s.chamar('enviarEvidencia', ta, minha.id, { nome: 'pagina.html', base64: b64 }), /não aceito/);
  erro(() => s.chamar('enviarEvidencia', ta, minha.id, { nome: 'vazio.pdf', base64: '' }), /vazio/);
  const grande = Buffer.alloc(10 * 1024 * 1024 + 1, 65).toString('base64');
  erro(() => s.chamar('enviarEvidencia', ta, minha.id, { nome: 'grande.pdf', base64: grande }), /10 MB/);
  const baixado = s.chamar('baixarEvidencia', tc, ev.id);
  assert.equal(Buffer.from(baixado.base64, 'base64').toString(), '%PDF-1.4 teste');
  erro(() => s.chamar('baixarEvidencia', 'falso', ev.id), /^SESSAO/);
  assert.equal(s.chamar('carregar', tc).tarefas.find((t) => t.id === minha.id).evidencias, 1);
  s.chamar('excluirEvidencia', ta, ev.id);
  assert.equal(s.chamar('detalheTarefa', ta, minha.id).evidencias.length, 0);
});

await teste('avisos: chefia publica, todos dão ciente, só a chefia vê quem deu', () => {
  const { s, ta, tc } = cenario();
  s.chamar('salvarAviso', tc, { titulo: 'Prazo da CGC: dia 05', mensagem: 'Atenção', urgente: true, prazo: '2026-12-05' });
  s.chamar('salvarAviso', tc, { titulo: 'Informativo', mensagem: '' });
  let avisos = s.chamar('carregar', ta).avisos;
  assert.equal(avisos[0].titulo, 'Prazo da CGC: dia 05', 'urgente primeiro');
  assert.equal(avisos[0].ciente_em, '');
  s.chamar('darCiencia', ta, avisos[0].id);
  s.chamar('darCiencia', ta, avisos[0].id);   // repetido não duplica
  avisos = s.chamar('carregar', ta).avisos;
  assert.ok(avisos[0].ciente_em);
  assert.equal(avisos[0].ciencias.length, 0);
  const daChefia = s.chamar('carregar', tc).avisos[0];
  assert.equal(daChefia.ciencias.length, 1);
  s.chamar('encerrarAviso', tc, daChefia.id);
  assert.equal(s.chamar('carregar', ta).avisos.length, 1);
  erro(() => s.chamar('encerrarAviso', ta, avisos[1].id), /chefia/);
});

await teste('versão muda a cada gravação (a tela recarrega sozinha)', () => {
  const { s, ta, tc } = cenario();
  const v1 = s.chamar('versao', ta);
  s.chamar('salvarAviso', tc, { titulo: 'Novo' });
  assert.ok(s.chamar('versao', ta) > v1);
});

await teste('registro guarda as ações', () => {
  const { s } = cenario();
  const acoes = s.aba('Registro').linhas.slice(1).map((l) => l[2]);
  assert.ok(acoes.includes('instalou a ferramenta') && acoes.includes('trocou a senha') && acoes.includes('entrou'));
});

await teste('doGet publica a página com proteção contra embutir', () => {
  const { s } = cenario();
  const saida = s.interno('doGet');
  assert.equal(saida.arquivo, 'Index');
  assert.equal(saida.setXFrameOptionsModeArg, 'DEFAULT');
});

console.log((falhas.length ? '✗' : '✓') + ' servidor.mjs: ' + aprovados + ' aprovados, ' + falhas.length + ' com falha');
process.exit(falhas.length ? 1 : 0);
