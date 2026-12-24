"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import { API_BASE, api } from "@/lib/api";
import SupportInbox from "./SupportInbox";
import CommunicationAdmin from "./CommunicationAdmin";

export default function Communications({section, admin=false}:{section:string;admin?:boolean}) {
  const router=useRouter();
  const [data,setData]=useState<any>(null), [error,setError]=useState(""), [busy,setBusy]=useState(false);
  const [input,setInput]=useState(""), [cid,setCid]=useState(""), [mode,setMode]=useState("human");
  const [messages,setMessages]=useState<any[]>([]), [token,setToken]=useState("");
  const [connected,setConnected]=useState(false);
  const socket=useRef<WebSocket|null>(null);
  const legal=section==="privacy"||section==="terms";
  const tokenKey=admin?"ontime-admin-token":"ontime-customer-token";
  const endpoint=legal?"/legal":section==="tickets"?"/support/tickets":section==="faq"?"/support/knowledge-base":
    section==="history"?"/support/conversations":section==="privacy-centre"?"/privacy":
    section==="notifications"?"/notifications":admin?"/admin/support/conversations":"/support";
  async function load(t=token) {
    try { setError(""); setData(await api(endpoint,{},t)); }
    catch(e:any){setError(e.message||"Unable to load.");}
  }
  useEffect(()=>{
    const t=sessionStorage.getItem(tokenKey)||"";
    queueMicrotask(()=>setToken(t));
    if (!legal && !t && section!=="faq" && section!=="home") return;
    queueMicrotask(()=>void load(t));
    return ()=>{socket.current?.close();socket.current=null;};
    // Section changes mount a new view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[section,admin]);
  useEffect(()=>{
    if(!cid||!token)return;
    let stopped=false, timer:ReturnType<typeof setTimeout>, heartbeat:ReturnType<typeof setInterval>, attempts=0;
    async function connect(){
      try{
        const r=await api<any>(admin?"/admin/support/socket-ticket":"/support/socket-ticket",
          {method:"POST",body:JSON.stringify({conversation_id:cid})},token);
        if(stopped)return;
        const ws=new WebSocket(API_BASE.replace(/^http/,"ws")+"/support/ws"); socket.current=ws;
        ws.onopen=()=>{ws.send(JSON.stringify({ticket:r.ticket}));heartbeat=setInterval(()=>ws.send("ping"),20000);};
        ws.onmessage=e=>{try{const v=JSON.parse(e.data);if(v.messages){setMessages(v.messages);setConnected(true);attempts=0;}}catch{}};
        ws.onclose=()=>{clearInterval(heartbeat);setConnected(false);if(!stopped)timer=setTimeout(connect,Math.min(30000,1000*2**attempts++));};
      }catch{if(!stopped)timer=setTimeout(connect,Math.min(30000,1000*2**attempts++));}
    }
    void connect();return()=>{stopped=true;clearTimeout(timer);clearInterval(heartbeat);socket.current?.close();};
  },[cid,token,admin]);
  async function action(fn:()=>Promise<void>){if(busy)return;setBusy(true);setError("");try{await fn();}catch(e:any){setError(e.message||"Request failed.");}finally{setBusy(false);}}
  async function start(kind:string){
    const r=await api<any>("/support/conversations",{method:"POST",body:JSON.stringify({mode:kind})},token);
    setMode(kind);setCid(r.id);setMessages([]);
  }
  async function send(){
    const body=input.trim();if(!body||!cid)return;
    const key=crypto.randomUUID();
    const path=admin?"/admin/support/conversations/"+cid+"/messages":mode==="ai"?"/support/ai/"+cid+"/message":"/support/conversations/"+cid+"/messages";
    const r=await api<any>(path,{method:"POST",body:JSON.stringify(mode==="ai"&&!admin?{question:body,client_key:key}:{body,client_key:key})},token);
    if(r?.conversation?.mode==="human")setMode("human");
    setInput("");
  }
  if(admin) return <main>{token?<><SupportInbox token={token}/><CommunicationAdmin token={token}/></>:<Link href="/admin/login">Admin sign in</Link>}</main>;
  return <main className="panel" style={{maxWidth:950,margin:"24px auto"}}>
    <h1>{({home:"Customer support",privacy:"Privacy Policy",terms:"Terms and Conditions",ai:"ONTIME AI Assistant",
      human:"Human support",tickets:"My support tickets",ticket:"Submit a complaint",faq:"Frequently asked questions",
      history:"Conversations","privacy-centre":"Privacy centre",notifications:"Notifications"} as Record<string,string>)[section]||"Support inbox"}</h1>
    {error&&<p role="alert">{error}</p>}
    {!legal&&!token&&!["faq","home"].includes(section)&&<Link href="/login">Sign in to continue</Link>}
    {section==="home"&&<><p>Get help with your account and services.</p>{["ai","human","ticket","tickets","history","faq","privacy-centre","privacy","terms"].map(s=><p key={s}><Link href={"/support/"+s}>{s.replaceAll("-"," ")}</Link></p>)}
      {data?.contacts?.email&&<p><a href={"mailto:"+data.contacts.email}>Email support</a></p>}
      {data?.contacts?.phone&&<p><a href={"tel:"+data.contacts.phone}>Call support</a></p>}
      <p>Human availability depends on the support team.</p></>}
    {legal&&<p style={{whiteSpace:"pre-wrap"}}>{data?.[section]?.content||"This document is awaiting publication."}</p>}
    {["ai","human"].includes(section)&&!cid&&<button className="btn" disabled={busy||!token} onClick={()=>action(()=>start(section))}>Open conversation</button>}
    {cid&&<><p>{connected?"Connected":"Reconnecting…"}</p><div aria-live="polite">{messages.map(m=><p key={m.id}><strong>{m.sender}</strong> {m.body}</p>)}</div>
      {admin&&<div className="inline-actions">{["in_progress","awaiting_customer","resolved","closed"].map(status=>
        <button key={status} disabled={busy} onClick={()=>action(async()=>{
          await api("/admin/support/conversations/"+cid+"/assignment",{method:"POST",body:JSON.stringify({status})},token);
          await load();
        })}>{status.replaceAll("_"," ")}</button>)}</div>}
      <textarea value={input} maxLength={2000} onChange={e=>setInput(e.target.value)} aria-label="Message"/>
      <button className="btn" disabled={busy} onClick={()=>action(send)}>Send</button>
      {mode==="ai"&&<button onClick={()=>action(async()=>{await api("/support/conversations/"+cid+"/escalate",{method:"POST"},token);setMode("human");})}>Request human agent</button>}</>}
    {section==="ticket"&&<><textarea value={input} onChange={e=>setInput(e.target.value)} aria-label="Complaint"/>
      <button className="btn" disabled={busy||!token} onClick={()=>action(async()=>{
        await api("/support/tickets",{method:"POST",body:JSON.stringify({subject:"Customer complaint",description:input,category:"general"})},token);
        router.push("/support/tickets");
      })}>Submit ticket</button></>}
    {section==="privacy-centre"&&<><input type="password" autoComplete="current-password" value={input} onChange={e=>setInput(e.target.value)} aria-label="Confirm password"/>
      {["access","correction","deletion","marketing"].map(kind=><button key={kind} disabled={busy} onClick={()=>action(async()=>{
        await api("/privacy/requests",{method:"POST",body:JSON.stringify({kind,password:input})},token);setInput("");await load();
      })}>Request {kind}</button>)}<pre>{JSON.stringify(data?.requests||[],null,2)}</pre></>}
    {Array.isArray(data)&&data.map((r:any)=><article key={r.id} className="panel"><strong>{r.title||r.subject||r.status}</strong>
      <p>{r.body||r.description||r.reference}</p>
      {(section==="history"||admin)&&<button onClick={()=>{setCid(r.id);setMode(r.mode||"human");}}>Open</button>}</article>)}
    {Array.isArray(data)&&data.length===0&&<p>Nothing here yet.</p>}
    {error&&<button onClick={()=>load()}>Retry</button>}
  </main>;
}

export function FloatingSupport(){return <Link href="/support/home" className="btn" style={{position:"fixed",bottom:20,right:20,zIndex:15}}>Support</Link>;}
