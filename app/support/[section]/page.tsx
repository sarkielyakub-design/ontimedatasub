import Communications from "@/components/Communications";
export default async function Page({params}:{params:Promise<{section:string}>}){
  const {section}=await params;
  return <Communications section={section}/>;
}
