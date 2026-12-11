// Whether an order-linked review request should still go out. A customer whose order was
// cancelled, or whose item was refunded, should not be asked to review it.
//
// Checked at send time (dispatchRequestEmail / dispatchReminderEmail) rather than by
// subscribing to refund and cancellation webhooks: those topics need a new subscription and a
// release, while this uses the read_orders scope the app already has. The webhook route is the
// long-term design (docs/JUDGEME_PRODUCT_PARITY_AND_UX_BLUEPRINT.md, C-1); this guard stays
// useful after it, for requests scheduled before a webhook was delivered.
//
// Fails open: if Shopify cannot be reached, the request is sent as it would have been before
// this guard existed. A missed review request is a smaller harm than a merchant's whole
// automated flow stopping because of a transient API error.

export type OrderReviewEligibility = "eligible" | "cancelled" | "refunded" | "unknown";

export interface OrderSnapshot {
  cancelledAt: string | null;
  displayFinancialStatus: string | null;
  refundedLineItemIds: string[];
}

/** Pure decision over an already-fetched order. `lineItemId` is a legacy numeric id or null. */
export function decideOrderReviewEligibility(order: OrderSnapshot | null, lineItemId: string | null): OrderReviewEligibility {
  if (!order) return "unknown";
  if (order.cancelledAt) return "cancelled";

  const financial = (order.displayFinancialStatus ?? "").toUpperCase();
  if (financial === "REFUNDED" || financial === "VOIDED") return "refunded";

  if (lineItemId && order.refundedLineItemIds.some((id) => legacyId(id) === legacyId(lineItemId))) {
    return "refunded";
  }

  return "eligible";
}

const ORDER_QUERY = `#graphql
  query ReviewRequestOrderState($id: ID!) {
    order(id: $id) {
      cancelledAt
      displayFinancialStatus
      refunds(first: 20) {
        refundLineItems(first: 100) {
          nodes { lineItem { id } }
        }
      }
    }
  }`;

type OrderQueryResult = {
  data?: {
    order: {
      cancelledAt: string | null;
      displayFinancialStatus: string | null;
      refunds: Array<{ refundLineItems: { nodes: Array<{ lineItem: { id: string } | null }> } }>;
    } | null;
  };
};

function legacyId(id: string): string {
  const slash = id.lastIndexOf("/");
  return slash >= 0 ? id.slice(slash + 1) : id;
}

export async function checkOrderReviewEligibility(input: {
  storeDomain: string | null;
  shopifyOrderId: string | null;
  shopifyLineItemId: string | null;
}): Promise<OrderReviewEligibility> {
  if (!input.storeDomain || !input.shopifyOrderId) return "unknown";

  try {
    // Lazy import, as shopifyFlowTrigger.server.ts does: importing this module must not
    // construct shopify.server.ts's session storage.
    const { unauthenticated } = await import("../shopify.server");
    const { admin } = await unauthenticated.admin(input.storeDomain);
    const response = await admin.graphql(ORDER_QUERY, {
      variables: { id: `gid://shopify/Order/${legacyId(input.shopifyOrderId)}` },
    });
    const body = (await response.json()) as OrderQueryResult;
    const order = body.data?.order;
    if (!order) return "unknown";

    return decideOrderReviewEligibility(
      {
        cancelledAt: order.cancelledAt,
        displayFinancialStatus: order.displayFinancialStatus,
        refundedLineItemIds: order.refunds.flatMap((refund) =>
          refund.refundLineItems.nodes.flatMap((node) => (node.lineItem ? [node.lineItem.id] : [])),
        ),
      },
      input.shopifyLineItemId,
    );
  } catch (error) {
    console.error(`[orderReviewEligibility] could not read order ${input.shopifyOrderId}:`, error);
    return "unknown";
  }
}
