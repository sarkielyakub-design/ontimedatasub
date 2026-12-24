"use client";
import {useEffect, useState} from "react";
import {api} from "@/lib/api";

export default function SupportInbox({token}:{token:string}) {
  const [rows,setRows]=useState<any[]>([]), [messages,setMessages]=useState<any[]>([]);
  const [id,setId]=useState(""), [filter,setFilter]=useState(""), [body,setBody]=useState("");
  const [internal,setInternal]=useState(false), [error,setError]=useState("");
  const [me,setMe]=useState<any>(null);
  const [agent,setAgent]=useState("");
  const [replies,setReplies]=useState<string[]>([]);
  useEffect(()=>{
    api<any>("/admin/support/replies",{},token).then(r=>setReplies(Array.isArray(r.items)?r.items.filter((x:unknown)=>typeof x==="string"):[])).catch(()=>{});
    const timer=setInterval(()=>{api("/admin/support/availability/heartbeat",{method:"POST"},token).catch(()=>{});},60000);
    return()=>clearInterval(timer);
  },[token]);
  useEffect(()=>{
    let stopped=false, timer:ReturnType<typeof setTimeout>;
    async function poll(){
      try {
        const [list,identity,history]=await Promise.all([
          api<any[]>("/admin/support/conversations",{},token),
          api<any>("/admin/support/me",{},token),
          id?api<any[]>("/admin/support/conversations/"+id+"/messages",{},token):Promise.resolve([])
        ]);
        if(!stopped){setRows(list);setMe(identity);setMessages(history);setError("");}
      } catch(e:any){if(!stopped)setError(e.message);}
      if(!stopped)timer=setTimeout(poll,3000);
    }
    void poll(); return()=>{stopped=true;clearTimeout(timer);};
  },[token,id]);
  async function assign(status:string){
    try{await api("/admin/support/conversations/"+id+"/assignment",{method:"POST",
      body:JSON.stringify({agent_id:agent||me?.id,status})},token);}catch(e:any){setError(e.message);}
  }
  async function send(){
    if(!body.trim())return;
    try{
      await api("/admin/support/conversations/"+id+"/messages",{method:"POST",
        body:JSON.stringify({body,internal,client_key:crypto.randomUUID()})},token);
      setBody("");
    }catch(e:any){setError(e.message);}
  }
  const selected=rows.find(r=>r.id===id);
  return <section className="panel">
    <h2>Support inbox</h2>{error&&<p role="alert">{error}</p>}
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:16}}>
      <aside><select value={filter} onChange={e=>setFilter(e.target.value)} aria-label="Status">
        {["","waiting","assigned","in_progress","awaiting_customer","resolved","closed"].map(s=><option key={s} value={s}>{s||"All statuses"}</option>)}
      </select>
      {rows.filter(r=>!filter||r.status===filter).map(r=><p key={r.id}><button onClick={()=>setId(r.id)}>{r.customer_id} · {r.status}</button></p>)}</aside>
      <div><h3>Conversation</h3><div aria-live="polite">{messages.map(m=><p key={m.id}><strong>{m.sender}{m.internal?" · Internal":""}</strong> {m.body}</p>)}</div>
        {id&&<>{replies.length>0&&<label>Saved reply<select value="" onChange={e=>setBody(e.target.value)}><option value="">Choose a reply</option>{replies.map((r,i)=><option key={i} value={r}>{r}</option>)}</select></label>}<textarea value={body} onChange={e=>setBody(e.target.value)} maxLength={4000}/>
          <label><input type="checkbox" checked={internal} onChange={e=>setInternal(e.target.checked)}/> Internal note</label>
          <button onClick={send} disabled={!body.trim()}>Send</button></>}</div>
      <aside><h3>Assignment</h3>{selected&&<><p>Customer {selected.customer_id}</p><p>{selected.status}</p>
        <label>Transfer to agent ID (leave blank to accept)<input value={agent} onChange={e=>setAgent(e.target.value)}/></label>
        {["assigned","in_progress","awaiting_customer","resolved","closed"].map(s=><button key={s} onClick={()=>assign(s)}>{s.replaceAll("_"," ")}</button>)}</>}</aside>
    </div>
  </section>;
}
