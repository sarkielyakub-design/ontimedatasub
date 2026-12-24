import Communications from "@/components/Communications";
import { notFound } from "next/navigation";
export default async function Page({params}:{params:Promise<{section:string}>}){
  const {section}=await params;
  if(!["privacy","terms"].includes(section))notFound();
  return <Communications section={section}/>;
}
