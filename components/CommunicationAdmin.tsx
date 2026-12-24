"use client";
import {useState} from "react";
import {api} from "@/lib/api";

const modules:Record<string,{path:string; fields:string[]}> = {
  "Audit history":{path:"/admin/communications/audit",fields:[]},
  Overview:{path:"/admin/communications/overview",fields:[]},
  Tickets:{path:"/admin/support/tickets",fields:[]},
  "Support report":{path:"/admin/support/reporting",fields:[]},
  Feedback:{path:"/admin/support/feedback",fields:[]},
  Agents:{path:"/admin/support/agents",fields:[]},
  "Knowledge base":{path:"/admin/support/articles",fields:["category","title","body"]},
  Announcements:{path:"/admin/announcements",fields:["title","message","audience","publish_at","expires_at"]},
  Releases:{path:"/admin/app-releases",fields:["platform","version","build","minimum_build","title","notes","store_url","rollout"]},
  Legal:{path:"/admin/legal",fields:["kind","version","content","summary"]},
  Privacy:{path:"/admin/privacy",fields:[]},
  "Acceptance history":{path:"/admin/legal/acceptances",fields:[]},
  "Support settings":{path:"/admin/communications/settings/support",fields:[]},
  "Saved replies":{path:"/admin/communications/settings/replies",fields:[]},
  "AI settings":{path:"/admin/communications/settings/ai",fields:[]},
  "Service availability":{path:"/admin/communications/settings/services",fields:[]},
  "App settings":{path:"/admin/communications/settings/remote",fields:[]},
  "My availability":{path:"/admin/support/availability",fields:[]},
};
const settingKeys:Record<string,string>={"Support settings":"support","Saved replies":"replies","AI settings":"ai","Service availability":"services","App settings":"remote"};
const examples:Record<string,unknown>={
  support:{email:"",phone:"",hours:"",whatsapp:""},replies:{items:[]},ai:{enabled:false,daily_limit:20},
  services:{airtime:{enabled:true},data:{enabled:true},electricity:{enabled:true},result_checker:{enabled:true}},
  remote:{banner:"",maintenance_message:"",features:{}}
};
export default function CommunicationAdmin({token}:{token:string}){
  const [module,setModule]=useState("Overview"),[data,setData]=useState<any>(null);
  const [form,setForm]=useState<Record<string,string>>({}),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const [editing,setEditing]=useState(""),[json,setJson]=useState(""),[stats,setStats]=useState<any>(null);
  const spec=modules[module], key=settingKeys[module];
  async function load(name=module){
    setBusy(true);setError("");
    try{
      const result=await api(modules[name].path,{},token);setData(result);
      if(settingKeys[name])setJson(JSON.stringify(Object.keys(result||{}).length?result:examples[settingKeys[name]],null,2));
    }catch(e:any){setError(e.message);}finally{setBusy(false);}
  }
  async function send(path:string,method:string,body?:unknown){
    setBusy(true);setError("");
    try{await api(path,{method,...(body===undefined?{}:{body:JSON.stringify(body)})},token);
      setForm({});setEditing("");setStats(null);await load();
    }catch(e:any){setError(e.message);}finally{setBusy(false);}
  }
  async function save(){
    const payload:any={...form};
    if(module==="Releases")for(const k of ["build","minimum_build","rollout"])payload[k]=Number(payload[k]|| (k==="rollout"?100:0));
    if(module==="Announcements"){payload.audience=payload.audience||"all";payload.publish_at=payload.publish_at||null;payload.expires_at=payload.expires_at||null;}
    if(module==="Knowledge base")payload.published=editing?Boolean(data?.find?.((r:any)=>r.id===editing)?.published):false;
    if(module==="Legal")payload.reaccept=false;
    if(key){
      try{const value=JSON.parse(json);if(!value||Array.isArray(value)||typeof value!=="object")throw Error("Enter a JSON object.");
        await send("/admin/communications/settings","POST",{key,value});}catch(e:any){setError(e.message);}return;
    }
    await send(editing?spec.path+"/"+editing:module==="Legal"?"/admin/legal/drafts":spec.path,editing?"PUT":"POST",payload);
  }
  function action(path:string){if(window.confirm("Confirm this administrative action?"))void send(path,"POST");}
  function edit(r:any){setEditing(r.id);setForm(Object.fromEntries(spec.fields.map(k=>[k,String(r[k]??"")])));}
  async function publishLegal(id:string){
    const date=window.prompt("Approved effective date and time (ISO 8601 with timezone)");
    if(date&&window.confirm("Publish this approved legal document?"))await send("/admin/legal/"+id+"/publish?confirm=true&effective_at="+encodeURIComponent(date),"POST");
  }
  async function resolvePrivacy(id:string){
    const reason=window.prompt("Record the verified resolution reason");
    if(reason)await send("/admin/privacy/"+id+"/resolve","POST",{outcome:"resolved",reason});
  }
  return <section className="panel"><h2>Communication management</h2>
    <nav className="inline-actions">{Object.keys(modules).map(n=><button key={n} disabled={busy} onClick={()=>{setModule(n);setForm({});setEditing("");setData(null);setStats(null);setJson("");void load(n);}}>{n}</button>)}</nav>
    <button disabled={busy} onClick={()=>load()}>Load / refresh</button>
    {busy&&<p role="status">Loading…</p>}{error&&<p role="alert">{error}</p>}
    {(spec.fields.length>0||(key&&data!==null))&&<form onSubmit={e=>{e.preventDefault();void save();}}>
      {key?<label>Settings (JSON)<textarea value={json} onChange={e=>setJson(e.target.value)}/></label>:
      spec.fields.map(k=><label key={k}>{k}{["content","body","message","notes","summary"].includes(k)?
        <textarea value={form[k]||""} onChange={e=>setForm(p=>({...p,[k]:e.target.value}))}/>:
        <input placeholder={k.endsWith("_at")?"ISO 8601 with timezone":k==="audience"?"all or customer:UUID":""} value={form[k]||""} onChange={e=>setForm(p=>({...p,[k]:e.target.value}))}/>}</label>)}
      {module==="Announcements"&&<article><strong>Preview</strong><h3>{form.title}</h3><p>{form.message}</p></article>}
      <button disabled={busy}>{key?"Save settings":editing?"Save draft":"Create draft"}</button>
      {editing&&<button type="button" onClick={()=>{setEditing("");setForm({});}}>Cancel edit</button>}
    </form>}
    {module==="My availability"&&data&&<button onClick={()=>send(spec.path,"PUT",{available:!data.available})}>{data.available?"Go offline":"Go available"}</button>}
    {stats&&<pre>{JSON.stringify(stats,null,2)}</pre>}
    {Array.isArray(data)?data.map(r=><article key={r.id||JSON.stringify(r)} className="panel"><pre style={{whiteSpace:"pre-wrap"}}>{JSON.stringify(r,null,2)}</pre>
      {module==="Tickets"&&r.status!=="resolved"&&<button onClick={()=>action(spec.path+"/"+r.id+"/resolve")}>Resolve</button>}
      {module==="Privacy"&&r.status==="pending"&&<button onClick={()=>action(spec.path+"/"+r.id+"/review")}>Review</button>}
      {module==="Privacy"&&r.status==="under_review"&&<button onClick={()=>resolvePrivacy(r.id)}>Record resolution</button>}
      {module==="Legal"&&r.status==="draft"&&<button onClick={()=>publishLegal(r.id)}>Publish approved document</button>}
      {module==="Agents"&&<button onClick={()=>{const role=window.prompt("Support role: support_agent, support_manager or support_auditor",r.role);if(role)void send(spec.path+"/"+r.id+"/role","PUT",{role});}}>Change support role</button>}
      {["Releases","Announcements","Knowledge base"].includes(module)&&(r.status==="draft"||module==="Knowledge base")&&<button onClick={()=>edit(r)}>Edit</button>}
      {module==="Releases"&&r.status==="draft"&&<button onClick={()=>action(spec.path+"/"+r.id+"/publish?confirm=true&availability_verified=true")}>Confirm store availability and publish</button>}
      {module==="Releases"&&r.status==="published"&&<button onClick={()=>action(spec.path+"/"+r.id+"/withdraw?confirm=true")}>Withdraw</button>}
      {module==="Knowledge base"&&<button onClick={()=>send(spec.path+"/"+r.id,"PUT",{category:r.category,title:r.title,body:r.body,published:!r.published})}>{r.published?"Unpublish":"Publish"}</button>}
      {module==="Announcements"&&r.status==="draft"&&<button onClick={()=>action(spec.path+"/"+r.id+"/publish?confirm=true")}>{r.publish_at?"Schedule / publish":"Publish now"}</button>}
      {module==="Announcements"&&["draft","scheduled","published"].includes(r.status)&&<button onClick={()=>action(spec.path+"/"+r.id+"/close?confirm=true")}>{r.status==="published"?"Archive":"Cancel"}</button>}
      {module==="Announcements"&&<button onClick={async()=>{try{setStats(await api(spec.path+"/"+r.id+"/statistics",{},token));}catch(e:any){setError(e.message);}}}>Delivery and read statistics</button>}
    </article>):data&&!key&&<pre>{JSON.stringify(data,null,2)}</pre>}
    {Array.isArray(data)&&data.length===0&&<p>No records found.</p>}
  </section>;
}
