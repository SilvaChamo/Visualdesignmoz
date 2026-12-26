// VhostMail ↔ painel VisualHost: o que se acrescenta ao maquete aprovado (o desenho não muda).
// Corre no fim do código do maquete, dentro da página do VhostMail (iframe do painel).
//  • abre na pasta pedida (Entrada ou Enviados) e na conta pedida (a que vem em window.VM_CFG)
//  • Sair volta logo às Contas de e-mail do painel (a sessão é a do painel, não há login próprio)
//  • "Fazer upgrade" mostra os planos de e-mail que existem (src/lib/email-plans.ts) e "Escolher" abre Planos e preços
//  • o tema claro/escuro do painel passa para o VhostMail
// Escrito só com aspas simples e sem backticks: o texto vai para dentro de um <script>.
export const INTEGRACAO_JS = String.raw`
/* ===== VhostMail: ligação ao painel ===== */
(function(){
  var C=window.VM_CFG||{};
  /* «Mais», na barra lateral, começa fechado: quem precisar abre (Silva, 30/11/2026) */
  S.showMore=false;renderSide();
  function painel(m){
    try{
      if(window.parent!==window){parent.postMessage({vhostmail:1,acao:m},location.origin);return}
    }catch(e){}
    /* aberto sozinho (aplicação instalada): não há painel à volta, por isso vai-se às páginas do painel */
    if(m==='voltar')location.href='/vhost:2026/utilizador/email';
    else if(String(m).indexOf('abrir:')===0)location.href='/api/vhost/vhostmail?app=1&conta='+encodeURIComponent(String(m).slice(6));
  }
  /* Sair: o utilizador já está dentro do painel, por isso volta logo às Contas de e-mail (sem a pergunta de «iniciar sessão novamente»).
     Apanha-se na janela, antes de qualquer outro tratamento do clique, em todos os botões Sair (barra de cima, menu, definições).
     Na aplicação instalada, «Sair» desliga a própria aplicação: a sessão dela e o correio guardado neste computador. */
  function sair(){
    var app=false;try{app=window.top===window&&window.matchMedia('(display-mode: standalone)').matches}catch(e){}
    if(!app){painel('voltar');return}
    pedeSessaoDaApp('sair').then(function(r){
      if(!r.ok)throw new Error();
      return window.caches?Promise.all([caches.delete('vm-corpo'),caches.delete('vhostmail-pagina')]):null;
    }).then(function(){painel('voltar')}).catch(function(){toast('Não foi possível sair. Verifique a ligação e tente outra vez.')});
  }
  /* a sessão própria da aplicação instalada (src/lib/vhostmail/app-sessao.ts) */
  function pedeSessaoDaApp(acao){return fetch('/api/vhost/vhostmail/app',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({acao:acao})})}
  showLogin=function(){painel('voltar')};
  window.addEventListener('click',function(e){
    if(e.target&&e.target.closest&&e.target.closest('[data-act=logout]')){e.stopImmediatePropagation();e.preventDefault();sair()}
  },true);
  /* Adicionar ou criar conta: o que o maquete simulava passa a fazer de verdade com o painel.
     - «Adicionar conta»: abre outra caixa que esta sessão já vê (o servidor confirma; não é preciso senha)
     - «Criar um novo e-mail» e «Traga o Gmail / os seus e-mails»: formulários na própria janela */
  /* Abrir outra caixa sem sair do VhostMail nem voltar a entrar: a sessão do painel já vê as caixas da pessoa (não há senha). A página
     recarrega-se só a ela própria (a lista de cada caixa já está guardada e pinta-se logo); o resto do painel não se mexe. */
  window.vhostmailAbrirConta=function(end,largar){
    end=String(end||'').trim().toLowerCase();if(!end)return;
    try{
      var L=JSON.parse(localStorage.getItem('vd-vhostmail-contas')||'[]');if(!Array.isArray(L))L=[];
      /* largar: a caixa de onde se sai foi removida da lista, por isso não se volta a juntar */
      [largar?'':String(C.conta||'').toLowerCase(),end].forEach(function(c){if(c&&L.indexOf(c)<0)L.push(c)});
      localStorage.setItem('vd-vhostmail-contas',JSON.stringify(L));
    }catch(e){}
    var q=new URLSearchParams({conta:end,pasta:'entrada',tema:(typeof S!=='undefined'&&S.dark)?'dark':'light',lang:C.dic?'en':'pt'});
    if(C.planoCodigo)q.set('plano',C.planoCodigo);
    if(/[?&]app=1/.test(location.search))q.set('app','1');
    /* dentro do painel a caixa nova carrega escondida e só toma o lugar desta quando já tem os dados (sem piscar) */
    if(window.parent!==window){parent.postMessage({vhostmail:1,acao:'trocar',q:q.toString()},location.origin);return}
    location.replace('/api/vhost/vhostmail?'+q.toString());
  };
  var _aam=addAcctModal;
  function caixaAberta(){return String(C.conta||'').toLowerCase()}
  function contasDoPainel(){
    return fetch('/api/vhost/vhostmail/contas?aberta='+encodeURIComponent(caixaAberta()),{credentials:'same-origin',cache:'no-store'}).then(function(r){return r.ok?r.json():null});
  }
  function pedir(url,corpo){
    return fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(corpo)})
      .then(function(r){return r.json().catch(function(){return {}}).then(function(j){if(!r.ok)throw new Error(j.erro||'Não foi possível concluir.');return j})});
  }
  /* «Criar um novo e-mail» e «Traga o Gmail» fazem-se nesta janela, sem sair do VhostMail (Silva, 30/11/2026): o formulário toma o lugar do conteúdo */
  function formulario(o,html){
    var j=o.querySelector('.addm'),bt=j.querySelector('.bt2');if(bt)bt.remove();
    var tp=j.querySelector('.tp');tp.innerHTML=html;olhos(tp);return tp;
  }
  /* o olho para ver a senha, dentro do campo, à direita (Silva, 30/11/2026) */
  if(!ICONS['eye-off'])ICONS['eye-off']='<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>';
  function olhos(tp){
    tp.querySelectorAll('input[type=password]').forEach(function(i){
      var c=document.createElement('div'),b=document.createElement('button');
      c.className='vm-campo com-seta';i.before(c);c.appendChild(i);
      i.spellcheck=false;i.setAttribute('autocapitalize','none');
      function pinta(){var ve=i.type==='text';b.innerHTML=ic(ve?'eye-off':'eye');b.setAttribute('aria-label',ve?'Ocultar a senha':'Mostrar a senha')}
      b.type='button';b.className='vm-seta';
      b.onclick=function(){i.type=i.type==='password'?'text':'password';pinta()};
      pinta();c.appendChild(b);
    });
  }
  window.vmOlhos=olhos;
  /* o botão fica cinzento até haver o que enviar, como em «Adicionar conta»; Enter também envia */
  function liga(tp,pronto,enviar){
    var go=tp.querySelector('.go');
    function ver(){go.classList.toggle('on',pronto())}
    tp.querySelectorAll('input,select').forEach(function(x){x.oninput=ver;x.onkeydown=function(e){if(e.key==='Enter'){e.preventDefault();go.click()}}});
    go.onclick=function(){
      if(!go.classList.contains('on'))return;
      go.classList.remove('on');
      enviar(function(er){ver();toast(esc((er&&er.message)||'Não foi possível concluir.'))});
    };
  }
  function criarEmail(o){
    var tp=formulario(o,'<h3>Criar um novo e-mail</h3><label for="vm-n1">Nome da conta</label><div class="vm-end"><input id="vm-n1" data-ic="user" placeholder="ex.: geral" autocomplete="off" spellcheck="false"><span>@</span><select id="vm-n2" data-ic="globe" aria-label="Domínio"></select></div><label for="vm-n3">Senha</label><input id="vm-n3" data-ic="lock" type="password" placeholder="Pelo menos 8 caracteres" autocomplete="new-password"><button type="button" class="go">Criar conta</button>');
    var nome=tp.querySelector('#vm-n1'),dom=tp.querySelector('#vm-n2'),senha=tp.querySelector('#vm-n3'),lista=[];
    nome.focus();
    function pronto(){return /^[a-z0-9]([a-z0-9._-]{0,62}[a-z0-9])?$/.test(nome.value.trim().toLowerCase())&&senha.value.length>=8&&!!lista[dom.value]}
    liga(tp,pronto,function(falhou){
      var x=lista[dom.value],u=nome.value.trim().toLowerCase();
      pedir('/api/vhost/email',{acao:'conta-criar',conta:x.conta,dominio:x.d,user:u,senha:senha.value,quota:'1024',limite:''}).then(function(){
        o.remove();
        if(window.vhostmailJuntarConta)window.vhostmailJuntarConta(u+'@'+x.d);
        toast('Conta '+esc(u+'@'+x.d)+' criada');
      }).catch(falhou);
    });
    contasDoPainel().then(function(j){
      var meu=caixaAberta().split('@')[1];
      lista=((j&&j.dominios)||[]).slice().sort(function(a,b){return (b.d===meu)-(a.d===meu)});
      if(!lista.length){toast('Não há um domínio com e-mail nesta conta');return}
      dom.innerHTML=lista.map(function(x,i){return '<option value="'+i+'">'+esc(x.d)+'</option>'}).join('');
      nome.dispatchEvent(new Event('input'));
    }).catch(function(){toast('Não foi possível ler os domínios. Tente outra vez.')});
  }
  /* depois de começar, vê-se de vez em quando como vai a cópia, para uma falha (senha recusada) não ficar escondida */
  function seguirCopia(x,vez){
    setTimeout(function(){
      fetch('/api/vhost/email?conta='+encodeURIComponent(x.conta)+'&d='+encodeURIComponent(x.dominio)+'&migracoes=1',{credentials:'same-origin',cache:'no-store'})
        .then(function(r){return r.ok?r.json():null}).then(function(j){
          var m=((j&&j.migracoes)||[]).filter(function(y){return y.id===x.id})[0];
          if(m&&m.estado==='terminada'){toast('Gmail copiado: '+m.copiadas+' mensagens novas');return}
          if(m&&(m.estado==='falhou'||m.estado==='interrompida')){toast('O Gmail não foi copiado. '+esc(m.erro||''));return}
          if(vez<120)seguirCopia(x,vez+1);
        }).catch(function(){if(vez<120)seguirCopia(x,vez+1)});
    },vez<3?8000:30000);
  }
  function trazerGmail(o){
    var end=esc(caixaAberta());
    var tp=formulario(o,'<h3>Traga o Gmail para o VhostMail</h3><p class="vm-gp">As mensagens do Gmail são copiadas para <b>'+end+'</b>. No Gmail nada muda.</p><label for="vm-g1">Endereço do Gmail</label><input id="vm-g1" data-ic="mail" type="email" placeholder="nome@gmail.com" autocomplete="off" spellcheck="false"><label for="vm-g2">Senha de aplicação do Google</label><input id="vm-g2" data-ic="lock" type="password" placeholder="16 letras" autocomplete="new-password"><p class="vm-gp">Não é a senha normal do Gmail. <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">Criar a senha de aplicação</a> (pede a verificação em dois passos).</p><label for="vm-g3">Senha desta caixa</label><input id="vm-g3" data-ic="lock" type="password" autocomplete="new-password"><button type="button" class="go">Trazer os e-mails</button>');
    var g=tp.querySelector('#vm-g1'),a=tp.querySelector('#vm-g2'),s=tp.querySelector('#vm-g3');
    g.focus();
    liga(tp,function(){return /.+@.+\..+/.test(g.value)&&!!a.value.trim()&&!!s.value},function(falhou){
      pedir('/api/vhost/vhostmail/caixa',{end:caixaAberta(),acao:'gmail',gmail:g.value.trim(),senhaGmail:a.value,senha:s.value}).then(function(x){
        o.remove();toast('A copiar o Gmail para esta caixa. Pode continuar a trabalhar.');seguirCopia(x,0);
      }).catch(falhou);
    });
  }
  addAcctModal=function(){
    _aam();
    var o=document.querySelector('.ov .addm')&&document.querySelector('.ov .addm').closest('.ov');if(!o)return;
    var i=o.querySelector('#aae'),g=o.querySelector('#aago'),nw=o.querySelector('[data-nw]'),gm=o.querySelector('[data-gm]');
    /* E-mails corporativos: quando a conta tem outras caixas ainda por juntar, o campo do endereço ganha um seletor (a seta) com essas
       caixas (nunca as de outras contas nem as do servidor); cada toque junta uma à barra, sem senha, e quando não sobra nenhuma o seletor
       sai (Silva, 30/11/2026). Escrever o endereço continua a servir. */
    if(i){
      var lista=[],campo=document.createElement('div'),seta=document.createElement('button'),caixas=document.createElement('div');
      campo.className='vm-campo';i.before(campo);campo.appendChild(i);
      seta.type='button';seta.className='vm-seta';seta.hidden=true;seta.setAttribute('aria-label','Escolher uma das suas caixas');seta.setAttribute('aria-expanded','false');seta.innerHTML=ic('chevron-down');
      campo.appendChild(seta);
      caixas.className='vm-minhas';caixas.style.display='none';
      campo.appendChild(caixas);
      var fechar=function(){caixas.style.display='none';seta.setAttribute('aria-expanded','false')};
      var porJuntar=function(){
        var L=[];try{L=JSON.parse(localStorage.getItem('vd-vhostmail-contas')||'[]')}catch(e){}
        if(!Array.isArray(L))L=[];
        return lista.filter(function(c){return c!==caixaAberta()&&L.indexOf(c)<0});
      };
      var pintaCaixas=function(abrir){
        var falta=porJuntar(),q=i.value.trim().toLowerCase(),l=falta.filter(function(c){return !q||c.indexOf(q)>=0});
        seta.hidden=!falta.length;campo.classList.toggle('com-seta',!!falta.length);
        if(!abrir||!l.length){fechar();return}
        seta.setAttribute('aria-expanded','true');
        caixas.innerHTML=l.map(function(c){return '<button type="button" data-vmcx="'+esc(c)+'"><span class="av">'+esc(c.charAt(0).toUpperCase())+'</span><span class="em">'+esc(c)+'</span></button>'}).join('');
        caixas.style.display='';
        caixas.querySelectorAll('[data-vmcx]').forEach(function(b){b.onclick=function(){
          if(window.vhostmailJuntarConta)window.vhostmailJuntarConta(b.dataset.vmcx);
          toast('Conta adicionada');pintaCaixas(true);
        }});
      };
      seta.onclick=function(){pintaCaixas(caixas.style.display==='none')};
      i.addEventListener('click',function(){pintaCaixas(true)});
      i.addEventListener('input',function(){pintaCaixas(true)});
      i.addEventListener('keydown',function(e){if(e.key==='ArrowDown')pintaCaixas(true)});
      /* a lista é um menu suspenso por cima da janela, que fica com a mesma altura (Silva, 30/11/2026); fecha ao tocar fora, com Tab ou com Esc */
      o.addEventListener('pointerdown',function(e){if(!campo.contains(e.target))fechar()});
      campo.addEventListener('focusout',function(e){if(e.relatedTarget&&!campo.contains(e.relatedTarget))fechar()});
      campo.addEventListener('keydown',function(e){if(e.key==='Escape'&&caixas.style.display!=='none'){e.stopPropagation();fechar()}});
      contasDoPainel().then(function(j){lista=(j&&j.contas)||[];pintaCaixas(false)}).catch(function(){});
    }
    if(g&&i)g.onclick=function(){
      if(!g.classList.contains('on'))return;
      var v=i.value.trim().toLowerCase();
      if(caixaAberta()===v){o.remove();toast('Já está nesta caixa');return}
      g.classList.remove('on');
      pedir('/api/vhost/vhostmail/caixa',{end:v,acao:'pastas'}).then(function(){
        /* a caixa nova junta-se à lista da barra (fica por baixo da actual) e abre-se logo, sem sair do VhostMail */
        o.remove();window.vhostmailAbrirConta(v);
      }).catch(function(er){g.classList.add('on');toast(esc((er&&er.message)||'Não foi possível abrir essa caixa.'))});
    };
    if(nw)nw.onclick=function(){criarEmail(o)};
    if(gm)gm.onclick=function(){trazerGmail(o)};
  };
  function janelaConta(fazer){
    addAcctModal();
    var j=document.querySelector('.ov .addm');if(j)fazer(j.closest('.ov'));
  }
  newAddrModal=function(){janelaConta(criarEmail)};
  gmailModal=function(){janelaConta(trazerGmail)};
  bringModal=function(){janelaConta(trazerGmail)};
  /* Fazer upgrade: os planos de e-mail da VisualDesign */
  plansModal=function(){
    var P=C.planos||[];
    var h='<h2>Escolha o seu plano VhostMail</h2><div class="pg">'+P.map(function(p){
      return '<div class="plan '+(p.popular?'hl':'')+'"><h4>'+esc(p.nome)+'</h4><div class="pr">'+esc(p.preco)+' <small>'+esc(p.ciclo)+'</small></div><ul>'+
        p.itens.map(function(f){return '<li>'+ic('check')+esc(f)+'</li>'}).join('')+'</ul>'+
        '<button class="btn '+(p.popular?'p':'o')+' w" data-pl="'+esc(p.id)+'"'+(p.actual?' disabled':'')+'>'+(p.actual?'Plano actual':'Escolher')+'</button></div>';
    }).join('')+'</div><p style="text-align:center;color:var(--muted);font-size:12.5px;margin:18px 0 0">Preços por ano. Também pode pagar por semestre ou por mês. O domínio escolhe-se depois de contratar.</p>';
    var o=modal(h,'plans');
    o.querySelectorAll('[data-pl]').forEach(function(b){b.onclick=function(){o.remove();window.open('/precos/email','_blank','noopener')}});
  };
  /* tema do painel */
  function tema(t){var dk=(t==='dark');S.dark=dk;document.body.classList.toggle('dark',dk);try{renderDrawer()}catch(e){}}
  if(C.tema==='dark')tema('dark');
  window.addEventListener('message',function(e){
    if(e.origin!==location.origin)return;
    var d=e.data;if(d&&d.vhostmail&&d.tema)tema(d.tema);
  });
  /* letra da conta */
  var av=document.querySelector('.uav');if(av&&ME)av.textContent=ME.charAt(0).toUpperCase();
  if(av)av.setAttribute('data-tip','Conta');
  /* barra lateral compacta (como a do Entrecampos): ao passar o rato num ícone, o nome sai à direita, colado à barra.
     Fica por cima de tudo (position:fixed) porque a lista da barra tem scroll e cortaria uma dica normal. */
  (function(){
    var fly=null,cur=null,mx=0,my=0,tm=null;
    function cancela(){if(tm){clearTimeout(tm);tm=null}}
    function quita(){cancela();if(fly){fly.remove();fly=null}cur=null}
    function nome(t){
      var n=t.getAttribute('data-tip-side')||t.getAttribute('aria-label');
      if(!n){var s=t.querySelector('.em')||t.querySelector('span:not(.av):not(.cnt):not(.sq)');n=s?s.textContent:''}
      return (n||'').trim();
    }
    function mostra(el){
      if(el&&el.closest&&el.closest('.sidefly'))return;
      var t=el&&el.closest&&el.closest('#side .fold,#side .acct,#side .addacct,#side .appsw,#side .sfoot button');
      /* o rato passa por cima do ícone, do nome e do contador do mesmo item: a gaveta já aberta não se refaz (senão tremia) */
      if(t&&t===cur&&fly&&fly.isConnected)return;
      var side=document.getElementById('side');
      if(!t||!side||side.offsetWidth>120){quita();return}
      var n=nome(t);if(!n){quita();return}
      var r=t.getBoundingClientRect(),sr=side.getBoundingClientRect();
      /* depois de um clique a barra volta a desenhar-se com o mesmo item debaixo do rato: a gaveta fica como está, sem deslizar outra vez */
      if(fly&&fly.isConnected&&fly.textContent===n){cur=t;fly.style.top=Math.round(r.top)+'px';fly.style.height=Math.round(r.height)+'px';return}
      quita();
      cur=t;fly=document.createElement('div');fly.className='sidefly';
      var dentro=document.createElement('span');dentro.className='sidefly-in';dentro.textContent=n;fly.appendChild(dentro);
      document.body.appendChild(fly);
      /* a gaveta nasce por cima da linha vermelha da barra (2 px) e interrompe-a na altura do item, dando-lhe lugar; só ela tem a linha vermelha, do lado direito */
      fly.style.left=Math.round(sr.right-2)+'px';
      fly.style.top=Math.round(r.top)+'px';
      fly.style.height=Math.round(r.height)+'px';
    }
    document.addEventListener('mouseover',function(e){mx=e.clientX;my=e.clientY;cancela();mostra(e.target)});
    document.addEventListener('mouseout',function(e){var r=e.relatedTarget;if(!r||!r.closest||!(r.closest('#side')||r.closest('.sidefly'))){cancela();tm=setTimeout(quita,450)}});
    /* as letras da gaveta aberta também se clicam: o clique vai para o item da barra a que ela pertence */
    document.addEventListener('click',function(e){
      var g=e.target&&e.target.closest&&e.target.closest('.sidefly');
      if(g&&cur){e.stopPropagation();e.preventDefault();cur.click()}
    },true);
    /* depois de um clique a barra volta a desenhar-se: mostra outra vez o nome do ícone que está debaixo do rato */
    document.addEventListener('click',function(){setTimeout(function(){mostra(document.elementFromPoint(mx,my))},80)},true);
    var sc=document.getElementById('sfolders');if(sc)sc.addEventListener('scroll',quita);
    window.addEventListener('blur',quita);
  })();
  /* Notificações a sério: a faixa vermelha só surge passados uns segundos (nunca logo ao entrar), «Ativar notificações» pede
     a permissão ao navegador e, se for dada, a faixa desaparece e fica activa; se se fechar a faixa (X), volta na próxima vez que
     se entrar, enquanto as notificações não estiverem activadas. Ao chegar um e-mail novo, vhostmailAvisar() toca e avisa. */
  (function(){
    var ac=null;
    function perm(){return ('Notification' in window)?Notification.permission:'unsupported'}
    function audio(){
      try{
        var A=window.AudioContext||window.webkitAudioContext;if(!A)return null;
        if(!ac)ac=new A();
        if(ac.state==='suspended')ac.resume();
      }catch(e){ac=null}
      return ac;
    }
    function som(){
      var c=audio();if(!c)return;
      var t=c.currentTime;
      [[880,0],[1175,0.17]].forEach(function(n){
        var o=c.createOscillator(),g=c.createGain(),i=t+n[1];
        o.type='sine';o.frequency.value=n[0];
        g.gain.setValueAtTime(0.0001,i);g.gain.exponentialRampToValueAtTime(0.25,i+0.02);g.gain.exponentialRampToValueAtTime(0.0001,i+0.45);
        o.connect(g);g.connect(c.destination);o.start(i);o.stop(i+0.5);
      });
    }
    /* o navegador só deixa tocar depois de um clique: o primeiro clique na página prepara o som */
    document.addEventListener('click',function(){if(perm()==='granted')audio()},{capture:true,once:true});
    /* No telemóvel (Chrome/Android) o navegador não deixa criar notificações com «new Notification»: só pelo service worker.
       Regista-se o /vhostmail-sw.js (o do site antigo é apagado em cada página; este volta a registar-se cada vez que o VhostMail abre). */
    function registo(){
      if(!('serviceWorker' in navigator))return Promise.reject(new Error('sem service worker'));
      return navigator.serviceWorker.register('/vhostmail-sw.js',{scope:'/api/vhost/vhostmail'}).then(function(){return navigator.serviceWorker.ready});
    }
    function mostra(titulo,corpo){
      var op={body:corpo,tag:'vhostmail-novo',icon:'/favicon.png',renotify:true};
      function direto(){try{var n=new Notification(titulo,op);n.onclick=function(){window.focus();n.close()}}catch(e){}}
      registo().then(function(r){return r.showNotification(titulo,op)}).catch(direto);
    }
    window.vhostmailAvisar=function(de,assunto){
      if(perm()!=='granted')return;
      /* com os avisos do servidor (Web Push) activos, é o service worker que mostra a notificação com a página em segundo plano;
         a página só toca quando está à vista */
      if(window.__vmPush){if(!document.hidden)som();return}
      som();
      mostra(de||'VhostMail',assunto||'Novo e-mail');
    };
    /* Avisos com o VhostMail fechado (Web Push): o navegador subscreve-se no servidor para esta caixa; o servidor vigia o correio novo e
       envia o aviso a cada aparelho. Repete-se em cada abertura (o endereço da subscrição pode mudar). */
    function chaveApp(b){
      var p='='.repeat((4-b.length%4)%4),r=atob((b+p).replace(/-/g,'+').replace(/_/g,'/')),a=new Uint8Array(r.length);
      for(var i=0;i<r.length;i++)a[i]=r.charCodeAt(i);
      return a;
    }
    function igualBytes(x,y){if(x.length!==y.length)return false;for(var i=0;i<x.length;i++)if(x[i]!==y[i])return false;return true}
    function subscreverPush(teste){
      var conta=window.VM_CFG&&window.VM_CFG.conta;
      if(!conta||!('PushManager' in window)||perm()!=='granted')return Promise.resolve(false);
      return registo().then(function(reg){
        return fetch('/api/vhost/push',{credentials:'same-origin',cache:'no-store'}).then(function(r){if(!r.ok)throw new Error('chave');return r.json()}).then(function(j){
          var k=chaveApp(j.chave);
          return reg.pushManager.getSubscription().then(function(s){
            if(!s)return reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:k});
            var ak=s.options&&s.options.applicationServerKey;
            /* as chaves do servidor mudaram: refaz-se a subscrição */
            if(ak&&!igualBytes(new Uint8Array(ak),k))return s.unsubscribe().then(function(){return reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:k})});
            return s;
          });
        }).then(function(s){
          return fetch('/api/vhost/push',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({end:conta,sub:s.toJSON(),teste:!!teste})}).then(function(r){
            if(!r.ok)throw new Error('subscrição');
            window.__vmPush=true;return true;
          });
        });
      }).catch(function(){return false});
    }
    window.vhostmailSubscrever=subscreverPush;
    var sozinho=false;try{sozinho=window.top===window}catch(e){}
    if(perm()==='granted'||sozinho)registo().catch(function(){});
    if(perm()==='granted')subscreverPush(false);
    /* com as notificações activas a faixa nunca surge, mesmo que tenham sido activadas depois de a página abrir; a faixa de
       «sem ligação» (vm-off) usa o mesmo sítio e não se esconde */
    function mostraFaixa(){if(perm()!=='granted')document.body.classList.add('vm-bn-on')}
    function escondeFaixa(){if(!document.body.classList.contains('vm-off'))document.body.classList.remove('vm-bn-on')}
    /* activadas noutro sítio (aplicação instalada, outro separador ou definições do navegador): a faixa aberta fecha-se logo */
    try{navigator.permissions.query({name:'notifications'}).then(function(s){s.onchange=function(){if(perm()==='granted'){escondeFaixa();subscreverPush(false)}}}).catch(function(){})}catch(e){}
    /* a faixa volta em cada visita até as notificações ficarem activadas; se o navegador as tiver bloqueado, explica como desbloquear */
    function textoFaixa(){
      var b=document.getElementById('banner');if(!b||!b.firstChild)return;
      var bloq=perm()==='denied';
      b.firstChild.nodeValue=bloq?'Notificações bloqueadas. Permita-as no cadeado junto ao endereço. ':'Saiba assim que receber novos e-mails! ';
      var bt=b.querySelector('.bbtn');if(bt)bt.textContent=bloq?'Já permiti':'Ativar notificações';
    }
    function ligar(doSetup){
      if(!('Notification' in window)){toast('Este navegador não suporta notificações');return}
      var p0=perm();
      if(p0==='granted'){escondeFaixa();toast('As notificações já estão activadas');return}
      if(p0==='denied'){textoFaixa();toast('As notificações estão bloqueadas no navegador: active-as nas definições do site');return}
      var feito=false;
      function fim(p){
        if(feito)return;feito=true;
        if(p==='granted'){
          escondeFaixa();audio();som();
          /* o aviso de teste vem do servidor (prova que chega mesmo com o VhostMail fechado); sem Web Push, mostra-se aqui */
          subscreverPush(true).then(function(feito){if(!feito)mostra('VhostMail','Vai receber um aviso quando chegar um e-mail novo.')});
          toast('Notificações activadas');
          if(doSetup&&typeof markDone==='function')markDone('notif');
        }else if(p==='denied'){textoFaixa();toast('Notificações bloqueadas no navegador')}
      }
      try{var r=Notification.requestPermission(fim);if(r&&r.then)r.then(fim)}catch(e){}
    }
    window.addEventListener('click',function(e){
      var t=e.target;if(!t||!t.closest)return;
      if(t.closest('[data-act=notif]')){e.stopImmediatePropagation();e.preventDefault();ligar(false);return}
      if(t.closest('[data-act=banner-x]')){e.stopImmediatePropagation();e.preventDefault();escondeFaixa();return} /* fecha-se, mas volta na próxima vez que se entrar, até as notificações ficarem activadas */
      if(t.closest('[data-setup=notif]')){e.stopImmediatePropagation();e.preventDefault();ligar(true)}
    },true);
    /* enquanto não estiverem activadas (nem sequer bloqueadas no navegador, onde a faixa explica como desbloquear), a faixa volta em cada visita */
    if(perm()!=='granted'&&perm()!=='unsupported'){textoFaixa();setTimeout(mostraFaixa,8000)}
    /* Ao abrir o VhostMail (no navegador ou na aplicação instalada) aparece logo o pop-up dos avisos, igual ao das «Novidades»: um clique
       em «Ativar notificações» pede a permissão e liga os avisos com o VhostMail fechado. Só enquanto a permissão não foi dada nem recusada. */
    function popAviso(){
      if(perm()!=='default'||window.__vmPopAviso)return;
      var a=document.querySelector('[data-act=news]');
      if(!a||document.querySelector('.pop,.menu,.ov'))return;
      window.__vmPopAviso=true;
      var p=pop('<button class="mx" aria-label="Fechar">'+ic('x')+'</button><h6>'+ic('bell')+'Avisos de e-mail novo</h6><p>Receba um aviso no telemóvel e no computador quando chegar um e-mail, mesmo com o VhostMail fechado.</p><a data-vmpop>Ativar notificações</a>',a,'whatsnew',{above:true});
      p.style.left=Math.max(8,a.getBoundingClientRect().left-24)+'px';
      p.querySelector('.mx').onclick=closeFloating;
      p.querySelector('[data-vmpop]').onclick=function(){closeFloating();ligar(false)};
    }
    /* se o pop-up das Novidades estiver aberto, espera que se feche (volta a tentar de 1,5 em 1,5 s durante meio minuto) */
    function tentaPopAviso(n){
      if(perm()!=='default'||window.__vmPopAviso)return;
      if(document.querySelector('.pop,.menu,.ov')){if(n<20)setTimeout(function(){tentaPopAviso(n+1)},1500);return}
      popAviso();
    }
    if(perm()==='default')setTimeout(function(){tentaPopAviso(0)},1700);
  })();
  /* Dentro do painel, o que se faz no VhostMail conta como actividade: os toques num quadro não chegam à página de fora e a sessão
     terminava a meio do trabalho (Silva, 30/11/2026). A mesma chave de src/lib/session-inactivity.ts. */
  (function(){
    try{if(window.top===window)return}catch(e){}
    var gravado=0;
    function toque(){var n=Date.now();if(n-gravado<15000)return;gravado=n;try{localStorage.setItem('vd_panel_last_activity_at',String(n))}catch(e){}}
    ['pointerdown','pointermove','keydown','wheel','touchstart','scroll'].forEach(function(e){window.addEventListener(e,toque,{passive:true,capture:true})});
  })();
  /* VhostMail como aplicação no computador (PWA só do VhostMail; Silva, 18/11/2026): «Baixar o app do VhostMail» na gaveta instala-o.
     Dentro do painel (quadro) o navegador não oferece a instalação: abre-se a página própria (?app=1&instalar=1), que a oferece. */
  (function(){
    var pi=null,sozinho=false;try{sozinho=window.top===window}catch(e){}
    try{if(VM_CFG&&VM_CFG.conta)document.cookie='vm_conta='+encodeURIComponent(VM_CFG.conta)+';path=/api/vhost;max-age=31536000;SameSite=Lax'}catch(e){}
    function instalada(){try{return window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true}catch(e){return false}}
    /* Num separador o navegador não diz se a aplicação está instalada: guarda-se quando abre como aplicação ou quando se instala
       (o armazenamento é o mesmo); se voltar a oferecer a instalação é porque foi desinstalada */
    function marca(sim){try{if(sim)localStorage.setItem('vm-app-instalada','1');else localStorage.removeItem('vm-app-instalada')}catch(e){}}
    function jaInstalada(){if(instalada())return true;try{return localStorage.getItem('vm-app-instalada')==='1'}catch(e){return false}}
    /* ao abrir como aplicação (ou ao instalar), com o painel aberto, o servidor dá-lhe a sessão dela: fica ligada mesmo que o painel
       termine a sua (Silva, 30/11/2026) */
    function ligaApp(){if(sozinho&&instalada()){marca(true);pedeSessaoDaApp('ligar').catch(function(){})}}
    ligaApp();
    try{window.matchMedia('(display-mode: standalone)').addEventListener('change',ligaApp)}catch(e){}
    var JA='O VhostMail já está instalado: abra-o pelo menu de aplicações';
    function instrucoes(){
      var ua=navigator.userAgent,ios=/iphone|ipad|ipod/i.test(ua),mac=/Macintosh/.test(ua)&&!/Chrome|Edg/.test(ua);
      if(ios)return 'No iPhone ou iPad: toque em Partilhar e depois em «Adicionar ao ecrã principal».';
      if(mac)return 'No Safari do Mac: menu Ficheiro › «Adicionar ao Dock».';
      if(/Firefox/.test(ua))return 'O Firefox não instala aplicações: abra o VhostMail no Chrome ou no Edge.';
      return 'No Chrome ou no Edge: clique no ícone de instalar, ao lado do endereço, ou no menu ⋮ › «Instalar VhostMail».';
    }
    function dialogo(corpo,botoes){
      var o=modal('<h3>Instalar o VhostMail no computador</h3><p>Abre numa janela só dele, sem a barra do navegador, e fica no menu de aplicações.</p>'+corpo+'<div class="fbtns" style="margin-top:16px"><button class="btn g" data-c>Fechar</button>'+botoes+'</div>','fm');
      var c=o.querySelector('[data-c]');if(c)c.onclick=function(){o.remove()};
      return o;
    }
    function modalInstrucoes(){dialogo('<p style="color:var(--text-2)">'+instrucoes()+'</p>','')}
    function modalInstalar(){
      var o=dialogo('','<button class="btn p" data-i>Instalar</button>');
      var b=o.querySelector('[data-i]');
      if(b)b.onclick=function(){
        if(!pi){o.remove();modalInstrucoes();return}
        try{pi.prompt();pi.userChoice.then(function(r){pi=null;o.remove();if(r&&r.outcome==='accepted')toast('A instalar o VhostMail…')})}catch(e){o.remove();modalInstrucoes()}
      };
    }
    window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();pi=e;marca(false);if(sozinho&&/[?&]instalar=1/.test(location.search)&&!instalada())modalInstalar()});
    window.addEventListener('appinstalled',function(){pi=null;marca(true);if(sozinho)pedeSessaoDaApp('ligar').catch(function(){});toast('VhostMail instalado: abra-o pelo menu de aplicações')});
    /* aberto de propósito para instalar e o navegador não ofereceu (já instalado ou sem suporte): diz que já está, ou como se faz */
    if(sozinho&&/[?&]instalar=1/.test(location.search))setTimeout(function(){if(pi||instalada()||document.querySelector('.ov'))return;if(jaInstalada())toast(JA);else modalInstrucoes()},3500);
    function instalar(){
      var d=document.getElementById('drawer');if(d)d.classList.remove('open');
      if(instalada()){toast('Já está a usar o VhostMail como aplicação');return}
      if(!sozinho){window.open('/api/vhost/vhostmail?app=1&instalar=1','_blank','noopener');return}
      if(pi)modalInstalar();else modalInstrucoes();
    }
    window.vhostmailInstalar=instalar;
    window.addEventListener('click',function(e){
      var t=e.target;if(!t||!t.closest||!t.closest('[data-act=getapp]'))return;
      e.stopImmediatePropagation();e.preventDefault();instalar();
    },true);
    /* pop-up «Novidades» que aparece logo ao entrar: programar e-mails («Saiba mais») e baixar o VhostMail para o computador («Baixar agora») */
    newsPop=function(a){
      var ja=jaInstalada(); /* com a aplicação instalada não se volta a convidar a instalá-la */
      var p=pop('<button class="mx" aria-label="Fechar">'+ic('x')+'</button><h6>'+ic('megaphone')+'Novidades no VhostMail</h6><p>'+(ja?'Já pode programar e-mails.':'Já pode programar e-mails e baixar o VhostMail para o seu computador.')+'</p><div class="vm-lks"><a data-vmsm>Saiba mais</a>'+(ja?'':'<a data-vmbx>Baixar agora</a>')+'</div>',a,'whatsnew',{above:true});
      p.style.left=Math.max(8,a.getBoundingClientRect().left-24)+'px';
      p.querySelector('.mx').onclick=closeFloating;
      p.querySelector('[data-vmsm]').onclick=function(){closeFloating();featuresModal(imapOk)};
      var bx=p.querySelector('[data-vmbx]');if(bx)bx.onclick=function(){closeFloating();instalar()};
    };
  })();
  /* a largura da lista de e-mails muda-se arrastando a linha entre a lista e a leitura (duplo clique repõe) */
  (function(){
    var lista=document.getElementById('list'),leitura=document.getElementById('read'),main=lista&&lista.parentElement;
    if(!main||!lista||!leitura)return;
    var h=document.createElement('div');h.id='vmrz';h.setAttribute('role','separator');h.setAttribute('aria-label','Redimensionar a lista');
    main.insertBefore(h,leitura);
    function larg(v){return Math.max(260,Math.min(v,main.clientWidth-380))}
    function aplica(v){document.documentElement.style.setProperty('--vm-lw',larg(v)+'px')}
    try{var g=parseInt(localStorage.getItem('vm-lw'),10);if(g)aplica(g)}catch(e){}
    var x0=0,w0=0,on=false;
    h.addEventListener('pointerdown',function(e){on=true;x0=e.clientX;w0=lista.getBoundingClientRect().width;try{h.setPointerCapture(e.pointerId)}catch(x){}document.body.classList.add('vm-rz');e.preventDefault()});
    h.addEventListener('pointermove',function(e){if(on)aplica(w0+e.clientX-x0)});
    function fim(){if(!on)return;on=false;document.body.classList.remove('vm-rz');try{localStorage.setItem('vm-lw',String(Math.round(lista.getBoundingClientRect().width)))}catch(x){}}
    h.addEventListener('pointerup',fim);h.addEventListener('pointercancel',fim);
    h.addEventListener('dblclick',function(){document.documentElement.style.removeProperty('--vm-lw');try{localStorage.removeItem('vm-lw')}catch(e){}});
  })();
})();
`;

// Barra preta de cima, ligeiramente mais pequena (Silva, 11/11/2026): ícones e texto um pouco menores. A altura da
// barra (44 → 40 px) também desce o que depende dela (a página e a gaveta das definições).
export const INTEGRACAO_CSS = String.raw`
#ubar{height:40px}
#ubar button{height:28px;font-size:13px;gap:6px;padding:0 9px}
#ubar button svg{width:15px;height:15px}
#ubar .ui svg:last-child{width:12px;height:12px}
#ubar .ui2{width:30px;padding:0}
#ubar .ui2 svg{width:17px;height:17px}
#ubar .uav{width:24px;height:24px;font-size:12px;padding:0}
/* seta discreta ao lado do avatar: diz que abre um menu (também recebe o clique) */
#ubar .uav{position:relative;margin-right:16px}
#ubar .uav::after{content:'';position:absolute;left:100%;top:50%;margin:-4px 0 0 5px;width:4px;height:4px;border:solid #aaa;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
#app{height:calc(100vh - 80px)}
body.nobanner #app{height:calc(100vh - 40px)}
#drawer{top:80px}
body.nobanner #drawer{top:40px}
@media (max-width:900px){#ubar .ub svg{width:16px;height:16px}}
/* barra lateral compacta como a do Entrecampos (Silva, 11/11/2026): o ícone da pasta aberta e o do que está debaixo do rato
   ficam na cor de realce e o menu abre como uma GAVETA, igual à do painel: encostada à barra, sem cantos arredondados,
   da cor da barra, com a linha vermelha a acompanhar o cartão aberto (em cima, à direita e em baixo) e a sombra só para o lado em que abre */
#side .fold.sel svg,#side .fold:hover svg,#side .acct:hover svg,#side .addacct:hover svg,#side .sfoot button:hover svg,#side .appsw:hover>svg{color:#FF2B3A}
#side.col .fmore,#side.col .fold .fmore{display:none!important}
.sidefly{position:fixed;z-index:300;cursor:pointer}
.sidefly-in{display:flex;align-items:center;box-sizing:border-box;height:100%;padding:0 22px 0 18px;background:var(--side,#1E1E20);color:#fff;border:0;border-right:2px solid var(--brand,#E5202E);border-radius:0;box-shadow:12px 0 30px rgba(0,0,0,.18);font-size:14px;font-weight:400;white-space:nowrap;animation:vmfly .6s cubic-bezier(.25,.1,.25,1)}
/* sai da barra a deslizar devagar, como uma gaveta (Silva, 11/11/2026: o efeito de abrir não pode ser rápido): descobre-se da esquerda para a direita */
/* o texto da gaveta fica vermelho ao apontar */
.sidefly:hover .sidefly-in{color:#FF2B3A}
/* o botão de recolher/abrir a barra fica por cima da gaveta */
#side .collapse-btn{z-index:400}
@keyframes vmfly{from{clip-path:inset(-8px 100% -8px 0)}to{clip-path:inset(-8px -40px -8px 0)}}
/* faixa vermelha das notificações: só surge uns segundos depois de entrar (a classe vm-bn-on põe-na); sem ela a página ocupa o lugar da faixa */
body:not(.vm-bn-on) #banner{display:none}
#banner .bbtn{white-space:nowrap}
body:not(.vm-bn-on) #app{height:calc(100vh - 40px)}
body:not(.vm-bn-on) #drawer{top:40px}
#banner{overflow:hidden;animation:vmbn .35s ease}
.vm-minhas{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:5;max-height:200px;overflow-y:auto;padding:4px 0;background:var(--menu);border:1px solid var(--line);border-radius:6px;box-shadow:var(--shadow)}
.vm-minhas button{display:flex;align-items:center;gap:8px;width:100%;padding:3px 10px;font-size:13px;color:var(--text);text-align:left;cursor:pointer}
.vm-minhas button:hover{background:var(--hover)}
.vm-minhas .av{width:22px;height:22px;font-size:11px;border-radius:50%;background:var(--brand);color:#fff;display:grid;place-items:center;font-weight:600;flex:none}
.vm-minhas .em{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* o texto de um botão fica sempre numa só linha (Silva, 30/11/2026); nos dois cartões de «Adicionar conta» a margem encolhe para caber */
.btn{white-space:nowrap}
.addm .bt2 .btn{padding-left:6px;padding-right:6px}
.addm{max-height:calc(100vh - 24px);overflow-y:auto}
/* no telemóvel os dois cartões ficam um por baixo do outro: lado a lado, o texto do botão não cabia numa linha */
@media (max-width:520px){.addm .bt2{flex-direction:column}.addm .bt2>div+div{border-left:0;border-top:1px solid var(--brand-soft2);margin-top:18px;padding-top:18px}}
.vm-campo{position:relative}
.vm-campo.com-seta input{padding-right:40px}
.vm-seta{position:absolute;right:1px;top:1px;bottom:1px;width:36px;display:grid;place-items:center;color:var(--text-2);cursor:pointer}
.vm-seta[hidden]{display:none}
.vm-seta svg{width:16px;height:16px}
/* ícone à esquerda dentro do campo, numa caixa cinzenta, como nos campos do painel (icones-campos.css; os mesmos desenhos) */
.addm .tp [data-ic="mail"]{--ic:url("data:image/svg+xml,%3Csvg fill='%23E64A8B' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'%3E%3Cpath d='M48 64C21.5 64 0 85.5 0 112c0 15.1 7.1 29.3 19.2 38.4L236.8 313.6c11.4 8.5 27 8.5 38.4 0L492.8 150.4c12.1-9.1 19.2-23.3 19.2-38.4c0-26.5-21.5-48-48-48H48zM0 176V384c0 35.3 28.7 64 64 64H448c35.3 0 64-28.7 64-64V176L294.4 339.2c-22.8 17.1-54 17.1-76.8 0L0 176z'/%3E%3C/svg%3E")}
.addm .tp [data-ic="lock"]{--ic:url("data:image/svg+xml,%3Csvg fill='%23F08C00' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 448 512'%3E%3Cpath d='M144 144v48H304V144c0-44.2-35.8-80-80-80s-80 35.8-80 80zM80 192V144C80 64.5 144.5 0 224 0s144 64.5 144 144v48h16c35.3 0 64 28.7 64 64V448c0 35.3-28.7 64-64 64H64c-35.3 0-64-28.7-64-64V256c0-35.3 28.7-64 64-64H80z'/%3E%3C/svg%3E")}
.addm .tp [data-ic="user"]{--ic:url("data:image/svg+xml,%3Csvg fill='%237B4DDB' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 448 512'%3E%3Cpath d='M224 256A128 128 0 1 0 224 0a128 128 0 1 0 0 256zm-45.7 48C79.8 304 0 383.8 0 482.3C0 498.7 13.3 512 29.7 512H418.3c16.4 0 29.7-13.3 29.7-29.7C448 383.8 368.2 304 269.7 304H178.3z'/%3E%3C/svg%3E")}
.addm .tp [data-ic="globe"]{--ic:url("data:image/svg+xml,%3Csvg fill='%232D7FF9' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'%3E%3Cpath d='M352 256c0 22.2-1.2 43.6-3.3 64H163.3c-2.2-20.4-3.3-41.8-3.3-64s1.2-43.6 3.3-64H348.7c2.2 20.4 3.3 41.8 3.3 64zm28.8-64H503.9c5.3 20.5 8.1 41.9 8.1 64s-2.8 43.5-8.1 64H380.8c2.1-20.6 3.2-42 3.2-64s-1.1-43.4-3.2-64zm112.6-32H376.7c-10-63.9-29.8-117.4-55.3-151.6c78.3 20.7 142 77.5 171.9 151.6zm-149.1 0H167.7c6.1-36.4 15.5-68.6 27-94.7c10.5-23.6 22.2-40.7 33.5-51.5C239.4 3.2 248.7 0 256 0s16.6 3.2 27.8 13.8c11.3 10.8 23 27.9 33.5 51.5c11.6 26 20.9 58.2 27 94.7zm-209 0H18.6C48.6 85.9 112.2 29.1 190.6 8.4C165.1 42.6 145.3 96.1 135.3 160zM8.1 192H131.2c-2.1 20.6-3.2 42-3.2 64s1.1 43.4 3.2 64H8.1C2.8 299.5 0 278.1 0 256s2.8-43.5 8.1-64zM194.7 446.6c-11.6-26-20.9-58.2-27-94.6H344.3c-6.1 36.4-15.5 68.6-27 94.6c-10.5 23.6-22.2 40.7-33.5 51.5C272.6 508.8 263.3 512 256 512s-16.6-3.2-27.8-13.8c-11.3-10.8-23-27.9-33.5-51.5zM135.3 352c10 63.9 29.8 117.4 55.3 151.6C112.2 482.9 48.6 426.1 18.6 352H135.3zm358.1 0c-30 74.1-93.6 130.9-171.9 151.6c25.5-34.2 45.2-87.7 55.3-151.6H493.4z'/%3E%3C/svg%3E")}
.addm .tp input[data-ic],.addm .tp select[data-ic]{background-color:var(--input);background-image:var(--ic),linear-gradient(var(--hover),var(--hover)),linear-gradient(var(--line-2),var(--line-2));background-repeat:no-repeat;background-position:11px center,0 0,36px 0;background-size:14px,36px 100%,1px 100%;padding-left:46px!important;font-size:13px}
.addm .tp input+label,.addm .tp .vm-campo+label,.addm .tp .vm-end+label,.addm .tp .vm-gp+label{margin-top:12px}
.addm .tp .vm-gp{margin:0 0 4px;font-size:12.5px;line-height:1.45;color:var(--text-2)}
.addm .tp input+.vm-gp,.addm .tp .vm-campo+.vm-gp{margin-top:6px}
.addm .tp .vm-gp a{color:var(--brand)}
.vm-end{display:flex;align-items:center;gap:8px}
.vm-end input{flex:1;min-width:0}
.vm-end select{flex:2;min-width:0;height:38px;border:1px solid var(--brand);border-radius:4px;padding:0 8px;background:var(--input);color:var(--text)}
.whatsnew .vm-lks{display:flex;justify-content:space-between;gap:14px}
/* no telemóvel o domínio passa para a linha de baixo, para se ler inteiro */
@media (max-width:520px){.vm-end{flex-wrap:wrap}.vm-end select{flex-basis:100%}}
/* no telemóvel «Fazer upgrade» e «Escolher» não saem do ecrã (Silva, 30/11/2026): os planos ficam um por linha e, nas definições, o
   botão passa para baixo, com o texto numa só linha */
@media (max-width:640px){.plans .pg{grid-template-columns:1fr}}
@media (max-width:520px){.cardrow:has(.btn.u),.ro:has(.btn.u),.sigbox .hdr,.ghd{flex-wrap:wrap}.cardrow:has(.btn.u) .tx{flex:1 1 150px;min-width:0}.pop:has(.btn.u){left:8px!important;max-width:calc(100vw - 16px)}}
@keyframes vmbn{from{height:0;opacity:0}to{height:40px;opacity:1}}
#app{transition:height .35s ease}
`;
