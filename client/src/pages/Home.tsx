import { cloud } from "@/storefront/cloud";
import { useLayoutEffect, useRef } from "react";
import { products } from "@/lib/catalog";
import { mountStore } from "@/storefront/store.js";
import layout from "@/storefront/layout.html?raw";
import styles from "@/storefront/store.css?inline";

/**
 * Keep the storefront's controls and stylesheet independent of Tailwind resets.
 * React owns the host and lifecycle, the store owns its isolated DOM.
 */
export default function Home() {
  const host = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const target = host.current!;
    const root = target.shadowRoot ?? target.attachShadow({ mode: "open" });
    const sheet = document.createElement("style");
    sheet.textContent = styles;
    const shell = document.createElement("template");
    shell.innerHTML = layout;
    root.replaceChildren(sheet, shell.content.cloneNode(true));
    const unmount = mountStore(root, products, cloud);
    return () => {
      unmount();
      root.replaceChildren();
    };
  }, []);

  return <div ref={host} dir="rtl" lang="ar" className="nasj-store" />;
}
