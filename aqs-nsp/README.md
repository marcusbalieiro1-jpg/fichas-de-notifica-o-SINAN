# HABE · AQS e NSP — Ferramenta de Gestão de Atividades

Ferramenta simples da **Assessoria de Qualidade e Segurança (AQS)** e do
**Núcleo de Segurança do Paciente (NSP)** do Hospital de Aeronáutica de
Belém. Mostra o que cada militar tem de fazer, até quando, o que já foi
feito e as evidências, no computador e no celular.

**▶ Experimente a demonstração (dados fictícios, sem instalar nada):**
<https://marcusbalieiro1-jpg.github.io/fichas-de-notifica-o-SINAN/aqs-nsp/demo.html>
— escolha um perfil em "Entrar como…". Também abre baixando o arquivo
[`demo.html`](demo.html) e dando dois cliques.

| Início (computador) | Início (celular) |
|---|---|
| ![Início no computador](docs/capturas/inicio-computador.png) | ![Início no celular](docs/capturas/inicio-celular.png) |
| ![Equipe e progresso do mês](docs/capturas/equipe-computador.png) | ![Detalhe da tarefa no celular](docs/capturas/detalhe-celular.png) |

## O que ela faz

- **Login** individual (e-mail e senha), com troca obrigatória da senha
  provisória e saída automática após 30 min sem uso.
- **Tarefas** com responsável, prazo e situação: as recorrentes (diária em
  dias úteis, semanal, mensal) aparecem sozinhas; também há pontuais e
  "sob demanda". Concluir é um toque.
- **Evidências** (PDF, Word, PowerPoint, Excel, foto) e **comentários** em
  cada tarefa — os da chefia em destaque.
- **Avisos da chefia** com botão **Ciente** e acompanhamento de quem leu.
- **Progresso do mês** por pessoa.
- **Gerenciar** (chefia): atividades e pessoas — incluir, alterar
  (inclusive o papel de chefia), desativar e excluir.

## Como funciona

Tudo fica numa **conta Google da AQS**, sem servidor nem hospedagem para
manter:

- os **dados** numa Planilha Google (uma aba para cada coisa, legível e
  corrigível à mão);
- os **arquivos** numa pasta **privada** do Drive dessa conta;
- o **app** é publicado pelo Apps Script da própria planilha.

Instalação passo a passo (≈ 15 min): **[COMO-INSTALAR.md](COMO-INSTALAR.md)**.
Manual de uma página: **[MANUAL.md](MANUAL.md)**.

## Segurança

- Nenhum dado sai sem login: o servidor confere a sessão e o papel
  (chefia/adjunto) em toda chamada.
- Senhas só como hash com sal; 5 tentativas erradas bloqueiam por 15 min.
- Arquivos nunca têm link público: só abrem pelo app, para quem está logado;
  tipos aceitos por lista e até 10 MB.
- Cada ação fica registrada na aba **Registro** da planilha.
- Aviso fixo de LGPD no envio de arquivos: nada com identificação de
  pacientes.

## Continuidade

Planilha, arquivos e app pertencem à **conta da AQS**, não a uma pessoa.
Se todas as chefias perderem o acesso, quem tem essa conta usa, na
planilha, **AQS-NSP → Definir senha provisória**. A ferramenta não deixa
ficar sem nenhuma chefia ativa. Detalhes em
[COMO-INSTALAR.md](COMO-INSTALAR.md#quando-alguém-sai-do-habe).

## Arquivos

```
apps-script/Codigo.gs        servidor (colar no Apps Script da planilha)
apps-script/Index.html       tela inteira (colar como arquivo HTML "Index")
apps-script/appsscript.json  configuração opcional (fuso de Belém)
demo.html                    demonstração — gerada por scripts/gerar-demo.mjs
simulador/                   imitação do Google usada pela demonstração e pelos testes
testes/servidor.mjs          testes do servidor (login, permissões, prazos, arquivos…)
testes/e2e.mjs               teste no navegador, computador e celular
```

Para desenvolvedores: depois de mudar `Codigo.gs` ou `Index.html`, rode
`node scripts/gerar-demo.mjs`; testes com `node testes/servidor.mjs` e
`node testes/e2e.mjs` (requer Playwright).

A versão anterior (Supabase), substituída por esta, continua no histórico
do Git (commit `cb3aa9e`).
