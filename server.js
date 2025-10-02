// server.js - Backend simples de vendas do Ebook Corrêa

const express = require('express');
const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const sqlite3 = require('sqlite3').verbose();
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const bodyParser = require('body-parser');

const app = express();
app.use(helmet());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(express.static('public'));

const limiter = rateLimit({ windowMs: 60*1000, max: 30 });
app.use(limiter);

const PORT = process.env.PORT || 3000;
const PIX_KEY = process.env.PIX_KEY || '13989029932';
const PRICE_BRL = process.env.PRICE_BRL || '5.00';
const EBOOK_ORIGINAL = path.join(__dirname, 'private_files', 'ebook_original.pdf');
const DOWNLOAD_TTL_MIN = Number(process.env.DOWNLOAD_TTL_MIN || 30);

const db = new sqlite3.Database('./orders.db');
db.serialize(()=>{
  db.run(`CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY, name TEXT, email TEXT, phone TEXT,
    status TEXT, created_at INTEGER, download_token TEXT, token_expiry INTEGER
  )`);
});

function newId(){ return crypto.randomBytes(8).toString('hex'); }

async function createWatermarkedPdf(originalPath, buyerName, orderId) {
  const existingPdfBytes = fs.readFileSync(originalPath);
  const pdfDoc = await PDFDocument.load(existingPdfBytes);
  const helv = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pages = pdfDoc.getPages();
  const now = new Date().toISOString();

  const watermarkText = `${buyerName} — Pedido ${orderId} — ${now}`;
  for (const page of pages) {
    const { width, height } = page.getSize();
    page.drawText(watermarkText, {
      x: 40, y: 20, size: 8, font: helv,
      color: rgb(0.5,0.5,0.5), opacity: 0.6
    });
    page.drawText(watermarkText, {
      x: width/2 - 200, y: height/2, size: 36, font: helv,
      color: rgb(0.8,0.8,0.8), opacity: 0.08,
      rotate: { type: 'degrees', angle: -35 }
    });
  }
  const pdfBytes = await pdfDoc.save();
  return pdfBytes;
}

app.post('/api/create-order', (req, res) => {
  const { name, email, phone } = req.body;
  if(!name || !email) return res.status(400).json({error:'Nome e email obrigatórios'});
  const id = newId();
  const created_at = Date.now();
  db.run(`INSERT INTO orders (id,name,email,phone,status,created_at) VALUES (?,?,?,?,?,?)`,
    [id,name,email,phone||'', 'PENDING', created_at], (err)=>{
      if(err) return res.status(500).json({error:'Erro no banco'});
      return res.json({
        orderId: id,
        amount: PRICE_BRL,
        pixKey: PIX_KEY,
        instructions: `Pague R$ ${PRICE_BRL} via PIX para a chave ${PIX_KEY}. Após pago, aguarde confirmação.`,
      });
  });
});

const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'troque_este_token';

app.post('/api/admin/confirm-payment', async (req, res) => {
  const { orderId, adminToken } = req.body;
  if(adminToken !== ADMIN_TOKEN) return res.status(401).json({error:'Não autorizado'});
  db.get('SELECT * FROM orders WHERE id=?', [orderId], async (err,row)=>{
    if(err || !row) return res.status(404).json({error:'Pedido não encontrado'});
    if(row.status === 'PAID') return res.json({ok:true, message:'Já pago'});

    const buyerName = row.name || 'Comprador';
    const pdfBytes = await createWatermarkedPdf(EBOOK_ORIGINAL, buyerName, orderId);
    const outDir = path.join(__dirname,'private_files','outgoing');
    if(!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive:true });
    const outPath = path.join(outDir, `${orderId}.pdf`);
    fs.writeFileSync(outPath, pdfBytes);

    const token = crypto.randomBytes(18).toString('hex');
    const expiry = Date.now() + DOWNLOAD_TTL_MIN*60*1000;
    db.run(`UPDATE orders SET status=?, download_token=?, token_expiry=? WHERE id=?`,
      ['PAID', token, expiry, orderId], (uerr)=>{
        if(uerr) return res.status(500).json({error:'Erro update'});
        return res.json({ok:true, downloadLink:`/download/${token}`, expiresAt: new Date(expiry).toISOString()});
    });
  });
});

app.get('/download/:token', (req, res)=>{
  const token = req.params.token;
  db.get('SELECT * FROM orders WHERE download_token=?', [token], (err,row)=>{
    if(err || !row) return res.status(404).send('Link inválido');
    if(row.token_expiry < Date.now()) return res.status(410).send('Link expirado');
    const filePath = path.join(__dirname,'private_files','outgoing', `${row.id}.pdf`);
    if(!fs.existsSync(filePath)) return res.status(404).send('Arquivo não encontrado');
    db.run(`UPDATE orders SET download_token=NULL WHERE id=?`, [row.id], ()=>{});
    res.setHeader('Content-Disposition', `attachment; filename="ebook_${row.id}.pdf"`);
    res.sendFile(filePath);
  });
});

app.listen(PORT, ()=>console.log(`Servidor rodando na porta ${PORT}`));
