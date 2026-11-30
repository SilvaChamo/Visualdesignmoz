import { lerServidor } from '@/lib/vhost-servidor';
import { lerRegisto, montarDados } from '@/lib/vhost-dados';

export const EMAIL_RE = /^[a-z0-9]([a-z0-9._+-]{0,62}[a-z0-9])?@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

export type Sessao = { userId: string; email: string; role: string };

/** A caixa tem de existir no servidor, numa conta que a sessão vê. O resultado guarda-se 10 minutos por sessão e caixa
 *  (cada clique do VhostMail faz um pedido; o registo do painel não precisa de ser lido de cada vez) */
const acessos = new Map<string, number>();
const recusadas = new Map<string, number>();
export async function podeVer(s: Sessao, end: string): Promise<boolean> {
  if (!EMAIL_RE.test(end)) return false;
  const chave = s.userId + '|' + end;
  if ((acessos.get(chave) || 0) > Date.now()) return true;
  const [utilizador, dominio] = end.toLowerCase().split('@');
  const procura = async (forcar: boolean) => {
    const srv = await lerServidor(forcar);
    const dados = montarDados(srv, await lerRegisto(), s);
    return Object.keys(dados.contas).some((conta) => !!srv.mailAcc[conta]?.[dominio]?.[utilizador]);
  };
  let sim = await procura(false);
  // Uma caixa criada há pouco ainda não está na leitura guardada do servidor (até 1 hora): antes de recusar, lê o servidor na hora
  // (no máximo uma vez por minuto para cada sessão e caixa), para o cliente não ficar à porta da caixa que acabou de ter.
  if (!sim && (recusadas.get(chave) || 0) < Date.now()) {
    recusadas.set(chave, Date.now() + 60_000);
    if (recusadas.size > 500) for (const [k, ate] of recusadas) if (ate < Date.now()) recusadas.delete(k);
    sim = await procura(true);
  }
  if (sim) {
    acessos.set(chave, Date.now() + 10 * 60_000);
    if (acessos.size > 500) for (const [k, ate] of acessos) if (ate < Date.now()) acessos.delete(k);
  }
  return sim;
}


/** A conta do painel (das que a sessão vê) onde está a caixa, e o domínio e o nome dela; null = não é desta sessão */
export async function contaDaCaixa(s: Sessao, end: string): Promise<{ conta: string; dominio: string; nome: string } | null> {
  if (!(await podeVer(s, end))) return null;
  const [nome, dominio] = end.toLowerCase().split('@');
  const srv = await lerServidor();
  const dados = montarDados(srv, await lerRegisto(), s);
  const conta = Object.keys(dados.contas).find((c) => !!srv.mailAcc[c]?.[dominio]?.[nome]);
  return conta ? { conta, dominio, nome } : null;
}

/** As caixas para «Adicionar conta» (sem senha) e para abrir a app na caixa certa. `suas` são só as da conta a que a caixa aberta pertence:
 *  se essa conta é da própria pessoa, as suas (a principal e as hospedagens adicionais); se não (o administrador a ver a caixa de um
 *  cliente), só as dessa conta. Nunca as de outras contas nem as do servidor. `todas` = tudo o que a sessão pode abrir (só para
 *  confirmar endereços lembrados no navegador, nunca para listar). */
export async function caixasDaSessao(s: Sessao, aberta = ''): Promise<{ suas: { end: string; plano: string }[]; dominios: { conta: string; d: string }[]; todas: Set<string> }> {
  const srv = await lerServidor();
  const dados = montarDados(srv, await lerRegisto(), s);
  const contas = Object.entries(dados.contas);
  const fim = (m: { user: string; dom: string }) => `${m.user}@${m.dom}`.toLowerCase();
  const minha = (u: string, a: { propria?: boolean }) => u === dados.me || !!a.propria;
  const dono = aberta ? contas.find(([, a]) => a.mails.some((m) => fim(m) === aberta.toLowerCase())) : undefined;
  const grupo = dono && !minha(dono[0], dono[1]) ? [dono] : contas.filter(([u, a]) => minha(u, a));
  const vistas = new Set<string>();
  const suas: { end: string; plano: string }[] = [];
  for (const [, a] of grupo)
    for (const m of a.mails) {
      if (vistas.has(fim(m))) continue;
      vistas.add(fim(m));
      suas.push({ end: fim(m), plano: a.hpkg || a.pkg || '' });
    }
  // os domínios com e-mail dessas contas (para «Criar um novo e-mail» dentro do VhostMail)
  const dominios = grupo.flatMap(([conta]) => Object.keys(srv.mail[conta] || {}).map((d) => ({ conta, d })));
  return { suas: suas.slice(0, 60), dominios, todas: new Set(contas.flatMap(([, a]) => a.mails.map(fim))) };
}
