const STORAGE_KEY = "agendafacil_v1";
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const today = new Date();
const dateISO = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const money = (value) => Number(value || 0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let data = loadData();
let modalType = "";
let editingId = null;

function loadData(){
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {clients:[],services:[],appointments:[]}; }
  catch { return {clients:[],services:[],appointments:[]}; }
}
function saveData(){ localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); }
function uid(){ return (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`); }
function formatDate(value){ if(!value)return "—"; return new Date(`${value}T12:00:00`).toLocaleDateString("pt-BR"); }
function toast(message){ const el=$("#toast"); el.textContent=message; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2600); }
function emptyRow(cols,message){ return `<tr><td colspan="${cols}" class="empty">${message}</td></tr>`; }

function navigate(page){
  $$(".page").forEach(el=>el.classList.toggle("active",el.id===`${page}-page`));
  $$(".nav-link").forEach(el=>el.classList.toggle("active",el.dataset.page===page));
  const titles={dashboard:"Visão geral",appointments:"Agendamentos",clients:"Clientes",services:"Serviços"};
  $("#page-title").textContent=titles[page]||"Visão geral";
  renderAll();
}
$$(".nav-link").forEach(btn=>btn.addEventListener("click",()=>navigate(btn.dataset.page)));
$$("[data-go]").forEach(btn=>btn.addEventListener("click",()=>navigate(btn.dataset.go)));
$("#today-label").textContent=today.toLocaleDateString("pt-BR",{weekday:"short",day:"2-digit",month:"short",year:"numeric"});
$("#top-new-appointment").addEventListener("click",()=>openModal("appointment"));
$("#new-appointment").addEventListener("click",()=>openModal("appointment"));
$("#new-client").addEventListener("click",()=>openModal("client"));
$("#new-service").addEventListener("click",()=>openModal("service"));
$("#close-modal").addEventListener("click",closeModal);
$("#cancel-modal").addEventListener("click",closeModal);
$("#modal-backdrop").addEventListener("click",e=>{if(e.target.id==="modal-backdrop")closeModal();});
$("#appointment-search").addEventListener("input",renderAppointments);
$("#status-filter").addEventListener("change",renderAppointments);
$("#client-search").addEventListener("input",renderClients);

function openModal(type,id=null){
  modalType=type; editingId=id; $("#form-error").textContent="";
  const current=id ? data[`${type}s`].find(x=>x.id===id) : null;
  const isEdit=Boolean(current);
  const fields={
    client:[
      ["name","Nome completo","text","Nome do cliente"],["phone","Telefone","tel","(94) 99999-9999"],["email","E-mail","email","cliente@email.com"]
    ],
    service:[
      ["name","Nome do serviço","text","Ex.: Manutenção"],["price","Preço (R$)","number","0.00"],["duration","Duração (minutos)","number","60"],["description","Descrição","textarea","Descreva o serviço"]
    ],
    appointment:[
      ["clientId","Cliente","select","Selecione um cliente"],["serviceId","Serviço","select","Selecione um serviço"],["date","Data","date",""],["time","Horário","time",""],["status","Status","select",""]
    ]
  };
  const labels={client:"cliente",service:"serviço",appointment:"agendamento"};
  $("#modal-title").textContent=`${isEdit?"Editar":"Novo"} ${labels[type]}`;
  $("#modal-fields").innerHTML=fields[type].map(([name,label,inputType,placeholder])=>{
    let value=current?.[name] ?? "";
    if(name==="status"&&!value)value="Pendente";
    let control="";
    if(inputType==="select"){
      let options=[];
      if(name==="clientId") options=data.clients.map(x=>[x.id,x.name]);
      if(name==="serviceId") options=data.services.map(x=>[x.id,x.name]);
      if(name==="status") options=[["Pendente","Pendente"],["Confirmado","Confirmado"],["Cancelado","Cancelado"]];
      control=`<select name="${name}" required><option value="">${placeholder}</option>${options.map(([v,t])=>`<option value="${escapeHTML(v)}" ${value===v?"selected":""}>${escapeHTML(t)}</option>`).join("")}</select>`;
    } else if(inputType==="textarea"){
      control=`<textarea name="${name}" placeholder="${placeholder}">${escapeHTML(value)}</textarea>`;
    } else {
      control=`<input name="${name}" type="${inputType}" value="${escapeHTML(value)}" placeholder="${placeholder}" ${["name","phone","date","time","price","duration"].includes(name)?"required":""} ${inputType==="number"?'min="0" step="0.01"':""}>`;
    }
    const full=["email","description","date","time","status"].includes(name)?"full":"";
    return `<div class="field ${full}"><label>${label}</label>${control}</div>`;
  }).join("");
  if(type==="appointment"&&(!data.clients.length||!data.services.length)){
    $("#form-error").textContent="Cadastre pelo menos um cliente e um serviço antes de criar um agendamento.";
  }
  $("#modal-backdrop").classList.add("open");
  $("#modal-backdrop").setAttribute("aria-hidden","false");
}
function closeModal(){ $("#modal-backdrop").classList.remove("open"); $("#modal-backdrop").setAttribute("aria-hidden","true"); $("#modal-form").reset(); }
$("#modal-form").addEventListener("submit",e=>{
  e.preventDefault();
  const form=Object.fromEntries(new FormData(e.currentTarget).entries());
  const id=editingId||uid();
  if(modalType==="client"){
    if(!form.name.trim()||!form.phone.trim()){return showError("Informe o nome e o telefone do cliente.");}
    const item={id,name:form.name.trim(),phone:form.phone.trim(),email:form.email.trim()};
    upsert("clients",item);
  }
  if(modalType==="service"){
    if(!form.name.trim()||Number(form.price)<0||Number(form.duration)<=0){return showError("Informe o nome, um preço válido e a duração do serviço.");}
    const item={id,name:form.name.trim(),price:Number(form.price),duration:Number(form.duration),description:form.description.trim()};
    upsert("services",item);
  }
  if(modalType==="appointment"){
    if(!form.clientId||!form.serviceId||!form.date||!form.time){return showError("Preencha cliente, serviço, data e horário.");}
    if(form.date<dateISO(today)){return showError("Não é possível agendar em uma data que já passou.");}
    const conflict=data.appointments.some(a=>a.id!==id&&a.date===form.date&&a.time===form.time&&a.status!=="Cancelado");
    if(conflict)return showError("Esse horário já está ocupado. Escolha outro horário.");
    const item={id,clientId:form.clientId,serviceId:form.serviceId,date:form.date,time:form.time,status:form.status||"Pendente"};
    upsert("appointments",item);
  }
  saveData();closeModal();renderAll();toast(editingId?"Registro atualizado!":"Registro cadastrado!");
});
function showError(message){$("#form-error").textContent=message;}
function upsert(key,item){const index=data[key].findIndex(x=>x.id===item.id);if(index>=0)data[key][index]=item;else data[key].push(item);}
function getClient(id){return data.clients.find(x=>x.id===id);}
function getService(id){return data.services.find(x=>x.id===id);}
function appointmentRow(a,withActions=false){
  const client=getClient(a.clientId),service=getService(a.serviceId);
  return `<tr><td class="person">${escapeHTML(client?.name||"Cliente removido")}</td><td>${escapeHTML(service?.name||"Serviço removido")}</td><td>${formatDate(a.date)}</td><td>${escapeHTML(a.time)}</td><td><span class="status ${a.status}">${a.status}</span></td>${withActions?`<td><button class="action-btn" data-edit="appointment" data-id="${a.id}">Editar</button><button class="action-btn delete" data-delete="appointment" data-id="${a.id}">Excluir</button></td>`:""}</tr>`;
}
function renderDashboard(){
  const active=data.appointments.filter(a=>a.status!=="Cancelado");
  $("#stat-total").textContent=data.appointments.length;
  $("#stat-confirmed").textContent=data.appointments.filter(a=>a.status==="Confirmado").length;
  $("#stat-today").textContent=active.filter(a=>a.date===dateISO(today)).length;
  $("#stat-clients").textContent=data.clients.length;
  const upcoming=active.filter(a=>a.date>=dateISO(today)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).slice(0,5);
  $("#dashboard-list").innerHTML=upcoming.length?upcoming.map(a=>appointmentRow(a)).join(""):emptyRow(5,"Nenhum agendamento próximo. Cadastre o primeiro!");
}
function renderAppointments(){
  const query=($("#appointment-search").value||"").toLowerCase();
  const status=$("#status-filter").value;
  const list=[...data.appointments].sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)).filter(a=>{
    const text=`${getClient(a.clientId)?.name||""} ${getService(a.serviceId)?.name||""}`.toLowerCase();
    return text.includes(query)&&(status==="all"||a.status===status);
  });
  $("#appointments-list").innerHTML=list.length?list.map(a=>appointmentRow(a,true)).join(""):emptyRow(6,"Nenhum agendamento encontrado.");
}
function renderClients(){
  const query=($("#client-search").value||"").toLowerCase();
  const list=data.clients.filter(c=>`${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(query));
  $("#clients-list").innerHTML=list.length?list.map(c=>`<tr><td class="person">${escapeHTML(c.name)}</td><td>${escapeHTML(c.email||"—")}</td><td>${escapeHTML(c.phone)}</td><td><button class="action-btn" data-edit="client" data-id="${c.id}">Editar</button><button class="action-btn delete" data-delete="client" data-id="${c.id}">Excluir</button></td></tr>`).join(""):emptyRow(4,"Nenhum cliente cadastrado.");
}
function renderServices(){
  $("#services-list").innerHTML=data.services.length?data.services.map(s=>`<article class="service-card"><h3>${escapeHTML(s.name)}</h3><p>${escapeHTML(s.description||"Serviço oferecido pelo estabelecimento.")}</p><div class="service-bottom"><strong>${money(s.price)}</strong><span><button class="action-btn" data-edit="service" data-id="${s.id}">Editar</button><button class="action-btn delete" data-delete="service" data-id="${s.id}">Excluir</button></span></div><small style="color:#999">${s.duration} minutos</small></article>`).join(""):`<div class="content-card empty">Nenhum serviço cadastrado. Clique em “Novo serviço” para começar.</div>`;
}
function renderAll(){renderDashboard();renderAppointments();renderClients();renderServices();}
document.addEventListener("click",e=>{
  const edit=e.target.closest("[data-edit]");
  if(edit){openModal(edit.dataset.edit,edit.dataset.id);return;}
  const del=e.target.closest("[data-delete]");
  if(del)deleteRecord(del.dataset.delete,del.dataset.id);
});
function deleteRecord(type,id){
  const key=`${type}s`;
  const item=data[key].find(x=>x.id===id);
  if(!item||!confirm(`Deseja excluir este ${type==="client"?"cliente":type==="service"?"serviço":"agendamento"}?`))return;
  if(type==="client"&&data.appointments.some(a=>a.clientId===id))return toast("Não é possível excluir: há agendamentos desse cliente.");
  if(type==="service"&&data.appointments.some(a=>a.serviceId===id))return toast("Não é possível excluir: há agendamentos desse serviço.");
  data[key]=data[key].filter(x=>x.id!==id);saveData();renderAll();toast("Registro excluído.");
}
renderAll();
