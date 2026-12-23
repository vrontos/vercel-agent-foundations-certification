import Image from "next/image";
import Link from "next/link";
import { readTool, ToolStatus, type ToolPart } from "@/components/chat/tool-status";
import { Badge } from "@/components/ui/badge";
import { formatPrice } from "@/lib/format";

interface ProductSummary {
  id: string;
  name: string;
  price: number;
  currency: string;
  image: string | null;
}

interface SearchResult {
  total: number;
  products: ProductSummary[];
}

interface ProductDetails {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  category: string;
  images: string[];
  tags: string[];
  stock: { quantity: number; inStock: boolean; lowStock: boolean } | null;
}

// Keep the chat open when the shopper follows a product link.
const productHref = (id: string) =>
  `/products/${encodeURIComponent(id)}?chat=open`;

export function renderShoppingTool(part: ToolPart) {
  switch (part.type) {
    case "tool-searchProducts":
      return <ProductResults part={part} />;
    case "tool-getProductDetails":
      return <ProductDetailCard part={part} />;
    case "tool-getAllCategories":
      return (
        <SimpleStatus
          part={part}
          running="Looking up categories"
          done="Looked up categories"
        />
      );
    case "tool-returnOrder":
      return <ReturnStatus part={part} />;
    default:
      return null;
  }
}

function SimpleStatus({
  part,
  running,
  done,
}: {
  part: ToolPart;
  running: string;
  done: string;
}) {
  const result = readTool(part);
  if (result.state === "running") return <ToolStatus running label={running} />;
  if (result.state === "failed") return <ToolStatus failed label={result.error} />;
  return <ToolStatus label={done} />;
}

function ProductResults({ part }: { part: ToolPart }) {
  const result = readTool<SearchResult>(part);
  if (result.state === "running") {
    return <ToolStatus running label="Searching products" />;
  }
  if (result.state === "failed") {
    return <ToolStatus failed label={result.error} />;
  }
  const { products, total } = result.data;
  if (products.length === 0) return <ToolStatus label="No products found" />;

  return (
    <section aria-label="Product results" className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">
        {products.length < total
          ? `Showing ${products.length} of ${total} products`
          : `${total} ${total === 1 ? "product" : "products"}`}
      </p>
      <ul className="grid grid-cols-2 gap-2">
        {products.map((p) => (
          <li key={p.id}>
            <Link
              href={productHref(p.id)}
              className="block h-full overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-foreground/20 focus-visible:outline-2 focus-visible:outline-ring"
            >
              <ProductImage src={p.image} alt="" />
              <div className="p-2">
                <h3 className="text-xs font-medium">{p.name}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {formatPrice(p.price, p.currency)}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProductDetailCard({ part }: { part: ToolPart }) {
  const result = readTool<ProductDetails>(part);
  if (result.state === "running") {
    return <ToolStatus running label="Loading product" />;
  }
  if (result.state === "failed") {
    return <ToolStatus failed label={result.error} />;
  }
  const p = result.data;
  return (
    <article className="overflow-hidden rounded-lg border border-border bg-card">
      <div className={p.images.length > 1 ? "grid grid-cols-2 gap-px" : ""}>
        {(p.images.length > 0 ? p.images.slice(0, 4) : [null]).map((src, i) => (
          <ProductImage
            key={src ?? "none"}
            src={src}
            alt={i === 0 ? p.name : `${p.name}, view ${i + 1}`}
            large
          />
        ))}
      </div>
      <div className="flex flex-col gap-2 p-3">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-sm font-medium">{p.name}</h3>
          <p className="shrink-0 text-sm">{formatPrice(p.price, p.currency)}</p>
        </div>
        <StockLine stock={p.stock} />
        <p className="text-sm text-muted-foreground">{p.description}</p>
        {p.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1" aria-label="Tags">
            {p.tags.map((tag) => (
              <li key={tag}>
                <Badge variant="secondary">{tag}</Badge>
              </li>
            ))}
          </ul>
        )}
        <Link
          href={productHref(p.id)}
          className="text-sm font-medium underline underline-offset-4"
        >
          View product and add to cart
        </Link>
      </div>
    </article>
  );
}

function StockLine({ stock }: { stock: ProductDetails["stock"] }) {
  if (!stock) {
    return <p className="text-xs text-muted-foreground">Stock unknown</p>;
  }
  const text = !stock.inStock
    ? "Sold out"
    : stock.lowStock
      ? `Only ${stock.quantity} left`
      : `In stock (${stock.quantity})`;
  return <p className="text-xs font-medium">{text}</p>;
}

function ProductImage({
  src,
  alt,
  large = false,
}: {
  src: string | null;
  alt: string;
  large?: boolean;
}) {
  return (
    <div className="relative aspect-square bg-secondary">
      {src && (
        <Image
          src={src}
          alt={alt}
          fill
          sizes={large ? "420px" : "210px"}
          className="object-cover"
        />
      )}
    </div>
  );
}

function ReturnStatus({ part }: { part: ToolPart }) {
  const result = readTool<{ status: string; orderId: string }>(part);
  if (result.state === "running") {
    return <ToolStatus running label="Filing your return" />;
  }
  if (result.state === "failed") {
    return <ToolStatus failed label={result.error} />;
  }
  const { status, orderId } = result.data;
  return (
    <ToolStatus
      label={
        status === "filed"
          ? `Return filed for order ${orderId}`
          : `The return for order ${orderId} is already in progress`
      }
    />
  );
}
