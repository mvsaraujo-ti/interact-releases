/**
 * Interact Releases — GLPI (formulários "Registre sua Requisição" / Incidente)
 *
 * Preenche o formulário com o rascunho que o usuário preparou no Interact Releases (aba Resumo → "Abrir no GLPI e preencher").
 *  - Só age quando existe um rascunho recente (até 30 min) guardado localmente pela extensão; depois de usar, apaga.
 *  - Preenche: título, descrição e telefone; coloca a matrícula no campo de busca e aperta "Buscar no Sentinela";
 *    e, se o usuário deixou ligado, marca "Atribuir para mim mesmo? Sim".
 *  - NÃO clica em Enviar: o usuário revisa e envia.
 *  - Nada é enviado para fora do navegador.
 */
(() => {
'use strict';
if (window.__ZEUS_GLPI__) return;
window.__ZEUS_GLPI__ = true;

const CHAVE = 'zeus_glpi_pendente', VALIDADE = 5 * 60 * 1000, LIMITE = 25000;
const arm = globalThis.chrome?.storage?.local || globalThis.browser?.storage?.local;
if (!arm) return;

const norm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function setValor(el, v) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

// acha o campo pelo texto do rótulo (não depende de ids que mudam)
function porRotulo(re) {
  // formulário nativo do GLPI: cada pergunta é um bloco [data-glpi-form-renderer-question] com o título num <h3>
  const sel0 = 'input:not([type=radio]):not([type=checkbox]):not([type=hidden]):not([type=file]), textarea, select';
  for (const b of document.querySelectorAll('[data-glpi-form-renderer-question]')) {
    const tit = b.querySelector('h1, h2, h3, h4, h5, h6, label, legend');
    if (!tit || !re.test(norm(tit.textContent))) continue;
    const el = b.querySelector(sel0);
    if (el || b.querySelector('iframe')) return { el, raiz: b };
  }
  for (const l of document.querySelectorAll('label, legend, .form-label')) {
    if (!re.test(norm(l.textContent))) continue;
    const sel = 'input:not([type=radio]):not([type=checkbox]):not([type=hidden]):not([type=file]), textarea, select';
    if (l.htmlFor) { const el = document.getElementById(l.htmlFor); if (el) return { el, raiz: l.parentElement }; }
    let raiz = l.parentElement;
    for (let i = 0; i < 4 && raiz; i++, raiz = raiz.parentElement) {
      const el = raiz.querySelector(sel);
      if (el || raiz.querySelector('iframe')) return { el, raiz };
    }
  }
  return null;
}

function preencherEditor(raiz, texto) {
  const ifr = raiz.querySelector('iframe.tox-edit-area__iframe, iframe[id$="_ifr"], iframe');
  const body = ifr && ifr.contentDocument && ifr.contentDocument.body;
  if (!body || !(body.classList.contains('mce-content-body') || body.isContentEditable)) return false; // editor ainda não iniciou
  const html = texto.split('\n').map(l => l ? '<p>' + esc(l) + '</p>' : '<p><br></p>').join('');
  body.innerHTML = html;
  try { body.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' })); } catch (_) {}
  try { body.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: ' ' })); } catch (_) {}
  const ta = raiz.querySelector('textarea');
  if (ta) setValor(ta, html);
  return true;
}

let avisoEl = null;
function aviso(linhas, tipo, botao, fixo) {
  if (avisoEl) avisoEl.remove();
  const d = document.createElement('div');
  avisoEl = d;
  d.setAttribute('data-zeus-glpi', '');
  d.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483647;max-width:380px;padding:12px 14px;border-radius:10px;color:#fff;font:13px/1.45 Segoe UI,Arial,sans-serif;box-shadow:0 10px 30px #0006;white-space:pre-line;background:' + (tipo === 'warn' ? '#986313' : tipo === 'info' ? '#315cc0' : '#147a58');
  const t = document.createElement('div'); t.textContent = linhas.join('\n'); d.append(t);
  if (botao) {
    const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = botao.rotulo;
    bt.style.cssText = 'margin-top:8px;padding:5px 10px;border:0;border-radius:7px;cursor:pointer;font:inherit';
    bt.addEventListener('click', e => { e.stopPropagation(); botao.acao(); bt.textContent = 'Copiado!'; });
    d.append(bt);
  }
  d.addEventListener('click', () => d.remove());
  document.body.append(d);
  if (!fixo) setTimeout(() => d.remove(), 20000);
}

// campo de busca do Sentinela do REQUERENTE (a tela tem outra busca igual em "Adicionar observadores": essa nunca é usada)
const blocoDe = el => el && el.closest('[data-glpi-form-renderer-question]');
const tituloDe = b => { const t = b && b.querySelector('h1, h2, h3, h4, h5, h6, label, legend'); return t ? norm(t.textContent) : ''; };
function campoBusca() {
  const todos = [...document.querySelectorAll('input:not([type=hidden]):not([type=radio]):not([type=checkbox]):not([type=file])')]
    .filter(el => { const ph = norm(el.getAttribute('placeholder')); return /cpf/.test(ph) && /matricula/.test(ph); });
  const req = todos.find(el => /^requerente\b/.test(tituloDe(blocoDe(el))));
  if (req) return req;
  return todos.find(el => !/observador/.test(tituloDe(blocoDe(el)))) || null;
}
function botaoBusca(campo) {
  if (!campo) return null;
  const eh = x => /buscar no sentinela/.test(norm(x.textContent));
  const bloco = blocoDe(campo);
  if (bloco) {
    const b = bloco.querySelector('button.tjma-btn-sentinela');
    if (b) return b;
    for (const x of bloco.querySelectorAll('button, a, [role=button]')) if (eh(x)) return x;
  }
  let e = campo.parentElement;
  for (let i = 0; i < 4 && e; i++, e = e.parentElement) { // botão ao lado do campo
    const b = e.querySelector('button.tjma-btn-sentinela') || [...e.querySelectorAll('button, a, [role=button]')].find(eh);
    if (b) return b;
  }
  return null;
}
// texto atual do "local de atendimento" (muda quando o Sentinela carrega a localização do requerente)
function textoLocal() {
  const c = porRotulo(/local de atendimento/);
  if (!c) return null;
  try {
    const sel = c.el && c.el.tagName === 'SELECT' ? c.el : (c.raiz && c.raiz.querySelector('select'));
    const t = sel ? [...sel.selectedOptions].map(o => o.textContent.trim()).join('|') : '';
    const r = c.raiz && c.raiz.querySelector('.select2-selection__rendered, .ts-control, [class*=rendered]');
    return t + '#' + (r ? r.textContent.trim() : '');
  } catch (_) { return null; }
}
// o requerente foi preenchido pelo Sentinela quando o seletor deixa de estar vazio
function requerentePreenchido() {
  const c = porRotulo(/^requerente\b/);
  const sel = c && c.raiz && c.raiz.querySelector('select');
  if (!sel) return false;
  const o = sel.options[sel.selectedIndex];
  return !!(sel.value && o && !/^-+$/.test(o.textContent.trim()));
}
function marcarSim(re) {
  for (const b of document.querySelectorAll('[data-glpi-form-renderer-question]')) {
    const tit = b.querySelector('h1, h2, h3, h4, h5, h6, label, legend');
    if (!tit || !re.test(norm(tit.textContent))) continue;
    for (const r of b.querySelectorAll('input[type=radio]')) {
      const lb = r.closest('label') || (r.id && b.querySelector('label[for="' + CSS.escape(r.id) + '"]'));
      const t = norm((lb && lb.textContent) || r.value);
      if (/^(sim|yes|1)$/.test(t.trim())) { if (!r.checked) r.click(); return r.checked; }
    }
  }
  return false;
}

const textoPagina = () => { try { return norm(document.body.innerText || ''); } catch (_) { return ''; } };
const buscaExpirou = () => /busca expirou/.test(textoPagina());

// digita como uma pessoa: tecla a tecla, para que qualquer escuta de teclado/entrada do campo perceba
function digitar(el, valor) {
  try { clicarCompleto(el); el.focus(); el.select && el.select(); } catch (_) {}
  setValor(el, '');
  let acum = '';
  for (const ch of String(valor)) {
    const k = { key: ch, code: /\d/.test(ch) ? 'Digit' + ch : '', bubbles: true, cancelable: true };
    el.dispatchEvent(new KeyboardEvent('keydown', k));
    el.dispatchEvent(new KeyboardEvent('keypress', k));
    try { el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: ch })); } catch (_) {}
    acum += ch;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, acum);
    try { el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch })); } catch (_) { el.dispatchEvent(new Event('input', { bubbles: true })); }
    el.dispatchEvent(new KeyboardEvent('keyup', k));
  }
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
function apertarEnter(el) {
  try { el.focus(); } catch (_) {}
  for (const t of ['keydown', 'keypress', 'keyup']) el.dispatchEvent(new KeyboardEvent(t, { bubbles: true, cancelable: true, key: 'Enter', code: 'Enter', keyCode: 13, which: 13 }));
}
// sequência completa de um clique (ponteiro, mouse e click)
function clicarCompleto(el) {
  const o = { bubbles: true, cancelable: true, view: window, button: 0 };
  const ev = (t, ponteiro) => { try { el.dispatchEvent(ponteiro ? new PointerEvent(t, { ...o, pointerType: 'mouse', isPrimary: true }) : new MouseEvent(t, o)); } catch (_) {} };
  ['pointerover', 'mouseover', 'pointerdown', 'mousedown'].forEach(t => ev(t, t.startsWith('pointer')));
  try { el.focus(); } catch (_) {}
  ['pointerup', 'mouseup'].forEach(t => ev(t, t.startsWith('pointer')));
  try { el.click(); } catch (_) { ev('click', false); }
}
function destacar(el) {
  try {
    el.scrollIntoView({ block: 'center' });
    el.style.outline = '4px solid #f59e0b'; el.style.outlineOffset = '3px';
    el.focus();
    setTimeout(() => { el.style.outline = ''; el.style.outlineOffset = ''; }, 20000);
  } catch (_) {}
}

(async () => {
  let dados;
  try { dados = (await arm.get(CHAVE))[CHAVE]; } catch (_) { return; }
  if (!dados) return;
  const idade = Date.now() - (dados.criadoEm || 0);
  if (!dados.criadoEm || idade > VALIDADE) { try { await arm.remove(CHAVE); } catch (_) {} return; }
  // o rascunho só vale para a aba que o botão da extensão abriu (endereço com #zeus=<código>);
  // sem o código, só aceita se for recém-criado (caso o GLPI tire o #). Abrir o formulário por conta própria nunca é preenchido.
  const m = location.hash.match(/zeus=([a-z0-9]+)/i);
  const daAba = m && dados.token && m[1] === dados.token;
  if (!daAba && !(idade < 15000 && !m)) { if (idade > 120000) { try { await arm.remove(CHAVE); } catch (_) {} } return; }

  const feito = {};
  const t0 = Date.now();
  const sent = { n: 0, ult: 0, vis: 0, exp0: false, expVisto: false, fim: '', p1: 0 }; // estado da busca no Sentinela
  let verificado = false;
  const diag = [];
  const marca = t => diag.push(((Date.now() - t0) / 1000).toFixed(1) + ' s · ' + t);

  const preencher = () => {
    if (!feito.atribuir && dados.atribuir && marcarSim(/atribuir para mim/)) feito.atribuir = true;
    if (!feito.titulo && dados.titulo) {
      const c = porRotulo(/^titulo\b/);
      if (c && c.el && c.el.tagName !== 'SELECT') { setValor(c.el, String(dados.titulo).slice(0, 250)); feito.titulo = true; }
    }
    if (!feito.telefone && dados.telefone) {
      const c = porRotulo(/telefone para contato/);
      if (c && c.el) { setValor(c.el, dados.telefone); feito.telefone = true; }
    }
    if (!feito.descricao && dados.descricao) {
      const c = porRotulo(/^descricao/);
      if (c && c.raiz && preencherEditor(c.raiz, String(dados.descricao).slice(0, LIMITE))) feito.descricao = true;
    }
  };
  // depois que o Sentinela mexe no formulário, confere se nada foi apagado e refaz o que sumiu
  const conferir = () => {
    const t = porRotulo(/^titulo\b/), f = porRotulo(/telefone para contato/), d = porRotulo(/^descricao/);
    if (dados.titulo && t && t.el && !t.el.value) feito.titulo = false;
    if (dados.telefone && f && f.el && !f.el.value) feito.telefone = false;
    try { const b = d && d.raiz.querySelector('iframe').contentDocument.body; if (dados.descricao && b && !b.innerText.trim()) feito.descricao = false; } catch (_) {}
    preencher();
  };

  // Sentinela: a busca recusa clique/Enter de script. Na versão pública a extensão só deixa a matrícula no campo
  // e o atendente aperta Enter (ou clica em 🔍).
  const pedirEnter = () => Promise.resolve({ ok: false, erro: 'MANUAL' });
  const promptManual = (campo, bt, motivo) => {
    if (sent.promptado) return;
    sent.promptado = true;
    try { campo.scrollIntoView({ block: 'center' }); campo.focus(); campo.select && campo.select(); } catch (_) {}
    if (bt) destacar(bt);
    aviso(['Interact Releases: a matrícula ' + (campo.value || dados.matricula) + ' está no campo do Sentinela. Aperte Enter (ou clique em 🔍) para trazer Requerente e Local.' + (motivo ? ' — ' + motivo + '.' : '')], 'info', null, true);
  };
  const buscar = () => {
    if (!dados.matricula || sent.fim === 'ok') return;
    const campo = campoBusca(), bt = botaoBusca(campo);
    const agora = Date.now();
    if (!campo) { if (agora - t0 > 15000 && !sent.fim) { sent.fim = 'sem-campo'; marca('campo de busca do requerente não encontrado'); } return; }
    if (requerentePreenchido()) { if (sent.fim !== 'ok') { sent.fim = 'ok'; sent.okEm = agora; marca('requerente carregado'); } return; }
    const mat = String(dados.matricula).replace(/\D/g, '') || String(dados.matricula);
    if (!campo.value) setValor(campo, mat);
    if (document.readyState !== 'complete' || agora - t0 < 1200) return;
    // modo manual (busca automática desligada ou depuração indisponível): só prepara o campo e pede o Enter
    if (!dados.auto || sent.manual) { promptManual(campo, bt, sent.motivo); return; }
    // modo automático: Enter via depuração, até 3 tentativas, 6 s entre elas
    if (sent.ocupado) return;
    if ((sent.autoN || 0) >= 3) { sent.manual = true; sent.motivo = 'a busca automática não respondeu'; marca('3 tentativas automáticas sem requerente'); promptManual(campo, bt, sent.motivo); return; }
    if (sent.autoUlt && agora - sent.autoUlt < 6000) return;
    sent.ocupado = true; sent.autoN = (sent.autoN || 0) + 1; sent.autoUlt = agora;
    try { campo.focus(); campo.select && campo.select(); } catch (_) {}
    marca('tentativa automática ' + sent.autoN + ' (Enter via depuração)');
    pedirEnter().then(r => {
      sent.ocupado = false;
      if (r && r.ok) { marca('Enter real enviado'); return; }
      marca('depuração não funcionou: ' + ((r && r.erro) || '?'));
      if (r && (r.erro === 'ATTACH' || r.erro === 'SEM_BG' || r.erro === 'SEM_DEBUGGER' || r.erro === 'SEM_RESPOSTA')) { sent.manual = true; sent.motivo = ''; }
    });
  };
  const localFeito = () => true;

  const textoDiag = () => {
    const campo = campoBusca();
    const req = (performance.getEntriesByType('resource') || []).filter(r => r.startTime >= sent.p1 - 50).slice(0, 25).map(r => { let u = r.name; try { const x = new URL(r.name); u = x.origin + x.pathname; } catch (_) {} return '  ' + r.initiatorType + ' ' + u + ' ' + Math.round(r.duration) + 'ms'; });
    return ['Interact Releases (GLPI) · diagnóstico da busca no Sentinela', ...diag, 'campo: placeholder="' + (campo && campo.getAttribute('placeholder')) + '" bloco="' + tituloDe(blocoDe(campo)) + '" valor com ' + (campo ? campo.value.length : 0) + ' dígitos',
      'aba em foco: ' + document.hasFocus() + ' · visibilidade: ' + document.visibilityState, 'requisições depois da 1ª tentativa:', ...(req.length ? req : ['  (nenhuma)'])].join('\n');
  };

  const esperados = ['titulo', 'descricao'].concat(dados.telefone ? ['telefone'] : [], dados.atribuir ? ['atribuir'] : []);
  const timer = setInterval(async () => {
    try { preencher(); buscar(); } catch (_) {}

    if (sent.fim === 'ok' && !verificado) { verificado = true; try { conferir(); } catch (_) {} }
    if (sent.fim === 'ok' && !sent.reconf) { sent.reconf = true; setTimeout(() => { try { conferir(); } catch (_) {} }, 2500); } // o Sentinela mexe no formulário: refaz o que sumir
    // termina quando tudo foi preenchido e o requerente carregou (ou, sem o seu Enter, depois de 100 s)
    const tudo = esperados.every(k => feito[k]) && (!dados.matricula || sent.fim === 'ok' || sent.fim === 'sem-campo');
    if (!tudo && Date.now() - t0 < 100000) return;
    clearInterval(timer);
    try { await arm.remove(CHAVE); } catch (_) {} // uso único
    const nomes = { titulo: 'título', descricao: 'descrição', telefone: 'telefone', atribuir: '"Atribuir para mim mesmo: Sim"' };
    const ok = esperados.filter(k => feito[k]).map(k => nomes[k]), falta = esperados.filter(k => !feito[k]).map(k => nomes[k]);
    if (dados.matricula && sent.fim === 'ok') ok.push('requerente (Sentinela)');
    const linhas = ['Interact Releases preencheu: ' + (ok.join(', ') || 'nada') + '.'];
    if (falta.length) linhas.push('Não achei: ' + falta.join(', ') + '. Preencha à mão.');
    let alerta = falta.length > 0, botao = null;
    if (dados.matricula && sent.fim !== 'ok') {
      const campo = campoBusca();
      if (campo) { alerta = sent.manual; linhas.push('Falta só o Sentinela: com o cursor no campo (matrícula ' + (campo.value || dados.matricula) + '), aperte Enter.' + (sent.manual && sent.motivo ? ' (' + sent.motivo + ')' : '')); }
      else { alerta = true; linhas.push('Não achei o campo de busca do Requerente. Digite a matrícula e busque à mão.'); }
      botao = { rotulo: 'Copiar diagnóstico', acao: () => { try { navigator.clipboard.writeText(textoDiag()); } catch (_) {} } };
    }
    linhas.push('Revise tudo e envie. A extensão não envia nada.');
    aviso(linhas, alerta ? 'warn' : 'ok', botao, !!botao);
  }, 500);
})();
})();
