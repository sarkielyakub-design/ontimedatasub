"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {API_BASE,api} from "@/lib/api";

export default function LiveNotifications(){
  const [count,setCount]=useState(0);
  useEffect(()=>{
    let stopped=false, socket:WebSocket|undefined, timer:ReturnType<typeof setTimeout>, beat:ReturnType<typeof setInterval>, attempt=0;
    const connect=async()=>{
      const token=sessionStorage.getItem("ontime-customer-token");
      if(!token||stopped)return;
      const retry=()=>{clearInterval(beat);if(!stopped)timer=setTimeout(connect,Math.min(30000,1000*2**attempt++));};
      try{
        const ticket=await api<any>("/support/socket-ticket",{method:"POST",body:"{}"},token);
        if(stopped)return;
        socket=new WebSocket(API_BASE.replace(/^http/,"ws")+"/support/ws");
        socket.onopen=()=>{socket?.send(JSON.stringify({ticket:ticket.ticket}));beat=setInterval(()=>socket?.send("ping"),20000);};
        socket.onmessage=e=>{try{const v=JSON.parse(e.data);if(Array.isArray(v.notifications)){
          setCount(v.notifications.filter((n:any)=>!n.read_at).length);attempt=0;
          window.dispatchEvent(new Event("ontime-notifications"));
        }}catch{}};
        socket.onclose=retry;
      }catch{retry();}
    };
    void connect();
    return()=>{stopped=true;clearTimeout(timer);clearInterval(beat);socket?.close();};
  },[]);
  return count>0?<Link href="/support/notifications" className="btn" style={{position:"fixed",bottom:70,right:20,zIndex:15}}>Notifications ({count})</Link>:null;
}
