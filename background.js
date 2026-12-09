// Interact Releases — service worker
// Recebe o atalho registrado no navegador (Alt+Z por padrão) e avisa a aba ativa.
// Isso funciona mesmo quando o foco está dentro de um frame do Interact.
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-zeus') return;
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab && tab.id != null) await chrome.tabs.sendMessage(tab.id, { type: 'zeus-toggle' });
  } catch (_) { /* aba sem a extensão (outra página): ignora */ }
});

// ---------- PDF da conversa ----------
// O Interact roda numa janela sem barra de ferramentas; o download feito ali aparece solto no canto da tela.
// O content script manda o PDF para cá e a extensão abre uma aba normal (em segundo plano) que faz o download e se fecha.
const pdfs = new Map();
chrome.runtime.onMessage.addListener((msg, sender, responder) => {
  if (!msg || typeof msg.type !== 'string') return false;
  if (msg.type === 'zeus-baixar') {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    pdfs.set(id, { nome: String(msg.nome || 'conversa.pdf'), dados: String(msg.dados || '') });
    setTimeout(() => pdfs.delete(id), 120000);
    chrome.tabs.create({ url: chrome.runtime.getURL('baixar.html#' + id), active: false })
      .then(() => responder({ ok: true }), () => { pdfs.delete(id); responder({ ok: false }); });
    return true; // resposta assíncrona
  }
  if (msg.type === 'zeus-pegar-pdf') {
    const p = pdfs.get(msg.id);
    pdfs.delete(msg.id);
    responder(p || null);
    return false;
  }
  return false;
});

// ---------- Chamado no GLPI ----------
// 1º caminho: a ponte da extensão "TJMA - Automação GLPI" (ID fixo no Chrome/Edge). Ela abre o formulário ao lado da
//    aba do Interact e preenche título, telefone, descrição e o campo do Sentinela. A busca no Sentinela só roda com
//    Enter/clique de verdade do atendente (clique por script é recusado), então a extensão não tenta clicar.
// 2º caminho (sem a ponte): a extensão guarda o rascunho e abre o formulário ele mesmo, numa aba ao lado.
const PONTE_ID = 'hoikdneklpjkibbfckiemgafmcgnacci';
const PONTE = { api: 'tjma-glpi' };
const FORM = { req: 'https://atendimento.tjma.jus.br/Form/Render/36', inc: 'https://atendimento.tjma.jus.br/Form/Render/33' };
const falarPonte = msg => new Promise(res => {
  try {
    chrome.runtime.sendMessage(PONTE_ID, { ...PONTE, ...msg }, r => { const e = chrome.runtime.lastError; res(e ? { ok: false, erro: 'SEM_PONTE', detalhe: e.message } : (r || { ok: false, erro: 'SEM_RESPOSTA' })); });
  } catch (e) { res({ ok: false, erro: 'SEM_PONTE', detalhe: String(e && e.message || e) }); }
});
chrome.runtime.onMessage.addListener((msg, sender, responder) => {
  if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('zeus-glpi')) return false;
  (async () => {
    if (msg.type === 'zeus-glpi-ping') { responder(await falarPonte({ acao: 'ping' })); return; }
    if (msg.type !== 'zeus-glpi-abrir') { responder({ ok: false, erro: 'TIPO' }); return; }
    const d = msg.dados || {}, aba = sender.tab;
    if (msg.usarPonte) {
      const r = await falarPonte({
        acao: 'abrirFormulario', formulario: msg.tipo === 'inc' ? 'incidente' : 'requisicao', origem: 'Zeus', abaOrigem: aba ? aba.id : undefined, ativa: true,
        dados: { titulo: String(d.titulo || '').slice(0, 250), telefone: String(d.telefone || '').slice(0, 40), descricao: String(d.descricao || '').slice(0, 25000), sentinela: String(d.matricula || '').slice(0, 150) }
      });
      if (r && r.ok) { responder({ ok: true, via: 'ponte' }); return; }
      if (r && r.erro !== 'SEM_PONTE' && r.erro !== 'SEM_RESPOSTA') { responder({ ok: false, via: 'ponte', erro: r.erro }); return; } // a ponte existe mas recusou: não abre outra aba
    }
    // sem a ponte: o content script da extensão no GLPI preenche (o rascunho já foi gravado pelo Interact)
    try {
      const url = (msg.url || FORM[msg.tipo === 'inc' ? 'inc' : 'req']) + '#zeus=' + encodeURIComponent(msg.token || '');
      await chrome.tabs.create({ url, active: true, ...(aba ? { index: aba.index + 1, windowId: aba.windowId } : {}) }).catch(() => chrome.tabs.create({ url, active: true }));
      responder({ ok: true, via: 'zeus' });
    } catch (e) { responder({ ok: false, via: 'zeus', erro: 'NAO_ABRIU_ABA' }); }
  })();
  return true;
});
