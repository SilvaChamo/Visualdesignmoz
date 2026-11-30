/** No navegador, depois de mudar a palavra-passe ou de terminar as outras sessões: as aplicações VhostMail instaladas noutros aparelhos
 *  deixam de entrar. Uma falha aqui não desfaz o que já foi feito. */
export async function retirarAplicacoesDeCorreio(): Promise<void> {
  await fetch('/api/vhost/vhostmail/app', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'revogar' }) }).catch(() => undefined);
}
