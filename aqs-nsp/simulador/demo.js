/* =========================================================================
   HABE · AQS e NSP — ponte da DEMONSTRAÇÃO
   Roda o mesmo Codigo.gs no navegador (sobre o simulador), com dados
   fictícios, e oferece à tela o mesmo papel do google.script.run.
   Só entra no demo.html (gerado por scripts/gerar-demo.mjs).
   ========================================================================= */

var DemoAQS = (function () {
  'use strict';

  var CHAVE = 'aqs_demo_simples_v1';
  var SENHA = 'demo1234';
  var PERFIS = [
    { chave: 'chefia', nome: 'Maj Oliveira', email: 'chefia@demo.local', papel: 'chefia' },
    { chave: 'souza', nome: 'Ten Souza', email: 'souza@demo.local', papel: 'adjunto' },
    { chave: 'costa', nome: 'Ten Costa', email: 'costa@demo.local', papel: 'adjunto' },
    { chave: 'lima', nome: 'Ten Lima', email: 'lima@demo.local', papel: 'adjunto' }
  ];

  var guardado = null;
  try { guardado = JSON.parse(sessionStorage.getItem(CHAVE) || 'null'); } catch (e) { guardado = null; }
  var amb = SimuladorAQS.criarAmbiente(guardado);
  var S = criarServidorAQS(amb.globais);
  if (!guardado) { semear(); salvar(); }

  function salvar() {
    try { sessionStorage.setItem(CHAVE, JSON.stringify(amb.estado)); } catch (e) {
      /* Sem espaço (anexos grandes): guarda sem os arquivos. */
      try {
        var leve = JSON.parse(JSON.stringify(amb.estado));
        leve.arquivos = {};
        sessionStorage.setItem(CHAVE, JSON.stringify(leve));
      } catch (e2) { /* segue só em memória */ }
    }
  }

  function chamar(nome, args) {
    return new Promise(function (ok, falha) {
      setTimeout(function () {
        if (/_$/.test(nome) || typeof S.publicas[nome] !== 'function') { return falha(new Error('Função não disponível: ' + nome)); }
        S.reiniciarMemoria();
        try {
          var r = S.publicas[nome].apply(null, args || []);
          salvar();
          ok(r === undefined ? undefined : JSON.parse(JSON.stringify(r)));
        } catch (e) {
          salvar();
          falha(new Error(e && e.message || String(e)));
        }
      }, 120);
    });
  }

  function reiniciar() {
    try { sessionStorage.removeItem(CHAVE); sessionStorage.removeItem('aqs_token'); } catch (e) { /* nada */ }
    location.reload();
  }

  /* PDF mínimo e válido, para os anexos fictícios abrirem de verdade. */
  function pdf(texto) {
    var conteudo = 'BT /F1 18 Tf 60 760 Td (' + texto.replace(/[()\\]/g, '') + ') Tj 0 -28 Td /F1 12 Tf (Documento ficticio de demonstracao - HABE AQS e NSP) Tj ET';
    var objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
      '<< /Length ' + conteudo.length + ' >>\nstream\n' + conteudo + '\nendstream',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
    ];
    var s = '%PDF-1.4\n', pos = [];
    objs.forEach(function (o, i) { pos.push(s.length); s += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var xref = s.length;
    s += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
    pos.forEach(function (p) { s += ('0000000000' + p).slice(-10) + ' 00000 n \n'; });
    s += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
    return SimuladorAQS.utf8(s).map(function (b) { return b > 127 ? b - 256 : b; });
  }

  /* ---------- dados fictícios ---------- */
  function semear() {
    var I = S.internas, U = amb.globais.Utilities;
    var semente = 7;
    function sorte() { semente = (semente * 16807) % 2147483647; return semente / 2147483647; }

    I.prepararAbas_();
    I.carregarFeriados_();
    var hoje = I.hoje_(), agora = I.agora_();
    var ids = {};
    I.tabela_('Usuarios').inserirVarios(PERFIS.map(function (p) {
      var sal = U.getUuid();
      ids[p.chave] = U.getUuid();
      return { id: ids[p.chave], nome: p.nome, email: p.email, papel: p.papel, ativo: 'sim', senha_sal: sal,
               senha_hash: I.hashSenha_(SENHA, sal), trocar_senha: 'nao', criado_em: agora, ultimo_acesso: '' };
    }));
    var S1 = ids.souza, C1 = ids.costa, L1 = ids.lima, CH = ids.chefia;
    var lista = [
      ['Verificar o SIGADAER e os retornos das notificações', 'Verificação diária do SIGADAER e dos retornos das notificações.', 'diaria', '', [S1]],
      ['Analisar as notificações recebidas e encaminhar ao responsável', 'Analisar as notificações e encaminhar ao responsável para o plano de ação.', 'demanda', '', [S1]],
      ['Notificar no NOTIVISA', 'Lançar no NOTIVISA, mensalmente, as notificações do período.', 'mensal', 31, [S1]],
      ['Salvar os retornos das notificações na pasta do setor', 'Arquivar na pasta do setor os retornos das notificações.', 'semanal', 5, [S1]],
      ['Realizar auditoria cirúrgica', 'Auditoria de cirurgia segura, uma vez por semana.', 'semanal', 5, [C1]],
      ['Realizar auditoria de identificação do paciente', 'Auditoria do protocolo de identificação, uma vez por semana.', 'semanal', 5, [C1]],
      ['Acompanhar as observações de higienização das mãos', 'Acompanhar as observações e estimular o grupo de observadores.', 'mensal', 31, [L1]],
      ['Auditar LPP, queda e SBAR dos pacientes baixados no mês', 'Auditar LPP, quedas e SBAR de todos os pacientes baixados no mês.', 'mensal', 10, [L1]],
      ['Revisar o protocolo de identificação e o protocolo de flebite', 'Incluir as alterações de pulseiras e etiquetas e revisar o protocolo de flebite.', 'pontual', 10, [L1]],
      ['Acompanhar as auditorias mensais do HEMOPA e os relatórios', 'Acompanhar as auditorias mensais do HEMOPA e os relatórios.', 'mensal', 31, [L1]],
      ['Realizar treinamentos e orientações', 'Treinamentos e orientações conforme o cronograma ou a demanda.', 'demanda', '', [S1]],
      ['Reunião com os anestesistas', 'Etapa única, não recorrente.', 'pontual', 3, [S1, L1]],
      ['Apresentação de indicadores e despacho com a chefia', 'Apresentar os indicadores no layout previsto e despachar com a chefia até o dia 15.', 'mensal', 15, [L1]],
      ['Apresentar os indicadores mensais', 'Apresentação mensal dos indicadores.', 'mensal', 31, [CH]],
      ['Encaminhar os dados mensais da CGC', 'Salvar os dados mensais na planilha da CGC até o dia 05.', 'mensal', 5, [L1]],
      ['Analisar incidentes conforme a demanda', 'Analisar os incidentes de acordo com a demanda de ocorrência.', 'demanda', '', [S1, L1]]
    ];
    var inicio = I.somarDias_(hoje, -40);
    var ats = lista.map(function (x, i) {
      var pontual = x[2] === 'pontual';
      return { id: U.getUuid(), ordem: String(i + 1), titulo: x[0], descricao: x[1], tipo: x[2],
               dia: pontual ? '' : String(x[3]), prazo: pontual ? I.antecipar_(I.somarDias_(hoje, x[3]), I.feriadosMapa_()) : '',
               responsaveis: x[4].join(','), ativa: 'sim', inicio: inicio, criado_em: agora };
    });
    I.tabela_('Atividades').inserirVarios(ats);
    ats.filter(function (a) { return a.tipo === 'pontual'; }).forEach(function (a) { I.sincronizarPontual_(a.id, a.prazo); });
    I.gerarTarefas_(I.tabela_('Atividades').todos());

    /* Histórico: a maioria do que já venceu foi feita; algumas atrasadas. */
    var tab = I.tabela_('Tarefas');
    var tarefas = tab.todos();
    var atrasadasPorPessoa = {};
    tarefas.forEach(function (t) {
      var a = ats.filter(function (x) { return x.id === t.atividade_id; })[0];
      var dono = a.responsaveis.split(',')[0];
      if (t.prazo && t.prazo < hoje) {
        var deixar = (atrasadasPorPessoa[dono] || 0) < 2 && sorte() < 0.12;
        if (deixar) { atrasadasPorPessoa[dono] = (atrasadasPorPessoa[dono] || 0) + 1; return; }
        tab.atualizar(t.id, { situacao: 'concluida', concluida_por: dono,
          concluida_em: (sorte() < 0.85 ? t.prazo : I.somarDias_(t.prazo, 1)) + ' 15:' + (10 + Math.floor(sorte() * 40)) + ':00' });
      } else if (t.prazo === hoje && sorte() < 0.35) {
        tab.atualizar(t.id, { situacao: 'andamento' });
      }
    });

    /* Execuções sob demanda já registradas. */
    function execucao(indice, dono, titulo, diasAtras) {
      var data = I.antecipar_(I.somarDias_(hoje, -diasAtras), I.feriadosMapa_());
      var id = U.getUuid();
      tab.inserir({ id: id, atividade_id: ats[indice].id, referencia: '', titulo: titulo, prazo: data, situacao: 'concluida',
                    observacao: '', concluida_em: data + ' 14:20:00', concluida_por: dono, criado_em: data + ' 14:20:00', criado_por: dono });
      return id;
    }
    var inc = execucao(15, L1, 'Incidente 037 — queda no leito', 9);
    execucao(15, S1, 'Incidente 041 — troca de pulseira de identificação', 3);
    var treino = execucao(10, S1, 'Treinamento: higiene das mãos — UTI', 12);
    execucao(1, S1, 'Notificação 112 — erro de medicação (encaminhada à Clínica Médica)', 5);

    /* Anexos (PDFs fictícios) e comentários. */
    var pasta = I.pastaEvidencias_();
    function anexo(tarefaId, nome, dono, texto) {
      var bytes = pdf(texto);
      var f = pasta.createFile(U.newBlob(bytes, 'application/pdf', nome));
      I.tabela_('Evidencias').inserir({ id: U.getUuid(), tarefa_id: tarefaId, nome: nome, tipo_mime: 'application/pdf',
        tamanho: String(bytes.length), arquivo_id: f.getId(), enviado_por: dono, enviado_em: agora });
    }
    anexo(inc, 'Analise-incidente-037-queda.pdf', L1, 'Analise do incidente 037');
    anexo(treino, 'Lista-de-presenca-UTI.pdf', S1, 'Lista de presenca - treinamento UTI');
    var cirurgica = tab.todos().filter(function (t) { return t.atividade_id === ats[4].id && t.situacao === 'concluida'; }).pop();
    if (cirurgica) { anexo(cirurgica.id, 'Checklist-cirurgia-segura.pdf', C1, 'Checklist de cirurgia segura'); }

    function comentario(tarefaId, autorChave, texto) {
      var p = PERFIS.filter(function (x) { return x.chave === autorChave; })[0];
      I.tabela_('Comentarios').inserir({ id: U.getUuid(), tarefa_id: tarefaId, autor_id: ids[autorChave], autor_nome: p.nome,
        autor_papel: p.papel, texto: texto, criado_em: agora });
    }
    comentario(inc, 'chefia', 'Ótima análise, Ten Lima. Encaminhe o plano de ação à Clínica Médica.');
    comentario(inc, 'lima', 'Encaminhado hoje pela manhã.');
    var aberta = tab.todos().filter(function (t) { return t.situacao !== 'concluida' && t.prazo && t.prazo < hoje; })[0];
    if (aberta) { comentario(aberta.id, 'chefia', 'Esta tarefa está atrasada. Consegue concluir até amanhã?'); }

    /* Avisos da chefia. */
    var avisoUrgente = U.getUuid();
    I.tabela_('Avisos').inserirVarios([
      { id: avisoUrgente, titulo: 'Prazo da CGC: dados até o dia 05', mensagem: 'Os dados mensais da CGC devem estar salvos na planilha até o dia 05. Quem depender de outros setores, solicite com antecedência.',
        urgente: 'sim', prazo: '', criado_por: CH, criado_em: agora, ativo: 'sim' },
      { id: U.getUuid(), titulo: 'Bem-vindos à nova ferramenta', mensagem: 'Registrem aqui as tarefas do NSP, anexem as evidências na própria tarefa e usem os comentários para dúvidas.',
        urgente: 'nao', prazo: '', criado_por: CH, criado_em: agora, ativo: 'sim' }
    ]);
    I.tabela_('Ciencias').inserir({ aviso_id: avisoUrgente, usuario_id: L1, em: agora });
    amb.globais.PropertiesService.getScriptProperties().setProperty('geracao', hoje);
  }

  return { chamar: chamar, perfis: function () { return PERFIS.slice(); }, senha: SENHA, reiniciar: reiniciar };
})();
