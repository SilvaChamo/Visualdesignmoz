// Começar uma cópia de caixa de correio (IMAP → IMAP) no servidor, em segundo plano. Usada pela «Migração de e-mail»
// do painel e pelo «Traga o Gmail» do VhostMail. Quem chama já validou a sessão, a caixa, o servidor e as palavras-passe.
import { executeServerCommand } from '@/lib/server-ssh-exec';
import { COPIAR_PY, VHOST_DIR } from '@/lib/vhost-email-scripts';

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');

export type Migracao = {
  tipo: 'importar' | 'exportar';
  /** caixa deste servidor (a parte antes do @) e a palavra-passe dela */
  local: string;
  senhaLocal: string;
  /** a caixa de fora */
  host: string;
  user: string;
  senha: string;
  inseguro?: boolean;
};

/** Devolve o identificador da cópia; o estado fica em <id>.json (GET /api/vhost/email?…&migracoes=1) */
export async function iniciarMigracao(conta: string, d: string, m: Migracao): Promise<string> {
  const { tipo, local, host, user } = m;
  const id = new Date().toISOString().replace(/\D/g, '').slice(0, 14) + '-' + Math.random().toString(36).slice(2, 6);
  const fora = { host, user, senha: m.senha, inseguro: !!m.inseguro };
  const aqui = { host: '127.0.0.1', user: local + '@' + d, senha: m.senhaLocal, local: true };
  const cfg = {
    id,
    tipo,
    origem: tipo === 'importar' ? user : local + '@' + d,
    destino: tipo === 'importar' ? local + '@' + d : user,
    servidorOrigem: tipo === 'importar' ? host : 'este servidor',
    servidorDestino: tipo === 'importar' ? 'este servidor' : host,
    o: tipo === 'importar' ? fora : aqui,
    d: tipo === 'importar' ? aqui : fora,
  };
  const P = `${VHOST_DIR}/imapsync`;
  const f = `${P}/${conta}/${id}.cfg`;
  await executeServerCommand(
    `mkdir -p ${P}/${conta} && chmod 700 ${VHOST_DIR} ${P} ${P}/${conta} && echo ${b64(COPIAR_PY)} | base64 -d > ${P}/copiar.py && chmod 700 ${P}/copiar.py && ` +
      `(umask 077; echo ${b64(JSON.stringify(cfg))} | base64 -d > ${f}) && (nohup python3 ${P}/copiar.py ${f} >/dev/null 2>&1 &) ; echo ok`,
    { timeoutMs: 30_000 },
  );
  return id;
}
