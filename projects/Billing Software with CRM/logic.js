// Pure helpers. No DOM, no network, so selftest.html can exercise them.
(function () {
  const CURRENCY = (window.CONFIG && window.CONFIG.CURRENCY) || {
    symbol: '$',
    decimals: 2,
    locale: 'en-US',
  };
  const LOCALE = CURRENCY.locale || 'en-US';
  const DECIMALS = CURRENCY.decimals == null ? 2 : CURRENCY.decimals;

  // "1,234.56" / "$12" / 12.5 -> integer cents. Empty input means zero.
  // shortcut: strips every non-numeric character, so "12abc34" reads as 1234.
  // Tighten this if money ever arrives from somewhere other than the user's own keyboard.
  function parseMoney(value) {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? Math.round(value * 100) : NaN;
    }
    const cleaned = String(value == null ? '' : value).replace(/[^\d.-]/g, '');
    if (cleaned === '' || cleaned === '-' || cleaned === '.' || cleaned === '-.') return 0;
    const number = Number(cleaned);
    return Number.isFinite(number) ? Math.round(number * 100) : NaN;
  }

  function formatMoney(cents) {
    const value = (Number(cents) || 0) / 100;
    const body = Math.abs(value).toLocaleString(LOCALE, {
      minimumFractionDigits: DECIMALS,
      maximumFractionDigits: DECIMALS,
    });
    return (value < 0 ? '-' : '') + CURRENCY.symbol + body;
  }

  function centsToInput(cents) {
    return ((Number(cents) || 0) / 100).toFixed(DECIMALS);
  }

  function formatQty(quantity) {
    const number = Number(quantity) || 0;
    return number.toLocaleString(LOCALE, { maximumFractionDigits: 2 });
  }

  function lineTotalCents(item) {
    const quantity = Number(item && item.quantity) || 0;
    const cents = Number(item && item.unit_price_cents) || 0;
    return Math.round(quantity * cents);
  }

  function invoiceTotalCents(items) {
    return (items || []).reduce((sum, item) => sum + lineTotalCents(item), 0);
  }

  function pad2(number) {
    return String(number).padStart(2, '0');
  }

  function todayISO() {
    const date = new Date();
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  // A sent invoice past its due date is overdue. Nothing is stored for this,
  // so it can never go stale.
  function statusOf(invoice) {
    const status = (invoice && invoice.status) || 'draft';
    if (status === 'sent' && invoice.due_date && invoice.due_date < todayISO()) return 'overdue';
    return status;
  }

  function dateDisplay(iso) {
    if (!iso) return '\u2014';
    const parts = String(iso).split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return String(iso);
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    return date.toLocaleDateString(LOCALE, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function nextInvoiceNumber(invoices, year) {
    const y = year || new Date().getFullYear();
    const prefix = 'INV-' + y + '-';
    let max = 0;
    (invoices || []).forEach(function (invoice) {
      const match = new RegExp('^' + prefix + '(\\d+)$').exec((invoice && invoice.number) || '');
      if (match) max = Math.max(max, Number(match[1]));
    });
    return prefix + String(max + 1).padStart(3, '0');
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[character];
    });
  }

  window.Logic = {
    parseMoney: parseMoney,
    formatMoney: formatMoney,
    centsToInput: centsToInput,
    formatQty: formatQty,
    lineTotalCents: lineTotalCents,
    invoiceTotalCents: invoiceTotalCents,
    todayISO: todayISO,
    statusOf: statusOf,
    dateDisplay: dateDisplay,
    nextInvoiceNumber: nextInvoiceNumber,
    esc: esc,
  };
})();
