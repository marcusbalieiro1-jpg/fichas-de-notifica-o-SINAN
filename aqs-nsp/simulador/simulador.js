/* =========================================================================
   HABE · AQS e NSP — simulador do Google Apps Script
   Imita, em memória, só o que o Codigo.gs usa: SpreadsheetApp, DriveApp,
   Utilities, CacheService, PropertiesService, LockService, HtmlService e
   ScriptApp. Serve a dois propósitos:
     • a DEMONSTRAÇÃO (demo.html) roda o MESMO Codigo.gs no navegador;
     • os TESTES (testes/servidor.mjs) rodam o Codigo.gs no Node.
   Não é usado na instalação real — lá quem responde é o próprio Google.
   ========================================================================= */

var SimuladorAQS = (function () {
  'use strict';

  /* ---------- SHA-256 síncrono (o Utilities.computeDigest é síncrono) ---------- */

  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function sha256(bytes) {
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var len = bytes.length;
    var total = ((len + 9 + 63) >> 6) << 6;
    var m = new Uint8Array(total);
    m.set(bytes);
    m[len] = 0x80;
    var bits = len * 8;
    m[total - 4] = (bits >>> 24) & 255; m[total - 3] = (bits >>> 16) & 255;
    m[total - 2] = (bits >>> 8) & 255; m[total - 1] = bits & 255;
    m[total - 5] = Math.floor(bits / 4294967296) & 255;
    var w = new Array(64);
    for (var off = 0; off < total; off += 64) {
      for (var i = 0; i < 16; i++) {
        w[i] = (m[off + i * 4] << 24) | (m[off + i * 4 + 1] << 16) | (m[off + i * 4 + 2] << 8) | m[off + i * 4 + 3];
      }
      for (i = 16; i < 64; i++) {
        var s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (i = 0; i < 64; i++) {
        var t1 = (hh + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        var t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    var out = [];
    h.forEach(function (x) { out.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255); });
    return out;
  }
  function ror(x, n) { return (x >>> n) | (x << (32 - n)); }

  function utf8(texto) {
    return Array.prototype.slice.call(new TextEncoder().encode(String(texto)));
  }
  /* O Apps Script trabalha com bytes "com sinal" (-128…127). */
  function comSinal(bytes) { return bytes.map(function (b) { return b > 127 ? b - 256 : b; }); }
  function semSinal(bytes) { return Array.prototype.map.call(bytes, function (b) { return b & 255; }); }

  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function base64Encode(bytes) {
    var b = semSinal(bytes), s = '';
    for (var i = 0; i < b.length; i += 3) {
      var n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
      s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] +
        (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=');
    }
    return s;
  }
  function base64Decode(texto) {
    var s = String(texto).replace(/[^A-Za-z0-9+/]/g, '');
    if (/[^A-Za-z0-9+/=\s]/.test(String(texto))) { throw new Error('Não é base64.'); }
    var out = [];
    for (var i = 0; i < s.length; i += 4) {
      var n = (B64.indexOf(s[i]) << 18) | (B64.indexOf(s[i + 1]) << 12) |
        ((s[i + 2] ? B64.indexOf(s[i + 2]) : 0) << 6) | (s[i + 3] ? B64.indexOf(s[i + 3]) : 0);
      out.push((n >> 16) & 255);
      if (s[i + 2]) { out.push((n >> 8) & 255); }
      if (s[i + 3]) { out.push(n & 255); }
    }
    return comSinal(out);
  }

  function uuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) { return crypto.randomUUID(); }
    var b = new Uint8Array(16);
    crypto.getRandomValues(b);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  /* Só os dois formatos que o Codigo.gs usa. */
  function formatDate(data, fuso, padrao) {
    var p = {};
    new Intl.DateTimeFormat('en-CA', {
      timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(data).forEach(function (x) { p[x.type] = x.value; });
    var dia = p.year + '-' + p.month + '-' + p.day;
    if (padrao === 'yyyy-MM-dd') { return dia; }
    if (padrao === 'yyyy-MM-dd HH:mm:ss') { return dia + ' ' + p.hour + ':' + p.minute + ':' + p.second; }
    throw new Error('Formato de data não simulado: ' + padrao);
  }

  /* ---------- ambiente ---------- */

  function criarAmbiente(estadoInicial, opcoes) {
    opcoes = opcoes || {};
    var estado = estadoInicial || { planilha: { id: 'planilha-demo', abas: [] }, props: {}, cache: {}, arquivos: {}, pastas: {} };
    var agoraMs = opcoes.agora || function () { return Date.now(); };
    var ui = { alertas: [], respostas: [], celulaAtiva: null };

    /* --- planilha --- */
    function Aba(dados) {
      var self = this;
      this._d = dados;
      this.getName = function () { return dados.nome; };
      this.getMaxRows = function () { return dados.maxRows; };
      this.getMaxColumns = function () { return dados.maxCols; };
      this.getLastRow = function () {
        for (var i = dados.linhas.length - 1; i >= 0; i--) {
          if (dados.linhas[i] && dados.linhas[i].some(function (v) { return v !== '' && v !== null && v !== undefined; })) { return i + 1; }
        }
        return 0;
      };
      this.insertRowsAfter = function (apos, n) { dados.maxRows += n; return self; };
      this.insertColumnsAfter = function (apos, n) { dados.maxCols += n; return self; };
      this.setFrozenRows = function () { return self; };
      this.deleteRow = function (r) {
        if (r < 1 || r > dados.maxRows) { throw new Error('Linha fora da planilha.'); }
        dados.linhas.splice(r - 1, 1);
        dados.maxRows--;
        return self;
      };
      this.appendRow = function (valores) {
        var r = self.getLastRow() + 1;
        if (r > dados.maxRows) { dados.maxRows = r; }
        dados.linhas[r - 1] = valores.map(function (v) { return v === null || v === undefined ? '' : v; });
        return self;
      };
      this.getActiveCell = function () {
        return { getRow: function () { return ui.celulaAtiva || 1; } };
      };
      this.getRange = function (r, c, nr, nc) {
        nr = nr || 1; nc = nc || 1;
        if (r < 1 || c < 1 || r + nr - 1 > dados.maxRows || c + nc - 1 > dados.maxCols) {
          throw new Error('As coordenadas do intervalo estão fora das dimensões da planilha.');
        }
        var faixa = {
          getValues: function () {
            var out = [];
            for (var i = 0; i < nr; i++) {
              var linha = dados.linhas[r - 1 + i] || [];
              var l = [];
              for (var j = 0; j < nc; j++) { var v = linha[c - 1 + j]; l.push(v === undefined || v === null ? '' : v); }
              out.push(l);
            }
            return out;
          },
          setValues: function (m) {
            if (m.length !== nr || m.some(function (l) { return l.length !== nc; })) {
              throw new Error('O tamanho dos dados não corresponde ao intervalo.');
            }
            for (var i = 0; i < nr; i++) {
              var linha = dados.linhas[r - 1 + i] || (dados.linhas[r - 1 + i] = []);
              for (var j = 0; j < nc; j++) { linha[c - 1 + j] = m[i][j]; }
            }
            return faixa;
          },
          setNumberFormat: function () { return faixa; },
          setFontWeight: function () { return faixa; },
          setBackground: function () { return faixa; },
          setFontColor: function () { return faixa; }
        };
        return faixa;
      };
    }

    var cacheAbas = {};
    function abaDe(dados) { return cacheAbas[dados.nome] || (cacheAbas[dados.nome] = new Aba(dados)); }

    var planilha = {
      getId: function () { return estado.planilha.id; },
      getSheetByName: function (nome) {
        var d = estado.planilha.abas.filter(function (a) { return a.nome === nome; })[0];
        return d ? abaDe(d) : null;
      },
      insertSheet: function (nome) {
        var d = { nome: nome, linhas: [], maxRows: 1000, maxCols: 26 };
        estado.planilha.abas.push(d);
        return abaDe(d);
      },
      getSheets: function () { return estado.planilha.abas.map(abaDe); },
      deleteSheet: function (aba) {
        estado.planilha.abas = estado.planilha.abas.filter(function (a) { return a !== aba._d; });
        delete cacheAbas[aba._d.nome];
      }
    };

    var botoes = { OK: 'OK', CANCEL: 'CANCEL' };
    var SpreadsheetApp = {
      getActiveSpreadsheet: function () { return planilha; },
      openById: function () { return planilha; },
      getActiveSheet: function () { return planilha.getSheetByName('Usuarios'); },
      getUi: function () {
        return {
          ButtonSet: { OK: 'OK', OK_CANCEL: 'OK_CANCEL' },
          Button: botoes,
          alert: function (titulo, texto) { ui.alertas.push({ titulo: titulo, texto: texto || '' }); return botoes.OK; },
          prompt: function () {
            var r = ui.respostas.shift();
            return {
              getSelectedButton: function () { return r === null || r === undefined ? botoes.CANCEL : botoes.OK; },
              getResponseText: function () { return r || ''; }
            };
          },
          createMenu: function () {
            var menu = { addItem: function () { return menu; }, addSeparator: function () { return menu; }, addToUi: function () {} };
            return menu;
          }
        };
      }
    };

    /* --- Drive --- */
    function arquivo(id) {
      return {
        getId: function () { return id; },
        getBlob: function () {
          var a = estado.arquivos[id];
          if (!a) { throw new Error('Arquivo não encontrado no Drive (na demonstração, os anexos somem ao recarregar).'); }
          return { getBytes: function () { return base64Decode(a.base64); }, getContentType: function () { return a.tipo; } };
        },
        setTrashed: function () { delete estado.arquivos[id]; }
      };
    }
    function pasta(id) {
      return {
        getId: function () { return id; },
        createFile: function (blob) {
          var novo = uuid();
          estado.arquivos[novo] = { nome: blob.nome, tipo: blob.tipo, base64: base64Encode(blob.bytes), pasta: id };
          return arquivo(novo);
        }
      };
    }
    var DriveApp = {
      createFolder: function (nome) { var id = uuid(); estado.pastas[id] = nome; return pasta(id); },
      getFolderById: function (id) { if (!estado.pastas[id]) { throw new Error('Pasta não encontrada.'); } return pasta(id); },
      getFileById: function (id) { if (!estado.arquivos[id]) { throw new Error('Arquivo não encontrado.'); } return arquivo(id); }
    };

    /* --- Utilities, cache, propriedades, trava --- */
    var Utilities = {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: function (alg, valor) {
        var bytes = typeof valor === 'string' ? utf8(valor) : semSinal(valor);
        return comSinal(sha256(bytes));
      },
      getUuid: uuid,
      base64Encode: base64Encode,
      base64Decode: base64Decode,
      newBlob: function (bytes, tipo, nome) { return { bytes: bytes, tipo: tipo, nome: nome, getBytes: function () { return bytes; } }; },
      formatDate: formatDate,
      sleep: function () {}
    };
    var CacheService = {
      getScriptCache: function () {
        return {
          get: function (k) {
            var x = estado.cache[k];
            if (!x) { return null; }
            if (x.expira <= agoraMs()) { delete estado.cache[k]; return null; }
            return x.valor;
          },
          put: function (k, v, segundos) { estado.cache[k] = { valor: String(v), expira: agoraMs() + (segundos || 600) * 1000 }; },
          remove: function (k) { delete estado.cache[k]; }
        };
      }
    };
    var PropertiesService = {
      getScriptProperties: function () {
        return {
          getProperty: function (k) { return Object.prototype.hasOwnProperty.call(estado.props, k) ? estado.props[k] : null; },
          setProperty: function (k, v) { estado.props[k] = String(v); }
        };
      }
    };
    var LockService = { getScriptLock: function () { return { waitLock: function () {}, releaseLock: function () {} }; } };
    var HtmlService = {
      XFrameOptionsMode: { DEFAULT: 'DEFAULT', ALLOWALL: 'ALLOWALL' },
      createHtmlOutputFromFile: function (nome) {
        var saida = { arquivo: nome };
        ['setTitle', 'addMetaTag', 'setXFrameOptionsMode'].forEach(function (m) {
          saida[m] = function (a, b) { saida[m + 'Arg'] = b === undefined ? a : [a, b]; return saida; };
        });
        return saida;
      }
    };
    var ScriptApp = { getService: function () { return { getUrl: function () { return 'https://script.google.com/macros/s/DEMO/exec'; } }; } };

    return {
      estado: estado,
      ui: ui,
      globais: {
        SpreadsheetApp: SpreadsheetApp, DriveApp: DriveApp, Utilities: Utilities, CacheService: CacheService,
        PropertiesService: PropertiesService, LockService: LockService, HtmlService: HtmlService,
        ScriptApp: ScriptApp, Logger: { log: function () {} }
      }
    };
  }

  return { criarAmbiente: criarAmbiente, sha256: sha256, utf8: utf8, base64Encode: base64Encode, base64Decode: base64Decode };
})();

if (typeof module !== 'undefined') { module.exports = SimuladorAQS; }
