// VhostMail sem ligação (Silva, 30/11/2026: «informar que está offline, só sincroniza com rede, mas não deixar de executar as acções»):
// as regras da fila de acções à espera. Corre na página, antes de CLIENTE_JS; testado em ../vhostmail-offline.test.mjs.
// Escrito só com aspas simples, sem backticks e sem «${» (o texto vai para dentro de um <script>).
export const OFFLINE_JS = String.raw`
/* ===== VhostMail: sem ligação ===== */
window.vmFila=(function(){
  var SAI={enviar:1,agendar:1};
  var ENDERECO=/^[^\s@,;:<>()"'\\]+@[A-Za-z0-9.-]+$/;
  function toca(o,d){return o.d.pasta===d.pasta&&(o.d.uids||[]).some(function(u){return (d.uids||[]).indexOf(u)>=0})}
  /* os destinatários que o servidor recusaria: ao enviar diz-se logo; no rascunho tira-se o campo, para o texto não se perder */
  function maus(msg){
    return ['para','cc','cco'].filter(function(k){
      return String((msg||{})[k]||'').split(/[;,]/).some(function(p){var m=p.match(/<([^>]*)>/),e=(m?m[1]:p).trim();return e&&(e.charAt(0)==='-'||!ENDERECO.test(e))});
    });
  }
  /* junta uma acção à fila. Sem ligação as mensagens continuam a apontar para a pasta de origem, por isso: as marcas vão antes da
     mudança de pasta; mover ou apagar outra vez substitui a mudança que estava à espera */
  function junta(fila,op){
    var f=fila.slice(),a=op.acao,d=op.d;
    if(a==='marcar'){
      for(var i=0;i<f.length;i++)if((f[i].acao==='mover'||f[i].acao==='apagar')&&toca(f[i],d)){f.splice(i,0,op);return f}
    }else if(a==='mover'||a==='apagar'){
      f=f.map(function(o){
        if(o.acao!=='mover'||o.d.pasta!==d.pasta)return o;
        var u=o.d.uids.filter(function(x){return d.uids.indexOf(x)<0});
        return u.length===o.d.uids.length?o:{id:o.id,acao:o.acao,d:Object.assign({},o.d,{uids:u})};
      }).filter(function(o){return o.acao!=='mover'||o.d.uids.length});
      if(a==='mover'&&d.destino===d.pasta)return f;
    }
    f.push(op);return f;
  }
  /* a lista guardada de uma pasta, como ficará depois de sincronizar */
  function aplica(fila,pasta,msgs){
    return fila.reduce(function(l,o){
      var d=o.d;if(d.pasta!==pasta||!d.uids)return l;
      if(o.acao==='mover'||o.acao==='apagar')return l.filter(function(m){return d.uids.indexOf(m.uid)<0});
      if(o.acao!=='marcar')return l;
      return l.map(function(m){
        if(d.uids.indexOf(m.uid)<0)return m;
        var n=Object.assign({},m),j=d.juntar||[],t=d.tirar||[];
        if(j.indexOf('Seen')>=0)n.lida=true;if(t.indexOf('Seen')>=0)n.lida=false;
        if(j.indexOf('Flagged')>=0)n.estrela=true;if(t.indexOf('Flagged')>=0)n.estrela=false;
        return n;
      });
    },msgs);
  }
  /* envia o que ficou à espera, por ordem. io: ler() / gravar(fila) / pedir(acao,d) / aviso(texto).
     Um envio nunca se repete às cegas: se não se sabe se saiu, fica nos Rascunhos */
  function repete(io){
    var feitas=[];
    function tira(id){io.gravar(io.ler().filter(function(o){return o.id!==id}))}
    function troca(op){io.gravar(io.ler().map(function(o){return o.id===op.id?op:o}))}
    function rascunho(op,texto){
      var msg=Object.assign({},op.d.msg);maus(msg).forEach(function(k){msg[k]=''});
      troca({id:op.id,acao:'rascunho',d:{msg:msg,pastaRascunhos:op.rasc,apagarRascunho:op.d.apagarRascunho}});
      io.aviso(texto+' «'+(msg.assunto||'sem assunto')+'» fica nos Rascunhos.');
    }
    function proximo(){
      var op=io.ler()[0];
      if(!op)return Promise.resolve(feitas);
      var sai=!!SAI[op.acao];
      if(sai&&op.envio){rascunho(op,'Não se sabe se a mensagem saiu (veja em Enviado):');return proximo()}
      /* antes de um envio confirma-se que há mesmo ligação */
      return (sai?io.pedir('pastas',{}):Promise.resolve()).then(function(){
        if(sai){op.envio=1;troca(op)}
        return io.pedir(op.acao,JSON.parse(JSON.stringify(op.d))).then(function(){tira(op.id);feitas.push(op);return proximo()});
      }).catch(function(e){
        var s=e&&e.status;
        if(!s)return feitas; /* sem rede: fica tudo para depois */
        if(s===401||s===403||s===429||s===503){
          if(sai){delete op.envio;troca(op)} /* recusado antes de fazer: pode repetir-se */
          if(s===401||s===403)io.aviso('Inicie sessão no painel para sincronizar.');
          return feitas;
        }
        if(sai){rascunho(op,'A mensagem não foi enviada:');return proximo()}
        if(s>=500)return feitas;
        tira(op.id);io.aviso('Uma acção não pôde ser feita: '+((e&&e.message)||'recusada'));
        return proximo();
      });
    }
    return proximo();
  }
  return {junta:junta,aplica:aplica,repete:repete,maus:maus};
})();
`;
