// VhostMail ↔ caixa real: a parte que corre na página do VhostMail (iframe do painel) e troca o conteúdo de exemplo do maquete
// pelas mensagens da caixa da conta aberta. Fala com /api/vhost/vhostmail/caixa (ler, marcar, mover, apagar, enviar…).
// O desenho do maquete não muda: só os dados e o que cada botão faz. Escrito só com aspas simples, sem backticks e sem «${»
// (o texto vai para dentro de um <script>, depois do código do maquete e de INTEGRACAO_JS).
export const CLIENTE_JS = String.raw`
/* ===== VhostMail: caixa real ===== */
(function(){
  var C=window.VM_CFG||{};
  var END=C.conta||'';
  var API='/api/vhost/vhostmail/caixa';
  var MESES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  var CORES=['#9BBF3A','#22A9B5','#6C5CE7','#F08A24','#2D7FF9','#B33771','#3B3B98','#1DB954'];
  var NOM={inbox:'INBOX',sent:'Sent',drafts:'Drafts',trash:'Trash',spam:'Junk',archive:'Archive',sched:'Programado'};
  var FIXO={};
  var PAS=[],IDS={},CARR={},CARG={},TENT={},PROX=0,ERRO={},ANEX=[],RASC=null,CHEIA=false;
  var A_FOLDERS={inbox:1,sent:1,drafts:1,trash:1,spam:1,archive:1,starred:1,sched:1};

  /* a caixa de exemplo do maquete sai: tudo o que se vê vem do servidor */
  M=[];S.sel=null;S.checked.clear();

  /* as escolhas das definições, neste navegador (mudam-se em definicoes.ts) */
  var PREF=window.VM_PREF={};
  try{var gp=JSON.parse(localStorage.getItem('vm-pref')||'{}');for(var gk in gp)PREF[gk]=gp[gk]}catch(e){}
  function relogio(d){var h=d.getHours(),m=dois(d.getMinutes());return PREF.h12?(h%12||12)+':'+m+(h<12?' AM':' PM'):dois(h)+':'+m}

  /* ---- rótulos: a lista e o que cada mensagem leva ficam guardados neste navegador, por caixa ---- */
  var ROT={},PIN={},CHR='vm-rot:'+END,ULT='';
  S.labels=[];
  try{var gr=JSON.parse(localStorage.getItem(CHR)||'{}');if(gr.l&&gr.l.length)S.labels=gr.l;ROT=gr.a||{};PIN=gr.p||{}}catch(e){}
  S.labels.forEach(function(l){var n=parseInt(String(l.id).slice(1),10);if(n>NID)NID=n});
  /* tarefas desta caixa (guardadas neste navegador; saem as de exemplo do maquete) */
  var CHT='vm-tar:'+END,ULT2='';
  tasks.length=0;
  try{JSON.parse(localStorage.getItem(CHT)||'[]').forEach(function(t){tasks.push(t)})}catch(e){}
  function gravaRot(){
    try{var t2=JSON.stringify(tasks);if(t2!==ULT2){ULT2=t2;localStorage.setItem(CHT,t2)}}catch(e){}
    try{
      var ids={};S.labels.forEach(function(l){ids[l.id]=1});
      M.forEach(function(m){var k=m._p+'|'+m._u;var ls=(m.labels||[]).filter(function(i){return ids[i]});if(ls.length)ROT[k]=ls;else delete ROT[k];if(m.pin)PIN[k]=1;else delete PIN[k]});
      var t=JSON.stringify({l:S.labels,a:ROT,p:PIN});
      if(t!==ULT){ULT=t;localStorage.setItem(CHR,t)}
    }catch(e){}
  }

  /* o painel às vezes está ocupado (503): tenta mais duas vezes antes de avisar. Sem «status» no erro = não houve rede */
  function apiRede(acao,d,tent){
    d=d||{};d.end=END;d.acao=acao;tent=tent||0;
    return fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(d)}).then(function(r){
      return r.json().catch(function(){return {}}).then(function(j){
        if(r.status===503&&tent<2)return new Promise(function(ok){setTimeout(ok,1500)}).then(function(){return apiRede(acao,d,tent+1)});
        if(!r.ok){var x=new Error(j.erro||'Não foi possível concluir.');x.status=r.status;throw x}
        SEMREDE=false;
        return j;
      });
    });
  }

  /* ---- sem ligação: lê-se o que ficou guardado neste aparelho e as acções esperam na fila (regras em offline.ts) ---- */
  var CHF='vm-fila:'+END,CHP='vm-pastas:'+END,SEMREDE=false,ENVIANDO=false,FAIXA=null;
  var ESCREVE={marcar:1,mover:1,apagar:1,criarPasta:1,rascunho:1,enviar:1,agendar:1};
  function semLigacao(){return navigator.onLine===false||SEMREDE}
  function dic(t){return (C.dic&&C.dic[t])||t}
  function lerFila(){try{return JSON.parse(localStorage.getItem(CHF)||'[]')}catch(e){return []}}
  function gravarFila(f){localStorage.setItem(CHF,JSON.stringify(f));faixaRede()}
  function guarda(acao,d){
    var maus=d.msg?vmFila.maus(d.msg):[];
    if(maus.length){
      if(acao!=='rascunho')return Promise.reject(new Error('Endereço de destinatário inválido.'));
      d=Object.assign({},d,{msg:Object.assign({},d.msg)});maus.forEach(function(k){d.msg[k]=''});
    }
    var op={id:Date.now()+'-'+Math.random().toString(36).slice(2),acao:acao,d:d,rasc:pasta('drafts')};
    try{gravarFila(vmFila.junta(lerFila(),op))}catch(e){return Promise.reject(new Error('Não há espaço neste aparelho para guardar a mensagem: espere pela ligação.'))}
    return Promise.resolve({offline:true});
  }
  /* os textos das mensagens lidas (as últimas 200) ficam neste aparelho */
  function chaveCorpo(p,u){return '/vm-corpo/'+encodeURIComponent(END)+'/'+encodeURIComponent(p)+'/'+u}
  function guardaCorpo(k,r){
    if(!window.caches)return;
    caches.open('vm-corpo').then(function(c){
      return c.put(k,new Response(JSON.stringify(r),{headers:{'Content-Type':'application/json'}})).then(function(){return c.keys()}).then(function(l){return Promise.all(l.slice(0,Math.max(0,l.length-200)).map(function(q){return c.delete(q)}))});
    }).catch(function(){});
  }
  function lerCorpo(k){
    if(!window.caches)return Promise.resolve(null);
    return caches.open('vm-corpo').then(function(c){return c.match(k)}).then(function(x){return x?x.json():null}).catch(function(){return null});
  }
  function api(acao,d){
    d=d||{};
    if(ESCREVE[acao]){
      /* com acções à espera, as novas entram atrás delas (a ordem conta) */
      if(navigator.onLine===false||lerFila().length){var g=guarda(acao,d);g.then(sincroniza,function(){});return g}
      return apiRede(acao,Object.assign({},d)).catch(function(e){
        if(e.status)throw e;
        SEMREDE=true;faixaRede();
        /* um envio interrompido pode já ter saído: não se repete sozinho */
        if(acao==='enviar'||acao==='agendar')throw new Error('A ligação falhou: veja em Enviado e, se não saiu, tente de novo.');
        return guarda(acao,d);
      });
    }
    return apiRede(acao,d).then(function(r){
      if(acao==='pastas'){try{localStorage.setItem(CHP,JSON.stringify(r))}catch(e){}}
      else if(acao==='lista'&&r.mensagens)r.mensagens=vmFila.aplica(lerFila(),d.pasta,r.mensagens);
      else if(acao==='ler')guardaCorpo(chaveCorpo(d.pasta,d.uids[0]),r);
      return r;
    },function(e){
      if(e.status)throw e;
      SEMREDE=true;faixaRede();
      var falta=new Error('Sem ligação: isto ainda não está guardado neste aparelho.');
      if(acao==='pastas'){var p=null;try{p=JSON.parse(localStorage.getItem(CHP)||'null')}catch(x){}if(p)return p}
      if(acao==='lista'){var l=lerCache(d.pasta);if(l)return {mensagens:vmFila.aplica(lerFila(),d.pasta,l)}}
      if(acao==='ler')return lerCorpo(chaveCorpo(d.pasta,d.uids[0])).then(function(c){
        if(!c)throw falta;
        if(!d.naoLida)guarda('marcar',{pasta:d.pasta,uids:d.uids,juntar:['Seen'],tirar:[]});
        return c;
      });
      throw falta;
    });
  }
  /* a faixa vermelha do cimo diz que não há ligação e quantas acções esperam; depois volta ao que era */
  function faixaRede(){
    var b=document.getElementById('banner');if(!b||!b.firstChild)return;
    var n=lerFila().length,sem=semLigacao();
    if(!sem&&!n){
      if(FAIXA){b.firstChild.nodeValue=FAIXA.texto;document.body.classList.toggle('vm-bn-on',FAIXA.aberta);document.body.classList.remove('vm-off');FAIXA=null}
      return;
    }
    if(!FAIXA)FAIXA={texto:b.firstChild.nodeValue,aberta:document.body.classList.contains('vm-bn-on')};
    var t=dic(sem?'Sem ligação: as acções ficam guardadas e sincronizam quando voltar à rede.':'A sincronizar as acções guardadas…');
    if(n)t+=' ('+n+' '+dic('à espera')+')';
    b.firstChild.nodeValue=t+' ';
    document.body.classList.add('vm-bn-on','vm-off');
  }
  function sincroniza(){
    faixaRede();
    if(ENVIANDO||navigator.onLine===false||!lerFila().length)return;
    function corre(){
      ENVIANDO=true;
      function fim(){ENVIANDO=false;faixaRede()}
      return vmFila.repete({ler:lerFila,gravar:gravarFila,pedir:apiRede,aviso:function(t){toast(esc(t))}}).then(function(feitas){
        fim();
        if(!feitas.length)return;
        if(!lerFila().length)toast('Sincronizado');
        recarregar([S.folder,'inbox','sent','drafts','trash'].filter(function(k,i,l){return l.indexOf(k)===i&&k!=='starred'&&(k===S.folder||CARR[k])}));
      },fim);
    }
    /* uma janela de cada vez, para nada sair em dobro */
    if(navigator.locks)navigator.locks.request(CHF,{ifAvailable:true},function(l){return l?corre():null});else corre();
  }
  function falha(e){toast(esc((e&&e.message)||'Não foi possível concluir.'))}
  function tam(n){return n<1024?n+' B':n<1048576?Math.round(n/1024)+' KB':(n/1048576).toFixed(1)+' MB'}
  function dois(n){return (n<10?'0':'')+n}
  function quando(ts){
    if(!ts)return '';
    var d=new Date(ts*1000),h=new Date();
    if(d.toDateString()===h.toDateString())return 'hoje '+relogio(d);
    return MESES[d.getMonth()]+' '+d.getDate()+' '+d.getFullYear();
  }
  function longa(ts){
    if(!ts)return '';
    var d=new Date(ts*1000);
    return MESES[d.getMonth()]+' '+d.getDate()+' '+d.getFullYear()+', '+relogio(d);
  }
  function attr(s){return String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')}
  function primeiro(para){
    var s=String(para||'').split(',')[0].trim(),m=s.match(/^"?([^"<]*?)"?\s*<([^>]+)>/);
    return m?{n:(m[1].trim()||m[2]),e:m[2]}:{n:s,e:s};
  }

  /* ---- pastas: nomes do servidor ↔ chaves do maquete ---- */
  function mapa(){
    var pats={sched:/^(programad|scheduled)/i,sent:/^(sent|enviad)/i,drafts:/^(draft|rascunho)/i,trash:/^(trash|lixeira|deleted|bin)/i,spam:/^(junk|spam)/i,archive:/^(archive|arquiv)/i};
    PAS.forEach(function(p){
      var base=p.n.split(/[\/.]/).pop();
      for(var k in pats){if(!FIXO[k]&&pats[k].test(base)){NOM[k]=p.n;FIXO[k]=1}}
    });
    var usados={};usados.INBOX=1;for(var k2 in NOM)usados[NOM[k2]]=1;
    S.custom.length=0;
    PAS.forEach(function(p){var base=p.n.split(/[\/.]/).pop(),especial=false;for(var k3 in pats)if(pats[k3].test(base))especial=true;if(!usados[p.n]&&!especial)S.custom.push({id:'c:'+p.n,name:p.n.replace(/[<>&"]/g,'')})});
  }
  function pasta(k){return A_FOLDERS[k]&&NOM[k]?NOM[k]:(String(k).indexOf('c:')===0?String(k).slice(2):NOM[k]||k)}
  function chave(p){
    if(p==='INBOX')return 'inbox';
    for(var k in NOM)if(NOM[k]===p)return k;
    return 'c:'+p;
  }
  function refPastas(){
    return api('pastas').then(function(r){
      PAS=r.pastas||[];mapa();
      var ib=PAS.filter(function(p){return p.n==='INBOX'})[0];
      if(ib&&!PROX)PROX=ib.proximo;
      renderSide();
      return r;
    });
  }
  function novas(k){
    var p=pasta(k),x=PAS.filter(function(q){return q.n===p})[0];
    return x?x.novas:0;
  }

  /* ---- mensagens ---- */
  function conv(x,p){
    var k=chave(p),env=(k==='sent'||k==='drafts'||k==='sched'),pr=primeiro(x.para);
    var id=IDS[p+'|'+x.uid]||(IDS[p+'|'+x.uid]=++NID);
    var nome=env?('Para: '+(pr.n||'(sem destinatário)')):(x.de||x.end||'(sem remetente)');
    return {id:id,f:k,from:nome,email:env?pr.e:x.end,to:x.para||'',date:quando(x.quando),subj:x.assunto||'(sem assunto)',prev:(x.snippet||'').replace(/\s+/g,' ').slice(0,160),
      body:['A carregar…'],unread:!x.lida,star:!!x.estrela,att:x.anexo?[{n:'',s:''}]:[],color:CORES[(x.uid||id)%CORES.length],draft:!!x.rascunho,pin:!!PIN[p+'|'+x.uid],labels:(ROT[p+'|'+x.uid]||[]).filter(function(i){return S.labels.some(function(l){return l.id===i})}),_p:p,_u:x.uid,_dl:longa(x.quando),_q:x.quando||0};
  }
  /* a lista de cada pasta guarda-se neste navegador: ao abrir, pinta logo a da última vez e a do servidor chega a seguir e substitui-a */
  var CHL='vm-lista:'+END+':';
  function lerCache(p){try{return JSON.parse(localStorage.getItem(CHL+p)||'null')}catch(e){return null}}
  function gravaCache(p,ms){try{localStorage.setItem(CHL+p,JSON.stringify(ms.slice(0,150)))}catch(e){}}
  function carregar(k,forcar){
    if(CARR[k]&&!forcar)return CARR[k];
    var p=pasta(k);delete ERRO[k];CARG[k]=true;TENT[k]=true;
    if(!M.some(function(m){return m._p===p})){
      var cc=lerCache(p);
      if(cc){var ms=cc.map(function(x){return conv(x,p)});ms.sort(function(a,b){return b._q-a._q});M=M.concat(ms);CARG[k]=false;renderAll();CARG[k]=true}
    }
    var pr=api('lista',{pasta:p,max:150}).then(function(r){
      gravaCache(p,r.mensagens||[]);
      var novos=(r.mensagens||[]).map(function(x){var m=conv(x,p);var antigo=M.filter(function(o){return o._p===p&&o._u===x.uid})[0];if(antigo&&antigo._cor){m._cor=antigo._cor;m.att=antigo.att;m.body=antigo.body;['_para','_cc','_mid','_ref','_trad','_mostrarTrad','_dl'].forEach(function(k){if(antigo[k]!==undefined)m[k]=antigo[k]});if(antigo._para)m.to=antigo.to}return m});
      /* o mais recente em cima: ordena-se antes de entrar na caixa (depois de juntar, a ordem já não mudava) */
      novos.sort(function(a,b){return b._q-a._q});
      M=M.filter(function(m){return m._p!==p}).concat(novos);
      CHEIA=true;
      return novos;
    }).catch(function(e){ERRO[k]=e.message||'Não foi possível ler a pasta.';CARR[k]=null;return []}).then(function(n){CARG[k]=false;renderAll();if(k===S.folder)adiantar();return n});
    CARR[k]=pr;
    return pr;
  }
  function recarregar(ks){ks.forEach(function(k){CARR[k]=null;if(k===S.folder||k==='inbox'||CHEIA)carregar(k,true)});refPastas().catch(function(){})}

  var BOTOES=[['b-arch','archive','Arquivar'],['b-del','trash-2','Excluir'],['b-read','mail-open','Marcar como lido'],['b-unread','mail','Marcar como não lido'],['b-star','star','Marcar como favorito'],['b-move','folder-input','Mover para a pasta']];

  /* lista: a carregar / erro / favoritos de todas as pastas já abertas */
  var _rl=renderList;
  renderList=function(){
    /* cada pasta tenta-se UMA vez sozinha; se falhar, mostra o erro e só volta a tentar no botão (nunca em ciclo) */
    if(S.folder==='starred'){['inbox','sent','archive','drafts'].forEach(function(k){if(!TENT[k])carregar(k)})}
    else if(S.labelView){['inbox','sent','archive','drafts'].forEach(function(k){if(!TENT[k])carregar(k)})}
    else if(!TENT[S.folder])carregar(S.folder);
    _rl();
    /* com e-mails seleccionados, os botões deles ficam no cimo da lista, no lugar do nome da pasta (Silva, 30/11/2026) */
    var n=S.checked.size,tt=n&&($('#list .lhead .rhead')||$('#list .lhead .ttl'));
    if(tt)tt.outerHTML='<div class="bulk"><span class="n">'+n+'</span>'+BOTOES.map(function(b){return '<button data-act="'+b[0]+'" data-tip="'+b[2]+'" aria-label="'+b[2]+'">'+ic(b[1])+'</button>'}).join('')+'</div>';
    var vazio=$('#list .empty');
    if(vazio&&ERRO[S.folder]){
      vazio.innerHTML='<span>'+esc(ERRO[S.folder])+'<br><button class="btn p" data-vm="retry" style="margin-top:12px">Tentar de novo</button></span>';
    }else if(vazio&&CARG[S.folder]&&!S.q){
      vazio.querySelector('span').textContent='A carregar…';
    }
  };

  /* ---- contadores da barra lateral (os verdadeiros, do servidor) ---- */
  var _rs=renderSide;
  renderSide=function(){
    _rs();
    $$('#sfolders .fold[data-f]').forEach(function(el){
      var f=el.dataset.f,c=el.querySelector('.cnt');if(c)c.remove();
      if(f==='inbox'||f==='spam'||f.indexOf('c:')===0||PREF.todos){
        var n=novas(f);
        if(n>0){var s=document.createElement('span');s.className='cnt';s.textContent=n;var fm=el.querySelector('.fmore');el.insertBefore(s,fm||null)}
      }
    });
  };

  /* ---- ler uma mensagem ---- */
  window.vmAjusta=function(f){
    try{
      var d=f.contentDocument;
      var aj=function(){f.style.height=(d.documentElement.scrollHeight+4)+'px'};
      aj();setTimeout(aj,300);
      [].forEach.call(d.querySelectorAll('img'),function(i){i.addEventListener('load',aj)});
    }catch(e){}
  };
  function corpoHTML(m){
    if(!m._cor)return m._erro?esc(m._erro):'A carregar…';
    var x=m._cor,miolo=x.html||('<pre>'+String(x.texto||'').replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</pre>');
    if(m._mostrarTrad&&m._trad)miolo='<div class="vmt">Traduzido automaticamente para português</div><pre>'+String(m._trad.texto||'').replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</pre>';
    var doc='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: https: http:; style-src \'unsafe-inline\'"><base target="_blank">'+
      '<style>html{background:#fff;color:#222}body{margin:0;font:'+(innerWidth<=430?13:innerWidth<1500?13.5:14)+'px/1.55 -apple-system,system-ui,Segoe UI,sans-serif;word-wrap:break-word}img{max-width:100%;height:auto}pre{white-space:pre-wrap;font:inherit;margin:0}blockquote{margin:0 0 0 8px;padding-left:10px;border-left:3px solid #ddd}a{color:#c01825}.vmt{font-size:12px;color:#777;margin:0 0 10px;padding-bottom:8px;border-bottom:1px dashed #ddd}</style>'+miolo;
    return '<iframe class="vm-corpo" sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin" referrerpolicy="no-referrer" srcdoc="'+attr(doc)+'" onload="vmAjusta(this)" style="width:100%;border:0;display:block;height:140px;border-radius:4px;background:#fff"></iframe>';
  }
  var _mc=msgCard;
  msgCard=function(m){
    if(!m._u)return _mc(m);
    var d0=m.date,a0=m.att;m.date=m._dl||m.date;if(!m._cor)m.att=[];
    var h=_mc(m);m.date=d0;m.att=a0;
    return h.replace(/<div class="mbody">[\s\S]*?<\/div>(?=\s*(?:<div class="mfiles">|<div class="mfoot">))/,function(){return '<div class="mbody vm-real">'+corpoHTML(m)+'</div>'});
  };
  /* «calada» = leitura de antemão: não marca como lida nem redesenha a lista. Devolve uma promessa (verdadeiro se leu) */
  function abrirCorpo(m,calada,porLer){
    if(m._cor||!m._u||m._pedido)return Promise.resolve(false);
    m._pedido=true;
    var pedida=m;
    return api('ler',{pasta:m._p,uids:[m._u],naoLida:!!(calada||porLer)}).then(function(r){
      /* a lista pode ter chegado de novo entretanto: o texto vai para a mensagem que lá está agora (ficava «A carregar…») */
      pedida._pedido=false;m=get(pedida.id)||pedida;
      m._cor=r;
      m.att=(r.anexos||[]).map(function(a){return {n:a.nome,s:tam(a.tam),i:a.i}});
      m._para=r.para;m._cc=r.cc;m._mid=r.mid;m._ref=r.ref;m.to=r.para||m.to;
      m.prev=m.prev||String(r.texto||'').replace(/\s+/g,' ').slice(0,160);
      if(S.sel===m.id)renderRead();if(!calada)renderList();
      if(m.f==='drafts'&&pedida._abrirRascunho){pedida._abrirRascunho=false;RASC={p:m._p,u:m._u};ANEX=[];openCompose({to:r.para||'',subj:m.subj==='(sem assunto)'?'':m.subj,body:r.html||String(r.texto||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/\n/g,'<br>')})}
      if(!calada)refPastas().catch(function(){});
      return true;
    }).catch(function(e){pedida._pedido=false;m=get(pedida.id)||pedida;if(!calada||S.sel===m.id){m._erro=e.message||'Não foi possível abrir a mensagem.';if(S.sel===m.id)renderRead()}return false});
  }
  /* para a mensagem abrir logo: o texto das 8 primeiras da pasta lê-se de antemão, uma de cada vez; à primeira falha pára */
  var ADIANTA=false;
  function adiantar(){
    if(ADIANTA||document.hidden)return;
    var quantas=window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches?30:8; /* instalada: mais textos à mão para quando não houver rede */
    var m=visible().slice(0,quantas).filter(function(x){return x._u&&x.f!=='drafts'&&!x._cor&&!x._pedido&&!x._erro})[0];
    if(!m)return;
    ADIANTA=true;
    abrirCorpo(m,true).then(function(leu){ADIANTA=false;if(leu)adiantar()});
  }
  var _om=openMail;
  openMail=function(id){
    var m=get(id),nova=m&&m.unread,espera=[0,500,2000,-1][PREF.ler||0]||0; /* quando se marca como lida */
    if(m&&m._u&&m.f==='drafts'){m._abrirRascunho=true;m.unread=false;abrirCorpo(m);S.sel=null;renderAll();return}
    _om(id);
    if(m&&m._u){
      m._erro='';
      if(nova&&espera){ /* fica por ler até passar o tempo escolhido; «Manualmente» não marca */
        m.unread=true;renderAll();
        if(espera>0)setTimeout(function(){var x=get(id);if(x&&S.sel===id&&x.unread){marcaLida([id],true);renderAll()}},espera);
      }else if(nova&&(m._cor||m._pedido))marcaLida([m.id],true); /* o texto veio (ou vem) sem marcar como lida */
      abrirCorpo(m,false,!!(nova&&espera));
    }
  };

  /* ---- traduzir a mensagem para português (botão ao lado de «Resumo com IA») ---- */
  /* No computador o Chrome traduz no próprio aparelho: sem limite de tamanho e o texto não sai daqui (Silva, 30/11/2026).
     Sem esse tradutor (telemóvel, outros navegadores), sem certeza da língua, se falhar ou ficar 20 s parado, segue-se pelo servidor. */
  function noAparelho(assunto,texto){
    return new Promise(function(ok,falhou){
      var prazo;
      function andou(){clearTimeout(prazo);prazo=setTimeout(falhou,20000)}
      function vigiar(x){x.addEventListener('downloadprogress',andou)}
      window.LanguageDetector.create({monitor:vigiar}).then(function(d){return d.detect(texto.slice(0,3000))}).then(function(r){
        var de=(r[0]||{}).detectedLanguage||'und';
        if(de==='und'||r[0].confidence<0.5)throw new Error('sem certeza'); /* textos curtos enganam o detector */
        if(de.slice(0,2)==='pt')return {idioma:'pt'};
        andou();
        return window.Translator.create({sourceLanguage:de,targetLanguage:'pt',monitor:vigiar}).then(function(t){
          /* linha a linha, para manter os parágrafos; as muito compridas vão aos pedaços */
          function linha(l){
            if(!l.trim())return Promise.resolve(l);
            return l.match(/[\s\S]{1,2000}(?=\s|$)|[\s\S]{1,2000}/g).reduce(function(antes,p){
              return antes.then(function(feito){return t.translate(p.trim()).then(function(x){andou();return feito?feito+' '+x:x})});
            },Promise.resolve(''));
          }
          /* no texto simples as frases vêm partidas a meio da linha: juntam-se antes */
          var linhas=texto.replace(/\r/g,'').replace(/([^\n]{55,}[^\n.!?:])\n(?=[a-zà-ÿ])/g,'$1 ').split('\n');
          return [assunto].concat(linhas).reduce(function(antes,l){
            return antes.then(function(feitas){return linha(l).then(function(x){feitas.push(x);return feitas})});
          },Promise.resolve([])).then(function(f){return {idioma:de,traducoes:[f[0],f.slice(1).join('\n')]}});
        });
      }).then(function(r){clearTimeout(prazo);ok(r)},function(e){clearTimeout(prazo);falhou(e)});
      andou();
    });
  }
  function textoDe(m){
    var x=m._cor||{};
    if(x.texto&&String(x.texto).trim())return String(x.texto);
    try{
      var d=new DOMParser().parseFromString(x.html||'','text/html');
      [].forEach.call(d.querySelectorAll('style,script'),function(n){n.remove()});
      [].forEach.call(d.querySelectorAll('br,p,div,tr,li,h1,h2,h3,h4'),function(n){n.insertAdjacentText('afterend','\n')});
      return (d.body.textContent||'').replace(/\n{3,}/g,'\n\n').trim();
    }catch(e){return ''}
  }
  var _rrT=renderRead;
  renderRead=function(){
    _rrT();
    var m=S.sel&&get(S.sel);if(!m||!m._u||!m._cor)return;
    var t=document.querySelector('#read .rtitle');if(!t||t.querySelector('[data-vmtrad]'))return;
    var b=document.createElement('button');b.className='ai';b.setAttribute('data-vmtrad','1');
    b.innerHTML=ic('globe')+(m._tradBusy?'A traduzir…':m._mostrarTrad?'Ver original':'Traduzir');
    t.appendChild(b);
    if(m._mostrarTrad&&m._trad&&m._trad.assunto){var h=t.querySelector('h1');if(h)h.textContent=m._trad.assunto}
  };
  document.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('#read [data-vmtrad]');if(!b)return;
    e.stopImmediatePropagation();e.preventDefault();
    var m=S.sel&&get(S.sel);if(!m||!m._cor||m._tradBusy)return;
    if(m._mostrarTrad){m._mostrarTrad=false;renderRead();return}
    if(m._trad){m._mostrarTrad=true;renderRead();return}
    var texto=textoDe(m);
    if(!texto.trim()){toast('Esta mensagem não tem texto para traduzir');return}
    m._tradBusy=true;renderRead();
    noAparelho(m.subj||'',texto)
      .catch(function(){
        return fetch('/api/vhost/traduzir',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({textos:[m.subj||'',texto],para:'pt'})})
          .then(function(r){return r.json().catch(function(){return {}}).then(function(j){if(!r.ok)throw new Error(j.erro||'Não foi possível traduzir.');return j})});
      })
      .then(function(j){
        m._tradBusy=false;
        if(j.idioma==='pt'){toast('A mensagem já está em português');renderRead();return}
        m._trad={assunto:(j.traducoes||[])[0]||'',texto:(j.traducoes||[])[1]||''};m._mostrarTrad=true;renderRead();
      })
      .catch(function(err){m._tradBusy=false;renderRead();falha(err)});
  },true);

  /* ---- imprimir a mensagem aberta (cabeçalho + corpo), por um quadro invisível ---- */
  printModal=function(m){
    if(!m)return;
    if(!m._cor){toast('A mensagem ainda está a carregar');return}
    var corpo=m._cor.html||('<pre style="white-space:pre-wrap;font:inherit">'+String(m._cor.texto||'').replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</pre>');
    var cab='<h2 style="margin:0 0 6px;font:600 18px sans-serif">'+esc(m.subj)+'</h2><div style="color:#555;font:13px/1.5 sans-serif;border-bottom:2px solid #E5202E;padding-bottom:10px;margin-bottom:14px">De: '+esc(m.from)+(m.email?' &lt;'+esc(m.email)+'&gt;':'')+'<br>Para: '+esc(m._para||m.to||'')+'<br>Data: '+esc(m._dl||m.date)+'</div>';
    var f=document.createElement('iframe');f.style.cssText='position:fixed;left:-9999px;top:0;width:800px;height:600px;border:0';
    f.setAttribute('sandbox','allow-same-origin allow-modals');
    f.srcdoc='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: https: http:; style-src \'unsafe-inline\'">'+cab+corpo;
    f.onload=function(){try{f.contentWindow.focus();f.contentWindow.print()}catch(e){toast('Não foi possível imprimir')}setTimeout(function(){f.remove()},60000)};
    document.body.appendChild(f);
  };

  /* ---- anexos: descarregar ---- */
  function descarregar(m,i){
    if(semLigacao()){toast('Sem ligação: os anexos só se descarregam com rede');return}
    var a=document.createElement('a');
    a.href=API+'?end='+encodeURIComponent(END)+'&pasta='+encodeURIComponent(m._p)+'&uid='+m._u+'&i='+i;
    a.download='';document.body.appendChild(a);a.click();a.remove();
  }
  attachPreview=function(a){var m=get(S.sel);if(m&&a&&a.i!==undefined)descarregar(m,a.i)};
  function todosAnexos(m){(m.att||[]).forEach(function(a,n){setTimeout(function(){descarregar(m,a.i)},n*400)})}

  /* ---- marcar / mover / apagar ---- */
  function agrupar(ids){
    var g={};
    ids.forEach(function(id){var m=get(id);if(m&&m._u)(g[m._p]=g[m._p]||[]).push(m._u)});
    return g;
  }
  function sinais(ids,juntar,tirar){
    var g=agrupar(ids);
    Object.keys(g).forEach(function(p){
      api('marcar',{pasta:p,uids:g[p],juntar:juntar,tirar:tirar}).then(function(){refPastas().catch(function(){})}).catch(function(e){falha(e);recarregar([chave(p)])});
    });
  }
  function marcaLida(ids,lida){
    ids.forEach(function(id){var m=get(id);if(m)m.unread=!lida});
    sinais(ids,lida?['Seen']:[],lida?[]:['Seen']);
  }
  window.vmMarcaLida=marcaLida;
  /* volta a escrever as datas depois de mudar o formato da hora */
  window.vmReler=function(){M.forEach(function(m){if(m._q){m.date=quando(m._q);m._dl=longa(m._q)}});renderAll()};
  function marcaEstrela(ids,sim){
    ids.forEach(function(id){var m=get(id);if(m)m.star=sim});
    sinais(ids,sim?['Flagged']:[],sim?[]:['Flagged']);
  }
  moveTo=function(ids,f,msg){
    var g=agrupar(ids),destino=pasta(f),k=chave(destino);
    ids.forEach(function(id){var m=get(id);if(m)m.f=f});
    if(ids.indexOf(S.sel)>=0)S.sel=null;
    S.checked.clear();renderAll();toast(msg);
    var origens=Object.keys(g).map(chave);
    Object.keys(g).forEach(function(p){
      api('mover',{pasta:p,destino:destino,uids:g[p]}).then(function(r){if(!r.offline)recarregar(origens.concat([k]))}).catch(function(e){falha(e);recarregar(origens.concat([k]))});
    });
  };
  del=function(ids){
    if(S.folder==='trash'){
      confirmDlg('Excluir para sempre?','Esta acção não pode ser desfeita.','Excluir',function(){
        var g=agrupar(ids);
        M=M.filter(function(m){return ids.indexOf(m.id)<0});
        S.sel=null;S.checked.clear();renderAll();toast('Excluído permanentemente');
        Object.keys(g).forEach(function(p){api('apagar',{pasta:p,uids:g[p]}).then(function(){refPastas().catch(function(){})}).catch(function(e){falha(e);recarregar(['trash'])})});
      });
      return;
    }
    moveTo(ids,'trash',ids.length>1?ids.length+' conversas movidas para a Lixeira':'Conversa movida para a Lixeira');
  };
  bulk=function(a){
    var ids=Array.from(S.checked);if(!ids.length)return; /* S.checked é um Set: o slice devolvia sempre uma lista vazia */
    if(a==='b-arch')archive(ids);else if(a==='b-del')del(ids);
    else if(a==='b-read'||a==='b-unread'){S.checked.clear();marcaLida(ids,a==='b-read');renderAll()}
    else if(a==='b-star'){S.checked.clear();marcaEstrela(ids,true);renderAll()}
  };
  /* criar pasta de verdade */
  function criarPasta(nome){
    nome=String(nome||'').trim().replace(/[\/\\"\u0000-\u001f]/g,'').slice(0,60);
    if(!nome)return;
    api('criarPasta',{nome:nome}).then(function(r){toast(r.offline?'A pasta é criada quando sincronizar':'Pasta “'+esc(nome)+'” criada');return refPastas()}).catch(falha);
  }
  doNf=function(ok){var v=($('#nfi')||{}).value;if(ok&&v&&v.trim())criarPasta(v);renderSide()};
  folderDialog=function(){
    var o=modal('<h3>Criar pasta</h3><p>As pastas ajudam a organizar os seus e-mails.</p><div class="fld"><label for="fn">Nome da pasta</label><input id="fn" placeholder="Ex.: Clientes"></div><div class="fbtns"><button class="btn g" data-c>Cancelar</button><button class="btn p" data-ok>Criar</button></div>','fm');
    var i=o.querySelector('#fn');setTimeout(function(){i.focus()},30);
    var fim=function(){var v=i.value;o.remove();criarPasta(v)};
    o.querySelector('[data-c]').onclick=function(){o.remove()};o.querySelector('[data-ok]').onclick=fim;
    i.onkeydown=function(e){if(e.key==='Enter')fim()};
  };

  /* ---- cliques (apanhados antes do maquete) ---- */
  document.addEventListener('click',function(e){
    var t=e.target;if(!t||!t.closest)return;
    var x;
    if((x=t.closest('[data-vm=retry]'))){e.stopImmediatePropagation();e.preventDefault();carregar(S.folder,true);return}
    if((x=t.closest('#list [data-star]'))){e.stopImmediatePropagation();e.preventDefault();var m=get(+x.dataset.star);if(m){marcaEstrela([m.id],!m.star);renderList();renderRead()}return}
    if(t.closest('[data-act=r-star]')){e.stopImmediatePropagation();e.preventDefault();var m2=get(S.sel);if(m2){marcaEstrela([m2.id],!m2.star);renderAll()}return}
    if(t.closest('[data-dl]')){e.stopImmediatePropagation();e.preventDefault();var m3=get(S.sel),i3=+t.closest('[data-dl]').dataset.dl;if(m3&&m3.att[i3])descarregar(m3,m3.att[i3].i);return}
    if(t.closest('[data-chip]')){e.stopImmediatePropagation();e.preventDefault();var m4=get(S.sel),i4=+t.closest('[data-chip]').dataset.chip;if(m4&&m4.att[i4])descarregar(m4,m4.att[i4].i);return}
    if(t.closest('[data-act=dlall]')){e.stopImmediatePropagation();e.preventDefault();var m5=get(S.sel);if(m5){todosAnexos(m5);toast('A descarregar '+m5.att.length+' anexo(s)')}return}
    if(t.closest('[data-act=forward]')){e.stopImmediatePropagation();e.preventDefault();encaminhar();return}
    if(t.closest('[data-act=upd],[data-act=resync]')){e.stopImmediatePropagation();e.preventDefault();recarregar([S.folder]);toast('A actualizar a caixa…');return}
    if((x=t.closest('[data-anv]'))){
      e.stopImmediatePropagation();e.preventDefault();
      var an=ANEX[+x.dataset.anv];
      if(an)previaAnexo(an);
      return;
    }
    if(t.closest('[data-act=aireply]')){
      e.stopImmediatePropagation();e.preventDefault();
      var ma=get(S.sel);if(!ma)return;
      var en=linguaDe((ma._cor&&(ma._cor.texto||htmlParaTexto(ma._cor.html)))||(ma.subj+' '+(ma.prev||ma.snip||'')))==='en',nm=esc(String(ma.from||'').split(' ')[0]);
      S.reply={type:'reply',text:en?'Hello '+nm+',<br><br>Thank you for your message. We have received the information and will follow up as soon as possible.<br><br>Kind regards,':'Olá '+nm+',<br><br>Obrigado pela sua mensagem. Recebemos a informação e vamos dar seguimento com a maior brevidade.<br><br>Cumprimentos,'};
      renderRead();return;
    }
    if((x=t.closest('[data-act=aiwrite],[data-cb=ai]'))){
      e.stopImmediatePropagation();e.preventDefault();
      var cx=x.closest('#compose,#replybox'),ed=cx&&cx.querySelector('.cbody');
      if(ed)menu([{h:'Escrita com IA'},{i:'spell-check',t:'Corrigir texto',fn:function(){window.vmIA&&window.vmIA.corrigir(ed)}},{i:'globe',t:'Traduzir para English',fn:function(){window.vmIA&&window.vmIA.traduzir(ed,'en')}},{i:'globe',t:'Traduzir para Português',fn:function(){window.vmIA&&window.vmIA.traduzir(ed,'pt')}},{sep:1},{h:'Texto de abertura'},{i:'wand-sparkles',t:'Português',fn:function(){escreveIA(ed,'pt')}},{i:'wand-sparkles',t:'English',fn:function(){escreveIA(ed,'en')}}],x);
      return;
    }
    if(t.closest('[data-cb=discard]')){ANEX=[];RASC=t.closest('#compose')?null:RASC}
    if(t.closest('[data-cb=attach]')){e.stopImmediatePropagation();e.preventDefault();anexar(t.closest('#compose')?'compose':'reply');return}
    if((x=t.closest('[data-anx]'))){e.stopImmediatePropagation();e.preventDefault();ANEX.splice(+x.dataset.anx,1);pintaAnexos();return}
  },true);

  /* itens dos menus que mexiam só em dados de exemplo */
  var _menu=menu;
  menu=function(items,anchor,o){
    /* «Mover para a pasta» dos seleccionados: o «Spam» dali move os seleccionados, não a mensagem aberta */
    if(anchor&&anchor.dataset&&anchor.dataset.act==='b-move')return _menu(items,anchor,o);
    var m=get(S.sel);
    function ajusta(l){
      return l.map(function(it){
        var n=it.t?it.t.replace(/<[^>]*>/g,''):'',c={};for(var k in it)c[k]=it[k];
        if(it.sub)c.sub=ajusta(it.sub);
        if(n==='Marcar como não lido')c.fn=function(){if(m){marcaLida([m.id],false);S.sel=null;renderAll()}};
        else if(n==='Encaminhar')c.fn=encaminhar;
        else if(n==='Ver original')c.fn=function(){if(m)verOriginal(m)};
        else if(/^Baixar tudo/.test(n))c.fn=function(){if(m)todosAnexos(m)};
        else if(n==='Spam'&&m)c.fn=function(){spam([m.id])};
        return c;
      }).filter(function(it,i,l){return !(it.sep&&(i===0||i===l.length-1||(l[i-1]&&l[i-1].sep)))});
    }
    return _menu(ajusta(items),anchor,o);
  };
  function verOriginal(m){
    api('original',{pasta:m._p,uids:[m._u],naoLida:true}).then(function(r){
      var o=modal('<h3>Mensagem original</h3><pre style="background:var(--pane);border-radius:6px;padding:14px;font-size:12px;white-space:pre-wrap;word-break:break-all;line-height:1.5;margin:12px 0 0;max-height:60vh;overflow:auto"></pre>','fm');
      o.querySelector('pre').textContent=r.texto||'';o.querySelector('.modal').style.width='720px';
    }).catch(falha);
  }

  /* ---- escrever, responder, encaminhar, anexar, rascunhos ---- */
  /* cada anexo da mensagem nova aparece como cartão: símbolo do tipo (o ícone PDF do próprio VhostMail, o dos anexos recebidos), nome e tamanho; ao clicar abre a pré-visualização */
  function pintaAnexos(){
    var box=$('#catt')||$('#ratt');
    if(!box)return;
    box.innerHTML=ANEX.map(function(a,i){
      var pdf=/pdf/i.test(a.tipo||'')||/\.pdf$/i.test(a.nome||'');
      var ic=pdf?'<img src="/assets/icone-pdf.png" alt="PDF" style="height:18px;width:auto;vertical-align:middle;margin-right:5px">':'';
      return '<span class="mtag" style="padding:4px 8px">'+ic+'<a data-anv="'+i+'" title="Pré-visualizar" style="cursor:pointer">'+esc(a.nome)+'</a> · '+tam(a.tam)+' <a data-anx="'+i+'" style="cursor:pointer;margin-left:4px" aria-label="Remover">×</a></span>';
    }).join('');
  }
  /* pré-visualização do anexo (PDF e imagens) numa janela por cima; outros tipos abrem noutro separador */
  function previaAnexo(a){
    var bi=atob(a.b64),by=new Uint8Array(bi.length);for(var q=0;q<bi.length;q++)by[q]=bi.charCodeAt(q);
    var url=URL.createObjectURL(new Blob([by],{type:a.tipo||'application/octet-stream'}));
    if(!/pdf|^image\//i.test(a.tipo||'')){window.open(url,'_blank');return}
    var o=document.createElement('div');
    o.style.cssText='position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center';
    o.innerHTML='<div style="width:min(900px,92vw);height:92vh;background:#fff;border-radius:8px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.4)"><div style="display:flex;align-items:center;gap:12px;padding:10px 14px;border-bottom:1px solid #e5e5e5;font:600 14px sans-serif;color:#222"><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(a.nome)+'</span><a href="'+url+'" download="'+esc(a.nome)+'" style="color:#E5202E;text-decoration:none;font-weight:600">Descarregar</a><a data-fx style="cursor:pointer;font-size:22px;line-height:1;color:#555" aria-label="Fechar">×</a></div><div data-pv style="flex:1;overflow:auto;background:#6b6b6b;padding:14px;text-align:center"></div></div>';
    /* as páginas do PDF desenham-se com o PDF.js (o navegador do painel pode não ter visualizador de PDF); as imagens mostram-se tal como são */
    var pv=o.querySelector('[data-pv]');
    if(/^image\//i.test(a.tipo||'')){pv.innerHTML='<img src="'+url+'" style="max-width:100%;background:#fff">'}
    else{
      pv.textContent='A abrir…';pv.style.color='#fff';
      import('/pdfjs/pdf.min.mjs').then(function(P){
        P.GlobalWorkerOptions.workerSrc='/pdfjs/pdf.worker.min.mjs';
        return P.getDocument({data:by.slice()}).promise;
      }).then(async function(doc){
        pv.textContent='';
        var dpr=window.devicePixelRatio||1;
        for(var n=1;n<=doc.numPages;n++){
          var pg=await doc.getPage(n),w=Math.min(pv.clientWidth-28,860),v0=pg.getViewport({scale:1}),vp=pg.getViewport({scale:w/v0.width*dpr});
          var cv=document.createElement('canvas');cv.width=vp.width;cv.height=vp.height;
          cv.style.cssText='display:block;margin:0 auto 14px;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.35);width:'+(vp.width/dpr)+'px;height:'+(vp.height/dpr)+'px';
          pv.appendChild(cv);
          await pg.render({canvasContext:cv.getContext('2d'),viewport:vp}).promise;
        }
      }).catch(function(){pv.innerHTML='<iframe src="'+url+'" style="width:100%;height:100%;border:0;background:#fff"></iframe>'});
    }
    var fecha=function(){document.removeEventListener('keydown',tecla,true);o.remove();URL.revokeObjectURL(url)};
    var tecla=function(ev){if(ev.key==='Escape'){ev.stopPropagation();fecha()}};
    o.addEventListener('click',function(ev){if(ev.target===o||ev.target.closest('[data-fx]'))fecha()});
    document.addEventListener('keydown',tecla,true);
    document.body.appendChild(o);
  }
  function anexar(ctx){
    var inp=document.createElement('input');inp.type='file';inp.multiple=true;
    inp.onchange=function(){
      var total=ANEX.reduce(function(s,a){return s+a.tam},0);
      [].forEach.call(inp.files,function(f){
        if(f.size>10*1048576||total+f.size>15*1048576){toast('“'+esc(f.name)+'” é demasiado grande (máximo 10 MB por ficheiro e 15 MB no total)');return}
        total+=f.size;
        var r=new FileReader();
        r.onload=function(){ANEX.push({nome:f.name,tipo:f.type||'application/octet-stream',tam:f.size,b64:String(r.result).split(',')[1]||''});
          if(ctx==='reply'&&!$('#ratt')){var cb=$('#replybox .cbar');if(cb)cb.insertAdjacentHTML('beforebegin','<div id="ratt" style="display:flex;flex-wrap:wrap;gap:8px;padding:0 20px"></div>')}
          pintaAnexos()};
        r.readAsDataURL(f);
      });
    };
    inp.click();
  }
  var _oc=openCompose;
  openCompose=function(o){if(!RASC)ANEX=[];_oc(o);pintaAnexos()};
  /* escrita com IA nas duas línguas: o texto de abertura entra na mensagem em português ou em inglês, à escolha */
  /* língua da mensagem recebida (só para «Responder com IA»): ganha a que tiver mais palavras comuns no texto; em empate, português */
  function linguaDe(t){
    var pal=String(t||'').toLowerCase().match(/[a-zà-ú]+/g)||[],en=0,pt=0;
    var EN={the:1,and:1,you:1,for:1,with:1,this:1,that:1,have:1,are:1,please:1,thank:1,thanks:1,would:1,your:1,regards:1,hello:1,dear:1,from:1,will:1,can:1,our:1,not:1,attached:1};
    var PT={de:1,que:1,para:1,com:1,uma:1,não:1,nao:1,por:1,obrigado:1,obrigada:1,bom:1,dia:1,cumprimentos:1,olá:1,ola:1,vos:1,favor:1,em:1,os:1,as:1,um:1,anexo:1,cotação:1,cotacao:1,preço:1,gostaria:1,você:1,seu:1,sua:1};
    pal.forEach(function(w){if(EN[w])en++;if(PT[w])pt++});
    return en>pt?'en':'pt';
  }
  window.vmLingua=linguaDe;
  function escreveIA(ed,lg){
    var tx=lg==='en'?'Good morning,\n\nI hope you are well. I am writing to follow up on the matter referred to above.\n\nKind regards,':'Bom dia,\n\nEspero que esteja bem. Escrevo para dar seguimento ao assunto em referência.\n\nCumprimentos,';
    ed.focus();document.execCommand('insertText',false,tx);
  }
  function htmlParaTexto(h){var d=document.createElement('div');d.innerHTML=String(h||'').replace(/<br\s*\/?>/gi,'\n');return d.textContent||''}
  function encaminhar(){
    var m=get(S.sel);if(!m)return;
    var corpo=m._cor?(m._cor.texto||htmlParaTexto(m._cor.html)):'';
    S.reply={type:'forward',text:'<br><br>---------- Mensagem encaminhada ----------<br>De: '+esc(m.from)+' &lt;'+esc(m.email)+'&gt;<br>Assunto: '+esc(m.subj)+'<br><br>'+esc(corpo).replace(/\n/g,'<br>')};
    renderRead();
  }
  function enderecos(txt){
    return String(txt||'').split(/[;,]/).map(function(s){return s.trim()}).filter(Boolean);
  }
  function semMeu(lista){return lista.filter(function(s){return s.toLowerCase().indexOf(END.toLowerCase())<0})}
  function recolher(ctx){
    var msg={nome:'',para:'',cc:'',cco:'',assunto:'',texto:'',html:'',anexos:ANEX.map(function(a){return {nome:a.nome,tipo:a.tipo,b64:a.b64}})};
    if(ctx==='compose'){
      msg.para=($('#cto').value||'').trim();
      var cc=$('#ccf input'),bcc=$('#bccf input');
      msg.cc=cc?cc.value.trim():'';msg.cco=bcc?bcc.value.trim():'';
      msg.assunto=$('#csubj').value.trim();
      msg.texto=$('#cbody').innerText.trim();msg.html=window.vmHtmlFinal?window.vmHtmlFinal($('#cbody')):$('#cbody').innerHTML;
      if(!msg.para){$('#cto').closest('.cf').style.borderColor='var(--brand)';toast('Adicione pelo menos um destinatário');return null}
    }else{
      var m=get(S.sel);if(!m||!S.reply)return null;
      var tipo=S.reply.type,sub=m.subj.replace(/^((re|enc|fwd?):\s*)+/i,'');
      if(tipo==='forward'){var inp=$('#replybox .to input');msg.para=inp?inp.value.trim():'';msg.assunto='Enc: '+sub;if(!msg.para){toast('Indique para quem encaminhar');return null}}
      else if(tipo==='all'){msg.para=m.email;msg.cc=semMeu(enderecos(m._para||m.to).concat(enderecos(m._cc))).filter(function(s){return s.indexOf(m.email)<0}).join(', ');msg.assunto='Re: '+sub}
      else{msg.para=m.email;msg.assunto='Re: '+sub}
      msg.texto=$('#replybody').innerText.trim();msg.html=window.vmHtmlFinal?window.vmHtmlFinal($('#replybody')):$('#replybody').innerHTML;
      if(tipo!=='forward'){msg.responde=m._mid||'';msg.referencias=m._ref||''}
    }
    if(!msg.texto&&!ANEX.length&&!msg.assunto){toast('Escreva a mensagem');return null}
    if((msg.html||'').length>1900000){toast('A mensagem, com as imagens, é grande demais: use imagens mais pequenas');return null}
    return msg;
  }
  doSend=function(ctx,quando){
    var msg=recolher(ctx);if(!msg)return;
    var prog=quando&&quando.ts,rasc=RASC;
    var botao=document.querySelector('[data-send='+ctx+']');if(botao)botao.disabled=true;
    toast(prog?'A programar…':'A enviar…');
    var dados={msg:msg,pastaEnviados:pasta('sent'),apagarRascunho:rasc?{pasta:rasc.p,uid:rasc.u}:undefined};
    if(prog)dados.quando=quando.ts;
    api(prog?'agendar':'enviar',dados).then(function(r){
      if(ctx==='compose'){$('#compose').className='hidden';var ov=$('#cmpov');if(ov)ov.remove()}else{S.reply=null}
      ANEX=[];RASC=null;renderAll();toast(r.offline?'Guardado: o e-mail é enviado quando sincronizar':prog?'E-mail programado para '+esc(quando.txt):'E-mail enviado');
      if(!r.offline)recarregar([prog?'sched':'sent'].concat(rasc?['drafts']:[]));
    }).catch(function(e){if(botao)botao.disabled=false;falha(e)});
  };
  /* enviar mais tarde: horas prontas ou data e hora à escolha; a mensagem fica em Programado e sai à hora marcada */
  function emDia(dias,h,mi){var d=new Date();d.setDate(d.getDate()+dias);d.setHours(h,mi,0,0);return d}
  function fmtHora(d){return ['dom','seg','ter','qua','qui','sex','sáb'][d.getDay()]+' '+d.getDate()+' '+MESES[d.getMonth()]+' às '+relogio(d)}
  function programa(ctx,d){doSend(ctx,{ts:Math.floor(d.getTime()/1000),txt:fmtHora(d)})}
  function escolherHora(ctx){
    var d=emDia(1,9,0),ymd=d.getFullYear()+'-'+dois(d.getMonth()+1)+'-'+dois(d.getDate());
    var o=modal('<h3>Enviar mais tarde</h3><p>Escolha quando o e-mail deve ser enviado.</p><div style="display:flex;gap:10px"><div class="fld" style="flex:1"><label>Data</label><input type="date" id="vmd" value="'+ymd+'"></div><div class="fld" style="flex:1"><label>Hora</label><input type="time" id="vmh" value="09:00"></div></div><div class="fbtns"><button class="btn g" data-c>Cancelar</button><button class="btn p" data-ok>Programar</button></div>','fm');
    o.querySelector('[data-c]').onclick=function(){o.remove()};
    o.querySelector('[data-ok]').onclick=function(){
      var v=new Date($('#vmd').value+'T'+($('#vmh').value||'09:00'));
      if(isNaN(v.getTime())||v.getTime()<Date.now()+30000){toast('Escolha uma hora a partir de agora');return}
      o.remove();programa(ctx,v);
    };
  }
  laterMenu=function(ctx,anchor){
    var seg=new Date(),k=(8-seg.getDay())%7||7;
    menu([{h:'Enviar mais tarde'},
      {i:'sunrise',t:'Amanhã de manhã · 08:00',fn:function(){programa(ctx,emDia(1,8,0))}},
      {i:'sun',t:'Amanhã à tarde · 13:00',fn:function(){programa(ctx,emDia(1,13,0))}},
      {i:'calendar',t:'Segunda-feira · 08:00',fn:function(){programa(ctx,emDia(k,8,0))}},
      {sep:1},
      {i:'calendar-clock',t:'Escolher data e hora',fn:function(){escolherHora(ctx)}}],anchor,{above:true});
  };
  closeCompose=function(guardar){
    var c=$('#compose');
    var assunto=$('#csubj')&&$('#csubj').value,texto=$('#cbody')&&$('#cbody').innerText.trim(),para=$('#cto')&&$('#cto').value;
    var html=$('#cbody')?$('#cbody').innerHTML:'';
    c.className='hidden';var ov=$('#cmpov');if(ov)ov.remove();
    var rasc=RASC;RASC=null;var anexos=ANEX;ANEX=[];
    if(guardar&&(assunto||texto||para||anexos.length)){
      api('rascunho',{msg:{nome:'',para:para||'',assunto:assunto||'',texto:texto||'',html:html,anexos:anexos.map(function(a){return {nome:a.nome,tipo:a.tipo,b64:a.b64}})},pastaRascunhos:pasta('drafts'),apagarRascunho:rasc?{pasta:rasc.p,uid:rasc.u}:undefined})
        .then(function(r){toast(r.offline?'Rascunho guardado neste aparelho':'Rascunho guardado');if(!r.offline)recarregar(['drafts'])})
        /* não se conseguiu guardar: a mensagem volta a abrir, para o texto não se perder */
        .catch(function(e){falha(e);openCompose({to:para||'',subj:assunto||'',body:html});ANEX=anexos;RASC=rasc;pintaAnexos()});
    }else if(rasc){recarregar(['drafts'])}
  };

  var _ra=renderAll;renderAll=function(){_ra.apply(this,arguments);gravaRot()};setInterval(gravaRot,5000);

  /* ---- assinaturas: guardam-se neste navegador, por caixa (antes perdiam-se ao recarregar a página) ---- */
  var CHS='vm-sig:'+END,ULS='',AVS=false;
  try{
    var gs=JSON.parse(localStorage.getItem(CHS)||'{}');
    if(Array.isArray(gs.s)&&gs.s.length){S.sigs=gs.s;S.sigNew=typeof gs.n==='number'&&gs.s[gs.n]?gs.n:null;S.sigReply=typeof gs.r==='number'&&gs.s[gs.r]?gs.r:null}
  }catch(e){}
  function gravaSig(){
    try{
      var t=JSON.stringify({s:S.sigs||[],n:S.sigNew,r:S.sigReply});
      if(t!==ULS){localStorage.setItem(CHS,t);ULS=t;AVS=false}
    }catch(e){if(!AVS){AVS=true;toast('Não foi possível guardar a assinatura neste navegador (sem espaço): use uma imagem mais pequena')}}
  }
  ULS=JSON.stringify({s:S.sigs||[],n:S.sigNew,r:S.sigReply});
  setInterval(gravaSig,1000);
  /* a imagem da assinatura (logótipo): reduz-se antes de entrar (no máximo 320 × 160), para a mensagem não ficar enorme nem ser cortada
     ao enviar; os PNG/GIF/WebP mantêm a transparência. Ao enviar, o servidor põe a imagem como parte inline (cid:), que o Gmail, o Outlook
     e o Hotmail mostram (as imagens data: eles bloqueiam). */
  document.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('[data-sgimg]');if(!b)return;
    e.stopImmediatePropagation();e.preventDefault();
    var ed=document.getElementById('sgb');if(!ed)return;
    var i=document.createElement('input');i.type='file';i.accept='image/*';
    i.onchange=function(){
      var f=i.files&&i.files[0];if(!f)return;
      if(f.size>8*1048576){toast('Imagem demasiado grande (máximo 8 MB)');return}
      var url=URL.createObjectURL(f),img=new Image();
      img.onload=function(){
        var w=img.naturalWidth||1,h=img.naturalHeight||1,k=Math.min(1,320/w,160/h),cw=Math.max(1,Math.round(w*k)),ch=Math.max(1,Math.round(h*k));
        var cv=document.createElement('canvas');cv.width=cw;cv.height=ch;
        var cx=cv.getContext('2d');
        var png=/png|gif|webp|svg/i.test(f.type);
        if(!png){cx.fillStyle='#fff';cx.fillRect(0,0,cw,ch)}
        cx.drawImage(img,0,0,cw,ch);
        var dados=cv.toDataURL(png?'image/png':'image/jpeg',0.88);
        URL.revokeObjectURL(url);
        ed.focus();
        document.execCommand('insertHTML',false,'<img src="'+dados+'" width="'+cw+'" height="'+ch+'" alt="Logótipo" style="display:block;max-width:100%;height:auto"><br>');
      };
      img.onerror=function(){URL.revokeObjectURL(url);toast('Não foi possível abrir essa imagem')};
      img.src=url;
    };
    i.click();
  },true);

  /* ---- como no Outlook: o e-mail aberto e a pasta ficam guardados (por caixa) e voltam ao entrar de novo; a atualização de fundo
         (chegou correio novo) não refaz o e-mail que se está a ler (o texto, a posição e a resposta em curso ficam como estão) ---- */
  var CHE='vm-estado:'+END,ULE='',SALVO={},GRAVA_E=false,FUNDO=false,HR='';
  try{SALVO=JSON.parse(localStorage.getItem(CHE)||'{}')||{}}catch(e){SALVO={}}
  /* a pasta escolhida noutra caixa da barra (lê-se uma vez, depois de a página recarregar) */
  var PEDIDA='';try{PEDIDA=sessionStorage.getItem('vd-vhostmail-pasta')||'';sessionStorage.removeItem('vd-vhostmail-pasta')}catch(e){}
  function pastaInicial(){
    if(PEDIDA&&A_FOLDERS[PEDIDA])return PEDIDA;
    if(C.pasta==='sent')return 'sent';
    return SALVO.f&&A_FOLDERS[SALVO.f]?SALVO.f:'inbox';
  }
  function chaveAberta(){var m=S.sel&&get(S.sel);return m&&m._u?m._p+'|'+m._u:''}
  function gravaEstado(){
    if(!GRAVA_E)return;
    try{var t=JSON.stringify({f:S.folder,k:chaveAberta()});if(t!==ULE){ULE=t;localStorage.setItem(CHE,t)}}catch(e){}
  }
  setInterval(gravaEstado,1000);
  /* depois da primeira lista: reabre o e-mail que estava aberto (só em ecrãs largos: no telemóvel a leitura tapa a lista) */
  function restaurarAberta(){
    try{
      if(SALVO.k&&window.innerWidth>900&&!S.sel){
        var alvo=M.filter(function(m){return m._p+'|'+m._u===SALVO.k})[0];
        if(alvo)openMail(alvo.id);
      }
    }catch(e){}
    GRAVA_E=true;
  }
  function huella(){
    var m=S.sel&&get(S.sel);if(!m)return '';
    return [m.id,!!m._cor,m._erro||'',m.star,m.unread,m.pin,(m.labels||[]).join(','),(m.att||[]).length,!!m._mostrarTrad,!!m._tradBusy,S.reply?S.reply.type+(S.reply.saved?'s':''):'',S.summary&&S.summary[m.id]?1:0,S.folder].join('|');
  }
  var _rrG=renderRead,ANT=0;
  renderRead=function(){
    /* marcar ou desmarcar caixas não refaz o e-mail que se está a ler */
    var n=S.checked.size,soCaixas=!!(n||ANT);ANT=n;
    var h=huella();
    if((FUNDO||soCaixas)&&h&&h===HR&&document.querySelector('#read .rscroll'))return;
    HR=h;
    /* por cima da leitura ficam só as opções do e-mail aberto: com um aberto, os seleccionados não o tapam */
    if(n&&S.sel&&get(S.sel)){var c=S.checked;S.checked=new Set();try{_rrG.apply(this,arguments)}finally{S.checked=c}return}
    _rrG.apply(this,arguments);
    var barra=n&&$('#read .bulkpane')&&$('#read .rtool');
    if(barra)barra.innerHTML='';
  };

  /* ---- e-mails novos: de 45 em 45 s e ao voltar à janela; avisa e toca ---- */
  function sonda(){
    if(!PAS.length)return; /* também com a janela em segundo plano: é aí que o aviso serve (o navegador abranda o relógio para 1 vez por minuto) */
    api('pastas').then(function(r){
      var antes=PROX;PAS=r.pastas||[];mapa();
      var ib=PAS.filter(function(p){return p.n==='INBOX'})[0];
      if(ib&&antes&&ib.proximo>antes){
        PROX=ib.proximo;
        CARR.inbox=null;
        FUNDO=true;
        carregar('inbox',true).then(function(l){
          FUNDO=false;
          var chegou=l.filter(function(m){return m._u>=antes&&m.unread});
          if(chegou.length){
            if(window.vhostmailAvisar)window.vhostmailAvisar(chegou.length>1?chegou.length+' novos e-mails':chegou[0].from,chegou.length>1?'Caixa de entrada':chegou[0].subj);
            toast(chegou.length>1?chegou.length+' novos e-mails':'Novo e-mail de '+esc(chegou[0].from));
          }
        },function(){FUNDO=false});
      }else if(ib)PROX=ib.proximo;
      renderSide();
    }).catch(function(){});
  }
  setInterval(sonda,45000);
  window.addEventListener('focus',sonda);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)sonda()});

  /* ---- várias caixas na barra: cada uma mantém o seu lugar e expande-se aí mesmo, até a pessoa a fechar (a lista guarda-se neste navegador); tocar numa mostra as pastas; tocar numa pasta abre-a.
     Só se mostram as que ESTA sessão pode abrir: o navegador pode ter sido usado por outra conta do painel, por isso o servidor confirma a
     lista e as que não são desta sessão saem (até lá não se mostra nenhuma). Cada caixa pode ser removida da barra sem tocar no servidor. ---- */
  var CONFIRMADAS=null,ROLAGEM=0;
  /* ao trocar de caixa a página recarrega: a barra volta a pintar-se igual (caixas já confirmadas e posição), sem esperar pelo servidor */
  var TROCA=null;try{TROCA=JSON.parse(sessionStorage.getItem('vd-vhostmail-troca')||'null');sessionStorage.removeItem('vd-vhostmail-troca')}catch(e){}
  if(TROCA){CONFIRMADAS=TROCA.c;ROLAGEM=TROCA.r}
  /* ao abrir o VhostMail, a caixa aberta é a primeira da lista (aberta por defeito); trocando pela barra, ninguém muda de lugar */
  if(!TROCA&&END)gravaContas([END].concat(lerContas().filter(function(y){return y!==END})));
  /* as outras caixas expandidas e as que têm o «Mais» aberto: ficam assim até a pessoa as fechar */
  var EXP=(TROCA&&TROCA.e)||[],MAIS=(TROCA&&TROCA.x)||[];
  function troca(L,c,sim){return L.filter(function(y){return y!==c}).concat(sim?[c]:[])}
  function pastasDe(c){
    var mais=MAIS.indexOf(c)>=0;
    var p=function(f){var d=FOLDERS[f];return d?'<div class="fold" data-vmf="'+f+'" data-vmfc="'+esc(c)+'" data-tip-side="'+d[0]+'">'+ic(d[1])+'<span>'+d[0]+'</span></div>':''};
    return '<div class="folders">'+S.main.map(p).join('')+'<div class="fold ftog" data-vmm="'+esc(c)+'">'+ic(mais?'chevron-up':'chevron-down')+'<span>'+(mais?'Menos':'Mais')+'</span></div>'+(mais?S.more.map(p).join(''):'')+'</div>';
  }
  function lerContas(){var L=[];try{L=JSON.parse(localStorage.getItem('vd-vhostmail-contas')||'[]')}catch(e){}return Array.isArray(L)?L:[]}
  function gravaContas(L){try{localStorage.setItem('vd-vhostmail-contas',JSON.stringify(L))}catch(e){}}
  function contas(){
    var L=lerContas();
    if(END&&L.indexOf(END)<0){L.push(END);gravaContas(L)}
    return L;
  }
  function outras(){return CONFIRMADAS?contas().filter(function(c){return c!==END&&CONFIRMADAS.indexOf(c)>=0}):[]}
  (function(){
    var o=lerContas().filter(function(c){return c!==END&&typeof c==='string'}).slice(0,30);
    if(!END||!o.length){CONFIRMADAS=[];return}
    fetch('/api/vhost/vhostmail/contas?aberta='+encodeURIComponent(END)+'&ver='+encodeURIComponent(o.join(',')),{credentials:'same-origin',cache:'no-store'})
      .then(function(r){return r.ok?r.json():null}).then(function(j){
        if(!j||!Array.isArray(j.validas))return;
        /* mostram-se só as da conta desta caixa (j.contas): o administrador vê todas as caixas do servidor e não pode ver as de outra conta
           (nem as do servidor) por baixo desta; as que não são desta sessão (j.validas) saem da lista, as de outras contas dela ficam guardadas */
        CONFIRMADAS=j.validas.filter(function(c){return (j.contas||[]).indexOf(c)>=0});
        gravaContas(contas().filter(function(c){return c===END||j.validas.indexOf(c)>=0}));
        renderSide();
      }).catch(function(){});
  })();
  /* «Adicionar conta» pelo seletor: a caixa (da própria conta, confirmada pelo servidor) passa logo para a barra, sem recarregar */
  window.vhostmailJuntarConta=function(c){
    c=String(c||'').toLowerCase();if(!c)return;
    var L=contas();if(L.indexOf(c)<0){L.push(c);gravaContas(L)}
    CONFIRMADAS=(CONFIRMADAS||[]).filter(function(y){return y!==c}).concat(c);
    renderSide();
  };
  var _rsCaixas=renderSide;
  renderSide=function(){
    _rsCaixas();
    var div=$('#sfolders .sdiv');if(!div)return;
    var ou=outras(),x=function(c){return '<button type="button" class="vm-rm" data-vmrm="'+esc(c)+'" title="Remover do VhostMail" aria-label="Remover do VhostMail">'+ic('x')+'</button>'};
    var aberta=$('#sfolders .acct[data-act=acct]'),L=contas();
    /* cada caixa fica no seu lugar: as que vêm antes da aberta na lista ficam por cima dela, as outras por baixo das pastas */
    ou.forEach(function(c){
      (aberta&&L.indexOf(c)<L.indexOf(END)?aberta:div).insertAdjacentHTML('beforebegin','<div class="acct'+(EXP.indexOf(c)<0?' closed':'')+'" data-vmc="'+esc(c)+'">'+ic('chevron-down','chev')+'<span class="av">'+esc(c.charAt(0).toUpperCase())+'</span><span class="em">'+esc(c)+'</span>'+x(c)+'</div>'+(EXP.indexOf(c)<0?'':pastasDe(c)));
    });
    if(aberta&&ou.length)aberta.insertAdjacentHTML('beforeend',x(END));
  };
  /* remover a caixa só do VhostMail (deixa de aparecer na barra); a caixa e os e-mails ficam no servidor. Se for a que está aberta, abre-se outra
     das que ficam; é pelo × da linha (ou clique direito / toque longo na linha, que serve também na barra compacta). */
  function removerConta(c){
    c=String(c||'').toLowerCase();if(!c)return;
    confirmDlg('Remover esta conta do VhostMail?','<b>'+esc(c)+'</b> deixa de aparecer aqui. A caixa e os e-mails continuam no servidor e pode voltar a adicioná-la quando quiser.','Remover',function(){
      var L=contas().filter(function(y){return y!==c});gravaContas(L);
      if(c!==END){renderSide();toast('Conta removida do VhostMail');return}
      var prox=L.filter(function(y){return y!==END&&CONFIRMADAS&&CONFIRMADAS.indexOf(y)>=0})[0];
      if(prox&&window.vhostmailAbrirConta)window.vhostmailAbrirConta(prox,true);else try{parent.postMessage({vhostmail:1,acao:'voltar'},location.origin)}catch(er){}
    });
  }
  document.addEventListener('click',function(e){
    var r=e.target&&e.target.closest&&e.target.closest('[data-vmrm]');
    if(r){e.stopImmediatePropagation();e.preventDefault();removerConta(r.dataset.vmrm);return}
    var p=e.target&&e.target.closest&&e.target.closest('[data-vmf]');
    if(p){
      e.stopImmediatePropagation();e.preventDefault();
      try{
        sessionStorage.setItem('vd-vhostmail-pasta',p.dataset.vmf);
        sessionStorage.setItem('vd-vhostmail-troca',JSON.stringify({c:(CONFIRMADAS||[]).concat(END),r:$('#sfolders').scrollTop,e:troca(EXP,END,S.acctOpen),x:troca(MAIS,END,S.showMore)}));
      }catch(er){}
      /* a escolha fica logo marcada, enquanto a outra caixa carrega */
      $$('#sfolders .fold.sel').forEach(function(f){f.classList.remove('sel')});p.classList.add('sel');
      window.vhostmailAbrirConta(p.dataset.vmfc);return
    }
    var x=e.target&&e.target.closest&&e.target.closest('[data-vmc]');
    if(x){e.stopImmediatePropagation();e.preventDefault();EXP=troca(EXP,x.dataset.vmc,EXP.indexOf(x.dataset.vmc)<0);renderSide();return}
    var m=e.target&&e.target.closest&&e.target.closest('[data-vmm]');
    if(m){e.stopImmediatePropagation();e.preventDefault();MAIS=troca(MAIS,m.dataset.vmm,MAIS.indexOf(m.dataset.vmm)<0);renderSide()}
  },true);
  document.addEventListener('contextmenu',function(e){
    var l=e.target&&e.target.closest&&e.target.closest('#sfolders .acct');if(!l||!outras().length)return;
    e.preventDefault();removerConta(l.dataset.vmc||END);
  });

  /* o aviso «Actualização pronta» do maquete não aparece: só deve surgir quando o servidor de e-mail (Hestia) tiver uma actualização de e-mail (C.actualizacao, ainda por ligar) */
  var upd=$('#upd');if(upd&&!C.actualizacao)upd.remove();

  /* ---- arranque ---- */
  if(!END){toast('Abra o VhostMail a partir de uma conta de e-mail');return}
  S.folder=pastaInicial();
  if(TROCA)S.showMore=MAIS.indexOf(END)>=0;
  renderAll();
  if(TROCA){var sc=$('#sfolders');if(sc)sc.scrollTop=ROLAGEM}
  /* a cotação enviada pela calculadora: abre a mensagem nova já com o assunto, o texto e a cotação em anexo (só falta escolher o destinatário e enviar) */
  try{
    var pj=sessionStorage.getItem('vd-vhostmail-novo');
    if(pj){
      sessionStorage.removeItem('vd-vhostmail-novo');
      var nv=JSON.parse(pj);
      openCompose({to:nv.para||'',subj:nv.assunto||'',body:esc(nv.texto||'').replace(/\n/g,'<br>')});
      if(nv.anexo&&nv.anexo.b64){ANEX.push({nome:nv.anexo.nome,tipo:nv.anexo.tipo,tam:Math.round(nv.anexo.b64.length*3/4),b64:nv.anexo.b64});pintaAnexos()}
    }
  }catch(er){}
  /* sem ligação: aviso, envio do que ficou à espera quando a rede volta e a página guardada para a aplicação abrir sem rede */
  window.addEventListener('online',function(){SEMREDE=false;sincroniza();recarregar([S.folder==='starred'?'inbox':S.folder])});
  window.addEventListener('offline',faixaRede);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)sincroniza()});
  setInterval(sincroniza,30000);
  sincroniza();
  if(window.caches&&window.top===window&&navigator.onLine!==false)caches.open('vhostmail-pagina').then(function(c){
    return fetch(location.href,{credentials:'same-origin'}).then(function(r){
      if(!r.ok||r.redirected)return;
      if(/[?&]app=1/.test(location.search))c.put('/api/vhost/vhostmail?ultima=1',r.clone());
      return c.put(location.href,r);
    });
  }).catch(function(){});
  /* a caixa de entrada e a lista de pastas pedem-se ao mesmo tempo (antes uma esperava pela outra) */
  var pp=refPastas();
  if(S.folder==='inbox')carregar('inbox');
  /* diz ao painel que já há dados no ecrã (é quando a caixa nova toma o lugar da anterior) */
  function pronto(){if(window.parent!==window)try{parent.postMessage({vhostmail:1,acao:'pronto'},location.origin)}catch(e){}}
  if(lerCache(pasta(S.folder)))pronto();
  /* de antemão, uma de cada vez e sem redesenhar: as outras pastas desta caixa e a entrada das outras caixas, para abrirem logo */
  function deAntemao(){
    var fila=Promise.resolve();
    S.main.concat(S.more).forEach(function(k){
      if(!A_FOLDERS[k]||k==='starred'||k==='sched'||k===S.folder)return;
      fila=fila.then(function(){
        var p=pasta(k);if(CARR[k]||!PAS.some(function(x){return x.n===p}))return;
        return apiRede('lista',{pasta:p,max:150}).then(function(r){gravaCache(p,r.mensagens||[])},function(){});
      });
    });
    outras().slice(0,8).forEach(function(c){
      fila=fila.then(function(){
        return fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({end:c,acao:'lista',pasta:'INBOX',max:150})})
          .then(function(r){return r.ok?r.json():null}).then(function(j){if(j&&j.mensagens)localStorage.setItem('vm-lista:'+c+':INBOX',JSON.stringify(j.mensagens.slice(0,150)))}).catch(function(){});
      });
    });
  }
  pp.then(function(){S.folder=pastaInicial();return carregar(S.folder)}).then(function(){pronto();restaurarAberta();setTimeout(deAntemao,1500)}).catch(function(e){ERRO[S.folder]=e.message||'Não foi possível ler a caixa.';pronto();renderAll()});
})();
`;

// o que o maquete tinha e não faz nada na caixa real sai da vista (nada fica como ligação morta)
export const CLIENTE_CSS = String.raw`
/* trocar de caixa recarrega a página: a anterior fica no ecrã até a nova estar pintada (sem piscar) */
@view-transition{navigation:auto}
::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none!important}
/* × para remover a caixa só do VhostMail: aparece ao apontar a linha da conta (no telemóvel está sempre à vista; na barra compacta fica escondido) */
.acct .vm-rm{margin-left:auto;width:22px;height:22px;display:none;place-items:center;border:0;background:transparent;color:inherit;border-radius:4px;cursor:pointer;padding:0;flex:none}
.acct:hover .vm-rm{display:grid}
.acct .vm-rm:hover{color:#FF2B3A}
.acct .vm-rm svg{width:14px;height:14px}
@media (hover:none){.acct .vm-rm{display:grid}}
#side.col .vm-rm{display:none!important}
@media (max-width:900px){#side .vm-rm{display:none!important}}
/* leitura no telemóvel (Silva, 18/11/2026): uma só coluna, sem a margem nem a moldura do cartão, título mais pequeno */
@media (max-width:900px){
  .rscroll{padding:0 0 24px}
  .rtitle{flex-wrap:wrap;align-items:center;gap:2px 16px;padding:14px 14px 10px}
  .rtitle h1{flex:0 0 100%;font-size:17px;line-height:1.3;overflow-wrap:anywhere}
  .rtitle .ai{padding:4px 0;font-size:13px}
  .mcard{border:0;border-top:1px solid var(--line);border-radius:0;margin-bottom:0;background:var(--bg)}
  .vm-corpo{border-radius:0}
  .mhead{flex-wrap:wrap;gap:6px 10px;padding:12px 14px 0}
  .mwho{flex:1 1 0;min-width:0}
  .mwho .n{font-size:14px}
  .mwho .to{font-size:12.5px}
  .mright{flex:0 0 100%;order:3;height:auto;flex-wrap:wrap;gap:6px 10px;padding-left:44px}
  .mbody,.mbody.vm-real{padding:10px 14px 4px;font-size:14.5px}
  .mfiles{margin:10px 14px 0}
  .chips{gap:8px}
  .chip{width:100%}
  .mfoot{flex-wrap:wrap;padding:10px 14px;margin-top:12px}
}
/* o corpo do e-mail real (quadro isolado) tem o mesmo espaço nos 4 lados, alinhado com o avatar */
.mbody.vm-real{padding:22px}
.vm-corpo{min-height:60px;display:block}
/* a linha que se arrasta entre a lista e a leitura */
#vmrz{flex:0 0 7px;width:7px;margin:0 -3px;cursor:col-resize;position:relative;z-index:6;background:transparent}
#vmrz::after{content:'';position:absolute;left:3px;top:0;bottom:0;width:1px;background:transparent;transition:background .15s,width .15s,left .15s}
#vmrz:hover::after,body.vm-rz #vmrz::after{background:var(--brand,#E5202E);width:3px;left:2px}
body.vm-rz{cursor:col-resize;user-select:none}
body.vm-rz iframe{pointer-events:none}
#list{width:var(--vm-lw,351px)}
/* botões dos seleccionados no cimo da lista: encolhem para caber na lista estreita */
.lhead .bulk{flex:1;min-width:0;gap:2px}
.lhead .bulk button{flex:0 1 30px;min-width:0}
/* telemóvel e tablet: a lista ocupa o espaço que há (a largura de 351px empurrava-a para fora do ecrã) */
@media (max-width:900px){#list{width:auto;min-width:0}#vmrz{display:none}}
/* favorito, ponto de não lido e caixa de seleção: cada um no seu sítio, sem se tocarem */
.it .cb{top:16px}
.it .star{top:40px;left:10px}
.it .dot{top:62px;left:15px}
/* a faixa do «sem ligação»: sem botões e a toda a largura */
body.vm-off #banner{height:auto;min-height:40px;padding:6px 12px;text-align:center;line-height:1.3}
body.vm-off #banner button{display:none}
/* os fundos na lista são a direito, sem cantos redondos, com ou sem selecção (Silva, 30/11/2026) */
.it{border-radius:0}
/* «Resumo com IA» e «Traduzir» por baixo do título: ao lado apertavam-no em várias linhas */
@media (min-width:901px){
  .rtitle{flex-wrap:wrap;gap:2px 6px;padding:12px 2px 8px}
  .rtitle h1{flex:0 0 100%;overflow-wrap:anywhere}
  .rtitle .ai{padding:3px 6px;font-size:13px}
  .rtitle h1+.ai{margin-left:-6px}
}
/* os dois botões com ícone e letra do tamanho do resto (Silva, 30/11/2026) */
.rtitle .ai{gap:5px}
.rtitle .ai svg{width:14px;height:14px}
/* ecrãs abaixo de 13 polegadas: a letra dos e-mails desce com o tamanho do aparelho (computador pequeno, tablet, telemóvel) */
@media (max-width:1499px){
  .it .from{font-size:14px}
  .it .subj,.it .prev{font-size:13px}
  .it .meta{font-size:11.5px}
  .it .dot{top:59px}
  .rtitle h1{font-size:20px}
  .mbody{font-size:14px}
}
@media (max-width:900px){
  .it .from{font-size:13.5px}
  .it .subj,.it .prev{font-size:12.5px}
  .it .meta{font-size:11px}
  .it .dot{top:58px}
  .rtitle h1{font-size:16px}
  .mbody,.mbody.vm-real{font-size:13.5px}
}
@media (max-width:430px){
  .it .from{font-size:13px}
  .it .subj,.it .prev{font-size:12px}
  .it .meta{font-size:10.5px}
  .it .dot{top:56px}
  .rtitle h1{font-size:15px}
  .mbody,.mbody.vm-real{font-size:13px}
}
`;
