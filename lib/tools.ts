/**
 * Customer-safe tools: the catalog and order returns.
 *
 * Employee-only tools live in `lib/admin-tools.ts`. Every `execute` is a
 * durable workflow step ("use step"): it is retried on transient failures and
 * its result is stored, so a resumed run does not repeat it.
 *
 * Each step function must stand above its tool: the workflow compiler turns it
 * into a variable, which would still be undefined further up.
 */
import { tool } from "ai";
import { start } from "workflow/api";
import { HookConflictError } from "workflow/errors";
import { z } from "zod";
import {
  getCategories,
  getOrder,
  getProductById,
  getProducts,
  getProductStock,
} from "@/lib/api";
import { withToolErrors } from "@/lib/tool-errors";
import { returnFlow } from "@/lib/workflows/return-flow";

const PAGE_SIZE = 12;

async function searchProductsStep({
  query,
  category,
  minPriceDollars,
  maxPriceDollars,
  page,
}: {
  query?: string;
  category?: string;
  minPriceDollars?: number;
  maxPriceDollars?: number;
  page: number;
}) {
  "use step";
  return withToolErrors(async () => {
    // The API caps a page at 100, more than the whole catalog, so one call is enough.
    const offset = (page - 1) * PAGE_SIZE;
    const found = await getProducts({
      search: query || undefined,
      category: category || undefined,
      limit: 100,
    });
    // The API has no price filter. Store prices are cents.
    const all = found.filter(
      (p) =>
        (minPriceDollars === undefined || p.price >= minPriceDollars * 100) &&
        (maxPriceDollars === undefined || p.price <= maxPriceDollars * 100),
    );
    const products = all.slice(offset, offset + PAGE_SIZE);
    return {
      total: all.length,
      page,
      hasMore: all.length > offset + PAGE_SIZE,
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        price: p.price,
        currency: p.currency,
        category: p.category,
        image: p.images[0] ?? null,
      })),
    };
  });
}

export const searchProducts = tool({
  description:
    "Search the product catalog by text, category and price. Leave everything empty to browse the full catalog. Results are paged.",
  inputSchema: z.object({
    query: z
      .string()
      .trim()
      .max(100)
      .optional()
      .describe("Search text, e.g. 'hoodie'. Omit to browse."),
    category: z
      .string()
      .trim()
      .max(50)
      .optional()
      .describe("Category slug from getAllCategories."),
    minPriceDollars: z
      .number()
      .min(0)
      .optional()
      .describe("Lowest price in whole dollars, not cents."),
    maxPriceDollars: z
      .number()
      .min(0)
      .optional()
      .describe("Highest price in dollars, not cents: 20 for 'under $20'."),
    page: z.number().int().min(1).max(50).default(1),
  }),
  execute: searchProductsStep,
});

async function getAllCategoriesStep() {
  "use step";
  return withToolErrors(async () => ({ categories: await getCategories() }));
}

export const getAllCategories = tool({
  description:
    "List the store's current categories with their slug and product count.",
  inputSchema: z.object({}),
  execute: getAllCategoriesStep,
});

async function getProductDetailsStep({ productId }: { productId: string }) {
  "use step";
  return withToolErrors(async () => {
    const [product, stock] = await Promise.all([
      getProductById(productId),
      // Stock is extra information: without it, still show the product.
      getProductStock(productId).catch(() => null),
    ]);
    return {
      id: product.id,
      name: product.name,
      slug: product.slug,
      description: product.description,
      price: product.price,
      currency: product.currency,
      category: product.category,
      images: product.images,
      tags: product.tags,
      stock: stock && {
        quantity: stock.stock,
        inStock: stock.inStock,
        lowStock: stock.lowStock,
      },
    };
  });
}

export const getProductDetails = tool({
  description:
    "Get everything about one product: description, price, images, tags and live stock.",
  inputSchema: z.object({
    productId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .describe("Product ID or slug, as returned by searchProducts."),
  }),
  execute: getProductDetailsStep,
});

async function returnOrderStep({
  orderId,
  reason,
}: {
  orderId: string;
  reason: string;
}) {
  "use step";
  return withToolErrors(async () => {
    // Check first, so we never confirm a return the store would refuse.
    const order = await getOrder(orderId);
    if (order.status === "paid" || order.status === "pending") {
      return {
        error: `Order ${orderId} has not been delivered yet, so it cannot be returned.`,
      };
    }
    if (order.status === "cancelled") {
      return {
        error: `Order ${orderId} was cancelled, so there is nothing to return.`,
      };
    }

    try {
      // The token allows one running return per order. A second request, or a
      // retry of this step, finds the existing run instead of starting another.
      await start(returnFlow, [orderId, reason], {
        hook: { token: `return:${orderId}` },
      });
      return { status: "filed" as const, orderId };
    } catch (err) {
      if (!HookConflictError.is(err)) throw err;
      return { status: "already_in_progress" as const, orderId };
    }
  });
}

export const returnOrder = tool({
  description:
    "File a return for a whole order. Needs the order ID and the customer's reason. Returns as soon as the return is filed; processing continues in the background.",
  inputSchema: z.object({
    orderId: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{1,40}$/)
      .describe("The customer's order ID, e.g. 11111."),
    reason: z
      .string()
      .trim()
      .min(3)
      .max(500)
      .describe("Why the customer returns the order, in their words."),
  }),
  execute: returnOrderStep,
});

export const shoppingTools = {
  searchProducts,
  getAllCategories,
  getProductDetails,
  returnOrder,
};
