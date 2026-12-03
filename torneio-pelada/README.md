# ⚽ Torneio da Pelada

Site estilo app para organizar um **campeonato de pelada de pontos corridos em 1 campo**, feito para usar no celular no dia do jogo.

- **Jogos** — tabela completa com horário de cada partida, agrupada por rodada, com o próximo jogo destacado.
- **Placar em 2 toques** — toque no jogo, use os botões − / + e salve. Dá pra salvar e abrir o próximo jogo direto.
- **Cronômetro** — 8 minutos (configurável) com apito e vibração no fim, direto na tela do placar.
- **Classificação automática** — pontos, vitórias, empates, saldo; desempate por saldo → gols pró → confronto direto. Líder destacado e 🏆 campeão com confete.
- **Compartilhar** — manda a classificação formatada para o WhatsApp (ou copia).
- **Backup** — exporta/importa um arquivo `.json`.
- **Ajustes** — nome do torneio, quantidade de times (4 a 10), nomes, horário de início, minutos por jogo, troca e pontuação. Avisa se a duração passa do tempo disponível.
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
app.js                 lógica + interface (tabela, placares, classificação)
manifest.webmanifest   configuração PWA
icon.svg / icon-*.png  ícones
render.yaml            blueprint do Render
```

## Personalizar

- **Cores**: edite as variáveis no início de `styles.css` (`:root`).
- **Padrões** (times, horário, minutos): função `defaultState()` em `app.js`, ou use a aba **Mais** direto no site.
- **Quantidade de times**: 4 a 10, todos contra todos em 1 campo. Com número ímpar de times, cada rodada tem um time de folga.
