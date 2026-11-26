import {initializeApp} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {getFirestore,collection,doc,addDoc,updateDoc,writeBatch,onSnapshot,query,orderBy,limit,serverTimestamp} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,signOut} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {firebaseConfig} from "./firebase-config.js";

const CFG_OK=firebaseConfig.apiKey!=="COLE_AQUI";
const KEY="autoriza_cesf_cfg";
const DESTINOS=["Banheiro","Biblioteca","Setor Pedagógico","Outro"];
const NOMES_3DS=["Ana Beatriz Souza","Bruno Henrique Lima","Carla Mendes","Diego Ferreira","Elisa Martins","Felipe Rocha","Gabriela Nunes","Heitor Barbosa","Isabela Costa"];
const S={prof:"",cfg:{recIni:"09:30",recFim:"09:50",max:2,alerta:15,expira:30},turmas:[],alunos:[],auths:[]};
try{const r=JSON.parse(localStorage.getItem(KEY));if(r)Object.assign(S.cfg,r);}catch(e){}
const saveCfg=()=>{try{localStorage.setItem(KEY,JSON.stringify(S.cfg));}catch(e){}};

let db=null,auth=null,unsubs=[];
const exp=new Set();
const $=id=>document.getElementById(id);
const pad=n=>n<10?"0"+n:""+n;
const hm=d=>{d=new Date(d);return pad(d.getHours())+":"+pad(d.getMinutes());};
const dmy=d=>{d=new Date(d);return pad(d.getDate())+"/"+pad(d.getMonth()+1);};
const mmss=ms=>{const s=Math.max(0,Math.floor(ms/1000));return pad(Math.floor(s/60))+":"+pad(s%60);};
const txt=s=>{const d=document.createElement("div");d.textContent=s;return d.innerHTML;};
const turmaNome=id=>{const t=S.turmas.find(x=>x.id===id);return t?t.nome:"?";};
const alunoById=id=>S.alunos.find(x=>x.id===id)||null;
const ativas=()=>S.auths.filter(a=>a.status==="ATIVA");
const show=(cls,m)=>{const e=$("msg");e.className="msg "+cls;e.textContent=m;};

function fillSelects(){
  const t=$("turma"),cur=t.value;
  t.innerHTML=S.turmas.map(x=>`<option value="${x.id}">${txt(x.nome)}</option>`).join("");
  if(cur)t.value=cur;
  const d=$("destino");
  if(!d.options.length)d.innerHTML=DESTINOS.map(x=>`<option>${x}</option>`).join("");
  fillAlunos();
}
function fillAlunos(){
  const a=$("aluno"),cur=a.value;
  a.innerHTML=S.alunos.filter(x=>x.turma_id===$("turma").value).map(x=>`<option value="${x.id}">${txt(x.nome)}</option>`).join("");
  if(cur)a.value=cur;
}
function fillCfg(){
  const c=S.cfg;
  $("recIni").value=c.recIni;$("recFim").value=c.recFim;$("max").value=c.max;$("alerta").value=c.alerta;$("expira").value=c.expira;
  $("regras").innerHTML=`<li>Sem autorização no recreio alternado (${c.recIni} às ${c.recFim}).</li><li>Até ${c.max} aluno(s) da mesma turma fora ao mesmo tempo.</li><li>Alerta vermelho após ${c.alerta} min fora da sala.</li>`;
}
function emRecreio(){
  const d=new Date(),m=d.getHours()*60+d.getMinutes();
  const [a,b]=S.cfg.recIni.split(":"),[c,e]=S.cfg.recFim.split(":");
  return m>=+a*60+ +b&&m<+c*60+ +e;
}

async function emitir(){
  S.prof=$("prof").value.trim();
  const al=alunoById($("aluno").value);
  let destino=$("destino").value;
  if(!S.prof){show("err","Informe seu nome antes de emitir.");$("prof").focus();return;}
  if(!al){show("err","Escolha um aluno. Se a lista estiver vazia, use “Povoar banco” em Regras da escola.");return;}
  if(destino==="Outro"){
    const o=$("outro").value.trim();
    if(!o){show("err","Descreva o destino em “Outro”.");$("outro").focus();return;}
    destino="Outro: "+o;
  }
  if(emRecreio()){show("err",`Bloqueado: agora é o recreio alternado (${S.cfg.recIni} às ${S.cfg.recFim}). Tente depois.`);return;}
  const at=ativas();
  if(at.some(a=>a.aluno_id===al.id)){show("err",al.nome+" já está com uma saída em aberto.");return;}
  const mesma=at.filter(a=>{const x=alunoById(a.aluno_id);return x&&x.turma_id===al.turma_id;}).length;
  if(mesma>=S.cfg.max){show("err",`Limite atingido: já há ${mesma} aluno(s) da ${turmaNome(al.turma_id)} fora da sala. Aguarde um retorno.`);return;}
  try{
    const ref=await addDoc(collection(db,"autorizacoes"),{aluno_id:al.id,professor:S.prof,professor_uid:auth.currentUser.uid,destino,horario_saida:serverTimestamp(),horario_retorno:null,status:"ATIVA"});
    const n=Date.now();
    show("ok","Autorização emitida para "+al.nome+".");
    $("ticketDados").innerHTML=`<dt>Código</dt><dd>#${ref.id.slice(0,6).toUpperCase()}</dd><dt>Aluno</dt><dd>${txt(al.nome)}</dd><dt>Turma</dt><dd>${txt(turmaNome(al.turma_id))}</dd><dt>Destino</dt><dd>${txt(destino)}</dd><dt>Professor(a)</dt><dd>${txt(S.prof)}</dd><dt>Saída</dt><dd>${dmy(n)} às ${hm(n)}</dd>`;
    $("ticket").hidden=false;
  }catch(e){show("err","Não foi possível salvar no banco: "+e.message);}
}
async function retorno(id){
  try{await updateDoc(doc(db,"autorizacoes",id),{horario_retorno:serverTimestamp(),status:"CONCLUIDA"});}
  catch(e){show("err","Não foi possível registrar o retorno: "+e.message);}
}
function expirar(){
  const lim=S.cfg.expira*60000,t=Date.now();
  ativas().forEach(a=>{
    if(t-a.horario_saida>lim&&!exp.has(a.id)){
      exp.add(a.id);
      updateDoc(doc(db,"autorizacoes",a.id),{status:"EXPIRADA"}).catch(()=>exp.delete(a.id));
    }
  });
}
async function popular(){
  if(S.turmas.length||S.alunos.length){show("err","O banco já tem turmas ou alunos; nada foi alterado.");return;}
  const b=writeBatch(db);
  b.set(doc(db,"turmas","3ds"),{nome:"3DS"});
  NOMES_3DS.forEach((n,i)=>b.set(doc(db,"alunos","a"+(i+1)),{nome:n,turma_id:"3ds"}));
  try{await b.commit();show("ok","Banco povoado com a turma 3DS e 9 alunos.");}
  catch(e){show("err","Não foi possível povoar o banco: "+e.message);}
}

function render(){
  const t=Date.now(),lim=S.cfg.alerta*60000,at=ativas();
  $("ativas").innerHTML=at.length?at.map(a=>{
    const al=alunoById(a.aluno_id)||{nome:"(aluno removido)",turma_id:""},late=t-a.horario_saida>=lim;
    return `<li class="item${late?" late":""}"><div><b>${txt(al.nome)}</b><br><small>${txt(turmaNome(al.turma_id))} · ${txt(a.destino)} · saiu às ${hm(a.horario_saida)}${late?" · fora há mais de "+S.cfg.alerta+" min":""}</small></div><div style="text-align:right"><div class="timer" data-s="${a.horario_saida}">${mmss(t-a.horario_saida)}</div><button class="btn sm" type="button" data-ret="${a.id}">Registrar retorno</button></div></li>`;
  }).join(""):'<li class="empty">Nenhum aluno fora da sala agora.</li>';
  $("hist").innerHTML=S.auths.length?S.auths.map(a=>{
    const al=alunoById(a.aluno_id)||{nome:"(aluno removido)",turma_id:""};
    return `<tr><td>${txt(al.nome)}</td><td>${txt(turmaNome(al.turma_id))}</td><td>${txt(a.destino)}</td><td>${dmy(a.horario_saida)} ${hm(a.horario_saida)}</td><td>${a.horario_retorno?hm(a.horario_retorno):"–"}</td><td><span class="tag ${a.status}">${a.status}</span></td></tr>`;
  }).join(""):'<tr><td colspan="6" class="empty">Ainda não há saídas registradas. Emita a primeira autorização ao lado.</td></tr>';
}
function tick(){
  const d=new Date();
  $("clock").textContent=pad(d.getHours())+":"+pad(d.getMinutes())+":"+pad(d.getSeconds());
  if(!(auth&&auth.currentUser))return;
  expirar();
  const t=Date.now(),lim=S.cfg.alerta*60000;let mudou=false;
  document.querySelectorAll(".timer").forEach(el=>{
    const s=+el.dataset.s;el.textContent=mmss(t-s);
    if(t-s>=lim&&!el.closest(".item").classList.contains("late"))mudou=true;
  });
  if(mudou)render();
}

const dataDe=d=>{
  const x=d.data({serverTimestamps:"estimate"});
  return {id:d.id,aluno_id:x.aluno_id,professor:x.professor,destino:x.destino,status:x.status,
    horario_saida:x.horario_saida?x.horario_saida.toMillis():Date.now(),
    horario_retorno:x.horario_retorno?x.horario_retorno.toMillis():null};
};
function ouvir(){
  const err=e=>show("err","Erro ao ler o banco: "+e.message);
  const porNome=(a,b)=>a.nome.localeCompare(b.nome);
  unsubs=[
    onSnapshot(collection(db,"turmas"),s=>{S.turmas=s.docs.map(d=>({id:d.id,nome:d.data().nome})).sort(porNome);fillSelects();render();},err),
    onSnapshot(collection(db,"alunos"),s=>{S.alunos=s.docs.map(d=>({id:d.id,...d.data()})).sort(porNome);fillAlunos();render();},err),
    onSnapshot(query(collection(db,"autorizacoes"),orderBy("horario_saida","desc"),limit(100)),s=>{S.auths=s.docs.map(dataDe);render();},err)
  ];
}

$("turma").addEventListener("change",fillAlunos);
$("destino").addEventListener("change",function(){$("outroWrap").hidden=this.value!=="Outro";});
$("emitir").addEventListener("click",emitir);
$("imprimir").addEventListener("click",()=>{try{window.print();}catch(e){}});
$("ativas").addEventListener("click",e=>{const b=e.target.closest("[data-ret]");if(b)retorno(b.dataset.ret);});
["recIni","recFim","max","alerta","expira"].forEach(id=>$(id).addEventListener("change",()=>{
  const c=S.cfg;
  c.recIni=$("recIni").value||c.recIni;c.recFim=$("recFim").value||c.recFim;
  c.max=Math.max(1,+$("max").value||c.max);c.alerta=Math.max(1,+$("alerta").value||c.alerta);c.expira=Math.max(2,+$("expira").value||c.expira);
  saveCfg();fillCfg();render();
}));
$("prof").addEventListener("change",function(){S.prof=this.value.trim();});
$("resetar").addEventListener("click",popular);

fillSelects();fillCfg();render();tick();
setInterval(tick,1000);

if(!CFG_OK){
  $("loginMsg").className="msg err";
  $("loginMsg").textContent="Falta configurar o Firebase: cole o firebaseConfig em js/firebase-config.js.";
  $("entrar").disabled=true;
}else{
  const app=initializeApp(firebaseConfig);
  db=getFirestore(app);auth=getAuth(app);
  const entrar=async()=>{
    $("loginMsg").className="msg";$("loginMsg").textContent="";
    try{await signInWithEmailAndPassword(auth,$("email").value.trim(),$("senha").value);}
    catch(e){$("loginMsg").className="msg err";$("loginMsg").textContent="E-mail ou senha incorretos.";}
  };
  $("entrar").addEventListener("click",entrar);
  $("senha").addEventListener("keydown",e=>{if(e.key==="Enter")entrar();});
  $("sair").addEventListener("click",()=>signOut(auth));
  onAuthStateChanged(auth,u=>{
    $("login").hidden=!!u;$("app").hidden=!u;$("sair").hidden=!u;
    if(u){
      if(!$("prof").value)$("prof").value=u.displayName||u.email.split("@")[0];
      S.prof=$("prof").value.trim();
      ouvir();
    }else{unsubs.forEach(f=>f());unsubs=[];S.auths=[];exp.clear();}
  });
}
