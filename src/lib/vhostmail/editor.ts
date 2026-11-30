// VhostMail: o editor das mensagens (nova mensagem e resposta) — corre na página do VhostMail, depois de cliente.ts.
// Acrescenta ao maquete o que o editor precisava para funcionar a sério (o desenho não muda):
//  • colar e largar texto de qualquer origem: só entra texto limpo (negrito, itálico, sublinhado, ligações, listas, tabelas), sem fundos, cores nem letras de fora
//  • tipo e tamanho de letra: aplicam-se ao texto seleccionado ou, sem selecção, a toda a mensagem, e seguem no e-mail enviado (antes só mudavam o ecrã)
//  • a barra de formatação não tira a selecção ao texto; a ligação e o realce usam a selecção que havia ao abrir
//  • a resposta já escrita não se perde quando chega correio novo e a página se redesenha
//  • «Inserir HTML» insere mesmo (sem scripts); as assinaturas ficam guardadas neste navegador
//  • Escrita com IA: Corrigir texto e Traduzir (português ↔ inglês); a resposta segue na língua da mensagem recebida, com as duas versões à vista (ver abaixo)
// Escrito só com aspas simples, sem backticks e sem «${» (o texto vai para dentro de um <script>).
export const EDITOR_JS = String.raw`
/* ===== VhostMail: editor das mensagens ===== */
(function(){
  var C=window.VM_CFG||{};
  var EN=!!C.dic;
  function T(pt,en){return EN?en:pt}
  function edDe(el){var c=el&&el.closest?el.closest('#compose,#replybox'):null;return c&&c.querySelector('.cbody')}
  function txt(h){try{return new DOMParser().parseFromString('<body>'+String(h||''),'text/html').body.textContent||''}catch(e){return ''}}
  function vazio(h){return !String(h||'').replace(/<(?!img)[^>]*>|&nbsp;|\s/g,'')}

  /* ---- limpeza do que se cola, se larga ou se envia ---- */
  var BLOCOS={DIV:1,P:1,UL:1,OL:1,LI:1,BLOCKQUOTE:1,TABLE:1,THEAD:1,TBODY:1,TR:1,TD:1,TH:1,PRE:1};
  var APAGA={SCRIPT:1,STYLE:1,META:1,LINK:1,IFRAME:1,OBJECT:1,EMBED:1,TITLE:1,HEAD:1,NOSCRIPT:1,SVG:1,FORM:1,INPUT:1,BUTTON:1,TEXTAREA:1,SELECT:1,BASE:1};
  function urlOk(u,img){u=String(u||'').trim();return /^(https?:|mailto:|tel:)/i.test(u)||(img&&/^data:image\/(png|jpe?g|gif|webp);/i.test(u))}
  function limpaNo(n,fora){
    if(n.nodeType===3){fora.appendChild(document.createTextNode(n.nodeValue));return}
    if(n.nodeType!==1)return;
    var t=n.tagName.toUpperCase(),st=n.style||{};
    if(APAGA[t]||/^(O|V|W|ST1):/i.test(t))return;
    if(t==='IMG'){var s=n.getAttribute('src');if(urlOk(s,1)){var im=document.createElement('img');im.src=s;im.alt=n.getAttribute('alt')||'';fora.appendChild(im)}return}
    if(t==='BR'){fora.appendChild(document.createElement('br'));return}
    var tag=null,w=st.fontWeight,env=[];
    if(t==='B'||t==='STRONG'){if(w!=='normal'&&w!=='400')tag='B'}
    else if(t==='I'||t==='EM'){if(st.fontStyle!=='normal')tag='I'}
    else if(t==='U'||t==='S'||t==='CODE'||BLOCOS[t])tag=t;
    else if(t==='STRIKE'||t==='DEL')tag='S';
    else if(t==='A'&&urlOk(n.getAttribute('href')))tag='A';
    else if(/^H[1-6]$/.test(t)){tag='P';env.push('B')}
    else{
      if(w==='bold'||+w>=600)env.push('B');
      if(st.fontStyle==='italic')env.push('I');
      if(/underline/.test(st.textDecorationLine||st.textDecoration||''))env.push('U');
    }
    var topo=fora;
    if(tag){
      var el=document.createElement(tag.toLowerCase());
      if(tag==='A')el.setAttribute('href',n.getAttribute('href'));
      if((t==='TD'||t==='TH')){['colspan','rowspan'].forEach(function(a){var v=parseInt(n.getAttribute(a),10);if(v>1&&v<20)el.setAttribute(a,v)})}
      fora.appendChild(el);topo=el;
    }
    env.forEach(function(x){var e2=document.createElement(x.toLowerCase());topo.appendChild(e2);topo=e2});
    [].forEach.call(n.childNodes,function(c){limpaNo(c,topo)});
  }
  /* HTML de fora → só o que interessa: sem estilos, fundos, cores, tipos de letra, classes nem scripts */
  function limpaHtml(h){
    var d;try{d=new DOMParser().parseFromString('<body>'+String(h||''),'text/html')}catch(e){return ''}
    var c=document.createElement('div');
    [].forEach.call(d.body.childNodes,function(n){limpaNo(n,c)});
    return c.innerHTML;
  }
  /* HTML que o utilizador escreve à mão («Inserir HTML»): mantém os estilos, tira só o que executa código */
  function limpaCodigo(h){
    var d;try{d=new DOMParser().parseFromString('<body>'+String(h||''),'text/html')}catch(e){return ''}
    [].forEach.call(d.body.querySelectorAll('*'),function(el){
      var tg=el.tagName.toUpperCase();if(APAGA[tg]&&tg!=='STYLE'){el.remove();return}
      [].slice.call(el.attributes).forEach(function(a){
        var n=a.name.toLowerCase();
        if(n.indexOf('on')===0||((n==='href'||n==='src'||n==='xlink:href')&&/^\s*(javascript|vbscript|data:text)/i.test(a.value)))el.removeAttribute(a.name);
      });
    });
    return d.body.innerHTML;
  }
  /* luminosidade 0..1 de uma cor CSS (-1 se não se percebe) */
  function lum(v){
    var d=document.createElement('div');d.style.color=v;if(!d.style.color)return -1;
    document.body.appendChild(d);var c=getComputedStyle(d).color;d.remove();
    var m=c.match(/[\d.]+/g);if(!m||m.length<3)return -1;
    return (0.299*m[0]+0.587*m[1]+0.114*m[2])/255;
  }
  /* o que fica dentro da mensagem: só realces claros escolhidos na barra; nunca fundo preto ou escuro, imagens de fundo, nem letra branca */
  function limpaFundos(raiz){
    [].forEach.call(raiz.querySelectorAll('[style]'),function(el){
      var s=el.style,bg=s.backgroundColor,cr=s.color;
      if(/url|gradient/i.test(s.backgroundImage||''))s.backgroundImage='';
      if(bg){var l=lum(bg);if(l<0.6||l>0.96)s.background=''}
      if(cr){var l2=lum(cr);if(l2>0.9)s.color=''}
      if(!el.getAttribute('style'))el.removeAttribute('style');
    });
  }
  window.vmHtmlFinal=function(ed){
    var c=ed.cloneNode(true);limpaFundos(c);
    var f=ed.style.fontFamily,z=ed.style.fontSize;
    if(!f&&!z)return c.innerHTML;
    var w=document.createElement('div');if(f)w.style.fontFamily=f;if(z)w.style.fontSize=z;
    w.innerHTML=c.innerHTML;return w.outerHTML;
  };

  /* ---- colar e largar ---- */
  function insere(h,t){
    if(h){var l=limpaHtml(h);if(!vazio(l)){document.execCommand('insertHTML',false,l);return}}
    if(t)document.execCommand('insertText',false,t);
  }
  document.addEventListener('paste',function(e){
    var ed=e.target&&e.target.closest&&e.target.closest('.cbody,#sgb');if(!ed)return;
    var cd=e.clipboardData;if(!cd)return;
    var h=cd.getData('text/html'),t=cd.getData('text/plain');
    if(!h&&!t)return;
    e.preventDefault();insere(h,t);
  },true);
  var INTERNO=false;
  document.addEventListener('dragstart',function(e){INTERNO=!!(e.target&&e.target.closest&&e.target.closest('.cbody,#sgb'))},true);
  document.addEventListener('dragend',function(){INTERNO=false},true);
  document.addEventListener('drop',function(e){
    var ed=e.target&&e.target.closest&&e.target.closest('.cbody,#sgb');if(!ed)return;
    var dt=e.dataTransfer;if(!dt||(dt.files&&dt.files.length))return;
    if(INTERNO){INTERNO=false;setTimeout(function(){limpaFundos(ed)},0);return}
    var h=dt.getData('text/html'),t=dt.getData('text/plain');if(!h&&!t)return;
    e.preventDefault();
    var r=document.caretRangeFromPoint?document.caretRangeFromPoint(e.clientX,e.clientY):null;
    ed.focus();if(r){var s=getSelection();s.removeAllRanges();s.addRange(r)}
    insere(h,t);
  },true);

  /* ---- a barra e os menus não tiram a selecção ao texto ---- */
  document.addEventListener('mousedown',function(e){
    var t=e.target;if(!t||!t.closest)return;
    if(t.closest('input,textarea,select,[contenteditable=true]'))return;
    if(t.closest('#compose .fmt,#replybox .fmt,#compose .ctools,#replybox .ctools,#compose .cbar,#replybox .cbar,.menu,.pop'))e.preventDefault();
  },true);
  /* clicar no espaço em branco por baixo da assinatura põe o cursor por cima dela (antes escrevia-se dentro da assinatura) */
  document.addEventListener('mousedown',function(e){
    var ed=e.target;if(!ed||!ed.classList||!ed.classList.contains('cbody'))return;
    var sg=ed.querySelector('.vm-sig');if(!sg||e.clientY<=sg.getBoundingClientRect().bottom)return;
    var n=sg.previousSibling;while(n&&n.nodeName==='BR')n=n.previousSibling;
    e.preventDefault();ed.focus();
    var r=document.createRange();if(n)r.setStartAfter(n);else r.setStart(ed,0);
    r.collapse(true);var s=getSelection();s.removeAllRanges();s.addRange(r);
  },true);
  var SEL=null;
  function guarda(ed){var s=getSelection();SEL=(s.rangeCount&&ed.contains(s.anchorNode))?s.getRangeAt(0).cloneRange():null}
  function repoe(ed){ed.focus();if(SEL){var s=getSelection();s.removeAllRanges();s.addRange(SEL)}}
  function selNo(ed){var s=getSelection();return !!(s.rangeCount&&!s.isCollapsed&&ed.contains(s.anchorNode)&&ed.contains(s.focusNode))}
  /* com o texto todo seleccionado, o tipo e o tamanho passam a valer para a mensagem inteira (e sobrevivem à correcção e à tradução) */
  function selParte(ed){return selNo(ed)&&s2t(getSelection().toString())!==s2t(ed.innerText)}
  function s2t(t){return String(t||'').replace(/\s+/g,' ').trim()}
  function fimDe(ed){ed.focus();var r=document.createRange();r.selectNodeContents(ed);r.collapse(false);var s=getSelection();s.removeAllRanges();s.addRange(r)}

  /* ---- tipo e tamanho de letra, realce e ligação ---- */
  var FONTES=[['Sans Serif','Arial, Helvetica, sans-serif'],['Serif','"Times New Roman", Times, serif'],['Arial','Arial, Helvetica, sans-serif'],['Verdana','Verdana, Geneva, sans-serif'],['Georgia','Georgia, serif'],['Courier New','"Courier New", Courier, monospace']];
  var TAMS=[8,9,10,11,12,14,18,24,30];
  var REALCES=['#FFF59D','#C8E6C9','#BBDEFB','#F8BBD0','#E1BEE7','#E0E0E0'];
  function troca(ed,sel,mk){[].forEach.call(ed.querySelectorAll(sel),function(f){var s=document.createElement('span');mk(s);while(f.firstChild)s.appendChild(f.firstChild);f.replaceWith(s)})}
  function aplicaFonte(ed,nome,valor,btn){
    repoe(ed);
    if(selParte(ed)){document.execCommand('styleWithCSS',false,false);document.execCommand('fontName',false,'vmtmp');troca(ed,'font[face=vmtmp]',function(s){s.style.fontFamily=valor})}
    else{ed.style.fontFamily=valor;if(btn&&btn.firstChild)btn.firstChild.textContent=nome+' '}
  }
  function aplicaTam(ed,x,btn){
    var px=Math.round(x*1.27*10)/10+'px';
    repoe(ed);
    if(selParte(ed)){document.execCommand('styleWithCSS',false,false);document.execCommand('fontSize',false,'7');troca(ed,'font[size="7"]',function(s){s.style.fontSize=px})}
    else{ed.style.fontSize=px;if(btn&&btn.firstChild)btn.firstChild.textContent=x+' '}
  }
  document.addEventListener('click',function(e){
    var b=e.target&&e.target.closest&&e.target.closest('[data-fmt]');if(!b)return;
    var f=b.dataset.fmt,ed=edDe(b);if(!ed)return;
    if(f==='font'){
      e.stopImmediatePropagation();e.preventDefault();guarda(ed);
      menu(FONTES.map(function(x){return {t:x[0],fn:function(){aplicaFonte(ed,x[0],x[1],b)}}}),b,{above:true});
    }else if(f==='size'){
      e.stopImmediatePropagation();e.preventDefault();guarda(ed);
      menu(TAMS.map(function(x){return {t:x+' px',fn:function(){aplicaTam(ed,x,b)}}}),b,{above:true});
    }else if(f==='color'){
      e.stopImmediatePropagation();e.preventDefault();guarda(ed);
      var p=pop('<div class="colors" style="padding:12px;width:190px">'+REALCES.map(function(c){return '<i style="background:'+c+'" data-col="'+c+'"></i>'}).join('')+'<i data-col="" title="'+T('Sem realce','No highlight')+'" style="background:#fff;border:1px solid var(--line-2);position:relative"><span style="position:absolute;inset:0;display:grid;place-items:center;font-size:13px;color:#999">×</span></i></div>',b,'',{above:true});
      [].forEach.call(p.querySelectorAll('[data-col]'),function(i){i.onclick=function(){
        repoe(ed);document.execCommand('styleWithCSS',false,true);
        document.execCommand('hiliteColor',false,i.dataset.col||'transparent');
        if(!i.dataset.col)limpaFundos(ed);
        closeFloating();
      }});
    }else if(f==='link'){
      e.stopImmediatePropagation();e.preventDefault();guarda(ed);
      var p2=pop('<div style="padding:12px;display:flex;gap:8px;width:300px"><input placeholder="https://" style="flex:1;border:1px solid var(--line-2);border-radius:4px;height:32px;padding:0 8px;background:var(--input)"><button class="btn p">OK</button></div>',b,'',{above:true});
      var inp=p2.querySelector('input');setTimeout(function(){inp.focus()},0);
      var ok=function(){
        var u=inp.value.trim();if(!u){closeFloating();return}
        if(!urlOk(u))u=/^[^\s@\/:]+@[^\s@\/:]+\.[^\s@\/:]+$/.test(u)?'mailto:'+u:'https://'+u.replace(/^[a-z][a-z0-9+.-]*:\/*/i,'');
        repoe(ed);
        if(selNo(ed))document.execCommand('createLink',false,u);
        else document.execCommand('insertHTML',false,'<a href="'+esc(u)+'">'+esc(u)+'</a>');
        closeFloating();
      };
      p2.querySelector('button').onclick=ok;
      inp.onkeydown=function(ev){if(ev.key==='Enter'){ev.preventDefault();ok()}};
    }
  },true);

  /* ---- a resposta que se está a escrever não se perde quando a página se redesenha (correio novo, mensagem a abrir…) ---- */
  var RID=0;
  var _rr=renderRead;
  renderRead=function(){
    var b=$('#replybody'),g=null;
    if(b&&S.reply&&S.reply._id&&b.dataset.rid===S.reply._id){
      S.reply.text=b.innerHTML;
      g={css:b.style.cssText,foco:document.activeElement===b,rot:[].map.call(document.querySelectorAll('#replybox [data-fmt=font],#replybox [data-fmt=size]'),function(x){return x.firstChild?x.firstChild.textContent:''})};
    }
    _rr.apply(this,arguments);
    var n=$('#replybody');
    if(n&&S.reply){
      if(!S.reply._id)S.reply._id='r'+(++RID);
      n.dataset.rid=S.reply._id;
      if(g){
        n.style.cssText=g.css;
        [].forEach.call(document.querySelectorAll('#replybox [data-fmt=font],#replybox [data-fmt=size]'),function(x,i){if(x.firstChild&&g.rot[i])x.firstChild.textContent=g.rot[i]});
        if(g.foco)fimDe(n);
      }
    }
  };

  /* ---- Inserir HTML (antes só mostrava o aviso) ---- */
  document.addEventListener('click',function(e){
    var b=e.target&&e.target.closest&&e.target.closest('[data-cb=html]');if(!b)return;
    var ed=edDe(b);if(!ed)return;
    e.stopImmediatePropagation();e.preventDefault();guarda(ed);
    var o=modal('<h3>'+T('Inserir HTML','Insert HTML')+'</h3><p>'+T('Cole o código HTML a inserir no e-mail. Os scripts são retirados.','Paste the HTML code to insert into the e-mail. Scripts are removed.')+'</p><div class="fld"><textarea id="vmhtml" placeholder="&lt;table&gt;…&lt;/table&gt;"></textarea></div><div class="fbtns"><button class="btn g" data-c>'+T('Cancelar','Cancel')+'</button><button class="btn p" data-ok>'+T('Inserir','Insert')+'</button></div>','fm');
    o.querySelector('[data-c]').onclick=function(){o.remove()};
    o.querySelector('[data-ok]').onclick=function(){
      var h=limpaCodigo(o.querySelector('#vmhtml').value);o.remove();
      if(vazio(h)){toast(T('Não há HTML para inserir.','There is no HTML to insert.'));return}
      repoe(ed);document.execCommand('insertHTML',false,h);toast(T('HTML inserido','HTML inserted'));
    };
  },true);

  /* ---- as assinaturas ficam guardadas neste navegador (antes perdiam-se ao recarregar a página) ---- */
  var CHS='vm-assinaturas:'+(C.conta||'');
  try{var gs=JSON.parse(localStorage.getItem(CHS)||'null');if(gs&&Array.isArray(gs.s)){S.sigs=gs.s;S.sigNew=gs.n===undefined?null:gs.n;S.sigReply=gs.r===undefined?null:gs.r}}catch(er){}
  var ULTS='';
  setInterval(function(){
    try{var t=JSON.stringify({s:S.sigs||[],n:S.sigNew,r:S.sigReply});if(t!==ULTS){ULTS=t;localStorage.setItem(CHS,t)}}catch(er){}
  },2000);

  /* ---- Escrita com IA: corrigir e traduzir ---- */
  var OCUPADO=false;
  function ia(acao,html,para){
    return fetch('/api/vhost/vhostmail/ia',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({acao:acao,html:html,para:para})})
      .then(function(r){return r.json().catch(function(){return {}}).then(function(j){if(!r.ok)throw new Error(j.erro||T('A IA não está disponível.','The AI is not available.'));return j})});
  }
  /* o texto da mensagem sem a assinatura (a IA não lhe mexe) */
  function conteudo(ed){
    var c=ed.cloneNode(true),sg=c.querySelector('.vm-sig'),sh='';
    if(sg){sh=sg.outerHTML;sg.remove()}
    return {html:limpaHtml(c.innerHTML),sig:sh};
  }
  function poe(ed,html,sig){
    ed.focus();var s=getSelection(),r=document.createRange();r.selectNodeContents(ed);s.removeAllRanges();s.addRange(r);
    document.execCommand('insertHTML',false,html+(sig?'<br><br>'+sig:''));
  }
  var NOME={pt:'Português',en:'English'};
  function nome(l){return NOME[l]||T('outra língua','another language')}
  function trabalha(ed,acao,para,feito){
    if(OCUPADO)return;
    var c=conteudo(ed);
    if(vazio(c.html)){toast(T('Escreva primeiro a mensagem.','Write the message first.'));return}
    OCUPADO=true;toast(acao==='corrigir'?T('A corrigir o texto…','Correcting the text…'):T('A traduzir…','Translating…'));
    ia(acao,c.html,para).then(function(r){
      OCUPADO=false;
      var n=limpaHtml(r.html);
      if(vazio(n))throw new Error(T('A IA não devolveu texto.','The AI returned no text.'));
      feito(r,n,c);
    }).catch(function(er){OCUPADO=false;toast(esc((er&&er.message)||T('A IA não está disponível.','The AI is not available.')))});
  }
  window.vmIA={
    corrigir:function(ed){
      trabalha(ed,'corrigir',null,function(r,n,c){
        if(txt(n).replace(/\s+/g,' ').trim()===txt(c.html).replace(/\s+/g,' ').trim()){toast(T('Não encontrei nada para corrigir.','I found nothing to correct.'));return}
        poe(ed,n,c.sig);toast(T('Texto corrigido. Ctrl/⌘+Z desfaz.','Text corrected. Ctrl/⌘+Z undoes it.'));
      });
    },
    traduzir:function(ed,para){
      trabalha(ed,'traduzir',para,function(r,n,c){
        if(r.lingua===para){toast(T('O texto já está em '+nome(para)+'.','The text is already in '+nome(para)+'.'));return}
        poe(ed,n,c.sig);toast(T('Traduzido para '+nome(para)+'. Ctrl/⌘+Z desfaz.','Translated to '+nome(para)+'. Ctrl/⌘+Z undoes it.'));
      });
    }
  };

  /* ---- a resposta segue na língua da mensagem recebida ----
     Se a resposta está noutra língua, o sistema converte-a para a da mensagem a que se responde, explica-o e mostra as duas versões:
     o utilizador escolhe enviar a convertida (por omissão) ou a que escreveu. */
  function textoDe(m){return m._cor?(m._cor.texto||txt(m._cor.html)):(m.subj+' '+(m.prev||''))}
  var _ds=doSend;
  doSend=function(ctx,quando){
    var r=S.reply;
    if(ctx!=='reply'||!r||r.type==='forward'||!window.vmLingua)return _ds(ctx,quando);
    if(r._lg){r._lg=0;return _ds(ctx,quando)}
    var m=get(S.sel),ed=$('#replybody');
    if(!m||!ed)return _ds(ctx,quando);
    var c=conteudo(ed);
    if(vazio(c.html))return _ds(ctx,quando);
    var origem=window.vmLingua(textoDe(m)),escrita=window.vmLingua(ed.innerText);
    if(origem===escrita)return _ds(ctx,quando);
    var botao=document.querySelector('[data-send=reply]');if(botao)botao.disabled=true;
    toast(T('A verificar a língua da resposta…','Checking the reply language…'));
    var livre=function(){var b2=document.querySelector('[data-send=reply]');if(b2)b2.disabled=false};
    ia('traduzir',c.html,origem).then(function(x){
      livre();
      if(x.lingua===origem)return _ds(ctx,quando);
      var conv=limpaHtml(x.html);if(vazio(conv))return _ds(ctx,quando);
      mostraLinguas(ctx,quando,origem,x.lingua,c,conv);
    }).catch(function(er){
      livre();
      confirmDlg(T('Não consegui confirmar a língua','I could not check the language'),esc((er&&er.message)||'')+' '+T('A mensagem recebida está em '+nome(origem)+'. Enviar a resposta como a escreveu?','The message you received is in '+nome(origem)+'. Send the reply as you wrote it?'),T('Enviar','Send'),function(){if(S.reply)S.reply._lg=1;doSend(ctx,quando)});
    });
  };
  function mostraLinguas(ctx,quando,origem,escrita,c,conv){
    var no=nome(origem),ne=nome(escrita);
    var o=modal('<h3>'+T('Língua da resposta','Reply language')+'</h3>'+
      '<p>'+T('A mensagem a que está a responder está em <b>'+esc(no)+'</b>. A sua resposta está em <b>'+esc(ne)+'</b>, por isso o sistema converteu-a para <b>'+esc(no)+'</b>, a língua de origem, para quem a recebe a perceber. Veja as duas versões e escolha qual enviar. Pode também corrigir a versão convertida aqui.','The message you are replying to is in <b>'+esc(no)+'</b>. Your reply is in <b>'+esc(ne)+'</b>, so the system converted it to <b>'+esc(no)+'</b>, the language of origin, so the recipient understands it. See both versions and choose which one to send. You can also edit the converted version here.')+'</p>'+
      '<div class="vm-lg2"><div><label>'+T('Como escreveu','As you wrote it')+' ('+esc(ne)+')</label><div class="vm-lgt">'+c.html+'</div></div>'+
      '<div><label>'+T('Será enviada','Will be sent')+' ('+esc(no)+')</label><div class="vm-lgt" contenteditable="true" id="vmlg-b">'+conv+'</div></div></div>'+
      '<div class="fbtns"><button class="btn g" data-c>'+T('Cancelar','Cancel')+'</button><button class="btn o" data-orig>'+T('Enviar em '+esc(ne)+' (como escrevi)','Send in '+esc(ne)+' (as I wrote it)')+'</button><button class="btn p" data-conv>'+T('Enviar em '+esc(no),'Send in '+esc(no))+'</button></div>','fm');
    o.querySelector('.modal').style.width='min(820px,94vw)';
    o.querySelector('[data-c]').onclick=function(){o.remove()};
    o.querySelector('[data-orig]').onclick=function(){o.remove();if(S.reply)S.reply._lg=1;doSend(ctx,quando)};
    o.querySelector('[data-conv]').onclick=function(){
      var n=limpaHtml(o.querySelector('#vmlg-b').innerHTML);o.remove();
      var ed2=$('#replybody');if(ed2&&!vazio(n))poe(ed2,n,c.sig);
      if(S.reply)S.reply._lg=1;doSend(ctx,quando);
    };
  }
})();
`;

export const EDITOR_CSS = String.raw`
/* barra de formatação: Rasurado, Citação e Remover formatação à vista quando há largura; nos 3 pontinhos só quando não cabem
   (Silva, 30/11/2026). As margens das duas listas encolhem para um tipo de letra de nome comprido também caber. */
.fmt{container-type:inline-size}
@container (min-width:600px){.fmt .xtra{display:flex}.fmt [data-fmt=more]{display:none}.fmt .sel{padding-left:4px;padding-right:4px}}
/* língua da resposta: as duas versões lado a lado */
.vm-lg2{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:14px 0 4px}
.vm-lg2 label{display:block;font-size:12px;font-weight:600;color:var(--muted);margin-bottom:6px}
.vm-lgt{border:1px solid var(--line-2);border-radius:6px;padding:10px 12px;min-height:130px;max-height:280px;overflow:auto;font-size:13.5px;line-height:1.5;background:var(--input);color:var(--text);outline:0}
.vm-lgt[contenteditable=true]:focus{border-color:var(--brand)}
@media(max-width:720px){.vm-lg2{grid-template-columns:1fr}}
`;
