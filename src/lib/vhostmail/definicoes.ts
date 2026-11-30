// VhostMail: as definições do maquete que passam a funcionar a sério, com o que o painel já faz no e-mail (/api/vhost/email).
// «Alterar senha» muda a senha da caixa aberta (Silva, 01/12/2026). Tudo isto pede a sessão do painel: a sessão própria da
// aplicação instalada não chega (src/lib/vhostmail/app-rotas.ts) e a pessoa é avisada.
// Escrito só com aspas simples e sem backticks: o texto vai para dentro de um <script>.
export const DEFINICOES_JS = String.raw`
/* ===== VhostMail: definições ===== */
(function(){
  var C=window.VM_CFG||{};
  function aberta(){return String(C.conta||'').toLowerCase()}
  var SEM_SESSAO='Para mudar esta definição, abra o painel e inicie sessão.';
  function resp(r){return r.json().catch(function(){return {}}).then(function(j){
    if(r.status===401||r.status===428)throw new Error(SEM_SESSAO);
    if(!r.ok)throw new Error(j.erro||'Não foi possível concluir.');
    return j;
  })}
  function ler(url){return fetch(url,{credentials:'same-origin',cache:'no-store'}).then(resp)}
  /* a conta do alojamento onde está a caixa aberta */
  function caixa(){
    var p=aberta().split('@');
    return ler('/api/vhost/vhostmail/contas?aberta='+encodeURIComponent(aberta())).then(function(j){
      var x=(j.dominios||[]).filter(function(y){return y.d===p[1]})[0];
      if(!x)throw new Error('Esta sessão não gere o domínio desta caixa.');
      return {conta:x.conta,d:x.d,u:p[0]};
    });
  }
  /* o mesmo, com o que o servidor tem agora sobre a caixa (espaço, reencaminhamentos, férias, resposta automática) */
  function estado(){
    return caixa().then(function(x){
      return ler('/api/vhost/email?conta='+encodeURIComponent(x.conta)+'&d='+encodeURIComponent(x.d)).then(function(j){
        x.caixa=(j.caixas||[]).filter(function(y){return y.nome===x.u})[0];
        if(!x.caixa)throw new Error('Esta caixa não foi encontrada no servidor.');
        x.ferias=(j.ferias||[]).filter(function(f){return f.acc===x.u})[0]||null;
        return x;
      });
    });
  }
  function gravar(x,corpo){
    corpo.conta=x.conta;corpo.dominio=x.d;
    return fetch('/api/vhost/email',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(corpo)}).then(resp);
  }
  function aviso(e){toast(esc((e&&e.message)||'Não foi possível concluir.'))}
  /* janela com um formulário: o botão só acende quando há o que enviar; Enter envia; em erro a janela fica aberta */
  function janela(titulo,texto,campos,botao,pronto,enviar){
    var o=modal('<h3>'+titulo+'</h3><p>'+texto+'</p>'+campos+'<div class="fbtns"><button class="btn g" data-c>Cancelar</button><button class="btn p" data-ok disabled>'+botao+'</button></div>','fm vm-def');
    var ok=o.querySelector('[data-ok]'),aEnviar=false;
    function ver(){ok.disabled=aEnviar||!pronto(o)}
    o.querySelectorAll('input').forEach(function(i){i.oninput=ver;i.onchange=ver;i.onkeydown=function(e){if(e.key==='Enter'){e.preventDefault();ok.click()}}});
    o.querySelector('[data-c]').onclick=function(){o.remove()};
    ok.onclick=function(){
      if(ok.disabled)return;aEnviar=true;ver();
      enviar(o).then(function(msg){o.remove();toast(msg)}).catch(function(e){aEnviar=false;ver();aviso(e)});
    };
    if(window.vmOlhos)window.vmOlhos(o);
    var i1=o.querySelector('input');if(i1)i1.focus();
    return o;
  }

  /* ---------- Alterar senha (da caixa aberta) ---------- */
  function mudarSenha(){
    janela('Alterar senha','<span>Nova senha da caixa</span> <b>'+esc(aberta())+'</b>. <span>Pelo menos 8 caracteres. O Outlook, o telemóvel e o webmail passam a pedir a nova.</span>',
      '<div class="fld"><label for="vm-s1">Nova senha</label><input id="vm-s1" type="password" autocomplete="new-password"></div><div class="fld"><label for="vm-s2">Confirmar nova senha</label><input id="vm-s2" type="password" autocomplete="new-password"></div>',
      'Alterar',
      function(o){var a=o.querySelector('#vm-s1').value;return a.length>=8&&a===o.querySelector('#vm-s2').value},
      function(o){var s=o.querySelector('#vm-s1').value;return caixa().then(function(x){return gravar(x,{acao:'conta-senha',user:x.u,senha:s})}).then(function(){return 'Senha alterada'})});
  }

  /* ---------- Encaminhamento ---------- */
  /* tirar um endereço: ficam os outros; sem nenhum, acaba o reencaminhamento e a caixa nunca se apaga */
  function pedidoTirar(u,fwd,sai){
    var r=fwd.filter(function(x){return x!==sai});
    return r.length?{acao:'fwd-editar',nome:u,destinos:r}:{acao:'fwd-apagar',nomes:[u],manterCaixa:true};
  }
  function paginaEncaminhar(corpo,x){
    var fwd=x.caixa.fwd,so=x.caixa.soReencaminha;
    corpo.innerHTML='<div class="cardrow"><div class="tx"><b>Traga os seus e-mails</b><small>Receba o e-mail de outra conta nesta caixa</small></div><button class="btn o" data-vm="trazer">Adicionar</button></div>'+
      '<div class="cardrow vm-fwd"><div class="tx"><b>Encaminhe e-mails</b><small>Encaminhe e-mails recebidos para até 3 endereços de e-mail</small>'+
      (fwd.length?'<div class="vm-chips">'+fwd.map(function(e){return '<span class="mtag"><span>'+esc(e)+'</span><button type="button" data-vmtira="'+esc(e)+'" aria-label="Remover">'+ic('x')+'</button></span>'}).join('')+'</div>':'')+
      (so?'<small>Esta caixa só reencaminha: não guarda cópia das mensagens.</small>':'')+
      '</div>'+(fwd.length<3?'<button class="btn o" data-vm="novo">Adicionar</button>':'')+'</div>';
    corpo.querySelector('[data-vm=trazer]').onclick=function(){bringModal()};
    var novo=corpo.querySelector('[data-vm=novo]');
    if(novo)novo.onclick=function(){
      janela('Encaminhar e-mails','<span>As mensagens que chegarem passam a seguir também para este endereço.</span>',
        '<div class="fld"><label for="vm-f1">Endereço de destino</label><input id="vm-f1" type="email" autocomplete="off" spellcheck="false" placeholder="nome@exemplo.com"></div>'+(so?'':'<label class="chkl"><input type="checkbox" id="vm-f2" checked><span>Guardar uma cópia nesta caixa</span></label>'),
        'Adicionar',
        function(o){var v=o.querySelector('#vm-f1').value.trim().toLowerCase();return /^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/.test(v)&&v!==aberta()&&fwd.indexOf(v)<0},
        function(o){var v=o.querySelector('#vm-f1').value.trim().toLowerCase(),c=o.querySelector('#vm-f2');
          return gravar(x,{acao:'fwd-criar',nomes:[x.u],destinos:[v],copia:so?false:c.checked}).then(function(){openSettings('forward');return 'Encaminhamento activado'})});
    };
    corpo.querySelectorAll('[data-vmtira]').forEach(function(b){b.onclick=function(){
      var e=b.dataset.vmtira;
      confirmDlg('Deixar de encaminhar?','<span>As mensagens deixam de seguir para</span> <b>'+esc(e)+'</b>.','Remover',function(){
        gravar(x,pedidoTirar(x.u,fwd,e)).then(function(){openSettings('forward');toast('Encaminhamento removido')}).catch(aviso);
      });
    }});
  }

  /* ---------- Resposta automática de férias ---------- */
  function dia(mais){var d=new Date(Date.now()+mais*86400000);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
  function paginaFerias(corpo,x){
    var f=x.ferias;
    if(!f&&x.caixa.resposta){
      corpo.innerHTML='<div class="cardrow"><div class="tx"><b>Resposta automática ligada</b><small>Esta caixa já tem uma resposta automática sem datas. Desligue-a para marcar férias.</small></div><button class="btn o" data-vm="desligar">Desligar</button></div>';
      corpo.querySelector('[data-vm=desligar]').onclick=function(){
        gravar(x,{acao:'resposta-apagar',users:[x.u]}).then(function(){openSettings('vacation');toast('Resposta automática desligada')}).catch(aviso);
      };
      return;
    }
    corpo.innerHTML='<p>Envie respostas automáticas para e-mails recebidos enquanto estiver ausente.</p><div class="cardrow vm-fer"><div class="vm-topo"><b>Activar resposta de férias</b><span class="toggle'+(f?' on':'')+'" role="switch" tabindex="0" aria-label="Activar resposta de férias"></span></div>'+
      '<div class="vm-form"'+(f?'':' hidden')+'><div class="vm-datas"><div class="fld"><label>Início</label><input type="date" data-de></div><div class="fld"><label>Fim</label><input type="date" data-ate></div></div><div class="fld"><label>Mensagem</label><textarea data-msg maxlength="5000"></textarea></div><button class="btn p" data-vm="guardar">Guardar</button></div></div>';
    var t=corpo.querySelector('.toggle'),form=corpo.querySelector('.vm-form'),de=corpo.querySelector('[data-de]'),ate=corpo.querySelector('[data-ate]'),msg=corpo.querySelector('[data-msg]'),go=corpo.querySelector('[data-vm=guardar]');
    de.value=f?f.de.slice(0,10):dia(0);ate.value=f?f.ate.slice(0,10):dia(7);msg.value=f?f.msg:'';
    t.onclick=function(e){
      e.stopPropagation();
      if(!f){form.hidden=!form.hidden;t.classList.toggle('on',!form.hidden);return}
      confirmDlg('Desligar a resposta de férias?','<span>A caixa deixa de responder sozinha.</span>','Desligar',function(){
        gravar(x,{acao:'ferias-apagar',users:[x.u]}).then(function(){openSettings('vacation');toast('Resposta de férias desligada')}).catch(aviso);
      });
    };
    t.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();t.click()}};
    go.onclick=function(){
      if(!de.value||!ate.value||ate.value<de.value){toast('Datas inválidas: o fim tem de ser depois do início.');return}
      if(!msg.value.trim()){toast('Escreva a mensagem.');return}
      go.disabled=true;
      gravar(x,{acao:'ferias-guardar',user:x.u,de:de.value+'T00:00',ate:ate.value+'T23:59',mensagem:msg.value.trim()})
        .then(function(){openSettings('vacation');toast('Resposta de férias guardada')}).catch(function(e){go.disabled=false;aviso(e)});
    };
  }

  /* ---------- escolhas guardadas neste navegador (VM_PREF, lido em cliente.ts) ---------- */
  var P=window.VM_PREF||(window.VM_PREF={});
  function guardaPref(){try{localStorage.setItem('vm-pref',JSON.stringify(P))}catch(e){}}
  function paginaGeral(corpo){
    var sb=corpo.querySelectorAll('.sb');if(sb.length<5)return;
    var todos=sb[2].querySelector('input'),h24=sb[3].querySelector('input'),ler=sb[4].querySelector('select');
    todos.checked=!!P.todos;h24.checked=!P.h12;ler.selectedIndex=P.ler||0;
    todos.onchange=function(){P.todos=todos.checked;guardaPref();renderSide()};
    h24.onchange=function(){P.h12=!h24.checked;guardaPref();if(window.vmReler)window.vmReler()};
    ler.onchange=function(){P.ler=ler.selectedIndex;guardaPref()};
  }
  /* «Ações de e-mail»: as que aparecem ao passar o rato numa mensagem, pela ordem escolhida («Guardar» guarda) */
  var HA={archive:['arch','Arquivar'],'trash-2':['del','Excluir'],pin:['pin','Fixar'],'mail-open':['vmread','Marcar como lido'],'circle-alert':['vmspam','Spam']};
  function ordenar(todas,guardadas){
    var r=[];
    (guardadas||[]).forEach(function(g){var a=todas.filter(function(x){return x[0]===g[0]})[0];if(a&&r.indexOf(a)<0){a[2]=g[1]?1:0;r.push(a)}});
    return r.concat(todas.filter(function(x){return r.indexOf(x)<0}));
  }
  if(P.acoes)VS.actions=ordenar(VS.actions,P.acoes);
  var _rl=renderList;
  renderList=function(){
    _rl();
    document.querySelectorAll('#list .it .hact').forEach(function(h){
      var m=get(+h.closest('.it').dataset.id);
      h.innerHTML=VS.actions.filter(function(a){return a[2]&&HA[a[0]]}).map(function(a){var x=HA[a[0]];return '<button data-ha="'+x[0]+'" data-tip="'+(x[0]==='pin'&&m&&m.pin?'Desafixar':x[1])+'">'+ic(a[0])+'</button>'}).join('');
    });
  };

  /* ---------- painel de leitura ---------- */
  if(P.painel===false){S.pane=false;document.body.classList.add('nopane')}
  /* as conversas ainda não se agrupam: o menu mostra o que acontece (uma a uma) */
  S.group=false;

  /* ---------- cada ecrã das definições, depois de o maquete o desenhar ---------- */
  var vez=0;
  function melhora(k){
    var corpo=document.querySelector('#settings .sbody');if(!corpo)return;
    var n=++vez;
    function actual(){return n===vez&&corpo.isConnected}
    if(k==='general'){paginaGeral(corpo)}
    else if(k==='security'){
      var s=corpo.querySelector('.cardrow .tx small');if(s)s.textContent=aberta();
    }else if(k==='account'){
      var p=corpo.querySelectorAll('.sb')[3];p=p&&p.querySelector('p');if(!p)return;
      p.textContent='A ler a caixa…';
      estado().then(function(x){
        if(!actual())return;
        var u=x.caixa.usadoMb,q=x.caixa.quotaMb;
        var pc=String(Math.round(u*1000/q)/10);if(!C.dic)pc=pc.replace('.',',');
        p.innerHTML=q?esc(u+' MB / '+q+' MB ('+pc+'%)'):esc(u+' MB')+' · <span>sem limite</span>';
      }).catch(function(e){if(actual())p.textContent=e.message});
    }else if(k==='forward'||k==='vacation'){
      corpo.innerHTML='<p>A ler a caixa…</p>';
      estado().then(function(x){if(actual())(k==='forward'?paginaEncaminhar:paginaFerias)(corpo,x)})
        .catch(function(e){if(actual())corpo.innerHTML='<p>'+esc(e.message)+'</p>'});
    }
  }
  var _def=openSettings;
  openSettings=function(k){_def(k);melhora(k||'account')};
  /* o que ainda não existe no servidor deixa de dizer que foi feito */
  var POR_FAZER='[data-act="2fa"],[data-act=sessions],[data-act=newrule],[data-act=impc],[data-act=reqaccess],[data-act=default],[data-act=grp-on]';
  function para(e){e.stopImmediatePropagation();e.preventDefault()}
  window.addEventListener('click',function(e){
    var t=e.target,x;if(!t||!t.closest)return;
    if(t.closest('[data-act=chpass]')){para(e);mudarSenha();return}
    if(t.closest(POR_FAZER)||(S.settings==='security'&&t.closest('#settings .toggle[data-tg]'))){para(e);toast('Ainda não disponível.');return}
    if(t.closest('[data-act=pane-on]')){P.painel=true;guardaPref()}
    if(t.closest('[data-act=pane-off]')){P.painel=false;guardaPref()}
    if(S.settings==='actions'&&t.closest('[data-act=saved]')){P.acoes=VS.actions.map(function(a){return [a[0],a[2]]});guardaPref();renderList()}
    if((x=t.closest('[data-ha=vmread],[data-ha=vmspam]'))){
      para(e);var id=+x.closest('.it').dataset.id;
      if(x.dataset.ha==='vmspam')spam([id]);else if(window.vmMarcaLida){window.vmMarcaLida([id],true);renderAll()}
    }
  },true);
  window.addEventListener('change',function(e){
    if(e.target&&e.target.matches&&e.target.matches('[data-csv]')){e.stopImmediatePropagation();e.target.value='';toast('Ainda não disponível.')}
  },true);
  renderList();
})();
`;

export const DEFINICOES_CSS = `
.vm-def .btn:disabled,.sbody .btn:disabled{opacity:.45;cursor:default}
.vm-def p b{color:var(--text);overflow-wrap:anywhere}
.sbody .cardrow .btn{white-space:nowrap}
.sbody .vm-fwd .tx{min-width:0}
.vm-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 4px}
.vm-chips .mtag{display:inline-flex;align-items:center;gap:4px;font-size:13px;overflow-wrap:anywhere}
.vm-chips button{display:grid;place-items:center;padding:0;cursor:pointer;color:inherit}
.vm-chips button svg{width:13px;height:13px}
.sbody .vm-fer{display:block;max-width:780px}
.vm-topo{display:flex;align-items:center;gap:12px}
.vm-topo b{flex:1}
.vm-form{margin-top:14px}
.vm-datas{display:flex;flex-wrap:wrap;gap:12px}
.vm-datas .fld{flex:1 1 140px}
/* no telemóvel a fotografia não se achata e as escolhas de «Geral» ficam numa coluna */
.sbody .bigav{flex:none}
@media (max-width:600px){.sbody .gr{grid-template-columns:minmax(0,1fr)!important}}
/* no telemóvel o botão passa para baixo do texto em vez de sair do ecrã */
@media (max-width:600px){.sbody .cardrow{flex-wrap:wrap}.sbody .cardrow .tx{flex:1 1 150px;min-width:0}.sbody .sb>div{flex-wrap:wrap}}
`;
