import React, { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { trpc } from "@/lib/trpc";
import SampleRequest from "@/pages/SampleRequest";
import { catalogSamples } from "@shared/sampleRequest";

afterEach(() => vi.unstubAllGlobals());
function render(search = "") {
  vi.stubGlobal("window", { location: { search } });
  vi.stubGlobal("React", React);
  const queryClient = new QueryClient();
  const client = trpc.createClient({ links: [] });
  return renderToStaticMarkup(
    h(
      QueryClientProvider,
      { client: queryClient },
      h(trpc.Provider, { client, queryClient }, h(SampleRequest))
    )
  );
}
it("renders the Arabic sample form with the original logo and a multi-file input", () => {
  const html = render();
  expect(html).toContain('dir="rtl"');
  expect(html).toContain("/brand/nasj.png");
  expect(html).toContain('type="file" multiple');
  expect(html.match(/class="sample-v2-step"/g)).toHaveLength(6);
  expect(html).not.toContain("sample-v2-product selected");
});
it.each(catalogSamples)(
  "selects product $productId from the catalog and offers the correct sizes",
  item => {
    const html = render("?product=" + item.productId);
    expect(html).toContain(
      'class="sample-v2-product selected" aria-pressed="true"'
    );
    expect(html).toContain(item.image);
    expect(html).toContain(item.ar);
    expect(html).toContain(
      [45, 46].includes(item.productId) ? ">2–3<" : ">XS<"
    );
  }
);
it("does not treat an unknown product as a selection", () => {
  expect(render("?product=999")).not.toContain("sample-v2-product selected");
});
