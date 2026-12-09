/**
 * Interact Releases — melhorias para o Interact TJMA
 *
 * Script único da extensão. Reúne:
 *  - painel flutuante (Macros, Mini Wiki, Configurações);
 *  - tema claro/escuro do Interact com garantia de contraste;
 *  - inserção de macros no editor do Interact SEM enviar a mensagem;
 *  - Mini Wiki com armazenamento local (sem API e sem sincronização).
 *
 * Não altera a lógica de atendimento, de envio de mensagens nem de encerramento de chamadas.
 */
(() => {
'use strict';
if (window.__ZEUS_CENTRAL__) return;
window.__ZEUS_CENTRAL__ = true;

/* ================================================================
   ARMAZENAMENTO E UTILITÁRIOS
================================================================ */
const K = { macros: 'zeus_macros', wiki: 'zeus_interact_wiki_v1', theme: 'zeus_interact_theme_v1', fora: 'zeus_interact_fecharfora_v1', cfg: 'zeus_interact_cfg_v1', notas: 'zeus_interact_notas_v1', turno: 'zeus_interact_turno_v1', ocultos: 'zeus_interact_ocultos_v1', resumoFechados: 'zeus_interact_resumo_fechados_v1', migr: 'zeus_interact_migracoes_v1', chamadas: 'zeus_interact_chamadas_ocultas_v1' };
const api = globalThis.chrome?.runtime || globalThis.browser?.runtime;

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const saudacaoHora = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };
const primeiroNome = n => { const p = String(n || '').trim().split(/\s+/)[0] || ''; return p && (p === p.toUpperCase() || p === p.toLowerCase()) ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p; };
// Variáveis das macros: {{data}} {{hora}} {{saudacao}} {{nome}} {{nome_completo}} {{matricula}} {{sistema}} {{atendente}}
function vars(s, A) {
  let t = String(s);
  const usaConversa = /{{\s*(nome|nome_completo|matricula|sistema|atendente)\s*}}/i.test(t);
  if (usaConversa && A === undefined) { try { const c = coletarConversa(); A = c && c.msgs.length ? analisar(c) : null; } catch (_) { A = null; } }
  const completo = A ? (A.nomeInformado || A.nomeCliente.nome || '') : '';
  const att = A && A.att.length ? A.att[0].nome : '';
  const sis = A ? (A.sistemas.find(n => !['VPN', 'TeamViewer', 'AnyDesk'].includes(n)) || '') : '';
  const mapa = {
    data: new Date().toLocaleDateString('pt-BR'),
    hora: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    saudacao: saudacaoHora(), nome: primeiroNome(completo), nome_completo: completo, matricula: A ? (A.matriculas[0] || '') : '',
    sistema: sis, atendente: primeiroNome(att)
  };
  let vazio = false;
  t = t.replace(/{{\s*([a-z_]+)\s*}}/gi, (m, k) => { k = k.toLowerCase(); if (!(k in mapa)) return m; if (!mapa[k]) vazio = true; return mapa[k]; });
  if (vazio) t = t.replace(/[ \t]+([,.!?;:])/g, '$1').replace(/,\s*([.!?])/g, '$1').replace(/[ \t]{2,}/g, ' ');
  return t;
}

let macros = read(K.macros, null);
let articles = read(K.wiki, []);
if (!Array.isArray(articles)) articles = [];
let theme = read(K.theme, 'light') === 'dark' ? 'dark' : 'light';

const CFG0 = { barra: true, cor: '', corInteract: true, leitura: false, espera: true, limiteEspera: 2, avisoExpira: true, expira: 5, avisoAntes: 2, som: true, pdfAba: true, assistente: true, assistenteFechado: false, refinar: true, refinarIA: true, corretor: true, natal: true, fonte: 0, atribuir: true, sentinela: true, ponteGlpi: true, sentinelaAuto: false, macroCats: true, macroCatsAlt: 0, macroMais: 4, macroCompacto: false, macroBarra: false, incidenteUrl: '' };
let cfg = { ...CFG0, ...(read(K.cfg, {}) || {}) };
cfg.sentinelaAuto = false; // versão pública: a busca no Sentinela é sempre feita pelo atendente (Enter)
delete cfg.cliqueReal; // opção removida na 1.10.0 (o navegador não permite pedir a permissão de depuração depois de instalar)
const salvarCfg = () => write(K.cfg, cfg);
let resumoFechados = read(K.resumoFechados, []); if (!Array.isArray(resumoFechados)) resumoFechados = [];
let resumoN = null;
let ocultos = read(K.ocultos, []); if (!Array.isArray(ocultos)) ocultos = [];
let notas = read(K.notas, {}); if (!notas || typeof notas !== 'object' || Array.isArray(notas)) notas = {};

let tab = 'macros', opened = false;
let launch = null;
let host, root, panel, toast, search, list, pageThemeStyle = null;
let wikiCat = 'Todas', wikiQuery = '';

async function defaults() {
  if (Array.isArray(macros)) return;
  try {
    const r = await fetch(api.getURL('assets/default-macros.json'));
    macros = r.ok ? await r.json() : [];
  } catch (_) { macros = []; }
  write(K.macros, macros);
}

// Encerramento resumido + canais oficiais (texto simples: o chat do Interact não mostra links em Markdown).
const ENCERRAMENTO = 'Obrigado pelo contato com a Central de Atendimento de TI do TJMA. Tenha um ótimo dia!\n\n' +
  'Se precisar de novo, estamos à disposição:\n' +
  '💻 Atendimento em TI (PJe, sistemas, computadores, e-mail e demais serviços)\n' +
  '⏰ Segunda a sexta, das 7h às 19h (exceto feriados)\n\n' +
  '📧 E-mail: informatica@tjma.jus.br\n' +
  '📱 WhatsApp: https://wa.me/559820552054\n' +
  '🌐 Portal de Suporte: https://www.tjma.jus.br/chat-atendimento\n' +
  '✈️ Telegram: https://t.me/Atendimento_Informatica_TJMA_bot\n' +
  '☎️ Central de Serviços: (98) 2055-2055';
// Ajustes que rodam uma única vez por navegador.
function migrar() {
  const feitos = read(K.migr, []);
  const marcar = k => { feitos.push(k); write(K.migr, feitos); };
  if (!Array.isArray(macros)) return;
  if (!feitos.includes('1.11-ordem')) {
    // a partir da 1.11 a ordem da lista é manual; guarda a ordem que aparecia antes (categoria, nome)
    // e mantém a numeração Alt+Shift das favoritas (antes: por categoria, na ordem de cadastro)
    const favAntes = macros.filter(m => m.pinned).sort((a, b) => String(a.cat).localeCompare(String(b.cat), 'pt-BR'));
    const ord = [...macros].sort((a, b) => catDe(a).localeCompare(catDe(b), 'pt-BR') || String(a.title).localeCompare(String(b.title), 'pt-BR'));
    let k = 0;
    macros = ord.map(m => m.pinned ? favAntes[k++] : m);
    write(K.macros, macros);
    marcar('1.11-ordem');
  }
  if (!feitos.includes('1.11-encerramento')) {
    const e = macros.find(m => norm(m.title).trim() === 'encerramento');
    if (e) e.text = ENCERRAMENTO;
    else macros.push({ id: Date.now(), title: 'Encerramento', cat: 'Encerramento', text: ENCERRAMENTO, pinned: true });
    write(K.macros, macros);
    marcar('1.11-encerramento');
  }
  if (!feitos.includes('1.13-icones')) {
    // WhatsApp e Telegram tinham o mesmo ícone (💬) e o link do WhatsApp era comprido demais
    macros.forEach(m => {
      m.text = String(m.text)
        .replace(/💬\s*WhatsApp:\s*http:\/\/wa\.me\/559820552054\S*/g, '📱 WhatsApp: https://wa.me/559820552054')
        .replace(/💬\s*Telegram:/g, '✈️ Telegram:');
    });
    write(K.macros, macros);
    marcar('1.13-icones');
  }
}

function notice(msg, type) {
  if (!toast) return;
  toast.textContent = msg;
  toast.dataset.type = type || 'info';
  toast.classList.add('show');
  clearTimeout(notice.t);
  notice.t = setTimeout(() => toast.classList.remove('show'), 2500);
}

/* ================================================================
   FRAMES, TELA DE ATENDIMENTO E EDITOR DO INTERACT
================================================================ */
function* frames(win = window) {
  yield win;
  for (let i = 0; i < win.frames.length; i++) {
    let f;
    try { f = win.frames[i]; void f.document; } catch (_) { continue; } // frame de outra origem
    yield* frames(f);
  }
}
const ehTopo = w => w.parent === w;

function janelaVisivel(win) {
  for (let w = win; !ehTopo(w); w = w.parent) {
    const f = w.frameElement;
    if (!f) return false;
    const r = f.getBoundingClientRect();
    const cs = w.parent.getComputedStyle(f);
    if (r.width < 1 || r.height < 1 || r.right <= 0 || r.bottom <= 0 || cs.display === 'none' || cs.visibility === 'hidden') return false;
  }
  return true;
}

function temCampoDeSenhaVisivel() {
  for (const w of frames()) {
    try {
      for (const i of w.document.querySelectorAll('input[type=password]')) {
        const r = i.getBoundingClientRect(), cs = w.getComputedStyle(i);
        if (r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden') return true;
      }
    } catch (_) {}
  }
  return false;
}

// O painel só aparece na tela de atendimento (existe o painel principal e não há campo de senha visível).
function emAtendimento() {
  const p = document.getElementById('pnlTelaPrincipal');
  if (!p) return false;
  const r = p.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return false;
  return !temCampoDeSenhaVisivel();
}

const trechos = new WeakMap(); // última posição do cursor em cada editor
function acompanharSelecao(ed) {
  try {
    if (ed.d.__zeusSelecao) return;
    ed.d.__zeusSelecao = true;
    ed.d.addEventListener('selectionchange', () => {
      try {
        const s = ed.d.getSelection();
        if (s?.rangeCount && ed.b.contains(s.getRangeAt(0).commonAncestorContainer)) trechos.set(ed.d, s.getRangeAt(0).cloneRange());
      } catch (_) {}
    });
  } catch (_) {}
}

// Editor de mensagens: documento em modo de edição (RichTextArea do GWT), visível e maior.
// Não usa campos comuns da página (ex.: "Dados Associados") para nunca inserir no lugar errado.
function acharEditor() {
  let melhor = null;
  for (const w of frames()) {
    if (ehTopo(w)) continue;
    try {
      const d = w.document, b = d.body;
      if (!b || !(d.designMode === 'on' || b.isContentEditable)) continue;
      if (!janelaVisivel(w)) continue;
      const r = w.frameElement.getBoundingClientRect();
      if (r.width < 80 || r.height < 25) continue;
      const area = r.width * r.height;
      if (!melhor || area > melhor.area) melhor = { w, d, b, area };
    } catch (_) {}
  }
  if (melhor) acompanharSelecao(melhor);
  return melhor;
}

// O Interact higieniza o HTML do editor. Para não disparar o aviso de "tags inválidas",
// a macro entra apenas como texto puro + <br>, nunca como <div>, <p>, <span> ou atributos.
function paraTextoSimples(bruto) {
  let v = String(bruto ?? '').replace(/\r\n?/g, '\n');
  if (/<\/?(?:p|div|br|span|b|strong|i|em|u|ul|ol|li|a|font|table|tr|td)\b[^>]*>/i.test(v) || /&(?:nbsp|amp|lt|gt|quot|#\d+);/i.test(v)) {
    // Só as tags de formatação conhecidas viram quebra/texto; qualquer outro "<...>" (ex.: <F5>) é preservado.
    v = v.replace(/<(?!\/?(?:p|div|br|span|b|strong|i|em|u|ul|ol|li|a|font|table|tr|td)\b)/gi, '&lt;');
    const doc = new DOMParser().parseFromString(v, 'text/html');
    doc.querySelectorAll('br').forEach(n => n.replaceWith('\n'));
    doc.querySelectorAll('p,div,li,tr').forEach(n => n.append('\n'));
    v = doc.body.textContent || '';
  }
  return v.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function emitirEventos(alvos, texto) {
  for (const t of alvos) {
    try { t.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: texto })); }
    catch (_) { try { t.dispatchEvent(new Event('input', { bubbles: true })); } catch (__) {} }
    try { t.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
  }
  try { alvos[0].dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: ' ', code: 'Space' })); } catch (_) {}
}

function inserir(texto, msgOk, opts) {
  const ed = acharEditor();
  if (!ed) { notice('Abra um atendimento e tente novamente: não encontrei a caixa de mensagem.', 'warn'); return false; }
  if (!paraTextoSimples(texto)) { notice('Esta macro está vazia.', 'warn'); return false; }
  const { w, d, b } = ed;
  try {
    w.focus(); b.focus();
    const sel = d.getSelection();
    const dentro = r => r && b.contains(r.commonAncestorContainer);
    let r = trechos.get(d);
    if (opts && opts.substituir) { r = d.createRange(); r.selectNodeContents(b); } // troca todo o texto do editor (revisão)
    else {
      if (!dentro(r)) r = sel?.rangeCount && dentro(sel.getRangeAt(0)) ? sel.getRangeAt(0).cloneRange() : null;
      if (!r) { r = d.createRange(); r.selectNodeContents(b); r.collapse(false); }
      // cursor no meio de uma palavra (ex.: posição antiga do editor): coloca no fim, numa linha nova, em vez de partir a palavra
      try {
        const antes = d.createRange(); antes.selectNodeContents(b); antes.setEnd(r.startContainer, r.startOffset);
        const depois = d.createRange(); depois.selectNodeContents(b); depois.setStart(r.endContainer, r.endOffset);
        if (/[\p{L}\p{N}]$/u.test(antes.toString()) && /^[\p{L}\p{N}]/u.test(depois.toString())) {
          r = d.createRange(); r.selectNodeContents(b); r.collapse(false);
          if (b.textContent.trim()) texto = '\n' + texto;
        }
      } catch (_) {}
    }
    r.deleteContents();
    const plano = String(texto).startsWith('\n') ? '\n' + paraTextoSimples(texto) : paraTextoSimples(texto);

    const frag = d.createDocumentFragment();
    let ultimo = null;
    plano.split('\n').forEach((linha, i) => {
      if (i) { ultimo = d.createElement('br'); frag.appendChild(ultimo); }
      if (linha) { ultimo = d.createTextNode(linha); frag.appendChild(ultimo); }
    });
    r.insertNode(frag);
    if (ultimo && ultimo.nodeName === 'BR' && !ultimo.nextSibling) ultimo.after(d.createElement('br'));
    if (ultimo) {
      const c = d.createRange();
      c.setStartAfter(ultimo); c.collapse(true);
      sel.removeAllRanges(); sel.addRange(c);
      trechos.set(d, c.cloneRange());
    }
    emitirEventos([b, d, w], plano); // o GWT sincroniza o editor por esses eventos; nada é enviado
    notice(msgOk || 'Macro inserida no editor. Revise antes de enviar.', 'success');
    return true;
  } catch (err) {
    console.warn('[Interact Releases] Erro ao inserir macro:', err);
    notice('Não foi possível inserir a macro. Nada foi enviado.', 'error');
    return false;
  }
}

/* ================================================================
   MACROS
================================================================ */
const favoritas = () => (macros || []).filter(m => m.pinned).slice(0, 9); // ordem manual (arraste na lista)
function usoMacro(m) {
  m.usos = (m.usos || 0) + 1; m.ultimo = Date.now();
  try { write(K.macros, macros); } catch (_) {}
}
function usarMacro(m) {
  usoMacro(m);
  inserir(vars(m.text));
}
// ---------- Busca (também usada pela paleta do "/") ----------
// Sem acento e sem diferença de maiúsculas; todas as palavras precisam aparecer (no nome, categoria ou texto).
// O nome pesa mais que a categoria, que pesa mais que o texto; favoritas e mais usadas desempatam.
const catDe = m => String(m.cat || '').trim() || 'Geral';
const termosBusca = q => norm(q).split(/\s+/).filter(Boolean);
function buscarMacros(q, cat) {
  let base = [...(macros || [])];
  if (cat === '★') base = base.filter(m => m.pinned);
  else if (cat && cat !== 'Todas') base = base.filter(m => catDe(m) === cat);
  const ts = termosBusca(q);
  if (!ts.length) return cat === '★' ? base : base.sort((a, b) => catDe(a).localeCompare(catDe(b), 'pt-BR')); // favoritas: ordem manual pura; demais: por categoria, e dentro dela a ordem manual
  return base.map(m => {
    const t = norm(m.title), c = norm(catDe(m)), x = norm(m.text);
    let sc = 0;
    for (const w of ts) {
      if (t.includes(w)) sc += t.startsWith(w) || t.includes(' ' + w) ? 6 : 4;
      else if (c.includes(w)) sc += 2;
      else if (x.includes(w)) sc += 1;
      else return null;
    }
    return { m, sc: sc + (m.pinned ? 0.5 : 0) + Math.min(m.usos || 0, 20) / 40 };
  }).filter(Boolean).sort((a, b) => b.sc - a.sc).map(r => r.m);
}
// Destaca os termos buscados (comparação sem acento; o texto mostrado mantém os acentos).
function destacar(texto, ts) {
  const t = String(texto ?? '');
  const n = norm(t);
  if (!ts.length || n.length !== t.length) return esc(t);
  const marca = new Array(t.length).fill(false);
  ts.forEach(w => { let i = n.indexOf(w); while (i >= 0) { for (let k = i; k < i + w.length; k++) marca[k] = true; i = n.indexOf(w, i + w.length); } });
  let out = '', dentro = false;
  for (let i = 0; i < t.length; i++) {
    if (marca[i] !== dentro) { out += marca[i] ? '<mark>' : '</mark>'; dentro = marca[i]; }
    out += esc(t[i]);
  }
  return out + (dentro ? '</mark>' : '');
}
const comVariaveis = html => html.replace(/{{\s*[a-z_]+\s*}}/gi, v => '<span class="mvar">' + v + '</span>');
const linhaUnica = t => String(t || '').replace(/\s+/g, ' ').trim();

let macroCat = 'Todas', macroSel = 0, macroAberta = null, macroLinhas = [];
const MACROS_CSS = [
  '.mtop{display:flex;gap:6px;align-items:center;flex:none}.mtop .search{flex:1;min-width:0}.mtop .action{margin:0;white-space:nowrap}',
  '.mcats{flex:none;margin-top:6px;overflow:auto;resize:vertical;min-height:30px;max-height:240px;padding-bottom:4px}',
  '.mbarra{display:flex;flex-wrap:wrap;gap:4px;flex:none;margin-top:7px}.mbarra button{border:1px solid #d6dfeb;border-radius:12px;background:#fff;padding:3px 9px;font:11px Segoe UI,Arial,sans-serif;color:#475569;cursor:pointer}.mbarra button:hover{border-color:#8eabef;color:#315cc0}.mbarra button.on{background:#e8efff;border-color:#8eabef;color:#315cc0}',
  '.list.compacta .main small{display:none}.list.compacta .macro{padding-top:6px;padding-bottom:6px}',
  '.catrow{display:flex;align-items:center;gap:8px;margin:6px 0}.catrow input{flex:1;margin:0!important}.catrow span{min-width:22px;text-align:center;color:#64748b;font-size:12px}.catrow .action{margin:0;padding:6px 8px}',
  '.panel[data-theme=dark] .mbarra button{background:#2d3948;border-color:#4a586b;color:#c9d5e6}.panel[data-theme=dark] .mbarra button.on{background:#304262;color:#a9c4ff}',
  '.mgrupo{position:sticky;top:0;z-index:1;padding:6px 12px;font-size:10px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#718096;background:#f3f6fb;border-bottom:1px solid #edf1f6}',
  '.macro{position:relative;gap:6px;padding:9px 8px 9px 12px}.macro.sel{background:#e8efff;box-shadow:inset 3px 0 #315cc0}',
  '.main{min-width:0}.main b{font-size:13px}.main small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.main mark{background:#fde68a;color:inherit;border-radius:3px;padding:0 1px}',
  '.macts{display:flex;gap:2px;opacity:0;transition:opacity .12s}.macro:hover .macts,.macro.sel .macts,.macro.aberta .macts{opacity:1}',
  '.mbtn{border:0;background:transparent;border-radius:7px;width:28px;height:28px;cursor:pointer;font-size:14px;line-height:28px;padding:0}.mbtn:hover{background:#dbe5f6}',
  '.mprev{padding:9px 12px 11px;border-bottom:1px solid #edf1f6;background:#f8fafd;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;line-height:1.5;color:#34445c}',
  '.mprev .mprevacts{display:flex;gap:6px;margin-top:8px;white-space:normal}.mprev .action{margin:0}',
  '.mvar{background:#e3ebf7;color:#315cc0;border-radius:5px;padding:0 4px;font-weight:600;font-size:11px}',
  '.macro[draggable=true]{cursor:grab}.macro.arrastando{opacity:.45}.macro.alvo-cima{box-shadow:inset 0 3px #315cc0}.macro.alvo-baixo{box-shadow:inset 0 -3px #315cc0}',
  '.mcats{flex-wrap:wrap;overflow:visible!important}',
  '.expira{position:fixed;z-index:40;top:14px;left:50%;transform:translateX(-50%);display:flex;gap:12px;align-items:center;width:min(560px,calc(100vw - 30px));padding:14px 16px;border-radius:14px;background:#fff7e6;border:2px solid #f59e0b;color:#5b3b00;box-shadow:0 18px 50px #0f172a66;font:13px Segoe UI,Arial,sans-serif;animation:pop .2s ease-out}',
  '.expira.urgente{background:#fdecec;border-color:#dc2626;color:#7a1414;animation:pop .2s ease-out,treme .5s 2}@keyframes treme{25%{transform:translateX(calc(-50% - 6px))}75%{transform:translateX(calc(-50% + 6px))}}',
  '.expira-ico{font-size:28px}.expira-txt{flex:1;min-width:0}.expira-txt b{display:block;font-size:14px}.expira-txt span{display:block;margin-top:3px;line-height:1.4}.expira-bts{display:flex;gap:6px}.expira .action{margin:0}',
  '.cham-btn{position:fixed;z-index:5;width:16px;height:48px;border:1px solid #94a3b8;border-radius:8px;background:#ffffffee;color:#334155;cursor:pointer;font:700 16px/44px Segoe UI,Arial,sans-serif;padding:0;box-shadow:0 1px 4px #0003;opacity:.75}.cham-btn:hover{opacity:1}.cham-btn:hover{background:#e8efff;border-color:#315cc0;color:#315cc0}',
  '.cham-aba{position:fixed;z-index:5;left:0;width:24px;padding:10px 0;border:1px solid #94a3b8;border-left:0;border-radius:0 10px 10px 0;background:#315cc0;color:#fff;cursor:pointer;font:600 12px Segoe UI,Arial,sans-serif;writing-mode:vertical-rl;box-shadow:2px 2px 8px #0003}.cham-aba:hover{filter:brightness(1.1)}.cham-aba.nova{animation:piscaFundo 1s infinite}@keyframes piscaFundo{50%{background:#d97706}}',
  '.cham-btn[hidden],.cham-aba[hidden]{display:none}',
  '.mdica{flex:none;margin-top:6px;font-size:11px;color:#8794a8;text-align:center}',
  '.mvars{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}.mvars button{border:1px solid #cbd5e1;background:#fff;border-radius:6px;padding:3px 7px;font:11px Segoe UI,Arial,sans-serif;color:#315cc0;cursor:pointer}.mvars button:hover{background:#e8efff}',
  '.mpreview{margin-top:5px;padding:9px 10px;border:1px dashed #cbd5e1;border-radius:8px;background:#fff;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 Segoe UI,Arial,sans-serif;color:#34445c;max-height:160px;overflow:auto;font-weight:400}',
  '.mfav{display:flex!important;align-items:center;gap:6px;margin:10px 0;font-size:12px;color:#526178;cursor:pointer}.mfav input{display:inline-block!important;width:auto!important;margin:0!important;accent-color:#315cc0}',
  '.editmodal footer .esq{margin-right:auto;display:flex;gap:6px}.mconta{float:right;font-weight:400;color:#8794a8}',
  '.panel[data-theme=dark] .mgrupo{background:#202833;color:#9baac0;border-color:#3b4655}.panel[data-theme=dark] .macro.sel{background:#303d4d}.panel[data-theme=dark] .mbtn:hover{background:#3b4a5e}.panel[data-theme=dark] .mprev{background:#1f2731;color:#d7e0ec;border-color:#3b4655}.panel[data-theme=dark] .mvar{background:#2f3b52;color:#a9c4ff}.panel[data-theme=dark] .main mark{background:#8a6d1a;color:#fff}',
  '.panel[data-theme=dark] .mvars button,.panel[data-theme=dark] .mpreview{background:#1b232d;border-color:#4a586b;color:#d7e0ec}.panel[data-theme=dark] .mfav{color:#c0ccdc}'
].join('\n');

// ---------- Arrastar para reordenar (só sem busca, dentro do mesmo grupo) ----------
let arrasto = null;
function ligarArrasto(row, m, grupo) {
  row.draggable = true;
  row.dataset.grupo = grupo;
  row.addEventListener('dragstart', e => {
    arrasto = { m, grupo };
    row.classList.add('arrastando');
    try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(m.id)); } catch (_) {}
  });
  row.addEventListener('dragend', () => { arrasto = null; row.classList.remove('arrastando'); list.querySelectorAll('.alvo-cima,.alvo-baixo').forEach(x => x.classList.remove('alvo-cima', 'alvo-baixo')); });
  row.addEventListener('dragover', e => {
    if (!arrasto || arrasto.m === m || arrasto.grupo !== grupo) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'move'; } catch (_) {}
    const r = row.getBoundingClientRect(), cima = e.clientY < r.top + r.height / 2;
    row.classList.toggle('alvo-cima', cima); row.classList.toggle('alvo-baixo', !cima);
  });
  row.addEventListener('dragleave', () => row.classList.remove('alvo-cima', 'alvo-baixo'));
  row.addEventListener('drop', e => {
    if (!arrasto || arrasto.m === m || arrasto.grupo !== grupo) return;
    e.preventDefault();
    const r = row.getBoundingClientRect(), cima = e.clientY < r.top + r.height / 2;
    moverMacro(arrasto.m, m, cima);
  });
}
function moverMacro(mov, alvo, antes) {
  const arr = macros.filter(x => x !== mov);
  const i = arr.indexOf(alvo);
  if (i < 0) return;
  arr.splice(antes ? i : i + 1, 0, mov);
  macros = arr;
  write(K.macros, macros);
  macroSel = 0;
  drawMacros();
  notice(mov.pinned ? 'Ordem salva. Os atalhos Alt+Shift seguem a ordem das favoritas.' : 'Ordem salva.', 'success');
}

function renderMacros() {
  const view = panel.querySelector('#view');
  view.innerHTML = '<div class="mtop"><input class="search" id="search" placeholder="Buscar macro…" title="↑ ↓ escolhe · Enter insere · arraste para reordenar" autocomplete="off"><button class="action primary" id="mnova" title="Criar uma macro nova">+ Nova</button><button class="action mopc' + (cfg.macroBarra ? ' on' : '') + '" id="mopc" title="Opções da lista: categorias, mais usadas, compacta">⋯</button></div>' +
    '<div class="mbarra"' + (cfg.macroBarra ? '' : ' hidden') + '><button data-b="cats" title="Mostrar/esconder as categorias">🏷 Categorias ' + (cfg.macroCats ? '▾' : '▸') + '</button><button data-b="mais" title="Quantas mais usadas mostrar (clique para mudar)">⭐ Mais usadas: ' + (cfg.macroMais || 'não') + '</button><button data-b="comp" class="' + (cfg.macroCompacto ? 'on' : '') + '" title="Lista compacta (só o nome)">☰ Compacta</button><button data-b="edcats" title="Renomear, juntar ou apagar categorias">✏️ Editar categorias</button></div>' +
    '<div class="wiki-cats mcats" id="mcats" title="Arraste o canto de baixo para ajustar a altura"></div><div class="list' + (cfg.macroCompacto ? ' compacta' : '') + '" id="list"></div>' +
    '';
  search = view.querySelector('#search');
  list = view.querySelector('#list');
  macroSel = 0;
  search.addEventListener('input', () => { macroSel = 0; drawMacros(); });
  search.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!macroLinhas.length) return;
      macroSel = Math.max(0, Math.min(macroLinhas.length - 1, macroSel + (e.key === 'ArrowDown' ? 1 : -1)));
      marcarSelecionada();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const m = macroLinhas[macroSel];
      if (m) usarMacro(m);
    } else if (e.key === 'Escape' && search.value) {
      e.preventDefault(); e.stopPropagation(); search.value = ''; macroSel = 0; drawMacros();
    }
  });
  view.querySelector('#mnova').addEventListener('click', () => openMacroEditor());
  view.querySelector('#mopc').addEventListener('click', () => { cfg.macroBarra = !cfg.macroBarra; salvarCfg(); renderMacros(); search.focus(); });
  view.querySelectorAll('.mbarra button').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.b;
    if (k === 'cats') cfg.macroCats = !cfg.macroCats;
    else if (k === 'mais') { const o = [4, 6, 8, 12, 0]; cfg.macroMais = o[(o.indexOf(cfg.macroMais) + 1) % o.length]; }
    else if (k === 'comp') cfg.macroCompacto = !cfg.macroCompacto;
    else if (k === 'edcats') { editarCategorias(); return; }
    salvarCfg(); renderMacros(); search.focus();
  }));
  // altura das categorias ajustável (arrastando o canto); fica guardada
  const catsEl = view.querySelector('#mcats');
  if (cfg.macroCatsAlt) catsEl.style.height = cfg.macroCatsAlt + 'px';
  if (window.ResizeObserver) {
    let t = null;
    new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { const h = Math.round(catsEl.getBoundingClientRect().height); if (catsEl.style.height && h > 20 && h !== cfg.macroCatsAlt) { cfg.macroCatsAlt = h; salvarCfg(); } }, 300); }).observe(catsEl);
  }
  drawMacros();
}

// Renomear (ou juntar, usando um nome que já existe) e apagar categorias. Apagar manda as macros para "Geral".
function editarCategorias() {
  const back = document.createElement('div'); back.className = 'modalback';
  const m = document.createElement('section'); m.className = 'editmodal';
  const desenhar = () => {
    const cont = new Map();
    (macros || []).forEach(x => cont.set(catDe(x), (cont.get(catDe(x)) || 0) + 1));
    const cats = [...cont.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    m.innerHTML = '<header><b>🏷 Categorias das macros</b><button class="closemodal">✕</button></header>' +
      '<div class="tkinfo">Mude o nome e clique fora do campo. Usar o nome de outra categoria junta as duas.</div>' +
      cats.map((c, i) => '<div class="catrow"><input data-i="' + i + '" value="' + esc(c) + '"><span>' + cont.get(c) + '</span><button class="action danger" data-del="' + i + '" title="Apagar (as macros vão para Geral)">🗑</button></div>').join('') +
      '<footer><button class="action primary fechar">Pronto</button></footer>';
    m.querySelector('.closemodal').addEventListener('click', fechar);
    m.querySelector('.fechar').addEventListener('click', fechar);
    m.querySelectorAll('.catrow input').forEach(inp => inp.addEventListener('change', () => {
      const antigo = cats[Number(inp.dataset.i)], novo = inp.value.trim() || 'Geral';
      if (novo === antigo) return;
      macros.forEach(x => { if (catDe(x) === antigo) x.cat = novo; });
      write(K.macros, macros); if (macroCat === antigo) macroCat = novo;
      notice('Categoria "' + antigo + '" agora é "' + novo + '".', 'success'); desenhar();
    }));
    m.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
      const c = cats[Number(b.dataset.del)];
      if (!confirm('Apagar a categoria "' + c + '"? As ' + cont.get(c) + ' macros dela vão para "Geral".')) return;
      macros.forEach(x => { if (catDe(x) === c) x.cat = 'Geral'; });
      write(K.macros, macros); if (macroCat === c) macroCat = 'Todas'; desenhar();
    }));
  };
  const fechar = () => { back.remove(); m.remove(); if (tab === 'macros') renderMacros(); };
  back.addEventListener('click', fechar);
  m.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(); } });
  root.append(back, m);
  desenhar();
}

function marcarSelecionada() {
  const linhas = list.querySelectorAll('.macro');
  linhas.forEach((r, i) => r.classList.toggle('sel', i === macroSel));
  if (linhas[macroSel]) linhas[macroSel].scrollIntoView({ block: 'nearest' });
}

function drawMacros() {
  const q = search.value || '';
  const ts = termosBusca(q);
  // filtros por categoria
  const todas = macros || [];
  const cont = new Map();
  todas.forEach(m => { const c = catDe(m); cont.set(c, (cont.get(c) || 0) + 1); });
  const nFav = todas.filter(m => m.pinned).length;
  if (macroCat !== 'Todas' && macroCat !== '★' && !cont.has(macroCat)) macroCat = 'Todas';
  if (macroCat === '★' && !nFav) macroCat = 'Todas';
  const chips = [['Todas', 'Todas', todas.length]];
  if (nFav) chips.push(['★', '★ Favoritas', nFav]);
  [...cont.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR')).forEach(c => chips.push([c, c, cont.get(c)]));
  const catsEl = panel.querySelector('#mcats');
  catsEl.innerHTML = chips.map(([v, r, n]) => '<button class="wiki-chip' + (v === macroCat ? ' active' : '') + '" data-v="' + esc(v) + '">' + esc(r) + ' <span style="opacity:.6">' + n + '</span></button>').join('');
  catsEl.style.display = chips.length > 2 && cfg.macroCats && cfg.macroBarra ? '' : 'none';
  catsEl.querySelectorAll('.wiki-chip').forEach(b => b.addEventListener('click', () => { macroCat = b.dataset.v; macroSel = 0; drawMacros(); search.focus(); }));

  const rows = buscarMacros(q, macroCat);
  list.innerHTML = '';
  macroLinhas = [];
  if (!ts.length && macroCat === 'Todas' && cfg.macroMais && cfg.macroBarra) {
    const top = todas.filter(m => (m.usos || 0) >= 2).sort((a, b) => b.usos - a.usos || (b.ultimo || 0) - (a.ultimo || 0)).slice(0, cfg.macroMais);
    if (top.length) {
      const tr = document.createElement('div'); tr.className = 'maisusadas';
      tr.style.padding = '8px 10px';
      tr.innerHTML = '<small>Mais usadas</small>';
      top.forEach(m => { const b = document.createElement('button'); b.className = 'chipc'; b.textContent = aparar(m.title, 22); b.title = m.title; b.addEventListener('click', () => usarMacro(m)); tr.append(b); });
      list.append(tr);
    }
  }
  if (!rows.length) {
    const vazio = document.createElement('div'); vazio.className = 'empty';
    vazio.innerHTML = (todas.length ? 'Nenhuma macro encontrada' + (q.trim() ? ' para “' + esc(q.trim()) + '”' : '') + '.' : 'Você ainda não tem macros.') +
      '<br><button class="action primary" id="mcriar">+ Criar macro' + (q.trim() ? ' “' + esc(aparar(q.trim(), 24)) + '”' : '') + '</button>';
    vazio.querySelector('#mcriar').addEventListener('click', () => openMacroEditor(null, { title: q.trim() }));
    list.append(vazio);
    return;
  }
  // sem busca: favoritas no topo e o resto agrupado por categoria; com busca: lista por relevância
  const fav = favoritas();
  let grupos;
  if (!ts.length && macroCat === 'Todas') {
    const fixas = (macros || []).filter(m => m.pinned && rows.includes(m)) /* favoritas na ordem manual (a mesma dos atalhos) */, resto = rows.filter(m => !m.pinned);
    grupos = fixas.length ? [['★ Favoritas', fixas]] : [];
    const porCat = new Map();
    resto.forEach(m => { const c = catDe(m); if (!porCat.has(c)) porCat.set(c, []); porCat.get(c).push(m); });
    porCat.forEach((ms, c) => grupos.push([c, ms]));
  } else grupos = [['', rows]];
  const mostrarCat = ts.length > 0 || macroCat === '★';

  grupos.forEach(([titulo, ms]) => {
    if (titulo && grupos.length > 1) { const h = document.createElement('div'); h.className = 'mgrupo'; h.textContent = titulo; list.append(h); }
    ms.forEach(m => {
      const idx = macroLinhas.length;
      macroLinhas.push(m);
      const aberta = macroAberta === m.id;
      const row = document.createElement('div');
      row.className = 'macro' + (idx === macroSel ? ' sel' : '') + (aberta ? ' aberta' : '');
      if (!ts.length) ligarArrasto(row, m, titulo || macroCat);
      const nF = fav.indexOf(m) + 1;
      const main = document.createElement('div');
      main.className = 'main';
      main.title = 'Inserir no editor' + (m.usos ? ' · usada ' + m.usos + '×' : '');
      main.innerHTML = '<b>' + destacar(m.title, ts) + (nF ? ' <span class="keyb">Alt+Shift+' + nF + '</span>' : '') + '</b>' +
        '<small>' + (mostrarCat ? esc(catDe(m)) + ' · ' : '') + destacar(aparar(linhaUnica(m.text), 140), ts) + '</small>';
      main.addEventListener('click', () => usarMacro(m));
      const acts = document.createElement('div');
      acts.className = 'macts';
      acts.innerHTML = '<button class="mbtn" data-a="ver" title="' + (aberta ? 'Fechar o texto' : 'Ver o texto completo') + '">' + (aberta ? '▴' : '👁') + '</button><button class="mbtn" data-a="copiar" title="Copiar (com as variáveis preenchidas)">📋</button><button class="mbtn" data-a="editar" title="Editar">✏️</button>';
      acts.querySelector('[data-a=ver]').addEventListener('click', () => { macroAberta = aberta ? null : m.id; macroSel = idx; drawMacros(); });
      acts.querySelector('[data-a=copiar]').addEventListener('click', () => { usoMacro(m); copiar(vars(m.text), 'Macro copiada.'); });
      acts.querySelector('[data-a=editar]').addEventListener('click', () => openMacroEditor(m));
      const favBtn = document.createElement('button');
      favBtn.className = 'fav';
      favBtn.textContent = m.pinned ? '★' : '☆';
      favBtn.title = m.pinned ? 'Tirar das favoritas' : 'Favoritar (as 9 primeiras ganham Alt+Shift+1…9)';
      favBtn.addEventListener('click', () => { m.pinned = !m.pinned; write(K.macros, macros); drawMacros(); });
      row.append(main, acts, favBtn);
      list.append(row);
      if (aberta) {
        const prev = document.createElement('div');
        prev.className = 'mprev';
        prev.innerHTML = comVariaveis(esc(m.text)) + '<div class="mprevacts"><button class="action primary" data-a="ins">Inserir</button><button class="action" data-a="cop">Copiar</button><button class="action" data-a="ed">Editar</button></div>';
        prev.querySelector('[data-a=ins]').addEventListener('click', () => usarMacro(m));
        prev.querySelector('[data-a=cop]').addEventListener('click', () => { usoMacro(m); copiar(vars(m.text), 'Macro copiada.'); });
        prev.querySelector('[data-a=ed]').addEventListener('click', () => openMacroEditor(m));
        list.append(prev);
      }
    });
  });
  if (macroSel >= macroLinhas.length) macroSel = Math.max(0, macroLinhas.length - 1);
}

/* ================================================================
   MINI WIKI (somente armazenamento local)
================================================================ */
const wikiCategorias = () => ['Todas', ...new Set(articles.map(a => a.category || 'Geral'))];
function wikiFiltrados() {
  const q = wikiQuery.toLocaleLowerCase('pt-BR');
  return articles
    .filter(a => (wikiCat === 'Todas' || (a.category || 'Geral') === wikiCat) &&
      [a.title, a.category, (a.tags || []).join(' '), a.summary, a.content].join(' ').toLocaleLowerCase('pt-BR').includes(q))
    .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
}
const wikiSalvar = () => write(K.wiki, articles);

function renderWiki() {
  const view = panel.querySelector('#view');
  if (!wikiCategorias().includes(wikiCat)) wikiCat = 'Todas';
  view.innerHTML = '';
  const top = document.createElement('div');
  top.className = 'wiki-top';
  top.innerHTML = '<div class="wiki-heading"><div><b>📚 Mini Wiki</b><small>Orientações e soluções para a equipe</small></div><button class="action primary" id="wnew">+ Novo artigo</button></div>' +
    '<input class="search" id="wsearch" placeholder="Buscar sistema, erro ou orientação..." autocomplete="off" value="' + esc(wikiQuery) + '"><div class="wiki-cats"></div>';
  view.append(top);
  const chips = top.querySelector('.wiki-cats');
  wikiCategorias().forEach(c => {
    const b = document.createElement('button');
    b.className = 'wiki-chip' + (c === wikiCat ? ' active' : '');
    b.textContent = c;
    b.addEventListener('click', () => { wikiCat = c; renderWiki(); });
    chips.append(b);
  });
  top.querySelector('#wnew').addEventListener('click', () => editarArtigo());
  top.querySelector('#wsearch').addEventListener('input', e => {
    wikiQuery = e.target.value;
    view.querySelector('.wiki-list')?.replaceWith(wikiLista());
  });
  view.append(wikiLista());
}

function wikiLista() {
  const box = document.createElement('div');
  box.className = 'list wiki-list';
  const rows = wikiFiltrados();
  if (!rows.length) {
    box.innerHTML = articles.length
      ? '<div class="wiki-empty"><div>🔎</div><b>Nada encontrado</b><p>Tente outra palavra ou outra categoria.</p></div>'
      : '<div class="wiki-empty"><div>📖</div><b>Nenhum artigo cadastrado</b><p>Crie orientações sobre sistemas, erros frequentes, acessos e procedimentos.</p><button class="action primary" id="wfirst">Criar primeiro artigo</button></div>';
    box.querySelector('#wfirst')?.addEventListener('click', () => editarArtigo());
    return box;
  }
  rows.forEach(a => {
    const card = document.createElement('article');
    card.className = 'wiki-card';
    const tags = Array.isArray(a.tags) ? a.tags : [];
    card.innerHTML = '<span class="wiki-category">' + esc(a.category || 'Geral') + '</span><h3>' + esc(a.title) + '</h3><p>' +
      esc((a.summary || a.content || '').slice(0, 145)) + '</p><small>' + esc(tags.slice(0, 3).join(' · ')) + (tags.length ? ' · ' : '') + 'Abrir →</small>';
    card.addEventListener('click', () => wikiDetalhe(a.id));
    box.append(card);
  });
  return box;
}

function wikiDetalhe(id) {
  const view = panel.querySelector('#view');
  const a = articles.find(x => x.id === id);
  if (!a) return renderWiki();
  const data = new Date(a.updatedAt || a.createdAt || Date.now()).toLocaleDateString('pt-BR');
  view.innerHTML = '<div class="wiki-detail"><button class="wiki-back" id="wback">← Todos os artigos</button>' +
    '<div class="wiki-actions"><button class="action" id="wedit">Editar</button><button class="action danger" id="wdel">Excluir</button></div>' +
    '<span class="wiki-category">' + esc(a.category || 'Geral') + '</span><h2>' + esc(a.title) + '</h2>' +
    (a.summary ? '<p class="wiki-summary">' + esc(a.summary) + '</p>' : '') +
    '<div class="wiki-content">' + esc(a.content) + '</div>' +
    '<div class="wiki-tags">' + (a.tags || []).map(t => '<span>' + esc(t) + '</span>').join('') + '</div>' +
    '<small class="wiki-date">Atualizado em ' + esc(data) + '</small></div>';
  view.querySelector('#wback').addEventListener('click', renderWiki);
  view.querySelector('#wedit').addEventListener('click', () => editarArtigo(a));
  view.querySelector('#wdel').addEventListener('click', () => {
    if (!confirm('Excluir este artigo?')) return;
    articles = articles.filter(x => x.id !== id);
    wikiSalvar();
    notice('Artigo excluído.', 'success');
    renderWiki();
  });
}

function editarArtigo(a = null) {
  const back = document.createElement('div');
  back.className = 'wiki-modal-back';
  const modal = document.createElement('section');
  modal.className = 'wiki-modal';
  modal.innerHTML = '<header><div><b>' + (a ? 'Editar artigo' : 'Novo artigo') + '</b><small>Conteúdo salvo apenas neste navegador</small></div><button id="wx">✕</button></header>' +
    '<label>Título<input id="wt" maxlength="100" placeholder="Ex.: ABN NUP — erro ao protocolar"></label>' +
    '<div class="wiki-grid"><label>Categoria<input id="wc" maxlength="60" placeholder="Ex.: ABN NUP"></label><label>Palavras-chave<input id="wg" placeholder="acesso, erro, cadastro"></label></div>' +
    '<label>Resumo<textarea id="ws" rows="2" placeholder="Resumo curto (opcional)"></textarea></label>' +
    '<label>Orientação completa<textarea id="wb" rows="9" placeholder="Para quem é, como acessar, passos, erros conhecidos e soluções..."></textarea></label>' +
    '<footer><button class="action" id="wcancel">Cancelar</button><button class="action primary" id="wsave">Salvar artigo</button></footer>';
  root.append(back, modal);
  const close = () => { back.remove(); modal.remove(); };
  back.addEventListener('click', close);
  modal.querySelector('#wx').addEventListener('click', close);
  modal.querySelector('#wcancel').addEventListener('click', close);
  if (a) {
    modal.querySelector('#wt').value = a.title;
    modal.querySelector('#wc').value = a.category || '';
    modal.querySelector('#wg').value = (a.tags || []).join(', ');
    modal.querySelector('#ws').value = a.summary || '';
    modal.querySelector('#wb').value = a.content;
  }
  modal.querySelector('#wsave').addEventListener('click', () => {
    const title = modal.querySelector('#wt').value.trim();
    const content = modal.querySelector('#wb').value.trim();
    if (!title || !content) { notice('Preencha o título e a orientação completa.', 'warn'); return; }
    const agora = new Date().toISOString();
    const dados = {
      title, content,
      category: modal.querySelector('#wc').value.trim() || 'Geral',
      tags: modal.querySelector('#wg').value.split(',').map(x => x.trim()).filter(Boolean),
      summary: modal.querySelector('#ws').value.trim(),
      updatedAt: agora
    };
    if (a) Object.assign(a, dados);
    else articles.push({ id: 'wiki-' + Date.now(), ...dados, createdAt: agora });
    wikiSalvar();
    close();
    wikiCat = 'Todas'; wikiQuery = '';
    renderWiki();
    notice('Artigo salvo neste navegador.', 'success');
  });
  modal.querySelector('#wt').focus();
}

/* ================================================================
   CONFIGURAÇÕES, IMPORTAÇÃO E EXPORTAÇÃO
================================================================ */
function downloadJSON(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function normalizeMacros(data) {
  if (!Array.isArray(data)) throw new Error('O JSON precisa conter uma lista de macros.');
  return data.map((m, i) => {
    if (!m || typeof m !== 'object' || typeof m.title !== 'string' || typeof m.text !== 'string') throw new Error('Macro ' + (i + 1) + ' inválida: informe title e text.');
    return { id: m.id ?? Date.now() + i, title: m.title.trim(), cat: catDe(m), text: m.text, pinned: !!m.pinned, usos: Number(m.usos) || 0, ultimo: Number(m.ultimo) || 0 };
  }).filter(m => m.title && m.text);
}

function importJSON() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const incoming = normalizeMacros(JSON.parse(await file.text()));
      const replace = confirm('OK: substituir suas macros atuais.\nCancelar: adicionar as macros importadas às atuais.');
      macros = replace ? incoming : [...macros, ...incoming.map(m => ({ ...m, id: Date.now() + Math.random() }))];
      write(K.macros, macros);
      notice(incoming.length + ' macros importadas.', 'success');
      render();
    } catch (e) { notice('Não foi possível importar: ' + e.message, 'error'); }
  };
  input.click();
}

function exportJSON() {
  downloadJSON(macros || [], 'zeus-macros-' + new Date().toISOString().slice(0, 10) + '.json');
  notice('Backup JSON exportado.', 'success');
}

function renderSettings() {
  if (!ponteInfo && !renderSettings.pinguei) { renderSettings.pinguei = true; verificarPonte(() => { if (tab === 'settings' && opened) renderSettings(); }); }
  const view = panel.querySelector('#view');
  const lig = (id, tit, desc, v) => '<section class="setting"><div><b>' + tit + '</b><small>' + desc + '</small></div><button class="action" id="' + id + '">' + (v ? '✅ Ligado' : 'Desligado') + '</button></section>';
  const sw = PRESETS.map(c => '<button class="sw' + (corValida() === c && (cfg.cor || c === COR_PADRAO) ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" title="' + c + '"></button>').join('');
  view.innerHTML =
    '<h5 class="sec">Aparência</h5>' +
    '<section class="setting col"><div><b>Cor da extensão</b><small>Escolha a cor do painel, do botão flutuante e dos destaques. Cada pessoa usa a sua.</small></div><div class="swrow">' + sw + '<label class="swpick" title="Outra cor">+<input type="color" id="corPick" value="' + corValida() + '"></label><button class="action" id="corPadrao">Padrão</button></div></section>' +
    lig('corInteract', 'Aplicar a cor no Interact', 'Usa a mesma cor nas abas, no botão Enviar e nos destaques do Interact.', cfg.corInteract) +
    '<section class="setting"><div><b>Tema do Interact</b><small>O tema é aplicado à página e às áreas internas acessíveis.</small></div><button class="action" id="theme">' + (theme === 'dark' ? '☀️ Usar tema claro' : '🌙 Usar tema escuro') + '</button></section>' +
    lig('leitura', 'Modo leitura (Alt+L)', 'Deixa o Interact em tons de papel (sépia), com letra maior e mensagens mais espaçadas. Vale só para a aba do Interact; para amarelar a tela inteira, use a Luz noturna do sistema.', cfg.leitura) +
    '<section class="setting"><div><b>Tamanho do texto</b><small>Aumenta a letra das mensagens e das listas do Interact.</small></div><button class="action" id="fonte">' + ['Normal', 'Grande', 'Maior'][cfg.fonte] + '</button></section>' +
    lig('natal', 'Chapéu de Natal no botão flutuante', 'Enfeite de fim de ano no botão flutuante.', cfg.natal) +
    '<h5 class="sec">Atendimento</h5>' +
    lig('fora', 'Fechar ao clicar fora', 'Fecha o painel quando você clica em qualquer lugar do Interact fora dele.', fecharFora) +
    lig('barra', 'Atalho / para macros', 'Digite / no começo da mensagem (ou depois de um espaço) para buscar uma macro. Também funciona Alt+/ em qualquer ponto. Alt+Shift+1 a 9 insere direto as macros favoritas ★.', cfg.barra) +
    lig('espera', 'Alerta de cliente aguardando', 'Mostra no botão flutuante e no título da aba há quantos minutos o cliente espera sua resposta.', cfg.espera) +
    '<section class="setting"><div><b>Avisar a partir de</b><small>Quando o contador fica vermelho.</small></div><button class="action" id="limite">' + cfg.limiteEspera + ' min</button></section>' +
    lig('refinar', 'Refinar mensagem (✨ / Alt+R)', 'Mostra o botão ✨ Refinar no canto do editor: corrige abreviações, acentos e pontuação e oferece versões mais formais da sua mensagem. Tudo por regras, aqui no navegador; você escolhe e revisa antes de enviar.', cfg.refinar) +
    lig('corretor', 'Corretor do navegador no editor', 'Liga o sublinhado vermelho de erros de português do próprio Edge na caixa de mensagem do Interact.', cfg.corretor) +
    lig('assistente', 'Sugestões na tela do Interact', 'Mostra um cartão na coluna da direita (abaixo de Favoritos, Agentes e Serviços) com sugestões de resposta, dados do cliente e o resumo curto. Clique no título do cartão para recolher.', cfg.assistente) +
    lig('avisoExpira', 'Aviso antes do chat expirar', 'Toca um som, mostra um aviso na tela e faz o título da aba piscar quando o cliente está sem resposta e o chat está perto de expirar. Funciona com a aba do Interact aberta.', cfg.avisoExpira) +
    '<section class="setting"><div><b>O chat expira em</b><small>Tempo sem responder até o Interact encerrar o chat.</small></div><button class="action" id="expira">' + cfg.expira + ' min</button></section>' +
    '<section class="setting"><div><b>Primeiro aviso quando faltar</b><small>Um segundo aviso, mais insistente, toca no último minuto.</small></div><button class="action" id="avisoAntes">' + cfg.avisoAntes + ' min</button></section>' +
    lig('som', 'Som dos avisos', 'O navegador só libera o som depois que você clica ou digita no Interact.', cfg.som) +
    '<section class="setting"><div><b>Testar o aviso</b><small>Toca o som e mostra o aviso para você conferir o volume.</small></div><button class="action" id="testeAviso">🔔 Testar</button></section>' +
    '<section class="setting"><div><b>Lista de Chamadas</b><small>Esconde só a coluna da esquerda (histórico: Cleudimara, Mychel…) e a conversa ganha o espaço. Também pela alça ‹ na divisória ou Alt+C. Escondida, ela avisa quando chega chamada nova.</small></div><button class="action" id="chamadas">' + (chamadasOcultas ? '✅ Oculta' : 'Visível') + '</button></section>' +
    '<section class="setting"><div><b>Áreas escondidas</b><small>Esconda partes do Interact que você não usa: clique em Escolher e depois na área.</small></div><div class="toolrow"><button class="action" id="esconder">Escolher área</button></div></section>' +
    (ocultos.length ? '<div class="list manager" id="ocultos"></div>' : '') +
    lig('pdfAba', 'Salvar o PDF por uma aba normal', 'O Interact roda numa janela sem barra de ferramentas, onde o aviso de download aparece solto no canto. Ligado, a extensão salva o PDF por uma aba auxiliar (que se fecha sozinha) e o download sai normal, com nome curto.', cfg.pdfAba) +
    '<h5 class="sec">Chamado no GLPI</h5>' +
    lig('ponteGlpi', 'Usar a TJMA - Automação GLPI', 'Quando essa extensão está instalada, ela abre o formulário ao lado do Interact e preenche título, telefone, descrição e o campo do Sentinela. ' + (ponteInfo ? (ponteInfo.ok ? '✅ Encontrada (versão ' + esc(ponteInfo.versao || '?') + ').' : '❌ Não encontrada neste navegador: a extensão preenche sozinho.') : 'Verificando…'), cfg.ponteGlpi) +
    lig('sentinela', 'Levar a matrícula ao campo do Sentinela', 'Deixa a matrícula no campo do Requerente, pronta para buscar.', cfg.sentinela) +
    lig('atribuir', 'Atribuir para mim mesmo', 'Marca "Atribuir para mim mesmo? Sim" quando quem preenche é a extensão (sem a TJMA - Automação GLPI).', cfg.atribuir) +
    '<section class="setting"><div><b>GLPI: endereço do formulário de Incidente</b><small>Cole o endereço da página do formulário (https://atendimento.tjma.jus.br/Form/Render/NÚMERO). Depois escolha "Incidente" no card do GLPI.</small><input class="sum-in" id="incurl" placeholder="https://atendimento.tjma.jus.br/Form/Render/..." value="' + esc(cfg.incidenteUrl) + '"></div><button class="action" id="incsalvar">Salvar</button></section>' +
    '<h5 class="sec">Macros</h5>' +
    '<section class="setting"><div><b>Suas macros</b><small>Crie, edite ou remova respostas salvas neste navegador. Variáveis: {{saudacao}} {{nome}} {{nome_completo}} {{matricula}} {{sistema}} {{atendente}} {{data}} {{hora}}.</small></div><button class="action primary" id="new">+ Nova macro</button></section>' +
    '<div class="list manager" id="manager"></div>' +
    '<section class="setting importtools"><div><b>Backup de macros</b><small>Exporte ou importe um arquivo JSON para compartilhar ou restaurar suas macros.</small></div><div class="toolrow"><button class="action" id="import">Importar JSON</button><button class="action" id="export">Exportar JSON</button></div></section>';
  const q = id => view.querySelector('#' + id);
  q('theme').addEventListener('click', () => { theme = theme === 'dark' ? 'light' : 'dark'; write(K.theme, theme); applyPageTheme(); renderSettings(); });
  q('fonte').addEventListener('click', () => { cfg.fonte = (cfg.fonte + 1) % 3; salvarCfg(); applyPageTheme(); renderSettings(); notice('Letra das mensagens: ' + ['Normal', 'Grande', 'Maior'][cfg.fonte] + ' (' + tamanhoLetra() + 'px' + (cfg.leitura ? ', modo leitura' : '') + ').', 'success'); });
  q('fora').addEventListener('click', () => { fecharFora = !fecharFora; write(K.fora, fecharFora); renderSettings(); });
  ['barra', 'espera', 'natal', 'sentinela', 'atribuir', 'corInteract', 'avisoExpira', 'som', 'assistente', 'pdfAba', 'refinar', 'corretor', 'ponteGlpi'].forEach(k => q(k).addEventListener('click', () => { cfg[k] = !cfg[k]; salvarCfg(); if (!cfg.espera) limparEspera(); aplicarNatal(); applyPageTheme(); if (k === 'assistente') { assistChave = ''; monitorar(); } renderSettings(); }));
  view.querySelectorAll('.sw').forEach(b => b.addEventListener('click', () => { cfg.cor = b.dataset.c === COR_PADRAO ? '' : b.dataset.c; salvarCfg(); applyPageTheme(); renderSettings(); }));
  q('corPick').addEventListener('input', e => { cfg.cor = e.target.value; salvarCfg(); applyPageTheme(); });
  q('corPick').addEventListener('change', () => renderSettings());
  q('corPadrao').addEventListener('click', () => { cfg.cor = ''; salvarCfg(); applyPageTheme(); renderSettings(); });
  q('leitura').addEventListener('click', alternarLeitura);
  q('expira').addEventListener('click', () => { const o = [3, 4, 5, 6, 8, 10, 15]; cfg.expira = o[(o.indexOf(cfg.expira) + 1) % o.length]; if (cfg.avisoAntes >= cfg.expira) cfg.avisoAntes = 1; salvarCfg(); renderSettings(); });
  q('avisoAntes').addEventListener('click', () => { const o = [1, 2, 3].filter(x => x < cfg.expira); cfg.avisoAntes = o[(o.indexOf(cfg.avisoAntes) + 1) % o.length]; salvarCfg(); renderSettings(); });
  q('testeAviso').addEventListener('click', testarAviso);
  q('limite').addEventListener('click', () => { const o = [1, 2, 3, 5, 10]; cfg.limiteEspera = o[(o.indexOf(cfg.limiteEspera) + 1) % o.length]; salvarCfg(); renderSettings(); });
  q('incsalvar').addEventListener('click', () => {
    const v = q('incurl').value.trim();
    cfg.incidenteUrl = v; 
    if (v && !urlGlpi('inc')) { cfg.incidenteUrl = ''; notice('Endereço inválido. Use https://atendimento.tjma.jus.br/Form/Render/NÚMERO.', 'warn'); }
    else notice(v ? 'Endereço do formulário de Incidente salvo.' : 'Endereço removido.', 'success');
    salvarCfg(); renderSettings();
  });
  q('esconder').addEventListener('click', iniciarEscolha);
  q('chamadas').addEventListener('click', alternarChamadas);
  const oc = view.querySelector('#ocultos');
  if (oc) ocultos.forEach(o => {
    const row = document.createElement('div'); row.className = 'managerrow';
    row.innerHTML = '<div class="managerinfo"><b>' + esc(o.rot || 'Área') + '</b><small>' + esc(aparar(o.sel, 60)) + '</small></div><div class="manageractions"><button class="action">Mostrar</button></div>';
    row.querySelector('button').addEventListener('click', () => { ocultos = ocultos.filter(x => x.id !== o.id); write(K.ocultos, ocultos); aplicarOcultos(); renderSettings(); });
    oc.append(row);
  });
  q('new').addEventListener('click', () => openMacroEditor());
  q('import').addEventListener('click', importJSON);
  q('export').addEventListener('click', exportJSON);
  const box = view.querySelector('#manager');
  if (!macros.length) box.innerHTML = '<div class="empty">Nenhuma macro cadastrada.</div>';
  macros.forEach(m => {
    const row = document.createElement('div');
    row.className = 'managerrow';
    const info = document.createElement('div');
    info.className = 'managerinfo';
    info.innerHTML = '<b>' + esc(m.title) + '</b><small>' + esc(catDe(m)) + '</small>';
    const actions = document.createElement('div');
    actions.className = 'manageractions';
    const edit = document.createElement('button');
    edit.className = 'action'; edit.textContent = 'Editar';
    edit.addEventListener('click', () => openMacroEditor(m));
    const del = document.createElement('button');
    del.className = 'action danger'; del.textContent = 'Excluir';
    del.addEventListener('click', () => {
      if (!confirm('Excluir a macro "' + m.title + '"?')) return;
      macros = macros.filter(x => x.id !== m.id);
      write(K.macros, macros);
      renderSettings();
    });
    actions.append(edit, del);
    row.append(info, actions);
    box.append(row);
  });
}

const VARIAVEIS = [['saudacao', 'Bom dia/Boa tarde'], ['nome', 'primeiro nome do cliente'], ['nome_completo', 'nome completo'], ['matricula', 'matrícula'], ['sistema', 'sistema citado'], ['atendente', 'seu primeiro nome'], ['data', 'data de hoje'], ['hora', 'hora atual']];
function openMacroEditor(m = null, inicial = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'modalback';
  const modal = document.createElement('section');
  modal.className = 'editmodal';
  const cats = [...new Set((macros || []).map(catDe))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  modal.innerHTML = '<header><b>' + (m ? 'Editar macro' : 'Nova macro') + '</b><button class="closemodal" title="Fechar (Esc)">✕</button></header>' +
    '<label>Nome<input id="mtitle" maxlength="90" placeholder="Ex.: Saudação inicial"></label>' +
    '<label>Categoria<input id="mcat" maxlength="60" placeholder="Ex.: Saudações" list="zeus-mcats" autocomplete="off"><datalist id="zeus-mcats">' + cats.map(c => '<option value="' + esc(c) + '">').join('') + '</datalist></label>' +
    '<label>Texto da macro <span class="mconta" id="mconta"></span><textarea id="mtext" rows="7" placeholder="Digite o texto que será inserido no atendimento"></textarea></label>' +
    '<div class="mvars" title="Clique para colocar a variável onde está o cursor">' + VARIAVEIS.map(([v, d]) => '<button type="button" data-v="' + v + '" title="' + esc(d) + '">{{' + v + '}}</button>').join('') + '</div>' +
    '<label>Como vai ficar (com a conversa aberta agora)<div class="mpreview" id="mprevia"></div></label>' +
    '<label class="mfav"><input type="checkbox" id="mpin"> ★ Favorita (as 9 primeiras ganham o atalho Alt+Shift+1…9)</label>' +
    '<footer><div class="esq">' + (m ? '<button class="action" id="mdup">Duplicar</button><button class="action danger" id="mdel">Excluir</button>' : '') + '</div><button class="action cancel">Cancelar</button><button class="action primary save" title="Ctrl+Enter">Salvar</button></footer>';
  root.append(overlay, modal);
  const $ = sel => modal.querySelector(sel);
  const inTit = $('#mtitle'), inCat = $('#mcat'), inTxt = $('#mtext'), inPin = $('#mpin'), previa = $('#mprevia'), conta = $('#mconta');
  // valores reais da conversa aberta, calculados uma vez, para a prévia
  let A = null;
  try { const c = coletarConversa(); A = c && c.msgs.length ? analisar(c) : null; } catch (_) { A = null; }
  const atualizar = () => {
    const t = inTxt.value;
    conta.textContent = t.length ? t.length + ' caracteres' : '';
    previa.textContent = t.trim() ? vars(t, A) : 'A prévia aparece aqui.';
  };
  const close = () => { overlay.remove(); modal.remove(); if (tab === 'macros' && search) setTimeout(() => search.focus(), 30); };
  overlay.addEventListener('click', close);
  $('.closemodal').addEventListener('click', close);
  $('.cancel').addEventListener('click', close);
  inTit.value = m ? m.title : (inicial.title || '');
  inCat.value = m ? catDe(m) : (inicial.cat || (macroCat !== 'Todas' && macroCat !== '★' ? macroCat : ''));
  inTxt.value = m ? m.text : (inicial.text || '');
  inPin.checked = m ? !!m.pinned : macroCat === '★';
  inTxt.addEventListener('input', atualizar);
  atualizar();
  modal.querySelectorAll('.mvars button').forEach(b => b.addEventListener('click', () => {
    const v = '{{' + b.dataset.v + '}}', ini = inTxt.selectionStart ?? inTxt.value.length, fim = inTxt.selectionEnd ?? ini;
    inTxt.value = inTxt.value.slice(0, ini) + v + inTxt.value.slice(fim);
    inTxt.focus(); inTxt.setSelectionRange(ini + v.length, ini + v.length);
    atualizar();
  }));
  const salvar = () => {
    const title = inTit.value.trim();
    const cat = inCat.value.trim() || 'Geral';
    const text = inTxt.value;
    if (!title || !text.trim()) { notice('Preencha o nome e o texto da macro.', 'warn'); (title ? inTxt : inTit).focus(); return; }
    if (m) Object.assign(m, { title, cat, text, pinned: inPin.checked });
    else macros.push({ id: Date.now(), title, cat, text, pinned: inPin.checked });
    write(K.macros, macros);
    close();
    render();
    notice('Macro salva.', 'success');
  };
  $('.save').addEventListener('click', salvar);
  modal.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); salvar(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  });
  if (m) {
    $('#mdup').addEventListener('click', () => {
      const copia = { id: Date.now(), title: m.title + ' (cópia)', cat: m.cat || 'Geral', text: m.text, pinned: false };
      macros.push(copia); write(K.macros, macros);
      close(); render(); openMacroEditor(copia);
      notice('Macro duplicada. Ajuste e salve.', 'success');
    });
    $('#mdel').addEventListener('click', () => {
      if (!confirm('Excluir a macro "' + m.title + '"?')) return;
      macros = macros.filter(x => x.id !== m.id);
      write(K.macros, macros);
      close(); render();
      notice('Macro excluída.', 'success');
    });
  }
  setTimeout(() => (m || inicial.title ? inTxt : inTit).focus(), 30);
}

/* ================================================================
   RESUMO DA CONVERSA
   100% local: lê o texto do chat que está na tela, organiza e extrai dados.
   Nada é enviado para fora do navegador.
================================================================ */
const RE_RODAPE = /^(.{2,90}?)\s+[-–—]\s+(\d{2}:\d{2})$/;
const RE_CNJ = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/g;
const RE_CPF = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g;
const RE_TEL = /(?:\+?55\s?)?\(?\b\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b/g;
const RE_EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const RE_MAT = /\bmat(?:r[ií]cula)?\.?\s*[:\-]?\s*(\d{3,9})\b/gi;
const RE_IP = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g;
const RE_PATRIM = /\b(?:patrim[oô]nio|tombo|tombamento|etiqueta)\s*(?:n[º°o.]*\s*)?[:\-]?\s*(\d{3,10})\b/gi;
const RE_CHAMADO = /\b(?:chamado|ticket|protocolo|glpi)\s*(?:n[º°o.]*\s*)?[:#\-]?\s*#?(\d{3,10})\b/gi;
const RE_URL = /\bhttps?:\/\/[^\s<>"']+/gi;
const RE_SISTEMA = /^(administrador|sistema|bot|assistente virtual)\b/i;
const RE_CABECALHO = /^(informa[cç][õo]es da chamada|data de entrada|dados associados|tipo\s*:|localiza[cç][ãa]o|matr[ií]cula|grau\s*:|descri[cç][ãa]o\s*:|salvar|cancelar|rolagem autom|enviar|finalizar)/i;
const CHAVES_CHAMADA = ['Data de Entrada', 'Tipo', 'Localização', 'Matrícula', 'Grau', 'Atendimento', 'Descrição', 'Demanda', 'Dados Associados'];

const visivelEl = el => {
  try {
    const cs = el.ownerDocument.defaultView.getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
  } catch (_) { return false; }
};
const aparar = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const unicos = a => [...new Set(a)];

function lado(el, textNode) {
  try {
    if (el.closest('.msgChatAgentMainBox, .msgChatCredentialsSainte')) return 'direita';
    if (el.closest('.msgChatInterlocutorMainBox, .msgChatCredentialsEntrante')) return 'esquerda';
    const d = el.ownerDocument, r = d.createRange();
    r.selectNodeContents(textNode);
    const t = r.getBoundingClientRect();
    if (!t.width) return null;
    let c = el;
    while (c.parentElement && c.getBoundingClientRect().width < Math.max(250, t.width + 60)) c = c.parentElement;
    const cr = c.getBoundingClientRect();
    return (t.left + t.width / 2) > (cr.left + cr.width / 2) ? 'direita' : 'esquerda';
  } catch (_) { return null; }
}

const RE_HORA_SOZINHA = /^\d{2}:\d{2}$/;
const RE_DATA_ENTRADA = /^\d{2}\/\d{2}\/\d{4}[ ,]+\d{2}:\d{2}/;

// Localiza os "rodapés" das mensagens (quem falou e a que horas).
//  modo 1: "Nome - 14:23" numa linha só
//  modo 2: nome e hora em linhas separadas (o traço pode vir do CSS e não entrar no texto)
function acharRodapes(linhas) {
  const res = [];
  linhas.forEach((l, i) => {
    const m = RE_RODAPE.exec(l);
    if (m) res.push({ ini: i, fim: i, nome: m[1].trim(), hora: m[2], modo: 1 });
  });
  if (res.length) return res;

  let comeco = linhas.findIndex(l => RE_DATA_ENTRADA.test(l) || /data de entrada/i.test(l));
  comeco = comeco < 0 ? 0 : comeco + 1; // ignora o relógio e os temporizadores da barra superior
  for (let i = comeco + 1; i < linhas.length; i++) {
    if (!RE_HORA_SOZINHA.test(linhas[i])) continue;
    let nome = linhas[i - 1], ini = i - 1;
    if (/^[-–—]$/.test(nome) && i - 2 > comeco) { nome = linhas[i - 2]; ini = i - 2; }
    nome = nome.replace(/\s*[-–—]\s*$/, '').trim();
    if (!nome || nome.length > 90 || RE_HORA_SOZINHA.test(nome) || RE_CABECALHO.test(nome)) { nome = '(sem nome)'; ini = i; }
    res.push({ ini, fim: i, nome, hora: linhas[i], modo: 2 });
  }
  return res;
}

function coletarConversa() {
  let melhor = null;
  for (const w of frames()) {
    let d, linhas;
    try {
      d = w.document;
      if (!d.body || d.designMode === 'on' || !janelaVisivel(w)) continue;
      linhas = (d.body.innerText || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
    } catch (_) { continue; }
    const rods = acharRodapes(linhas);
    if (rods.length && (!melhor || rods.length > melhor.rods.length)) melhor = { w, d, linhas, rods };
  }
  if (!melhor) return null;
  const { rods } = melhor, modo = rods[0].modo, n = rods.length;

  // posições (esquerda = cliente, direita = atendente), na mesma ordem dos rodapés
  let rod = [];
  const walker = melhor.d.createTreeWalker(melhor.d.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const no = walker.currentNode, v = no.nodeValue.trim();
    const bate = modo === 1 ? RE_RODAPE.test(v) : RE_HORA_SOZINHA.test(v);
    if (!bate || !no.parentElement || !visivelEl(no.parentElement)) continue;
    rod.push({ el: no.parentElement, lado: lado(no.parentElement, no) });
  }
  if (modo === 2 && rod.length > n) rod = rod.slice(rod.length - n); // os rodapés são os últimos horários soltos da tela
  const casa = modo === 1 ? rod.length === n : rod.length === n;

  const porIni = new Map(rods.map((f, k) => [f.ini, { f, k }]));
  const msgs = [], cab = [];
  let buf = [], final = '';
  for (let i = 0; i < melhor.linhas.length; i++) {
    const hit = porIni.get(i);
    if (!hit) { buf.push(melhor.linhas[i]); continue; }
    const { f, k } = hit;
    let texto;
    if (msgs.length === 0) {
      const col = [];
      for (let j = buf.length - 1; j >= 0 && col.length < 15; j--) {
        if (RE_CABECALHO.test(buf[j]) || (buf[j].includes(' | ') && buf[j].includes(':'))) { cab.push(...buf.slice(0, j + 1)); break; }
        col.unshift(buf[j]);
      }
      if (!cab.length) cab.push(...buf.slice(0, Math.max(0, buf.length - col.length)));
      texto = col.join('\n');
    } else texto = buf.join('\n');
    msgs.push({ nome: f.nome, hora: f.hora, texto: texto.trim(), sistema: RE_SISTEMA.test(f.nome), lado: casa ? rod[k].lado : null });
    buf = [];
    i = f.fim;
  }
  final = buf.join(' ');
  return { msgs, cabecalho: cab, final, casa, rodapes: rod, doc: melhor.d, modo };
}

function papel(m, conv) {
  if (m.sistema) return 'sistema';
  if (m.lado === 'direita') return 'atendente';
  if (m.lado === 'esquerda') return 'cliente';
  return 'indefinido';
}

function dadosDaChamada(cab) {
  const juntas = [];
  for (let i = 0; i < cab.length; i++) {
    let l = cab[i];
    if (/:\s*$/.test(l) && cab[i + 1]) l += ' ' + cab[++i];
    juntas.push(l);
  }
  const txt = juntas.join(' | ');
  const out = [];
  CHAVES_CHAMADA.forEach(k => {
    const re = new RegExp(k.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ /g, '\\s+') + '\\s*:\\s*([^|\\n]+)', 'i');
    const base = txt.normalize('NFD').replace(/[̀-ͯ]/g, '');
    const m = re.exec(base);
    if (m) {
      const ini = m.index + m[0].length - m[1].length;
      const val = txt.slice(ini, ini + m[1].length).trim();
      if (val) out.push(k + ': ' + aparar(val, 160));
    }
  });
  return out;
}

function extrair(texto) {
  const semCnj = texto.replace(RE_CNJ, ' ');
  const pegar = (re, base) => unicos([...(base ?? texto).matchAll(re)].map(m => (m[1] ?? m[0]).trim()));
  return {
    processos: pegar(RE_CNJ),
    cpfs: pegar(RE_CPF),
    telefones: pegar(RE_TEL, semCnj).filter(x => x.replace(/\D/g, '').length >= 10),
    emails: pegar(RE_EMAIL),
    matriculas: pegar(RE_MAT),
    ips: pegar(RE_IP, semCnj),
    patrimonios: pegar(RE_PATRIM),
    chamados: pegar(RE_CHAMADO),
    links: pegar(RE_URL).map(u => u.replace(/[.,;:)\]]+$/, ''))
  };
}

const norm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const capitalizar = t => String(t).toLowerCase().replace(/(^|\s)([a-zà-ÿ])/g, (_, a, b) => a + b.toUpperCase());

function formatarTelefone(n) {
  const d = String(n).replace(/\D/g, '');
  if (d.length === 13 && d.startsWith('55')) return '+55 (' + d.slice(2, 4) + ') ' + d.slice(4, 9) + '-' + d.slice(9);
  if (d.length === 12 && d.startsWith('55')) return '+55 (' + d.slice(2, 4) + ') ' + d.slice(4, 8) + '-' + d.slice(8);
  if (d.length === 11) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
  if (d.length === 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
  return d;
}
function separarNome(nome) {
  const m = /^(.+?)\s+[-–—]\s+(\+?\d[\d\s().-]{8,18}\d)$/.exec(String(nome).trim());
  return m ? { nome: m[1].trim(), tel: m[2].replace(/\D/g, '') } : { nome: String(nome).trim(), tel: '' };
}

// No Interact real, "Tipo | Localização | Matrícula | Grau | Demanda | Descrição" fica dentro de uma caixa de texto (textarea),
// que não aparece no texto da página. Lê o valor dela.
function lerCampoDaFicha() {
  let melhor = '';
  for (const w of frames()) {
    try {
      if (!janelaVisivel(w)) continue;
      w.document.querySelectorAll('textarea, input[type=text], input:not([type])').forEach(el => {
        const v = String(el.value || '').trim();
        if (v.length > melhor.length && /(matr[ií]cula|tipo|descri[cç][ãa]o)\s*:/i.test(v) && visivelEl(el)) melhor = v;
      });
    } catch (_) {}
  }
  return melhor;
}
function lerFicha(conv) {
  let txt = lerCampoDaFicha();
  if (!txt) txt = conv.cabecalho.join(' | ');
  const r = { campos: {}, descricao: '' };
  let t = txt.replace(/\s+/g, ' ');
  const d = /descri[cç][ãa]o\s*:\s*/i.exec(t);
  if (d) { r.descricao = t.slice(d.index + d[0].length).replace(/\s*\|?\s*(salvar|cancelar)\b.*$/i, '').trim(); t = t.slice(0, d.index); }
  t.split('|').forEach(seg => {
    const m = /^\s*([A-Za-zÀ-ÿ ]{2,24}?)\s*:\s*(.+?)\s*$/.exec(seg);
    if (m) r.campos[norm(m[1]).trim()] = m[2];
  });
  const entrada = dadosDaChamada(conv.cabecalho).find(x => /^data de entrada/i.test(x));
  if (entrada && !r.campos['data de entrada']) r.campos['data de entrada'] = entrada.replace(/^[^:]+:\s*/, '');
  return r;
}

const CATEGORIAS = [
  { id: 'acesso', nome: 'Acesso / senha', re: /reset|redefin|senha|acesso|login|logar|bloquead|expirad|usuario|nao consigo (entrar|acessar|abrir)/g },
  { id: 'rede', nome: 'Rede / conexão', re: /\brede\b|internet|wi-?fi|conectar|conexao|\bvpn\b|sem sinal/g },
  { id: 'impressora', nome: 'Impressora / scanner', re: /impressor|imprimir|toner|scanner|digitaliz/g },
  { id: 'lentidao', nome: 'Lentidão / travamento', re: /\blent[oa]|travand|travou|congel|demora/g },
  { id: 'instalacao', nome: 'Instalação / atualização', re: /instal|atualiz|software|programa/g },
  { id: 'email', nome: 'E-mail', re: /e-?mail|outlook|caixa de entrada/g },
  { id: 'certificado', nome: 'Certificado / token', re: /certificado|\btoken\b|assinatura digital/g },
  { id: 'equipamento', nome: 'Equipamento', re: /computador|\bpc\b|monitor|teclado|\bmouse\b|notebook|no-?break/g },
  { id: 'sistema', nome: 'Erro em sistema', re: /\berro\b|nao abre|nao carrega|fora do ar|instabil|nao funciona/g }
];
const SISTEMAS = [
  [/\bmenthor\b/i, 'Menthor'], [/\bsentinela\b/i, 'Sentinela'], [/\bpje\b/i, 'PJe'], [/\bprojudi\b/i, 'Projudi'], [/\bSEI\b/, 'SEI'],
  [/\bsisbajud\b/i, 'Sisbajud'], [/\bteams\b/i, 'Teams'], [/\boutlook\b/i, 'Outlook'], [/\bteamviewer\b/i, 'TeamViewer'], [/\banydesk\b/i, 'AnyDesk'],
  [/\bgpj\b/i, 'GPJ'], [/\bvpn\b/i, 'VPN'], [/e-?mail/i, 'E-mail'], [/\bsolar\b/i, 'Solar'], [/\bthemis\b/i, 'Themis'], [/\bbiometria\b/i, 'Biometria'], [/\bdig(?:i)?doc\b/i, 'Digdoc']
];
const ehRuidoDoChat = t => /compartilhando um arquivo|^(aceitar|cancelar)(\s+(aceitar|cancelar))*$/i.test(t.trim());
const ehIdentificacao = t => /\bmat(?:r[ií]cula)?\b\.?\s*:?\s*\d{3,9}/i.test(t);
const ehSaudacao = t => /^(oi+|ol[aá]|bom dia|boa tarde|boa noite|tudo bem\??|e a[ií])[\s!,.?]*$/i.test(t.trim());
const ehAcordo = t => /^(ok|sim|n[aã]o|obrigad[oa]|valeu|certo|beleza|blz|momento|um momento|aguardo)[\s!,.]*$/i.test(t.trim());
const ehSubstantiva = t => t && !ehIdentificacao(t) && !ehSaudacao(t) && !ehAcordo(t) && t.trim().split(/\s+/).length >= 3;

function minutosDesde(hhmm) {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm || '');
  if (!m) return null;
  const n = new Date(), d = n.getHours() * 60 + n.getMinutes() - (Number(m[1]) * 60 + Number(m[2]));
  return d >= 0 && d <= 720 ? d : null;
}
const tempoTxt = d => d < 1 ? 'agora' : d < 60 ? 'há ' + d + ' min' : 'há ' + Math.floor(d / 60) + ' h ' + (d % 60) + ' min';

const GLPI_URL = 'https://atendimento.tjma.jus.br/Form/Render/36';
const ehAgradecimento = t => /obrigad|valeu|resolvid|funcionou|deu certo/i.test(t);
const ehAcordoFinal = t => /^(ok|certo|beleza|blz|obrigad[oa]|muito obrigad[oa]|valeu|sim|n[aã]o|momento|um momento|aguardo|tudo bem)([\s.,!]+(ok|certo|obrigad[oa]|valeu|beleza))*[\s.!,]*$/i.test(t);
const limparTexto = t => String(t).replace(/^[\s\[\]{}]+|[\s\[\]{}]+$/g, '').replace(/\s+/g, ' ').trim();
// fala sem informação ("agora q li direito"): começa com marcador de conversa, é curta e não cita nenhum problema
const ehEnchimento = t => /^(agora|entao|então|bom|pois|hum+|ah+|eh|ai|aí)\b/i.test(t) && t.split(/\s+/).length <= 4 && !t.includes('?') && !CATEGORIAS.some(c => (norm(t).match(c.re) || []).length);
const primeiraMaiuscula = t => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;

// Nome do cliente na aba do chat aberta ("Cleudimara - 00:01:07"): a forma mais segura de saber quem é o cliente.
function nomeDaAba() {
  for (const w of frames()) {
    try {
      for (const el of w.document.querySelectorAll('.x-tab-strip-active .x-tab-strip-text, li.x-tab-strip-active')) {
        const m = /^\s*(.+?)\s+-\s+\d{1,2}:\d{2}:\d{2}\s*$/.exec(el.textContent || '');
        if (m) return m[1].replace(/\s+[-–—]\s+[+\d\s().-]*(\.\.\.|…)?\s*$/, '').replace(/(\.\.\.|…)$/, '').trim();
      }
    } catch (_) {}
  }
  return '';
}
function analisar(conv) {
  const msgs = conv.msgs;
  let cli = msgs.filter(m => papel(m, conv) === 'cliente'), att = msgs.filter(m => papel(m, conv) === 'atendente');
  const aba = norm(nomeDaAba()).trim();
  let abaOk = false;
  if (aba) {
    // a aba pode vir cortada ("Amanda Kel..."): vale se um nome começar com o outro
    const ehCli = m => { const n = norm(separarNome(m.nome).nome).trim(); return !!n && (n === aba || n.startsWith(aba) || aba.startsWith(n + ' ')); };
    const c2 = msgs.filter(m => !m.sistema && ehCli(m));
    if (c2.length) { cli = c2; att = msgs.filter(m => !m.sistema && !ehCli(m)); abaOk = true; }
  }
  if (!cli.length && !att.length) { // sem posições: o primeiro que não é automático é o cliente
    const nomeCli = msgs.find(m => !m.sistema)?.nome;
    cli = msgs.filter(m => m.nome === nomeCli && !m.sistema);
    att = msgs.filter(m => m.nome !== nomeCli && !m.sistema);
  }
  const ficha = lerFicha(conv);
  const textoCli = cli.map(m => m.texto).join('\n');
  // dados identificados vêm só do cliente e do cabeçalho (e-mail ou telefone citado pelo atendente não é do cliente)
  const dados = extrair(textoCli + '\n' + conv.cabecalho.join('\n') + '\n' + Object.values(ficha.campos).join('\n') + '\n' + ficha.descricao);

  const nomeCliente = cli.length ? separarNome(cli[0].nome) : { nome: '', tel: '' };
  const tel = nomeCliente.tel || (dados.telefones[0] || '');
  const whats = /whatsapp/i.test(msgs.map(m => m.texto).join(' '));
  let nomeInformado = '';
  for (const m of cli) {
    const x = /^(.{3,60}?)[\s,.\-]+mat(?:r[ií]cula)?\.?\s*:?\s*\d{3,9}\b/i.exec(m.texto.trim());
    if (x && !/\d/.test(x[1])) { nomeInformado = capitalizar(x[1].trim()); break; }
  }
  const matriculas = unicos([ficha.campos['matricula'], ...dados.matriculas].filter(Boolean).map(x => String(x).trim()));

  // solicitação completa do cliente, sem o ruído (saudações, "ok", matrícula solta, agradecimento)
  let unidade = '';
  const relato = [];
  for (const m of cli) {
    let t = limparTexto(m.texto).replace(/^(ok|certo|beleza|blz)[.,!]\s+/i, '');
    if (!t || ehRuidoDoChat(t) || ehIdentificacao(t) || ehSaudacao(t) || ehAcordoFinal(t) || /^[\W_]*$/.test(t) || ehEnchimento(t)) continue;
    if (/^[A-ZÀ-Ý]{2,10}$/.test(t)) { if (!unidade) unidade = t; continue; } // palavra única em maiúsculas = unidade/lotação informada
    const linha = primeiraMaiuscula(t);
    if (!relato.some(r => norm(r) === norm(linha))) relato.push(linha);
  }

  const baseCli = norm(textoCli + '\n' + ficha.descricao);
  const cats = CATEGORIAS.map(c => ({ c, n: (baseCli.match(c.re) || []).length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 2).map(x => x.c);
  let sistemas = unicos(SISTEMAS.filter(([re]) => re.test(textoCli + '\n' + ficha.descricao)).map(([, n]) => n)).filter(n => n !== 'VPN' || !cats.some(c => c.id === 'rede'));
  const citados = [...(textoCli + '\n' + ficha.descricao).matchAll(/\b(?:no|na|do|da|ao|sistema|portal)\s+(?:sistema\s+|portal\s+)?([A-Z][A-Z0-9]{2,})\b/g)].map(m => m[1]).filter(n => !['TJMA', 'CPF', 'CNJ', 'VPN'].includes(n) && n !== unidade);
  citados.forEach(n => { if (!sistemas.some(x => norm(x) === norm(n))) sistemas.push(n); });
  const soRemoto = sistemas.filter(n => !['AnyDesk', 'TeamViewer'].includes(n));
  if (soRemoto.length) sistemas = soRemoto; // AnyDesk/TeamViewer só entram se forem a única menção
  const remoto = /remot|home ?office|em casa|teletrabalho/.test(baseCli);

  const reais = msgs.filter(m => !m.sistema && (cli.includes(m) || att.includes(m)));
  const ultimo = reais[reais.length - 1];
  const textoTudo = msgs.map(m => m.texto).join(' ') + ' ' + conv.final;
  const encerrado = /encerramos este atendimento|atendimento encerrado|inatividade/i.test(textoTudo);
  const papelUlt = ultimo ? (cli.includes(ultimo) ? 'cliente' : 'atendente') : null;
  const agradeceu = papelUlt === 'cliente' && ehAgradecimento(ultimo.texto);

  // pergunta do atendente: só vale se for a última fala dele; respostas = o que o cliente disse depois
  let pergunta = null, respostas = [];
  const ultAtt = [...reais].reverse().find(m => att.includes(m));
  if (ultAtt && /\?\s*$/.test(ultAtt.texto.trim())) { pergunta = ultAtt; respostas = reais.slice(reais.indexOf(ultAtt) + 1).filter(m => cli.includes(m)); }
  const limparAbertura = t => { let x = t; for (let k = 0; k < 3; k++) x = x.replace(/^(ol[aá]|oi+|bom dia|boa tarde|boa noite|ent[aã]o|bem|ah|opa)(?![A-Za-zÀ-ÿ])[\s!,.]*/i, ''); return primeiraMaiuscula(x.trim()); };
  const fraseFinal = t => /[.!?]$/.test(t) ? t : t + '.';
  const reqRe = /gostaria|preciso|precisa|solicit|quero|queria|nao consigo|erro|problema|reset|acesso|ajuda|tentando|aparece|nao abre|nao funciona|falha/;
  let cand = relato.filter(r => reqRe.test(norm(r)));
  if (!cand.length) cand = relato.filter(r => r.split(/\s+/).length >= 3);
  cand = cand.slice(0, cand[0] && cand[0].split(/\s+/).length < 6 ? 2 : 1);
  const pedido = unicos(cand.map(limparAbertura).filter(Boolean).map(fraseFinal));
  if (ficha.descricao) { // o pedido da abertura vale como base; a fala do cliente só entra se trouxer algo novo
    const pal = t => new Set(norm(t).split(/[^a-z0-9]+/).filter(w => w.length >= 4));
    const base = pal(ficha.descricao);
    const novos = pedido.filter(p => { const q = pal(p); let c = 0; q.forEach(w => { if (base.has(w)) c++; }); return !q.size || c / Math.min(q.size, Math.max(base.size, 1)) < 0.5; });
    pedido.length = 0; pedido.push(fraseFinal(primeiraMaiuscula(ficha.descricao)), ...novos);
  }
  const perguntouVpn = att.some(m => /\bvpn\b/i.test(m.texto));

  // o que o atendente orientou (sem a saudação automática)
  const orientacoes = [];
  for (const m of att) {
    const t = limparTexto(m.texto);
    if (!t || ehRuidoDoChat(t) || ehAcordoFinal(t) || /chat iniciado|leia acima|hist[oó]rico de chamada|bem-vindo ao nosso servi[cç]o/i.test(t)) continue;
    orientacoes.push(primeiraMaiuscula(t));
  }
  return { abaOk, msgs, cli, att, ficha, dados, matriculas, nomeCliente, nomeInformado, tel, whats, cats, sistemas, remoto, relato, pedido, unidade, orientacoes, ultimo, papelUlt, encerrado, agradeceu, pergunta, respostas, perguntouVpn, textoCli, baseCli };
}

function montarResumo(conv, A) {
  A = A || analisar(conv);
  const secoes = [];
  const f = A.ficha.campos;
  const ficha = [];
  ficha.push('Nome: ' + (A.nomeCliente.nome || 'não identificado') + (A.nomeInformado && norm(A.nomeInformado) !== norm(A.nomeCliente.nome) ? ' (informou: ' + A.nomeInformado + ')' : ''));
  if (A.tel) ficha.push('Contato: ' + formatarTelefone(A.tel) + (A.whats ? ' (WhatsApp)' : ''));
  if (A.matriculas.length) ficha.push('Matrícula: ' + A.matriculas.join(', '));
  if (A.unidade) ficha.push('Unidade informada: ' + A.unidade);
  if (f['tipo']) ficha.push('Tipo: ' + aparar(f['tipo'], 60));
  if (f['localizacao']) ficha.push('Localização: ' + aparar(f['localizacao'], 60));
  if (f['grau']) ficha.push('Grau: ' + aparar(f['grau'], 60));
  if (f['demanda']) ficha.push('Demanda: ' + aparar(f['demanda'], 80));
  if (A.dados.emails.length) ficha.push('E-mail: ' + A.dados.emails.join(', '));
  if (A.dados.cpfs.length) ficha.push('CPF: ' + A.dados.cpfs.join(', '));
  if (A.dados.processos.length) ficha.push('Processos: ' + A.dados.processos.join(', '));
  if (A.dados.patrimonios.length) ficha.push('Patrimônio: ' + A.dados.patrimonios.join(', '));
  if (A.dados.ips.length) ficha.push('IP: ' + A.dados.ips.join(', '));
  if (A.dados.chamados.length) ficha.push('Chamado citado: ' + A.dados.chamados.join(', '));
  if (A.dados.links.length) ficha.push('Links: ' + A.dados.links.map(u => aparar(u, 60)).join(' · '));
  if (f['data de entrada']) ficha.push('Entrada: ' + aparar(f['data de entrada'], 30));
  const nomesAtt = unicos(A.att.map(m => m.nome));
  if (nomesAtt.length) ficha.push('Atendente: ' + nomesAtt.join(', '));
  secoes.push({ titulo: 'Quem é o cliente', itens: ficha });

  const sol = [];
  const refere = unicos([...A.cats.map(c => c.nome), ...A.sistemas]);
  if (refere.length) sol.push('Refere-se a: ' + refere.join(' · '));
  if (A.ficha.descricao) sol.push('Pedido na abertura: ' + aparar(A.ficha.descricao, 220));
  A.relato.forEach(r => sol.push(aparar(r, 260)));
  if (A.remoto) sol.push('Contexto: trabalho remoto (informado pelo cliente)');
  if (!A.relato.length && !A.ficha.descricao) sol.push('O cliente ainda não descreveu o problema.');
  secoes.push({ titulo: 'Solicitação do cliente (filtrada)', itens: sol });

  const sit = [];
  const minutos = A.ultimo ? minutosDesde(A.ultimo.hora) : null;
  if (A.encerrado) sit.push('Encerrado (pelo atendente ou por inatividade)');
  else if (A.agradeceu) sit.push('Em andamento: o cliente agradeceu; provavelmente pode encerrar' + (minutos !== null ? ' (' + tempoTxt(minutos) + ')' : ''));
  else if (A.papelUlt === 'cliente') sit.push('Em andamento: aguardando resposta do atendente' + (minutos !== null ? ' (cliente escreveu ' + tempoTxt(minutos) + ')' : ''));
  else if (A.papelUlt === 'atendente') sit.push('Em andamento: aguardando retorno do cliente' + (minutos !== null ? ' (atendente respondeu ' + tempoTxt(minutos) + ')' : ''));
  else sit.push('Em andamento');
  if (!A.encerrado && A.pergunta) {
    sit.push('Atendente perguntou: “' + aparar(A.pergunta.texto, 120) + '”' + (A.respostas.length ? ' → cliente respondeu: “' + aparar(A.respostas.map(m => limparTexto(m.texto)).join(' / '), 160) + '”' : ' (ainda sem resposta)'));
  }
  secoes.push({ titulo: 'Situação', itens: sit });
  return secoes;
}

// Ações realizadas: resume o que o atendente FEZ (não copia as falas). Só reconhece ações que aparecem nas mensagens dele.
function acoesRealizadas(A) {
  const sis = A.sistemas.filter(n => !['VPN', 'TeamViewer', 'AnyDesk'].includes(n))[0];
  const acoes = [];
  const add = t => { if (t && !acoes.includes(t)) acoes.push(t); };
  let generico = false;
  const falas = A.att.map(m => norm(limparTexto(m.texto))).filter(n => n && !/chat iniciado|leia acima|historico de chamada|bem-vindo ao nosso servico/.test(n));
  for (const n of falas) {
    if (/\bvpn\b/.test(n)) add(/(conecte|conectar|ligue|ligar|ative|ativar|ligada)/.test(n) && !/\?\s*$/.test(n) ? 'Orientado a conectar a VPN' : 'Verificada a conexão com a VPN');
    if (/(anydesk|teamviewer|acesso remoto|conexao remota|aceite a conexao|aceita a conexao|id do teamviewer|codigo do anydesk)/.test(n)) add('Realizado acesso remoto ao equipamento do usuário' + (/anydesk/.test(n) ? ' (AnyDesk)' : /teamviewer/.test(n) ? ' (TeamViewer)' : ''));
    if (/(reset|redefin|nova senha|senha provisoria|gerar senha|alterar a senha|trocar a senha)/.test(n)) add('Realizado reset/redefinição de senha' + (sis ? ' no ' + sis : ''));
    if (/desbloque/.test(n)) add('Realizado desbloqueio de acesso' + (sis ? ' no ' + sis : ''));
    if (/(cache|cookies|historico de navegacao)/.test(n)) add('Orientado a limpar o cache/cookies do navegador');
    if (/(reinici|reboot|desligue e ligue|desligar e ligar)/.test(n)) add('Orientado a reiniciar o equipamento');
    if (/atualiz[a-z]* (a )?(pagina|navegador|tela)|\bf5\b/.test(n)) add('Orientado a atualizar a página');
    else if (/atualiz/.test(n)) add('Realizada/orientada atualização' + (sis ? ' do ' + sis : ''));
    if (/(reinstal|instalar|instalacao|instalei|instalado)/.test(n)) add('Realizada/orientada instalação' + (sis ? ' do ' + sis : ''));
    if (/(certificado|token)/.test(n)) add('Verificado certificado/token do usuário');
    if (/(print|captura de tela|screenshot|imagem do erro)/.test(n)) add('Solicitado print do erro');
    if (/(encaminh|escalon|repass)/.test(n)) add('Caso encaminhado a outra equipe');
    if (/(segue o link|segue link|link para|manual|tutorial|passo a passo)/.test(n)) add('Enviada orientação/link por escrito');
    if (/(tente novamente|teste novamente|consegue testar|conseguiu|tente de novo)/.test(n)) add('Solicitado novo teste ao usuário');
    if (/(verific|analis|checar|vou ver|vou olhar|conferi)/.test(n)) generico = true;
  }
  if (!acoes.length && generico) add('Análise do caso' + (sis ? ' (' + sis + ')' : '') + ' e verificação do acesso do usuário');
  const ultCli = A.papelUlt === 'cliente' && A.ultimo ? norm(A.ultimo.texto) : '';
  let resultado = '';
  if (A.encerrado) resultado = 'atendimento encerrado.';
  else if (A.agradeceu || (/(funcionou|deu certo|resolvid)/.test(ultCli) && !/nao (funcionou|deu certo)/.test(ultCli))) resultado = 'problema resolvido; o usuário confirmou pelo chat.';
  else if (A.papelUlt === 'cliente' && /(continua|persiste|ainda|mesmo erro|de novo|nao deu|nao funcion|nao consegui|nao abre)/.test(ultCli)) resultado = 'o problema persiste após as orientações.';
  else if (A.papelUlt === 'atendente') resultado = 'aguardando retorno do usuário.';
  else if (A.papelUlt === 'cliente') resultado = 'usuário respondeu; caso em análise.';
  return { acoes, resultado: resultado ? resultado.charAt(0).toUpperCase() + resultado.slice(1) : '' };
}

// ---------- Texto do chamado ----------
// Transforma o que o cliente escreveu ("oi, quero atendimento, não consigo entrar no meu PJe") numa demanda em
// 3ª pessoa, sem saudação nem enchimento: "Usuário(a) relata que não consegue entrar no seu PJe."
const VAZIAS = /^(?:ol[aá]|oi+|bom dia|boa tarde|boa noite|tudo bem|td bem|por favor|pf|pfv|obrigad[oa]|ok|certo|sim|n[aã]o|atendimento|suporte|ajuda|socorro|urgente)$/i;
const ENCHIMENTO = [
  /\b(?:ol[aá]|oi+|bom dia|boa tarde|boa noite|tudo bem\??|td bem\??)[\s,!.]*/gi,
  /\b(?:eu\s+)?(?:quero|queria|gostaria de|preciso de|solicito)\s+(?:um\s+)?(?:atendimento|suporte|ajuda)(?:\s+(?:por favor|pf|pfv))?[\s,.!]*/gi,
  /\b(?:pode|poderia|podem|poderiam)\s+me\s+ajudar\??[\s,.!]*/gi,
  /\b(?:por favor|por gentileza|pf|pfv|pfvr)\b[\s,.!]*/gi,
  /\b(?:obrigad[oa]|grat[oa])\b[\s,.!]*/gi,
  /\bmat(?:r[ií]cula)?\.?\s*:?\s*\d{3,9}\b[\s,.]*/gi
];
const PESSOA = [
  ['n[aã]o consigo', 'não consegue'], ['consigo', 'consegue'], ['n[aã]o consegui', 'não conseguiu'], ['consegui', 'conseguiu'],
  ['estou|t[oô]', 'está'], ['estava', 'estava'], ['preciso', 'precisa'], ['quero|queria', 'deseja'], ['tenho', 'tem'], ['tinha', 'tinha'],
  ['fiz', 'fez'], ['tentei', 'tentou'], ['recebi', 'recebeu'], ['esqueci', 'esqueceu'], ['perdi', 'perdeu'], ['abri', 'abriu'], ['cliquei', 'clicou'],
  ['coloquei', 'colocou'], ['troquei', 'trocou'], ['instalei', 'instalou'], ['vou', 'vai'], ['sou', 'é'], ['posso', 'pode'], ['sei', 'sabe'],
  ['meu', 'seu'], ['minha', 'sua'], ['meus', 'seus'], ['minhas', 'suas'], ['comigo', 'com o(a) usuário(a)']
].map(([de, para]) => [new RegExp('(?<![\\p{L}\\p{N}])(?:' + de + ')(?![\\p{L}\\p{N}])', 'giu'), para]);
function terceiraPessoa(frase) {
  let t = ' ' + String(frase || '') + ' ';
  for (const re of ENCHIMENTO) t = t.replace(re, ' ');
  t = t.replace(/(?<![\p{L}])eu\s+/giu, ' ').replace(/\s+/g, ' ').trim().replace(/^[,.;:!\-–\s]+/, '');
  if (!t || VAZIAS.test(t.replace(/[.!?]+$/, '')) || t.split(/\s+/).length < 2) return '';
  try { t = refinar(t, 0, null); } catch (_) {} // acentos, abreviações, nomes de sistemas, pontuação
  for (const [re, para] of PESSOA) t = t.replace(re, m => (m[0] === m[0].toUpperCase() && m[0] !== m[0].toLowerCase() ? para.charAt(0).toUpperCase() + para.slice(1) : para));
  // 1ª pessoa no passado terminada em "-ei" (reiniciei, cliquei, liguei) → 3ª pessoa (reiniciou, clicou, ligou)
  t = t.replace(/(?<![\p{L}])(\p{L}{3,}?)(qu|gu)?ei(?![\p{L}])/giu, (m, raiz, qg) => raiz + (qg ? (qg.toLowerCase() === 'qu' ? 'c' : 'g') : '') + 'ou');
  t = t.replace(/(?<![\p{L}])como (?:eu )?(?:faço|faco|posso|consigo|devo) (?:para |pra )?/giu, 'como ').replace(/(?<![\p{L}])como faz (?:para |pra )?/giu, 'como ');
  const sem = t.replace(/[.!?]+$/, '');
  const n = norm(sem);
  let out;
  if (/^(deseja|precisa|gostaria|solicita|pede)\b/.test(n)) out = 'Usuário(a) ' + sem.charAt(0).toLowerCase() + sem.slice(1);
  else if (/^(como|onde|qual|quando|por que|porque|o que)\b/.test(n) || /\?$/.test(t)) out = 'Usuário(a) pergunta: ' + sem.charAt(0).toLowerCase() + sem.slice(1) + '?';
  else {
    // tem verbo? ("não consegue", "está", "aparece"...) → "relata que ..."; só um nome ("Senha do PJe expirada") → "Problema relatado: ..."
    const verbo = /\b(nao |consegue|conseguiu|esta|estava|precisa|tem|tinha|aparece|apareceu|deu|da|fica|ficou|travou|caiu|parou|abre|abriu|funciona|funcionou|recebeu|tentou|fez|esqueceu|perdeu|trocou|instalou|pede|pediu|vai|pode|sabe|e|foi|era|sumiu|mostra|exibe)\b/.test(n);
    const problema = /erro|problema|falha|nao abre|nao funciona|travad|bloquead|expirad|incorret|invalid|lent|caiu|fora do ar|sem acesso/.test(n);
    if (verbo && problema) out = 'Usuário(a) relata que ' + sem.charAt(0).toLowerCase() + sem.slice(1);
    else if (verbo) out = 'Usuário(a) informa que ' + sem.charAt(0).toLowerCase() + sem.slice(1);
    else out = (problema ? 'Problema relatado: ' : 'Assunto informado: ') + sem.charAt(0).toLowerCase() + sem.slice(1);
  }
  return /[.!?]$/.test(out) ? out : out + '.';
}
// a demanda: a descrição da abertura (Interact) + as falas do cliente que trazem algo novo, já em 3ª pessoa
function demandaDoChamado(A) {
  const frases = [];
  const pal = t => new Set(norm(t).split(/[^a-z0-9]+/).filter(w => w.length >= 4));
  const parecido = (a, b) => { const x = pal(a), y = pal(b); if (!x.size || !y.size) return false; let c = 0; x.forEach(w => { if (y.has(w)) c++; }); return c / Math.min(x.size, y.size) >= 0.6; };
  const fontes = [A.ficha.descricao, ...A.relato].filter(Boolean);
  for (const f of fontes) {
    for (const parte of String(f).split(/(?<=[.!?])\s+|\n+/)) {
      const t = terceiraPessoa(parte);
      if (t && !frases.some(x => parecido(x, t))) frases.push(t);
      if (frases.length >= 4) break;
    }
    if (frases.length >= 4) break;
  }
  return frases;
}
function tituloDoChamado(A, demanda) {
  const sistema = A.sistemas.find(n => !['VPN', 'TeamViewer', 'AnyDesk'].includes(n)) || '';
  let nucleo = (demanda[0] || '').replace(/^(?:Usuário\(a\)\s+(?:relata que|informa que|informa:|pergunta:|precisa|deseja|solicita|gostaria|pede)|Problema relatado:|Assunto informado:)\s*/i, '').replace(/[.?!]+$/, '');
  nucleo = nucleo.replace(/\b(seu|sua|seus|suas)\s+/gi, '');
  if (!nucleo) nucleo = A.cats[0] ? A.cats[0].nome : 'Atendimento via Interact';
  const palavras = nucleo.split(/\s+/);
  if (palavras.length > 12) nucleo = palavras.slice(0, 12).join(' ') + '…';
  nucleo = primeiraMaiuscula(nucleo);
  return aparar((sistema && !norm(nucleo).includes(norm(sistema)) ? sistema + ' - ' : '') + nucleo, 120);
}
// Rascunho do chamado: título objetivo + descrição organizada (quem pediu, o que precisa, dados citados e, se marcado, o que foi feito)
function dadosGlpi(conv, A, opcoes) {
  const f = A.ficha.campos;
  const nome = A.nomeInformado || A.nomeCliente.nome || '';
  const local = String(A.tel || '').replace(/^55(?=\d{10,11}$)/, '');
  const telefone = local ? formatarTelefone(local) : '';
  const matricula = A.matriculas[0] || '';
  const demanda = demandaDoChamado(A);
  const titulo = tituloDoChamado(A, demanda);
  const L = [];
  L.push('SOLICITANTE');
  L.push('Nome: ' + (nome || 'não identificado') + (matricula ? ' · Matrícula: ' + matricula : ''));
  const lot = A.unidade || f['localizacao'] || '';
  if (lot) L.push('Lotação: ' + lot);
  const contato = [telefone, A.dados.emails[0]].filter(Boolean);
  if (contato.length) L.push('Contato: ' + contato.join(' · '));
  L.push('', 'DEMANDA');
  if (demanda.length) demanda.forEach(d => L.push(d));
  else L.push('Usuário(a) entrou em contato pelo chat, mas não detalhou a demanda. Descreva aqui.');
  const refere = unicos([...A.sistemas.filter(n => !['AnyDesk', 'TeamViewer'].includes(n)), ...A.cats.map(c => c.nome)]);
  if (refere.length) L.push('Assunto: ' + refere.join(' · '));
  const citados = [A.dados.processos.length && 'Processo: ' + A.dados.processos.join(', '), A.dados.patrimonios.length && 'Patrimônio: ' + A.dados.patrimonios.join(', '),
    A.dados.ips.length && 'IP: ' + A.dados.ips.join(', '), A.dados.chamados.length && 'Chamado citado: ' + A.dados.chamados.join(', '), A.remoto && 'Usuário(a) em trabalho remoto'].filter(Boolean);
  if (citados.length) { L.push('', 'DADOS INFORMADOS'); citados.forEach(c => L.push('- ' + c)); }
  if (opcoes && opcoes.acoes) {
    const R = acoesRealizadas(A);
    L.push('', 'ATENDIMENTO REALIZADO');
    (R.acoes.length ? R.acoes : ['Atendimento realizado via chat (Interact).']).forEach(x => L.push('- ' + x));
    if (R.resultado) L.push('Situação: ' + R.resultado);
  }
  const d = new Date(), dd = n => String(n).padStart(2, '0');
  L.push('', 'Registrado a partir do atendimento por chat (Interact) em ' + dd(d.getDate()) + '/' + dd(d.getMonth() + 1) + '/' + d.getFullYear() + ' às ' + dd(d.getHours()) + ':' + dd(d.getMinutes()) + '.');
  return { titulo, descricao: L.join('\n'), telefone, matricula, requerente: nome };
}

// Sugestões de resposta: regras sobre o momento da conversa e o assunto + suas próprias macros. Só insere no editor; nunca envia.
// Ordem: 1) o que a situação pede agora (encerrar, cobrar retorno, pedir um momento); 2) perguntas do assunto que o atendente
// ainda não fez; 3) suas macros que combinam com o assunto.
const TEMAS = [
  { id: 'certificado', re: /certificado|\btoken\b|assinatura digital|assinar|pje ?office|shodo|\ba1\b|\ba3\b/, ja: /token|a1|a3|arquivo|certificado/, perguntas: [
    ['Tipo de certificado', 'Seu certificado é em token (A3, aquele dispositivo USB) ou em arquivo no computador (A1)?'],
    ['Erro na assinatura', 'Ao tentar assinar, aparece alguma mensagem de erro? Se puder, me envie um print da tela.']
  ] },
  { id: 'acesso', re: /senha|acesso|login|logar|bloquead|expirad|nao consigo (entrar|acessar)/, ja: /qual sistema|mensagem|print/, perguntas: [
    ['Qual sistema e mensagem', 'Em qual sistema você está tentando acessar e qual mensagem aparece na tela?']
  ] },
  { id: 'impressora', re: /impressor|imprimir|toner|scanner|digitaliz/, ja: /modelo|patrim|mensagem|fila/, perguntas: [
    ['Dados da impressora', 'Qual o modelo ou o número de patrimônio da impressora? Aparece alguma mensagem no painel dela ou no computador?']
  ] },
  { id: 'rede', re: /\brede\b|internet|wi-?fi|sem conex|conectar|caiu/, ja: /outros|setor|cabo|wi-?fi/, perguntas: [
    ['Só você ou o setor todo?', 'O problema acontece só no seu computador ou também em outros computadores do setor?']
  ] },
  { id: 'lentidao', re: /\blent[oa]|travand|travou|congel|demora/, ja: /todos os sistemas|so em|reinici/, perguntas: [
    ['Lentidão: onde acontece', 'A lentidão acontece em todos os sistemas ou só em um específico? Desde quando você percebeu?']
  ] },
  { id: 'email', re: /e-?mail|outlook|caixa de entrada/, ja: /navegador|webmail|outlook instalado/, perguntas: [
    ['E-mail: Outlook ou navegador', 'O problema é no Outlook instalado no computador ou também no acesso pelo navegador (webmail)?']
  ] },
  { id: 'equipamento', re: /computador|\bpc\b|monitor|teclado|\bmouse\b|notebook|no-?break|nao liga/, ja: /patrim|liga|cabo/, perguntas: [
    ['Dados do equipamento', 'Qual o número de patrimônio do equipamento e o que acontece exatamente (não liga, tela preta, ruído)?']
  ] },
  { id: 'instalacao', re: /instal|atualiz|programa|software/, ja: /qual programa|administrador|permiss/, perguntas: [
    ['Qual programa', 'Qual programa você precisa instalar ou atualizar? Ele é usado para qual atividade do setor?']
  ] }
];
function sugerir(conv, A) {
  const out = [];
  const nome = primeiroNome(A.nomeInformado || A.nomeCliente.nome || '');
  const v = nome ? ', ' + nome : '';
  const ass = A.sistemas.filter(n => !['VPN', 'TeamViewer', 'AnyDesk'].includes(n))[0];
  const add = (rot, texto, ehMacro) => { if (texto && !out.some(o => o.texto === texto)) out.push({ rot, texto, macro: !!ehMacro }); };
  const achar = re => (macros || []).find(m => re.test(norm(m.title + ' ' + catDe(m))));
  const usar = (rot, re, padrao) => { const m = achar(re); add(m ? rot + ' · ' + m.title : rot, m ? vars(m.text, A) : padrao, !!m); };
  const ultCli = A.papelUlt === 'cliente' ? norm(A.ultimo.texto) : '';
  const falasAtt = norm(A.att.map(m => m.texto).join(' \n '));
  const min = A.ultimo ? minutosDesde(A.ultimo.hora) : null;
  const ativo = !A.encerrado;

  // 1) o momento da conversa
  if (A.encerrado) usar('Encerramento', /encerr/, 'Obrigado pelo contato! Qualquer dúvida, estamos à disposição.');
  else if (A.agradeceu) {
    add('Confirmar e encerrar', 'Que bom que deu certo' + v + '! Posso ajudar em algo mais?');
    usar('Encerrar atendimento', /encerr/, 'Fico feliz em ter ajudado' + v + '! Vou encerrar o atendimento. Até logo!');
  } else if (A.papelUlt === 'cliente') {
    if (A.pergunta && /\bvpn\b/i.test(A.pergunta.texto) && A.respostas.length) {
      const r = norm(A.respostas.map(m => m.texto).join(' ')).trim();
      if (/^(nao|n\b|ainda nao|desligad)/.test(r)) add('Pedir para ligar a VPN', 'Por favor, conecte a VPN e tente novamente' + v + '. Me avise se o problema continuar.');
      else add('Seguir após a VPN', 'Certo' + v + '. Vou verificar' + (ass ? ' o seu acesso ao ' + ass : ' o seu caso') + ' agora. Um momento, por favor.');
    }
    if (/(continua|persiste|mesmo erro|de novo|nao deu|nao funcion|nao consegui|ja tentei)/.test(ultCli)) add('O problema continua', 'Entendo' + v + '. Vamos tentar de outra forma. Pode me enviar um print da mensagem que aparece agora?');
    if (/urgen|prazo|audiencia|sessao|rapido|agora mesmo/.test(ultCli)) add('Cliente com urgência', 'Entendo a urgência' + v + '. Já estou verificando e retorno o mais rápido possível.');
    if (/compartilhando um arquivo|\b(print|imagem|foto|anexo)\b/.test(ultCli) || /^\s*$/.test(A.ultimo.texto)) add('Recebi o arquivo', 'Recebi' + v + ', obrigado. Vou analisar e já retorno.');
    if (min !== null && min >= 2) add('Agradecer a espera', 'Obrigado por aguardar' + v + '. Ainda estou verificando e já retorno.');
    add('Pedir um momento', 'Um momento, por favor' + v + '. Vou verificar e já retorno.');
  } else if (A.papelUlt === 'atendente') {
    add('Cobrar retorno', 'Conseguiu testar' + v + '? Fico no aguardo do seu retorno.');
    if (min !== null && min >= 3) add('Encerrar por falta de retorno', 'Como não tivemos retorno, vou encerrar este atendimento' + v + '. Se precisar, é só nos chamar novamente pelos nossos canais.');
    if (/teamviewer|anydesk|acesso remoto/.test(norm(A.ultimo.texto))) add('Lembrar do ID remoto', 'Conseguiu abrir o programa' + v + '? Me informe o ID e a senha que aparecem na tela.');
  }

  // 2) dados que faltam e perguntas do assunto
  if (ativo && !A.att.length) usar('Saudação', /sauda/, saudacaoHora() + v + '! Em que posso ajudar?');
  if (ativo && !A.matriculas.length) usar('Pedir dados', /dados|matric/, 'Me informe por gentileza o seu nome, matrícula e um telefone para contato.');
  else if (ativo && !A.tel && !A.unidade && !A.ficha.campos['localizacao'] && !/telefone|ramal|lotacao|setor/.test(falasAtt)) add('Pedir setor e telefone', 'Para registrar, me informe por gentileza o seu setor/lotação e um telefone ou ramal para contato.');
  const base = A.baseCli;
  if (ativo) TEMAS.forEach(t => {
    if (!t.re.test(base) || t.ja.test(falasAtt)) return;
    t.perguntas.forEach(([rot, texto]) => add(rot, texto));
  });
  const tecnico = A.cats.some(c => ['acesso', 'rede', 'sistema', 'lentidao'].includes(c.id));
  if (ativo && A.remoto && tecnico && !A.perguntouVpn) add('Perguntar sobre a VPN', 'Você está com a VPN ligada?');
  if (ativo && A.cats.some(c => c.id === 'acesso') && A.matriculas.length) {
    const reset = /reset|redefin|senha/.test(base);
    add(reset ? 'Confirmar o reset' : 'Confirmar verificação', (reset ? 'Vou providenciar o reset do seu acesso' : 'Vou verificar o seu acesso') + (ass ? ' ao ' + ass : '') + '. Assim que concluir, aviso por aqui.');
  }
  if (ativo && !/teamviewer|anydesk|remot/.test(falasAtt) && (A.cats.some(c => ['rede', 'lentidao', 'sistema', 'equipamento', 'instalacao', 'certificado', 'impressora'].includes(c.id)) || /nao consigo|nao abre|travou|configurar/.test(base))) usar('Acesso remoto', /remot|teamviewer|anydesk/, 'Para que eu possa realizar o acesso remoto, por gentileza, informe o ID do TeamViewer.');
  if (ativo && A.att.length >= 3 && !/chamado|glpi|protocolo/.test(falasAtt)) add('Avisar do chamado', 'Vou registrar um chamado para acompanhar o seu caso' + v + '. Assim que tiver o número, te informo por aqui.');

  // 3) suas macros que combinam com o assunto
  const PARADAS = new Set(['para', 'como', 'esta', 'este', 'voce', 'favor', 'gentileza', 'sobre', 'muito', 'mais', 'aqui', 'pode', 'poder', 'preciso', 'meu', 'minha', 'nao', 'consigo', 'gostaria', 'informacoes', 'informacao']);
  const palavras = s => new Set(norm(s).split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !PARADAS.has(w)));
  const alvo = palavras(base);
  (macros || []).map(m => {
    const t = palavras(m.title + ' ' + catDe(m)), c = palavras(m.text);
    let sc = 0; alvo.forEach(w => { if (t.has(w)) sc += 3; else if (c.has(w)) sc += 1; });
    return { m, sc };
  }).filter(x => x.sc >= 3).sort((a, b) => b.sc - a.sc).slice(0, 3).forEach(x => add('Macro · ' + x.m.title, vars(x.m.text, A), true));
  return out.slice(0, 10);
}

// Resumo curto: um parágrafo pronto para colar (histórico, chamado, passagem de turno).
const minuscula1 = t => t ? t.charAt(0).toLowerCase() + t.slice(1) : t;
function resumoCurto(A) {
  const f = A.ficha.campos;
  const nome = A.nomeInformado || A.nomeCliente.nome || 'Cliente não identificado';
  const id = [A.matriculas[0] && 'mat. ' + A.matriculas[0], A.unidade || (f['localizacao'] && aparar(f['localizacao'], 50))].filter(Boolean);
  let t = nome + (id.length ? ' (' + id.join(', ') + ')' : '');
  const pedido = A.pedido.length ? A.pedido.join(' ') : (A.relato[0] || '');
  t += pedido ? ' solicitou: ' + aparar(pedido, 260).replace(/[.!?…]+$/, '') + '.' : ' entrou em contato, mas ainda não descreveu o problema.';
  const assunto = unicos([...A.cats.map(c => c.nome), ...A.sistemas.filter(n => !['AnyDesk', 'TeamViewer'].includes(n))]);
  if (assunto.length) t += ' Assunto: ' + assunto.join(', ') + '.';
  const extras = [A.dados.processos[0] && 'processo ' + A.dados.processos[0], A.dados.patrimonios[0] && 'patrimônio ' + A.dados.patrimonios[0]].filter(Boolean);
  if (extras.length) t += ' Citou ' + extras.join(' e ') + '.';
  const R = acoesRealizadas(A);
  if (R.acoes.length) t += ' Ações: ' + R.acoes.map(minuscula1).join('; ') + '.';
  if (R.resultado) t += ' Situação: ' + minuscula1(R.resultado);
  return t.replace(/\.\.+$/, '.');
}
const horaMin = x => { const m = /^(\d{2}):(\d{2})$/.exec(x || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
function metricas(A) {
  const reais = A.msgs.filter(m => !m.sistema);
  if (!reais.length) return '';
  const ini = horaMin(reais[0].hora), fim = horaMin(reais[reais.length - 1].hora);
  const partes = [];
  if (ini !== null) partes.push('início ' + reais[0].hora);
  if (ini !== null && fim !== null && fim >= ini) { const d = fim - ini; partes.push(d < 1 ? 'menos de 1 min' : d < 60 ? d + ' min' : Math.floor(d / 60) + ' h ' + (d % 60) + ' min'); }
  partes.push(A.cli.length + ' msg do cliente', A.att.length + ' do atendente');
  return partes.join(' · ');
}

const textoDoResumo = secoes => 'RESUMO DO ATENDIMENTO\n\n' + secoes.map(s => s.titulo.toUpperCase() + '\n' + s.itens.map(i => '• ' + i).join('\n')).join('\n\n');
function textoDaConversa(conv) {
  return conv.msgs.map(m => '[' + m.hora + '] ' + m.nome + (papel(m, conv) !== 'indefinido' ? ' (' + papel(m, conv) + ')' : '') + ': ' + m.texto.replace(/\n+/g, ' ')).join('\n');
}

// ---------- exportar conversa em PDF (gerado aqui, com a biblioteca pdf-lib incluída na extensão; nada é enviado) ----------
function paraWinAnsi(t) {
  const mapa = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '•': '•', '…': '...', ' ': ' ', '​': '', '\t': ' ', '✓': 'v', '✔': 'v', '→': '->' };
  let o = '';
  for (const ch of String(t == null ? '' : t)) {
    if (mapa[ch] !== undefined) o += mapa[ch];
    else if (ch === '\n') o += ch;
    else { const c = ch.codePointAt(0); o += (c >= 32 && c <= 126) || (c >= 161 && c <= 255) ? ch : ''; } // emojis e símbolos fora da fonte do PDF saem
  }
  return o.replace(/[ ]{2,}/g, ' ').replace(/^ +| +$/gm, '');
}
// Imagens da conversa (prints e fotos do cliente): cada uma vai para a mensagem cujo rodapé vem logo depois dela.
function imagensDaConversa(conv) {
  const porMsg = conv.msgs.map(() => []), soltas = [];
  let imgs = [];
  try {
    imgs = [...conv.doc.querySelectorAll('img')].filter(i => {
      const r = i.getBoundingClientRect();
      return r.width >= 60 && r.height >= 40 && (i.naturalWidth || 0) >= 60 && !i.closest('#zeus-interact-host');
    });
  } catch (_) {}
  const rods = conv.casa ? conv.rodapes.map(x => x.el) : [];
  for (const img of imgs) {
    const k = rods.findIndex(el => img.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (k >= 0) porMsg[k].push(img); else soltas.push(img);
  }
  return { porMsg, soltas };
}
async function bytesDaImagem(img) {
  const MAX = 1400;
  const paraJpeg = async (fonte, w, h) => {
    const esc = Math.min(1, MAX / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * esc)); c.height = Math.max(1, Math.round(h * esc));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(fonte, 0, 0, c.width, c.height);
    const blob = await new Promise((ok, erro) => { try { c.toBlob(b => b ? ok(b) : erro(new Error('vazio')), 'image/jpeg', 0.85); } catch (e) { erro(e); } });
    return { bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
  };
  try { // mesma origem do Interact: baixa de novo a imagem original
    const resp = await fetch(img.currentSrc || img.src, { credentials: 'include' });
    if (resp.ok) { const bmp = await createImageBitmap(await resp.blob()); return await paraJpeg(bmp, bmp.width, bmp.height); }
  } catch (_) {}
  try { return await paraJpeg(img, img.naturalWidth, img.naturalHeight); } catch (_) {} // imagem de outra origem não pode ser copiada
  return null;
}
const nomeArquivo = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim();

// PDF com cara de "print" do chat: balões à esquerda (cliente) e à direita (atendente), com nome e hora embaixo,
// e as imagens que foram mandadas no lugar delas.
async function gerarPdfConversa(conv, A) {
  const L = window.PDFLib;
  if (!L) throw new Error('biblioteca de PDF não carregada');
  const doc = await L.PDFDocument.create();
  const nome = (A && (A.nomeInformado || (A.nomeCliente && A.nomeCliente.nome))) || '';
  const agora = new Date(), dd = n => String(n).padStart(2, '0');
  const quando = dd(agora.getDate()) + '/' + dd(agora.getMonth() + 1) + '/' + agora.getFullYear() + ' ' + dd(agora.getHours()) + ':' + dd(agora.getMinutes());
  try { doc.setTitle('Print chat Interact - ' + (primeiroNome(nome) || 'atendimento') + ' - ' + quando); doc.setAuthor('Interact Releases'); } catch (_) {}
  const fonte = await doc.embedFont(L.StandardFonts.Helvetica), negrito = await doc.embedFont(L.StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 40, LARG = W - 2 * M, BAL = LARG * 0.74, PAD = 9, TAM = 10, ENT = TAM * 1.38;
  const cinza = L.rgb(0.45, 0.47, 0.52);
  let pg, y;
  const cabecalhoPagina = () => {
    pg.drawRectangle({ x: 0, y: H - 30, width: W, height: 30, color: L.rgb(0.13, 0.2, 0.42) });
    pg.drawText('Interact TJMA - conversa', { x: M, y: H - 19, size: 10.5, font: negrito, color: L.rgb(1, 1, 1) });
    const dir = paraWinAnsi((primeiroNome(nome) ? nome + ' · ' : '') + quando);
    pg.drawText(dir, { x: W - M - fonte.widthOfTextAtSize(dir, 9), y: H - 19, size: 9, font: fonte, color: L.rgb(0.85, 0.89, 1) });
    y = H - 30 - 16;
  };
  const nova = () => { pg = doc.addPage([W, H]); cabecalhoPagina(); };
  nova();
  const quebrar = (txt, f, tam, larg) => {
    const out = [];
    for (const par of paraWinAnsi(txt).split('\n')) {
      let linha = '';
      for (let w of par.split(/\s+/).filter(Boolean)) {
        while (f.widthOfTextAtSize(w, tam) > larg) { // palavra maior que a linha (links, etc.)
          let n = w.length; while (n > 1 && f.widthOfTextAtSize(w.slice(0, n), tam) > larg) n--;
          if (linha) { out.push(linha); linha = ''; }
          out.push(w.slice(0, n)); w = w.slice(n);
        }
        const teste = linha ? linha + ' ' + w : w;
        if (f.widthOfTextAtSize(teste, tam) > larg && linha) { out.push(linha); linha = w; } else linha = teste;
      }
      out.push(linha);
    }
    while (out.length > 1 && !out[out.length - 1]) out.pop();
    return out;
  };
  const caixa = (x, yTopo, w, h, cor, borda) => {
    const r = Math.min(8, h / 2, w / 2);
    const path = 'M ' + r + ' 0 H ' + (w - r) + ' Q ' + w + ' 0 ' + w + ' ' + r + ' V ' + (h - r) + ' Q ' + w + ' ' + h + ' ' + (w - r) + ' ' + h + ' H ' + r + ' Q 0 ' + h + ' 0 ' + (h - r) + ' V ' + r + ' Q 0 0 ' + r + ' 0 Z';
    pg.drawSvgPath(path, { x, y: yTopo, color: cor, borderColor: borda, borderWidth: 0.6 });
  };

  // ficha da chamada
  const f = (A && A.ficha && A.ficha.campos) || {};
  const ficha = [['Cliente', nome], ['Matrícula', A && A.matriculas && A.matriculas[0]], ['Telefone', A && A.tel ? formatarTelefone(String(A.tel).replace(/^55(?=\d{10,11}$)/, '')) : ''],
    ['Lotação', (A && A.unidade) || f['localizacao']], ['Demanda', f['demanda']], ['Entrada', f['data de entrada']]].filter(x => x[1]);
  if (ficha.length || (A && A.ficha && A.ficha.descricao)) {
    const linhas = ficha.map(([r, v]) => r + ': ' + aparar(v, 80));
    if (A && A.ficha && A.ficha.descricao) linhas.push('Descrição: ' + aparar(A.ficha.descricao, 300));
    const ls = linhas.flatMap(l => quebrar(l, fonte, 9, LARG - 2 * PAD));
    const h = ls.length * 12.5 + 2 * PAD;
    caixa(M, y, LARG, h, L.rgb(0.96, 0.97, 0.99), L.rgb(0.82, 0.85, 0.9));
    let yy = y - PAD;
    ls.forEach(l => { yy -= 12.5; if (l) pg.drawText(l, { x: M + PAD, y: yy + 3, size: 9, font: fonte, color: L.rgb(0.2, 0.24, 0.32) }); });
    y -= h + 14;
  }

  const { porMsg, soltas } = imagensDaConversa(conv);
  const embutir = async img => {
    const b = await bytesDaImagem(img);
    if (!b) return null;
    try { return { img: await doc.embedJpg(b.bytes), w: b.w, h: b.h }; } catch (_) { return null; }
  };
  for (let k = 0; k < conv.msgs.length; k++) {
    const m = conv.msgs[k], pp = papel(m, conv);
    const direita = pp === 'atendente', sistema = pp === 'sistema';
    const linhas = m.texto ? quebrar(m.texto, fonte, TAM, BAL - 2 * PAD) : [];
    const figs = [];
    for (const img of porMsg[k] || []) {
      const e = await embutir(img);
      if (!e) { linhas.push('[imagem não pôde ser incluída]'); continue; }
      const esc = Math.min(1, (BAL - 2 * PAD) / e.w, 300 / e.h);
      figs.push({ ...e, dw: e.w * esc, dh: e.h * esc });
    }
    const larguraTexto = linhas.reduce((mx, l) => Math.max(mx, fonte.widthOfTextAtSize(l, TAM)), 0);
    const bw = Math.min(BAL, Math.max(60, larguraTexto + 2 * PAD, ...figs.map(g => g.dw + 2 * PAD)));
    const alturaFigs = figs.reduce((s, g) => s + g.dh + 6, 0);
    const bh = 2 * PAD + linhas.length * ENT + alturaFigs - (linhas.length ? 0 : 6);
    const rod = paraWinAnsi(separarNome(m.nome || '').nome + (m.hora ? ' - ' + m.hora : ''));
    if (y - bh - 18 < M) { nova(); }
    if (bh > H - 2 * M - 60) { // mensagem enorme: texto corrido, sem balão
      for (const l of linhas) { if (y - ENT < M) nova(); y -= ENT; if (l) pg.drawText(l, { x: M, y, size: TAM, font: fonte }); }
      y -= 16; continue;
    }
    const x = sistema ? M + (LARG - bw) / 2 : direita ? W - M - bw : M;
    const cor = sistema ? L.rgb(0.95, 0.95, 0.96) : direita ? L.rgb(0.88, 0.95, 0.88) : L.rgb(0.87, 0.91, 0.97);
    const borda = sistema ? L.rgb(0.85, 0.85, 0.88) : direita ? L.rgb(0.74, 0.86, 0.74) : L.rgb(0.73, 0.8, 0.92);
    caixa(x, y, bw, bh, cor, borda);
    let yy = y - PAD;
    for (const l of linhas) { yy -= ENT; if (l) pg.drawText(l, { x: x + PAD, y: yy + 3, size: TAM, font: fonte, color: L.rgb(0.1, 0.12, 0.16) }); }
    for (const g of figs) { yy -= g.dh + (linhas.length || g !== figs[0] ? 6 : 0); pg.drawImage(g.img, { x: x + PAD, y: yy, width: g.dw, height: g.dh }); }
    y -= bh + 11;
    const tw = fonte.widthOfTextAtSize(rod, 8);
    pg.drawText(rod, { x: sistema ? M + (LARG - tw) / 2 : direita ? W - M - tw : M + 2, y, size: 8, font: fonte, color: cinza });
    y -= 12;
  }
  if (soltas.length) { // imagens que não deu para ligar a uma mensagem
    if (y - 40 < M) nova();
    y -= 14; pg.drawText('Imagens da conversa', { x: M, y, size: 10, font: negrito, color: L.rgb(0.2, 0.24, 0.32) }); y -= 8;
    for (const img of soltas) {
      const e = await embutir(img);
      if (!e) continue;
      const esc = Math.min(1, LARG / e.w, 360 / e.h), dw = e.w * esc, dh = e.h * esc;
      if (y - dh < M) nova();
      y -= dh; pg.drawImage(e.img, { x: M, y, width: dw, height: dh }); y -= 10;
    }
  }
  const pgs = doc.getPages();
  pgs.forEach((p, i) => p.drawText('Página ' + (i + 1) + ' de ' + pgs.length + ' · gerado pelo Interact Releases', { x: M, y: 16, size: 7.5, font: fonte, color: cinza }));
  const bytes = await doc.save();
  // nome curto: "Print chat Interact - Amanda - 01-12 10h09.pdf"
  const arquivo = nomeArquivo('Print chat Interact - ' + (primeiroNome(nome) || 'atendimento') + ' - ' + dd(agora.getDate()) + '-' + dd(agora.getMonth() + 1) + ' ' + dd(agora.getHours()) + 'h' + dd(agora.getMinutes())) + '.pdf';
  return { bytes, nome: arquivo };
}
// Salva o PDF por uma aba normal da extensão: o Interact roda numa janela sem barra de ferramentas,
// onde o aviso de download aparece solto no canto. Na aba normal o download sai como os outros, com o nome certo.
function base64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
// PDF direto da conversa aberta (botão na frente do painel, cartão de sugestões e Alt+P)
function exportarPdfRapido() {
  let conv = null, A = null;
  try { conv = coletarConversa(); A = conv && conv.msgs.length ? analisar(conv) : null; } catch (_) {}
  if (!A) { notice('Abra um atendimento com mensagens na tela para exportar o PDF.', 'warn'); return; }
  exportarPdf(conv, A);
}
async function exportarPdf(conv, A) {
  try {
    notice('Gerando o PDF (com as imagens)…', 'info');
    const r = await gerarPdfConversa(conv, A);
    if (cfg.pdfAba && api && api.sendMessage) {
      const ok = await new Promise(res => { try { api.sendMessage({ type: 'zeus-baixar', nome: r.nome, dados: base64(r.bytes) }, resp => res(!api.lastError && resp && resp.ok)); } catch (_) { res(false); } });
      if (ok) { notice('PDF salvo: ' + r.nome, 'success'); return; }
    }
    const url = URL.createObjectURL(new Blob([r.bytes], { type: 'application/pdf' }));
    const a = document.createElement('a'); a.href = url; a.download = r.nome; a.style.display = 'none';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    notice('PDF salvo: ' + r.nome, 'success');
  } catch (e) { notice('Não consegui gerar o PDF (' + (e && e.message || 'erro') + ').', 'error'); }
}


async function copiar(texto, okMsg) {
  try { await navigator.clipboard.writeText(texto); notice(okMsg, 'success'); return; } catch (_) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = texto; ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove();
    notice(ok ? okMsg : 'Não consegui copiar. Selecione o texto e use Ctrl+C.', ok ? 'success' : 'error');
  } catch (_) { notice('Não consegui copiar. Selecione o texto e use Ctrl+C.', 'error'); }
}

function diagnostico(conv) {
  const cadeia = el => { const o = []; for (let e = el; e && o.length < 7; e = e.parentElement) o.push(e.tagName.toLowerCase() + (e.id ? '#' + e.id.replace(/\d+/g, 'N') : '') + (e.className ? '.' + String(e.className).trim().split(/\s+/).join('.') : '')); return o.join(' < '); };
  return ['modo de leitura: ' + conv.modo, 'rodapés (texto): ' + conv.msgs.length, 'rodapés (elementos visíveis): ' + conv.rodapes.length, 'posições casadas: ' + conv.casa]
    .concat(conv.rodapes.slice(0, 3).map((r, i) => 'rodapé ' + (i + 1) + ' [' + r.lado + ']: ' + cadeia(r.el))).join('\n');
}

const mascarar = s => String(s).replace(/[A-Za-zÀ-ÿ]/g, 'a').replace(/\d/g, '9');
function diagnosticoGeral() {
  const out = ['Interact Releases · diagnóstico do resumo (letras = a, números = 9; sem conteúdo da conversa)'];
  let n = 0;
  for (const w of frames()) {
    n++;
    try {
      const d = w.document;
      if (!d.body) { out.push('quadro ' + n + ': sem body'); continue; }
      const linhas = (d.body.innerText || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
      const comHora = linhas.filter(l => /\d{1,2}:\d{2}/.test(l));
      out.push('quadro ' + n + (ehTopo(w) ? ' (topo)' : '') + ' · visível: ' + janelaVisivel(w) + ' · linhas: ' + linhas.length + ' · com hora: ' + comHora.length + ' · rodapés válidos: ' + linhas.filter(l => RE_RODAPE.test(l)).length);
      comHora.slice(0, 8).forEach(l => out.push('    ' + aparar(mascarar(l), 70)));
      // contexto ao redor dos horários HH:MM soltos: mostra a ordem das linhas (nome, mensagem, hora)
      let ctx = 0;
      linhas.forEach((l, i) => {
        if (ctx >= 4 || !/^\d{2}:\d{2}$/.test(l)) return;
        ctx++;
        out.push('  contexto do horário #' + ctx + ':');
        for (let j = Math.max(0, i - 3); j <= Math.min(linhas.length - 1, i + 1); j++)
          out.push('    ' + (j === i ? '>> ' : '   ') + aparar(mascarar(linhas[j]), 50) + ' (' + linhas[j].length + ')');
      });
    } catch (e) { out.push('quadro ' + n + ': bloqueado'); }
  }
  return out.join('\n');
}

// Entrega os dados ao formulário do GLPI: ficam só no armazenamento local da extensão, valem por 30 min e são apagados ao preencher.
function urlGlpi(tipo) {
  if (tipo === 'inc') return /^https:\/\/atendimento\.tjma\.jus\.br\/Form\/Render\/\d+(?:[/?#].*)?$/.test(cfg.incidenteUrl) ? cfg.incidenteUrl : 'https://atendimento.tjma.jus.br/Form/Render/33';
  return GLPI_URL;
}
const MSG_PONTE = {
  FORMULARIO_INVALIDO: 'o tipo de formulário não foi aceito', DADOS_INVALIDOS: 'algum campo veio em formato errado', NADA_PARA_PREENCHER: 'não havia nada para preencher',
  MUITOS_PEDIDOS: 'muitos formulários abertos em 1 minuto; espere um pouco', NAO_ABRIU_ABA: 'o navegador não abriu a aba', MENSAGEM_DESCONHECIDA: 'a mensagem não foi entendida', ACAO_DESCONHECIDA: 'a ação não foi entendida'
};
// Abre o formulário do GLPI preenchido. Primeiro tenta a ponte da extensão "TJMA - Automação GLPI"; sem ela, a própria extensão preenche.
// Em nenhum caso a extensão clica em "Buscar no Sentinela": essa busca precisa de Enter ou clique seu (clique por script é recusado).
async function abrirGlpi(dados, tipo) {
  const arm = globalThis.chrome?.storage?.local;
  const pacote = { titulo: dados.titulo, descricao: dados.descricao, telefone: dados.telefone, matricula: cfg.sentinela ? String(dados.matricula || '') : '', atribuir: !!cfg.atribuir, auto: !!cfg.sentinelaAuto, criadoEm: Date.now(), token: Math.random().toString(36).slice(2, 12) };
  if (!api || !api.sendMessage || !arm) { // fora da extensão: último recurso
    copiar(dados.descricao, 'Descrição copiada. Cole no GLPI.'); window.open(urlGlpi(tipo), '_blank'); return true;
  }
  try { await arm.set({ zeus_glpi_pendente: pacote }); } catch (_) {}
  const r = await new Promise(res => { try { api.sendMessage({ type: 'zeus-glpi-abrir', usarPonte: cfg.ponteGlpi && !cfg.sentinelaAuto, tipo, url: urlGlpi(tipo), token: pacote.token, dados: pacote }, x => res(api.lastError ? null : x)); } catch (_) { res(null); } });
  if (r && r.ok && r.via === 'ponte') {
    try { await arm.remove('zeus_glpi_pendente'); } catch (_) {}
    notice('GLPI aberto e preenchido pela TJMA - Automação GLPI. No campo do Sentinela, aperte Enter para trazer Requerente e Local; depois revise e envie.', 'success');
    return true;
  }
  if (r && r.ok) { notice(cfg.sentinelaAuto ? 'GLPI aberto. A extensão preenche o formulário e busca a matrícula no Sentinela sozinho (a faixa amarela de depuração aparece por 1-2 s). Revise e envie.' : 'GLPI aberto. A extensão preenche e deixa a matrícula no campo do Sentinela: aperte Enter nele.', 'success'); return true; }
  if (r && r.via === 'ponte') { notice('A TJMA - Automação GLPI recusou: ' + (MSG_PONTE[r.erro] || r.erro) + '.', 'warn'); return false; }
  copiar(dados.descricao, 'Não consegui abrir o GLPI: descrição copiada para você colar lá.');
  return false;
}
let ponteInfo = null; // resposta do "ping" da ponte (para mostrar nas configurações)
function verificarPonte(depois) {
  if (!api || !api.sendMessage) return;
  try { api.sendMessage({ type: 'zeus-glpi-ping' }, r => { ponteInfo = api.lastError ? { ok: false } : (r || { ok: false }); if (depois) depois(); }); } catch (_) {}
}

// ---------- Janela rápida do chamado (🎫 no cabeçalho, no cartão de sugestões ou Alt+G) ----------
function abrirJanelaChamado() {
  if (root.querySelector('.tkmodal')) return;
  let conv = null, A = null;
  try { conv = coletarConversa(); A = conv && conv.msgs.length ? analisar(conv) : null; } catch (_) {}
  if (!A) { notice('Abra um atendimento com mensagens na tela para montar o chamado.', 'warn'); return; }
  let G = dadosGlpi(conv, A);
  const back = document.createElement('div'); back.className = 'modalback';
  const m = document.createElement('section'); m.className = 'editmodal tkmodal';
  m.innerHTML = '<header><b>' + GLPI_BADGE + ' Abrir chamado</b><button class="closemodal" title="Fechar (Esc)">✕</button></header>' +
    '<div class="tkinfo">' + esc(G.requerente || 'Cliente não identificado') + (G.matricula ? ' · mat. ' + esc(G.matricula) : '') + (G.telefone ? ' · ' + esc(G.telefone) : '') + '</div>' +
    '<label>Título<input id="tkTit" maxlength="250"></label>' +
    '<div class="tklinha"><label>Formulário<select id="tkTipo"><option value="req">Requisição</option><option value="inc">Incidente</option></select></label><label class="mfav"><input type="checkbox" id="tkAcoes"> Incluir o que foi feito</label></div>' +
    '<label>Descrição <span class="mconta" id="tkConta"></span><textarea id="tkDesc" rows="12"></textarea></label>' +
    '<div class="tknota" id="tkNota"></div>' +
    '<footer><div class="esq"><button class="action" id="tkCop">Copiar descrição</button></div><button class="action cancel">Cancelar</button><button class="action primary" id="tkAbrir" title="Ctrl+Enter">Abrir no GLPI</button></footer>';
  root.append(back, m);
  const $ = q => m.querySelector(q);
  const fechar = () => { back.remove(); m.remove(); };
  const conta = () => { $('#tkConta').textContent = $('#tkDesc').value.length + ' caracteres'; };
  $('#tkTit').value = G.titulo; $('#tkDesc').value = G.descricao; conta();
  $('#tkDesc').addEventListener('input', conta);
  $('#tkAcoes').addEventListener('change', () => { G = dadosGlpi(conv, A, { acoes: $('#tkAcoes').checked }); $('#tkDesc').value = G.descricao; conta(); });
  const nota = () => {
    if (cfg.sentinelaAuto) { $('#tkNota').textContent = '✅ A extensão preenche e busca a matrícula no Sentinela sozinho (faixa amarela de depuração por 1-2 s). Você só confere e envia.'; return; }
    $('#tkNota').textContent = !cfg.ponteGlpi ? 'A extensão preenche o formulário; aperte Enter no campo do Sentinela.' : ponteInfo == null ? 'Verificando a TJMA - Automação GLPI…' : ponteInfo.ok ? '✅ Quem preenche é a TJMA - Automação GLPI. No campo do Sentinela, aperte Enter.' : 'A TJMA - Automação GLPI não foi encontrada: a extensão preenche e deixa a matrícula no Sentinela (aperte Enter).';
  };
  nota(); if (!cfg.sentinelaAuto && cfg.ponteGlpi && ponteInfo == null) verificarPonte(nota);
  back.addEventListener('click', fechar);
  $('.closemodal').addEventListener('click', fechar);
  $('.cancel').addEventListener('click', fechar);
  $('#tkCop').addEventListener('click', () => copiar($('#tkDesc').value, 'Descrição copiada.'));
  const abrir = async () => {
    const b = $('#tkAbrir'); b.disabled = true; b.textContent = 'Abrindo…';
    const ok = await abrirGlpi({ ...G, titulo: $('#tkTit').value.trim(), descricao: $('#tkDesc').value }, $('#tkTipo').value);
    if (ok) fechar(); else { b.disabled = false; b.textContent = 'Abrir no GLPI'; }
  };
  $('#tkAbrir').addEventListener('click', abrir);
  m.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); abrir(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(); }
  });
  setTimeout(() => $('#tkTit').focus(), 30);
}
const CHAMADO_CSS = [
  '.tkmodal{width:min(560px,calc(100vw - 28px))}.tkinfo{margin:-4px 0 4px;color:#64748b;font-size:12px}',
  '.tklinha{display:flex;gap:12px;align-items:flex-end}.tklinha label{flex:1}.tklinha .mfav{flex:none;margin:10px 0 12px}',
  '.editmodal select{display:block;width:100%;margin-top:5px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#243247;font:13px Segoe UI,Arial}',
  '.tkmodal textarea{font:12.5px/1.5 Consolas,Segoe UI,monospace}.tknota{margin-top:4px;padding:8px 10px;border-radius:8px;background:#eef4ff;color:#33507f;font-size:12px}',
  '.hbtn.tk{font-size:15px}',
  '.modalback{z-index:20}.editmodal{z-index:21}' // janelas por cima do ✨ Refinar e do cartão de sugestões
].join('\n');

function renderResumo() {
  const view = panel.querySelector('#view');
  view.innerHTML = '<div class="sum-top"><div><b>📝 Resumo da conversa</b><small>Feito aqui no navegador. Nada é enviado para fora.</small></div><button class="action primary" id="sumgo">Resumir</button></div><div class="sum-body" id="sumbody"></div>';
  const corpo = view.querySelector('#sumbody');
  const rodar = () => {
    const conv = coletarConversa();
    if (!conv || !conv.msgs.length) {
      corpo.innerHTML = '<div class="wiki-empty"><div>💬</div><b>Não encontrei a conversa</b><p>Procurei linhas no formato "Nome - 14:23" na tela e não achei nenhuma. Deixe o atendimento aberto, com mensagens visíveis, e clique em Resumir. Se já estiver assim, o chat pode ter um formato diferente: use o botão abaixo e me envie o resultado.</p><button class="action" id="sumdiag0" title="Copia só a forma do texto (letras viram a, números viram 9)">Copiar diagnóstico</button></div>';
      corpo.querySelector('#sumdiag0').addEventListener('click', () => copiar(diagnosticoGeral(), 'Diagnóstico copiado (sem conteúdo da conversa).'));
      notice('Não encontrei a conversa na tela.', 'warn');
      return;
    }
    notice('Resumo atualizado.', 'success');
    const A = analisar(conv);
    const secoes = montarResumo(conv, A);
    const sugs = sugerir(conv, A);
    const chave = chaveConv(A);
    const f0 = A.ficha.campos;
    const dadosCopia = [['Nome', A.nomeInformado || A.nomeCliente.nome], ['Matrícula', A.matriculas[0]], ['Telefone', A.tel ? formatarTelefone(String(A.tel).replace(/^55(?=\d{10,11}$)/, '')) : ''], ['Unidade', A.unidade || f0['localizacao']], ['E-mail', A.dados.emails[0]], ['Processo', A.dados.processos[0]], ['Patrimônio', A.dados.patrimonios[0]], ['IP', A.dados.ips[0]], ['Chamado', A.dados.chamados[0]]].filter(x => x[1]);
    // cartões recolhíveis: o que você fechar continua fechado nos próximos resumos
    const cartao = (titulo, html) => '<details class="sum-card" data-t="' + esc(titulo) + '"' + (resumoFechados.includes(titulo) ? '' : ' open') + '><summary><h4>' + esc(titulo) + '</h4></summary>' + html + '</details>';
    const lista = s => '<ul>' + s.itens.map(i => '<li>' + esc(i) + '</li>').join('') + '</ul>';
    const curto = resumoCurto(A), met = metricas(A);
    const chips = dadosCopia.length ? cartao('Copiar dados do cliente', '<div class="chips">' + dadosCopia.map((x, k) => '<button class="chipc" data-c="' + k + '" title="Copiar ' + esc(x[0]) + '"><b>' + esc(x[0]) + '</b>' + esc(aparar(x[1], 28)) + '</button>').join('') + '</div><div class="sum-actions" style="margin-top:8px"><button class="action" id="copTudo">Copiar todos</button></div>') : '';
    const porTitulo = t => secoes.find(x => x.titulo === t);
    corpo.innerHTML =
      '<section class="sum-card sum-curto"><h4>Em poucas palavras</h4><p id="curto">' + esc(curto) + '</p>' + (met ? '<div class="sum-met">⏱ ' + esc(met) + '</div>' : '') + '<div class="sum-actions" style="margin-top:8px"><button class="action primary" id="copCurto">Copiar resumo curto</button><button class="action" id="sumcopy">Copiar resumo completo</button></div></section>' +
      cartao('Situação', lista(porTitulo('Situação'))) +
      cartao('Quem é o cliente', lista(porTitulo('Quem é o cliente'))) + chips +
      cartao('Solicitação do cliente (filtrada)', lista(porTitulo('Solicitação do cliente (filtrada)'))) +
      (sugs.length ? cartao('Sugestões de resposta', '<div class="sug-nota">Toque para colocar no editor. Revise antes de enviar.</div>' + sugs.map((x, k) => '<button class="sug" data-k="' + k + '"><b>' + esc(x.rot) + '</b><span>' + esc(aparar(x.texto, 140)) + '</span></button>').join('')) : '') +
      cartao('Anotações (só você vê)', '<textarea class="sum-in" id="nota" rows="3" maxlength="600" ' + (chave ? '' : 'disabled ') + 'placeholder="' + (chave ? 'Ex.: aguardando retorno da rede às 15h' : 'Quando o cliente se identificar, você poderá anotar aqui.') + '"></textarea>') +
      cartao('Chamado no GLPI', '<div class="sug-nota">Descrição enxuta: quem é o cliente e o resumo do pedido (sem a conversa). Edite se precisar.</div><label class="sum-lbl">Título<input class="sum-in" id="glpiTit"></label><label class="sum-lbl">Formulário<select class="sum-in" id="glpiTipo"><option value="req">Requisição</option><option value="inc">Incidente</option></select></label><label class="sum-chk"><input type="checkbox" id="glpiAcoes"> Incluir ações realizadas e resultado</label><label class="sum-lbl">Descrição<textarea class="sum-in" id="glpiDesc" rows="9"></textarea></label><div class="sum-actions"><button class="action primary" id="glpiabrir" title="Abre o formulário, preenche título, descrição e telefone, busca a matrícula no Sentinela e marca Atribuir para mim. Você revisa e envia.">Abrir no GLPI e preencher</button><button class="action" id="glpicop">Copiar descrição</button></div>') +
      '<div class="sum-actions"><button class="action" id="sumconv">Copiar conversa</button><button class="action" id="sumpdf" title="Gera um PDF da conversa neste computador">Exportar PDF</button><button class="action" id="sumdiag" title="Copia só nomes de classes e contagens, sem texto da conversa">Diagnóstico</button></div>';
    resumoN = conv.msgs.length;
    const bGo = view.querySelector('#sumgo');
    bGo.textContent = '↻ Atualizar'; bGo.classList.remove('pulsa');
    corpo.querySelectorAll('details.sum-card').forEach(d => d.addEventListener('toggle', () => {
      const t = d.dataset.t;
      resumoFechados = resumoFechados.filter(x => x !== t);
      if (!d.open) resumoFechados.push(t);
      write(K.resumoFechados, resumoFechados);
    }));
    corpo.querySelector('#copCurto').addEventListener('click', () => copiar(curto, 'Resumo curto copiado.'));
    let G = dadosGlpi(conv, A);
    const inTit = corpo.querySelector('#glpiTit'), inDesc = corpo.querySelector('#glpiDesc'), inAcoes = corpo.querySelector('#glpiAcoes');
    inTit.value = G.titulo; inDesc.value = G.descricao;
    inAcoes.addEventListener('change', () => { G = dadosGlpi(conv, A, { acoes: inAcoes.checked }); inDesc.value = G.descricao; });
    corpo.querySelector('#glpicop').addEventListener('click', () => copiar(inDesc.value, 'Descrição copiada.'));
    corpo.querySelector('#glpiabrir').addEventListener('click', () => { abrirGlpi({ ...G, titulo: inTit.value.trim(), descricao: inDesc.value }, corpo.querySelector('#glpiTipo').value); });
    corpo.querySelectorAll('.chipc').forEach(b => b.addEventListener('click', () => { const x = dadosCopia[Number(b.dataset.c)]; copiar(x[1], x[0] + ' copiado.'); }));
    const bt = corpo.querySelector('#copTudo');
    if (bt) bt.addEventListener('click', () => copiar(dadosCopia.map(x => x[0] + ': ' + x[1]).join('\n'), 'Dados do cliente copiados.'));
    const nt = corpo.querySelector('#nota');
    if (nt && chave) { nt.value = notas[chave] ? notas[chave].t : ''; let tm = null; nt.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => salvarNota(chave, nt.value), 400); }); }
    corpo.querySelectorAll('.sug').forEach(b => b.addEventListener('click', () => inserir(sugs[Number(b.dataset.k)].texto, 'Sugestão inserida no editor. Revise antes de enviar.')));
    corpo.querySelector('#sumcopy').addEventListener('click', () => copiar(textoDoResumo(secoes), 'Resumo copiado.'));
    corpo.querySelector('#sumconv').addEventListener('click', () => copiar(textoDaConversa(conv), 'Conversa copiada.'));
    corpo.querySelector('#sumpdf').addEventListener('click', () => exportarPdf(conv, A));
    corpo.querySelector('#sumdiag').addEventListener('click', () => copiar(diagnosticoGeral() + '\n' + diagnostico(conv), 'Diagnóstico copiado (sem texto da conversa).'));
  };
  view.querySelector('#sumgo').addEventListener('click', rodar);
  rodar();
}

/* ================================================================
   PAINEL
================================================================ */
function render() {
  panel.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  panel.querySelector('#view').className = 'view' + (tab === 'settings' ? ' settings' : '');
  if (tab === 'macros') renderMacros();
  if (tab === 'wiki') renderWiki();
  resumoN = null;
  if (tab === 'resumo') renderResumo();
  if (tab === 'settings') renderSettings();
}

let fecharFora = read(K.fora, true) !== false;
// Clique fora da extensão (na página ou dentro dos quadros do Interact) fecha o painel.
function cliqueFora(e) {
  const caminho = typeof e.composedPath === 'function' ? e.composedPath() : [];
  // cartão de sugestões aberto: clicar fora dele recolhe (vira a pílula "💡 Sugestões")
  if (assist && !assist.hidden && !cfg.assistenteFechado && !caminho.includes(assist)) { cfg.assistenteFechado = true; salvarCfg(); assistChave = ''; posicionarAssist(); }
  if (!opened || !fecharFora) return;
  if (caminho.includes(host) || e.target === host) return;
  toggle(false);
}

let ultimoAlternar = 0;
// Alt+Z pode chegar por dois caminhos (tecla na página e comando do navegador): conta uma vez só.
function alternar() {
  const agora = Date.now();
  if (agora - ultimoAlternar < 350) return;
  ultimoAlternar = agora;
  toggle();
}

function toggle(force) {
  opened = typeof force === 'boolean' ? force : !opened;
  panel.classList.toggle('open', opened);
  if (opened) {
    render();
    if (tab === 'macros') setTimeout(() => search?.focus(), 40);
  }
}

/* ================================================================
   TEMA DO INTERACT
================================================================ */
const THEME_DARK = "html,body{background:#20242b!important;color:#d7dce5!important}#pnlTelaPrincipal,.x-panel,.x-panel-body,.x-window,.x-window-mc,.x-tab-panel,.x-tab-panel-body,.x-grid3,.x-grid3-body,.x-grid3-row,.x-tree,.x-tree-node,.x-toolbar,.x-toolbar-ct,.x-form-field,.x-form-text,.x-menu,.x-menu-list,.x-combo-list,.x-border-layout-ct{background-color:#252a32!important;color:#d7dce5!important;border-color:#414854!important}.x-panel-header,.x-tab-strip,.x-tab-strip-top,.x-tab-strip-wrap{background:#303746!important;color:#e2e8f0!important}.x-tab-strip-active,.x-tab-strip-active .x-tab-right,.x-tab-strip-active .x-tab-left,.x-tab-strip-active .x-tab-strip-inner{background:#39465d!important;color:#a9c4ff!important}.x-btn-mc,.x-btn-tl,.x-btn-tr,.x-btn-tc,.x-btn-ml,.x-btn-mr,.x-btn-bl,.x-btn-br,.x-btn-bc{background-color:#303946!important;background-image:none!important;color:#e2e8f0!important;border-color:#4b5665!important}.x-form-text, input,textarea,select{background:#1d232b!important;color:#e2e8f0!important;border-color:#4b5665!important}.x-grid3-row-over,.x-tree-node-over{background:#354153!important}.x-grid3-row-selected{background:#344967!important}.x-grid3-cell-inner,.x-tree-node-anchor,.x-panel-header-text,.x-tab-strip-text{color:#d7dce5!important}iframe.gwt-RichTextArea{background:#252a32!important}#pnlTelaPrincipal .x-panel-body div[style*=\"border-radius\"],#pnlTelaPrincipal .x-panel-body div[style*=\"box-shadow\"]{background:#344154!important;background-image:none!important;color:#f1f5f9!important;border:1px solid #46566b!important}#pnlTelaPrincipal .x-panel-body div[style*=\"border-radius\"] *,#pnlTelaPrincipal .x-panel-body div[style*=\"box-shadow\"] *{color:#f1f5f9!important}#pnlTelaPrincipal .x-panel-body div[style*=\"border-radius\"] span,#pnlTelaPrincipal .x-panel-body div[style*=\"box-shadow\"] span{color:#f1f5f9!important}" + 'html{color-scheme:dark}';
const THEME_LIGHT = "html,body{background:#e8edf5!important;color:#243247!important}.x-panel,.x-panel-body,.x-window,.x-window-mc,.x-tab-panel,.x-tab-panel-body,.x-grid3,.x-grid3-body,.x-grid3-row,.x-tree,.x-tree-node,.x-toolbar,.x-toolbar-ct,.x-form-field,.x-form-text,.x-menu,.x-menu-list,.x-combo-list,.x-border-layout-ct{background-color:#e8edf5!important;color:#243247!important;border-color:#cbd5e1!important}.x-panel-header,.x-tab-strip,.x-tab-strip-top,.x-tab-strip-wrap{background:#dce5f1!important;color:#243247!important}.x-tab-strip-active,.x-tab-strip-active .x-tab-right,.x-tab-strip-active .x-tab-left,.x-tab-strip-active .x-tab-strip-inner{background:#d5e0f2!important;color:#315cc0!important}.x-btn-mc,.x-btn-tl,.x-btn-tr,.x-btn-tc,.x-btn-ml,.x-btn-mr,.x-btn-bl,.x-btn-br,.x-btn-bc{background-color:#f1f4f8!important;background-image:none!important;color:#334155!important;border-color:#cbd5e1!important}.x-form-text,input,textarea,select{background:#f8fafc!important;color:#243247!important;border-color:#cbd5e1!important}.x-grid3-row-over,.x-tree-node-over{background:#dce8f8!important}.x-grid3-row-selected{background:#d3e4fa!important}.x-grid3-cell-inner,.x-tree-node-anchor,.x-panel-header-text,.x-tab-strip-text{color:#243247!important}#pnlTelaPrincipal .x-panel-body div[style*=\"border-radius\"],#pnlTelaPrincipal .x-panel-body div[style*=\"box-shadow\"]{background:#d8e8f8!important;background-image:none!important;color:#18324f!important;border:1px solid #b8cde3!important}#pnlTelaPrincipal .x-panel-body div[style*=\"border-radius\"] *,#pnlTelaPrincipal .x-panel-body div[style*=\"box-shadow\"] *{color:#18324f!important}" + 'html{color-scheme:light}';

const MODERN_CSS = [
  'body,.x-panel-body,.x-form-field,.x-btn button,.x-tab-strip-text,.x-grid3-cell-inner,.x-menu-item,.x-panel-header-text,.x-toolbar{font-family:"Inter","Segoe UI",Roboto,Arial,sans-serif!important}',
  '::-webkit-scrollbar{width:10px;height:10px}::-webkit-scrollbar-track{background:transparent}',
  '::-webkit-scrollbar-thumb{background:#94a3b8aa;border-radius:8px;border:2px solid transparent;background-clip:content-box}::-webkit-scrollbar-thumb:hover{background:#94a3b8;background-clip:content-box}',
  // abas e botões
  '.x-tab-strip-active .x-tab-strip-inner{box-shadow:inset 0 -3px #4f6df0!important;border-radius:8px 8px 0 0!important}',
  '.x-tab-strip-text{font-weight:600!important}',
  '.x-btn-mc,.x-btn-tl,.x-btn-tr,.x-btn-bl,.x-btn-br{border-radius:8px!important}',
  '.x-btn-over .x-btn-mc{filter:brightness(1.08)}',
  '.x-form-text,.x-form-field{border-radius:8px!important}',
  '.x-form-focus{border-color:#4f6df0!important;box-shadow:0 0 0 3px #4f6df033!important}',
  '.x-item-disabled,.x-btn-disabled{opacity:.6!important}',
  // balões
  '[data-zeus-balao]{border-radius:14px!important;box-shadow:0 1px 3px #00000030!important;line-height:1.45}',
  // botões planos (gradiente antigo removido)
  '[data-zeus-flat]{background-image:none!important;border-radius:8px!important;border:1px solid #64748b66!important}',
  // Enviar (principal) e Finalizar (perigo)
  '[data-zeus-role=send],[data-zeus-role=send] *{background-image:none!important;color:#fff!important;text-shadow:none!important}',
  '[data-zeus-role=send],[data-zeus-role=send] .x-btn-mc,[data-zeus-role=send] button{background-color:#3b5bdb!important;border-color:#3b5bdb!important;border-radius:8px!important}',
  '[data-zeus-role=end],[data-zeus-role=end] *{background-image:none!important;color:#fff!important;text-shadow:none!important}',
  '[data-zeus-role=end],[data-zeus-role=end] .x-btn-mc,[data-zeus-role=end] button{background-color:#d1383d!important;border-color:#d1383d!important;border-radius:8px!important}',
  '[data-zeus-role]:hover{filter:brightness(1.1)}',
  '.msgChatCredentialsSainte,.msgChatCredentialsEntrante,.msgChatCredentialsSainte *,.msgChatCredentialsEntrante *{opacity:.8;letter-spacing:.02em}',
  '.x-panel-header-text{font-weight:700!important;letter-spacing:.01em}',
  '.x-grid3-row{transition:background-color .12s}',
  '::-webkit-scrollbar{width:8px;height:8px}'
].join('\n');
const EXTRA_CSS = ".hbtns{display:flex;gap:6px;align-items:center}.hbtn{border:0;background:#ffffff22;color:#fff;width:30px;height:30px;border-radius:9px;cursor:pointer;font-size:15px}.hbtn:hover{background:#ffffff40}.hbtn.on{background:#ffffff55;box-shadow:inset 0 0 0 2px #fff9}.sec{margin:14px 2px 4px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#718096;font-weight:700}.sec:first-child{margin-top:2px}.setting.col{flex-direction:column;align-items:stretch;gap:10px}.swrow{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.sw{width:28px;height:28px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #94a3b8;cursor:pointer;padding:0}.sw.on{box-shadow:0 0 0 3px #243247}.swpick{position:relative;width:28px;height:28px;border-radius:50%;border:2px dashed #94a3b8;display:grid;place-items:center;cursor:pointer;color:#718096;font-weight:700;overflow:hidden}.swpick input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%}.keyb{font:600 10px Segoe UI,Arial,sans-serif;background:#e3ebf7;color:#315cc0;border-radius:6px;padding:1px 5px;margin-left:4px;vertical-align:1px}.maisusadas{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:2px 2px 8px}.maisusadas small{color:#718096;font-weight:600;margin-right:2px}[data-theme=dark] .sec{color:#9baac0}[data-theme=dark] .keyb{background:#2f3b52;color:#a9c4ff}[data-theme=dark] .sw.on{box-shadow:0 0 0 3px #e2e8f0}";
// Tamanho da letra das mensagens: Normal, Grande, Maior. No modo leitura parte de 16px.
const MSG_SEL = '.msgChatAgentMainBox,.msgChatInterlocutorMainBox,[data-zeus-balao]';
const tamanhoLetra = () => cfg.leitura ? [16, 18, 20][cfg.fonte] || 16 : [0, 15, 17][cfg.fonte] || 0;
const fonteCSS = () => {
  const px = tamanhoLetra();
  if (!px) return '';
  return MSG_SEL.split(',').map(x => x + ',' + x + ' *').join(',') + '{font-size:' + px + 'px!important;line-height:' + (cfg.leitura ? 1.7 : 1.5) + '!important}' +
    '.msgChatCredentialsSainte,.msgChatCredentialsEntrante,.msgChatCredentialsSainte *,.msgChatCredentialsEntrante *{font-size:' + Math.max(11, px - 4) + 'px!important}' +
    '.x-grid3-cell-inner{font-size:' + (px - 1) + 'px!important}';
};
const COR_PADRAO = '#315cc0';
const PRESETS = ['#315cc0', '#0f766e', '#7c3aed', '#be185d', '#c2410c', '#15803d', '#0e7490', '#475569'];
const corValida = () => /^#[0-9a-f]{6}$/i.test(cfg.cor || '') ? cfg.cor.toLowerCase() : COR_PADRAO;
function mistura(hex, f) { // f < 0 escurece, f > 0 clareia
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}
// Modo leitura: tons de papel (sépia) em toda a aba do Interact, letra maior e balões com mais respiro.
// Não depende das classes do chat: os balões são achados pela forma (data-zeus-balao) e também pelas classes conhecidas.
const SEPIA = { fundo: '#f4ecd8', painel: '#efe4c8', aba: '#e6d6b3', campo: '#fbf6ea', borda: '#d6c6a2', texto: '#3d3122', balao: '#fbf5e6', balaoBorda: '#dcc89e', hover: '#ecdcb8', sel: '#e3cd9c' };
const THEME_SEPIA = THEME_LIGHT
  .split('#e8edf5').join(SEPIA.fundo).split('#dce5f1').join(SEPIA.painel).split('#d5e0f2').join(SEPIA.aba)
  .split('#f1f4f8').join(SEPIA.campo).split('#f8fafc').join(SEPIA.campo).split('#cbd5e1').join(SEPIA.borda)
  .split('#243247').join(SEPIA.texto).split('#18324f').join(SEPIA.texto).split('#dce8f8').join(SEPIA.hover)
  .split('#d3e4fa').join(SEPIA.sel).split('#d8e8f8').join(SEPIA.balao).split('#b8cde3').join(SEPIA.balaoBorda)
  .split('#334155').join(SEPIA.texto);
const BALOES = '[data-zeus-balao],.msgChatAgentMainBox,.msgChatInterlocutorMainBox';
const LEITURA_CSS = () => [
  'html,body{background:' + SEPIA.fundo + '!important;color:' + SEPIA.texto + '!important}',
  BALOES.split(',').map(s => s + ',' + s + ' *').join(',') + '{letter-spacing:.01em!important}',
  BALOES + '{background:' + SEPIA.balao + '!important;background-image:none!important;border:1px solid ' + SEPIA.balaoBorda + '!important;border-radius:12px!important;box-shadow:0 1px 2px #5b452033!important}',
  // espaçamento extra só nas classes de mensagem conhecidas (em outras caixas arredondadas poderia desalinhar o layout)
  '.msgChatAgentMainBox,.msgChatInterlocutorMainBox{padding:8px 14px!important;margin-top:6px!important;margin-bottom:6px!important}',
  BALOES.split(',').map(s => s + ' *').join(',') + '{color:' + SEPIA.texto + '!important;background:transparent!important}',
  '.msgChatInterlocutorMainBox{border-left:5px solid ' + corValida() + '!important}.msgChatAgentMainBox{border-right:5px solid #8a6d3b!important}',
  '.msgChatCredentialsSainte,.msgChatCredentialsEntrante,.msgChatCredentialsSainte *,.msgChatCredentialsEntrante *{font-size:12px!important;opacity:.75;letter-spacing:.03em}',
  'html{color-scheme:light}'
].join('\n');
// 1.18: cliente com faixa na cor de destaque, atendente com faixa neutra (fora do modo leitura, que tem as suas)
const BALOES_CSS = ':is(#pnlTelaPrincipal .x-panel-body,body) div.msgChatInterlocutorMainBox{border-left:4px solid #4f6df0!important;border-radius:14px!important;box-shadow:0 1px 3px #00000026!important}' +
  ':is(#pnlTelaPrincipal .x-panel-body,body) div.msgChatAgentMainBox{border-right:4px solid #94a3b8!important;border-radius:14px!important;box-shadow:0 1px 3px #00000026!important}';
const themeCSS = () => {
  let css = (cfg.leitura ? THEME_SEPIA : theme === 'dark' ? THEME_DARK : THEME_LIGHT) + MODERN_CSS;
  if (!cfg.leitura) css += '\n' + BALOES_CSS;
  if (cfg.leitura) css += LEITURA_CSS();
  css += fonteCSS(); // por último, para valer também no modo leitura
  if (cfg.cor && cfg.corInteract) css = css.split('#4f6df0').join(corValida()).split('#3b5bdb').join(corValida()).split('#315cc0').join(corValida());
  return css;
};
function aplicarCor() {
  if (!host || !root) return;
  const c = corValida();
  const css = (PANEL_CSS + '\n' + WIKI_CSS + '\n' + LAYOUT_CSS + '\n' + EXTRA_CSS + '\n' + MACROS_CSS + '\n' + ASSIST_CSS + '\n' + REFINAR_CSS + '\n' + CHAMADO_CSS + '\n' + POLISH_CSS)
    .split('#315cc0').join(c).split('#3976e8').join(mistura(c, .22)).split('#1e3a8a').join(mistura(c, -.45)).split('#172d62').join(mistura(c, -.5));
  if (estiloEl && estiloEl.textContent !== css) estiloEl.textContent = css;
}
function alternarLeitura() {
  cfg.leitura = !cfg.leitura; salvarCfg(); applyPageTheme();
  if (panel) { const b = panel.querySelector('#leit'); if (b) b.classList.toggle('on', cfg.leitura); }
  if (tab === 'settings' && opened) renderSettings();
  notice(cfg.leitura ? 'Modo leitura ligado (Alt+L desliga).' : 'Modo leitura desligado.', 'success');
}

function applyPageTheme() {
  if (!pageThemeStyle) {
    pageThemeStyle = document.getElementById('zeus-page-theme');
    if (!pageThemeStyle) {
      pageThemeStyle = document.createElement('style');
      pageThemeStyle.id = 'zeus-page-theme';
      (document.head || document.documentElement).append(pageThemeStyle);
    }
  }
  const css = themeCSS();
  if (pageThemeStyle.textContent !== css) pageThemeStyle.textContent = css;
  if (panel && panel.dataset.theme !== theme) panel.dataset.theme = theme;
  aplicarCor();

  // Frames do mesmo domínio (chat, editor GWT etc.) recebem o mesmo tema.
  for (const w of frames()) {
    if (ehTopo(w)) continue;
    try {
      const d = w.document;
      if (!d.documentElement) continue;
      let s = d.getElementById('zeus-frame-theme');
      if (!s) { s = d.createElement('style'); s.id = 'zeus-frame-theme'; (d.head || d.documentElement).append(s); }
      if (s.textContent !== css) s.textContent = css;
      if (d.body) {
        const bg = cfg.leitura ? SEPIA.fundo : theme === 'dark' ? '#252a32' : '#e8edf5', fg = cfg.leitura ? SEPIA.texto : theme === 'dark' ? '#d7dce5' : '#243247';
        if (d.body.style.background !== bg) d.body.style.background = bg;
        if (d.body.style.color !== fg) d.body.style.color = fg;
      }
    } catch (_) {}
  }
  const chaveTema = theme + (cfg.leitura ? '+leitura' : '');
  if (applyPageTheme.ultimo !== chaveTema) {
    applyPageTheme.ultimo = chaveTema;
    resetarContraste();
  }
}

/* ================================================================
   GARANTIA DE CONTRASTE
   Não depende das classes do ExtJS: calcula o contraste real entre o texto e o fundo
   de cada elemento (em todos os frames) e corrige o que ficar abaixo de 4,5:1.
   Nos balões de mensagem, no tema escuro, escurece fundos claros mantendo o matiz
   (assim atendente e cliente continuam distinguíveis).
   O documento do editor de mensagens nunca é tocado, para não alterar o que é enviado.
================================================================ */
const IGNORAR = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'OPTION', 'HEAD']);
const SEM_FUNDO = new Set(['IMG', 'VIDEO', 'CANVAS', 'SVG', 'IFRAME', 'HTML', 'OBJECT', 'EMBED']);
const ATTRS = '[data-zeus-ct],[data-zeus-bg],[data-zeus-balao],[data-zeus-flat],[data-zeus-role],[data-zeus-img]';
let estiloEl = null;
let vistosFundo = new WeakSet(), vistosTexto = new WeakSet(), vistosBotao = new WeakSet();

function luminancia([r, g, b]) {
  const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const razao = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
function lerCor(css) {
  const m = css && css.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(/[,\s/]+/).filter(Boolean).map(parseFloat);
  return { rgb: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 };
}
function rgbParaHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslParaRgb(h, s, l) {
  if (!s) { const v = Math.round(l * 255); return [v, v, v]; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const t = x => { x = (x + 1) % 1; return x < 1 / 6 ? p + (q - p) * 6 * x : x < 1 / 2 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p; };
  return [Math.round(t(h + 1 / 3) * 255), Math.round(t(h) * 255), Math.round(t(h - 1 / 3) * 255)];
}
function fundoEfetivo(el, win) {
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    const c = lerCor(win.getComputedStyle(e).backgroundColor);
    if (c && c.a > 0.5) return c.rgb;
  }
  return null;
}
const editavel = el => !!(el.isContentEditable || el.closest?.('[contenteditable]:not([contenteditable=false])'));
const interativo = el => el.matches('button,input,select,a') || !!el.closest('button,select,.x-btn');
const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Tema escuro: todo fundo claro e opaco vira escuro. Contêineres ficam bem escuros; balões
// mantêm o matiz (atendente x cliente) e ficam um pouco mais claros que o fundo da tela.
function escurecerFundo(el, cs) {
  if (SEM_FUNDO.has(el.tagName.toUpperCase()) || 'zeusRole' in el.dataset || el.closest('[data-zeus-role]')) return;
  const bg = lerCor(cs.backgroundColor);
  if (!bg || bg.a < 0.9 || luminancia(bg.rgb) < 0.55) return;
  const balao = (parseFloat(cs.borderTopLeftRadius) || 0) >= 6;
  const [h, s, l] = rgbParaHsl(...bg.rgb);
  const novoL = balao ? Math.max(0.16, l * 0.3) : 0.15 + Math.max(0, l - 0.55) * 0.12;
  const [r, g, b] = hslParaRgb(h, Math.min(s, balao ? 0.55 : 0.3), novoL);
  el.dataset.zeusBg = el.style.getPropertyValue('background-color') || '';
  el.style.setProperty('background-color', 'rgb(' + r + ',' + g + ',' + b + ')', 'important');
}

// Balões de mensagem (elementos arredondados, com fundo e texto) ganham cantos maiores e sombra suave.
function marcarBalao(el, cs) {
  if ('zeusBalao' in el.dataset || SEM_FUNDO.has(el.tagName.toUpperCase()) || interativo(el)) return;
  if (el.closest('.x-tab-strip,.x-toolbar,.x-menu,.x-panel-header,.x-window-header,.x-combo-list')) return;
  if ((parseFloat(cs.borderTopLeftRadius) || 0) < 6) return;
  const bg = lerCor(cs.backgroundColor);
  if (!bg || bg.a < 0.9 || !el.textContent.trim()) return;
  const r = el.getBoundingClientRect();
  if (r.width < 40 || r.height < 20) return;
  el.dataset.zeusBalao = '';
}

// Botões: "Enviar" vira o botão principal, "Finalizar" o de perigo; botões com gradiente antigo ficam planos.
function modernizarBotoes(win) {
  win.document.querySelectorAll('button,input[type=button],input[type=submit]').forEach(b => {
    if (vistosBotao.has(b) || editavel(b)) return;
    vistosBotao.add(b);
    const rotulo = semAcento(b.tagName === 'INPUT' ? b.value : b.textContent);
    const papel = rotulo === 'enviar' ? 'send' : rotulo === 'finalizar' ? 'end' : null;
    const caixa = b.closest('.x-btn');
    if (papel) (caixa || b).dataset.zeusRole = papel;
    if (!caixa) {
      const img = win.getComputedStyle(b).backgroundImage || '';
      if (img.includes('gradient') && !img.includes('url(')) b.dataset.zeusFlat = '';
    }
  });
}

function ajustarTexto(el, win) {
  const cs = win.getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return;
  const fg = lerCor(cs.color), bg = fundoEfetivo(el, win);
  if (!fg || !bg) return;
  const lb = luminancia(bg);
  if (razao(luminancia(fg.rgb), lb) >= 4.5) return;
  const usarClaro = razao(luminancia([241, 245, 249]), lb) >= razao(luminancia([15, 23, 42]), lb);
  el.dataset.zeusCt = '1';
  el.style.setProperty('color', usarClaro ? '#f1f5f9' : '#0f172a', 'important');
}


// Campos com valor (input/select) não têm nó de texto: o invólucro claro ao redor deles escapava do tema escuro
// (ex.: caixa "Operando/Pausas" no topo). Aqui os invólucros também são escurecidos e o texto do campo é verificado.
const CAMPOS = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]):not([type=hidden]),select,[role=combobox]';
const cacheImg = new Map(); // url -> 'claro' | 'escuro' | 'pendente'
// Mede se uma imagem de fundo é "clara e opaca" (um painel branco). Ícones transparentes ficam de fora.
function classificarImagem(url) {
  const v = cacheImg.get(url);
  if (v) return v;
  cacheImg.set(url, 'pendente');
  try {
    const im = new Image();
    im.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 16;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(im, 0, 0, 16, 16);
        const px = x.getImageData(0, 0, 16, 16).data;
        let opacos = 0, soma = 0;
        for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) { opacos++; soma += luminancia([px[i], px[i + 1], px[i + 2]]); }
        cacheImg.set(url, opacos / 256 > 0.8 && soma / Math.max(1, opacos) > 0.55 ? 'claro' : 'escuro');
      } catch (_) { cacheImg.set(url, 'claro'); } // imagem de outra origem: não dá para medir, prioriza legibilidade
    };
    im.onerror = () => cacheImg.set(url, 'escuro');
    im.src = url;
  } catch (_) { cacheImg.set(url, 'claro'); }
  return 'pendente';
}

function gradienteClaro(img) {
  const cores = [...img.matchAll(/rgba?\(([^)]+)\)/g)].map(m => m[1].split(',').slice(0, 3).map(Number)).filter(c => c.length === 3 && c.every(n => !isNaN(n)));
  if (!cores.length) return false;
  return cores.reduce((s, c) => s + luminancia(c), 0) / cores.length > 0.55;
}

// Retorna 'pendente' enquanto a imagem ainda está sendo medida (o chamador tenta de novo no próximo ciclo).
function limparImagemClara(el, cs, bg) {
  // bg = cor de fundo ORIGINAL (lida antes de escurecer), senão a decisão olharia a cor já alterada
  if (SEM_FUNDO.has(el.tagName.toUpperCase()) || 'zeusRole' in el.dataset || 'zeusImg' in el.dataset || el.closest('[data-zeus-role]')) return;
  const img = cs.backgroundImage || '';
  if (!img || img === 'none') return;
  const r = el.getBoundingClientRect();
  if (r.height > 60 || r.width > 520 || r.height < 12 || r.width < 24) return; // só controles; ícones e painéis grandes ficam
  if (bg && bg.a >= 0.9 && luminancia(bg.rgb) < 0.4) return;
  let claro;
  if (img.includes('url(')) {
    const u = /url\((['"]?)(.*?)\1\)/.exec(img);
    if (!u) return;
    let abs;
    try { abs = new URL(u[2], el.ownerDocument.baseURI).href; } catch (_) { return; }
    const v = classificarImagem(abs);
    if (v === 'pendente') return 'pendente';
    claro = v === 'claro';
  } else claro = gradienteClaro(img);
  if (!claro) return;
  el.dataset.zeusImg = el.style.getPropertyValue('background-image') || '';
  el.style.setProperty('background-image', 'none', 'important');
  if (!bg || bg.a < 0.9) {
    el.dataset.zeusBg = el.style.getPropertyValue('background-color') || '';
    el.style.setProperty('background-color', '#2a313c', 'important');
  }
}
function processarCampos(win) {
  const d = win.document;
  d.querySelectorAll(CAMPOS).forEach(campo => {
    if (editavel(campo)) return;
    let a = campo;
    for (let i = 0; a && a !== d.body && i < 4; i++, a = a.parentElement) {
      if (vistosFundo.has(a)) continue;
      vistosFundo.add(a);
      const cs = win.getComputedStyle(a);
      if (theme === 'dark' && !cfg.leitura) {
        const bgOrig = 'zeusBg' in a.dataset ? { rgb: [255, 255, 255], a: 1 } : lerCor(cs.backgroundColor);
        escurecerFundo(a, cs);
        if (limparImagemClara(a, cs, bgOrig) === 'pendente') vistosFundo.delete(a);
      }
    }
    if (!vistosTexto.has(campo)) {
      const cs = win.getComputedStyle(campo);
      if (cs.display !== 'none' && cs.visibility !== 'hidden') { vistosTexto.add(campo); ajustarTexto(campo, win); }
    }
  });
}

function garantirContrasteNoDoc(win) {
  let d;
  try { d = win.document; } catch (_) { return; }
  if (!d.body || d.designMode === 'on' || d.body.isContentEditable) return;
  modernizarBotoes(win);
  processarCampos(win);
  const walker = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const n = walker.currentNode, el = n.parentElement;
    if (!el || !n.nodeValue.trim() || IGNORAR.has(el.tagName) || vistosTexto.has(el) || editavel(el)) continue;
    let a = el, pendente = false;
    for (let i = 0; a && a !== d.body && i < 8; i++, a = a.parentElement) {
      if (vistosFundo.has(a)) continue;
      vistosFundo.add(a);
      const cs = win.getComputedStyle(a);
      marcarBalao(a, cs);
      if (theme === 'dark' && !cfg.leitura) {
        const bgOrig = 'zeusBg' in a.dataset ? { rgb: [255, 255, 255], a: 1 } : lerCor(cs.backgroundColor);
        escurecerFundo(a, cs);
        if (limparImagemClara(a, cs, bgOrig) === 'pendente') { vistosFundo.delete(a); pendente = true; }
      }
    }
    if (pendente) continue; // a imagem de fundo ainda está sendo medida: revisita no próximo ciclo
    vistosTexto.add(el);
    if (!el.closest('[data-zeus-role]')) ajustarTexto(el, win);
  }
}

function aplicarContraste() {
  if (document.hidden) return;
  for (const w of frames()) garantirContrasteNoDoc(w);
}

function resetarContraste() {
  vistosFundo = new WeakSet();
  vistosTexto = new WeakSet();
  vistosBotao = new WeakSet();
  for (const w of frames()) {
    try {
      w.document.querySelectorAll(ATTRS).forEach(el => {
        if ('zeusCt' in el.dataset) { el.style.removeProperty('color'); delete el.dataset.zeusCt; }
        if ('zeusBg' in el.dataset) {
          const antigo = el.dataset.zeusBg;
          if (antigo) el.style.setProperty('background-color', antigo); else el.style.removeProperty('background-color');
          delete el.dataset.zeusBg;
        }
        if ('zeusImg' in el.dataset) {
          const antigoImg = el.dataset.zeusImg;
          if (antigoImg) el.style.setProperty('background-image', antigoImg); else el.style.removeProperty('background-image');
          delete el.dataset.zeusImg;
        }
        delete el.dataset.zeusBalao; delete el.dataset.zeusFlat; delete el.dataset.zeusRole;
      });
    } catch (_) {}
  }
}

/* ================================================================
   RECURSOS 1.9.6
   Tudo local: nada sai do navegador. Nenhum deles envia mensagem nem muda o envio/encerramento do Interact.
================================================================ */

/* ---------- Atalho "/" para buscar macros no editor ---------- */
let pal = null;
function fecharPaleta(foco) {
  if (!pal) return;
  pal.back.remove(); pal.box.remove(); pal = null;
  if (foco) { const ed = acharEditor(); if (ed) { try { ed.w.focus(); ed.b.focus(); } catch (_) {} } }
}
function abrirPaleta() {
  if (pal) return;
  const back = document.createElement('div'); back.className = 'palback';
  const box = document.createElement('section'); box.className = 'pal';
  box.innerHTML = '<input class="palin" placeholder="Buscar macro…  ↑ ↓ Enter · Esc" autocomplete="off"><div class="pallist"></div>';
  root.append(back, box);
  const input = box.querySelector('.palin'), lista = box.querySelector('.pallist');
  pal = { back, box, sel: 0, itens: [] };
  const escolher = m => { fecharPaleta(false); usarMacro(m); };
  const desenhar = () => {
    const q = norm(input.value).trim();
    const todos = [...(macros || [])].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.usos || 0) - (a.usos || 0) || String(a.title).localeCompare(String(b.title), 'pt-BR'));
    pal.itens = (q ? buscarMacros(input.value) : todos).slice(0, 7);
    pal.sel = Math.min(pal.sel, Math.max(0, pal.itens.length - 1));
    lista.innerHTML = pal.itens.length ? '' : '<div class="empty">Nenhuma macro encontrada.</div>';
    pal.itens.forEach((m, i) => {
      const b = document.createElement('button');
      b.className = 'palrow' + (i === pal.sel ? ' sel' : '');
      b.innerHTML = '<b>' + (m.pinned ? '★ ' : '') + esc(m.title) + '</b><small>' + esc(m.cat || 'Geral') + ' · ' + esc(aparar(m.text, 60)) + '</small>';
      b.addEventListener('mousedown', e => { e.preventDefault(); escolher(m); });
      lista.append(b);
    });
  };
  input.addEventListener('input', () => { pal.sel = 0; desenhar(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); pal.sel = Math.min(pal.sel + 1, pal.itens.length - 1); desenhar(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); pal.sel = Math.max(pal.sel - 1, 0); desenhar(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (pal.itens[pal.sel]) escolher(pal.itens[pal.sel]); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); fecharPaleta(true); }
    e.stopPropagation();
  });
  back.addEventListener('pointerdown', () => fecharPaleta(true));
  desenhar();
  input.focus();
}
// "/" no começo da mensagem, no começo de uma linha ou depois de um espaço abre a busca; em qualquer outro lugar a barra é digitada normalmente
function teclaBarra(e) {
  if (pal || e.isComposing) return;
  const alvo = e.currentTarget;
  const d = alvo && alvo.document ? alvo.document : alvo;
  const ed = acharEditor();
  if (!ed || ed.d !== d) return;
  const dig = e.altKey && e.shiftKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code) ? Number(e.code.slice(5)) : 0;
  const altBarra = e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === '/' || e.code === 'Slash');
  const barra = cfg.barra && e.key === '/' && !e.ctrlKey && !e.altKey && !e.metaKey;
  if (!dig && !altBarra && !barra) return;
  const s = d.getSelection();
  if (!s || !s.rangeCount) return;
  const r = s.getRangeAt(0);
  if (!ed.b.contains(r.startContainer)) return;
  if (dig) { // Alt+Shift+1..9 insere a macro favorita de mesmo número
    const m = favoritas()[dig - 1];
    if (!m) return;
    e.preventDefault(); e.stopPropagation();
    trechos.set(d, r.cloneRange());
    usarMacro(m);
    return;
  }
  if (barra) { // "/" só abre a busca no começo da mensagem, de uma linha ou depois de um espaço
    if (!s.isCollapsed) return;
    const rr = d.createRange(); rr.setStart(ed.b, 0); rr.setEnd(r.startContainer, r.startOffset);
    const tb = rr.toString();
    let ok = !tb || /\s$/.test(tb);
    if (!ok) { const fr = rr.cloneContents(); let u = fr.lastChild; while (u && u.lastChild) u = u.lastChild; ok = !!u && u.nodeName === 'BR'; }
    if (!ok) return;
  }
  e.preventDefault(); e.stopPropagation();
  trechos.set(d, r.cloneRange());
  abrirPaleta();
}

/* ---------- Ocultar a lista de Chamadas (coluna da esquerda) ----------
   A lista (título "Chamadas") e o chat ficam em dois "galhos" diferentes da página. A extensão acha o maior bloco que tem
   a lista sem ter o chat, e o maior bloco que tem o chat sem ter a lista (e sem a coluna da direita).
   Esconde o primeiro e puxa/alarga o segundo. Funciona com blocos de posição fixa ou em fluxo.
   Para voltar, desfaz as mudanças e pede ao Interact para recalcular a tela. Nada no envio ou nos chats é alterado. */
let chamadasOcultas = read(K.chamadas, false) === true;
let regiaoCham = null, buscaChamEm = 0, ajusteCham = null, btnCham = null, abaCham = null, ativosCham = null;
const SEL_CHAT = '.msgChatInterlocutorMainBox, .msgChatAgentMainBox, .msgChatCredentialsEntrante, iframe.gwt-RichTextArea';
const temChat = el => !!(el.querySelector(SEL_CHAT) || [...el.querySelectorAll('iframe')].some(f => { try { const cd = f.contentDocument; return !!cd && (cd.designMode === 'on' || !!cd.querySelector(SEL_CHAT)); } catch (_) { return false; } }));
// elemento do chat dentro do documento d (o próprio balão/editor, ou o iframe que o contém)
function ancoraChat(d) {
  const el = [...d.querySelectorAll(SEL_CHAT)].find(x => x.getClientRects().length);
  if (el) return el;
  return [...d.querySelectorAll('iframe')].find(f => { try { const cd = f.contentDocument; return f.getClientRects().length && !!cd && (cd.designMode === 'on' || !!cd.querySelector(SEL_CHAT)); } catch (_) { return false; } }) || null;
}
function acharTexto(d, testes) {
  const walker = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) { const t = walker.currentNode.nodeValue.trim(); if (testes.includes(t) && walker.currentNode.parentElement.getClientRects().length) return walker.currentNode.parentElement; }
  return null;
}
// sobe a partir de "de" enquanto o pai não contém "evitar" (e passa no filtro)
function maiorSem(de, evitar, filtro) {
  let a = de;
  while (a.parentElement && a.parentElement !== a.ownerDocument.body && !a.parentElement.contains(evitar) && (!filtro || filtro(a.parentElement))) a = a.parentElement;
  return a;
}
// há um chat aberto e visível dentro do bloco?
const chatVisivel = el => !!el && el.isConnected && el.getClientRects().length > 0 && ([...el.querySelectorAll(SEL_CHAT)].some(x => x.getClientRects().length) ||
  [...el.querySelectorAll('iframe')].some(f => { try { const cd = f.contentDocument; return f.getClientRects().length && !!cd && (cd.designMode === 'on' || !!cd.querySelector(SEL_CHAT)); } catch (_) { return false; } }));
function acharRegiaoChamadas() {
  // a lista pode estar escondida por nós; o que precisa continuar valendo é o chat aberto ao lado
  if (regiaoCham && regiaoCham.oeste.isConnected && chatVisivel(regiaoCham.centro)) return regiaoCham;
  regiaoCham = null;
  if (Date.now() - buscaChamEm < (chamadasOcultas ? 1200 : 3000)) return null;
  buscaChamEm = Date.now();
  for (const w of frames()) {
    let d;
    try { d = w.document; if (!d.body || d.designMode === 'on') continue; } catch (_) { continue; }
    const titulo = acharTexto(d, ['Chamadas']);
    if (!titulo) continue;
    const ancora = ancoraChat(d);
    if (!ancora || titulo.contains(ancora)) continue;
    const oeste = maiorSem(titulo, ancora, p => p.getBoundingClientRect().width < w.innerWidth * 0.45);
    const ro = oeste.getBoundingClientRect();
    if (ro.width < 60 || ro.height < w.innerHeight * 0.3) continue;
    // bloco do chat: o maior que não contém a lista e não invade a coluna da direita
    const dir = acharColunaDireita(true);
    const limiteDir = dir && dir.w === w ? dir.el.getBoundingClientRect().left + 4 : w.innerWidth + 1;
    const centro = maiorSem(ancora, oeste, p => { const r = p.getBoundingClientRect(); return r.right <= limiteDir && r.left >= ro.right - 12; });
    const rc = centro.getBoundingClientRect();
    if (rc.width < 150 || rc.left < ro.right - 12) continue;
    regiaoCham = { w, oeste, centro };
    return regiaoCham;
  }
  return null;
}
function rectNoTopo(el) {
  const r = el.getBoundingClientRect();
  let x = r.left, y = r.top, w = el.ownerDocument.defaultView;
  while (w && w !== window && w.frameElement) { const f = w.frameElement.getBoundingClientRect(); x += f.left; y += f.top; w = w.parent; }
  return { x, y, w: r.width, h: r.height };
}
// Só estrutura da tela (classes, posições e tamanhos), sem texto da conversa.
function diagChamadas() {
  const out = ['Interact Releases · diagnóstico da lista de Chamadas'];
  for (const w of frames()) {
    let d; try { d = w.document; if (!d.body || d.designMode === 'on') continue; } catch (_) { continue; }
    const t = acharTexto(d, ['Chamadas']), a = ancoraChat(d);
    out.push('frame ' + (ehTopo(w) ? 'topo' : 'interno') + ' ' + w.innerWidth + 'x' + w.innerHeight + ' título=' + !!t + ' chat=' + (a ? a.tagName.toLowerCase() + '.' + [...a.classList].join('.') : 'não'));
    if (!t) continue;
    let n = 0;
    for (let e = t; e && e !== d.body && n < 16; e = e.parentElement, n++) {
      const r = e.getBoundingClientRect(), cs = w.getComputedStyle(e);
      out.push('  ' + e.tagName.toLowerCase() + '.' + [...e.classList].slice(0, 3).join('.') + ' pos=' + cs.position + ' disp=' + cs.display + ' x=' + Math.round(r.left) + ' w=' + Math.round(r.width) + ' h=' + Math.round(r.height) + (a && e.contains(a) ? ' TEM-CHAT' : ''));
    }
  }
  return out.join('\n');
}
const contarAtivos = el => ((el.textContent || '').match(/(?<!\d)\d{2}:\d{2}:\d{2}(?!\d)/g) || []).length; // cronômetro = chat em andamento

function desfazerAjuste() {
  if (!ajusteCham) return;
  for (let i = ajusteCham.mexidos.length - 1; i >= 0; i--) {
    const [el, prop, orig, nosso] = ajusteCham.mexidos[i];
    if (el.style[prop] === nosso) el.style[prop] = orig; // se o Interact já recalculou, não mexe
  }
  ajusteCham = null;
}
function ocultarChamadas(R) {
  desfazerAjuste();
  const { w, oeste, centro } = R;
  if (!oeste.isConnected || !centro.isConnected || oeste.contains(centro) || centro.contains(oeste)) return false;
  const ro = oeste.getBoundingClientRect(), rc = centro.getBoundingClientRect();
  const FAIXA = 26; // espaço na esquerda para a aba "▶ Chamadas" não cobrir a conversa
  const delta = rc.left - ro.left - FAIXA;
  if (delta <= 0) return false;
  // divisórias entre a lista e o chat (finas e altas)
  const meioY = rc.top + rc.height / 2, divs = new Set();
  for (let x = ro.right; x < rc.left; x += 2) {
    for (const el of w.document.elementsFromPoint(x, meioY)) {
      const r = el.getBoundingClientRect();
      if (r.width <= 16 && r.height > rc.height * 0.5 && !el.contains(centro) && !el.contains(oeste) && !centro.contains(el)) divs.add(el);
    }
  }
  const largos = [...centro.querySelectorAll('[style*="width"]')].filter(el => /px$/.test(el.style.width) && el.offsetWidth >= rc.width - 40);
  const topo = rectNoTopo(oeste);
  const mexidos = [];
  const por = (el, prop, v) => { mexidos.push([el, prop, el.style[prop], v]); el.style[prop] = v; };
  por(oeste, 'display', 'none');
  divs.forEach(x => por(x, 'display', 'none'));
  const r1 = centro.getBoundingClientRect(), cs = w.getComputedStyle(centro);
  const falta = r1.left - (ro.left + FAIXA); // quanto ainda falta puxar (em layout de fluxo o chat já anda sozinho)
  if (falta > 1) {
    if (cs.position === 'absolute' || cs.position === 'fixed') por(centro, 'left', (parseFloat(cs.left) || 0) - falta + 'px');
    else { if (cs.position === 'static') por(centro, 'position', 'relative'); por(centro, 'left', (parseFloat(cs.left) || 0) - falta + 'px'); }
  }
  if (r1.width < rc.width + delta - 4) por(centro, 'width', (rc.width + delta) + 'px');
  largos.forEach(el => por(el, 'width', (parseFloat(el.style.width) + delta) + 'px'));
  ajusteCham = { mexidos, centro, oeste, larg: centro.style.width, topo };
  return true;
}
// Botão do próprio Interact que mostra o chat (o balãozinho "(1)" ao lado do telefone, no topo da lista).
function botaoChatDoInteract(oeste) {
  const cands = [...(oeste || document).querySelectorAll('*')].filter(el => el.children.length <= 3 && /^\(\d+\)$/.test((el.textContent || '').trim()) && el.getClientRects().length);
  const porIcone = cands.find(el => /chat|balao|bal[aã]o|message|msg/i.test((el.innerHTML || '') + ' ' + (el.className || '') + ' ' + (el.title || '')));
  const alvo = porIcone || cands[1] || null; // telefone vem primeiro, chat depois
  return alvo ? (alvo.closest('button,a,[role=button],table.x-btn,.x-btn') || alvo) : null;
}
const clicar = el => { const w = el.ownerDocument.defaultView; ['mouseover', 'mousedown', 'mouseup', 'click'].forEach(t => el.dispatchEvent(new w.MouseEvent(t, { bubbles: true, cancelable: true, view: w }))); };
function mostrarChamadas(R, socorro) {
  // devolve exatamente o que estava antes (sem pedir para o Interact recalcular, que às vezes escondia o chat)
  const a = ajusteCham;
  if (a) for (let i = a.mexidos.length - 1; i >= 0; i--) { const [el, prop, orig] = a.mexidos[i]; try { el.style[prop] = orig; } catch (_) {} }
  ajusteCham = null;
  if (!a || !socorro) return; // o socorro só vale quando você mesmo pediu a lista de volta (não quando o chat fechou)
  const w = (R && R.w) || a.centro.ownerDocument.defaultView;
  // se mesmo assim o chat sumir, recalcula a tela e, em último caso, aperta o botão do chat do Interact
  setTimeout(() => {
    if (chatVisivel(a.centro) || !a.oeste.isConnected) return;
    try { w.dispatchEvent(new Event('resize')); } catch (_) {}
    setTimeout(() => {
      if (chatVisivel(a.centro)) return;
      if (Date.now() - (mostrarChamadas.socorroEm || 0) < 4000) return; // um clique só (o botão do Interact alterna)
      const b = botaoChatDoInteract(a.oeste);
      if (b) { mostrarChamadas.socorroEm = Date.now(); clicar(b); notice('Trouxe o chat de volta.', 'info'); }
    }, 400);
  }, 250);
}
function alternarChamadas() {
  chamadasOcultas = !chamadasOcultas;
  write(K.chamadas, chamadasOcultas);
  buscaChamEm = 0;
  const R = acharRegiaoChamadas() || regiaoCham;
  if (chamadasOcultas) {
    if (!R) {
      // sem conversa aberta não há o que alargar: guarda a escolha e esconde quando abrir um chat
      notice('Combinado: a lista some quando você abrir um atendimento (Alt+C desfaz).', 'info');
    } else if (!ocultarChamadas(R)) {
      chamadasOcultas = false; write(K.chamadas, false);
      copiar(diagChamadas(), 'Não consegui separar a lista do chat, então não escondi nada. Copiei um diagnóstico (sem conversa): cole para o desenvolvedor.');
    } else notice('Lista de Chamadas oculta (Alt+C mostra de novo).', 'success');
  } else mostrarChamadas(R, true);
  ativosCham = null;
  aplicarChamadas();
  if (tab === 'settings' && opened) renderSettings();
}
function aplicarChamadas() {
  if (!root) return;
  if (!btnCham) {
    btnCham = document.createElement('button'); btnCham.className = 'cham-btn'; btnCham.title = 'Ocultar a lista de Chamadas (Alt+C)'; btnCham.textContent = '‹';
    abaCham = document.createElement('button'); abaCham.className = 'cham-aba'; abaCham.title = 'Mostrar a lista de Chamadas (Alt+C)';
    btnCham.addEventListener('click', alternarChamadas); abaCham.addEventListener('click', alternarChamadas);
    root.append(btnCham, abaCham);
  }
  const R = emAtendimento() ? acharRegiaoChamadas() : null;
  if (!R) {
    // sem chat aberto (atendimento encerrado): a lista volta a aparecer; quando abrir outro chat, ela some de novo
    if (ajusteCham) mostrarChamadas(regiaoCham);
    btnCham.hidden = true; abaCham.hidden = true;
    return;
  }
  if (chamadasOcultas) {
    // o Interact pode recalcular a tela (ex.: janela redimensionada) e desfazer o ajuste: refaz
    const a = ajusteCham;
    if (!a) { aplicarChamadas.mudouEm = 0; ocultarChamadas(R); } // chat acabou de abrir: esconde já
    else if (!a.centro.isConnected || a.oeste.style.display !== 'none' || (a.larg && a.centro.style.width !== a.larg)) {
      if (!aplicarChamadas.mudouEm) aplicarChamadas.mudouEm = Date.now();
      else if (Date.now() - aplicarChamadas.mudouEm > 600) { aplicarChamadas.mudouEm = 0; ocultarChamadas(R); } // o Interact terminou de redesenhar
    } else aplicarChamadas.mudouEm = 0;
    btnCham.hidden = true; abaCham.hidden = false;
    const n = contarAtivos(R.oeste);
    if (ativosCham !== null && n > ativosCham) { bip(2); notice('Chegou uma chamada nova na lista.', 'warn'); abaCham.classList.add('nova'); }
    if (n < (ativosCham || 0)) abaCham.classList.remove('nova');
    ativosCham = n;
    abaCham.textContent = '▶ Chamadas' + (n ? ' (' + n + ')' : '');
    const y = ajusteCham ? ajusteCham.topo.y : 80;
    abaCham.style.top = Math.max(40, y + 4) + 'px';
  } else {
    if (ajusteCham) mostrarChamadas(R);
    abaCham.hidden = true; abaCham.classList.remove('nova');
    const r = rectNoTopo(R.oeste);
    if (r.w < 60) { btnCham.hidden = true; return; }
    btnCham.hidden = false;
    // alça no meio da divisória entre a lista e o chat (longe dos botões do Interact)
    btnCham.style.left = Math.round(r.x + r.w - 8) + 'px';
    btnCham.style.top = Math.round(r.y + r.h / 2 - 24) + 'px';
  }
}

/* ---------- Sugestões na própria tela do Interact ----------
   Um cartão na coluna da direita (abaixo de Favoritos/Agentes/Serviços), com as sugestões de resposta,
   os dados do cliente para copiar e o resumo curto. Atualiza sozinho quando a conversa muda. Só insere no editor. */
let regiaoDir = null, buscaDirEm = 0, assist = null, assistChave = '';
function acharColunaDireita(forcar) {
  if (regiaoDir && regiaoDir.el.isConnected) return regiaoDir;
  regiaoDir = null;
  if (!forcar && Date.now() - buscaDirEm < 3000) return null;
  buscaDirEm = Date.now();
  for (const w of frames()) {
    let d;
    try { d = w.document; if (!d.body || d.designMode === 'on') continue; } catch (_) { continue; }
    const t = acharTexto(d, ['Serviços', 'Agentes', 'Favoritos']);
    if (!t) continue;
    const ancora = ancoraChat(d);
    // o maior bloco com essas abas que não contém o chat nem passa da metade da tela
    const el = ancora ? maiorSem(t, ancora, p => p.getBoundingClientRect().width < w.innerWidth * 0.5) : maiorSem(t, d.body, p => p.getBoundingClientRect().width < w.innerWidth * 0.5);
    const r = el.getBoundingClientRect();
    if (r.left + r.width / 2 < w.innerWidth * 0.5 || r.height < w.innerHeight * 0.3) continue;
    regiaoDir = { w, el };
    return regiaoDir;
  }
  return null;
}
// ---------- Botão flutuante fora do caminho ----------
// Em tela cheia o "Finalizar" do Interact fica no canto de baixo, embaixo do botão flutuante: a extensão sobe o botão (e o painel) para cima dele.
let finalizarEl = null, buscaFinEm = 0;
function acharFinalizar() {
  if (finalizarEl && finalizarEl.isConnected && finalizarEl.getClientRects().length) return finalizarEl;
  finalizarEl = null;
  if (Date.now() - buscaFinEm < 3000) return null;
  buscaFinEm = Date.now();
  for (const w of frames()) {
    try {
      const d = w.document; if (!d.body || d.designMode === 'on') continue;
      const el = [...d.querySelectorAll('button,a,td,div,span')].reverse().find(x => x.children.length <= 2 && (x.textContent || '').trim() === 'Finalizar' && x.getClientRects().length);
      if (el) { finalizarEl = el.closest('button,table.x-btn,.x-btn,a') || el; return finalizarEl; }
    } catch (_) {}
  }
  return null;
}
function posicionarLaunch() {
  if (!launch || !panel) return;
  let base = 24;
  const f = acharFinalizar();
  if (f) {
    const r = rectNoTopo(f), lx = innerWidth - 24 - 58; // área do botão na posição padrão
    if (r.w && r.x + r.w > lx - 6 && r.y + r.h > innerHeight - 24 - 58 - 6) base = Math.max(base, Math.round(innerHeight - r.y + 10));
  }
  if (posicionarLaunch.base === base) return;
  posicionarLaunch.base = base;
  launch.style.bottom = base + 'px';
  panel.style.bottom = (base + 70) + 'px';
  panel.style.height = 'min(640px, calc(100vh - ' + (base + 86) + 'px))';
  if (toast) toast.style.bottom = (base + 140) + 'px';
}

function montarAssist() {
  assist = document.createElement('section');
  assist.className = 'assist';
  assist.innerHTML = '<header class="assist-h"><b>💡 Sugestões</b><span class="assist-nome"></span><span class="assist-n"></span><button class="assist-tg" title="Recolher/abrir">▾</button></header><div class="assist-c"></div>';
  assist.querySelector('.assist-h').addEventListener('click', () => {
    cfg.assistenteFechado = !cfg.assistenteFechado; salvarCfg(); assistChave = ''; posicionarAssist(); monitorar();
  });
  root.append(assist);
}
function esconderAssist() { if (assist) { assist.hidden = true; delete assist.dataset.ok; } }
function posicionarAssist() {
  if (!assist) return;
  if (!cfg.assistente || !emAtendimento() || !assist.dataset.ok) { assist.hidden = true; return; }
  const R = acharColunaDireita();
  let r = R ? rectNoTopo(R.el) : null;
  // sem a coluna da direita (ou estreita demais): flutua no canto inferior direito, ao lado do botão flutuante
  if (!r || r.w < 180 || r.h < 260) r = { x: innerWidth - 330, y: 60, w: 312, h: innerHeight - 60 };
  assist.hidden = false;
  const maxAlto = Math.round(Math.min(250, Math.max(140, r.h * 0.34)));
  assist.classList.toggle('fechado', !!cfg.assistenteFechado);
  assist.classList.toggle('escuro', theme === 'dark' && !cfg.leitura);
  assist.querySelector('.assist-tg').textContent = cfg.assistenteFechado ? '▴' : '▾';
  // fica acima da barra de botões da coluna e não fica por baixo do botão flutuante
  let fundo = r.y + r.h - 46;
  const x = r.x + 8, larg = Math.min(300, r.w - 16);
  if (launch) { const lr = launch.getBoundingClientRect(); if (lr.width && lr.left < x + larg && lr.right > x && lr.top < fundo) fundo = lr.top - 8; }
  // altura conforme o conteúdo, presa embaixo; recolhido vira uma pílula pequena à direita
  Object.assign(assist.style, { left: (cfg.assistenteFechado ? 'auto' : Math.round(x) + 'px'), right: (cfg.assistenteFechado ? Math.round(innerWidth - (x + larg)) + 'px' : 'auto'),
    width: cfg.assistenteFechado ? 'auto' : Math.round(larg) + 'px', height: 'auto', maxHeight: maxAlto + 'px', top: 'auto', bottom: Math.round(innerHeight - fundo) + 'px' });
}
function atualizarAssist(conv, A) {
  if (!cfg.assistente) { esconderAssist(); return; }
  if (!assist) montarAssist();
  // só com um chat aberto na tela (na tela de ligação, sem chat, o cartão some)
  const chatAberto = frames().some(w => { try { return !!ancoraChat(w.document); } catch (_) { return false; } });
  if (!A || !conv || !A.msgs.length || !chatAberto) { esconderAssist(); assistChave = ''; return; }
  assist.dataset.ok = '1';
  posicionarAssist();
  if (assist.hidden) return;
  const ult = A.msgs[A.msgs.length - 1];
  const chave = A.msgs.length + '|' + (ult ? ult.hora + norm(ult.texto).slice(0, 40) : '') + '|' + (macros || []).length;
  const nome = A.nomeInformado || A.nomeCliente.nome || '';
  assist.querySelector('.assist-nome').textContent = nome ? '· ' + primeiroNome(nome) : '';
  if (chave === assistChave || cfg.assistenteFechado) return;
  assistChave = chave;
  const sugs = sugerir(conv, A).slice(0, 5);
  assist.querySelector('.assist-n').textContent = sugs.length ? String(sugs.length) : '';
  const tel = A.tel ? formatarTelefone(String(A.tel).replace(/^55(?=\d{10,11}$)/, '')) : '';
  const dados = [['Nome', nome], ['Matrícula', A.matriculas[0]], ['Telefone', tel]].filter(x => x[1]);
  const c = assist.querySelector('.assist-c');
  // uma linha por sugestão (o texto inteiro aparece ao passar o mouse); dados do cliente em ícones pequenos
  c.innerHTML = (sugs.length ? sugs.map((x, k) => '<button class="sug" data-k="' + k + '" title="' + esc(x.texto) + '"><b>' + esc(x.rot.replace(/^Macro · /, '★ ')) + '</b><span>' + esc(linhaUnica(x.texto)) + '</span></button>').join('') : '<div class="assist-vazio">Sem sugestões agora.</div>') +
    '<div class="assist-chips">' + dados.map((x, k) => '<button class="mini" data-c="' + k + '" title="Copiar ' + esc(x[0]) + ': ' + esc(x[1]) + '">' + ({ Nome: '👤', 'Matrícula': '#', Telefone: '☎' }[x[0]] || '') + ' ' + esc(aparar(x[0] === 'Nome' ? primeiroNome(x[1]) : x[1], 16)) + '</button>').join('') +
    '<button class="mini" data-a="curto" title="Copiar o resumo em um parágrafo">📋 Resumo</button><button class="mini tk" data-a="chamado" title="Abrir chamado no GLPI (Alt+G)">' + GLPI_BADGE + ' Chamado</button><button class="mini pdfm" data-a="pdf" title="Exportar a conversa em PDF (Alt+P)">📄 PDF</button></div>';
  c.querySelectorAll('.sug').forEach(b => b.addEventListener('click', () => inserir(sugs[Number(b.dataset.k)].texto, 'Sugestão inserida no editor. Revise antes de enviar.')));
  c.querySelectorAll('.mini[data-c]').forEach(b => b.addEventListener('click', () => { const x = dados[Number(b.dataset.c)]; copiar(x[1], x[0] + ' copiado.'); }));
  c.querySelector('[data-a=curto]').addEventListener('click', () => copiar(resumoCurto(A), 'Resumo curto copiado.'));
  c.querySelector('[data-a=chamado]').addEventListener('click', abrirJanelaChamado);
  c.querySelector('[data-a=pdf]').addEventListener('click', exportarPdfRapido);
}
const ASSIST_CSS = [
  '.assist{position:fixed;z-index:4;display:flex;flex-direction:column;border:1px solid #cbd5e1;border-radius:12px;background:#f7f9fcf7;box-shadow:0 4px 16px #0f172a2e;font:12px Segoe UI,Arial,sans-serif;color:#243247;overflow:hidden;transition:box-shadow .15s}',
  '.assist:hover{box-shadow:0 8px 24px #0f172a40}.assist[hidden]{display:none}',
  '.assist-h{display:flex;align-items:center;gap:6px;flex:none;padding:5px 8px 5px 10px;background:linear-gradient(120deg,#172d62,#315cc0);color:#fff;cursor:pointer;user-select:none}.assist-h b{font-size:11.5px;white-space:nowrap}.assist-nome{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.85;font-size:11px}',
  '.assist-n{min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#ffffff33;font:700 10px/16px Segoe UI,Arial,sans-serif;text-align:center}.assist-n:empty{display:none}',
  '.assist-tg{border:0;background:#ffffff26;color:#fff;border-radius:6px;width:20px;height:18px;cursor:pointer;padding:0;font-size:10px}',
  '.assist-c{flex:1;min-height:0;overflow:auto;padding:5px}.assist.fechado{border-radius:16px}.assist.fechado .assist-c,.assist.fechado .assist-nome{display:none}',
  '.assist .sug{display:flex;align-items:baseline;gap:6px;width:100%;margin:0;padding:4px 6px;border:1px solid transparent;border-radius:7px;background:transparent;text-align:left;cursor:pointer;font:inherit;line-height:1.3;color:inherit}',
  '.assist .sug:hover{background:#e8efff;border-color:#bcd0f7}.assist .sug b{flex:none;max-width:48%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:#315cc0}.assist .sug span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:#64748b}',
  '.assist-chips{display:flex;flex-wrap:wrap;gap:4px;padding:4px 2px 1px;border-top:1px solid #e2e8f0;margin-top:2px}.assist .mini{border:1px solid #d6dfeb;border-radius:12px;background:#fff;padding:2px 8px;font:11px Segoe UI,Arial,sans-serif;color:#334155;cursor:pointer}.assist .mini:hover{background:#e8efff;border-color:#8eabef}',
  '.assist-vazio{color:#718096;padding:4px 4px 6px}',
  '.assist.escuro{background:#202833f7;border-color:#3b4655;color:#e3ebf7}.assist.escuro .sug:hover{background:#2d3948;border-color:#4a586b}.assist.escuro .sug b{color:#a9c4ff}.assist.escuro .sug span{color:#bdc9da}.assist.escuro .assist-chips{border-color:#3b4655}.assist.escuro .mini{background:#2d3948;border-color:#4a586b;color:#e3ebf7}',
  '.panel{z-index:10}.launch{z-index:11}.toast{z-index:50}' // o cartão de sugestões fica por baixo da extensão e dos avisos
].join('\n');

/* ---------- Refinar mensagem (corretor) ----------
   Reescreve o rascunho do editor por regras, aqui mesmo (sem IA e sem enviar nada para fora):
   - Corrigir: abreviações (vc, pra, q…), acentos comuns (nao, voce, informacao…), nomes de sistemas, pontuação e maiúsculas.
   - Formal: + troca de expressões informais (tá bom, vou ver, me manda, de novo…) e verbos no imperativo educado.
   - Cordial: + "Por gentileza" nos pedidos, o nome do cliente no começo e um fecho de disponibilidade.
   Você escolhe uma versão; ela substitui o texto do editor (com Desfazer). Nunca envia. */
const P = '(?<![\\p{L}\\p{N}_])', S = '(?![\\p{L}\\p{N}_])';
const rx = (pal, fl = 'giu') => new RegExp(P + '(?:' + pal + ')' + S, fl);
const comCaixa = (orig, novo) => orig && orig[0] === orig[0].toUpperCase() && orig[0] !== orig[0].toLowerCase() ? novo.charAt(0).toUpperCase() + novo.slice(1) : novo;
const ABREVIACOES = [
  ['vc', 'você'], ['vcs', 'vocês'], ['tb|tbm', 'também'], ['q', 'que'], ['pq', 'porque'], ['td', 'tudo'], ['tds', 'todos'], ['msg', 'mensagem'],
  ['obg|obgd|obgda|obgdo', 'obrigado'], ['pra', 'para'], ['pro', 'para o'], ['pros', 'para os'], ['cmg', 'comigo'], ['qdo|qnd|qndo', 'quando'],
  ['hj', 'hoje'], ['agr', 'agora'], ['dps', 'depois'], ['aki', 'aqui'], ['mt|mto', 'muito'], ['mta', 'muita'], ['msm', 'mesmo'], ['ngm', 'ninguém'],
  ['blz', 'certo'], ['vlw', 'obrigado'], ['ñ', 'não'], ['n(?=\\s+(?:consegui|consigo|sei|tem|tenho|é|foi|deu|funciona|abre|aparece))', 'não'], ['eh', 'é'],
  ['tá|ta(?=\\s+(?:bom|certo|funcionando|aparecendo|dando|tudo))', 'está'], ['tô|to(?=\\s+(?:verificando|vendo|aguardando|olhando|aqui))', 'estou'],
  ['email', 'e-mail'], ['cel', 'celular'], ['add', 'adicionar'], ['info', 'informação'], ['infos', 'informações'], ['qq|qlq', 'qualquer'], ['porfavor|pf|pfv|pfvr|plz', 'por favor'],
  ['concerteza', 'com certeza'], ['derrepente', 'de repente'], ['gentilesa', 'gentileza'], ['excessao|excessão', 'exceção'], ['previlegio|previlégio', 'privilégio']
].map(([de, para]) => [rx(de), para]);
const ACENTOS = ('nao:não voce:você voces:vocês tambem:também ja:já entao:então ate:até sao:são sera:será possivel:possível numero:número codigo:código ' +
  'usuario:usuário usuarios:usuários matricula:matrícula ola:olá agradeco:agradeço duvida:dúvida duvidas:dúvidas rapido:rápido proximo:próximo ' +
  'ultimo:último pagina:página tecnico:técnico tecnica:técnica servico:serviço servicos:serviços endereco:endereço horario:horário necessario:necessário ' +
  'unico:único disponivel:disponível responsavel:responsável so:só tambem:também voltara:voltará estara:estará podera:poderá ira:irá ' +
  'ate:até apos:após atraves:através alem:além tres:três mes:mês tera:terá esta:está tem:tem').split(' ').filter(x => !/:(tem|está)$/.test(x))
  .map(x => x.split(':')).map(([de, para]) => [rx(de), para]);
const SUFIXOS = [[/(\p{L}{2,})cao(?![\p{L}\p{N}])/giu, '$1ção'], [/(\p{L}{2,})coes(?![\p{L}\p{N}])/giu, '$1ções'], [/(\p{L}{2,})sao(?![\p{L}\p{N}])/giu, '$1são'], [/(\p{L}{2,})soes(?![\p{L}\p{N}])/giu, '$1sões']];
const NOMES = [['pje', 'PJe'], ['vpn', 'VPN'], ['teamviewer|team viewer', 'TeamViewer'], ['anydesk|any desk', 'AnyDesk'], ['tjma', 'TJMA'], ['glpi', 'GLPI'],
  ['outlook', 'Outlook'], ['windows', 'Windows'], ['whatsapp|whats app|zap', 'WhatsApp'], ['sentinela', 'Sentinela'], ['teams', 'Teams'], ['google chrome', 'Google Chrome'], ['projudi', 'Projudi']]
  .map(([de, para]) => [rx(de, 'giu'), para]);
const INFORMAL = [
  ['tá bom|ta bom|tá certo|ta certo|beleza|fechou|show', 'certo'], ['valeu', 'obrigado'], ['vou ver', 'vou verificar'], ['vou dar uma olhada', 'vou verificar'],
  ['dá uma olhada|da uma olhada', 'verifique'], ['de novo', 'novamente'], ['já já|ja ja', 'em instantes'],
  ['só um (?:minuto|minutinho|momento|instante|segundo)|so um (?:minuto|minutinho|momento|instante|segundo)|um minutinho|um segundinho', 'um momento, por favor'],
  ['me manda', 'me envie'], ['me passa', 'me informe'], ['te aviso', 'eu aviso você'], ['te informo', 'eu informo você'], ['te mando|te envio', 'envio para você'],
  ['te passo', 'passo para você'], ['te ajudar', 'ajudar você'], ['é só|e só|só precisa|so precisa', 'basta'], ['só aguardar|so aguardar', 'basta aguardar'],
  ['consegue me', 'poderia me'], ['dá pra|da pra|dá para', 'é possível'], ['tranquilo', 'certo'], ['oi', 'olá']
].map(([de, para]) => [rx(de), para]);
const IMPERATIVO = { manda: 'envie', envia: 'envie', tenta: 'tente', abre: 'abra', clica: 'clique', reinicia: 'reinicie', desliga: 'desligue', liga: 'ligue', acessa: 'acesse',
  faz: 'faça', fecha: 'feche', verifica: 'verifique', confere: 'confira', digita: 'digite', informa: 'informe', espera: 'aguarde', aguarda: 'aguarde', atualiza: 'atualize',
  instala: 'instale', conecta: 'conecte', limpa: 'limpe', sai: 'saia', entra: 'entre', testa: 'teste', coloca: 'coloque', baixa: 'baixe', segue: 'siga', olha: 'observe', vê: 'veja', ve: 'veja' };
const RE_IMPER = new RegExp('(^|[.!?]\\s+|\\n)(' + Object.keys(IMPERATIVO).join('|') + ')(?![\\p{L}\\p{N}])', 'giu');
const RE_PROTEGER = /\b(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\b\d+(?:[.,:\/-]\d+)+\b|\b[\w-]+\.(?:com|br|gov|jus|me|org|net)(?:\.br)?\S*/gi;

function trocar(t, lista) { for (const [re, para] of lista) t = t.replace(re, m => comCaixa(m, para)); return t; }
function pontuar(t) {
  t = t.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([!?])\1+/g, '$1').replace(/\.{4,}/g, '...').replace(/([,;:!?])(?=\p{L})/gu, '$1 ').replace(/(\p{L})\.(?=\p{Lu})/gu, '$1. ')
    .replace(/(^|[.!?]\s+|\n)(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
  t = t.trim();
  if (t && /[\p{L}\p{N})]$/u.test(t)) t += /^(qual|quando|como|onde|por que|pode|poderia|consegue|conseguiu|você|o senhor|a senhora|tem|há)\b/i.test(t.split(/[.!\n]/).pop().trim()) ? '?' : '.';
  return t;
}
function refinar(texto, nivel, A) {
  const guard = [];
  let t = String(texto || '').replace(/\r\n?/g, '\n').replace(RE_PROTEGER, m => { guard.push(m); return '' + (guard.length - 1) + ''; });
  t = trocar(t, ABREVIACOES);
  t = trocar(t, ACENTOS);
  t = t.replace(/[\p{L}]+/gu, w => { let x = w; for (const [re, para] of SUFIXOS) x = x.replace(re, para); return comCaixa(w, x); });
  t = trocar(t, NOMES);
  if (nivel >= 1) {
    t = trocar(t, INFORMAL);
    t = t.replace(/\s+(?:a[ií]|né|tipo assim)(?=[\s,.!?]|$)/giu, '').replace(/(^|\n)\s*(?:então|entao|tipo|bom),?\s+/giu, '$1');
    t = t.replace(RE_IMPER, (m, a, v) => a + comCaixa(v, IMPERATIVO[v.toLowerCase()]));
    t = t.replace(/^(?:ok|certo)[.,!]?\s*$/i, 'Certo, obrigado.');
  }
  t = pontuar(t);
  if (nivel >= 2) {
    // pedidos com "Por gentileza"
    t = t.replace(new RegExp('(^|[.!?]\\s+|\\n)(' + [...new Set(Object.values(IMPERATIVO))].join('|') + ')(?![\\p{L}\\p{N}])', 'giu'), (m, a, v) => a + 'Por gentileza, ' + v.toLowerCase());
    const nome = A ? primeiroNome(A.nomeInformado || (A.nomeCliente && A.nomeCliente.nome) || '') : '';
    if (nome && !norm(t).startsWith(norm(nome)) && !/^(ol[aá]|bom dia|boa tarde|boa noite|prezad)/i.test(t)) t = nome + ', ' + t.charAt(0).toLowerCase() + t.slice(1);
    t = t.replace(/(Por gentileza, [^.!?\n]*?)[, ]+por favor(?=[.!?\n]|$)/g, '$1'); // sem "por gentileza… por favor"
    if (!/\?\s*$/.test(t) && !/disposi[cç][aã]o|obrigad|at[eé] logo|tenha um/i.test(t)) t += ' Qualquer dúvida, fico à disposição.';
  }
  return t.replace(/(\d+)/g, (m, i) => guard[Number(i)]);
}

// IA do próprio Edge (Rewriter API, modelo Phi-4-mini que roda no computador, sem nuvem). Hoje só existe em versões de teste do Edge;
// quando o navegador tiver, aparece como mais uma versão. Sem ela, valem as regras acima.
const IA_OPCOES = { tone: 'more-formal', format: 'plain-text', length: 'as-is', expectedInputLanguages: ['pt'], expectedContextLanguages: ['pt'], outputLanguage: 'pt' };
const IA_CONTEXTO = 'Mensagem de um atendente do suporte de TI do Tribunal de Justiça do Maranhão (TJMA) para um servidor, num chat de atendimento, em português do Brasil.';
async function iaEstado() {
  try { return 'Rewriter' in self ? await self.Rewriter.availability(IA_OPCOES) : 'ausente'; } catch (_) { return 'ausente'; }
}
let iaSessao = null;
async function reescreverComIA(texto, progresso) {
  if (!iaSessao) iaSessao = await self.Rewriter.create({ ...IA_OPCOES, sharedContext: IA_CONTEXTO, monitor(m) { m.addEventListener('downloadprogress', e => progresso && progresso(e.loaded)); } });
  const r = await iaSessao.rewrite(texto, { context: 'Corrija e deixe a mensagem formal, cordial e clara, sem mudar o sentido e sem acrescentar informações. Texto simples, sem Markdown.' });
  return String(r || '').replace(/\*\*/g, '').trim();
}

let refPop = null, refBtn = null, refDesfazer = null;
function fecharRefinar() { if (refPop) { refPop.remove(); refPop = null; } }
function abrirRefinar() {
  if (refPop) { fecharRefinar(); return; }
  const ed = acharEditor();
  if (!ed) { notice('Abra um atendimento: não encontrei a caixa de mensagem.', 'warn'); return; }
  const original = paraTextoSimples(ed.b.innerText || '').replace(/\u00a0/g, ' ');
  if (!original) { notice('Escreva a mensagem no editor e depois clique em ✨ Refinar.', 'info'); return; }
  let A = null;
  try { const c = coletarConversa(); A = c && c.msgs.length ? analisar(c) : null; } catch (_) {}
  const opcoes = [['Corrigir', 'Ortografia, abreviações e pontuação', 0], ['Formal', 'Também troca expressões informais', 1], ['Cordial', 'Formal + "Por gentileza", nome e fecho', 2]]
    .map(([rot, desc, n]) => ({ rot, desc, texto: refinar(original, n, A) }));
  const box = document.createElement('section');
  box.className = 'refpop';
  box.innerHTML = '<header><b>✨ Refinar mensagem</b><small>Escolha uma versão. Ela troca o texto do editor; nada é enviado.</small><button class="refx" title="Fechar (Esc)">✕</button></header>' +
    opcoes.map((o, k) => '<div class="refop' + (o.texto === original ? ' igual' : '') + '"><div class="refcab"><b>' + o.rot + '</b><small>' + o.desc + '</small><button class="action primary" data-k="' + k + '">Usar</button></div><p>' + esc(o.texto) + '</p></div>').join('');
  box.querySelector('.refx').addEventListener('click', fecharRefinar);
  const usar = o => { fecharRefinar(); if (inserir(o.texto, 'Mensagem refinada (' + o.rot + '). Revise antes de enviar.', { substituir: true })) mostrarDesfazer(original); };
  box.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => usar(opcoes[Number(b.dataset.k)])));
  // versão da IA do Edge, quando o navegador tiver
  const ia = document.createElement('div');
  ia.className = 'refop refia';
  box.append(ia);
  const rodarIA = async () => {
    ia.innerHTML = '<div class="refcab"><b>IA do Edge</b><small>Gerando no seu computador…</small></div>';
    try {
      const texto = await reescreverComIA(original, p => { const s = ia.querySelector('small'); if (s) s.textContent = 'Baixando o modelo do Edge: ' + Math.round((p || 0) * 100) + '%'; });
      if (!refPop || !texto) return;
      const o = { rot: 'IA do Edge', texto };
      ia.innerHTML = '<div class="refcab"><b>IA do Edge</b><small>Modelo do próprio navegador, no seu computador</small><button class="action primary">Usar</button></div><p>' + esc(texto) + '</p>';
      ia.querySelector('button').addEventListener('click', () => usar(o));
    } catch (e) { ia.innerHTML = '<div class="refcab"><b>IA do Edge</b><small>Não funcionou agora (' + esc(String(e && e.message || e).slice(0, 80)) + ').</small></div>'; }
  };
  if (cfg.refinarIA) iaEstado().then(est => {
    if (!refPop) return;
    if (est === 'available') rodarIA();
    else if (est === 'downloadable' || est === 'downloading') {
      ia.innerHTML = '<div class="refcab"><b>IA do Edge</b><small>O Edge pode baixar um modelo de IA que roda no seu computador (uma vez só, alguns GB).</small><button class="action">Ativar</button></div>';
      ia.querySelector('button').addEventListener('click', rodarIA);
    } else ia.innerHTML = '<small class="refnota">IA do Edge indisponível neste navegador. Ela roda no computador, sem nuvem, mas por enquanto só existe nas versões de teste do Edge. As versões acima usam regras da extensão.</small>';
  });
  box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fecharRefinar(); } });
  root.append(box);
  refPop = box;
  posicionarRefinar();
}
function mostrarDesfazer(original) {
  if (refDesfazer) refDesfazer.remove();
  const b = document.createElement('button');
  b.className = 'refundo'; b.textContent = '↩ Desfazer refinamento';
  b.addEventListener('click', () => { b.remove(); refDesfazer = null; inserir(original, 'Texto original de volta no editor.', { substituir: true }); });
  root.append(b); refDesfazer = b;
  posicionarRefinar();
  setTimeout(() => { if (refDesfazer === b) { b.remove(); refDesfazer = null; } }, 12000);
}
// botão ✨ no canto do editor; a janela de versões abre logo acima dele
function posicionarRefinar() {
  if (!root) return;
  if (!refBtn) {
    refBtn = document.createElement('button');
    refBtn.className = 'refbtn'; refBtn.textContent = '✨ Refinar'; refBtn.title = 'Refinar a mensagem: corrigir e deixar mais formal (Alt+R)';
    refBtn.addEventListener('mousedown', e => e.preventDefault()); // não tira o foco do editor
    refBtn.addEventListener('click', abrirRefinar);
    root.append(refBtn);
  }
  const ed = cfg.refinar && emAtendimento() ? acharEditor() : null;
  if (!ed) { refBtn.hidden = true; fecharRefinar(); return; }
  const r = rectNoTopo(ed.w.frameElement);
  // o editor pode passar por baixo da coluna da direita: limita à parte visível
  const dir = acharColunaDireita();
  if (dir) { const rd = rectNoTopo(dir.el); if (rd.x > r.x + 120 && rd.x < r.x + r.w) r.w = rd.x - r.x - 6; }
  refBtn.hidden = false;
  refBtn.style.left = Math.round(r.x + r.w - 92) + 'px';
  refBtn.style.top = Math.round(r.y + r.h - 30) + 'px';
  if (refPop) {
    const larg = Math.min(520, Math.max(320, r.w));
    refPop.style.width = larg + 'px';
    refPop.style.left = Math.round(Math.max(8, Math.min(innerWidth - larg - 8, r.x + r.w - larg))) + 'px';
    refPop.style.bottom = Math.round(innerHeight - r.y + 8) + 'px';
  }
  if (refDesfazer) { refDesfazer.style.left = Math.round(r.x + r.w - 200) + 'px'; refDesfazer.style.top = Math.round(r.y + r.h - 30) + 'px'; }
}
// corretor do próprio navegador (sublinhado vermelho) no editor do Interact, em português
function ligarCorretorDoNavegador() {
  if (!cfg.corretor) return;
  const ed = acharEditor();
  if (!ed) return;
  try {
    if (ed.b.spellcheck !== true) ed.b.spellcheck = true;
    if (ed.b.getAttribute('lang') !== 'pt-BR') ed.b.setAttribute('lang', 'pt-BR');
    if (ed.d.documentElement.lang !== 'pt-BR') ed.d.documentElement.lang = 'pt-BR';
  } catch (_) {}
}
const REFINAR_CSS = [
  '.refbtn{position:fixed;z-index:6;padding:4px 9px;border:1px solid #8eabef;border-radius:14px;background:#ffffffee;color:#315cc0;font:600 11px Segoe UI,Arial,sans-serif;cursor:pointer;box-shadow:0 2px 6px #0002}.refbtn:hover{background:#e8efff}.refbtn[hidden],.refundo[hidden]{display:none}',
  '.refundo{position:fixed;z-index:6;padding:4px 9px;border:1px solid #d97706;border-radius:14px;background:#fff7e6;color:#8a4b00;font:600 11px Segoe UI,Arial,sans-serif;cursor:pointer}',
  '.refpop{position:fixed;z-index:30;max-height:70vh;overflow:auto;padding:12px;border:1px solid #cbd5e1;border-radius:14px;background:#f7f9fc;color:#243247;box-shadow:0 18px 50px #0f172a55;font:12px Segoe UI,Arial,sans-serif;animation:pop .15s ease-out}',
  '.refpop header{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px;margin-bottom:8px}.refpop header b{font-size:13px}.refpop header small{flex:1;color:#718096}.refx{border:0;background:#e5ebf5;border-radius:7px;padding:4px 8px;cursor:pointer}',
  '.refop{padding:8px 10px;margin-bottom:7px;border:1px solid #d9e1ec;border-radius:10px;background:#fff}.refop.igual{opacity:.6}.refcab{display:flex;align-items:center;gap:8px}.refcab b{color:#315cc0}.refcab small{flex:1;color:#8794a8}.refcab .action{margin:0;padding:4px 10px}',
  '.refop p{margin:6px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5;font-size:12.5px}',
  '.refia{border-style:dashed}.refnota{display:block;color:#8794a8;line-height:1.4}'
].join('\n');

/* ---------- Anotações e alerta de cliente aguardando ---------- */
const chaveConv = A => norm(A.matriculas[0] || A.tel || A.nomeCliente.nome || A.nomeInformado || '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const DIA = 86400000;
function purgarLocal() {
  const lim = Date.now() - 3 * DIA;
  let mudou = false;
  Object.keys(notas).forEach(k => { if (!notas[k] || !notas[k].ts || notas[k].ts < lim) { delete notas[k]; mudou = true; } });
  if (mudou) write(K.notas, notas);
  try { localStorage.removeItem(K.turno); } catch (_) {} // registro do turno foi retirado na 1.9.7
}
function salvarNota(chave, texto) {
  if (!chave) return;
  if (texto.trim()) notas[chave] = { t: texto.slice(0, 600), ts: Date.now() }; else delete notas[chave];
  write(K.notas, notas);
}

let tituloBase = null;
/* ---------- Cliente aguardando e aviso de chat expirando ----------
   O Interact encerra o chat se o atendente passar alguns minutos sem responder (padrão: 5).
   O tempo conta a partir da primeira mensagem do cliente ainda sem resposta. O horário das mensagens só tem minutos,
   então, quando a extensão vê a mensagem chegar, usa o instante em que ela apareceu (mais preciso); senão usa HH:MM:00,
   que avisa um pouco antes, nunca depois. */
const vistoEm = new Map(), alertado = new Map();
function inicioEspera(A) {
  if (!A.ultimo || A.papelUlt !== 'cliente' || A.encerrado) return null;
  // ligação de voz ("Telefone: 2568" com cronômetro) não é chat
  if (/^telefone\b/i.test(separarNome(A.ultimo.nome).nome) || /^\d{2}:\d{2}$/.test(A.ultimo.texto.trim())) return null;
  const reais = A.msgs.filter(m => !m.sistema && (A.cli.includes(m) || A.att.includes(m)));
  let k = reais.length - 1;
  while (k > 0 && A.cli.includes(reais[k - 1])) k--;
  const primeira = reais[k];
  const hm = horaMin(primeira && primeira.hora);
  if (hm === null) return null;
  const d = new Date(); d.setHours(Math.floor(hm / 60), hm % 60, 0, 0);
  let t0 = d.getTime();
  if (t0 > Date.now() + 60000) t0 -= 86400000; // mensagem de antes da meia-noite
  const chave = norm(primeira.nome) + '|' + primeira.hora + '|' + norm(primeira.texto).slice(0, 60);
  if (!vistoEm.has(chave)) { vistoEm.set(chave, Date.now()); if (vistoEm.size > 200) vistoEm.delete(vistoEm.keys().next().value); }
  const visto = vistoEm.get(chave) - 4000; // a extensão confere a cada 4 s
  if (visto > t0 && visto - t0 <= 60000) t0 = visto;
  return { t0, chave, nome: separarNome(primeira.nome).nome };
}

// Som gerado aqui mesmo (sem arquivo). O navegador só libera áudio depois de um clique ou tecla na página.
let ctxAudio = null;
function prepararAudio() {
  try {
    if (!ctxAudio) ctxAudio = new (window.AudioContext || window.webkitAudioContext)();
    if (ctxAudio.state === 'suspended') ctxAudio.resume().catch(() => {});
  } catch (_) {}
}
function bip(vezes) {
  if (!cfg.som) return;
  prepararAudio();
  if (!ctxAudio || ctxAudio.state !== 'running') return;
  const t = ctxAudio.currentTime;
  for (let i = 0; i < vezes; i++) {
    const o = ctxAudio.createOscillator(), g = ctxAudio.createGain();
    o.type = 'sine'; o.frequency.value = i % 2 ? 660 : 880;
    const ini = t + i * 0.28;
    g.gain.setValueAtTime(0.0001, ini);
    g.gain.exponentialRampToValueAtTime(0.35, ini + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ini + 0.22);
    o.connect(g); g.connect(ctxAudio.destination);
    o.start(ini); o.stop(ini + 0.24);
  }
}

let popupExpira = null;
function fecharPopupExpira() { if (popupExpira) { popupExpira.remove(); popupExpira = null; } }
function mostrarPopupExpira(nome, min, resta, urgente) {
  fecharPopupExpira();
  const box = document.createElement('section');
  box.className = 'expira' + (urgente ? ' urgente' : '');
  box.innerHTML = '<div class="expira-ico">⏰</div><div class="expira-txt"><b>' + esc(nome || 'O cliente') + ' está sem resposta há ' + min + ' min</b>' +
    '<span>' + (resta <= 0 ? 'O chat pode expirar a qualquer momento.' : 'O chat expira em cerca de ' + resta + ' min. Responda para não perder o atendimento.') + '</span></div>' +
    '<div class="expira-bts"><button class="action primary" data-a="ir">Responder</button><button class="action" data-a="ok">Ok</button></div>';
  box.querySelector('[data-a=ir]').addEventListener('click', () => {
    fecharPopupExpira();
    const ed = acharEditor();
    if (ed) { try { ed.w.focus(); ed.b.focus(); } catch (_) {} }
  });
  box.querySelector('[data-a=ok]').addEventListener('click', fecharPopupExpira);
  root.append(box);
  popupExpira = box;
}
function testarAviso() {
  prepararAudio();
  setTimeout(() => { bip(4); mostrarPopupExpira('Cliente de teste', cfg.expira - 1, 1, true); if (popupExpira) popupExpira.dataset.teste = '1'; }, 120);
}

function limparEspera() {
  const b = launch && launch.querySelector('.badge');
  if (b) { b.hidden = true; b.classList.remove('warn'); }
  if (launch) launch.title = 'Abrir Interact Releases (Alt+Z)';
  if (tituloBase !== null) { try { if (/^\((⏳|⚠️)/.test(document.title)) document.title = tituloBase; } catch (_) {} tituloBase = null; }
  if (popupExpira && !popupExpira.dataset.teste) fecharPopupExpira();
}
function atualizarEspera(A) {
  const ini = inicioEspera(A);
  if (!ini) { limparEspera(); return; }
  const min = Math.max(0, Math.floor((Date.now() - ini.t0) / 60000));
  // passou muito do tempo de expirar: o chat já acabou ou o horário lido não é de uma mensagem
  if (min > cfg.expira + 2) { limparEspera(); return; }
  const resta = cfg.expira - min;
  // aviso de expiração: 1º aviso quando faltar o tempo escolhido; 2º, mais insistente, no último minuto
  let estagio = 0;
  if (cfg.avisoExpira && A.abaOk) { // só com o cliente confirmado pelo nome da aba do chat
    if (min >= cfg.expira - 1) estagio = 2;
    else if (min >= cfg.expira - cfg.avisoAntes) estagio = 1;
    if (estagio > (alertado.get(ini.chave) || 0)) {
      alertado.set(ini.chave, estagio);
      if (alertado.size > 200) alertado.delete(alertado.keys().next().value);
      bip(estagio === 2 ? 4 : 2);
      mostrarPopupExpira(ini.nome, min, resta, estagio === 2);
    }
  }
  if (cfg.espera) {
    const b = launch.querySelector('.badge');
    b.hidden = false; b.textContent = min < 1 ? '!' : min + "'";
    b.classList.toggle('warn', min >= cfg.limiteEspera || estagio > 0);
    launch.title = 'Cliente aguardando ' + tempoTxt(min) + ' · Abrir Interact Releases (Alt+Z)';
  }
  if (cfg.espera || estagio) {
    try {
      if (tituloBase === null) tituloBase = document.title.replace(/^\((⏳|⚠️)[^)]*\)\s*/, '');
      // com aviso ativo, o título pisca para chamar atenção mesmo com a aba em segundo plano
      atualizarEspera.pisca = !atualizarEspera.pisca;
      const novo = estagio && atualizarEspera.pisca ? '(⚠️ RESPONDA: ' + min + ' min) ' + tituloBase : '(⏳ ' + (min < 1 ? 'novo' : min + ' min') + ') ' + tituloBase;
      if (document.title !== novo) document.title = novo;
    } catch (_) {}
  }
}
function monitorar() {
  if (!host || !emAtendimento()) { limparEspera(); esconderAssist(); return; }
  const verResumo = opened && tab === 'resumo' && resumoN !== null;
  const vigiar = cfg.espera || cfg.avisoExpira || cfg.assistente;
  if (!vigiar && !verResumo) { limparEspera(); return; }
  let conv = null, A = null;
  try { conv = coletarConversa(); if (conv && conv.msgs.length && vigiar) A = analisar(conv); } catch (_) {}
  if (verResumo) avisarNovas(conv);
  try { atualizarAssist(conv, A); } catch (_) {}
  if (!A) { limparEspera(); return; }
  atualizarEspera(A);
}
// Com a aba Resumo aberta, o botão avisa quando chegam mensagens novas (o resumo não muda sozinho, para não apagar o que você editou).
function avisarNovas(conv) {
  const b = panel && panel.querySelector('#sumgo');
  if (!b) return;
  const novas = (conv ? conv.msgs.length : 0) - resumoN;
  b.textContent = novas > 0 ? '↻ ' + novas + (novas === 1 ? ' mensagem nova' : ' mensagens novas') : '↻ Atualizar';
  b.classList.toggle('pulsa', novas > 0);
}

/* ---------- Esconder áreas do Interact que você não usa ---------- */
function seletorDe(el) {
  const d = el.ownerDocument, seg = [];
  let e = el, ancora = '';
  while (e && e.nodeType === 1 && e !== d.body && e !== d.documentElement) {
    if (e.id && !/\d/.test(e.id)) { ancora = '#' + CSS.escape(e.id); break; }
    const cls = [...e.classList].filter(c => /^[A-Za-z][\w-]*$/.test(c) && !/\d/.test(c) && !/^zeus/i.test(c)).slice(0, 2);
    let s = e.tagName.toLowerCase() + cls.map(c => '.' + CSS.escape(c)).join('');
    const irm = [...e.parentElement.children].filter(x => x.tagName === e.tagName);
    if (irm.length > 1) s += ':nth-of-type(' + (irm.indexOf(e) + 1) + ')';
    seg.unshift(s);
    e = e.parentElement;
  }
  const base = ancora ? [ancora] : ['body'];
  for (let k = 1; k <= seg.length; k++) {
    const sel = seg.slice(seg.length - k).join(' > ');
    try { const ach = d.querySelectorAll(sel); if (ach.length === 1 && ach[0] === el) return sel; } catch (_) {}
  }
  const cheio = base.concat(seg).join(' > ');
  try { if (d.querySelector(cheio) === el) return cheio; } catch (_) {}
  return null;
}
function aplicarOcultos() {
  for (const w of frames()) {
    try {
      const d = w.document;
      if (!d.documentElement) continue;
      const css = ocultos.filter(o => o.p === w.location.pathname).map(o => o.sel + '{display:none!important}').join('\n');
      let s = d.getElementById('zeus-ocultos');
      if (!css) { if (s) s.remove(); continue; }
      if (!s) { s = d.createElement('style'); s.id = 'zeus-ocultos'; (d.head || d.documentElement).append(s); }
      if (s.textContent !== css) s.textContent = css;
    } catch (_) {}
  }
}
let escolhendo = null;
function iniciarEscolha() {
  if (escolhendo) return;
  toggle(false);
  const docs = [];
  for (const w of frames()) { try { docs.push(w.document); } catch (_) {} }
  let atual = null, antigo = '';
  const limpar = () => { if (atual) { atual.style.outline = antigo; atual = null; } };
  const fim = () => { limpar(); docs.forEach(d => { try { ['mousemove', 'pointerdown', 'mousedown', 'mouseup', 'click'].forEach(t => d.removeEventListener(t, tratar, true)); d.removeEventListener('keydown', tecla, true); } catch (_) {} }); escolhendo = null; };
  const proprio = el => !el || el === host || el.nodeType !== 1;
  const tratar = e => {
    if (e.type === 'mousemove') {
      const el = e.target;
      if (proprio(el) || el === atual) return;
      limpar(); atual = el; antigo = el.style.outline; el.style.outline = '3px solid #f59e0b';
      return;
    }
    if (proprio(e.target)) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    if (e.type !== 'click') return;
    const el = e.target;
    limpar();
    if (el === el.ownerDocument.body || el === el.ownerDocument.documentElement) { notice('Escolha uma área menor.', 'warn'); return; }
    const sel = seletorDe(el);
    if (!sel) { notice('Não consegui identificar essa área com segurança. Tente outra.', 'warn'); return; }
    ocultos.push({ id: Date.now(), sel, p: el.ownerDocument.defaultView.location.pathname, rot: aparar(el.innerText || el.getAttribute('title') || el.tagName, 40) });
    write(K.ocultos, ocultos);
    aplicarOcultos();
    fim();
    notice('Área escondida. Para mostrar de novo: painel → Configurações → Áreas escondidas.', 'success');
  };
  const tecla = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fim(); notice('Escolha cancelada.', 'info'); } };
  docs.forEach(d => { ['mousemove', 'pointerdown', 'mousedown', 'mouseup', 'click'].forEach(t => d.addEventListener(t, tratar, true)); d.addEventListener('keydown', tecla, true); });
  escolhendo = { fim };
  notice('Clique na área que quer esconder. Esc cancela.', 'info');
}

/* ================================================================
   INTERFACE (Shadow DOM) E ATALHOS
================================================================ */
/* ---------- Visual 1.18: acabamento do painel (camada por último, só aparência) ---------- */
const LOGO_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="9" y="14" width="40" height="29" rx="9" fill="#fff"/><path d="M17 40 16 53 28 42Z" fill="#fff"/><circle cx="21.5" cy="28.5" r="3.4" fill="#1d4ed8"/><circle cx="30.5" cy="28.5" r="3.4" fill="#1574b0"/><circle cx="39.5" cy="28.5" r="3.4" fill="#0d9488"/><path d="M51 4.5 53.2 10.8 59.5 13 53.2 15.2 51 21.5 48.8 15.2 42.5 13 48.8 10.8Z" fill="#fef08a"/></svg>';
const GLPI_BADGE = '<span class="glpi-badge" aria-hidden="true">GLPI</span>';
const VERSAO = (() => { try { return chrome.runtime.getManifest().version; } catch (_) { return ''; } })();
const POLISH_CSS = [
  '.panel{border-radius:20px;border-color:#d5deea;box-shadow:0 30px 80px #0f172a4d,0 2px 6px #0f172a1f;background:#f5f7fb}',
  '.head{position:relative;padding:15px 16px 14px;background:radial-gradient(120% 140% at 100% 0%,#3976e8 0%,#315cc0 38%,#172d62 100%);overflow:hidden}',
  '.head::after{content:"";position:absolute;right:-30px;top:-40px;width:140px;height:140px;border-radius:50%;background:#ffffff14;pointer-events:none}',
  '.brand{font-size:16.5px;letter-spacing:.01em;display:flex;align-items:center;gap:7px}.sub{opacity:.85;font-size:11px;letter-spacing:.02em}',
  '.ver{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:10px;background:#ffffff26;font-size:10px;font-weight:700;vertical-align:1px}',
  '.hbtn,.close{transition:background .15s,transform .15s}.hbtn:hover,.close:hover{transform:translateY(-1px)}.close{width:30px;height:30px;padding:0;border-radius:9px}',
  // abas em pílula (controle segmentado)
  '.tabs{gap:4px;margin:10px 12px 0;padding:4px;border-radius:12px;background:#e4eaf3}',
  '.tab{border-radius:9px;padding:8px 4px;transition:background .15s,color .15s,box-shadow .15s}.tab:hover{color:#315cc0}',
  '.tab.active{background:#fff;color:#315cc0;box-shadow:0 1px 3px #0f172a26}',
  '.view{padding:10px 12px 12px}',
  // campos e botões
  '.search,.palin,.sum-in,.editmodal input,.editmodal textarea{transition:border-color .15s,box-shadow .15s}',
  '.search:focus,.palin:focus,.sum-in:focus,.editmodal input:focus,.editmodal textarea:focus{border-color:#315cc0;box-shadow:0 0 0 3px #315cc033;outline:none}',
  '.search{border-radius:11px;padding:10px 12px 10px 34px;background:#fff url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%2394a3b8%27 stroke-width=%272%27 stroke-linecap=%27round%27%3E%3Ccircle cx=%277%27 cy=%277%27 r=%275%27/%3E%3Cpath d=%27m11 11 3.5 3.5%27/%3E%3C/svg%3E") no-repeat 11px 50%}',
  '.action{border-radius:9px;transition:background .15s,border-color .15s,box-shadow .15s,transform .1s}.action:hover{border-color:#315cc0;color:#315cc0}.action:active{transform:translateY(1px)}',
  '.action.primary{box-shadow:0 2px 6px #315cc055}.action.primary:hover{color:#fff;filter:brightness(1.08)}',
  // lista de macros em cartões leves
  '.list{border:0;background:transparent;margin-top:8px}',
  '.macro{margin:0 0 5px;border:1px solid #e1e8f1;border-radius:11px;background:#fff;transition:background .12s,border-color .12s,box-shadow .12s}',
  '.macro:hover{background:#fff;border-color:#bcd0f7;box-shadow:0 2px 8px #0f172a14}',
  '.macro.sel{background:#eef3ff;border-color:#8eabef;box-shadow:inset 3px 0 #315cc0}',
  '.mgrupo{margin:4px 0 5px;border:0;border-radius:8px;background:#f5f7fbf2;backdrop-filter:blur(4px)}',
  '.mprev{margin:-4px 0 6px;border:1px solid #e1e8f1;border-top:0;border-radius:0 0 11px 11px}',
  '.mbarra button,.wiki-chip,.chipc{transition:background .12s,border-color .12s,color .12s}',
  '.setting,.sum-card,.wiki-card{border-radius:12px}.wiki-list .wiki-card{margin-bottom:5px;border:1px solid #e1e8f1}',
  '.setting{border-color:#e1e8f1}',
  '.list.manager{border:1px solid #e1e8f1;border-radius:11px;background:#fff;overflow:hidden}.panel[data-theme=dark] .list.manager{background:#242e3b;border-color:#344255}',
  // rodapé com teclas
  '.foot{display:flex;flex-wrap:wrap;gap:4px 10px;padding:8px 12px;background:#eef2f8}',
  '.foot span{white-space:nowrap}.foot kbd{display:inline-block;min-width:18px;padding:0 5px;margin-right:3px;border:1px solid #cbd5e1;border-bottom-width:2px;border-radius:5px;background:#fff;color:#334155;font:600 10px/16px Segoe UI,Arial,sans-serif;text-align:center}',
  // botão flutuante
  '.launch{background:radial-gradient(circle at 30% 25%,#3976e8,#315cc0 55%,#1e3a8a);box-shadow:0 10px 28px #0f172a55,inset 0 1px 0 #ffffff40;border:2px solid #ffffffcc}',
  '.launch:hover{box-shadow:0 14px 34px #0f172a66,0 0 0 6px #315cc033,inset 0 1px 0 #ffffff40}',
  // rolagem fina dentro do painel
  '.view,.list,.sum-body,.wiki-detail,.pallist,.assist-c{scrollbar-width:thin;scrollbar-color:#94a3b8aa transparent}',
  '.toast{border-radius:12px;backdrop-filter:blur(6px)}',
  // tema escuro
  '.panel[data-theme=dark]{background:#1c232d;border-color:#334052}',
  '.panel[data-theme=dark] .tabs{background:#141a22}.panel[data-theme=dark] .tab:hover{color:#c9d8f5}',
  '.panel[data-theme=dark] .tab.active{background:#2b3646;color:#a9c4ff;box-shadow:0 1px 3px #0008}',
  '.panel[data-theme=dark] .list{background:transparent}',
  '.panel[data-theme=dark] .macro,.panel[data-theme=dark] .wiki-list .wiki-card,.panel[data-theme=dark] .setting{background:#242e3b;border-color:#344255}',
  '.panel[data-theme=dark] .macro:hover{background:#2a3646;border-color:#4d6390;box-shadow:0 2px 10px #0006}',
  '.panel[data-theme=dark] .macro.sel{background:#2c3a52;border-color:#5579c8}',
  '.panel[data-theme=dark] .mgrupo{background:#1c232df2}.panel[data-theme=dark] .mprev{border-color:#344255}',
  '.panel[data-theme=dark] .search{border-color:#3b4a5e}',
  '.panel[data-theme=dark] .action:hover{border-color:#7f9ee6;color:#cfe0ff}.panel[data-theme=dark] .action.primary:hover{color:#fff}',
  '.panel[data-theme=dark] .foot{background:#171d26}.panel[data-theme=dark] .foot kbd{background:#2b3646;border-color:#46566b;color:#dce6f5}',
  // 1.19: marca própria, barra de ações (GLPI e PDF) e ícone novo
  '.head{padding:12px 14px 12px}.hbrand{display:flex;align-items:center;gap:10px;min-width:0}.hlogo{flex:none;width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#1d4ed8,#0d9488);box-shadow:0 2px 6px #0004,inset 0 0 0 1px #ffffff40;display:grid;place-items:center}.hlogo svg{width:30px;height:30px}',
  '.acoes{display:flex;gap:8px;padding:10px 12px 0;flex:none}',
  '.acao{flex:1;min-width:0;display:flex;align-items:center;gap:9px;padding:8px 10px;border-radius:12px;cursor:pointer;font:inherit;text-align:left;transition:transform .12s,box-shadow .15s,filter .15s}',
  '.acao:hover{transform:translateY(-1px);filter:brightness(1.05)}.acao:active{transform:none}',
  '.acao b{display:block;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.acao small{display:block;font-size:10px;opacity:.75;margin-top:1px}.acao>span:last-child{min-width:0}',
  '.acao.glpi{background:#1e2a4a;border:1px solid #1e2a4a;color:#fff;box-shadow:0 3px 10px #1e2a4a55}.acao.glpi:hover{box-shadow:0 6px 16px #1e2a4a77}',
  '.acao.pdf{background:#fff;border:1px solid #f3c2c2;color:#7f1d1d;box-shadow:0 2px 8px #b91c1c22}.acao.pdf:hover{border-color:#dc2626;box-shadow:0 6px 14px #b91c1c33}',
  '.glpi-badge{display:inline-grid;place-items:center;flex:none;min-width:38px;height:22px;padding:0 6px;border-radius:6px;background:#fec95c;color:#1e2a4a;font:800 11px/1 Segoe UI,Arial,sans-serif;letter-spacing:.06em;vertical-align:middle}',
  '.pdf-badge{display:inline-grid;place-items:center;flex:none;min-width:34px;height:22px;padding:0 6px;border-radius:6px;background:#dc2626;color:#fff;font:800 11px/1 Segoe UI,Arial,sans-serif;letter-spacing:.05em}',
  '.mini .glpi-badge{min-width:0;height:16px;padding:0 4px;font-size:9px;border-radius:4px}.tkmodal header .glpi-badge{margin-right:6px}',
  '.assist .mini.tk{background:#1e2a4a;border-color:#1e2a4a;color:#fff;font-weight:600}.assist .mini.tk:hover{filter:brightness(1.2);background:#1e2a4a}',
  '.assist .mini.pdfm{border-color:#f3c2c2;color:#b91c1c;font-weight:600}.assist .mini.pdfm:hover{background:#fef2f2;border-color:#dc2626}',
  '.launch{display:grid;place-items:center;font-size:0}.llogo{display:grid;place-items:center;width:40px;height:40px}.llogo svg{width:40px;height:40px;filter:drop-shadow(0 1px 1px #0003)}',
  '.panel[data-theme=dark] .acao.pdf{background:#2a1f24;border-color:#7f2a2a;color:#fecaca}.panel[data-theme=dark] .acao.glpi{background:#0f172a;border-color:#334155}',
  '.assist.escuro .mini.pdfm{background:#2a1f24;border-color:#7f2a2a;color:#fecaca}',
  '.panel[data-theme=dark] .search{background:#141a22 url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%2394a3b8%27 stroke-width=%272%27 stroke-linecap=%27round%27%3E%3Ccircle cx=%277%27 cy=%277%27 r=%275%27/%3E%3Cpath d=%27m11 11 3.5 3.5%27/%3E%3C/svg%3E") no-repeat 11px 50%}',
  // 1.19.1: lista de macros em primeiro lugar; opções escondidas atrás do ⋯; telas baixas ganham espaço
  '.mopc{min-width:38px;padding:8px 0;font-size:16px;line-height:1;font-weight:700}.mopc.on{background:#e8efff;border-color:#315cc0;color:#315cc0}.panel[data-theme=dark] .mopc.on{background:#304262;color:#cfe0ff}',
  '.mbarra[hidden]{display:none}.mbarra{padding:8px;border:1px dashed #cbd5e1;border-radius:11px;background:#ffffff99}.panel[data-theme=dark] .mbarra{border-color:#3b4a5e;background:#ffffff08}',
  '.panel{height:min(640px,calc(100vh - 110px))}',
  '@media (max-height:760px){.foot{display:none}.acoes{padding-top:8px}.acao{padding:6px 10px}.acao small{display:none}.tabs{margin-top:8px}.tab{padding:6px 4px}.head{padding:9px 12px}.hlogo{width:30px;height:30px}.hlogo svg{width:25px;height:25px}.view{padding-top:8px}}'
].join('\n');
const PANEL_CSS = "*{box-sizing:border-box}.launch{position:fixed;right:24px;bottom:24px;width:58px;height:58px;border:0;border-radius:50%;background:linear-gradient(135deg,#1e3a8a,#3976e8);color:white;font-size:25px;cursor:pointer;box-shadow:0 12px 32px #0f172a55;transition:.2s}.launch:hover{transform:translateY(-3px) scale(1.04)}.panel{position:fixed;right:24px;bottom:94px;width:390px;height:min(590px,calc(100vh - 125px));display:none;flex-direction:column;overflow:hidden;border:1px solid #cbd5e1;border-radius:17px;background:#f3f6fb;color:#243247;box-shadow:0 24px 70px #0f172a55;font:13px Segoe UI,Arial,sans-serif}.panel.open{display:flex;animation:pop .18s ease-out}@keyframes pop{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}.head{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;background:linear-gradient(120deg,#172d62,#315cc0);color:white}.brand{font-size:16px;font-weight:700}.sub{font-size:11px;opacity:.8;margin-top:3px}.close{border:0;border-radius:8px;padding:6px 9px;background:#ffffff22;color:white;cursor:pointer}.tabs{display:flex;gap:5px;padding:10px 12px 0;background:#e5ebf5}.tab{flex:1;border:0;border-radius:8px 8px 0 0;padding:10px 5px;background:transparent;color:#53647b;cursor:pointer;font-weight:600}.tab.active{background:#f3f6fb;color:#315cc0;box-shadow:inset 0 -2px #315cc0}.view{display:flex;flex:1;min-height:0;flex-direction:column;padding:12px}.search{padding:10px 12px;border:1px solid #cbd5e1;border-radius:9px;background:white;color:#243247;outline:none}.list{flex:1;min-height:0;overflow:auto;margin-top:9px;border:1px solid #d9e1ec;border-radius:10px;background:white}.macro{display:flex;align-items:center;gap:9px;padding:11px 12px;border-bottom:1px solid #edf1f6}.main{flex:1;cursor:pointer}.main b,.histrow b{display:block;color:#253650}.main small,.histrow small{display:block;margin-top:4px;color:#718096;font-size:11px}.macro:hover{background:#edf3ff}.fav{border:0;background:transparent;color:#d49b27;font-size:18px;cursor:pointer}.empty{padding:22px;text-align:center;color:#718096}.check{display:flex;gap:9px;padding:12px;border-bottom:1px solid #edf1f6;background:white}.check input{accent-color:#315cc0}.check.done span{text-decoration:line-through;color:#8290a3}.progress,.historyhead{font-size:12px;color:#60718a;margin-bottom:8px}.historyhead{display:flex;justify-content:space-between;align-items:center}.histrow{padding:11px 12px;border-bottom:1px solid #edf1f6;background:white}.histrow p{font-size:12px;color:#526178;white-space:pre-wrap;max-height:55px;overflow:hidden;margin:6px 0 0}.action{margin-top:9px;border:1px solid #cbd5e1;border-radius:8px;background:white;color:#334155;padding:8px 10px;cursor:pointer}.foot{padding:9px 12px;border-top:1px solid #d9e1ec;color:#718096;font-size:11px}.toast{position:fixed;right:24px;bottom:164px;max-width:340px;padding:11px 14px;border-radius:9px;background:#263449;color:white;box-shadow:0 8px 24px #0f172a44;opacity:0;transform:translateY(8px);pointer-events:none;transition:.2s;font:13px Segoe UI,Arial}.toast.show{opacity:1;transform:none}.toast[data-type=success]{background:#147a58}.toast[data-type=error]{background:#b93838}.toast[data-type=warn]{background:#986313}.setting{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;margin-bottom:9px;border:1px solid #d9e1ec;border-radius:10px;background:white}.setting b{display:block;color:#253650}.setting small{display:block;max-width:230px;margin-top:4px;color:#718096;line-height:1.4}.toolrow{display:flex;gap:6px;flex-wrap:wrap}.manager{flex:1}.managerrow{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 11px;border-bottom:1px solid #edf1f6}.managerinfo{min-width:0}.managerinfo b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#253650}.managerinfo small{color:#718096}.manageractions{display:flex;gap:5px}.action.primary{background:#315cc0;color:white;border-color:#315cc0}.action.danger{color:#b93838}.modalback{position:fixed;inset:0;background:#0b173b66;backdrop-filter:blur(3px);z-index:2}.editmodal{position:fixed;z-index:3;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,calc(100vw - 28px));max-height:85%;overflow:auto;padding:15px;border:1px solid #d9e1ec;border-radius:14px;background:#f7f9fc;box-shadow:0 24px 70px #0f172a55;color:#243247}.editmodal header,.editmodal footer{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}.editmodal header b{font-size:15px}.editmodal header button{border:0;background:#e5ebf5;border-radius:7px;padding:6px 9px}.editmodal label{display:block;margin:10px 0;font-size:12px;font-weight:600;color:#526178}.editmodal input,.editmodal textarea{display:block;width:100%;margin-top:5px;padding:9px 10px;border:1px solid #cbd5e1;border-radius:8px;background:white;color:#243247;font:13px Segoe UI,Arial;resize:vertical}.editmodal footer{justify-content:flex-end;margin:14px 0 0}.panel[data-theme=dark]{background:#202833;color:#d7e0ec;border-color:#3b4655}.panel[data-theme=dark] .tabs{background:#252f3c}.panel[data-theme=dark] .tab{color:#aebbd0}.panel[data-theme=dark] .tab.active{background:#303b49;color:#91b4ff;box-shadow:inset 0 -2px #668fff}.panel[data-theme=dark] .search,.panel[data-theme=dark] .list,.panel[data-theme=dark] .setting,.panel[data-theme=dark] .macro,.panel[data-theme=dark] .histrow,.panel[data-theme=dark] .check{background:#252f3b;border-color:#3b4655;color:#d7e0ec}.panel[data-theme=dark] .main b,.panel[data-theme=dark] .histrow b,.panel[data-theme=dark] .setting b,.panel[data-theme=dark] .managerinfo b{color:#e3ebf7}.panel[data-theme=dark] .main small,.panel[data-theme=dark] .histrow small,.panel[data-theme=dark] .setting small,.panel[data-theme=dark] .managerinfo small{color:#9baac0}.panel[data-theme=dark] .macro:hover{background:#303d4d}.panel[data-theme=dark] .action{background:#303b49;border-color:#4a586b;color:#dce6f5}.panel[data-theme=dark] .action.primary{background:#315cc0;color:white}.panel[data-theme=dark] .editmodal{background:#252f3b;color:#e3ebf7}.panel[data-theme=dark] .editmodal input,.panel[data-theme=dark] .editmodal textarea{background:#1b232d;color:#e3ebf7;border-color:#4a586b}.panel[data-theme=dark] .foot{border-color:#3b4655;color:#9baac0}@media(max-width:520px){.panel{left:10px;right:10px;width:auto;bottom:82px;height:calc(100vh - 100px)}.launch{right:16px;bottom:16px}}";
const WIKI_CSS = ".wiki-top{display:flex;flex-direction:column;gap:9px;flex:0 0 auto}.wiki-heading{display:flex;align-items:center;justify-content:space-between;gap:8px}.wiki-heading b{font-size:14px;color:#253650}.wiki-heading small{display:block;color:#718096;font-size:11px;margin-top:3px}.wiki-heading .action{margin:0;white-space:nowrap}.wiki-cats{display:flex;gap:6px;overflow:auto;padding:1px 0 4px}.wiki-chip{flex:0 0 auto;border:1px solid #d6dfeb;background:#fff;color:#53647b;border-radius:20px;padding:5px 10px;font-size:11px;cursor:pointer}.wiki-chip.active{background:#e8efff;border-color:#8eabef;color:#315cc0;font-weight:700}.wiki-list{margin-top:9px}.wiki-card{padding:12px;border-bottom:1px solid #edf1f6;cursor:pointer;background:#fff}.wiki-card:hover{background:#f2f6ff}.wiki-card h3{margin:6px 0;color:#253650;font-size:13px}.wiki-card p{margin:6px 0;color:#64748b;font-size:11px;line-height:1.45}.wiki-card small{color:#8794a8;font-size:10px}.wiki-category{display:inline-block;color:#315cc0;background:#eaf0ff;border-radius:5px;padding:3px 7px;font-size:10px;font-weight:700}.wiki-empty{text-align:center;padding:28px 18px;color:#718096}.wiki-empty div{font-size:30px}.wiki-empty b{color:#334155}.wiki-empty p{font-size:11px;line-height:1.5}.wiki-detail{overflow:auto;min-height:0}.wiki-back{border:0;background:transparent;color:#315cc0;font-weight:600;padding:4px 0 12px;cursor:pointer}.wiki-actions{float:right;display:flex;gap:5px}.wiki-detail h2{font-size:18px;line-height:1.3;color:#253650;margin:9px 0}.wiki-summary{color:#64748b;font-size:12px}.wiki-content{white-space:pre-wrap;overflow-wrap:anywhere;color:#34445c;font-size:13px;line-height:1.65;padding:12px 0}.wiki-tags{display:flex;gap:5px;flex-wrap:wrap}.wiki-tags span{background:#edf2f8;color:#64748b;border-radius:5px;padding:4px 7px;font-size:10px}.wiki-date{display:block;color:#94a3b8;margin-top:12px}.wiki-modal-back{position:fixed;inset:0;background:#0b173b77;backdrop-filter:blur(4px);z-index:20}.wiki-modal{position:fixed;z-index:21;left:50%;top:50%;transform:translate(-50%,-50%);width:min(510px,calc(100vw - 28px));max-height:88%;overflow:auto;padding:16px;border:1px solid #d9e1ec;border-radius:14px;background:#f7f9fc;color:#243247;box-shadow:0 24px 70px #0f172a66}.wiki-modal header,.wiki-modal footer{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}.wiki-modal header b{display:block;font-size:15px}.wiki-modal header small{display:block;color:#718096;font-size:11px;margin-top:3px}.wiki-modal header button{border:0;background:#e5ebf5;border-radius:7px;padding:6px 9px}.wiki-modal label{display:block;margin:10px 0;color:#526178;font-size:11px;font-weight:700}.wiki-modal input,.wiki-modal textarea{display:block;width:100%;margin-top:5px;padding:9px 10px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#243247;font:13px Segoe UI,Arial;resize:vertical}.wiki-grid{display:grid;grid-template-columns:1fr 1fr;gap:9px}.wiki-modal footer{justify-content:flex-end;margin:14px 0 0}\n.panel[data-theme=dark] .wiki-heading b,.panel[data-theme=dark] .wiki-card h3,.panel[data-theme=dark] .wiki-detail h2,.panel[data-theme=dark] .wiki-empty b{color:#edf3fc}.panel[data-theme=dark] .wiki-heading small,.panel[data-theme=dark] .wiki-card p,.panel[data-theme=dark] .wiki-card small,.panel[data-theme=dark] .wiki-summary,.panel[data-theme=dark] .wiki-content,.panel[data-theme=dark] .wiki-date{color:#bdc9da}.panel[data-theme=dark] .wiki-chip,.panel[data-theme=dark] .wiki-card{background:#252f3b;border-color:#3b4655;color:#d7e0ec}.panel[data-theme=dark] .wiki-card:hover{background:#303d4d}.panel[data-theme=dark] .wiki-chip.active{background:#263e68;border-color:#5579c8;color:#d2e0ff}.panel[data-theme=dark] .wiki-category{background:#263e68;color:#d2e0ff}.panel[data-theme=dark] .wiki-tags span{background:#354254;color:#d0d9e7}.panel[data-theme=dark] .wiki-modal{background:#252f3b;color:#e3ebf7;border-color:#3b4655}.panel[data-theme=dark] .wiki-modal header small,.panel[data-theme=dark] .wiki-modal label{color:#c0ccdc}.panel[data-theme=dark] .wiki-modal input,.panel[data-theme=dark] .wiki-modal textarea{background:#1b232d;color:#f1f5f9;border-color:#4a586b}.panel[data-theme=dark] .wiki-modal header button{background:#354254;color:#f1f5f9}\n@media(max-width:520px){.wiki-grid{grid-template-columns:1fr}}";
const LAYOUT_CSS = [
  // Organização do painel: uma única rolagem nas Configurações, cartões que não se sobrepõem.
  '.panel{min-height:0}',
  '.view{overflow-y:auto;overflow-x:hidden}',
  '.view.settings{gap:0}',
  '.view.settings>*{flex:none}',
  '.view.settings .manager{flex:1 1 96px;min-height:96px;max-height:none;margin:0 0 9px}',
  '.view.settings .setting{margin-bottom:9px}',
  '.view.settings .setting small{max-width:none}',
  '.foot{flex:none;position:relative;background:inherit}',
  '.toast{bottom:100px;right:36px;max-width:330px}', // avisos ficam sobre o rodapé, sem cobrir o conteúdo
  '.wiki-detail{flex:1;min-height:0;overflow:auto}',
  '.wiki-list{flex:1;min-height:0}',
  '.manager,.managerrow{background:#fff}',
  '.panel[data-theme=dark] .manager,.panel[data-theme=dark] .managerrow{background:#252f3b;border-color:#3b4655}',
  '.panel[data-theme=dark] .action.danger{color:#ff9b9b}',
  '.panel[data-theme=dark] .fav{color:#e6b44a}',
  '.tab{font-size:12px;padding:10px 3px}',
  '.sum-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none;margin-bottom:9px}.sum-top b{display:block;font-size:14px;color:#253650}.sum-top small{display:block;margin-top:3px;color:#718096;font-size:11px}.sum-top .action{margin:0;white-space:nowrap}',
  '.sum-body{flex:1;min-height:0;overflow:auto}.sum-card{padding:10px 12px;margin-bottom:8px;border:1px solid #d9e1ec;border-radius:10px;background:#fff}.sum-card h4{margin:0 0 6px;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#315cc0}.sum-card ul{margin:0;padding-left:16px}.sum-card li{margin:3px 0;line-height:1.45;color:#34445c;overflow-wrap:anywhere}',
  '.sum-actions{display:flex;gap:6px;flex-wrap:wrap;padding-bottom:4px}',
  'details.sum-card>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between}details.sum-card>summary::-webkit-details-marker{display:none}details.sum-card>summary::after{content:"▾";color:#94a3b8;font-size:12px}details.sum-card:not([open])>summary::after{content:"▸"}details.sum-card:not([open])>summary h4{margin:0}details.sum-card:not([open]){padding-top:8px;padding-bottom:8px}',
  '.sum-curto{border-color:#8eabef;background:#f5f8ff}.sum-curto p{margin:0;line-height:1.55;color:#243247;font-size:13px}.sum-met{margin-top:6px;font-size:11px;color:#64748b}',
  '.panel[data-theme=dark] .sum-curto{background:#243248;border-color:#4a6aa8}.panel[data-theme=dark] .sum-curto p{color:#e3ebf7}.panel[data-theme=dark] .sum-met{color:#9baac0}',
  '.action.pulsa{background:#d97706!important;border-color:#d97706!important;color:#fff!important;animation:pulso 1.2s infinite}',
  '.sum-chk{display:flex;align-items:center;gap:6px;margin:6px 0;font-size:12px;color:#526178;cursor:pointer}.sum-chk input{accent-color:#315cc0}',
  '.panel[data-theme=dark] .sum-chk{color:#c0ccdc}',
  '.sum-lbl{display:block;margin:6px 0;font-size:11px;font-weight:700;color:#526178}.sum-in{display:block;width:100%;margin-top:4px;padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#243247;font:12px Segoe UI,Arial,sans-serif;resize:vertical}',
  '.panel[data-theme=dark] .sum-lbl{color:#c0ccdc}.panel[data-theme=dark] .sum-in{background:#1b232d;color:#f1f5f9;border-color:#4a586b}',
  '.sug-nota{font-size:11px;color:#718096;margin:-2px 0 7px}.sug{display:block;width:100%;text-align:left;margin:0 0 6px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:9px;background:#f7f9fc;color:#243247;cursor:pointer;font:inherit}.sug:hover{background:#e8efff;border-color:#8eabef}.sug b{display:block;font-size:12px;color:#315cc0}.sug span{display:block;margin-top:3px;font-size:12px;line-height:1.4;color:#475569;overflow-wrap:anywhere}',
  '.panel[data-theme=dark] .sug-nota{color:#bdc9da}.panel[data-theme=dark] .sug{background:#2d3948;border-color:#4a586b;color:#e3ebf7}.panel[data-theme=dark] .sug:hover{background:#34445a;border-color:#6d8fe0}.panel[data-theme=dark] .sug b{color:#a9c4ff}.panel[data-theme=dark] .sug span{color:#d0dae8}',
  '.panel[data-theme=dark] .sum-top b{color:#edf3fc}.panel[data-theme=dark] .sum-top small{color:#bdc9da}.panel[data-theme=dark] .sum-card{background:#252f3b;border-color:#3b4655}.panel[data-theme=dark] .sum-card h4{color:#91b4ff}.panel[data-theme=dark] .sum-card li{color:#d7e0ec}',
  '.panel[data-theme=dark] .empty{color:#9baac0}',
  '.tab[data-tab=settings]{flex:0 0 44px}',
  '.hat{display:none;position:absolute;left:-1px;top:-11px;width:48px;height:25px;pointer-events:none;filter:drop-shadow(0 2px 2px #0005)}.launch.natal .hat{display:block}.launch{position:fixed}.badge{position:absolute;top:-4px;right:-4px;min-width:22px;height:22px;padding:0 5px;border-radius:11px;background:#64748b;color:#fff;font:700 11px/22px Segoe UI,Arial,sans-serif;text-align:center;box-shadow:0 2px 6px #0006}.badge[hidden]{display:none}.badge.warn{background:#d1383d;animation:pulso 1.2s infinite}@keyframes pulso{50%{transform:scale(1.18)}}',
  '.chips{display:flex;flex-wrap:wrap;gap:6px}.chipc{border:1px solid #cbd5e1;border-radius:20px;padding:5px 10px;background:#f7f9fc;color:#243247;cursor:pointer;font:12px Segoe UI,Arial,sans-serif;max-width:100%}.chipc b{color:#315cc0;margin-right:5px}.chipc:hover{background:#e8efff;border-color:#8eabef}',
  '.panel[data-theme=dark] .chipc{background:#2d3948;border-color:#4a586b;color:#e3ebf7}.panel[data-theme=dark] .chipc b{color:#a9c4ff}.panel[data-theme=dark] .chipc:hover{background:#34445a}',
  '.palback{position:fixed;inset:0;z-index:30;background:transparent}.pal{position:fixed;z-index:31;left:50%;bottom:150px;transform:translateX(-50%);width:min(520px,calc(100vw - 30px));padding:10px;border:1px solid #cbd5e1;border-radius:14px;background:#f7f9fc;box-shadow:0 24px 70px #0f172a77;font:13px Segoe UI,Arial,sans-serif;color:#243247}',
  '.palin{display:block;width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#243247;font:14px Segoe UI,Arial,sans-serif;outline:none}.pallist{margin-top:8px;max-height:280px;overflow:auto}',
  '.palrow{display:block;width:100%;text-align:left;margin:0 0 4px;padding:8px 10px;border:1px solid transparent;border-radius:9px;background:transparent;color:#243247;cursor:pointer;font:inherit}.palrow b{display:block}.palrow small{display:block;margin-top:2px;color:#718096;font-size:11px}.palrow.sel,.palrow:hover{background:#e8efff;border-color:#8eabef}',
  '.panel[data-theme=dark]~.pal{background:#252f3b;border-color:#3b4655;color:#e3ebf7}.panel[data-theme=dark]~.pal .palin{background:#1b232d;color:#f1f5f9;border-color:#4a586b}.panel[data-theme=dark]~.pal .palrow{color:#e3ebf7}.panel[data-theme=dark]~.pal .palrow small{color:#bdc9da}.panel[data-theme=dark]~.pal .palrow.sel,.panel[data-theme=dark]~.pal .palrow:hover{background:#34445a;border-color:#6d8fe0}',
  '#view.settings .setting .sum-in{margin-top:6px}'
].join('\n');

function initUI() {
  host = document.createElement('div');
  host.id = 'zeus-interact-host';
  host.style.cssText = 'position:fixed;z-index:2147483647;right:0;bottom:0;display:none';
  root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  estiloEl = style;
  style.textContent = PANEL_CSS + '\n' + WIKI_CSS + '\n' + LAYOUT_CSS + '\n' + EXTRA_CSS + '\n' + MACROS_CSS + '\n' + ASSIST_CSS + '\n' + REFINAR_CSS + '\n' + CHAMADO_CSS + '\n' + POLISH_CSS;
  panel = document.createElement('section');
  panel.className = 'panel';
  panel.innerHTML = '<header class="head"><div class="hbrand"><span class="hlogo">' + LOGO_SVG + '</span><div><div class="brand">Interact Releases</div><div class="sub">Atendimento TJMA<span class="ver">v' + VERSAO + '</span></div></div></div><div class="hbtns"><button class="hbtn" id="tema" title="Alternar tema claro/escuro">' + (theme === 'dark' ? '☀️' : '🌙') + '</button><button class="hbtn" id="leit" title="Modo leitura (Alt+L)">📖</button><button class="close" id="close">✕</button></div></header>' +
    '<div class="acoes"><button class="acao glpi" id="tkbtn" title="Abrir chamado no GLPI (Alt+G)">' + GLPI_BADGE + '<span><b>Abrir chamado</b><small>Alt+G</small></span></button><button class="acao pdf" id="pdfbtn" title="Exportar a conversa aberta em PDF (Alt+P)"><span class="pdf-badge" aria-hidden="true">PDF</span><span><b>Exportar chat</b><small>Alt+P</small></span></button></div>' +
    '<nav class="tabs"><button class="tab active" data-tab="macros">Macros</button><button class="tab" data-tab="wiki">Wiki</button><button class="tab" data-tab="resumo">Resumo</button><button class="tab" data-tab="settings" title="Configurações">⚙️</button></nav>' +
    '<main class="view" id="view"></main>' +
    '<footer class="foot"><span><kbd>Alt+Z</kbd>painel</span><span><kbd>/</kbd>macros</span><span><kbd>Alt+R</kbd>refinar</span><span><kbd>Alt+G</kbd>GLPI</span><span><kbd>Alt+P</kbd>PDF</span><span><kbd>Alt+C</kbd>lista</span></footer>';
  toast = document.createElement('div');
  toast.className = 'toast';
  launch = document.createElement('button');
  launch.className = 'launch';
  launch.innerHTML = '<span class="llogo">' + LOGO_SVG + '</span><span class="badge" hidden></span><svg class="hat" viewBox="14 -4 104 54" aria-hidden="true"><defs><linearGradient id="hr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ef4444"/><stop offset="1" stop-color="#b91c1c"/></linearGradient></defs><g transform="rotate(-14 50 30)"><path d="M26 34C28 14 44 4 60 6C76 8 86 20 90 34Z" fill="url(#hr)"/><path d="M60 6C74 2 90 8 100 22C104 28 108 30 108 30C102 32 98 30 94 28C92 20 76 8 60 6Z" fill="#dc2626"/><rect x="20" y="30" width="76" height="15" rx="7.5" fill="#fff" stroke="#cbd5e1" stroke-width="1.6"/><circle cx="108" cy="30" r="8" fill="#fff" stroke="#cbd5e1" stroke-width="1.6"/></g></svg>';
  launch.title = 'Abrir Interact Releases (Alt+Z)';
  launch.addEventListener('click', () => toggle());
  panel.querySelector('#close').addEventListener('click', () => toggle(false));
  panel.querySelector('#leit').addEventListener('click', alternarLeitura);
  panel.querySelector('#tema').addEventListener('click', () => { theme = theme === 'dark' ? 'light' : 'dark'; write(K.theme, theme); applyPageTheme(); panel.querySelector('#tema').textContent = theme === 'dark' ? '☀️' : '🌙'; if (tab === 'settings' && opened) renderSettings(); });
  panel.querySelector('#tkbtn').addEventListener('click', abrirJanelaChamado);
  panel.querySelector('#pdfbtn').addEventListener('click', exportarPdfRapido);
  panel.querySelector('#leit').classList.toggle('on', !!cfg.leitura);
  panel.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
  root.append(style, launch, panel, toast);
  document.body.append(host);
  panel.dataset.theme = theme;
  aplicarNatal();
}

function aplicarNatal() { if (launch) launch.classList.toggle('natal', !!cfg.natal); }

function atalho(e) {
  if (!emAtendimento()) return;
  const key = String(e.key || '').toLowerCase();
  const isZ = key === 'z' || e.code === 'KeyZ';
  const isM = key === 'm' || e.code === 'KeyM';
  if (e.altKey && isZ) {
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation?.(); alternar();
  } else if (e.ctrlKey && e.shiftKey && isM) {
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation?.(); tab = 'macros'; toggle(true);
    setTimeout(() => search?.focus(), 40);
  } else if (e.altKey && !e.ctrlKey && !e.shiftKey && (key === 'r' || e.code === 'KeyR') && cfg.refinar) {
    e.preventDefault(); e.stopPropagation(); abrirRefinar();
  } else if (e.altKey && !e.ctrlKey && !e.shiftKey && (key === 'g' || e.code === 'KeyG')) {
    e.preventDefault(); e.stopPropagation(); abrirJanelaChamado();
  } else if (e.altKey && !e.ctrlKey && !e.shiftKey && (key === 'p' || e.code === 'KeyP')) {
    e.preventDefault(); e.stopPropagation(); exportarPdfRapido();
  } else if (e.altKey && !e.ctrlKey && !e.shiftKey && (key === 'c' || e.code === 'KeyC')) {
    e.preventDefault(); e.stopPropagation(); alternarChamadas();
  } else if (e.altKey && !e.ctrlKey && !e.shiftKey && (key === 'l' || e.code === 'KeyL')) {
    e.preventDefault(); e.stopPropagation(); alternarLeitura();
  } else if (key === 'escape' && opened) {
    // Esc dentro de uma janela de edição ou numa busca com texto é tratado por elas, não fecha o painel
    const alvo = typeof e.composedPath === 'function' ? e.composedPath()[0] : null;
    if (root && root.querySelector('.editmodal,.wiki-modal')) return;
    if (alvo && alvo.classList && alvo.classList.contains('search') && alvo.value) return;
    e.preventDefault(); toggle(false);
  }
}

function ligarAtalhosNosFrames() {
  for (const w of frames()) {
    if (ehTopo(w)) continue;
    try {
      const d = w.document;
      if (!d) continue;
      // addEventListener com a mesma função não duplica; refazer a cada ciclo garante que o editor GWT
      // (que reescreve o documento do iframe e apaga os listeners) continue respondendo.
      d.addEventListener('keydown', atalho, true);
      d.addEventListener('pointerdown', cliqueFora, true);
      d.addEventListener('pointerdown', prepararAudio, true);
      d.addEventListener('keydown', prepararAudio, true);
      d.addEventListener('keydown', teclaBarra, true);
      w.addEventListener('keydown', teclaBarra, true);
    } catch (_) {}
  }
}

// Mostra o painel apenas na tela de atendimento (nunca no login).
function sincronizarVisibilidade() {
  const ok = emAtendimento();
  const alvo = ok ? 'block' : 'none';
  if (host.style.display !== alvo) host.style.display = alvo;
  if (!ok && opened) toggle(false);
}

function manutencao() {
  sincronizarVisibilidade();
  ligarAtalhosNosFrames();
  applyPageTheme();
  aplicarContraste();
  aplicarOcultos();
  try { aplicarChamadas(); } catch (_) {}
  try { posicionarLaunch(); } catch (_) {}
  try { posicionarAssist(); } catch (_) {}
  try { posicionarRefinar(); ligarCorretorDoNavegador(); } catch (_) {}
}

async function start() {
  await defaults();
  try { migrar(); } catch (_) {}
  if (!document.body) return;
  purgarLocal();
  initUI();
  document.addEventListener('keydown', atalho, true);
  window.addEventListener('keydown', atalho, true);
  document.addEventListener('pointerdown', cliqueFora, true);
  document.addEventListener('pointerdown', prepararAudio, true);
  document.addEventListener('keydown', prepararAudio, true);
  let t = null;
  const agendar = () => { clearTimeout(t); t = setTimeout(manutencao, 200); };
  new MutationObserver(agendar).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(manutencao, 1500); // mudanças dentro dos frames (novas mensagens) não disparam o observer do topo
  setInterval(monitorar, 4000); // alerta de cliente aguardando
  manutencao();
  // Atalho registrado no navegador (manifest.commands): funciona mesmo com o foco dentro de um frame do Interact.
  try {
    api?.onMessage?.addListener(msg => {
      if (msg && msg.type === 'zeus-toggle' && emAtendimento()) alternar();
    });
  } catch (_) {}
  console.info('[Interact Releases] carregado');
}
start();
})();
