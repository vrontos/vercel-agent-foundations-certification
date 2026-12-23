import { FatalError } from "workflow";
import {
  ApiRequestError,
  createReturn,
  getOrder,
  notifyReturnInProcess,
  preauthorizeRefund,
} from "@/lib/api";
import { isPermanent } from "@/lib/tool-errors";

/**
 * Files a return in the background, independent of the chat that started it.
 *
 * Each action is its own step. A finished step is stored and never runs again,
 * so when filing fails and is retried, the customer is not notified twice and
 * the refund is not pre-authorized twice.
 */
export async function returnFlow(orderId: string, reason: string) {
  "use workflow";

  const items = await lookUpItems(orderId);
  await notifyCustomer(orderId);
  const refundId = await preauthorize(orderId);
  const returnId = await fileReturn(orderId, items, reason);

  return { orderId, refundId, returnId };
}

async function lookUpItems(orderId: string) {
  "use step";
  const order = await orFatal(() => getOrder(orderId));
  return order.items.map(({ productId, quantity }) => ({
    productId,
    quantity,
  }));
}

async function notifyCustomer(orderId: string) {
  "use step";
  await notifyReturnInProcess(orderId);
}

async function preauthorize(orderId: string) {
  "use step";
  return (await orFatal(() => preauthorizeRefund(orderId))).id;
}

async function fileReturn(
  orderId: string,
  items: { productId: string; quantity: number }[],
  reason: string,
) {
  "use step";
  return (await orFatal(() => createReturn({ orderId, items, reason }))).id;
}
// The last action is the one that matters most: try up to 6 times.
fileReturn.maxRetries = 5;

/** Stops retrying on errors that a retry cannot fix, e.g. an unknown order. */
async function orFatal<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ApiRequestError && isPermanent(err)) {
      throw new FatalError(err.message);
    }
    throw err;
  }
}
