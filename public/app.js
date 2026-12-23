const $=s=>document.querySelector(s);
const S={chats:JSON.parse(localStorage.getItem("nx_chats")||"[]"),id:null,memory:localStorage.getItem("nx_memory")||"",docs:JSON.parse(localStorage.getItem("nx_docs")||"[]"),file:null,recorder:null,parts:[]};
function save(){localStorage.setItem("nx_chats",JSON.stringify(S.chats));drawHistory()}
function chat(){return S.chats.find(x=>x.id===S.id)}
function newChat(){const c={id:crypto.randomUUID(),title:"Nova conversa",messages:[]};S.chats.unshift(c);S.id=c.id;save();draw();$("#welcome").style.display="block"}
function drawHistory(){$("#history").innerHTML="";S.chats.slice(0,20).forEach(c=>{const b=document.createElement("button");b.textContent=c.title;b.onclick=()=>{S.id=c.id;draw();$("#welcome").style.display=c.messages.length?"none":"block";view("chat")};$("#history").append(b)})}
function escapeHTML(value){
 return String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function inlineMarkdown(value){
 let s=escapeHTML(value);
 s=s.replace(/`([^`]+)`/g,"<code>$1</code>");
 s=s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,'<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
 s=s.replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>");
 s=s.replace(/(^|[^*])\*([^*\n]+)\*/g,"$1<em>$2</em>");
 return s;
}
function renderMarkdown(value){
 const source=String(value??"");
 if(!source.trim()) return "<p>A resposta veio vazia. Tenta enviar a pergunta novamente.</p>";
 const lines=source.replace(/\r\n?/g,"\n").split("\n");
 const html=[];
 let paragraph=[], list=null, codeMode=false, codeLines=[];
 const flushParagraph=()=>{
  if(paragraph.length){html.push("<p>"+paragraph.map(inlineMarkdown).join("<br>")+"</p>");paragraph=[];}
 };
 const closeList=()=>{if(list){html.push("</"+list+">");list=null;}};
 for(const raw of lines){
  const line=raw.trim();
  if(line.startsWith("```")){
   flushParagraph(); closeList();
   if(codeMode){html.push("<pre><code>"+escapeHTML(codeLines.join("\n"))+"</code></pre>");codeLines=[];codeMode=false;}
   else codeMode=true;
   continue;
  }
  if(codeMode){codeLines.push(raw);continue;}
  if(!line){flushParagraph();closeList();continue;}
  const h=line.match(/^(#{1,4})\s+(.+)$/);
  if(h){flushParagraph();closeList();const n=h[1].length;html.push("<h"+n+">"+inlineMarkdown(h[2])+"</h"+n+">");continue;}
  if(/^([-*_])\1\1+\s*$/.test(line)){flushParagraph();closeList();html.push("<hr>");continue;}
  if(line.startsWith(">")){flushParagraph();closeList();html.push("<blockquote>"+inlineMarkdown(line.replace(/^>\s?/,""))+"</blockquote>");continue;}
  const u=line.match(/^[-*+]\s+(.+)$/);
  const o=line.match(/^\d+[.)]\s+(.+)$/);
  if(u||o){
   flushParagraph();const wanted=u?"ul":"ol";
   if(list!==wanted){closeList();html.push("<"+wanted+">");list=wanted;}
   html.push("<li>"+inlineMarkdown((u||o)[1])+"</li>");
   continue;
  }
  closeList();paragraph.push(line);
 }
 flushParagraph();closeList();
 if(codeMode)html.push("<pre><code>"+escapeHTML(codeLines.join("\n"))+"</code></pre>");
 return html.join("") || "<p>Não foi possível apresentar esta resposta.</p>";
}
function draw(){const el=$("#messages");el.innerHTML="";(chat()?.messages||[]).forEach(m=>{const row=document.createElement("div");row.className="msg "+m.role;const b=document.createElement("div");b.className="bubble";if(m.role==="assistant"){try{b.innerHTML=renderMarkdown(m.content)}catch(err){b.textContent=String(m.content??"Não foi possível apresentar a resposta.")}}else b.textContent=String(m.content??"");if(m.image){const im=document.createElement("img");im.src=m.image;b.append(document.createElement("br"),im)}if(m.role==="assistant"){const mark=document.createElement("div");mark.className="mark";mark.textContent="N";row.append(mark,b)}else row.append(b);el.append(row)});el.scrollTop=el.scrollHeight}
function add(role,content,image){const c=chat();c.messages.push({role,content,image});if(c.messages.length===1)c.title=(content||"Imagem").slice(0,36);save();draw()}
function view(v){["chat","library","links","create"].forEach(x=>$("#"+x+"View").classList.toggle("active",x===v));document.querySelectorAll(".nav").forEach(b=>b.classList.toggle("active",b.dataset.view===v));$("#heading").textContent=({chat:"Assistente",library:"Biblioteca",links:"Analisar links",create:"Criar imagem"})[v];$("#sidebar").classList.remove("open")}
document.querySelectorAll(".nav").forEach(b=>b.onclick=()=>view(b.dataset.view));
$("#menu").onclick=()=>$("#sidebar").classList.toggle("open");$("#newChat").onclick=newChat;
document.querySelectorAll(".cards button").forEach(b=>b.onclick=()=>{$("#prompt").value=b.dataset.prompt;send()});
async function send(extra=""){
 const input=$("#prompt"),text=(input.value.trim()+" "+extra).trim();if(!text&&!S.file)return;if(!S.id)newChat();
 const f=S.file;S.file=null;$("#attached").textContent="";input.value="";$("#welcome").style.display="none";
 let content=text||"Analisa o anexo.";if(f?.kind==="image")add("user",content,f.data);else add("user",content);
 const c=chat();c.messages.push({role:"assistant",content:"A Nexus está a pensar…"});draw();
 try{
  let msgs=c.messages.slice(0,-1).map(m=>({role:m.role,content:m.role==="user"&&m.image?[{type:"text",text:m.content},{type:"image_url",image_url:{url:m.image}}]:m.content}));
  const knowledge=S.docs.map(d=>`DOCUMENTO ${d.name}:\n${d.text}`).join("\n\n").slice(0,12000);
  const r=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:msgs,memory:S.memory,knowledge})});const d=await r.json();if(!r.ok)throw Error(d.error||"Erro de resposta.");
  c.messages.pop();c.messages.push({role:"assistant",content:d.answer});save();draw();
 }catch(e){c.messages.pop();c.messages.push({role:"assistant",content:"Não consegui responder: "+e.message});save();draw()}
}
$("#send").onclick=()=>send();$("#prompt").onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send()}};$("#prompt").oninput=e=>{e.target.style.height="auto";e.target.style.height=Math.min(150,e.target.scrollHeight)+"px"};
$("#fileBtn").onclick=()=>$("#fileInput").click();
$("#fileInput").onchange=e=>{const f=e.target.files[0];if(!f)return;if(f.size>8*1024*1024){alert("Máximo 8 MB para anexos.");return}const reader=new FileReader();reader.onload=()=>{S.file={kind:f.type.startsWith("image/")?"image":"doc",data:reader.result,name:f.name};$("#attached").textContent="Anexo pronto: "+f.name;if(S.file.kind==="doc")importDoc(f,true)};reader.readAsDataURL(f)};
async function importDoc(file,fromChat=false){const fd=new FormData();fd.append("file",file);try{const r=await fetch("/api/document",{method:"POST",body:fd}),d=await r.json();if(!r.ok)throw Error(d.error);const item={name:d.name,text:d.text};S.docs=S.docs.filter(x=>x.name!==item.name);S.docs.push(item);localStorage.setItem("nx_docs",JSON.stringify(S.docs));renderDocs();if(fromChat){S.file=null;$("#attached").textContent="Documento adicionado à Biblioteca: "+d.name;}}catch(e){alert(e.message)}}
$("#addDoc").onclick=()=>{const f=$("#docInput").files[0];if(f)importDoc(f);};
function renderDocs(){$("#docs").innerHTML=S.docs.map((d,i)=>`<div>▤ ${esc(d.name)} <button data-del="${i}" style="float:right">Remover</button><small> · ${d.text.length.toLocaleString()} caracteres</small></div>`).join("")||"Ainda não existem documentos.";$("#docs").querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>{S.docs.splice(+b.dataset.del,1);localStorage.setItem("nx_docs",JSON.stringify(S.docs));renderDocs()})}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
$("#memory").value=S.memory;$("#saveMemory").onclick=()=>{S.memory=$("#memory").value;localStorage.setItem("nx_memory",S.memory);alert("Memória guardada neste dispositivo.")};renderDocs();
$("#readLink").onclick=async()=>{const out=$("#linkOutput");out.textContent="A analisar página…";try{const r=await fetch("/api/analyze-link",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:$("#url").value})}),d=await r.json();if(!r.ok)throw Error(d.error);view("chat");if(!S.id)newChat();$("#welcome").style.display="none";$("#prompt").value=`Analisa esta página. Resume os pontos principais, identifica informações importantes e responde em português.\nTítulo: ${d.title}\nURL: ${d.url}\nDescrição: ${d.description}\nConteúdo:\n${d.text}`;send()}catch(e){out.textContent=e.message}};
$("#searchWeb").onclick=async()=>{const out=$("#searchOutput");out.textContent="A pesquisar…";try{const r=await fetch("/api/search",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query:$("#query").value})}),d=await r.json();if(!r.ok)throw Error(d.error);out.innerHTML=renderMarkdown((d.answer||"")+(d.results?.length?"\n\n## Fontes consultadas\n\n"+d.results.map((x,i)=>`${i+1}. **${x.title||"Fonte"}**\n   ${x.url||""}\n   ${x.content||""}`).join("\n\n"):""));}catch(e){out.textContent=e.message}};
$("#generate").onclick=async()=>{const out=$("#imageOutput");out.textContent="A enviar pedido…";try{const r=await fetch("/api/image",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt:$("#imagePrompt").value})}),d=await r.json();if(!r.ok)throw Error(d.error);out.innerHTML=`<a href="${esc(d.url)}" target="_blank" rel="noopener">Abrir imagem gerada</a><br><img src="${esc(d.url)}" alt="Imagem gerada">`}catch(e){out.textContent=e.message}};
$("#voice").onclick=async()=>{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){alert("Gravação não suportada neste navegador.");return}if(S.recorder){S.recorder.stop();return}try{const stream=await navigator.mediaDevices.getUserMedia({audio:true}),chunks=[];const rec=new MediaRecorder(stream);S.recorder=rec;rec.ondataavailable=e=>chunks.push(e.data);rec.onstop=async()=>{stream.getTracks().forEach(t=>t.stop());S.recorder=null;const fd=new FormData();fd.append("audio",new Blob(chunks,{type:rec.mimeType}),"voice.webm");try{const r=await fetch("/api/transcribe",{method:"POST",body:fd}),d=await r.json();if(!r.ok)throw Error(d.error);$("#prompt").value+=($("#prompt").value?" ":"")+d.text}catch(e){alert(e.message)}};rec.start();$("#voice").textContent="■";setTimeout(()=>{if(S.recorder){S.recorder.stop();$("#voice").textContent="🎙"}},60000)}catch(e){alert("Não foi possível aceder ao microfone: "+e.message)}};
fetch("/api/health").then(r=>r.json()).then(d=>{$("#status").textContent=d.ok?"Sistema online":"Sistema indisponível";$(".sidebar-foot i").classList.toggle("ok",!!d.ok)}).catch(()=>$("#status").textContent="Servidor indisponível");
if(!S.chats.length)newChat();else{S.id=S.chats[0].id;drawHistory();draw();$("#welcome").style.display=chat().messages.length?"none":"block"}
if("serviceWorker"in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{});
