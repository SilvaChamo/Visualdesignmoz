// O que prova um login verdadeiro no WordPress de um site (sem isto a sessão não aparece em «Contas ligadas»).

/** Páginas de /wp-admin/ que respondem 200 a qualquer visitante: abri-las não é ter entrado. */
const PUBLICAS = /^\/wp-admin\/(admin-ajax\.php|admin-post\.php|install\.php|upgrade\.php|setup-config\.php|maint\/|load-|css\/|js\/|images\/)/;

export function ehEvidencia(r: { metodo: string; caminho: string; estado: number }): boolean {
  const [caminho, consulta = ''] = r.caminho.split('?');
  const p = caminho.replace(/\/{2,}/g, '/');
  if (p === '/wp-login.php') {
    // recuperar a palavra-passe, registo e páginas protegidas também respondem 302 sem ninguém entrar
    const accao = new URLSearchParams(consulta).get('action') || 'login';
    return accao === 'login' && r.metodo === 'POST' && r.estado >= 300 && r.estado < 400;
  }
  if (p.startsWith('/wp-admin/')) return r.estado === 200 && !PUBLICAS.test(p);
  if (p.startsWith('/wp-json/wp/v2/')) return r.metodo !== 'GET' && r.metodo !== 'HEAD' && r.estado >= 200 && r.estado < 300;
  return false;
}
