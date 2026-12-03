// =========================================================================
// HABE · AQS e NSP — carrega o Codigo.gs no Node, sobre o simulador
// Usado pelos testes: cada chamada a novoServidor() dá uma planilha vazia,
// um relógio controlável e as funções do Codigo.gs prontas para chamar.
// =========================================================================

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
export const SimuladorAQS = require(path.join(RAIZ, 'simulador', 'simulador.js'));
export const CODIGO = fs.readFileSync(path.join(RAIZ, 'apps-script', 'Codigo.gs'), 'utf8');

/* "agora" em Belém (UTC−3) → instante em milissegundos. */
export function instanteBelem(texto) {
  const [d, h = '10:00:00'] = texto.split(' ');
  return Date.parse(d + 'T' + h + '-03:00');
}

export function novoServidor(agora = '2026-12-03 10:00:00') {
  const relogio = { ms: instanteBelem(agora) };
  const Real = Date;
  class DataFalsa extends Real {
    constructor(...a) { if (a.length === 0) { super(relogio.ms); } else { super(...a); } }
    static now() { return relogio.ms; }
  }
  const amb = SimuladorAQS.criarAmbiente(null, { agora: () => relogio.ms });
  const contexto = vm.createContext({ ...amb.globais, Date: DataFalsa, console, TextEncoder, Intl });
  vm.runInContext(CODIGO, contexto, { filename: 'Codigo.gs' });
  const s = {
    ctx: contexto,
    amb,
    relogio,
    /* Cada chamada da página é uma execução nova no Apps Script: zera a
       memória por execução, como lá. */
    chamar(nome, ...args) {
      if (/_$/.test(nome)) { throw new Error('Função interna não pode ser chamada pela página: ' + nome); }
      vm.runInContext('memoria_ = {};', contexto);
      const r = contexto[nome](...args);
      /* google.script.run entrega à página uma cópia serializada. */
      return r === undefined ? undefined : JSON.parse(JSON.stringify(r));
    },
    interno(nome, ...args) {
      vm.runInContext('memoria_ = {};', contexto);
      return contexto[nome](...args);
    },
    avancar(minutos) { relogio.ms += minutos * 60000; },
    irPara(texto) { relogio.ms = instanteBelem(texto); },
    aba(nome) { return amb.estado.planilha.abas.find((a) => a.nome === nome); }
  };
  return s;
}

/* Instalação completa, como o menu faz, devolvendo o login da chefia. */
export function instalado(agora) {
  const s = novoServidor(agora);
  s.interno('prepararAbas_');
  s.interno('pastaEvidencias_');
  s.interno('carregarFeriados_');
  const r = s.interno('carregarDadosIniciais_', 'Maj Teste', 'Chefia@Teste.mil.br');
  return { s, chefia: r };
}
