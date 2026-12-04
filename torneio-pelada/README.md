# ⚽ Torneio da Pelada

Site estilo app para organizar um **campeonato de pelada de pontos corridos em 1 campo**, feito para usar no celular no dia do jogo.

- **Jogos** — tabela completa com horário de cada partida, agrupada por rodada. O próximo jogo aparece em destaque no topo, **com os nomes dos jogadores de cada time** e um botão ▶ pra iniciar o cronômetro sem abrir o placar.
- **Times e sorteio (já na primeira tela)** — cole a lista de jogadores presentes (um por linha ou separados por vírgula) ou adicione um a um, escolha **4 a 6 times** e toque em **🎰 Sortear times**. Regras: **até 36 jogadores** e **mínimo de 5 por time**; o sorteio é equilibrado (diferença máxima de 1 jogador — ex.: 33 jogadores em 6 times = 3 times com 6 e 3 com 5, sorteados ao acaso). Se faltar gente, o site avisa e sugere o número de times certo. Dá pra tirar/adicionar alguém de um time à mão, distribuir quem ficou "sem time" e sortear de novo.
- **Placar com artilharia** — toque no jogo e, em "Quem marcou?", **toque no nome de quem fez o gol** (o placar soma sozinho e aparece o chip do autor embaixo do time; × no chip tira aquele gol, − tira o último). Para **gol contra**, ligue o botão 🤚 e toque no jogador que marcou contra o próprio time. Reserva que não está na lista? Digite o nome em "Outro nome". Dá pra salvar e abrir o próximo jogo direto.
- **Artilharia** — aba **Tabela**: ranking de goleadores com o time de cada um (👑 artilheiro) e a lista de gols contra. Vai também no texto do WhatsApp e no relatório em PDF.
- **Cronômetro** — 8 minutos (configurável) com apito e vibração no fim; mantém a tela do celular ligada enquanto roda (quando o navegador permite) e marca o jogo como **AO VIVO**.
- **Classificação automática** — pontos, vitórias, empates, **gols marcados (GP), gols sofridos (GC) e saldo (SG)** de cada time, com destaque do **melhor ataque** e da **melhor defesa**; desempate por saldo → gols pró → confronto direto. Pódio com 🥇🥈🥉 e 🏆 campeão com confete.
- **Compartilhar** — manda a classificação, o próximo jogo com os jogadores e os times formatados para o WhatsApp (ou copia).
- **Finalizar torneio + relatório em PDF** — quando a pelada acaba, o botão **🏁 Finalizar torneio** (no aviso de campeão ou em **Mais**) gera um **PDF com a classificação final (GP, GC e SG), o campeão, melhor ataque e defesa, a artilharia (com gols contra), os jogadores de cada time e todos os resultados por rodada com os autores dos gols**, abre o compartilhar do celular (WhatsApp, e-mail…) — ou baixa o arquivo — e **zera tudo sozinho** para a próxima pelada. Deu arrependimento? O aviso tem **Desfazer** (10 s) e em **Mais** fica um **Restaurar último torneio finalizado**. Dá pra gerar só o PDF (**📄**) sem zerar, e **♻️ Zerar tudo** em **Mais** limpa o app a qualquer hora.
- **Backup** — exporta/importa um arquivo `.json`.
- **Ajustes** — nome do torneio, quantidade de times (4 a 6), nomes, horário de início, minutos por jogo, troca e pontuação. Avisa se a duração passa do tempo disponível.
- Instalável na tela inicial (PWA) e funciona offline depois da primeira abertura.

Tudo é **estático** (HTML + CSS + JavaScript puro, sem build, sem backend). Os dados ficam salvos no `localStorage` do navegador do aparelho que lança os placares.

## Como rodar localmente

Não precisa instalar nada. Qualquer servidor de arquivos estáticos serve:

```bash
cd torneio-pelada
python3 -m http.server 8080
# abra http://localhost:8080
```

## Publicar no GitHub

```bash
cd torneio-pelada
git init
git add .
git commit -m "Torneio da Pelada"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/torneio-pelada.git
git push -u origin main
```

## Publicar no Render

1. Crie a conta em [render.com](https://render.com) e conecte o GitHub.
2. **New + → Static Site** e escolha o repositório.
3. Preencha:
   - **Name**: `torneio-pelada` (vira `https://torneio-pelada.onrender.com`)
   - **Build Command**: deixe vazio (ou `echo ok`)
   - **Publish Directory**: `.`
4. **Create Static Site**. Em ~1 minuto fica no ar.

> Alternativa: como o repositório tem `render.yaml`, você pode usar **New + → Blueprint** e o Render cria o serviço sozinho.

> **Deu 404 no Render?** Provavelmente os arquivos estão dentro da pasta `torneio-pelada/` no repositório. Duas saídas: (a) no Render, **Settings → Build & Deploy → Publish Directory** = `torneio-pelada`; ou (b) no GitHub, mova os arquivos para a raiz do repositório.

## Alternativa: GitHub Pages

1. No repositório: **Settings → Pages**.
2. **Source**: *Deploy from a branch* → **Branch**: `main` / **(root)** → **Save**.
3. Fica em `https://SEU-USUARIO.github.io/torneio-pelada/`.

## Instalar no celular como app

Abra o site no Chrome (Android) → menu ⋮ → **Adicionar à tela inicial**. No iPhone (Safari): botão Compartilhar → **Adicionar à Tela de Início**.

## Estrutura

```
index.html             página única
styles.css             visual (cores em :root)
app.js                 lógica + interface (tabela, sorteio, placares, classificação, cronômetro, finalizar)
report.js              monta o relatório em PDF (classificação, times, resultados)
jspdf.umd.min.js   jsPDF 2.5.2 — gera o PDF no navegador, sem servidor
manifest.webmanifest   configuração PWA
icon.svg / icon-*.png  ícones
render.yaml            blueprint do Render
```

## Personalizar

- **Cores**: edite as variáveis no início de `styles.css` (`:root`).
- **Padrões** (times, horário, minutos): função `defaultState()` em `app.js`, ou use a aba **Mais** direto no site.
- **Quantidade de times**: 4 a 6, todos contra todos em 1 campo. Com número ímpar de times, cada rodada tem um time de folga.
- **Relatório em PDF**: layout em `report.js` (A4, fonte Helvetica, cores no topo do arquivo).
