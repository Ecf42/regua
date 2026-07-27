import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend,
  LineChart, Line
} from "recharts";

/* ══════════════════════════════════════════════════════════════
   CONSTANTES
   ══════════════════════════════════════════════════════════════ */

const CATEGORIAS = [
  "Moradia", "Mercado", "Transporte", "Alimentação fora", "Saúde",
  "Educação", "Assinaturas", "Compras", "Lazer", "Viagem",
  "Contas e serviços", "Pets", "Taxas e juros", "Outros"
];

const PALETA = [
  "#17202E", "#2E4258", "#46647F", "#5E7C9B", "#7C9AB4",
  "#16624F", "#2A8467", "#4FA383", "#B0741A", "#C99544",
  "#A8194B", "#C4416E", "#D97D9C", "#6E5A8C"
];

const COR_CAT = Object.fromEntries(CATEGORIAS.map((c, i) => [c, PALETA[i % PALETA.length]]));

/* ── categorização local, sem IA — por palavra-chave ──
   Testado em ordem; a primeira regra que bater vence.
   O usuário sempre pode corrigir na tabela depois. */
const REGRAS_CATEGORIA = [
  // pets primeiro: "Petlove" contém "love", e gasto com pet costuma ser volumoso
  [/PETLOVE|PET\s?LOVE|PETSHOP|PET\s?SHOP|VETERINARI|COBASI|PETZ\b|PETISTRO|PETZDOLL|ZEEDOG|DOG\s?HERO/, "Pets", "essencial"],
  [/UBER\s?EATS|IFOOD|RAPPI|99\s?FOOD|JAMES DELIVERY|AIQFOME|ZE\s?DELIVERY|ZÉ\s?DELIVERY/, "Alimentação fora", "superfluo"],
  [/RESTAURANTE|LANCHONETE|PIZZARIA|HAMBURGUER|BURGER|CAFETERIA|STARBUCKS|PADARIA|BAR\b|BOTECO|CHURRASCARIA|SUSHI|TEMAKI|ACAI|SORVETE/, "Alimentação fora", "variavel"],
  [/MERCADO EXTRA|SUPERMERCADO|HORTIFRUTI|CARREFOUR|PAO DE ACUCAR|ASSAI|ATACADAO|SACOLAO|FRIGORIFICO|ACOUGUE|EMPORIO|EMPORIOG|ALIMENTOS|BOM TRIGO|CENTERFRIOS|QUITANDA|HIPERMERCADO/, "Mercado", "essencial"],
  [/UBER\b|99POP|99TAXI|TAXI|METRO\b|BILHETE UNICO|ESTACIONAMENTO|PEDAGIO|SEM PARAR|CONECTCAR|CABIFY|BLABLACAR/, "Transporte", "variavel"],
  [/POSTO\b|IPIRANGA|SHELL|PETROBRAS|COMBUSTIVEL|GASOLINA|ALCOOL\b/, "Transporte", "essencial"],
  [/FARMACIA|DROGARIA|DROGASIL|PACHECO|\bRAIA\b|PANVEL|RD SAUDE|PAGUE MENOS|NISSEI/, "Saúde", "essencial"],
  [/HOSPITAL|CLINICA|LABORATORIO|PLANO DE SAUDE|UNIMED|AMIL|CONSULTA|DENTISTA|PSICOLOG|FISIOTERAP/, "Saúde", "essencial"],
  [/FACULDADE|UNIVERSIDADE|MENSALIDADE|CURSO\b|UDEMY|ALURA|COURSERA|ESCOLA\b|COLEGIO|LIVRARIA/, "Educação", "essencial"],
  [/NETFLIX|SPOTIFY|DISNEY|\bHBO\b|PRIME VIDEO|YOUTUBE|AMAZON PRIME|APPLE MUSIC|APPLE TV|DEEZER|ICLOUD|GOOGLE ONE|CHATGPT|OPENAI|CLAUDE|GAME PASS|PLAYSTATION PLUS|NUCEL|NU SEGURO|SEGURO CELULAR|ASSINATURA/, "Assinaturas", "superfluo"],
  [/CINEMA|INGRESSO|SYMPLA|SHOW\b|TEATRO|STEAM\b|EPIC GAMES|RIOT GAMES|NINTENDO|BOLICHE|PARQUE\b/, "Lazer", "superfluo"],
  // marketplaces: compra por impulso mora aqui, por isso "supérfluo" como palpite inicial
  [/MERCADOLIVRE|MERCADO\s?LIVRE|MERCADOL|MELIMAIS|AMAZON|AMAZONMKTPLC|SHOPEE|SHEIN|ALIEXPRESS|TEMU|MAGAZINE\s?LUIZA|MAGALU|AMERICANAS|CASAS BAHIA/, "Compras", "superfluo"],
  [/OBOTICARIO|BOTICARIO|NATURA|AVON|SEPHORA|MANICURE|CABELEIREIRO|SALAO\b|BARBEARIA|RENNER|C&A|RIACHUELO|ZARA|NIKE|ADIDAS|CENTAURO|TENNIS/, "Compras", "variavel"],
  [/HOTEL|POUSADA|AIRBNB|BOOKING|\bCVC\b|LATAM|GOL LINHAS|AZUL LINHAS|DECOLAR|123MILHAS|MAXMILHAS/, "Viagem", "variavel"],
  [/CONDOMINIO|ALUGUEL|IMOBILIARIA|LEROY|TELHANORTE|CONSTRUCAO/, "Moradia", "essencial"],
  [/\bLUZ\b|ENEL|CPFL|CEMIG|LIGHT SA|COPEL|COELBA|SABESP|COPASA|CEDAE|SANEPAR|VIVO\b|CLARO\b|\bTIM\b|\bOI\b|NET SERVICOS|ALGAR|COMGAS|GAS NATURAL/, "Contas e serviços", "essencial"],
  [/JUROS|MULTA\b|ENCARGOS|IOF\b|ANUIDADE|ROTATIVO|PARCELAMENTO DE FATURA/, "Taxas e juros", "essencial"],
];

/* Faturas trazem o nome do meio de pagamento colado no do lojista:
   "Pag*Steam", "Ec *Melimais", "Dl*Google Claude", "Amazonmktplc*Gerlachco",
   "Keetabr*Yk Alimentos L". O que interessa é o que vem depois do "*".
   Também remove sufixos de parcela e do meio de pagamento. */
function limparDescricao(m) {
  let s = (m || "").trim();
  s = s.replace(/\s*[-–]\s*(Parcela\s*)?\d+\s*\/\s*\d+\s*$/i, "");
  s = s.replace(/\s*[-–]\s*(NuPay|PicPay|PagSeguro|Mercado\s?Pago)\s*$/i, "");
  const partes = s.split("*");
  if (partes.length > 1) {
    const cauda = partes[partes.length - 1].trim();
    const cabeca = partes[0].trim();
    // só descarta o prefixo se ele parecer gateway (curto) e a cauda tiver conteúdo
    if (cauda.length >= 3 && cabeca.length <= 14) s = cauda;
    else s = s.replace(/\*/g, " ");
  }
  return s.replace(/\s{2,}/g, " ").trim();
}

/* "Parcela 3/10" ou "- 2/3" → {atual:3, total:10} */
function extrairParcela(m) {
  const r = (m || "").match(/(?:Parcela\s*)?(\d{1,2})\s*\/\s*(\d{1,2})\s*$/i);
  if (!r) return null;
  const atual = parseInt(r[1]), total = parseInt(r[2]);
  if (!total || atual > total || total > 48) return null;
  return { atual, total };
}

function localCategorize(descricao) {
  // categoriza pelo nome limpo E pelo original (o prefixo às vezes tem a dica)
  const limpo = limparDescricao(descricao).toUpperCase();
  const bruto = (descricao || "").toUpperCase();
  for (const [re, categoria, tipo] of REGRAS_CATEGORIA) {
    if (re.test(limpo) || re.test(bruto)) return { categoria, tipo };
  }
  return { categoria: "Outros", tipo: "variavel" };
}

/* ── parsers locais, sem IA ── */
function parseDataLivre(s) {
  if (!s) return "";
  s = s.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) {
    let dd = m[1], mm = m[2], aa = m[3];
    if (aa.length === 2) aa = "20" + aa;
    return `${aa}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  }
  m = s.match(/^(\d{8})/);
  if (m) return `${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6, 8)}`;
  return "";
}

function dividirCSV(linha) {
  const sep = (linha.match(/;/g) || []).length > (linha.match(/,/g) || []).length ? ";" : ",";
  const campos = [];
  let atual = "", aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') aspas = !aspas;
    else if (c === sep && !aspas) { campos.push(atual.trim()); atual = ""; }
    else atual += c;
  }
  campos.push(atual.trim());
  return campos.map((c) => c.replace(/^"|"$/g, ""));
}

function parseCSVLocal(texto) {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (linhas.length === 0) return [];
  const header = dividirCSV(linhas[0]).map((h) => h.toLowerCase());
  const temCabecalho = header.some((h) => /data|date|descri|hist|title|valor|amount|value/.test(h));

  const idxData = header.findIndex((h) => /data|date/.test(h));
  const idxDesc = header.findIndex((h) => /descri|hist|title|estabelecimento|memo/.test(h));
  const idxValor = header.findIndex((h) => /valor|amount|value/.test(h));

  const corpo = temCabecalho ? linhas.slice(1) : linhas;
  const out = [];
  for (const linha of corpo) {
    const campos = dividirCSV(linha);
    if (campos.length < 2) continue;

    let data = "", desc = "", valorTxt = "";
    if (temCabecalho && idxValor !== -1) {
      data = campos[idxData] || "";
      desc = campos[idxDesc] || "";
      valorTxt = campos[idxValor] || "";
    } else {
      const iValor = campos.findIndex((c, i) => i > 0 && /^-?\d{1,3}(\.\d{3})*(,\d{2})?$|^-?\d+([.,]\d{1,2})?$/.test(c));
      const iData = campos.findIndex((c) => /^\d{4}-\d{2}-\d{2}|^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/.test(c));
      valorTxt = iValor !== -1 ? campos[iValor] : campos[campos.length - 1];
      data = iData !== -1 ? campos[iData] : "";
      desc = campos.filter((_, i) => i !== iValor && i !== iData).join(" ").trim();
    }

    const valor = num(valorTxt);
    if (!valor) continue;
    const { categoria, tipo } = localCategorize(desc);
    out.push({ data: parseDataLivre(data), descricao: limparDescricao(desc) || "Lançamento", valor: Math.abs(valor), categoria, tipo, parcela: extrairParcela(desc) });
  }
  return out;
}

function parseOFXLocal(texto) {
  const blocos = texto.match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/gi) || texto.match(/<STMTTRN>[\s\S]*?(?=<STMTTRN>|<\/BANKTRANLIST|<\/CCSTMTRS|$)/gi) || [];
  const debitos = [], estornos = [];

  for (const b of blocos) {
    const tp = (b.match(/<TRNTYPE>([^\s<]+)/i) || [])[1] || "";
    const dt = (b.match(/<DTPOSTED>([^\s<]+)/i) || [])[1] || "";
    const amt = (b.match(/<TRNAMT>([^\s<]+)/i) || [])[1] || "";
    const memo = ((b.match(/<MEMO>([^\r\n<]+)/i) || [])[1] || (b.match(/<NAME>([^\r\n<]+)/i) || [])[1] || "").trim();
    const valor = parseFloat(amt.replace(",", "."));
    if (!valor) continue;

    // crédito: ou é o pagamento da fatura anterior (ignora) ou é estorno (abate o débito)
    if (/^CREDIT$/i.test(tp) || valor > 0) {
      if (!/pagamento recebido|pagamento de fatura|saldo anterior/i.test(memo)) {
        estornos.push({ valor: Math.abs(valor), chave: limparDescricao(memo).toUpperCase() });
      }
      continue;
    }

    const { categoria, tipo } = localCategorize(memo);
    debitos.push({
      data: parseDataLivre(dt),
      descricao: limparDescricao(memo) || "Lançamento",
      original: memo,
      valor: Math.abs(valor),
      categoria, tipo,
      parcela: extrairParcela(memo)
    });
  }

  // um estorno cancela o débito de mesmo valor e mesmo estabelecimento
  for (const est of estornos) {
    const i = debitos.findIndex(
      (d) => Math.abs(d.valor - est.valor) < 0.01 && d.descricao.toUpperCase() === est.chave
    );
    if (i !== -1) debitos.splice(i, 1);
  }
  return debitos;
}

function parseTextoLocal(texto) {
  const out = [];
  const linhas = texto.split(/\r?\n/);
  for (const linha of linhas) {
    const m = linha.match(/^\s*(\d{1,2}[\/\-.]\d{1,2}(?:[\/\-.]\d{2,4})?)?\s*(.+?)\s+(-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+\.\d{2})\s*$/);
    if (!m) continue;
    const data = m[1], desc = m[2], valorTxt = m[3];
    const valor = num(valorTxt);
    if (!valor || /pagamento|saldo anterior|total da fatura|limite dispon/i.test(desc)) continue;
    const { categoria, tipo } = localCategorize(desc);
    out.push({ data: parseDataLivre(data || ""), descricao: limparDescricao(desc), valor: Math.abs(valor), categoria, tipo, parcela: extrairParcela(desc) });
  }
  return out;
}

const TIPOS = [
  { id: "essencial", label: "Essencial" },
  { id: "variavel", label: "Variável" },
  { id: "superfluo", label: "Supérfluo" }
];

// Tabela regressiva de IR sobre renda fixa (vigente em jul/2026)
const aliquotaIR = (dias) =>
  dias <= 180 ? 0.225 : dias <= 360 ? 0.20 : dias <= 720 ? 0.175 : 0.15;

// INSS 2026 — ESTIMATIVA. Os valores são editáveis no app.
const FAIXAS_INSS = [
  { ate: 1621.00, aliq: 0.075 },
  { ate: 2983.00, aliq: 0.09 },
  { ate: 4475.00, aliq: 0.12 },
  { ate: 8712.00, aliq: 0.14 }
];
const FAIXAS_IRRF = [
  { ate: 2824.00, aliq: 0, ded: 0 },
  { ate: 2826.65, aliq: 0.075, ded: 211.92 },
  { ate: 3751.05, aliq: 0.15, ded: 394.16 },
  { ate: 4664.68, aliq: 0.225, ded: 675.49 },
  { ate: Infinity, aliq: 0.275, ded: 908.73 }
];

const ESTADO_INICIAL = {
  salarioBruto: 0,
  outrasRendas: 0,
  descontos: [
    { id: "d1", nome: "INSS", modo: "valor", valor: 0 },
    { id: "d2", nome: "IRRF", modo: "valor", valor: 0 },
    { id: "d3", nome: "Plano de saúde / VT / VR", modo: "valor", valor: 0 }
  ],
  fixos: [
    { id: "f1", nome: "Aluguel ou financiamento", modo: "valor", valor: 0, categoria: "Moradia" },
    { id: "f2", nome: "Condomínio, luz, água", modo: "valor", valor: 0, categoria: "Contas e serviços" },
    { id: "f3", nome: "Internet e celular", modo: "valor", valor: 0, categoria: "Contas e serviços" }
  ],
  lancamentos: [],
  selic: 14.25,
  cdi: 14.15,
  poupancaAA: 6.17,
  pctCDB: 105,
  pctLCI: 92,
  tesouroTaxa: 14.05,
  aporteManual: null,
  prazo: 36,
  inicial: 0,
  meta: { nome: "", valor: 0, meses: 12 }
};

/* ══════════════════════════════════════════════════════════════
   HELPERS
   ══════════════════════════════════════════════════════════════ */

const brl = (v) =>
  (isFinite(v) ? v : 0).toLocaleString("pt-BR", {
    style: "currency", currency: "BRL", maximumFractionDigits: 2
  });
const brlCurto = (v) =>
  Math.abs(v) >= 1000
    ? "R$ " + (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "k"
    : brl(v);
const pct = (v) => (isFinite(v) ? v : 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
const uid = () => Math.random().toString(36).slice(2, 9);
const num = (v) => {
  const n = parseFloat(String(v).replace(/\./g, "").replace(",", "."));
  return isFinite(n) ? n : 0;
};

function calcINSS(bruto) {
  let imposto = 0, anterior = 0;
  for (const f of FAIXAS_INSS) {
    if (bruto > anterior) {
      imposto += (Math.min(bruto, f.ate) - anterior) * f.aliq;
      anterior = f.ate;
    }
  }
  return Math.round(imposto * 100) / 100;
}
function calcIRRF(base) {
  for (const f of FAIXAS_IRRF) {
    if (base <= f.ate) return Math.max(0, Math.round((base * f.aliq - f.ded) * 100) / 100);
  }
  return 0;
}

function simular({ inicial, aporte, meses, taxaAnual, isento }) {
  const r = Math.pow(1 + taxaAnual / 100, 1 / 12) - 1;
  const serie = [];
  for (let t = 0; t <= meses; t++) {
    let bruto = inicial * Math.pow(1 + r, t);
    let ir = isento ? 0 : Math.max(0, bruto - inicial) * aliquotaIR(t * 30);
    let aportado = inicial;
    for (let i = 1; i <= t; i++) {
      const n = t - i + 1;
      const v = aporte * Math.pow(1 + r, n);
      bruto += v;
      aportado += aporte;
      if (!isento) ir += (v - aporte) * aliquotaIR(n * 30);
    }
    serie.push({ mes: t, bruto, ir, liquido: bruto - ir, aportado });
  }
  return serie;
}

/* ══════════════════════════════════════════════════════════════
   ESTILO
   ══════════════════════════════════════════════════════════════ */

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800&family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap');

.orc *, .orc *::before, .orc *::after { box-sizing: border-box; }
.orc {
  --papel:#E9ECEF; --ficha:#FDFDFC; --tinta:#17202E; --tinta2:#4A5A6E;
  --pauta:#CBD4DC; --carimbo:#A8194B; --verde:#16624F; --ambar:#B0741A; --aco:#5E7C9B;
  background: var(--papel); color: var(--tinta);
  font-family: 'IBM Plex Sans', system-ui, sans-serif;
  min-height:100vh; padding: 0 0 64px;
}
.orc .wrap { max-width: 1120px; margin: 0 auto; padding: 0 18px; }

.orc .topo {
  border-bottom:1px solid var(--pauta); background:var(--ficha);
  position:sticky; top:0; z-index:20;
}
.orc .topo-in { display:flex; align-items:baseline; gap:12px; padding:14px 18px; max-width:1120px; margin:0 auto; }
.orc .marca {
  font-family:'Archivo',sans-serif; font-weight:800; font-size:19px;
  letter-spacing:-0.03em; text-transform:uppercase;
}
.orc .marca span { color: var(--carimbo); }
.orc .selo {
  margin-left:auto; font-family:'IBM Plex Mono',monospace; font-size:11px;
  color:var(--tinta2); letter-spacing:0.04em;
}

/* ── régua do salário: o elemento-assinatura ── */
.orc .regua-painel {
  background:var(--ficha); border:1px solid var(--pauta); border-radius:3px;
  margin:18px 0; padding:20px 20px 16px;
  background-image: repeating-linear-gradient(to bottom, transparent 0 27px, #EDF1F4 27px 28px);
}
.orc .eyebrow {
  font-family:'IBM Plex Mono',monospace; font-size:10.5px; letter-spacing:0.14em;
  text-transform:uppercase; color:var(--tinta2); margin:0 0 12px;
}
.orc .regua { display:flex; height:44px; border:1px solid var(--tinta); border-radius:2px; overflow:hidden; }
.orc .seg { position:relative; transition:width .45s cubic-bezier(.4,0,.2,1); min-width:0; }
.orc .seg-fixo { background:var(--tinta); }
.orc .seg-var { background:var(--aco); }
.orc .seg-sup {
  background:var(--carimbo);
  background-image:repeating-linear-gradient(45deg, rgba(255,255,255,.22) 0 4px, transparent 4px 9px);
}
.orc .seg-sobra {
  background:#EAF3EF;
  background-image:repeating-linear-gradient(45deg, rgba(22,98,79,.16) 0 2px, transparent 2px 8px);
  border-left:1px dashed var(--verde);
}
.orc .seg-estouro {
  background:#7A0F36;
  background-image:repeating-linear-gradient(-45deg, rgba(255,255,255,.3) 0 3px, transparent 3px 8px);
}
.orc .legenda { display:flex; flex-wrap:wrap; gap:6px 22px; margin-top:12px; }
.orc .leg { display:flex; align-items:center; gap:7px; font-size:12.5px; color:var(--tinta2); }
.orc .leg b { font-family:'IBM Plex Mono',monospace; color:var(--tinta); font-weight:600; }
.orc .swatch { width:11px; height:11px; border-radius:1px; flex:none; }

.orc .sobra-linha { display:flex; align-items:flex-end; gap:14px; margin-top:18px; flex-wrap:wrap; }
.orc .sobra-num {
  font-family:'Archivo',sans-serif; font-weight:800; font-size:38px; letter-spacing:-0.035em; line-height:.95;
}
.orc .sobra-num.pos { color:var(--verde); }
.orc .sobra-num.neg { color:var(--carimbo); }
.orc .sobra-txt { font-size:13px; color:var(--tinta2); padding-bottom:3px; max-width:460px; }

/* ── navegação ── */
.orc .abas { display:flex; gap:2px; overflow-x:auto; border-bottom:1px solid var(--pauta); margin-bottom:22px; }
.orc .aba {
  font-family:'Archivo',sans-serif; font-weight:700; font-size:12.5px; letter-spacing:0.02em;
  text-transform:uppercase; padding:11px 15px; border:none; background:none; cursor:pointer;
  color:var(--tinta2); border-bottom:2px solid transparent; white-space:nowrap;
}
.orc .aba:hover { color:var(--tinta); }
.orc .aba[aria-selected="true"] { color:var(--tinta); border-bottom-color:var(--carimbo); }
.orc .aba:focus-visible { outline:2px solid var(--carimbo); outline-offset:-2px; }

/* ── cartões ── */
.orc .grade { display:grid; gap:16px; }
.orc .g2 { grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); }
.orc .g3 { grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); }
.orc .card { background:var(--ficha); border:1px solid var(--pauta); border-radius:3px; padding:18px; }
.orc .card h3 {
  font-family:'Archivo',sans-serif; font-size:14px; font-weight:700; letter-spacing:-0.01em;
  margin:0 0 4px;
}
.orc .card .sub { font-size:12.5px; color:var(--tinta2); margin:0 0 14px; line-height:1.5; }

.orc .kpi { background:var(--ficha); border:1px solid var(--pauta); border-radius:3px; padding:15px 16px; }
.orc .kpi .rot { font-family:'IBM Plex Mono',monospace; font-size:10.5px; letter-spacing:0.1em; text-transform:uppercase; color:var(--tinta2); }
.orc .kpi .val { font-family:'Archivo',sans-serif; font-weight:700; font-size:23px; letter-spacing:-0.03em; margin-top:5px; }
.orc .kpi .nota { font-size:11.5px; color:var(--tinta2); margin-top:3px; }

/* ── formulários ── */
.orc label.f { display:block; font-size:12px; color:var(--tinta2); margin-bottom:5px; }
.orc input, .orc select, .orc textarea {
  font-family:'IBM Plex Mono',monospace; font-size:14px; color:var(--tinta);
  background:#fff; border:1px solid var(--pauta); border-radius:2px; padding:8px 10px; width:100%;
}
.orc select, .orc textarea { font-family:'IBM Plex Sans',sans-serif; }
.orc input:focus, .orc select:focus, .orc textarea:focus { outline:2px solid var(--aco); outline-offset:-1px; border-color:var(--aco); }
.orc .linha-item { display:grid; grid-template-columns:1fr 118px 92px 30px; gap:8px; align-items:center; margin-bottom:8px; }
@media (max-width:560px){ .orc .linha-item { grid-template-columns:1fr 100px 78px 28px; } }

.orc button.b {
  font-family:'Archivo',sans-serif; font-weight:700; font-size:12.5px; letter-spacing:0.02em;
  padding:9px 15px; border-radius:2px; cursor:pointer; border:1px solid var(--tinta);
  background:var(--tinta); color:#fff;
}
.orc button.b.ghost { background:transparent; color:var(--tinta); }
.orc button.b.carimbo { background:var(--carimbo); border-color:var(--carimbo); }
.orc button.b:disabled { opacity:.45; cursor:not-allowed; }
.orc button.b:hover:not(:disabled) { filter:brightness(1.15); }
.orc button.x {
  border:none; background:none; color:var(--tinta2); cursor:pointer; font-size:17px; line-height:1; padding:4px;
}
.orc button.x:hover { color:var(--carimbo); }

/* ── tabelas ── */
.orc .tab { width:100%; border-collapse:collapse; font-size:13px; }
.orc .tab th {
  font-family:'IBM Plex Mono',monospace; font-size:10.5px; letter-spacing:0.09em; text-transform:uppercase;
  color:var(--tinta2); text-align:left; padding:8px 8px; border-bottom:1px solid var(--tinta); font-weight:500;
}
.orc .tab td { padding:7px 8px; border-bottom:1px solid #E6EBEF; vertical-align:middle; }
.orc .tab td.n, .orc .tab th.n { text-align:right; font-family:'IBM Plex Mono',monospace; }
.orc .tab tr:hover td { background:#F4F7F9; }
.orc .rolagem { overflow-x:auto; }

.orc .chip {
  display:inline-flex; align-items:center; gap:5px; font-size:11px; padding:2px 7px;
  border-radius:2px; font-family:'IBM Plex Mono',monospace; white-space:nowrap;
}
.orc .chip.essencial { background:#E7EEF3; color:#2E4258; }
.orc .chip.variavel { background:#EAF0F5; color:#5E7C9B; }
.orc .chip.superfluo { background:#FBE8EF; color:var(--carimbo); }

.orc .seg-btns { display:inline-flex; border:1px solid var(--pauta); border-radius:2px; overflow:hidden; }
.orc .seg-btns button {
  border:none; background:#fff; font-size:11px; padding:4px 8px; cursor:pointer;
  font-family:'IBM Plex Mono',monospace; color:var(--tinta2);
}
.orc .seg-btns button[data-on="1"] { background:var(--tinta); color:#fff; }

.orc .dropzone {
  border:1.5px dashed var(--aco); border-radius:3px; padding:26px 18px; text-align:center;
  background:#F3F7FA; cursor:pointer;
}
.orc .dropzone:hover { background:#EDF3F8; border-color:var(--tinta); }
.orc .dropzone strong { font-family:'Archivo',sans-serif; font-size:14px; display:block; margin-bottom:4px; }
.orc .dropzone span { font-size:12px; color:var(--tinta2); }

.orc .aviso { border-left:3px solid var(--ambar); background:#FBF6EC; padding:11px 13px; font-size:12.5px; line-height:1.55; border-radius:0 2px 2px 0; }
.orc .alerta { border-left:3px solid var(--carimbo); background:#FCEDF2; padding:11px 13px; font-size:12.5px; line-height:1.55; border-radius:0 2px 2px 0; }
.orc .ok { border-left:3px solid var(--verde); background:#ECF4F1; padding:11px 13px; font-size:12.5px; line-height:1.55; border-radius:0 2px 2px 0; }

.orc ol.passos { list-style:none; counter-reset:p; padding:0; margin:0; }
.orc ol.passos li {
  counter-increment:p; display:flex; gap:14px; padding:13px 0; border-bottom:1px solid #E6EBEF;
}
.orc ol.passos li::before {
  content:counter(p,decimal-leading-zero);
  font-family:'IBM Plex Mono',monospace; font-size:12px; color:var(--carimbo);
  font-weight:600; flex:none; padding-top:1px;
}
.orc ol.passos b { display:block; font-family:'Archivo',sans-serif; font-size:13.5px; margin-bottom:3px; }
.orc ol.passos p { margin:0; font-size:12.5px; color:var(--tinta2); line-height:1.55; }

.orc .barra-meta { height:8px; background:#DDE4EA; border-radius:2px; overflow:hidden; margin:8px 0 4px; }
.orc .barra-meta i { display:block; height:100%; background:var(--verde); transition:width .5s; }

.orc .rodape { font-size:11.5px; color:var(--tinta2); line-height:1.6; margin-top:26px; padding-top:16px; border-top:1px solid var(--pauta); }

@media (prefers-reduced-motion: reduce) { .orc * { transition:none !important; } }
`;

/* ══════════════════════════════════════════════════════════════
   COMPONENTES AUXILIARES
   ══════════════════════════════════════════════════════════════ */

function Kpi({ rot, val, nota, cor }) {
  return (
    <div className="kpi">
      <div className="rot">{rot}</div>
      <div className="val" style={cor ? { color: cor } : undefined}>{val}</div>
      {nota && <div className="nota">{nota}</div>}
    </div>
  );
}

function ListaItens({ itens, setItens, base, comCategoria }) {
  const upd = (id, campo, v) =>
    setItens(itens.map((i) => (i.id === id ? { ...i, [campo]: v } : i)));
  return (
    <div>
      {itens.map((it) => (
        <div className="linha-item" key={it.id}>
          <input
            value={it.nome}
            onChange={(e) => upd(it.id, "nome", e.target.value)}
            placeholder="Descrição"
            aria-label="Nome"
          />
          <input
            type="number" min="0" step="0.01" value={it.valor || ""}
            onChange={(e) => upd(it.id, "valor", num(e.target.value))}
            placeholder="0,00" aria-label="Valor"
          />
          <div className="seg-btns" role="group">
            <button data-on={it.modo === "valor" ? 1 : 0} onClick={() => upd(it.id, "modo", "valor")}>R$</button>
            <button data-on={it.modo === "pct" ? 1 : 0} onClick={() => upd(it.id, "modo", "pct")}>%</button>
          </div>
          <button className="x" onClick={() => setItens(itens.filter((i) => i.id !== it.id))} aria-label="Remover">×</button>
        </div>
      ))}
      <button
        className="b ghost"
        onClick={() => setItens([...itens, { id: uid(), nome: "", modo: "valor", valor: 0, categoria: comCategoria ? "Outros" : undefined }])}
      >
        + Adicionar linha
      </button>
      <div style={{ fontSize: 12, color: "var(--tinta2)", marginTop: 10 }}>
        Em <b>%</b>, o valor é calculado sobre {base}.
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════
   APP
   ══════════════════════════════════════════════════════════════ */

export default function App() {
  const [e, setE] = useState(ESTADO_INICIAL);
  const [aba, setAba] = useState("renda");
  const [carregado, setCarregado] = useState(false);
  const [salvo, setSalvo] = useState("");
  const set = (k, v) => setE((p) => ({ ...p, [k]: v }));

  /* ── persistência ── */
  useEffect(() => {
    (async () => {
      try {
        const r = await window.storage.get("financas:v1");
        if (r?.value) setE({ ...ESTADO_INICIAL, ...JSON.parse(r.value) });
      } catch { /* primeira visita */ }
      setCarregado(true);
    })();
  }, []);

  useEffect(() => {
    if (!carregado) return;
    const t = setTimeout(async () => {
      try {
        await window.storage.set("financas:v1", JSON.stringify(e));
        setSalvo("salvo " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
      } catch { setSalvo("não foi possível salvar"); }
    }, 700);
    return () => clearTimeout(t);
  }, [e, carregado]);

  /* ── cálculos ── */
  const valorDe = (it, base) => (it.modo === "pct" ? (base * (it.valor || 0)) / 100 : it.valor || 0);

  const bruto = e.salarioBruto + e.outrasRendas;
  const totalDescontos = e.descontos.reduce((s, d) => s + valorDe(d, bruto), 0);
  const liquido = Math.max(0, bruto - totalDescontos);
  const totalFixos = e.fixos.reduce((s, f) => s + valorDe(f, liquido), 0);

  const lanc = e.lancamentos.filter((l) => l.valor > 0);
  const totalFatura = lanc.reduce((s, l) => s + l.valor, 0);
  const porTipo = useMemo(() => {
    const o = { essencial: 0, variavel: 0, superfluo: 0 };
    lanc.forEach((l) => { o[l.tipo] = (o[l.tipo] || 0) + l.valor; });
    return o;
  }, [e.lancamentos]);

  const gastoTotal = totalFixos + totalFatura;
  const sobra = liquido - gastoTotal;

  const porCategoria = useMemo(() => {
    const m = {};
    lanc.forEach((l) => { m[l.categoria] = (m[l.categoria] || 0) + l.valor; });
    e.fixos.forEach((f) => {
      const v = valorDe(f, liquido);
      if (v > 0) m[f.categoria || "Outros"] = (m[f.categoria || "Outros"] || 0) + v;
    });
    return Object.entries(m).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [e.lancamentos, e.fixos, liquido]);

  // régua: fixos / variáveis / supérfluos / sobra
  const segs = (() => {
    const t = liquido || 1;
    const f = totalFixos + porTipo.essencial;
    const v = porTipo.variavel;
    const s = porTipo.superfluo;
    const restante = liquido - f - v - s;
    return {
      f, v, s, restante,
      pf: (f / t) * 100, pv: (v / t) * 100, ps: (s / t) * 100,
      pr: (Math.max(0, restante) / t) * 100,
      pe: (Math.max(0, -restante) / t) * 100
    };
  })();

  const aporte = e.aporteManual !== null ? e.aporteManual : Math.max(0, sobra);
  const custoEssencialMes = totalFixos + porTipo.essencial;
  const reservaAlvo = custoEssencialMes * 6;

  /* ── simulações ── */
  const produtos = useMemo(() => ([
    { nome: "Poupança", taxa: e.poupancaAA, isento: true, cor: "#B0741A", obs: "0,5% a.m. + TR" },
    { nome: "Tesouro Selic", taxa: e.tesouroTaxa, isento: false, cor: "#46647F", obs: "pós-fixado, liquidez diária" },
    { nome: `CDB ${e.pctCDB}% CDI`, taxa: (e.cdi * e.pctCDB) / 100, isento: false, cor: "#17202E", obs: "FGC até R$ 250 mil" },
    { nome: `LCI/LCA ${e.pctLCI}% CDI`, taxa: (e.cdi * e.pctLCI) / 100, isento: true, cor: "#16624F", obs: "isento de IR, tem carência" }
  ]), [e.poupancaAA, e.tesouroTaxa, e.cdi, e.pctCDB, e.pctLCI]);

  const sims = useMemo(() =>
    produtos.map((p) => ({
      ...p,
      serie: simular({ inicial: e.inicial, aporte, meses: e.prazo, taxaAnual: p.taxa, isento: p.isento })
    })), [produtos, e.inicial, aporte, e.prazo]);

  const dadosLinha = useMemo(() => {
    const out = [];
    for (let t = 0; t <= e.prazo; t++) {
      const row = { mes: t };
      sims.forEach((s) => { row[s.nome] = Math.round(s.serie[t].liquido); });
      row["Sem investir"] = Math.round(e.inicial + aporte * t);
      out.push(row);
    }
    return out;
  }, [sims, e.prazo, e.inicial, aporte]);

  const dados503020 = [
    { faixa: "Essenciais", seu: liquido ? (segs.f / liquido) * 100 : 0, ideal: 50 },
    { faixa: "Desejos", seu: liquido ? ((segs.v + segs.s) / liquido) * 100 : 0, ideal: 30 },
    { faixa: "Poupança", seu: liquido ? (Math.max(0, segs.restante) / liquido) * 100 : 0, ideal: 20 }
  ];

  /* ── parcelas: o que já está preso nas próximas faturas ── */
  const parcelado = useMemo(() => {
    const itens = lanc.filter((l) => l.parcela && l.parcela.total > 1);
    const noMes = itens.reduce((s, l) => s + l.valor, 0);
    let futuro = 0, maiorPrazo = 0;
    const porMes = {};
    itens.forEach((l) => {
      const restantes = l.parcela.total - l.parcela.atual;
      futuro += l.valor * restantes;
      maiorPrazo = Math.max(maiorPrazo, restantes);
      for (let k = 1; k <= restantes; k++) porMes[k] = (porMes[k] || 0) + l.valor;
    });
    const serie = [];
    for (let k = 1; k <= Math.min(maiorPrazo, 12); k++) serie.push({ mes: k, valor: porMes[k] || 0 });
    return { itens, noMes, futuro, maiorPrazo, serie };
  }, [e.lancamentos]);

  const formiga = lanc.filter((l) => l.valor <= 50);
  const formigaTotal = formiga.reduce((s, l) => s + l.valor, 0);

  const recorrentes = useMemo(() => {
    const m = {};
    lanc.forEach((l) => {
      const k = l.descricao.toLowerCase().replace(/[^a-zà-ú ]/g, "").trim().slice(0, 18);
      if (!k) return;
      (m[k] = m[k] || { chave: k, desc: l.descricao, n: 0, total: 0 });
      m[k].n++; m[k].total += l.valor;
    });
    return Object.values(m)
      .filter((x) => x.n >= 2 || false)
      .sort((a, b) => b.total - a.total).slice(0, 6);
  }, [e.lancamentos]);

  const assinaturas = lanc.filter((l) => l.categoria === "Assinaturas");
  const assinaturasTotal = assinaturas.reduce((s, l) => s + l.valor, 0);
  const jurosTotal = lanc.filter((l) => l.categoria === "Taxas e juros").reduce((s, l) => s + l.valor, 0);

  /* ── importação da fatura ── */
  const [processando, setProcessando] = useState(false);
  const [statusImp, setStatusImp] = useState("");
  const [texto, setTexto] = useState("");
  const fileRef = useRef(null);

  const promptBase = `Você extrai lançamentos de faturas de cartão e extratos bancários brasileiros.

Devolva SOMENTE JSON válido, sem markdown, sem crases, sem texto antes ou depois:
{"lancamentos":[{"data":"AAAA-MM-DD","descricao":"texto curto","valor":0.00,"categoria":"...","tipo":"essencial|variavel|superfluo","parcela":"3/10 ou null"}]}

Regras:
- Categoria deve ser EXATAMENTE uma destas: ${CATEGORIAS.join(", ")}.
- "tipo": essencial = moradia, mercado, transporte para trabalho, saúde, educação, contas básicas. variavel = necessário mas com margem de escolha (delivery ocasional, farmácia, roupa comum). superfluo = puro desejo (streaming extra, bar, jogos, compra por impulso, doces, apps de entrega frequentes).
- valor sempre POSITIVO em reais (número, ponto como decimal).
- IGNORE pagamentos de fatura, estornos, créditos, saldo anterior, limite, total da fatura, encargos já somados. Encargos e juros rotativo SIM devem entrar, com categoria "Taxas e juros".
- Se a data não aparecer, use o ano/mês do documento ou null.
- Descrição: limpe códigos de autorização e cidades repetidas, mantenha o nome do estabelecimento.`;

  async function chamarAPI(content, maxTokens = 4000) {
    const res = await fetch("/api/anthropic", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "claude-sonnet-4-6", max_tokens: maxTokens, messages: [{ role: "user", content }] })
    });
    if (!res.ok) throw new Error("A leitura falhou (" + res.status + ").");
    const data = await res.json();
    return data.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
  }

  function extrairJSON(t) {
    const limpo = t.replace(/```json|```/g, "").trim();
    const i = limpo.indexOf("{"), f = limpo.lastIndexOf("}");
    if (i === -1 || f === -1) throw new Error("Resposta em formato inesperado.");
    return JSON.parse(limpo.slice(i, f + 1));
  }

  function absorver(lista) {
    const novos = (lista || [])
      .filter((l) => l && isFinite(parseFloat(l.valor)) && Math.abs(parseFloat(l.valor)) > 0)
      .map((l) => ({
        id: uid(),
        data: l.data || "",
        descricao: String(l.descricao || "Sem descrição").slice(0, 60),
        valor: Math.abs(parseFloat(l.valor)),
        categoria: CATEGORIAS.includes(l.categoria) ? l.categoria : "Outros",
        tipo: TIPOS.some((t) => t.id === l.tipo) ? l.tipo : "variavel",
        parcela: l.parcela && l.parcela.total ? l.parcela
          : (typeof l.parcela === "string" ? extrairParcela(l.parcela) : null)
      }));
    setE((p) => ({ ...p, lancamentos: [...p.lancamentos, ...novos] }));
    return novos.length;
  }

  async function lerTextoComIA(t) {
    const linhas = t.split("\n").filter((l) => l.trim());
    const blocos = [];
    for (let i = 0; i < linhas.length; i += 70) blocos.push(linhas.slice(i, i + 70).join("\n"));
    let total = 0;
    for (let i = 0; i < blocos.length; i++) {
      setStatusImp(`Lendo bloco ${i + 1} de ${blocos.length} com IA…`);
      const r = await chamarAPI(`${promptBase}\n\nDocumento:\n"""\n${blocos[i]}\n"""`);
      total += absorver(extrairJSON(r).lancamentos);
    }
    return total;
  }

  // arquivos binários (PDF, foto) só têm um caminho: IA. Não dá pra ler
  // layout de tabela variável ou imagem escaneada com regra fixa no navegador.
  async function lerArquivoComIA(file, ext) {
    setStatusImp("Lendo o arquivo com IA…");
    const b64 = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result.split(",")[1]);
      r.onerror = () => rej(new Error("Não consegui abrir o arquivo."));
      r.readAsDataURL(file);
    });
    const bloco = ext === "pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: b64 } }
      : { type: "image", source: { type: "base64", media_type: `image/${ext === "jpg" ? "jpeg" : ext}`, data: b64 } };
    const r = await chamarAPI([bloco, { type: "text", text: promptBase }], 8000);
    return absorver(extrairJSON(r).lancamentos);
  }

  async function importar(origem) {
    setProcessando(true); setStatusImp("Preparando…");
    try {
      let n = 0, viaLocal = false, precisaIA = false;

      if (origem === "texto") {
        n = absorver(parseTextoLocal(texto));
        viaLocal = n > 0;
        if (!viaLocal) precisaIA = true;
      } else {
        const file = origem;
        const ext = file.name.split(".").pop().toLowerCase();
        if (ext === "csv") {
          n = absorver(parseCSVLocal(await file.text()));
          viaLocal = true;
        } else if (ext === "ofx" || ext === "qfx") {
          n = absorver(parseOFXLocal(await file.text()));
          viaLocal = true;
        } else if (ext === "txt") {
          n = absorver(parseTextoLocal(await file.text()));
          viaLocal = n > 0;
          if (!viaLocal) precisaIA = true;
        } else if (["pdf", "png", "jpg", "jpeg", "webp"].includes(ext)) {
          precisaIA = true;
        }

        if (precisaIA) {
          if (ext === "txt") n = await lerTextoComIA((await file.text()).slice(0, 60000));
          else n = await lerArquivoComIA(file, ext);
        }
      }

      if (viaLocal) {
        setStatusImp(`${n} lançamento(s) separado(s) sem IA, direto no navegador. Confira as categorias abaixo — a regra por palavra-chave erra de vez em quando.`);
      } else if (precisaIA) {
        setStatusImp(n ? `${n} lançamento(s) importado(s) com IA. Confira as categorias abaixo.` : "Nenhum lançamento reconhecido.");
      } else {
        setStatusImp("Nenhum lançamento reconhecido nesse formato. Tente CSV/OFX do banco, ou cole o texto da fatura.");
      }
      if (n && origem === "texto") setTexto("");
    } catch (err) {
      const semChave = /404|401|403/.test(err.message);
      setStatusImp(semChave
        ? "Esse arquivo precisa de leitura por IA e não há chave configurada (veja o .env). Exporte a fatura em CSV/OFX pelo site do banco — isso funciona sem IA — ou cole o texto abaixo."
        : "Não deu certo: " + err.message);
    }
    setProcessando(false);
  }

  const updLanc = (id, campo, v) =>
    setE((p) => ({ ...p, lancamentos: p.lancamentos.map((l) => (l.id === id ? { ...l, [campo]: v } : l)) }));

  /* ── plano de ação ── */
  const passos = useMemo(() => {
    const p = [];
    if (jurosTotal > 0)
      p.push({ t: "Mate os juros antes de qualquer outra coisa", d: `Você pagou ${brl(jurosTotal)} em juros e encargos neste período. Juros de cartão custam mais de 400% ao ano — nenhum investimento chega perto disso. Enquanto essa linha existir, cada real usado para quitá-la rende mais que qualquer aplicação.` });
    if (parcelado.futuro > 0)
      p.push({ t: `Pare de parcelar antes de qualquer corte: ${brl(parcelado.futuro)} já estão comprometidos`, d: `${parcelado.itens.length} compra(s) parcelada(s) continuam chegando por até ${parcelado.maiorPrazo} mês(es), somando ${brl(parcelado.futuro)}. Esse valor não some cortando gasto novo — ele já foi assinado. A regra imediata é simples: nada mais no parcelado até essa fila esvaziar, senão você corta de um lado e recontrata do outro.` });
    if (sobra < 0)
      p.push({ t: "Você está gastando mais do que ganha", d: `O buraco é de ${brl(-sobra)} por mês. Antes de pensar em investir, é preciso cortar pelo menos esse valor. Comece pelos supérfluos: eles somam ${brl(porTipo.superfluo)}.` });
    if (porTipo.superfluo > 0)
      p.push({ t: `Corte metade dos supérfluos: ${brl(porTipo.superfluo / 2)} por mês`, d: `Seus gastos classificados como supérfluos somam ${brl(porTipo.superfluo)} (${pct(liquido ? (porTipo.superfluo / liquido) * 100 : 0)} do líquido). Cortar metade libera ${brl((porTipo.superfluo / 2) * 12)} por ano — sem tocar em nada essencial.` });
    if (assinaturasTotal > 0)
      p.push({ t: `Revise as assinaturas: ${brl(assinaturasTotal)} por mês`, d: `São ${assinaturas.length} cobrança(s) recorrente(s), ${brl(assinaturasTotal * 12)} por ano. Cancele o que você não usou nas últimas quatro semanas — dá para reassinar depois se fizer falta.` });
    if (formigaTotal > 0)
      p.push({ t: `Gastos formiga: ${formiga.length} compras pequenas somam ${brl(formigaTotal)}`, d: `Nenhuma passou de R$ 50, e juntas elas equivalem a ${pct(totalFatura ? (formigaTotal / totalFatura) * 100 : 0)} da fatura. Esse é o dinheiro que some sem deixar lembrança.` });
    if (custoEssencialMes > 0)
      p.push({ t: `Monte a reserva de emergência: ${brl(reservaAlvo)}`, d: `São 6 meses do seu custo essencial (${brl(custoEssencialMes)}/mês). Guarde em Tesouro Selic ou CDB de liquidez diária — dinheiro que precisa estar disponível, não render muito. ${aporte > 0 ? `Com ${brl(aporte)} por mês você chega lá em ${Math.ceil(reservaAlvo / aporte)} meses.` : ""}` });
    p.push({ t: "Transfira no dia do pagamento, não no fim do mês", d: `Programe uma transferência automática de ${brl(Math.max(0, aporte))} para a conta de investimento no dia em que o salário cai. Poupar o que sobra quase nunca funciona; sobrar o que você já poupou funciona sempre.` });
    p.push({ t: "Separe as contas", d: "Uma conta recebe o salário e paga os fixos. Outra conta, com cartão de débito, recebe um valor semanal para gastos livres. Quando acaba, acabou — sem precisar controlar planilha nenhuma." });
    return p;
  }, [jurosTotal, sobra, porTipo, assinaturasTotal, formigaTotal, custoEssencialMes, aporte, reservaAlvo, liquido, totalFatura, parcelado]);

  const metaMensal = e.meta.valor > 0 && e.meta.meses > 0 ? e.meta.valor / e.meta.meses : 0;

  /* ══════════════════════════════════════════════════════════ */

  const Aba = ({ id, children }) => (
    <button className="aba" role="tab" aria-selected={aba === id} onClick={() => setAba(id)}>{children}</button>
  );

  return (
    <div className="orc">
      <style>{CSS}</style>

      <header className="topo">
        <div className="topo-in">
          <div className="marca">Régua<span>.</span></div>
          <div style={{ fontSize: 12, color: "var(--tinta2)" }}>orçamento e investimento</div>
          <div className="selo">{salvo}</div>
        </div>
      </header>

      <div className="wrap">
        {/* ── ELEMENTO-ASSINATURA: a régua do salário ── */}
        <section className="regua-painel">
          <p className="eyebrow">A régua do seu salário · cada real líquido, por onde ele sai</p>
          <div className="regua" role="img" aria-label={`Fixos e essenciais ${pct(segs.pf)}, variáveis ${pct(segs.pv)}, supérfluos ${pct(segs.ps)}, sobra ${pct(segs.pr)}`}>
            <div className="seg seg-fixo" style={{ width: segs.pf + "%" }} />
            <div className="seg seg-var" style={{ width: segs.pv + "%" }} />
            <div className="seg seg-sup" style={{ width: segs.ps + "%" }} />
            <div className="seg seg-sobra" style={{ width: segs.pr + "%" }} />
            <div className="seg seg-estouro" style={{ width: segs.pe + "%" }} />
          </div>
          <div className="legenda">
            <span className="leg"><i className="swatch" style={{ background: "var(--tinta)" }} />Fixos e essenciais <b>{brl(segs.f)}</b></span>
            <span className="leg"><i className="swatch" style={{ background: "var(--aco)" }} />Variáveis <b>{brl(segs.v)}</b></span>
            <span className="leg"><i className="swatch" style={{ background: "var(--carimbo)" }} />Supérfluos <b>{brl(segs.s)}</b></span>
            <span className="leg"><i className="swatch" style={{ background: "#EAF3EF", border: "1px dashed var(--verde)" }} />Sobra <b>{brl(Math.max(0, segs.restante))}</b></span>
          </div>
          <div className="sobra-linha">
            <div className={"sobra-num " + (sobra >= 0 ? "pos" : "neg")}>{brl(sobra)}</div>
            <div className="sobra-txt">
              {liquido === 0
                ? "Comece pela aba Renda: informe o salário bruto e os descontos para a régua ganhar escala."
                : sobra >= 0
                  ? `sobram por mês. É esse o valor que pode virar reserva e investimento — ${pct((sobra / liquido) * 100)} do seu líquido.`
                  : `faltam por mês. O gasto atual passa da renda; a barra listrada mostra o quanto excede.`}
            </div>
          </div>
        </section>

        <div className="abas" role="tablist">
          <Aba id="renda">Renda</Aba>
          <Aba id="fatura">Fatura</Aba>
          <Aba id="diagnostico">Diagnóstico</Aba>
          <Aba id="investir">Investir</Aba>
          <Aba id="plano">Plano</Aba>
        </div>

        {/* ═══════════ RENDA ═══════════ */}
        {aba === "renda" && (
          <div className="grade">
            <div className="grade g2">
              <div className="card">
                <h3>Entradas</h3>
                <p className="sub">O que chega antes de qualquer desconto.</p>
                <div style={{ display: "grid", gap: 12 }}>
                  <div>
                    <label className="f" htmlFor="sb">Salário bruto mensal</label>
                    <input id="sb" type="number" min="0" step="0.01" value={e.salarioBruto || ""}
                      onChange={(ev) => set("salarioBruto", num(ev.target.value))} placeholder="0,00" />
                  </div>
                  <div>
                    <label className="f" htmlFor="or">Outras rendas (freela, aluguel, PJ)</label>
                    <input id="or" type="number" min="0" step="0.01" value={e.outrasRendas || ""}
                      onChange={(ev) => set("outrasRendas", num(ev.target.value))} placeholder="0,00" />
                  </div>
                </div>
              </div>

              <div className="card">
                <h3>Descontos do holerite</h3>
                <p className="sub">Use os valores do seu contracheque. O botão abaixo preenche uma estimativa de INSS e IRRF que você pode corrigir.</p>
                <ListaItens itens={e.descontos} setItens={(v) => set("descontos", v)} base="o bruto" />
                <div style={{ marginTop: 12 }}>
                  <button className="b ghost" disabled={!e.salarioBruto} onClick={() => {
                    const inss = calcINSS(e.salarioBruto);
                    const irrf = calcIRRF(e.salarioBruto - inss);
                    set("descontos", e.descontos.map((d) =>
                      d.nome === "INSS" ? { ...d, modo: "valor", valor: inss }
                        : d.nome === "IRRF" ? { ...d, modo: "valor", valor: irrf } : d));
                  }}>Estimar INSS e IRRF</button>
                </div>
                <div className="aviso" style={{ marginTop: 12 }}>
                  A estimativa usa faixas aproximadas e não considera dependentes, pensão ou desconto simplificado. Confira no holerite e ajuste — todo cálculo daqui em diante depende desse número.
                </div>
              </div>
            </div>

            <div className="card">
              <h3>Custos fixos mensais</h3>
              <p className="sub">O que sai todo mês independentemente do seu comportamento. Não inclua aqui o que já aparece na fatura do cartão, para não contar duas vezes.</p>
              <ListaItens itens={e.fixos} setItens={(v) => set("fixos", v)} base="o líquido" comCategoria />
            </div>

            <div className="grade g3">
              <Kpi rot="Bruto" val={brl(bruto)} />
              <Kpi rot="Descontos" val={"− " + brl(totalDescontos)} nota={bruto ? pct((totalDescontos / bruto) * 100) + " do bruto" : ""} />
              <Kpi rot="Líquido" val={brl(liquido)} cor="var(--verde)" />
              <Kpi rot="Fixos" val={"− " + brl(totalFixos)} nota={liquido ? pct((totalFixos / liquido) * 100) + " do líquido" : ""} />
            </div>
          </div>
        )}

        {/* ═══════════ FATURA ═══════════ */}
        {aba === "fatura" && (
          <div className="grade">
            <div className="card">
              <h3>Importar a fatura</h3>
              <p className="sub">
                <b>CSV ou OFX</b> exportado do banco: lido e categorizado direto no navegador, sem IA e sem chave nenhuma.
                <b> PDF, foto ou TXT</b> sem formato reconhecível: precisa de leitura por IA — funciona se houver uma <code>ANTHROPIC_API_KEY</code> no <code>.env</code>.
              </p>

              <input ref={fileRef} type="file" accept=".pdf,.csv,.txt,.ofx,.qfx,.png,.jpg,.jpeg,.webp" style={{ display: "none" }}
                onChange={(ev) => { const f = ev.target.files?.[0]; if (f) importar(f); ev.target.value = ""; }} />

              <div className="dropzone" onClick={() => fileRef.current?.click()}
                onKeyDown={(ev) => ev.key === "Enter" && fileRef.current?.click()} role="button" tabIndex={0}
                onDragOver={(ev) => ev.preventDefault()}
                onDrop={(ev) => { ev.preventDefault(); const f = ev.dataTransfer.files?.[0]; if (f) importar(f); }}>
                <strong>Escolher arquivo ou arrastar aqui</strong>
                <span>CSV ou OFX funcionam sem IA · PDF, foto e TXT solto precisam de chave</span>
              </div>

              <div style={{ marginTop: 16 }}>
                <label className="f" htmlFor="tx">Ou cole o texto da fatura</label>
                <textarea id="tx" rows={5} value={texto} onChange={(ev) => setTexto(ev.target.value)}
                  placeholder={"12/07  IFOOD *RESTAURANTE       48,90\n13/07  POSTO SHELL             180,00"} />
                <div style={{ display: "flex", gap: 10, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <button className="b" disabled={processando || !texto.trim()} onClick={() => importar("texto")}>
                    {processando ? "Lendo…" : "Separar lançamentos"}
                  </button>
                  {statusImp && <span style={{ fontSize: 12.5, color: "var(--tinta2)" }}>{statusImp}</span>}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--tinta2)", marginTop: 8 }}>
                  Tenta separar sem IA primeiro (linhas no formato <code>data  descrição  valor</code>). Se não reconhecer nenhuma linha, cai para IA — que só funciona com chave configurada.
                </div>
              </div>

              <div className="aviso" style={{ marginTop: 14 }}>
                Sem chave de IA configurada? Sem problema: exporte o extrato em <b>CSV</b> pelo app ou site do seu banco — é a opção mais confiável mesmo com IA, porque já vem estruturado.
                Sem CSV à mão, cole aqui o texto da fatura ou peça pro Claude, numa conversa de chat, para extrair os lançamentos de um PDF/foto e te devolver em formato de texto para colar nesse campo.
              </div>
            </div>

            <div className="card">
              <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                <h3 style={{ margin: 0 }}>Lançamentos</h3>
                <span style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 12, color: "var(--tinta2)" }}>
                  {lanc.length} itens · {brl(totalFatura)}
                </span>
                <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
                  <button className="b ghost" onClick={() => setE((p) => ({
                    ...p, lancamentos: [...p.lancamentos, { id: uid(), data: "", descricao: "", valor: 0, categoria: "Outros", tipo: "variavel" }]
                  }))}>+ Lançar manualmente</button>
                  {lanc.length > 0 && (
                    <button className="b ghost" onClick={() => { if (confirm("Apagar todos os lançamentos?")) set("lancamentos", []); }}>Limpar</button>
                  )}
                </div>
              </div>

              {lanc.length === 0 ? (
                <div className="ok" style={{ marginTop: 14 }}>
                  Nenhum lançamento ainda. Importe a fatura acima — é dela que sai todo o diagnóstico.
                </div>
              ) : (
                <div className="rolagem" style={{ marginTop: 14 }}>
                  <table className="tab">
                    <thead>
                      <tr>
                        <th style={{ width: 88 }}>Data</th>
                        <th>Descrição</th>
                        <th style={{ width: 150 }}>Categoria</th>
                        <th style={{ width: 172 }}>Classificação</th>
                        <th className="n" style={{ width: 104 }}>Valor</th>
                        <th style={{ width: 30 }} />
                      </tr>
                    </thead>
                    <tbody>
                      {e.lancamentos.map((l) => (
                        <tr key={l.id}>
                          <td style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 12 }}>
                            <input value={l.data} onChange={(ev) => updLanc(l.id, "data", ev.target.value)}
                              style={{ padding: "4px 6px", fontSize: 12 }} placeholder="AAAA-MM-DD" />
                          </td>
                          <td>
                            <input value={l.descricao} onChange={(ev) => updLanc(l.id, "descricao", ev.target.value)}
                              style={{ padding: "4px 6px", fontSize: 13, fontFamily: "'IBM Plex Sans',sans-serif" }} />
                            {l.parcela && l.parcela.total > 1 && (
                              <span style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 10.5, color: "var(--carimbo)", marginLeft: 6 }}>
                                parcela {l.parcela.atual}/{l.parcela.total}
                              </span>
                            )}
                          </td>
                          <td>
                            <select value={l.categoria} onChange={(ev) => updLanc(l.id, "categoria", ev.target.value)}
                              style={{ padding: "4px 6px", fontSize: 12 }}>
                              {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
                            </select>
                          </td>
                          <td>
                            <div className="seg-btns">
                              {TIPOS.map((t) => (
                                <button key={t.id} data-on={l.tipo === t.id ? 1 : 0}
                                  onClick={() => updLanc(l.id, "tipo", t.id)}>{t.label}</button>
                              ))}
                            </div>
                          </td>
                          <td className="n">
                            <input type="number" step="0.01" value={l.valor || ""}
                              onChange={(ev) => updLanc(l.id, "valor", num(ev.target.value))}
                              style={{ padding: "4px 6px", fontSize: 12.5, textAlign: "right" }} />
                          </td>
                          <td>
                            <button className="x" aria-label="Remover"
                              onClick={() => set("lancamentos", e.lancamentos.filter((x) => x.id !== l.id))}>×</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════ DIAGNÓSTICO ═══════════ */}
        {aba === "diagnostico" && (
          <div className="grade">
            <div className="grade g3">
              <Kpi rot="Renda líquida" val={brl(liquido)} />
              <Kpi rot="Gasto total" val={brl(gastoTotal)} nota={liquido ? pct((gastoTotal / liquido) * 100) + " da renda" : ""} />
              <Kpi rot="Supérfluos" val={brl(porTipo.superfluo)} cor="var(--carimbo)"
                nota={liquido ? pct((porTipo.superfluo / liquido) * 100) + " da renda" : ""} />
              <Kpi rot="Sobra" val={brl(sobra)} cor={sobra >= 0 ? "var(--verde)" : "var(--carimbo)"} />
            </div>

            <div className="grade g2">
              <div className="card">
                <h3>Para onde o dinheiro vai</h3>
                <p className="sub">Fatura e custos fixos somados, por categoria.</p>
                {porCategoria.length === 0 ? <div className="ok">Importe a fatura para ver a divisão.</div> : (
                  <ResponsiveContainer width="100%" height={280}>
                    <PieChart>
                      <Pie data={porCategoria} dataKey="value" nameKey="name" innerRadius={62} outerRadius={104} paddingAngle={1.5}>
                        {porCategoria.map((c) => <Cell key={c.name} fill={COR_CAT[c.name] || "#8899AA"} />)}
                      </Pie>
                      <Tooltip formatter={(v, n) => [brl(v), n]} />
                      <Legend wrapperStyle={{ fontSize: 11.5 }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>

              <div className="card">
                <h3>Você contra a regra 50/30/20</h3>
                <p className="sub">Metade para essenciais, 30% para desejos, 20% guardado. É referência, não lei — mas mostra o tamanho do desvio.</p>
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={dados503020} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke="#E6EBEF" vertical={false} />
                    <XAxis dataKey="faixa" tick={{ fontSize: 11.5 }} stroke="#4A5A6E" />
                    <YAxis tick={{ fontSize: 11 }} stroke="#4A5A6E" unit="%" />
                    <Tooltip formatter={(v) => pct(v)} />
                    <Legend wrapperStyle={{ fontSize: 11.5 }} />
                    <Bar dataKey="seu" name="Seu mês" fill="#A8194B" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="ideal" name="Referência" fill="#C9D2DA" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {parcelado.itens.length > 0 && (
              <div className="card">
                <h3>O que já está preso nas próximas faturas</h3>
                <p className="sub">
                  {parcelado.itens.length} compra(s) parcelada(s) neste período. A parcela deste mês você já vê acima —
                  o que interessa aqui é o que continua chegando mesmo se você não comprar mais nada.
                </p>
                <div className="grade g3" style={{ marginBottom: 16 }}>
                  <Kpi rot="Parcelas neste mês" val={brl(parcelado.noMes)}
                    nota={totalFatura ? pct((parcelado.noMes / totalFatura) * 100) + " da fatura" : ""} />
                  <Kpi rot="Ainda a vencer" val={brl(parcelado.futuro)} cor="var(--carimbo)"
                    nota={`espalhado por até ${parcelado.maiorPrazo} mês(es)`} />
                  <Kpi rot="Sobra livre de verdade" val={brl(sobra - (parcelado.serie[0]?.valor || 0))}
                    cor={sobra - (parcelado.serie[0]?.valor || 0) >= 0 ? "var(--verde)" : "var(--carimbo)"}
                    nota="sobra do mês menos as parcelas do mês que vem" />
                </div>
                <ResponsiveContainer width="100%" height={190}>
                  <BarChart data={parcelado.serie} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
                    <CartesianGrid stroke="#E6EBEF" vertical={false} />
                    <XAxis dataKey="mes" tick={{ fontSize: 11 }} stroke="#4A5A6E"
                      tickFormatter={(m) => "+" + m} />
                    <YAxis tick={{ fontSize: 11 }} stroke="#4A5A6E" tickFormatter={brlCurto} width={58} />
                    <Tooltip formatter={(v) => brl(v)} labelFormatter={(l) => `Daqui a ${l} mês(es)`} />
                    <Bar dataKey="valor" fill="#A8194B" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
                <div className="alerta" style={{ marginTop: 12 }}>
                  Parcelamento não é desconto: é gasto futuro já assinado. Enquanto essas barras existirem,
                  a sua sobra dos próximos meses já nasce menor — mesmo num mês em que você não gastar nada.
                </div>
              </div>
            )}

            <div className="grade g2">
              <div className="card">
                <h3>Maiores gastos do período</h3>
                <p className="sub">Os dez lançamentos que mais pesaram.</p>
                <div className="rolagem">
                  <table className="tab">
                    <tbody>
                      {[...lanc].sort((a, b) => b.valor - a.valor).slice(0, 10).map((l) => (
                        <tr key={l.id}>
                          <td style={{ maxWidth: 190, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.descricao}</td>
                          <td><span className={"chip " + l.tipo}>{TIPOS.find((t) => t.id === l.tipo)?.label}</span></td>
                          <td className="n"><b>{brl(l.valor)}</b></td>
                        </tr>
                      ))}
                      {lanc.length === 0 && <tr><td style={{ color: "var(--tinta2)", fontSize: 12.5 }}>Sem lançamentos.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card">
                <h3>Os vazamentos</h3>
                <p className="sub">Onde o dinheiro escapa sem você perceber.</p>
                <div style={{ display: "grid", gap: 11 }}>
                  {formiga.length > 0 && (
                    <div className="alerta">
                      <b>Gastos formiga · {brl(formigaTotal)}</b><br />
                      {formiga.length} compras de até R$ 50. Sozinhas parecem nada; somadas dão {brl(formigaTotal * 12)} por ano.
                    </div>
                  )}
                  {assinaturasTotal > 0 && (
                    <div className="aviso">
                      <b>Assinaturas · {brl(assinaturasTotal)}/mês</b><br />
                      {assinaturas.length} cobrança(s) recorrente(s) — {brl(assinaturasTotal * 12)} ao ano.
                    </div>
                  )}
                  {jurosTotal > 0 && (
                    <div className="alerta">
                      <b>Juros e encargos · {brl(jurosTotal)}</b><br />
                      Isso é dinheiro que sai sem comprar nada. É a primeira linha a zerar.
                    </div>
                  )}
                  {recorrentes.length > 0 && (
                    <div>
                      <p className="eyebrow" style={{ marginBottom: 8 }}>Cobranças repetidas no período</p>
                      <table className="tab">
                        <tbody>
                          {recorrentes.map((r) => (
                            <tr key={r.chave}>
                              <td style={{ textTransform: "capitalize" }}>{r.desc}</td>
                              <td className="n" style={{ color: "var(--tinta2)", fontSize: 12 }}>{r.n}×</td>
                              <td className="n"><b>{brl(r.total)}</b></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {formiga.length === 0 && !assinaturasTotal && !jurosTotal && recorrentes.length === 0 && (
                    <div className="ok">Nada detectado ainda. Importe a fatura para procurar vazamentos.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ═══════════ INVESTIR ═══════════ */}
        {aba === "investir" && (
          <div className="grade">
            <div className="grade g2">
              <div className="card">
                <h3>Quanto e por quanto tempo</h3>
                <p className="sub">O aporte já vem preenchido com a sua sobra mensal. Ajuste se quiser testar outro ritmo.</p>
                <div className="grade g3" style={{ gap: 12 }}>
                  <div>
                    <label className="f" htmlFor="ap">Aporte mensal</label>
                    <input id="ap" type="number" min="0" step="0.01" value={aporte || ""}
                      onChange={(ev) => set("aporteManual", num(ev.target.value))} />
                  </div>
                  <div>
                    <label className="f" htmlFor="ini">Valor que já tem hoje</label>
                    <input id="ini" type="number" min="0" step="0.01" value={e.inicial || ""}
                      onChange={(ev) => set("inicial", num(ev.target.value))} />
                  </div>
                  <div>
                    <label className="f" htmlFor="pz">Prazo (meses)</label>
                    <input id="pz" type="number" min="1" max="360" value={e.prazo}
                      onChange={(ev) => set("prazo", Math.max(1, Math.min(360, parseInt(ev.target.value) || 1)))} />
                  </div>
                </div>
                {e.aporteManual !== null && (
                  <button className="b ghost" style={{ marginTop: 10 }} onClick={() => set("aporteManual", null)}>
                    Voltar ao valor da sobra ({brl(Math.max(0, sobra))})
                  </button>
                )}
              </div>

              <div className="card">
                <h3>Taxas de referência</h3>
                <p className="sub">Selic em 14,25% a.a. (Copom de 17/06/2026). Atualize conforme o que o seu banco oferecer.</p>
                <div className="grade g3" style={{ gap: 12 }}>
                  <div><label className="f">CDI (% a.a.)</label>
                    <input type="number" step="0.01" value={e.cdi} onChange={(ev) => set("cdi", num(ev.target.value))} /></div>
                  <div><label className="f">Tesouro Selic (% a.a.)</label>
                    <input type="number" step="0.01" value={e.tesouroTaxa} onChange={(ev) => set("tesouroTaxa", num(ev.target.value))} /></div>
                  <div><label className="f">CDB (% do CDI)</label>
                    <input type="number" step="1" value={e.pctCDB} onChange={(ev) => set("pctCDB", num(ev.target.value))} /></div>
                  <div><label className="f">LCI/LCA (% do CDI)</label>
                    <input type="number" step="1" value={e.pctLCI} onChange={(ev) => set("pctLCI", num(ev.target.value))} /></div>
                  <div><label className="f">Poupança (% a.a.)</label>
                    <input type="number" step="0.01" value={e.poupancaAA} onChange={(ev) => set("poupancaAA", num(ev.target.value))} /></div>
                </div>
              </div>
            </div>

            <div className="card">
              <h3>Onde o seu aporte chega em {e.prazo} meses</h3>
              <p className="sub">
                Valores líquidos, já com o imposto de renda descontado lote a lote pela tabela regressiva —
                cada aporte paga a alíquota do tempo que ele ficou aplicado. LCI, LCA e poupança são isentas.
              </p>
              <div className="rolagem">
                <table className="tab">
                  <thead>
                    <tr>
                      <th>Aplicação</th>
                      <th className="n">Taxa a.a.</th>
                      <th className="n">Aportado</th>
                      <th className="n">Rendimento</th>
                      <th className="n">IR</th>
                      <th className="n">Líquido no fim</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...sims].sort((a, b) => b.serie[e.prazo].liquido - a.serie[e.prazo].liquido).map((s) => {
                      const f = s.serie[e.prazo];
                      return (
                        <tr key={s.nome}>
                          <td>
                            <span style={{ display: "inline-block", width: 9, height: 9, background: s.cor, borderRadius: 1, marginRight: 8 }} />
                            <b>{s.nome}</b>
                            <div style={{ fontSize: 11, color: "var(--tinta2)", marginLeft: 17 }}>{s.obs}</div>
                          </td>
                          <td className="n">{pct(s.taxa)}</td>
                          <td className="n">{brl(f.aportado)}</td>
                          <td className="n" style={{ color: "var(--verde)" }}>+{brl(f.bruto - f.aportado)}</td>
                          <td className="n" style={{ color: f.ir > 0 ? "var(--carimbo)" : "var(--tinta2)" }}>
                            {f.ir > 0 ? "−" + brl(f.ir) : "isento"}
                          </td>
                          <td className="n"><b style={{ fontSize: 14 }}>{brl(f.liquido)}</b></td>
                        </tr>
                      );
                    })}
                    <tr>
                      <td style={{ color: "var(--tinta2)" }}>Parado na conta corrente</td>
                      <td className="n">0%</td>
                      <td className="n">{brl(e.inicial + aporte * e.prazo)}</td>
                      <td className="n">—</td>
                      <td className="n">—</td>
                      <td className="n">{brl(e.inicial + aporte * e.prazo)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div style={{ marginTop: 18 }}>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={dadosLinha} margin={{ top: 6, right: 10, left: 2, bottom: 0 }}>
                    <CartesianGrid stroke="#E6EBEF" vertical={false} />
                    <XAxis dataKey="mes" tick={{ fontSize: 11 }} stroke="#4A5A6E"
                      label={{ value: "meses", position: "insideBottomRight", offset: -2, fontSize: 11, fill: "#4A5A6E" }} />
                    <YAxis tick={{ fontSize: 11 }} stroke="#4A5A6E" tickFormatter={brlCurto} width={62} />
                    <Tooltip formatter={(v, n) => [brl(v), n]} labelFormatter={(l) => `Mês ${l}`} />
                    <Legend wrapperStyle={{ fontSize: 11.5 }} />
                    <Line type="monotone" dataKey="Sem investir" stroke="#C9D2DA" strokeWidth={1.6} dot={false} strokeDasharray="4 3" />
                    {sims.map((s) => (
                      <Line key={s.nome} type="monotone" dataKey={s.nome} stroke={s.cor} strokeWidth={2} dot={false} />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className="aviso" style={{ marginTop: 12 }}>
                Simulação com taxas constantes. Na vida real a Selic muda, e produtos pós-fixados acompanham essa mudança.
                Resgates com menos de 30 dias ainda pagam IOF. CDB e LCI/LCA têm garantia do FGC até R$ 250 mil por instituição — o Tesouro, não, mas é o título mais seguro do país.
              </div>
            </div>

            <div className="grade g2">
              <div className="card">
                <h3>Reserva de emergência primeiro</h3>
                <p className="sub">Seis meses do seu custo essencial, em algo com resgate no mesmo dia. Só depois disso vale pensar em prazo mais longo.</p>
                <div style={{ fontFamily: "'Archivo',sans-serif", fontWeight: 800, fontSize: 30, letterSpacing: "-0.03em" }}>
                  {brl(reservaAlvo)}
                </div>
                <div className="barra-meta">
                  <i style={{ width: Math.min(100, reservaAlvo ? (e.inicial / reservaAlvo) * 100 : 0) + "%" }} />
                </div>
                <div style={{ fontSize: 12.5, color: "var(--tinta2)" }}>
                  {reservaAlvo === 0 ? "Preencha os custos fixos para calcular."
                    : aporte > 0
                      ? `Você tem ${brl(e.inicial)}. Guardando ${brl(aporte)} por mês, a reserva fica completa em ${Math.max(0, Math.ceil((reservaAlvo - e.inicial) / aporte))} meses.`
                      : `Você tem ${brl(e.inicial)}. Sem sobra mensal, a reserva não avança — o corte de gastos vem antes.`}
                </div>
              </div>

              <div className="card">
                <h3>Uma meta concreta</h3>
                <p className="sub">Metas com nome e prazo resistem melhor ao impulso do que "guardar dinheiro".</p>
                <div style={{ display: "grid", gap: 11 }}>
                  <div><label className="f">O quê</label>
                    <input value={e.meta.nome} onChange={(ev) => set("meta", { ...e.meta, nome: ev.target.value })}
                      placeholder="Reserva, viagem, entrada do apartamento…"
                      style={{ fontFamily: "'IBM Plex Sans',sans-serif" }} /></div>
                  <div className="grade" style={{ gridTemplateColumns: "1fr 1fr", gap: 11 }}>
                    <div><label className="f">Quanto custa</label>
                      <input type="number" min="0" value={e.meta.valor || ""}
                        onChange={(ev) => set("meta", { ...e.meta, valor: num(ev.target.value) })} /></div>
                    <div><label className="f">Em quantos meses</label>
                      <input type="number" min="1" value={e.meta.meses || ""}
                        onChange={(ev) => set("meta", { ...e.meta, meses: parseInt(ev.target.value) || 1 })} /></div>
                  </div>
                </div>
                {metaMensal > 0 && (
                  <div className={metaMensal <= Math.max(0, sobra) ? "ok" : "alerta"} style={{ marginTop: 13 }}>
                    Precisa de <b>{brl(metaMensal)}</b> por mês.{" "}
                    {metaMensal <= Math.max(0, sobra)
                      ? `Cabe na sua sobra atual de ${brl(sobra)}.`
                      : `Faltam ${brl(metaMensal - Math.max(0, sobra))} por mês — ou corte esse valor dos gastos, ou estenda o prazo para ${Math.ceil(e.meta.valor / Math.max(1, sobra))} meses.`}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ═══════════ PLANO ═══════════ */}
        {aba === "plano" && (
          <div className="grade">
            <div className="card">
              <h3>Na ordem, com os seus números</h3>
              <p className="sub">Cada passo usa o valor que saiu da sua fatura. Faça de cima para baixo — a ordem importa mais que a disciplina.</p>
              <ol className="passos">
                {passos.map((p, i) => (
                  <li key={i}><div><b>{p.t}</b><p>{p.d}</p></div></li>
                ))}
              </ol>
            </div>

            <div className="grade g2">
              <div className="card">
                <h3>O que muda em um ano</h3>
                <p className="sub">Se você cortar metade dos supérfluos e investir a diferença.</p>
                {(() => {
                  const corte = porTipo.superfluo / 2;
                  const novoAporte = Math.max(0, sobra) + corte;
                  const s = simular({ inicial: e.inicial, aporte: novoAporte, meses: 12, taxaAnual: (e.cdi * e.pctCDB) / 100, isento: false });
                  const f = s[12];
                  return (
                    <div style={{ display: "grid", gap: 10 }}>
                      <Kpi rot="Aporte mensal possível" val={brl(novoAporte)} nota={`sobra atual + ${brl(corte)} de corte`} />
                      <Kpi rot="Em 12 meses, líquido" val={brl(f.liquido)} cor="var(--verde)"
                        nota={`${brl(f.aportado)} guardados + ${brl(f.liquido - f.aportado)} de rendimento`} />
                    </div>
                  );
                })()}
              </div>

              <div className="card">
                <h3>Três hábitos que fazem o resto</h3>
                <p className="sub">Menos vontade, mais automação.</p>
                <ol className="passos">
                  <li><div><b>Regra das 72 horas</b><p>Qualquer compra não planejada acima de R$ 200 espera três dias. A maior parte da vontade não sobrevive ao prazo.</p></div></li>
                  <li><div><b>Um dia de conferência por semana</b><p>Quinze minutos, sempre no mesmo dia, olhando os lançamentos. Controle que depende de lembrar não dura.</p></div></li>
                  <li><div><b>Todo aumento vai metade para o aporte</b><p>Antes de o padrão de vida subir junto. É a forma mais indolor de aumentar o quanto você guarda.</p></div></li>
                </ol>
              </div>
            </div>
          </div>
        )}

        <p className="rodape">
          Ferramenta de organização pessoal, não recomendação de investimento. As simulações usam taxas que você mesmo informa e supõem juros constantes;
          rentabilidade passada ou projetada não garante resultado futuro. Confira alíquotas, carências e o FGC na instituição antes de aplicar.
          Seus dados ficam salvos apenas neste app.
        </p>
      </div>
    </div>
  );
}
