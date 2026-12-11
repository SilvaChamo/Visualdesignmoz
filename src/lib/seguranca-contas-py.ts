/** Verificação de segurança das contas: corre no servidor (python3, como root, só leitura). Gerado de uma única peça; ver seguranca-contas.ts. */
export const PY_SEGURANCA = String.raw`import base64, concurrent.futures, datetime, json, os, re, shlex, ssl, subprocess, sys, time, urllib.request

arg = json.loads(base64.b64decode(sys.argv[1]).decode()) if len(sys.argv) > 1 else {}
H = '/usr/local/hestia/bin'
T0 = time.time()
CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE


def run(c, t=60, user=None):
    if user:
        c = 'runuser -u %s -- env HOME=/home/%s bash -c %s' % (user, user, shlex.quote(c))
    try:
        return subprocess.run(c, shell=True, capture_output=True, text=True, timeout=t).stdout
    except Exception:
        return ''


def jl(c, t=60, user=None):
    s = run(c, t, user)
    i = min([x for x in (s.find('['), s.find('{')) if x >= 0] or [-1])
    try:
        return json.loads(s[i:]) if i >= 0 else None
    except Exception:
        return None


def chk(id, titulo, estado, detalhe='', pratica=''):
    return {'id': id, 'titulo': titulo, 'estado': estado, 'detalhe': detalhe, 'pratica': pratica}


DEFINE_SEGREDO = re.compile(r"""(?i)define\(\s*['"]([A-Z0-9_]*(?:PASS|SECRET|KEY|TOKEN)[A-Z0-9_]*)['"]\s*,\s*['"]([^'"]{8,})['"]""")
SEGREDO = re.compile(r"""(?i)(pass(?:word|wd)?|secret|api[_-]?key|token|senha)['"\]]*\s*(?:=>|=|:)\s*['"]([^'"\s$]{8,})['"]""")
FALSOS = re.compile(r'(?i)^(your|xxx|change|exemplo|example|placeholder|password|senha|token|secret|get_|wp_|\*+$)')
CAPTCHA = re.compile(r'(?i)turnstile|recaptcha|hcaptcha|g-recaptcha')
NONCE = re.compile(r'wp_verify_nonce|check_ajax_referer|check_admin_referer|csrf')
LIMITE = re.compile(r'(?i)rate.?limit|set_transient|throttle|too many|limite de pedidos|apcu_')
HONEY = re.compile(r'(?i)honeypot')
AUTH = re.compile(r'current_user_can|is_user_logged_in|hash_equals|hash_hmac|wp_verify_nonce|Bearer|HTTP_X_[A-Z_]*(?:SECRET|KEY|TOKEN|SIGNATURE)')
ENVIA = re.compile(r'(?<![A-Za-z_>])mail\s*\(|wp_mail\s*\(|PHPMailer|wpdb\s*->\s*insert|file_put_contents|fputcsv|fopen\s*\([^)]*[\'"][aw]')
TRATA = re.compile(r'\$_POST|\$_REQUEST|php://input|wp_ajax_nopriv_|admin_post_nopriv_|register_rest_route')
SENSIVEL = re.compile(r'(?i)callback|webhook|ipn|confirm')
ROTA = re.compile(r"""register_rest_route\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]""")
FORMS_PLUGINS = ('contact-form-7', 'wpforms', 'wpforms-lite', 'ninja-forms', 'gravityforms', 'fluentform', 'formidable', 'forminator', 'elementor-pro', 'kali-forms', 'jetpack', 'mailpoet', 'mailchimp-for-wp')
PERIGOSOS = re.compile(r'(?i)\.(sql|sql\.gz|zip|tar|tar\.gz|tgz|bak|old|orig|save|swp|env|7z|rar)$|^(\.env|phpinfo\.php|info\.php|error_log|debug\.log)$|^wp-config\.php\.|~$')
MEDIOS = re.compile(r'(?i)\.(csv|log)$')
DIRDADOS = re.compile(r'(?i)^(_?dados|data|private|privado|backups?|exports?|export)$')
SALTAR = ('wp-admin', 'wp-includes', 'node_modules', 'vendor', 'cache', 'upgrade', 'wflogs', 'languages', 'plugins', 'themes', 'uploads', 'mu-plugins')


def ler(p, n=400000):
    try:
        with open(p, 'r', errors='ignore') as f:
            return f.read(n)
    except Exception:
        return ''


def http(dom, caminho):
    try:
        rq = urllib.request.Request('https://' + dom + '/' + caminho, headers={'Range': 'bytes=0-0', 'User-Agent': 'Mozilla/5.0 (verificacao de seguranca)'})
        class NoRedir(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *a, **k):
                return None
        op = urllib.request.build_opener(NoRedir, urllib.request.HTTPSHandler(context=CTX))
        r = op.open(rq, timeout=7)
        return r.status, (r.headers.get('Content-Type') or '')
    except urllib.error.HTTPError as e:
        return e.code, ''
    except Exception:
        return 0, ''


def caminhos_web(doc):
    achados, nested = [], []
    n = 0
    for raiz, dirs, files in os.walk(doc):
        rel = os.path.relpath(raiz, doc)
        prof = 0 if rel == '.' else rel.count(os.sep) + 1
        dirs[:] = [d for d in dirs if d not in ('wp-admin', 'wp-includes', 'node_modules', 'vendor', 'cache', 'upgrade', 'wflogs', 'languages', 'plugins', 'themes', 'mu-plugins') and not (prof >= 5)]
        if '.git' in dirs:
            achados.append(('critico', os.path.join(rel, '.git').lstrip('./') + '/config'))
            dirs.remove('.git')
        for f in files:
            n += 1
            if n > 30000:
                return achados, nested
            r = os.path.join(rel, f).lstrip('./') if rel != '.' else f
            if f == 'wp-config.php' and rel != '.':
                nested.append(rel)
            if PERIGOSOS.search(f):
                achados.append(('critico', r))
            elif MEDIOS.search(f) or (f.endswith('.txt') and DIRDADOS.match(os.path.basename(raiz) or '')):
                achados.append(('atencao', r))
    return achados, nested


def analisar_codigo(doc, ficheiros):
    forms, segredos = [], []
    for fp in ficheiros:
        f, sg = analisar_texto(os.path.relpath(fp, doc), ler(fp))
        forms += f
        segredos += sg
    return forms, segredos


def analisar_texto(rel, t):
    forms, segredos = [], []
    if True:
        if not t:
            return forms, segredos
        for m in list(SEGREDO.finditer(t)) + list(DEFINE_SEGREDO.finditer(t)):
            v = m.group(m.lastindex)
            if FALSOS.search(v) or v.startswith(('$', 'get_', 'wp_')):
                continue
            segredos.append({'ficheiro': rel, 'linha': t.count('\n', 0, m.start()) + 1, 'campo': m.group(1)})
            break
        if not TRATA.search(t):
            return forms, segredos
        rotas = list(ROTA.finditer(t))
        pedaco = lambda i: t[rotas[i].start(): rotas[i + 1].start() if i + 1 < len(rotas) else len(t)]
        unidades = [(r.group(1) + r.group(2), pedaco(i)) for i, r in enumerate(rotas)] or [(None, t)]
        for rota, txt in unidades:
            aberto = bool(re.search(r"permission_callback['\"]\s*=>\s*['\"]__return_true|wp_ajax_nopriv_|admin_post_nopriv_", txt)) or (rota is None and '$_POST' in txt and not re.search(r'current_user_can|is_user_logged_in', txt))
            if not aberto:
                continue
            envia = bool(ENVIA.search(txt) or ENVIA.search(t))
            prot = []
            if CAPTCHA.search(txt) or CAPTCHA.search(t): prot.append('captcha')
            if NONCE.search(txt): prot.append('nonce')
            if LIMITE.search(txt): prot.append('limite de pedidos')
            if HONEY.search(txt): prot.append('honeypot')
            seg = bool(AUTH.search(txt))
            sens = bool(rota and SENSIVEL.search(rota))
            if sens and not seg:
                est, nota = 'critico', 'Rota pública de pagamento ou confirmação sem chave nem assinatura: qualquer pessoa pode simular uma confirmação.'
            elif envia and not prot and not seg:
                est, nota = 'atencao', 'Aceita pedidos de qualquer pessoa sem captcha, limite nem verificação: serve para enviar spam ou encher a base de dados.'
            else:
                est, nota = 'ok', ''
            if est == 'ok' and not envia and not prot and not seg:
                continue
            forms.append({'tipo': 'Código à medida', 'onde': rel + (' · ' + rota if rota else ''), 'protecoes': prot + (['chave/assinatura'] if seg else []), 'estado': est, 'nota': nota})
    return forms, segredos


def candidatos_codigo(doc):
    out = []
    wc = os.path.join(doc, 'wp-content')
    mu = os.path.join(wc, 'mu-plugins')
    for raiz, dirs, files in os.walk(mu):
        out += [os.path.join(raiz, f) for f in files if f.endswith('.php')]
    pl = os.path.join(wc, 'plugins')
    try:
        for d in os.listdir(pl):
            p = os.path.join(pl, d)
            if os.path.isdir(p) and not os.path.exists(os.path.join(p, 'readme.txt')):
                for raiz, dirs, files in os.walk(p):
                    out += [os.path.join(raiz, f) for f in files if f.endswith('.php')][:60]
            elif os.path.isfile(p) and d.endswith('.php') and d not in ('index.php', 'hello.php'):
                out.append(p)
    except Exception:
        pass
    try:
        for d in os.listdir(os.path.join(wc, 'themes')):
            p = os.path.join(wc, 'themes', d)
            if 'Template:' in ler(os.path.join(p, 'style.css'), 3000):
                out += [os.path.join(p, f) for f in os.listdir(p) if f.endswith('.php')]
    except Exception:
        pass
    for raiz, dirs, files in os.walk(doc):
        rel = os.path.relpath(raiz, doc)
        if rel.count(os.sep) >= 3 or rel.split(os.sep)[0] in ('wp-admin', 'wp-includes', 'wp-content') or os.path.exists(os.path.join(raiz, 'wp-includes')) and rel != '.':
            dirs[:] = []
            continue
        out += [os.path.join(raiz, f) for f in files if f.endswith('.php') and not f.startswith('wp-') and f not in ('index.php', 'xmlrpc.php')]
    seen, res = set(), []
    for p in out:
        if p not in seen and os.path.getsize(p) < 400000:
            seen.add(p)
            res.append(p)
    return res[:300]


def dominio(user, dom, info):
    doc = '/home/%s/web/%s/public_html' % (user, dom)
    cs = []
    out = {'dominio': dom, 'wordpress': None, 'checks': cs, 'formularios': []}
    if not os.path.isdir(doc):
        cs.append(chk('sem-ficheiros', 'Sem ficheiros do site neste servidor', 'ok', 'O site não está aqui (por exemplo, está noutro serviço).'))
        return out
    # HTTPS e certificado
    crt = '/usr/local/hestia/data/users/%s/ssl/%s.crt' % (user, dom)
    if info.get('SSL') == 'yes' and os.path.exists(crt):
        m = re.search(r'notAfter=(.*)', run('openssl x509 -enddate -noout -in ' + shlex.quote(crt), 10))
        try:
            dias = (datetime.datetime.strptime(m.group(1).strip(), '%b %d %H:%M:%S %Y %Z') - datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)).days
            cs.append(chk('ssl', 'Certificado HTTPS', 'critico' if dias < 7 else 'atencao' if dias < 15 else 'ok', 'Caduca daqui a %d dias.' % dias, 'Os certificados renovam-se sozinhos; se faltar menos de 15 dias, pedir a renovação no painel.'))
        except Exception:
            pass
    elif info.get('SSL') != 'yes':
        cs.append(chk('ssl', 'Certificado HTTPS', 'atencao', 'O site não tem certificado.', 'Ligar o SSL do domínio no painel.'))
    # PHP
    m = re.match(r'PHP-(\d+)_(\d+)', info.get('BACKEND', '') or '')
    if m:
        v = (int(m.group(1)), int(m.group(2)))
        cs.append(chk('php', 'Versão do PHP', 'critico' if v < (8, 0) else 'atencao' if v < (8, 2) else 'ok', 'PHP %d.%d' % v, 'Usar uma versão de PHP que ainda receba actualizações de segurança (8.2 ou mais).'))
    # ficheiros sensíveis
    achados, nested = caminhos_web(doc)
    expostos = []
    for gr, r in achados[:25]:
        s, ct = http(dom, r)
        if s in (200, 206) and 'text/html' not in ct:
            expostos.append((gr, r))
    if expostos:
        crit = any(g == 'critico' for g, _ in expostos)
        cs.append(chk('ficheiros-publicos', 'Ficheiros de dados ou cópias abertos ao público', 'critico' if crit else 'atencao', 'Abrem por endereço: ' + ', '.join(r for _, r in expostos[:6]) + ('…' if len(expostos) > 6 else ''), 'Tirar estes ficheiros da pasta do site ou bloqueá-los no servidor. Cópias e listas de pessoas nunca ficam em pastas públicas.'))
    else:
        cs.append(chk('ficheiros-publicos', 'Ficheiros de dados ou cópias abertos ao público', 'ok', 'Nenhum encontrado a abrir pela web.' + (' %d ficheiros de cópia no disco estão bloqueados.' % len(achados) if achados else ''), 'Manter cópias e listas fora da pasta do site.'))
    # WordPress
    wp = os.path.join(doc, 'wp-config.php')
    if os.path.exists(wp):
        cfg = ler(wp)
        w = {}
        base = 'wp --path=%s --skip-plugins --skip-themes ' % shlex.quote(doc)
        ver = run(base + 'core version 2>/dev/null', 40, user).strip()
        w['versao'] = ver
        up = jl(base + 'core check-update --format=json 2>/dev/null', 60, user) or []
        if up:
            cs.append(chk('wp-versao', 'WordPress actualizado', 'critico' if any(x.get('update_type') == 'minor' for x in up) else 'atencao', 'Versão %s; disponível %s.' % (ver, up[0].get('version')), 'Actualizar o WordPress no painel do site. As actualizações pequenas corrigem falhas de segurança.'))
        else:
            cs.append(chk('wp-versao', 'WordPress actualizado', 'ok', 'Versão %s.' % ver, 'Manter as actualizações automáticas ligadas.'))
        pls = jl(base + 'plugin list --format=json --fields=name,status,version,update,update_version 2>/dev/null', 60, user) or []
        velhos = [p for p in pls if p.get('update') == 'available']
        cs.append(chk('wp-plugins', 'Plugins actualizados', 'atencao' if velhos else 'ok', ('Por actualizar: ' + ', '.join('%s %s→%s' % (p['name'], p['version'], p.get('update_version')) for p in velhos[:6])) if velhos else '%d plugins, todos actualizados.' % len(pls), 'Actualizar os plugins; apagar os que não se usam (um plugin desligado também pode ter falhas).'))
        inativos = [p['name'] for p in pls if p.get('status') == 'inactive']
        if inativos:
            cs.append(chk('wp-plugins-inativos', 'Plugins desligados por apagar', 'dica', ', '.join(inativos[:8]), 'Apagar o que não se usa.'))
        th = jl(base + 'theme list --update=available --format=json --fields=name,version,update_version 2>/dev/null', 60, user) or []
        if th:
            cs.append(chk('wp-temas', 'Temas actualizados', 'atencao', 'Por actualizar: ' + ', '.join(t['name'] for t in th[:6]), 'Actualizar o tema, ou apagar os temas que não se usam.'))
        adm = jl(base + 'user list --role=administrator --fields=user_login,user_email --format=json 2>/dev/null', 40, user) or []
        w['admins'] = [a.get('user_login') for a in adm]
        cs.append(chk('wp-admins', 'Poucos administradores', 'atencao' if len(adm) > 3 else 'ok', '%d administrador(es): %s' % (len(adm), ', '.join(w['admins'][:6])), 'Só quem precisa deve ser administrador; os outros ficam como editor. Cada administrador a mais é uma palavra-passe a mais para roubar.'))
        reg = run(base + 'option get users_can_register 2>/dev/null', 30, user).strip()
        role = run(base + 'option get default_role 2>/dev/null', 30, user).strip()
        if reg == '1':
            cs.append(chk('wp-registo', 'Registo aberto de utilizadores', 'critico' if role not in ('subscriber', 'customer') else 'atencao', 'Qualquer pessoa pode criar conta (função: %s).' % role, 'Desligar «Qualquer pessoa pode registar-se» em Definições › Geral, a não ser que o site precise.'))
        try:
            modo = os.stat(wp).st_mode & 0o777
            cs.append(chk('wp-config', 'Ficheiro de configuração protegido', 'atencao' if modo & 0o027 else 'ok', 'Permissões %o (o ideal é 640 ou menos).' % modo, 'O wp-config.php guarda a palavra-passe da base de dados: permissão 640 no máximo.'))
        except Exception:
            pass
        if re.search(r"define\(\s*['\"]WP_DEBUG['\"]\s*,\s*true", cfg):
            cs.append(chk('wp-debug', 'Modo de depuração desligado', 'atencao', 'WP_DEBUG está ligado.', 'Desligar o WP_DEBUG num site em produção: mostra erros e caminhos internos.'))
        if not re.search(r"DISALLOW_FILE_EDIT['\"]\s*,\s*true", cfg):
            cs.append(chk('wp-editor', 'Editor de ficheiros do WordPress', 'dica', 'O editor de temas e plugins está disponível a quem entrar como administrador.', 'Acrescentar define(\'DISALLOW_FILE_EDIT\', true) ao wp-config.php.'))
        s, ct = http(dom, 'xmlrpc.php')
        if s == 405 or (s == 200 and 'text/html' not in ct):
            cs.append(chk('wp-xmlrpc', 'XML-RPC fechado', 'atencao', 'O xmlrpc.php responde: serve para adivinhar palavras-passe.', 'Bloquear o xmlrpc.php, a não ser que uma aplicação o use.'))
        else:
            cs.append(chk('wp-xmlrpc', 'XML-RPC fechado', 'ok', 'Bloqueado.', ''))
        if nested:
            vs = []
            for n in nested[:4]:
                mv = re.search(r"wp_version\s*=\s*'([^']+)'", ler(os.path.join(doc, n, 'wp-includes', 'version.php'), 3000))
                vs.append('/%s (%s)' % (n, mv.group(1) if mv else '?'))
            cs.append(chk('wp-copias', 'Cópias velhas do WordPress', 'atencao', 'Há outra instalação em ' + ', '.join(vs), 'Apagar a cópia que não se usa: ninguém a actualiza e a página de entrada fica pública.'))
        # formulários
        pdir = os.path.join(doc, 'wp-content', 'plugins')
        nomes = set()
        try:
            nomes = set(os.listdir(pdir))
        except Exception:
            pass
        for p in FORMS_PLUGINS:
            if p in nomes:
                pp = next((x for x in pls if x.get('name') == p), {})
                velho = pp.get('update') == 'available'
                out['formularios'].append({'tipo': 'Plugin de formulários', 'onde': '%s %s' % (p, pp.get('version', '')), 'protecoes': [], 'estado': 'atencao' if velho else 'ok', 'nota': 'Tem uma actualização por fazer.' if velho else ''})
        forms, segredos = analisar_codigo(doc, candidatos_codigo(doc))
        # snippets (WPCode) com segredos em claro
        sn = jl(base + 'post list --post_type=wpcode,code-snippet --post_status=any --fields=ID,post_title --format=json 2>/dev/null', 40, user) or []
        for x in sn[:30]:
            cont = run(base + 'post get %s --field=post_content 2>/dev/null' % int(x['ID']), 30, user)
            f, sg = analisar_texto('Snippet «%s» (base de dados)' % x.get('post_title'), cont)
            forms += f
            segredos += sg
        out['formularios'] += [x for x in forms if x not in out['formularios']]
        if segredos:
            cs.append(chk('segredos', 'Palavras-passe e chaves fora do código', 'critico' if any(x['ficheiro'].startswith(('Snippet', 'wp-content/')) for x in segredos) else 'atencao', 'Em claro: ' + '; '.join('%s%s' % (s['ficheiro'], (':%d' % s['linha']) if s['linha'] else '') for s in segredos[:5]), 'Guardar chaves no wp-config.php ou em variáveis, nunca dentro de plugins, snippets ou páginas; revogar a que ficou à vista.'))
        else:
            cs.append(chk('segredos', 'Palavras-passe e chaves fora do código', 'ok', 'Nenhuma encontrada no código à medida.', ''))
        out['wordpress'] = w
    else:
        forms, segredos = analisar_codigo(doc, candidatos_codigo(doc))
        out['formularios'] += forms
        if segredos:
            cs.append(chk('segredos', 'Palavras-passe e chaves fora do código', 'atencao', 'Em claro: ' + '; '.join('%s:%d' % (s['ficheiro'], s['linha']) for s in segredos[:5]), 'Guardar chaves fora dos ficheiros públicos do site e revogar as que ficaram à vista.'))
    fs = [f for f in out['formularios'] if f['estado'] != 'ok']
    if out['formularios']:
        pior = 'critico' if any(f['estado'] == 'critico' for f in fs) else 'atencao' if fs else 'ok'
        cs.append(chk('formularios', 'Formulários protegidos', pior, '%d formulário(s) encontrado(s), %d com problemas.' % (len(out['formularios']), len(fs)), 'Cada formulário público leva captcha (ou campo-armadilha), limite de pedidos e validação do e-mail; rotas de pagamento exigem chave ou assinatura.'))
    return out


def conta(user):
    doms = jl('%s/v-list-web-domains %s json' % (H, shlex.quote(user)), 30) or {}
    res = {'conta': user, 'dominios': [], 'checks': []}
    with concurrent.futures.ThreadPoolExecutor(3) as ex:
        fut = {ex.submit(dominio, user, d, i): d for d, i in doms.items() if i.get('SUSPENDED') != 'yes'}
        for f in concurrent.futures.as_completed(fut):
            try:
                res['dominios'].append(f.result())
            except Exception as e:
                res['dominios'].append({'dominio': fut[f], 'wordpress': None, 'formularios': [], 'checks': [chk('erro', 'Verificação falhou', 'atencao', str(e)[:200])]})
    res['dominios'].sort(key=lambda d: d['dominio'])
    return res


def servidor():
    cs = []
    sshd = run('sshd -T 2>/dev/null | grep -E "^(passwordauthentication|permitrootlogin)"', 15)
    pw = 'passwordauthentication yes' in sshd
    cs.append(chk('ssh', 'Entrada por SSH só com chave', 'atencao' if pw else 'ok', 'O SSH ainda aceita palavra-passe.' if pw else 'Só entra quem tem chave.', 'Desligar a entrada por palavra-passe no SSH depois de confirmar que a chave funciona.'))
    fw = run('iptables -S 2>/dev/null | head -1', 10).strip()
    cs.append(chk('firewall', 'Firewall activa', 'ok' if 'DROP' in fw else 'critico', 'Entrada fechada por defeito.' if 'DROP' in fw else 'A firewall não está a bloquear por defeito.', 'A firewall deve fechar tudo o que não é preciso.'))
    f2b = run('systemctl is-active fail2ban', 10).strip()
    cs.append(chk('fail2ban', 'Bloqueio automático de atacantes', 'ok' if f2b == 'active' else 'critico', 'Activo.' if f2b == 'active' else 'O fail2ban está parado.', 'Manter o fail2ban sempre activo.'))
    n = len([l for l in run('apt list --upgradable 2>/dev/null', 60).splitlines() if 'security' in l.lower()])
    cs.append(chk('apt', 'Actualizações de segurança do sistema', 'atencao' if n else 'ok', '%d por instalar.' % n if n else 'Em dia.', 'Instalar as actualizações de segurança do sistema.'))
    if os.path.exists('/var/run/reboot-required'):
        cs.append(chk('reinicio', 'Reinício pendente', 'atencao', 'O servidor precisa de reiniciar para aplicar actualizações.', 'Marcar um reinício numa hora calma.'))
    st = os.statvfs('/')
    uso = 100 - int(st.f_bavail * 100 / st.f_blocks)
    cs.append(chk('disco', 'Espaço em disco', 'critico' if uso >= 95 else 'atencao' if uso >= 85 else 'ok', '%d%% usado.' % uso, 'Manter menos de 85% ocupado.'))
    return cs


users = jl(H + '/v-list-users json', 30) or {}
alvo = [u for u in users if (not arg.get('conta') or u == arg['conta'])]
contas = []
for u in sorted(alvo):
    if not (jl('%s/v-list-web-domains %s json' % (H, shlex.quote(u)), 30) or {}):
        continue
    c = conta(u)
    est = [k['estado'] for d in c['dominios'] for k in d['checks']] + [k['estado'] for k in c['checks']]
    c['estado'] = 'vulneravel' if 'critico' in est else 'atencao' if 'atencao' in est else 'bom'
    c['criticos'] = est.count('critico')
    c['atencoes'] = est.count('atencao')
    c['suspensa'] = users[u].get('SUSPENDED') == 'yes'
    contas.append(c)
srv = servidor() if not arg.get('conta') else []
print(json.dumps({'geradoEm': datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S'), 'duracaoS': int(time.time() - T0), 'servidor': srv, 'contas': contas}, ensure_ascii=False))
`;
