// BUG: assumes invoice, customer, name, and items[0] always exist!
export function formatInvoice(invoice) {
  const first = invoice.items[0];
  return {
    ok: true,
    label: `${invoice.customer.name.toUpperCase()} - ${first.sku}`,
    total: invoice.items.reduce((s, it) => s + it.price, 0),
  };
}
