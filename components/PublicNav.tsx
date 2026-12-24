import Brand from "./Brand";
import Link from "next/link";

export default function PublicNav() {
  return (
    <header className="topbar container">
      <Brand />
      <nav className="navlinks" aria-label="Main navigation">
        <Link href="/">Home</Link>
        <a href="/about">About</a>
        <a href="/services">Services</a>
        <a href="/contact">Contact</a><Link href="/support/home">Support</Link>
      </nav>
      <div className="inline-actions">
        <a className="btn secondary" href="/login">Log in</a>
        <a className="btn" href="/register">Get started <span>↗</span></a>
      </div>
    </header>
  );
}
