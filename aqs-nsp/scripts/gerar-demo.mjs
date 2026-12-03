// =========================================================================
// HABE · AQS e NSP — gera o demo.html
// Junta a interface (apps-script/Index.html), o servidor (apps-script/
// Codigo.gs), o simulador e a ponte da demonstração num arquivo só, que
// abre no navegador (ou no GitHub Pages) sem instalar nada.
// Uso:  node scripts/gerar-demo.mjs          (rode depois de mudar qualquer
//                                             um desses arquivos)
// =========================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ler = (p) => fs.readFileSync(path.join(RAIZ, p), 'utf8');

const index = ler('apps-script/Index.html');
const codigo = ler('apps-script/Codigo.gs');
const simulador = ler('simulador/simulador.js');
const demo = ler('simulador/demo.js');

/* Todas as funções de primeiro nível do Codigo.gs: as públicas (sem "_" no
   fim) são as que a tela pode chamar, como no Apps Script. */
const nomes = [...codigo.matchAll(/^function ([A-Za-z0-9_]+)\s*\(/gm)].map((m) => m[1]);
const publicas = nomes.filter((n) => !n.endsWith('_'));
const internas = nomes.filter((n) => n.endsWith('_'));
const globais = ['SpreadsheetApp', 'DriveApp', 'Utilities', 'CacheService', 'PropertiesService', 'LockService',
  'HtmlService', 'ScriptApp', 'Logger'];

const servidor =
  'function criarServidorAQS(G) {\n' +
  globais.map((g) => '  var ' + g + ' = G.' + g + ';').join('\n') + '\n' +
  codigo + '\n' +
  '  return {\n' +
  '    publicas: {' + publicas.map((n) => n + ': ' + n).join(', ') + '},\n' +
  '    internas: {' + internas.map((n) => n + ': ' + n).join(', ') + '},\n' +
  '    reiniciarMemoria: function () { memoria_ = {}; }\n' +
  '  };\n' +
  '}\n';

for (const [nome, texto] of [['Codigo.gs', codigo], ['simulador.js', simulador], ['demo.js', demo]]) {
  if (/<\/script/i.test(texto)) { throw new Error(nome + ' contém "</script" e quebraria o demo.html.'); }
}
if (!index.includes('<!-- DEMO -->')) { throw new Error('Index.html sem o marcador <!-- DEMO -->.'); }

const bloco = '<script>\n/* ===== gerado por scripts/gerar-demo.mjs — não edite à mão ===== */\n' +
  simulador + '\n' + servidor + '\n' + demo + '\n</script>';
const saida = index
  .replace('<!-- DEMO -->', () => bloco)
  .replace('<title>HABE · AQS e NSP — Gestão de Atividades</title>', '<title>Demonstração — HABE · AQS e NSP</title>');

fs.writeFileSync(path.join(RAIZ, 'demo.html'), saida);
console.log('demo.html gerado (' + Math.round(saida.length / 1024) + ' KB; ' + publicas.length + ' funções públicas).');
