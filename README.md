# Ebook Corrêa - Site de vendas

## Como rodar localmente
1. Instale Node.js (>=16)
2. Clone ou baixe os arquivos deste projeto
3. Instale dependências:
   ```bash
   npm init -y
   npm install express pdf-lib sqlite3 helmet express-rate-limit body-parser
   ```
4. Coloque seu PDF em `private_files/ebook_original.pdf`
5. Configure variáveis de ambiente:
   ```bash
   export ADMIN_TOKEN="uma_senha_segura"
   export PIX_KEY="13989029932"
   export PRICE_BRL="5.00"
   ```
6. Rode:
   ```bash
   node server.js
   ```
7. Acesse [http://localhost:3000](http://localhost:3000)

## Deploy no Render
- Crie conta em [https://render.com](https://render.com)
- Novo Web Service -> conecte GitHub ou faça upload do código
- Configure:
  - Ambiente: Node
  - Start command: `node server.js`
  - Variáveis de ambiente conforme acima
- Deploy -> o Render gera um link tipo: https://ebook-correa.onrender.com
