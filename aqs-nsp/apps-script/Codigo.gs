/* =========================================================================
   HABE · AQS e NSP — Ferramenta de Gestão de Atividades
   Servidor (Google Apps Script), ligado a uma Planilha Google da AQS.

   Onde ficam as coisas:
     • dados ............ nas abas desta planilha (Usuarios, Atividades,
                          Tarefas, Comentarios, Evidencias, Avisos, Ciencias,
                          Feriados, Registro) — legíveis e corrigíveis à mão;
     • arquivos ......... numa pasta PRIVADA do Drive desta conta;
     • tela ............. Index.html, publicada como "App da Web".

   Segurança: o app é publicado como "Executar como: eu" e "Quem pode
   acessar: qualquer pessoa", mas NENHUM dado sai sem login próprio
   (e-mail + senha). Toda função pública abaixo confere a sessão e o papel
   (chefia ou adjunto) antes de ler ou gravar. Senhas ficam só como hash com
   sal; arquivos só são entregues a quem está logado, nunca por link público.

   Funções terminadas em "_" são internas: o Apps Script não as deixa ser
   chamadas pela página (google.script.run).
   Passo a passo de instalação: COMO-INSTALAR.md.
   ========================================================================= */

var FUSO = 'America/Belem';
var NOME_SISTEMA = 'HABE · AQS e NSP';

var MINUTOS_SESSAO = 30;          /* sem uso por 30 min, a sessão expira */
var TENTATIVAS_LOGIN = 5;         /* erros seguidos antes do bloqueio… */
var MINUTOS_BLOQUEIO = 15;        /* …que dura 15 min */
var VOLTAS_HASH = 500;            /* repetições do SHA-256 na senha */
var LIMITE_ARQUIVO_MB = 10;
var DIAS_PARA_TRAS = 45;          /* quanto as tarefas recorrentes recuperam */
var DIAS_PARA_FRENTE = 31;        /* e quanto antecipam */

var ABAS = {
  Usuarios: ['id', 'nome', 'email', 'papel', 'ativo', 'senha_hash', 'senha_sal', 'trocar_senha',
             'criado_em', 'ultimo_acesso'],
  Atividades: ['id', 'ordem', 'titulo', 'descricao', 'tipo', 'dia', 'prazo', 'responsaveis', 'ativa',
               'inicio', 'criado_em'],
  Tarefas: ['id', 'atividade_id', 'referencia', 'titulo', 'prazo', 'situacao', 'observacao',
            'concluida_em', 'concluida_por', 'criado_em', 'criado_por'],
  Comentarios: ['id', 'tarefa_id', 'autor_id', 'autor_nome', 'autor_papel', 'texto', 'criado_em'],
  Evidencias: ['id', 'tarefa_id', 'nome', 'tipo_mime', 'tamanho', 'arquivo_id', 'enviado_por', 'enviado_em'],
  Avisos: ['id', 'titulo', 'mensagem', 'urgente', 'prazo', 'criado_por', 'criado_em', 'ativo'],
  Ciencias: ['aviso_id', 'usuario_id', 'em'],
  Feriados: ['data', 'descricao'],
  Registro: ['quando', 'usuario', 'acao', 'detalhe']
};

var TIPOS = ['diaria', 'semanal', 'mensal', 'pontual', 'demanda'];
var SITUACOES = ['pendente', 'andamento', 'concluida'];

/* Só estes tipos de arquivo são aceitos como evidência. O tipo é decidido
   pela extensão — nunca pelo que o navegador informa. */
var TIPOS_ARQUIVO = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  txt: 'text/plain', csv: 'text/csv'
};

/* =========================================================================
   PÁGINA E MENU DA PLANILHA
   ========================================================================= */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(NOME_SISTEMA + ' — Gestão de Atividades')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    /* DEFAULT impede que outro site embuta o app (contra "clique falso"). */
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('AQS-NSP')
    .addItem('Instalar / conferir as abas', 'instalar')
    .addItem('Definir senha provisória (usuário da linha selecionada)', 'senhaProvisoriaDaLinha')
    .addSeparator()
    .addItem('Como abrir o app', 'mostrarEnderecoDoApp')
    .addToUi();
}

/* Primeira instalação (e conferência depois): cria as abas que faltarem,
   a pasta privada dos arquivos, os feriados e — se a planilha estiver vazia
   — as 16 atividades atuais e a equipe, pedindo os dados da chefia. */
function instalar() {
  var ui = SpreadsheetApp.getUi();
  prepararAbas_();
  pastaEvidencias_();
  carregarFeriados_();

  if (tabela_('Usuarios').todos().length) {
    ui.alert('Tudo certo', 'As abas foram conferidas. Nenhum dado foi apagado.', ui.ButtonSet.OK);
    return;
  }

  var nome = ui.prompt('Instalação — chefia (1 de 2)',
    'Posto e nome de guerra da chefia (ex.: Maj Fulano):', ui.ButtonSet.OK_CANCEL);
  if (nome.getSelectedButton() !== ui.Button.OK || !nome.getResponseText().trim()) { return; }
  var email = ui.prompt('Instalação — chefia (2 de 2)',
    'E-mail da chefia (será o login dela):', ui.ButtonSet.OK_CANCEL);
  if (email.getSelectedButton() !== ui.Button.OK) { return; }

  var r = carregarDadosIniciais_(nome.getResponseText(), email.getResponseText());
  ui.alert('Instalação concluída',
    'Login da chefia: ' + r.email + '\nSenha provisória: ' + r.senha + '\n\n' +
    'Anote e entregue pessoalmente; a troca será pedida no primeiro acesso.\n' +
    'Agora publique o app: Implantar → Nova implantação → App da Web ' +
    '(Executar como: eu; Quem pode acessar: qualquer pessoa).', ui.ButtonSet.OK);
}

/* Recuperação de acesso pelo dono da planilha: selecione qualquer célula na
   linha do usuário (aba Usuarios) e use o menu. Funciona mesmo que todas as
   chefias tenham esquecido a senha — é a chave reserva da AQS. */
function senhaProvisoriaDaLinha() {
  var ui = SpreadsheetApp.getUi();
  var aba = SpreadsheetApp.getActiveSheet();
  if (aba.getName() !== 'Usuarios' || aba.getActiveCell().getRow() < 2) {
    ui.alert('Selecione, na aba Usuarios, uma célula da linha do usuário.');
    return;
  }
  var linha = aba.getActiveCell().getRow();
  var u = tabela_('Usuarios').todos().filter(function (x) { return x._linha === linha; })[0];
  if (!u) { ui.alert('Linha vazia.'); return; }
  if (!u.email) { ui.alert('Preencha antes o e-mail desse usuário (coluna email).'); return; }
  var senha = definirSenhaProvisoria_(u, null);
  ui.alert('Senha provisória',
    u.nome + ' (' + u.email + ')\nSenha provisória: ' + senha + '\n\n' +
    'O usuário foi reativado e deverá trocar a senha no primeiro acesso.', ui.ButtonSet.OK);
}

function mostrarEnderecoDoApp() {
  var url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) { url = ''; }
  SpreadsheetApp.getUi().alert('Endereço do app',
    url ? url + '\n\nEnvie este link à equipe (funciona no computador e no celular).'
        : 'O app ainda não foi publicado. No editor do Apps Script: Implantar → Nova implantação → ' +
          'App da Web (Executar como: eu; Quem pode acessar: qualquer pessoa).',
    SpreadsheetApp.getUi().ButtonSet.OK);
}

/* =========================================================================
   SESSÃO
   ========================================================================= */

function entrar(email, senha) {
  email = normalizarEmail_(email);
  senha = String(senha || '');
  if (!email || !senha) { throw erro_('Informe o e-mail e a senha.'); }

  var cache = CacheService.getScriptCache();
  var chaveTentativas = 'tentativas_' + email;
  var tentativas = Number(cache.get(chaveTentativas) || 0);
  if (tentativas >= TENTATIVAS_LOGIN) {
    throw erro_('Muitas tentativas erradas. Aguarde ' + MINUTOS_BLOQUEIO + ' minutos e tente de novo.');
  }

  var u = tabela_('Usuarios').todos().filter(function (x) { return x.email === email; })[0];
  var ok = u && u.senha_hash && sim_(u.ativo) && hashSenha_(senha, u.senha_sal) === u.senha_hash;
  if (!ok) {
    cache.put(chaveTentativas, String(tentativas + 1), MINUTOS_BLOQUEIO * 60);
    registrar_(email, 'login recusado', '');
    throw erro_('E-mail ou senha incorretos.');
  }
  cache.remove(chaveTentativas);

  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  cache.put('sessao_' + token, u.id, MINUTOS_SESSAO * 60);
  comTrava_(function () {
    tabela_('Usuarios').atualizar(u.id, { ultimo_acesso: agora_() });
  });
  registrar_(u.nome, 'entrou', '');
  return { token: token, trocarSenha: sim_(u.trocar_senha), usuario: publicoUsuario_(u, u) };
}

function sair(token) {
  if (token) { CacheService.getScriptCache().remove('sessao_' + String(token)); }
  return true;
}

function trocarSenha(token, nova) {
  var eu = sessao_(token, { permitirTrocaPendente: true });
  nova = String(nova || '');
  var problema = problemaSenha_(nova);
  if (problema) { throw erro_(problema); }
  comTrava_(function () {
    var sal = Utilities.getUuid();
    tabela_('Usuarios').atualizar(eu.id, { senha_sal: sal, senha_hash: hashSenha_(nova, sal), trocar_senha: 'nao' });
  });
  registrar_(eu.nome, 'trocou a senha', '');
  return true;
}

/* =========================================================================
   LEITURA — tudo o que a tela precisa, numa chamada só
   ========================================================================= */

function carregar(token) {
  var eu = sessao_(token);
  gerarTarefasSeNecessario_();

  var hoje = hoje_();
  var chefia = eu.papel === 'chefia';
  var usuarios = tabela_('Usuarios').todos();
  var atividades = tabela_('Atividades').todos();
  var idsUsuarios = {};
  usuarios.forEach(function (u) { idsUsuarios[u.id] = true; });

  /* Tarefas do mês anterior em diante, mais as que seguem em aberto. */
  var limite = primeiroDiaDoMesAnterior_(hoje);
  var contagemComentarios = contarPor_(tabela_('Comentarios').todos(), 'tarefa_id');
  var contagemEvidencias = contarPor_(tabela_('Evidencias').todos(), 'tarefa_id');
  var tarefas = tabela_('Tarefas').todos().filter(function (t) {
    return t.situacao !== 'concluida' || dataRef_(t) >= limite || String(t.concluida_em).slice(0, 10) >= limite;
  }).map(function (t) {
    return {
      id: t.id, atividade_id: t.atividade_id, referencia: t.referencia, titulo: t.titulo,
      prazo: t.prazo, situacao: t.situacao, observacao: t.observacao,
      concluida_em: t.concluida_em, concluida_por: t.concluida_por, criado_em: t.criado_em,
      data_ref: dataRef_(t),
      comentarios: contagemComentarios[t.id] || 0,
      evidencias: contagemEvidencias[t.id] || 0
    };
  });

  var ciencias = tabela_('Ciencias').todos();
  var avisos = tabela_('Avisos').todos().filter(function (a) { return sim_(a.ativo); })
    .map(function (a) {
      var deste = ciencias.filter(function (c) { return c.aviso_id === a.id; });
      return {
        id: a.id, titulo: a.titulo, mensagem: a.mensagem, urgente: sim_(a.urgente), prazo: a.prazo,
        criado_por: a.criado_por, criado_em: a.criado_em,
        ciente_em: (deste.filter(function (c) { return c.usuario_id === eu.id; })[0] || {}).em || '',
        /* Quem já deu ciente: só a chefia acompanha. */
        ciencias: chefia ? deste.map(function (c) { return { usuario_id: c.usuario_id, em: c.em }; }) : []
      };
    }).sort(function (a, b) {
      return (b.urgente - a.urgente) || (a.criado_em < b.criado_em ? 1 : -1);
    });

  return {
    hoje: hoje,
    versao: versaoAtual_(),
    usuario: publicoUsuario_(eu, eu),
    usuarios: usuarios.map(function (u) { return publicoUsuario_(u, eu); }),
    atividades: atividades.map(function (a) {
      return {
        id: a.id, ordem: Number(a.ordem) || 0, titulo: a.titulo, descricao: a.descricao, tipo: a.tipo,
        dia: a.dia === '' ? '' : Number(a.dia), prazo: a.prazo, ativa: sim_(a.ativa), inicio: a.inicio,
        responsaveis: listaIds_(a.responsaveis).filter(function (id) { return idsUsuarios[id]; })
      };
    }).sort(function (a, b) { return a.ordem - b.ordem; }),
    tarefas: tarefas,
    avisos: avisos
  };
}

/* Consulta leve, feita a cada 30 s pela tela: só o número da versão dos
   dados. Quando muda, a tela recarrega. Não renova a sessão — assim a aba
   esquecida aberta não fica logada para sempre. */
function versao(token) {
  sessao_(token, { renovar: false });
  return versaoAtual_();
}

function detalheTarefa(token, tarefaId) {
  sessao_(token);
  var t = acharTarefa_(tarefaId);
  return {
    comentarios: tabela_('Comentarios').todos()
      .filter(function (c) { return c.tarefa_id === t.id; })
      .map(function (c) {
        return { id: c.id, autor_id: c.autor_id, autor_nome: c.autor_nome, autor_papel: c.autor_papel,
                 texto: c.texto, criado_em: c.criado_em };
      }),
    evidencias: tabela_('Evidencias').todos()
      .filter(function (e) { return e.tarefa_id === t.id; })
      .map(function (e) {
        return { id: e.id, nome: e.nome, tipo_mime: e.tipo_mime, tamanho: Number(e.tamanho) || 0,
                 enviado_por: e.enviado_por, enviado_em: e.enviado_em };
      })
  };
}

/* =========================================================================
   TAREFAS, COMENTÁRIOS E EVIDÊNCIAS
   ========================================================================= */

function atualizarTarefa(token, tarefaId, campos) {
  var eu = sessao_(token);
  campos = campos || {};
  return comTrava_(function () {
    var t = acharTarefa_(tarefaId);
    exigirResponsavel_(eu, t.atividade_id);
    var mudar = {};
    if (campos.situacao !== undefined) {
      if (SITUACOES.indexOf(campos.situacao) < 0) { throw erro_('Situação inválida.'); }
      mudar.situacao = campos.situacao;
      if (campos.situacao === 'concluida' && t.situacao !== 'concluida') {
        mudar.concluida_em = agora_();
        mudar.concluida_por = eu.id;
      } else if (campos.situacao !== 'concluida') {
        mudar.concluida_em = '';
        mudar.concluida_por = '';
      }
    }
    if (campos.observacao !== undefined) { mudar.observacao = limitar_(campos.observacao, 5000); }
    tabela_('Tarefas').atualizar(t.id, mudar);
    registrar_(eu.nome, 'atualizou tarefa', tituloTarefa_(t) + (mudar.situacao ? ' → ' + mudar.situacao : ''));
    mudouAlgo_();
    return true;
  });
}

/* Atividades "sob demanda": cada execução vira uma tarefa já concluída
   (ou a fazer, com prazo), com um título próprio — ex.: "Incidente 041". */
function registrarExecucao(token, atividadeId, dados) {
  var eu = sessao_(token);
  dados = dados || {};
  return comTrava_(function () {
    var a = acharAtividade_(atividadeId);
    if (a.tipo !== 'demanda') { throw erro_('Só atividades sob demanda recebem execuções avulsas.'); }
    exigirResponsavel_(eu, a.id);
    var titulo = limitar_(dados.titulo, 200);
    if (!titulo) { throw erro_('Descreva a execução (ex.: "Incidente 041 — queda").'); }
    var data = dataValida_(dados.data) ? dados.data : hoje_();
    var concluida = dados.situacao !== 'pendente';
    var t = {
      id: novoId_(), atividade_id: a.id, referencia: '', titulo: titulo, prazo: data,
      situacao: concluida ? 'concluida' : 'pendente', observacao: limitar_(dados.observacao, 5000),
      concluida_em: concluida ? agora_() : '', concluida_por: concluida ? eu.id : '',
      criado_em: agora_(), criado_por: eu.id
    };
    tabela_('Tarefas').inserir(t);
    registrar_(eu.nome, 'registrou execução', a.titulo + ' — ' + titulo);
    mudouAlgo_();
    return t.id;
  });
}

function comentar(token, tarefaId, texto) {
  var eu = sessao_(token);
  texto = limitar_(texto, 2000);
  if (!texto) { throw erro_('Escreva o comentário.'); }
  return comTrava_(function () {
    var t = acharTarefa_(tarefaId);
    tabela_('Comentarios').inserir({
      id: novoId_(), tarefa_id: t.id, autor_id: eu.id, autor_nome: eu.nome, autor_papel: eu.papel,
      texto: texto, criado_em: agora_()
    });
    registrar_(eu.nome, 'comentou', tituloTarefa_(t));
    mudouAlgo_();
    return true;
  });
}

function excluirComentario(token, comentarioId) {
  var eu = sessao_(token);
  return comTrava_(function () {
    var c = tabela_('Comentarios').buscar(comentarioId);
    if (!c) { throw erro_('Comentário não encontrado.'); }
    if (c.autor_id !== eu.id && eu.papel !== 'chefia') { throw erro_('Só o autor ou a chefia apagam este comentário.'); }
    tabela_('Comentarios').excluir(c.id);
    registrar_(eu.nome, 'apagou comentário', limitar_(c.texto, 80));
    mudouAlgo_();
    return true;
  });
}

function enviarEvidencia(token, tarefaId, arquivo) {
  var eu = sessao_(token);
  arquivo = arquivo || {};
  var nome = nomeSeguro_(arquivo.nome);
  var extensao = (nome.split('.').pop() || '').toLowerCase();
  var tipo = TIPOS_ARQUIVO[extensao];
  if (!tipo) {
    throw erro_('Tipo de arquivo não aceito. Envie PDF, Word, Excel, PowerPoint, OpenDocument, JPG, PNG, TXT ou CSV.');
  }
  var bytes;
  try { bytes = Utilities.base64Decode(String(arquivo.base64 || '')); } catch (e) { throw erro_('Arquivo corrompido.'); }
  if (!bytes.length) { throw erro_('O arquivo está vazio.'); }
  if (bytes.length > LIMITE_ARQUIVO_MB * 1024 * 1024) {
    throw erro_('O arquivo passa de ' + LIMITE_ARQUIVO_MB + ' MB.');
  }
  return comTrava_(function () {
    var t = acharTarefa_(tarefaId);
    exigirResponsavel_(eu, t.atividade_id);
    var salvo = pastaEvidencias_().createFile(Utilities.newBlob(bytes, tipo, nome));
    var ev = {
      id: novoId_(), tarefa_id: t.id, nome: nome, tipo_mime: tipo, tamanho: String(bytes.length),
      arquivo_id: salvo.getId(), enviado_por: eu.id, enviado_em: agora_()
    };
    tabela_('Evidencias').inserir(ev);
    registrar_(eu.nome, 'anexou evidência', tituloTarefa_(t) + ' — ' + nome);
    mudouAlgo_();
    return { id: ev.id, nome: nome, tipo_mime: tipo, tamanho: bytes.length, enviado_por: eu.id, enviado_em: ev.enviado_em };
  });
}

/* O arquivo só sai pelo app, para quem está logado — a pasta do Drive não
   é compartilhada com ninguém. */
function baixarEvidencia(token, evidenciaId) {
  var eu = sessao_(token);
  var ev = tabela_('Evidencias').buscar(evidenciaId);
  if (!ev) { throw erro_('Arquivo não encontrado.'); }
  var blob = DriveApp.getFileById(ev.arquivo_id).getBlob();
  registrar_(eu.nome, 'abriu evidência', ev.nome);
  return { nome: ev.nome, tipo_mime: ev.tipo_mime, base64: Utilities.base64Encode(blob.getBytes()) };
}

function excluirEvidencia(token, evidenciaId) {
  var eu = sessao_(token);
  return comTrava_(function () {
    var ev = tabela_('Evidencias').buscar(evidenciaId);
    if (!ev) { throw erro_('Arquivo não encontrado.'); }
    if (ev.enviado_por !== eu.id && eu.papel !== 'chefia') { throw erro_('Só quem enviou ou a chefia excluem este arquivo.'); }
    try { DriveApp.getFileById(ev.arquivo_id).setTrashed(true); } catch (e) { /* já não existia */ }
    tabela_('Evidencias').excluir(ev.id);
    registrar_(eu.nome, 'excluiu evidência', ev.nome);
    mudouAlgo_();
    return true;
  });
}

/* =========================================================================
   AVISOS
   ========================================================================= */

function darCiencia(token, avisoId) {
  var eu = sessao_(token);
  return comTrava_(function () {
    var a = tabela_('Avisos').buscar(avisoId);
    if (!a || !sim_(a.ativo)) { throw erro_('Aviso não encontrado.'); }
    var ja = tabela_('Ciencias').todos().some(function (c) { return c.aviso_id === a.id && c.usuario_id === eu.id; });
    if (!ja) {
      tabela_('Ciencias').inserir({ aviso_id: a.id, usuario_id: eu.id, em: agora_() });
      registrar_(eu.nome, 'deu ciente', a.titulo);
      mudouAlgo_();
    }
    return true;
  });
}

function salvarAviso(token, dados) {
  var eu = exigirChefia_(sessao_(token));
  dados = dados || {};
  var titulo = limitar_(dados.titulo, 150);
  if (!titulo) { throw erro_('Dê um título ao aviso.'); }
  if (dados.prazo && !dataValida_(dados.prazo)) { throw erro_('Prazo inválido.'); }
  return comTrava_(function () {
    var campos = {
      titulo: titulo, mensagem: limitar_(dados.mensagem, 3000),
      urgente: dados.urgente ? 'sim' : 'nao', prazo: dados.prazo || ''
    };
    if (dados.id) {
      if (!tabela_('Avisos').buscar(dados.id)) { throw erro_('Aviso não encontrado.'); }
      tabela_('Avisos').atualizar(dados.id, campos);
    } else {
      campos.id = novoId_();
      campos.criado_por = eu.id;
      campos.criado_em = agora_();
      campos.ativo = 'sim';
      tabela_('Avisos').inserir(campos);
    }
    registrar_(eu.nome, dados.id ? 'editou aviso' : 'publicou aviso', titulo);
    mudouAlgo_();
    return true;
  });
}

/* Encerrar um aviso o tira da tela de todos; a linha fica na planilha. */
function encerrarAviso(token, avisoId) {
  var eu = exigirChefia_(sessao_(token));
  return comTrava_(function () {
    var a = tabela_('Avisos').buscar(avisoId);
    if (!a) { throw erro_('Aviso não encontrado.'); }
    tabela_('Avisos').atualizar(a.id, { ativo: 'nao' });
    registrar_(eu.nome, 'encerrou aviso', a.titulo);
    mudouAlgo_();
    return true;
  });
}

/* =========================================================================
   GERENCIAR — ATIVIDADES (só chefia)
   ========================================================================= */

function salvarAtividade(token, dados) {
  var eu = exigirChefia_(sessao_(token));
  dados = dados || {};
  var titulo = limitar_(dados.titulo, 200);
  if (titulo.length < 3) { throw erro_('Dê um título à atividade (mínimo 3 letras).'); }
  if (TIPOS.indexOf(dados.tipo) < 0) { throw erro_('Escolha o tipo da atividade.'); }
  var dia = '';
  if (dados.tipo === 'semanal') {
    dia = Number(dados.dia);
    if (!(dia >= 1 && dia <= 5)) { throw erro_('Escolha o dia da semana (segunda a sexta).'); }
  } else if (dados.tipo === 'mensal') {
    dia = Number(dados.dia);
    if (!(dia >= 1 && dia <= 31)) { throw erro_('Escolha o dia do mês (1 a 31).'); }
  }
  var prazo = dados.tipo === 'pontual' ? String(dados.prazo || '') : '';
  if (prazo && !dataValida_(prazo)) { throw erro_('Prazo inválido.'); }

  return comTrava_(function () {
    var usuarios = tabela_('Usuarios').todos();
    var responsaveis = (dados.responsaveis || []).filter(function (id) {
      return usuarios.some(function (u) { return u.id === id; });
    });
    if (!responsaveis.length) { throw erro_('Escolha ao menos um responsável.'); }

    var campos = {
      titulo: titulo, descricao: limitar_(dados.descricao, 3000), tipo: dados.tipo,
      dia: String(dia), prazo: prazo, responsaveis: responsaveis.join(','),
      ativa: dados.ativa === false ? 'nao' : 'sim'
    };
    var tab = tabela_('Atividades');
    var id = dados.id;
    var anterior = id ? tab.buscar(id) : null;
    if (id && !anterior) { throw erro_('Atividade não encontrada.'); }

    if (anterior) {
      tab.atualizar(id, campos);
      var mudouRegra = anterior.tipo !== campos.tipo || String(anterior.dia) !== campos.dia || campos.ativa === 'nao';
      if (mudouRegra) { removerTarefasFuturasVazias_(id); }
    } else {
      id = novoId_();
      campos.id = id;
      campos.ordem = String(tab.todos().reduce(function (m, a) { return Math.max(m, Number(a.ordem) || 0); }, 0) + 1);
      campos.inicio = hoje_();
      campos.criado_em = agora_();
      tab.inserir(campos);
    }
    if (campos.tipo === 'pontual') { sincronizarPontual_(id, prazo); }
    if (campos.ativa === 'sim') { gerarTarefas_([tab.buscar(id)]); }
    registrar_(eu.nome, anterior ? 'editou atividade' : 'criou atividade', titulo);
    mudouAlgo_();
    return id;
  });
}

/* =========================================================================
   GERENCIAR — USUÁRIOS (só chefia; inclui outras chefias)
   ========================================================================= */

function salvarUsuario(token, dados) {
  var eu = exigirChefia_(sessao_(token));
  dados = dados || {};
  var nome = limitar_(dados.nome, 80);
  if (!nome) { throw erro_('Informe o posto e o nome de guerra.'); }
  var email = normalizarEmail_(dados.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { throw erro_('E-mail inválido.'); }
  var papel = dados.papel === 'chefia' ? 'chefia' : 'adjunto';
  var ativo = dados.ativo === false ? 'nao' : 'sim';

  return comTrava_(function () {
    var tab = tabela_('Usuarios');
    var todos = tab.todos();
    if (email && todos.some(function (u) { return u.email === email && u.id !== dados.id; })) {
      throw erro_('Já existe um usuário com este e-mail.');
    }
    var campos = { nome: nome, email: email, papel: papel, ativo: ativo };
    var resposta = {};
    if (dados.id) {
      var anterior = tab.buscar(dados.id);
      if (!anterior) { throw erro_('Usuário não encontrado.'); }
      if (anterior.id === eu.id && (papel !== 'chefia' || ativo !== 'sim' || anterior.email !== email)) {
        throw erro_('Você não pode mudar o seu próprio papel, e-mail ou situação. Peça a outra chefia.');
      }
      /* E-mail novo = login novo: a senha antiga deixa de valer e uma
         provisória é gerada logo abaixo. */
      if (anterior.email !== email) { campos.senha_hash = ''; campos.senha_sal = ''; }
      exigirChefiaRestante_(todos, anterior.id, Object.assign({}, anterior, campos));
      tab.atualizar(anterior.id, campos);
      resposta.id = anterior.id;
    } else {
      campos.id = novoId_();
      campos.criado_em = agora_();
      campos.trocar_senha = 'sim';
      tab.inserir(campos);
      resposta.id = campos.id;
    }
    /* Novo usuário com e-mail já recebe uma senha provisória. */
    var u = tab.buscar(resposta.id);
    if (u.email && !u.senha_hash && sim_(u.ativo)) { resposta.senha = definirSenhaProvisoria_(u, eu); }
    registrar_(eu.nome, dados.id ? 'editou usuário' : 'incluiu usuário', nome + ' (' + papel + ')');
    mudouAlgo_();
    return resposta;
  });
}

function gerarSenhaProvisoria(token, usuarioId) {
  var eu = exigirChefia_(sessao_(token));
  return comTrava_(function () {
    var u = tabela_('Usuarios').buscar(usuarioId);
    if (!u) { throw erro_('Usuário não encontrado.'); }
    if (!u.email) { throw erro_('Cadastre o e-mail do usuário antes de gerar a senha.'); }
    var senha = definirSenhaProvisoria_(u, eu);
    mudouAlgo_();
    return senha;
  });
}

function excluirUsuario(token, usuarioId) {
  var eu = exigirChefia_(sessao_(token));
  return comTrava_(function () {
    var tab = tabela_('Usuarios');
    var u = tab.buscar(usuarioId);
    if (!u) { throw erro_('Usuário não encontrado.'); }
    if (u.id === eu.id) { throw erro_('Você não pode excluir a si mesmo. Peça a outra chefia.'); }
    exigirChefiaRestante_(tab.todos(), u.id, null);
    tab.excluir(u.id);
    /* Tira o excluído das listas de responsáveis. Comentários guardam o nome. */
    var ats = tabela_('Atividades');
    ats.todos().forEach(function (a) {
      var ids = listaIds_(a.responsaveis);
      if (ids.indexOf(u.id) >= 0) {
        ats.atualizar(a.id, { responsaveis: ids.filter(function (x) { return x !== u.id; }).join(',') });
      }
    });
    registrar_(eu.nome, 'excluiu usuário', u.nome);
    mudouAlgo_();
    return true;
  });
}

/* =========================================================================
   INTERNO — sessão, permissões, senhas
   ========================================================================= */

function sessao_(token, opcoes) {
  opcoes = opcoes || {};
  var chave = 'sessao_' + String(token || '').replace(/[^a-f0-9]/gi, '');
  var cache = CacheService.getScriptCache();
  var id = token ? cache.get(chave) : null;
  if (!id) { throw erro_('SESSAO: Sua sessão terminou. Entre novamente.'); }
  var u = tabela_('Usuarios').buscar(id);
  if (!u || !sim_(u.ativo) || !u.senha_hash) {
    cache.remove(chave);
    throw erro_('SESSAO: Seu acesso foi desativado. Procure a chefia.');
  }
  if (sim_(u.trocar_senha) && !opcoes.permitirTrocaPendente) {
    throw erro_('TROCAR_SENHA: Crie a sua senha pessoal antes de continuar.');
  }
  if (opcoes.renovar !== false) { cache.put(chave, id, MINUTOS_SESSAO * 60); }
  return u;
}

function exigirChefia_(u) {
  if (u.papel !== 'chefia') { throw erro_('Somente a chefia pode fazer isso.'); }
  return u;
}

function exigirResponsavel_(u, atividadeId) {
  if (u.papel === 'chefia') { return; }
  var a = acharAtividade_(atividadeId);
  if (listaIds_(a.responsaveis).indexOf(u.id) < 0) {
    throw erro_('Somente os responsáveis por esta atividade (ou a chefia) podem alterá-la.');
  }
}

/* Nunca deixar a ferramenta sem chefia que consiga entrar. "novo" é como o
   usuário alterado vai ficar (null = excluído). */
function exigirChefiaRestante_(usuarios, alteradoId, novo) {
  var ok = usuarios.some(function (u) {
    var x = u.id === alteradoId ? novo : u;
    return !!(x && x.papel === 'chefia' && sim_(x.ativo) && x.email && x.senha_hash);
  });
  if (!ok) {
    throw erro_('É preciso manter ao menos uma chefia ativa com acesso. Cadastre e dê acesso à nova chefia antes.');
  }
}

function definirSenhaProvisoria_(u, autor) {
  var senha = gerarSenha_();
  var sal = Utilities.getUuid();
  tabela_('Usuarios').atualizar(u.id, {
    senha_sal: sal, senha_hash: hashSenha_(senha, sal), trocar_senha: 'sim', ativo: 'sim'
  });
  registrar_(autor ? autor.nome : 'dono da planilha', 'gerou senha provisória', u.nome);
  return senha;
}

/* SHA-256 repetido, com sal. Utilities.computeDigest devolve bytes com
   sinal (-128…127); viram texto hexadecimal. */
function hashSenha_(senha, sal) {
  var h = sal + ':' + senha;
  for (var i = 0; i < VOLTAS_HASH; i++) {
    h = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + ':' + sal, Utilities.Charset.UTF_8));
  }
  return h;
}

function hex_(bytes) {
  return bytes.map(function (b) { return ((b & 0xff) + 0x100).toString(16).slice(1); }).join('');
}

/* 10 caracteres sem os que se confundem (0/O, 1/l/I), sorteados a partir de
   UUIDs aleatórios; garante letra maiúscula, minúscula e número. */
function gerarSenha_() {
  var maiusculas = 'ABCDEFGHJKMNPQRSTUVWXYZ', minusculas = 'abcdefghjkmnpqrstuvwxyz', numeros = '23456789';
  var todos = maiusculas + minusculas + numeros;
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid());
  var s = '';
  for (var i = 0; i < 10; i++) {
    var b = bytes[i] & 0xff;
    var fonte = i === 0 ? maiusculas : (i === 1 ? minusculas : (i === 2 ? numeros : todos));
    s += fonte.charAt(b % fonte.length);
  }
  return s;
}

function problemaSenha_(s) {
  if (s.length < 8) { return 'A senha precisa ter ao menos 8 caracteres.'; }
  if (!/[A-Za-zÀ-ÿ]/.test(s) || !/[0-9]/.test(s)) { return 'Use letras e números na senha.'; }
  return '';
}

function publicoUsuario_(u, quemVe) {
  var x = { id: u.id, nome: u.nome, papel: u.papel, ativo: sim_(u.ativo), tem_acesso: !!(u.email && u.senha_hash) };
  if (quemVe && (quemVe.papel === 'chefia' || quemVe.id === u.id)) {
    x.email = u.email;
    x.ultimo_acesso = u.ultimo_acesso;
    x.aguardando_troca = sim_(u.trocar_senha);
  }
  return x;
}

/* =========================================================================
   INTERNO — tarefas recorrentes
   Diária: cada dia útil. Semanal: no dia da semana escolhido. Mensal: no
   dia escolhido (31 = último dia do mês). Prazo em fim de semana ou
   feriado é antecipado para o dia útil anterior.
   ========================================================================= */

function gerarTarefasSeNecessario_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('geracao') === hoje_()) { return; }
  comTrava_(function () {
    if (props.getProperty('geracao') === hoje_()) { return; }
    gerarTarefas_(tabela_('Atividades').todos());
    props.setProperty('geracao', hoje_());
  });
}

function gerarTarefas_(atividades) {
  var hoje = hoje_();
  var feriados = feriadosMapa_();
  var tab = tabela_('Tarefas');
  var existentes = {};
  tab.todos().forEach(function (t) { existentes[t.atividade_id + '|' + t.referencia] = true; });
  var novas = [];
  atividades.forEach(function (a) {
    if (!a || !sim_(a.ativa) || ['diaria', 'semanal', 'mensal'].indexOf(a.tipo) < 0) { return; }
    var de = maiorData_(a.inicio || hoje, somarDias_(hoje, -DIAS_PARA_TRAS));
    var ate = a.tipo === 'diaria' ? hoje : somarDias_(hoje, DIAS_PARA_FRENTE);
    datasDaAtividade_(a.tipo, Number(a.dia), de, ate, feriados).forEach(function (d) {
      if (existentes[a.id + '|' + d.referencia]) { return; }
      existentes[a.id + '|' + d.referencia] = true;
      novas.push({
        id: novoId_(), atividade_id: a.id, referencia: d.referencia, titulo: '', prazo: d.prazo,
        situacao: 'pendente', observacao: '', concluida_em: '', concluida_por: '', criado_em: agora_(), criado_por: ''
      });
    });
  });
  if (novas.length) { tab.inserirVarios(novas); mudouAlgo_(); }
  return novas.length;
}

/* Lista de {referencia, prazo} da atividade cujo prazo cai em [de, ate]. */
function datasDaAtividade_(tipo, dia, de, ate, feriados) {
  var lista = [];
  if (tipo === 'diaria') {
    for (var d = de; d <= ate; d = somarDias_(d, 1)) {
      if (diaUtil_(d, feriados)) { lista.push({ referencia: 'D' + d, prazo: d }); }
    }
  } else if (tipo === 'semanal') {
    var segunda = somarDias_(de, 1 - diaDaSemana_(de) - 7);
    for (var s = segunda; s <= somarDias_(ate, 7); s = somarDias_(s, 7)) {
      var alvo = somarDias_(s, (dia || 5) - 1);
      var prazo = antecipar_(alvo, feriados);
      if (prazo >= de && prazo <= ate) { lista.push({ referencia: 'S' + semanaIso_(alvo), prazo: prazo }); }
    }
  } else if (tipo === 'mensal') {
    var ano = Number(de.slice(0, 4)), mes = Number(de.slice(5, 7)) - 1;
    if (mes < 1) { mes = 12; ano--; }
    for (var i = 0; i < 40; i++) {
      var chave = ano + '-' + dois_(mes);
      if (chave + '-01' > somarDias_(ate, 31)) { break; }
      var alvoMes = chave + '-' + dois_(Math.min(dia || 31, ultimoDia_(ano, mes)));
      var prazoMes = antecipar_(alvoMes, feriados);
      if (prazoMes >= de && prazoMes <= ate) { lista.push({ referencia: 'M' + chave, prazo: prazoMes }); }
      mes++;
      if (mes > 12) { mes = 1; ano++; }
    }
  }
  return lista;
}

function sincronizarPontual_(atividadeId, prazo) {
  var tab = tabela_('Tarefas');
  var t = tab.todos().filter(function (x) { return x.atividade_id === atividadeId && x.referencia === 'P'; })[0];
  if (!t) {
    tab.inserir({ id: novoId_(), atividade_id: atividadeId, referencia: 'P', titulo: '', prazo: prazo,
                  situacao: 'pendente', observacao: '', concluida_em: '', concluida_por: '',
                  criado_em: agora_(), criado_por: '' });
  } else if (t.situacao !== 'concluida' && t.prazo !== prazo) {
    tab.atualizar(t.id, { prazo: prazo });
  }
}

/* Mudou a regra ou arquivou: some só o que ainda não aconteceu e está
   intocado (futuro, pendente, sem comentário nem arquivo). */
function removerTarefasFuturasVazias_(atividadeId) {
  var hoje = hoje_();
  var com = {};
  tabela_('Comentarios').todos().forEach(function (c) { com[c.tarefa_id] = true; });
  tabela_('Evidencias').todos().forEach(function (e) { com[e.tarefa_id] = true; });
  var tab = tabela_('Tarefas');
  tab.todos().filter(function (t) {
    return t.atividade_id === atividadeId && t.referencia && t.referencia !== 'P' &&
      t.situacao === 'pendente' && t.prazo >= hoje && !com[t.id];
  }).sort(function (a, b) { return b._linha - a._linha; })
    .forEach(function (t) { tab.excluir(t.id); });
}

/* =========================================================================
   INTERNO — datas (sempre texto AAAA-MM-DD, no fuso de Belém)
   ========================================================================= */

function hoje_() { return Utilities.formatDate(new Date(), FUSO, 'yyyy-MM-dd'); }
function agora_() { return Utilities.formatDate(new Date(), FUSO, 'yyyy-MM-dd HH:mm:ss'); }
function dois_(n) { return (n < 10 ? '0' : '') + n; }

function paraUtc_(d) { return Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))); }
function deUtc_(ms) {
  var x = new Date(ms);
  return x.getUTCFullYear() + '-' + dois_(x.getUTCMonth() + 1) + '-' + dois_(x.getUTCDate());
}
function somarDias_(d, n) { return deUtc_(paraUtc_(d) + n * 86400000); }
function diaDaSemana_(d) { var w = new Date(paraUtc_(d)).getUTCDay(); return w === 0 ? 7 : w; } /* 1=seg…7=dom */
function ultimoDia_(ano, mes) { return new Date(Date.UTC(ano, mes, 0)).getUTCDate(); }
function maiorData_(a, b) { return a > b ? a : b; }
function dataValida_(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) { return false; }
  return deUtc_(paraUtc_(d)) === d;
}
function semanaIso_(d) {
  var quinta = somarDias_(d, 4 - diaDaSemana_(d));
  var ano = Number(quinta.slice(0, 4));
  var semana = Math.floor((paraUtc_(quinta) - Date.UTC(ano, 0, 1)) / (7 * 86400000)) + 1;
  return ano + '-W' + dois_(semana);
}
function diaUtil_(d, feriados) { return diaDaSemana_(d) <= 5 && !feriados[d]; }
function antecipar_(d, feriados) {
  for (var i = 0; i < 30 && !diaUtil_(d, feriados); i++) { d = somarDias_(d, -1); }
  return d;
}
function primeiroDiaDoMesAnterior_(hoje) {
  var ano = Number(hoje.slice(0, 4)), mes = Number(hoje.slice(5, 7)) - 1;
  if (mes < 1) { mes = 12; ano--; }
  return ano + '-' + dois_(mes) + '-01';
}
function dataRef_(t) {
  return t.prazo || String(t.concluida_em || t.criado_em || '').slice(0, 10);
}
function feriadosMapa_() {
  var m = {};
  tabela_('Feriados').todos().forEach(function (f) { if (dataValida_(f.data)) { m[f.data] = true; } });
  return m;
}

/* =========================================================================
   INTERNO — planilha
   Tudo é gravado como TEXTO (formato "@"), para o Google Planilhas não
   transformar "2026-10-15" em data nem "sim" em outra coisa.
   ========================================================================= */

var memoria_ = {};

function planilha_() {
  if (!memoria_.planilha) {
    var id = PropertiesService.getScriptProperties().getProperty('planilha_id');
    var ss = null;
    try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
    if (!ss && id) { ss = SpreadsheetApp.openById(id); }
    if (!ss) { throw erro_('Planilha não encontrada. Rode o menu AQS-NSP → Instalar na planilha da AQS.'); }
    if (!id) { PropertiesService.getScriptProperties().setProperty('planilha_id', ss.getId()); }
    memoria_.planilha = ss;
  }
  return memoria_.planilha;
}

function tabela_(nome) {
  var chave = 'tab_' + nome;
  if (memoria_[chave]) { return memoria_[chave]; }
  var colunas = ABAS[nome];
  var aba = planilha_().getSheetByName(nome);
  if (!aba) { throw erro_('A aba "' + nome + '" não existe. Use o menu AQS-NSP → Instalar.'); }
  var dados = null;

  function ler() {
    if (dados) { return dados; }
    var ultima = aba.getLastRow();
    var valores = ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, colunas.length).getValues();
    dados = [];
    valores.forEach(function (linha, i) {
      if (String(linha[0]) === '') { return; }
      var o = { _linha: i + 2 };
      colunas.forEach(function (c, j) { o[c] = texto_(linha[j], c); });
      dados.push(o);
    });
    return dados;
  }

  function linhaDe(o) { return colunas.map(function (c) { return o[c] === undefined || o[c] === null ? '' : String(o[c]); }); }

  function garantirLinhas(ate) {
    var faltam = ate - aba.getMaxRows();
    if (faltam > 0) { aba.insertRowsAfter(aba.getMaxRows(), faltam + 50); }
  }

  var tab = {
    todos: function () { return ler().slice(); },
    buscar: function (id) {
      return ler().filter(function (o) { return o[colunas[0]] === String(id); })[0] || null;
    },
    inserir: function (o) { tab.inserirVarios([o]); },
    anexar: function (o) { aba.appendRow(linhaDe(o)); dados = null; },
    inserirVarios: function (lista) {
      if (!lista.length) { return; }
      var inicio = aba.getLastRow() + 1;
      garantirLinhas(inicio + lista.length - 1);
      var faixa = aba.getRange(inicio, 1, lista.length, colunas.length);
      faixa.setNumberFormat('@');
      faixa.setValues(lista.map(linhaDe));
      dados = null;
    },
    atualizar: function (id, campos) {
      var o = tab.buscar(id);
      if (!o) { throw erro_('Registro não encontrado em ' + nome + '.'); }
      var novo = Object.assign({}, o, campos);
      var faixa = aba.getRange(o._linha, 1, 1, colunas.length);
      faixa.setNumberFormat('@');
      faixa.setValues([linhaDe(novo)]);
      dados = null;
    },
    excluir: function (id) {
      var o = tab.buscar(id);
      if (!o) { return; }
      aba.deleteRow(o._linha);
      dados = null;
    }
  };
  memoria_[chave] = tab;
  return tab;
}

/* Valor de célula → texto. Datas digitadas à mão na planilha viram
   AAAA-MM-DD (ou data e hora, nas colunas de instante). */
function texto_(v, coluna) {
  if (v === null || v === undefined) { return ''; }
  if (Object.prototype.toString.call(v) === '[object Date]') {
    var instante = /_em$|ultimo_acesso|quando/.test(coluna || '');
    return Utilities.formatDate(v, FUSO, instante ? 'yyyy-MM-dd HH:mm:ss' : 'yyyy-MM-dd');
  }
  if (v === true) { return 'sim'; }
  if (v === false) { return 'nao'; }
  return String(v).trim();
}

function prepararAbas_() {
  var ss = planilha_();
  Object.keys(ABAS).forEach(function (nome) {
    var aba = ss.getSheetByName(nome) || ss.insertSheet(nome);
    var colunas = ABAS[nome];
    if (aba.getMaxColumns() < colunas.length) {
      aba.insertColumnsAfter(aba.getMaxColumns(), colunas.length - aba.getMaxColumns());
    }
    aba.getRange(1, 1, aba.getMaxRows(), colunas.length).setNumberFormat('@');
    aba.getRange(1, 1, 1, colunas.length).setValues([colunas]).setFontWeight('bold')
      .setBackground('#0b2f5c').setFontColor('#ffffff');
    aba.setFrozenRows(1);
  });
  /* A aba padrão "Página1"/"Sheet1" vazia, se existir, sai do caminho. */
  ['Página1', 'Sheet1', 'Planilha1'].forEach(function (n) {
    var aba = ss.getSheetByName(n);
    if (aba && aba.getLastRow() === 0 && ss.getSheets().length > 1) { ss.deleteSheet(aba); }
  });
  memoria_ = { planilha: ss };
}

function pastaEvidencias_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('pasta_evidencias');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* apagada: cria outra */ }
  }
  var pasta = DriveApp.createFolder('AQS-NSP — Evidências (privado, não compartilhar)');
  props.setProperty('pasta_evidencias', pasta.getId());
  return pasta;
}

function carregarFeriados_() {
  var tab = tabela_('Feriados');
  if (tab.todos().length) { return; }
  var lista = [
    ['2026-01-01', 'Confraternização Universal'], ['2026-04-03', 'Sexta-feira da Paixão'],
    ['2026-04-21', 'Tiradentes'], ['2026-05-01', 'Dia do Trabalho'],
    ['2026-08-15', 'Adesão do Pará'], ['2026-09-07', 'Independência do Brasil'],
    ['2026-10-12', 'Nossa Senhora Aparecida'], ['2026-11-02', 'Finados'],
    ['2026-11-15', 'Proclamação da República'], ['2026-11-20', 'Consciência Negra'],
    ['2026-12-08', 'Nossa Senhora da Conceição (Belém)'], ['2026-12-25', 'Natal'],
    ['2027-01-01', 'Confraternização Universal'], ['2027-03-26', 'Sexta-feira da Paixão'],
    ['2027-04-21', 'Tiradentes'], ['2027-05-01', 'Dia do Trabalho'],
    ['2027-08-15', 'Adesão do Pará'], ['2027-09-07', 'Independência do Brasil'],
    ['2027-10-12', 'Nossa Senhora Aparecida'], ['2027-11-02', 'Finados'],
    ['2027-11-15', 'Proclamação da República'], ['2027-11-20', 'Consciência Negra'],
    ['2027-12-08', 'Nossa Senhora da Conceição (Belém)'], ['2027-12-25', 'Natal']
  ];
  tab.inserirVarios(lista.map(function (f) { return { data: f[0], descricao: f[1] }; }));
}

/* A equipe e as 16 atividades atuais do NSP (tudo editável depois na tela
   Gerenciar). Os adjuntos entram sem e-mail: a chefia cadastra o e-mail e
   gera a senha de cada um. */
function carregarDadosIniciais_(nomeChefia, emailChefia) {
  var email = normalizarEmail_(emailChefia);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { throw erro_('E-mail da chefia inválido.'); }
  var agora = agora_(), hoje = hoje_();
  var chefia = { id: novoId_(), nome: limitar_(nomeChefia, 80), email: email, papel: 'chefia', ativo: 'sim',
                 trocar_senha: 'sim', criado_em: agora };
  var equipe = {
    leticia: { id: novoId_(), nome: 'Ten Letícia' },
    wallace: { id: novoId_(), nome: 'Ten Wallace' },
    balieiro: { id: novoId_(), nome: 'Ten Balieiro' }
  };
  var usuarios = tabela_('Usuarios');
  usuarios.inserir(chefia);
  usuarios.inserirVarios(Object.keys(equipe).map(function (k) {
    return { id: equipe[k].id, nome: equipe[k].nome, email: '', papel: 'adjunto', ativo: 'sim',
             trocar_senha: 'sim', criado_em: agora };
  }));

  var L = equipe.leticia.id, W = equipe.wallace.id, B = equipe.balieiro.id, C = chefia.id;
  var lista = [
    ['Verificar o SIGADAER e os retornos das notificações', 'Verificação diária do SIGADAER e dos retornos das notificações.', 'diaria', '', [L]],
    ['Analisar as notificações recebidas e encaminhar ao responsável', 'Analisar as notificações recebidas e encaminhar ao responsável para elaboração do plano de ação.', 'demanda', '', [L]],
    ['Notificar no NOTIVISA', 'Lançar no NOTIVISA, mensalmente, as notificações do período.', 'mensal', 31, [L]],
    ['Salvar os retornos das notificações na pasta do setor', 'Arquivar na pasta do setor os retornos das notificações.', 'semanal', 5, [L]],
    ['Realizar auditoria cirúrgica', 'Auditoria de cirurgia segura, uma vez por semana.', 'semanal', 5, [W]],
    ['Realizar auditoria de identificação do paciente', 'Auditoria do protocolo de identificação, uma vez por semana.', 'semanal', 5, [W]],
    ['Acompanhar as observações de higienização das mãos', 'Acompanhar as observações de higienização das mãos e estimular o grupo de observadores.', 'mensal', 31, [B]],
    ['Auditar LPP, queda e SBAR dos pacientes baixados no mês', 'Auditar lesão por pressão (LPP), quedas e a comunicação SBAR de todos os pacientes baixados no mês.', 'mensal', 10, [B]],
    ['Revisar o protocolo de identificação e o protocolo de flebite', 'Incluir no protocolo de identificação as alterações de pulseiras e etiquetas e revisar o protocolo de flebite.', 'pontual', '', [B]],
    ['Acompanhar as auditorias mensais do HEMOPA e os relatórios', 'Acompanhar as auditorias mensais do HEMOPA e os respectivos relatórios.', 'mensal', 31, [B]],
    ['Realizar treinamentos e orientações', 'Treinamentos e orientações conforme o cronograma ou a demanda.', 'demanda', '', [L]],
    ['Reunião com os anestesistas', 'Etapa única, não recorrente.', 'pontual', '', [L, B]],
    ['Apresentação de indicadores e despacho com a chefia', 'Fazer a apresentação de indicadores no layout previsto e despachar com a chefia até o dia 15 de cada mês.', 'mensal', 15, [B]],
    ['Apresentar os indicadores mensais', 'Apresentação mensal dos indicadores. Responsável a confirmar.', 'mensal', 31, [C]],
    ['Encaminhar os dados mensais da CGC', 'Salvar os dados mensais na planilha da CGC até o dia 05 de cada mês.', 'mensal', 5, [B]],
    ['Analisar incidentes conforme a demanda', 'Analisar os incidentes de acordo com a demanda de ocorrência.', 'demanda', '', [L, B]]
  ];
  var atividades = lista.map(function (x, i) {
    return { id: novoId_(), ordem: String(i + 1), titulo: x[0], descricao: x[1], tipo: x[2], dia: String(x[3]),
             prazo: '', responsaveis: x[4].join(','), ativa: 'sim', inicio: hoje, criado_em: agora };
  });
  tabela_('Atividades').inserirVarios(atividades);
  atividades.filter(function (a) { return a.tipo === 'pontual'; })
    .forEach(function (a) { sincronizarPontual_(a.id, ''); });
  gerarTarefas_(tabela_('Atividades').todos());
  PropertiesService.getScriptProperties().setProperty('geracao', hoje);

  var senha = definirSenhaProvisoria_(usuarios.buscar(chefia.id), null);
  registrar_('instalação', 'instalou a ferramenta', chefia.nome);
  mudouAlgo_();
  return { email: email, senha: senha };
}

/* =========================================================================
   INTERNO — utilidades
   ========================================================================= */

function comTrava_(fn) {
  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try { return fn(); } finally { trava.releaseLock(); }
}

function versaoAtual_() {
  return Number(PropertiesService.getScriptProperties().getProperty('versao') || 0);
}

function mudouAlgo_() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty('versao', String(Number(props.getProperty('versao') || 0) + 1));
}

/* appendRow é atômico na própria planilha: o registro pode ser gravado
   fora da trava sem risco de duas execuções escreverem na mesma linha. */
function registrar_(quem, acao, detalhe) {
  try {
    tabela_('Registro').anexar({ quando: agora_(), usuario: quem, acao: acao, detalhe: limitar_(detalhe, 300) });
  } catch (e) { /* o registro nunca impede a ação */ }
}

function acharTarefa_(id) {
  var t = tabela_('Tarefas').buscar(id);
  if (!t) { throw erro_('Tarefa não encontrada (talvez tenha sido removida).'); }
  return t;
}

function acharAtividade_(id) {
  var a = tabela_('Atividades').buscar(id);
  if (!a) { throw erro_('Atividade não encontrada.'); }
  return a;
}

function tituloTarefa_(t) {
  var a = tabela_('Atividades').buscar(t.atividade_id);
  return (a ? a.titulo : 'tarefa') + (t.titulo ? ' — ' + t.titulo : '') + (t.prazo ? ' (' + t.prazo + ')' : '');
}

function contarPor_(lista, campo) {
  var m = {};
  lista.forEach(function (x) { m[x[campo]] = (m[x[campo]] || 0) + 1; });
  return m;
}

function listaIds_(texto) {
  return String(texto || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}

function sim_(v) { return v === true || String(v).toLowerCase() === 'sim'; }

function normalizarEmail_(e) { return String(e || '').trim().toLowerCase(); }

function limitar_(texto, max) {
  return String(texto === null || texto === undefined ? '' : texto).trim().slice(0, max);
}

function nomeSeguro_(nome) {
  var n = String(nome || 'arquivo').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^\.+/, '').trim();
  return (n || 'arquivo').slice(-120);
}

function novoId_() { return Utilities.getUuid(); }

function erro_(mensagem) { return new Error(mensagem); }
