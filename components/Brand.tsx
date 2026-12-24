import Link from "next/link";

export default function Brand({ light = false }: { light?: boolean }) { return <Link className="brand" href="/" style={light ? { color: "#fff" } : undefined}><span className="brand-mark">O</span><span>ONTIME<small>SUBDATA LTD</small></span></Link>; }
