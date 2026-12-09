// Aba auxiliar do Interact Releases: recebe o PDF gerado no Interact e faz o download numa janela normal do navegador
// (a janela do Interact não tem barra de ferramentas e o aviso de download aparece solto no canto).
const id = location.hash.slice(1);
const tit = document.getElementById('tit'), msg = document.getElementById('msg');
const fechar = ms => setTimeout(() => { try { chrome.tabs.getCurrent(t => t && chrome.tabs.remove(t.id)); } catch (_) { window.close(); } }, ms);
chrome.runtime.sendMessage({ type: 'zeus-pegar-pdf', id }, r => {
  if (chrome.runtime.lastError || !r || !r.dados) { tit.textContent = 'Não encontrei o PDF.'; msg.textContent = 'Volte ao Interact e exporte de novo.'; return; }
  const bin = atob(r.dados), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url; a.download = r.nome; document.body.append(a); a.click(); a.remove();
  tit.textContent = '✅ PDF salvo';
  msg.textContent = r.nome + ' · esta aba fecha sozinha.';
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  fechar(2500);
});
