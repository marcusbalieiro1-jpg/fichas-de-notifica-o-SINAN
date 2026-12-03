# Como instalar — HABE · AQS e NSP

Tempo: **cerca de 15 minutos**. Não precisa saber programar, só copiar, colar
e clicar.

> **Use a conta Google institucional da AQS** (não uma conta pessoal). Tudo
> fica nela: a planilha com os dados, a pasta dos arquivos e o app. Assim a
> ferramenta continua funcionando quando as pessoas mudarem.

---

## 1. Criar a planilha

1. Entre em **drive.google.com** com a conta da AQS.
2. **Novo → Planilhas Google → Planilha em branco**.
3. Dê o nome **"AQS-NSP — Gestão de Atividades"** (clique em "Planilha sem
   título", no alto).

## 2. Colar o programa

1. Na planilha: **Extensões → Apps Script**. Abre uma nova aba com o editor.
2. No editor há um arquivo **Código.gs** com algumas linhas. **Apague tudo**
   e cole o conteúdo do arquivo
   [`apps-script/Codigo.gs`](apps-script/Codigo.gs). Para copiá-lo do
   GitHub: abra o arquivo e use o botão **"Copy raw file"** (ícone de duas
   folhas, no alto à direita do código).
3. Crie o arquivo da tela: clique no **+** ao lado de "Arquivos" →
   **HTML** → digite o nome **`Index`** (exatamente assim, sem ".html") →
   Enter. Apague o que vier dentro e cole o conteúdo de
   [`apps-script/Index.html`](apps-script/Index.html).
4. Clique no ícone de disquete (**Salvar projeto**). Dê ao projeto o nome
   "AQS-NSP".

## 3. Instalar (criar as abas e a chefia)

1. Volte à aba da **planilha** e **recarregue a página** (F5). Em alguns
   segundos aparece o menu **AQS-NSP** no alto.
2. **AQS-NSP → Instalar / conferir as abas**.
3. O Google pede **autorização** (é o seu próprio programa, na sua conta):
   - escolha a conta da AQS;
   - se aparecer "O Google não verificou este app", clique em
     **Avançado → Acessar AQS-NSP (não seguro)**. O aviso aparece porque o
     programa é seu, não de uma empresa;
   - clique em **Permitir**.
4. Rode **AQS-NSP → Instalar** de novo (a primeira vez só autoriza).
5. Informe o **posto e nome de guerra** e o **e-mail da chefia**.
6. Aparece a **senha provisória da chefia**: anote e entregue pessoalmente.

A instalação cria as abas, a pasta privada dos arquivos no Drive, os
feriados de 2026–2027, a equipe atual (Ten Letícia, Ten Wallace,
Ten Balieiro — ainda sem e-mail) e as 16 atividades do NSP.

## 4. Publicar o app

1. Volte ao **editor do Apps Script**.
2. **Implantar → Nova implantação**.
3. Na engrenagem ao lado de "Selecionar tipo", escolha **App da Web**.
4. Preencha:
   - **Descrição:** AQS-NSP
   - **Executar como:** **Eu** (a conta da AQS)
   - **Quem pode acessar:** **Qualquer pessoa**
5. **Implantar** → **Copiar** o endereço (termina em `/exec`).

Esse endereço é o app. Mande-o à equipe; no celular, dá para criar um
atalho na tela inicial (no menu do navegador: "Adicionar à tela inicial").

> **"Qualquer pessoa" é seguro?** Sim: o endereço só mostra a tela de
> login. Nenhum dado aparece sem e-mail e senha cadastrados pela chefia, e
> os arquivos nunca ganham link público.

## 5. Dar acesso à equipe

1. A chefia entra no app com o e-mail dela e a senha provisória e cria a
   própria senha.
2. **Gerenciar → Pessoas**: em cada militar, **Editar**, preencha o
   **e-mail** e **Salvar**. A **senha provisória** aparece na tela: entregue
   pessoalmente. No primeiro acesso, cada um cria a própria senha.
3. Confira em **Gerenciar → Atividades** os responsáveis e os prazos (os
   prazos dos itens 3, 7, 10 e 14 vieram como "último dia útil do mês", o 4
   como "sexta-feira" e o 8 como "dia 10" — ajuste se for o caso).

## 6. Conferir (5 minutos)

- [ ] Entrar no celular e no computador.
- [ ] Concluir uma tarefa no celular e ver, em até 30 segundos, a mudança no
      computador.
- [ ] Anexar um PDF a uma tarefa e abri-lo.
- [ ] A chefia publica um aviso; um adjunto clica em "Ciente".
- [ ] Abrir o endereço numa janela anônima: só aparece o login.

---

## Atualizar o programa (quando houver versão nova)

1. No editor do Apps Script, substitua o conteúdo de **Código.gs** e de
   **Index** pelos novos e salve.
2. **Implantar → Gerenciar implantações → lápis (editar) → Versão: Nova
   versão → Implantar**. O endereço do app **não muda**.

Os dados ficam na planilha; atualizar o programa não apaga nada.

## Esqueceram a senha / ninguém consegue entrar

- **Um militar esqueceu a senha:** a chefia, em **Gerenciar → Pessoas →
  Editar → Gerar senha provisória**.
- **A chefia esqueceu a senha (ou não há chefia):** quem tem a conta da AQS
  abre a **planilha**, vai à aba **Usuarios**, clica numa célula da linha da
  pessoa e usa **AQS-NSP → Definir senha provisória**. Funciona sempre: é a
  chave reserva da AQS.
- Muitas senhas erradas seguidas bloqueiam aquele e-mail por 15 minutos.

## Cópia de segurança

Uma vez por mês: na planilha, **Arquivo → Fazer download → Microsoft Excel**
e guarde o arquivo na pasta da AQS. Os anexos ficam na pasta
**"AQS-NSP — Evidências (privado, não compartilhar)"** do Drive da conta.

## Quando alguém sai do HABE

- **Adjunto ou chefia:** em **Gerenciar → Pessoas**, desmarque "Ativo" ou
  **Excluir** (o histórico é mantido). Antes, passe as atividades dele a
  outra pessoa em **Gerenciar → Atividades**. Para trocar a chefia: cadastre
  a nova chefia (papel "Chefia"), e ela mesma ajusta a anterior.
- **Quem cuidava da parte técnica:** nada muda — tudo está na conta da AQS.
  Basta que a senha dessa conta continue guardada pela AQS.

## Limites (conta Google gratuita)

Pensado para uma equipe pequena. Anexos até **10 MB** cada (fotos do
celular são reduzidas automaticamente). As mudanças de outros aparelhos
aparecem em até **30 segundos**. Antes de usar com dados reais, confirme
com a TI do HABE se a conta Google institucional pode guardar esses dados
(LGPD) — e **nunca anexe documentos com identificação de pacientes**.
