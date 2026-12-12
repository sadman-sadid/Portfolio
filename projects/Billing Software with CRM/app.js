// App shell, hash router, views and event wiring.
(function () {
  const CONFIG = window.CONFIG;
  const DB = window.DB;
  const Logic = window.Logic;

  const viewEl = document.getElementById('view');
  const authEl = document.getElementById('auth');
  const shellEl = document.getElementById('shell');

  const money = function (cents) { return Logic.formatMoney(cents); };
  const esc = Logic.esc;

  function digitsOf(value) {
    return String(value || '').replace(/\D/g, '');
  }

  // A saved phone number identifies its customer even when spacing or the
  // country code differ, so compare the last seven digits.
  function customerByPhone(customers, value) {
    const typed = digitsOf(value);
    if (typed.length < 7) return null;
    return customers.find(function (customer) {
      const stored = digitsOf(customer.phone);
      return stored.length >= 7 && stored.slice(-7) === typed.slice(-7);
    }) || null;
  }

  /* ------------------------------------------------------------------ */
  /* Shared bits                                                         */
  /* ------------------------------------------------------------------ */

  let toastTimer = null;
  function toast(message, kind) {
    const el = document.getElementById('toast');
    el.textContent = message;
    el.className = 'show ' + (kind || '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = ''; }, 3200);
  }

  function pageHead(title, actions) {
    return '<div class="page-head"><h1>' + esc(title) + '</h1>' +
      (actions ? '<div class="page-actions">' + actions + '</div>' : '') +
      '</div>';
  }

  // The demo account can look but not add: creation buttons stay visible,
  // disabled, with a lock sign.
  function demoLocked() {
    return Boolean(
      state.session &&
      state.session.user &&
      CONFIG.DEMO &&
      state.session.user.email.toLowerCase() === CONFIG.DEMO.email.toLowerCase()
    );
  }

  function lockButton(html, label, cls) {
    return demoLocked()
      ? '<button type="button" class="btn ' + cls + '" disabled title="Demo account is read-only">\uD83D\uDD12 ' + label + '</button>'
      : html;
  }

  function pill(status) {
    return '<span class="pill ' + status + '">' + status + '</span>';
  }

  function emptyState(text, actionHtml) {
    return '<div class="empty"><p>' + esc(text) + '</p>' + (actionHtml || '') + '</div>';
  }

  function errorBox(error) {
    return '<div class="notice error"><strong>Something went wrong.</strong><p>' +
      esc(error && error.message ? error.message : error) + '</p></div>';
  }

  function invoiceTable(invoices) {
    return '<div class="table-wrap"><table class="table">' +
      '<thead><tr><th>Invoice</th><th>Customer</th><th>Issued</th><th>Due</th><th>Status</th><th class="num">Total</th></tr></thead>' +
      '<tbody>' + invoices.map(function (invoice) {
        return '<tr>' +
          '<td><a class="mono" href="#/invoices/' + invoice.id + '">' + esc(invoice.number) + '</a></td>' +
          '<td>' + esc(invoice.customer_name || '\u2014') + '</td>' +
          '<td class="muted">' + Logic.dateDisplay(invoice.issue_date) + '</td>' +
          '<td class="muted">' + Logic.dateDisplay(invoice.due_date) + '</td>' +
          '<td>' + pill(Logic.statusOf(invoice)) + '</td>' +
          '<td class="num">' + money(invoice.total_cents) + '</td>' +
          '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* ------------------------------------------------------------------ */
  /* Routing                                                             */
  /* ------------------------------------------------------------------ */

  function parseRoute() {
    const raw = location.hash.replace(/^#\/?/, '');
    const splitAt = raw.indexOf('?');
    const path = splitAt === -1 ? raw : raw.slice(0, splitAt);
    const query = new URLSearchParams(splitAt === -1 ? '' : raw.slice(splitAt + 1));
    const parts = path.split('/').filter(Boolean);

    if (parts[0] === 'login') return { name: 'login', query: query };
    if (parts[0] === 'products') return { name: 'products', query: query };
    if (parts[0] === 'stats') return { name: 'stats', query: query };
    if (parts[0] === 'customers') {
      return parts[1]
        ? { name: 'customer', id: parts[1], query: query }
        : { name: 'customers', query: query };
    }
    if (parts[0] === 'invoices') {
      if (parts[1] === 'new') return { name: 'invoiceEdit', query: query };
      if (parts[1] && parts[2] === 'edit') return { name: 'invoiceEdit', id: parts[1], query: query };
      if (parts[1]) return { name: 'invoice', id: parts[1], query: query };
      return { name: 'invoices', query: query };
    }
    return { name: 'dashboard', query: query };
  }

  function showAuth() {
    authEl.hidden = false;
    shellEl.hidden = true;
    document.getElementById('authEmail').focus();
  }

  function showApp() {
    authEl.hidden = true;
    shellEl.hidden = false;
    document.getElementById('whoami').textContent =
      (state.session && state.session.user && state.session.user.email) || '';
  }

  function setNav(route) {
    const section = {
      dashboard: 'dashboard',
      customers: 'customers',
      customer: 'customers',
      invoices: 'invoices',
      invoice: 'invoices',
      invoiceEdit: 'invoices',
      products: 'products',
      stats: 'stats',
    }[route.name];
    document.querySelectorAll('.rail nav a').forEach(function (link) {
      link.classList.toggle('active', link.dataset.nav === section);
    });
  }

  async function renderRoute() {
    const route = parseRoute();

    if (!state.session) {
      if (route.name !== 'login') {
        location.replace('#/login');
        return;
      }
      showAuth();
      return;
    }

    if (route.name === 'login') {
      location.replace('#/');
      return;
    }

    showApp();
    setNav(route);
    viewEl.innerHTML = '<p class="muted pad">Loading\u2026</p>';

    try {
      if (route.name === 'dashboard') await viewDashboard();
      else if (route.name === 'customers') await viewCustomers();
      else if (route.name === 'customer') await viewCustomer(route.id);
      else if (route.name === 'invoices') await viewInvoices();
      else if (route.name === 'invoice') await viewInvoice(route.id);
      else if (route.name === 'invoiceEdit') await viewInvoiceEdit(route);
      else if (route.name === 'products') await viewProducts();
      else if (route.name === 'stats') await viewStats();
    } catch (error) {
      viewEl.innerHTML = errorBox(error);
    }
  }

  // One render at a time, in order: a slow view can never overwrite a newer one.
  let renderQueue = Promise.resolve();
  function navigate() {
    renderQueue = renderQueue.then(renderRoute).catch(function (error) {
      viewEl.innerHTML = errorBox(error);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Views                                                               */
  /* ------------------------------------------------------------------ */

  async function viewDashboard() {
    const results = await Promise.all([DB.invoices.list(), DB.customers.list()]);
    const invoices = results[0];
    const customers = results[1];

    let paid = 0;
    let outstanding = 0;
    let overdueTotal = 0;
    let overdueCount = 0;

    invoices.forEach(function (invoice) {
      const status = Logic.statusOf(invoice);
      const total = Number(invoice.total_cents) || 0;
      if (status === 'paid') paid += total;
      if (status === 'sent' || status === 'overdue') outstanding += total;
      if (status === 'overdue') {
        overdueCount++;
        overdueTotal += total;
      }
    });

    viewEl.innerHTML =
      pageHead('Dashboard', lockButton(
        '<a class="btn primary" href="#/invoices/new">New invoice</a>', 'New invoice', 'primary')) +
      '<section class="stats" aria-label="Summary">' +
        '<div class="stat"><p class="label">Paid</p><p class="stat-value">' + money(paid) + '</p></div>' +
        '<div class="stat"><p class="label">Outstanding</p><p class="stat-value">' + money(outstanding) + '</p></div>' +
        '<div class="stat"><p class="label">Overdue</p><p class="stat-value' + (overdueCount ? ' warn' : '') + '">' +
          money(overdueTotal) + '</p><p class="small muted">' + overdueCount +
          ' invoice' + (overdueCount === 1 ? '' : 's') + '</p></div>' +
        '<div class="stat"><p class="label">Customers</p><p class="stat-value">' + customers.length + '</p></div>' +
      '</section>' +
      '<section class="panel">' +
        '<div class="panel-head"><h2>Recent invoices</h2><a href="#/invoices">View all</a></div>' +
        (invoices.length
          ? invoiceTable(invoices.slice(0, 5))
          : emptyState('No invoices yet.', '<a class="btn ghost" href="#/invoices/new">Create your first invoice</a>')) +
      '</section>';
  }

  async function viewCustomers() {
    const customers = await DB.customers.list();

    viewEl.innerHTML =
      pageHead('Customers', lockButton(
        '<button class="btn primary" data-action="add-customer">Add customer</button>', 'Add customer', 'primary')) +
      (customers.length
        ? '<input class="search" id="customerSearch" type="search" placeholder="Search customers" aria-label="Search customers">' +
          '<div class="table-wrap"><table class="table">' +
            '<thead><tr><th>Name</th><th>Company</th><th>Email</th><th>Phone</th><th></th></tr></thead>' +
            '<tbody>' + customers.map(function (customer) {
              const haystack = [customer.name, customer.company, customer.email, customer.phone]
                .filter(Boolean).join(' ').toLowerCase();
              return '<tr data-search="' + esc(haystack) + '">' +
                '<td><a href="#/customers/' + customer.id + '">' + esc(customer.name) + '</a></td>' +
                '<td>' + esc(customer.company || '\u2014') + '</td>' +
                '<td class="muted">' + esc(customer.email || '\u2014') + '</td>' +
                '<td class="muted">' + esc(customer.phone || '\u2014') + '</td>' +
                '<td class="row-actions">' +
                  lockButton('<button class="btn ghost small" data-action="edit-customer" data-id="' + customer.id + '">Edit</button>',
                    'Edit', 'ghost small') + ' ' +
                  lockButton('<button class="btn ghost small danger" data-action="delete-customer" data-id="' + customer.id + '">Delete</button>',
                    'Delete', 'ghost small danger') +
                '</td></tr>';
            }).join('') + '</tbody></table></div>'
        : emptyState('No customers yet.', lockButton(
            '<button class="btn ghost" data-action="add-customer">Add your first customer</button>',
            'Add your first customer', 'ghost')));

    const search = document.getElementById('customerSearch');
    if (search) {
      search.addEventListener('input', function () {
        const query = search.value.trim().toLowerCase();
        viewEl.querySelectorAll('tbody tr[data-search]').forEach(function (row) {
          row.hidden = Boolean(query) && row.dataset.search.indexOf(query) === -1;
        });
      });
    }
  }

  async function viewCustomer(id) {
    const results = await Promise.all([DB.customers.get(id), DB.invoices.list()]);
    const customer = results[0];
    if (!customer) throw new Error('That customer no longer exists.');

    const own = results[1].filter(function (invoice) { return invoice.customer_id === id; });
    const billed = own.reduce(function (sum, invoice) {
      return sum + (Number(invoice.total_cents) || 0);
    }, 0);

    viewEl.innerHTML =
      pageHead(customer.name,
        '<a class="btn ghost" href="#/customers">Back</a>' +
        lockButton('<a class="btn primary" href="#/invoices/new?customer=' + customer.id + '">New invoice</a>',
          'New invoice', 'primary')) +
      '<section class="panel">' +
        '<div class="panel-head"><h2>Details</h2>' +
          lockButton('<button class="btn ghost small" data-action="edit-customer" data-id="' + customer.id + '">Edit</button>',
            'Edit', 'ghost small') + '</div>' +
        '<dl class="details">' +
          '<div><dt>Company</dt><dd>' + esc(customer.company || '\u2014') + '</dd></div>' +
          '<div><dt>Email</dt><dd>' + esc(customer.email || '\u2014') + '</dd></div>' +
          '<div><dt>Phone</dt><dd>' + esc(customer.phone || '\u2014') + '</dd></div>' +
          '<div><dt>Address</dt><dd>' + esc(customer.address || '\u2014') + '</dd></div>' +
          '<div><dt>Billed</dt><dd class="mono">' + money(billed) + '</dd></div>' +
        '</dl>' +
      '</section>' +
      '<section class="panel">' +
        '<div class="panel-head"><h2>Invoices</h2></div>' +
        (own.length
          ? invoiceTable(own)
          : emptyState('No invoices for this customer yet.',
              lockButton('<a class="btn ghost" href="#/invoices/new?customer=' + customer.id + '">Create one</a>',
                'Create one', 'ghost'))) +
      '</section>';
  }

  async function viewInvoices() {
    const invoices = await DB.invoices.list();
    const hasInvoices = invoices.length > 0;

    viewEl.innerHTML =
      pageHead('Invoices', lockButton(
        '<a class="btn primary" href="#/invoices/new">New invoice</a>', 'New invoice', 'primary')) +
      (hasInvoices
        ? '<div class="filters">' +
            '<input class="search" id="invoiceSearch" type="search" placeholder="Search number or customer" aria-label="Search invoices">' +
            '<select id="invoiceStatus" aria-label="Filter by status">' +
              '<option value="">All statuses</option>' +
              '<option value="draft">Draft</option>' +
              '<option value="sent">Sent</option>' +
              '<option value="overdue">Overdue</option>' +
              '<option value="paid">Paid</option>' +
            '</select>' +
          '</div>' +
          '<div id="invoiceTableWrap">' + invoiceTable(invoices) + '</div>'
        : emptyState('No invoices yet.', lockButton(
            '<a class="btn ghost" href="#/invoices/new">Create your first invoice</a>',
            'Create your first invoice', 'ghost')));

    if (!hasInvoices) return;

    function applyFilters() {
      const query = document.getElementById('invoiceSearch').value.trim().toLowerCase();
      const status = document.getElementById('invoiceStatus').value;
      const filtered = invoices.filter(function (invoice) {
        const statusOk = !status || Logic.statusOf(invoice) === status;
        const haystack = (invoice.number + ' ' + (invoice.customer_name || '')).toLowerCase();
        return statusOk && (!query || haystack.indexOf(query) !== -1);
      });
      document.getElementById('invoiceTableWrap').innerHTML = filtered.length
        ? invoiceTable(filtered)
        : emptyState('No invoices match those filters.');
    }

    document.getElementById('invoiceSearch').addEventListener('input', applyFilters);
    document.getElementById('invoiceStatus').addEventListener('change', applyFilters);
  }

  async function viewProducts() {
    const products = await DB.products.list();

    viewEl.innerHTML =
      pageHead('Products', lockButton(
        '<button class="btn primary" data-action="add-product">Add product</button>', 'Add product', 'primary')) +
      (products.length
        ? '<div class="table-wrap"><table class="table">' +
            '<thead><tr><th>Product</th><th class="num">Price</th><th></th></tr></thead>' +
            '<tbody>' + products.map(function (product) {
              return '<tr>' +
                '<td>' + esc(product.name) + '</td>' +
                '<td class="num">' + money(product.unit_price_cents) + '</td>' +
                '<td class="row-actions">' +
                  lockButton('<button class="btn ghost small" data-action="edit-product" data-id="' + product.id + '">Edit</button>',
                    'Edit', 'ghost small') + ' ' +
                  lockButton('<button class="btn ghost small danger" data-action="delete-product" data-id="' + product.id + '">Delete</button>',
                    'Delete', 'ghost small danger') +
                '</td></tr>';
            }).join('') + '</tbody></table></div>'
        : emptyState('No products yet. Add the items or services you bill for.',
            lockButton('<button class="btn ghost" data-action="add-product">Add your first product</button>',
              'Add your first product', 'ghost')));
  }

  // The billable name comes from the selected option, so invoice items keep
  // the product name and price as a snapshot even if the product changes later.
  function selectedLine(row) {
    const select = row.querySelector('[data-field="product"]');
    const option = select.options[select.selectedIndex];
    const description = option && option.value ? option.value : '';
    const cents = description ? Logic.parseMoney(option.dataset.price) : NaN;
    return { description: description, unit_price_cents: cents };
  }

  async function viewStats() {
    const invoices = await DB.invoices.listWithItems();
    const today = Logic.todayISO();
    const now = new Date();

    let totalCents = 0;
    const productQty = {};
    const todayQty = {};
    const customerCents = {};

    // Six months ending this month, so the chart always has the same shape.
    const months = [];
    for (let back = 5; back >= 0; back--) {
      const date = new Date(now.getFullYear(), now.getMonth() - back, 1);
      months.push({
        key: date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0'),
        label: date.toLocaleString(undefined, { month: 'short' }),
        value: 0,
      });
    }

    invoices.forEach(function (invoice) {
      const items = invoice.invoice_items || [];
      const cents = Logic.invoiceTotalCents(items);
      totalCents += cents;

      items.forEach(function (item) {
        const name = item.description || 'Unnamed line';
        const quantity = Number(item.quantity) || 0;
        productQty[name] = (productQty[name] || 0) + quantity;
        if (invoice.issue_date === today) todayQty[name] = (todayQty[name] || 0) + quantity;
      });

      const customer = (invoice.customers && invoice.customers.name) || 'Unknown customer';
      customerCents[customer] = (customerCents[customer] || 0) + cents;

      const month = months.find(function (entry) {
        return entry.key === String(invoice.issue_date || '').slice(0, 7);
      });
      if (month) month.value += cents;
    });

    function top(map) {
      return Object.keys(map)
        .map(function (key) { return { label: key, value: map[key] }; })
        .sort(function (a, b) { return b.value - a.value; })
        .slice(0, 6);
    }

    function bars(rows, format) {
      const max = rows.reduce(function (high, row) { return Math.max(high, row.value); }, 0) || 1;
      return '<div class="bars">' + rows.map(function (row) {
        return '<div class="bar-row">' +
          '<span class="bar-label" title="' + esc(row.label) + '">' + esc(row.label) + '</span>' +
          '<span class="bar-track"><span class="bar-fill" style="width:' +
            Math.max(2, Math.round((row.value / max) * 100)) + '%"></span></span>' +
          '<span class="bar-value">' + esc(format(row.value)) + '</span>' +
          '</div>';
      }).join('') + '</div>';
    }

    function columns(rows) {
      const max = rows.reduce(function (high, row) { return Math.max(high, row.value); }, 0) || 1;
      return '<div class="chart-cols">' + rows.map(function (row) {
        return '<div class="chart-col">' +
          '<span class="chart-amount">' + (row.value ? money(row.value) : '\u00a0') + '</span>' +
          '<span class="chart-bar" style="height:' + Math.max(2, Math.round((row.value / max) * 110)) + 'px"></span>' +
          '<span class="chart-month">' + esc(row.label) + '</span>' +
          '</div>';
      }).join('') + '</div>';
    }

    const sold = function (quantity) { return Logic.formatQty(quantity) + ' sold'; };
    const products = top(productQty);
    const todays = top(todayQty);
    const customers = top(customerCents);

    viewEl.innerHTML =
      pageHead('Statistics') +
      (invoices.length
        ? '<section class="panel">' +
            '<div class="panel-head"><h2>Total sales</h2>' +
              '<span class="small muted">' + invoices.length + ' invoice' + (invoices.length === 1 ? '' : 's') + '</span>' +
            '</div>' +
            '<p class="chart-total">' + money(totalCents) + '</p>' +
            columns(months) +
          '</section>' +
          '<div class="chart-grid">' +
            '<section class="panel">' +
              '<div class="panel-head"><h2>Most sold products</h2></div>' +
              bars(products, sold) +
            '</section>' +
            '<section class="panel">' +
              '<div class="panel-head"><h2>Most sold products today</h2></div>' +
              (todays.length
                ? bars(todays, sold)
                : '<p class="small muted">Nothing sold today yet.</p>') +
            '</section>' +
          '</div>' +
          '<section class="panel">' +
            '<div class="panel-head"><h2>Top customers</h2></div>' +
            bars(customers, money) +
          '</section>'
        : emptyState('No sales yet. Statistics appear once you create invoices.',
            '<a class="btn ghost" href="#/invoices/new">Create your first invoice</a>'));
  }

  function lineRow(item, products) {
    item = item || {};
    products = products || [];
    const quantity = item.quantity == null ? 1 : item.quantity;
    const price = item.unit_price_cents == null ? '' : Logic.centsToInput(item.unit_price_cents);
    const description = item.description || '';
    const known = products.some(function (product) { return product.name === description; });

    const options =
      '<option value="" disabled' + (description ? '' : ' selected') + '>Choose a product\u2026</option>' +
      products.map(function (product) {
        const selected = product.name === description;
        // Keep the line's saved price; re-picking the product applies the current one.
        const optionPrice = selected && price !== '' ? price : Logic.centsToInput(product.unit_price_cents);
        return '<option value="' + esc(product.name) + '" data-price="' +
          esc(optionPrice) + '"' +
          (selected ? ' selected' : '') + '>' + esc(product.name) + '</option>';
      }).join('') +
      // A line saved before the product was renamed or deleted still prints.
      (description && !known
        ? '<option value="' + esc(description) + '" data-price="' + esc(price) + '" selected>' +
          esc(description) + ' (saved line)</option>'
        : '');

    const shownPrice = price === '' ? '\u2014' : money(item.unit_price_cents);

    return '<tr>' +
      '<td><select data-field="product" aria-label="Product">' + options + '</select></td>' +
      '<td class="w-qty"><input data-field="quantity" inputmode="decimal" aria-label="Quantity" value="' + esc(String(quantity)) + '"></td>' +
      '<td class="num w-price line-price">' + shownPrice + '</td>' +
      '<td class="num line-total">' + money(0) + '</td>' +
      '<td><button type="button" class="btn ghost icon" data-action="remove-line" aria-label="Remove line">\u00d7</button></td>' +
      '</tr>';
  }

  function readItemsTable() {
    return Array.prototype.map.call(document.querySelectorAll('#itemsBody tr'), function (row) {
      const line = selectedLine(row);
      return {
        description: line.description,
        quantity: Number(row.querySelector('[data-field="quantity"]').value),
        unit_price_cents: line.unit_price_cents,
      };
    });
  }

  function updateInvoiceTotals() {
    let total = 0;
    document.querySelectorAll('#itemsBody tr').forEach(function (row) {
      const quantity = Number(row.querySelector('[data-field="quantity"]').value) || 0;
      const cents = selectedLine(row).unit_price_cents;
      const line = Number.isFinite(cents) ? Math.round(quantity * cents) : 0;
      row.querySelector('.line-price').textContent = Number.isFinite(cents) ? money(cents) : '\u2014';
      row.querySelector('.line-total').textContent = money(line);
      total += line;
    });
    const target = document.getElementById('invoiceTotal');
    if (target) target.textContent = money(total);
  }

  async function viewInvoiceEdit(route) {
    // The demo account is read-only; this also stops typing the URL.
    if (demoLocked()) {
      viewEl.innerHTML = pageHead(route.id ? 'Edit invoice' : 'New invoice') +
        '<div class="notice"><p>This is the demo account, so invoices can\u2019t be changed.</p>' +
        '<a class="btn ghost" href="' + (route.id ? '#/invoices/' + route.id : '#/invoices') + '">Back</a></div>';
      return;
    }

    const results = await Promise.all([
      DB.customers.list(),
      DB.products.list(),
      route.id ? DB.invoices.get(route.id) : Promise.resolve(null),
    ]);
    const customers = results[0];
    const products = results[1];
    const invoice = results[2];

    if (route.id && !invoice) throw new Error('That invoice no longer exists.');
    if (!route.id && !products.length) {
      viewEl.innerHTML = pageHead('New invoice') +
        '<div class="notice"><p>Add a product before creating an invoice.</p>' +
        '<a class="btn primary" href="#/products">Go to products</a></div>';
      return;
    }

    state.products = products;
    const isEdit = Boolean(route.id);
    const items = invoice
      ? (invoice.invoice_items || []).slice().sort(function (a, b) { return a.position - b.position; })
      : [{}];
    const selected = (invoice && invoice.customer_id) || route.query.get('customer') || (customers[0] ? customers[0].id : 'new');
    const status = (invoice && invoice.status) || 'draft';
    const issue = (invoice && invoice.issue_date) || Logic.todayISO();

    // Prefill the name and phone when the invoice starts from a customer page.
    const linkedCustomer = route.query.get('customer')
      ? customers.find(function (customer) { return customer.id === route.query.get('customer'); })
      : null;

    const namePhoneFields =
      '<label>Customer name<input id="newCustomerName" maxlength="120" autocomplete="off" placeholder="Who is this invoice for?" value="' +
        esc(linkedCustomer ? linkedCustomer.name : '') + '"></label>' +
      '<label>Phone<input id="newCustomerPhone" maxlength="60" autocomplete="off" placeholder="Optional" value="' +
        esc(linkedCustomer && linkedCustomer.phone ? linkedCustomer.phone : '') + '"></label>';

    // Editing keeps the selectors. A new invoice only asks for a name and phone.
    const customerBlock = isEdit
      ? '<div class="grid-2">' +
          '<label>Customer<select id="invCustomer">' + customers.map(function (customer) {
            return '<option value="' + customer.id + '"' + (customer.id === selected ? ' selected' : '') + '>' +
              esc(customer.name) + (customer.company ? ' \u2014 ' + esc(customer.company) : '') +
              '</option>';
          }).join('') +
            '<option value="new"' + (selected === 'new' ? ' selected' : '') + '>New customer\u2026</option>' +
          '</select></label>' +
          '<label>Status<select id="invStatus">' + ['draft', 'sent', 'paid'].map(function (value) {
            return '<option value="' + value + '"' + (value === status ? ' selected' : '') + '>' +
              value.charAt(0).toUpperCase() + value.slice(1) + '</option>';
          }).join('') + '</select></label>' +
        '</div>' +
        '<div class="grid-2" id="newCustomerFields"' + (selected === 'new' ? '' : ' hidden') + '>' +
          namePhoneFields +
        '</div>'
      : '<div class="grid-2">' + namePhoneFields + '</div>' +
        '<p class="small muted">A saved phone number fills the name; a customer with the same name is reused.</p>';

    const cancelHref = route.id ? '#/invoices/' + invoice.id : '#/invoices';

    viewEl.innerHTML =
      pageHead(route.id ? 'Edit ' + invoice.number : 'New invoice',
        '<a class="btn ghost" href="' + cancelHref + '">Cancel</a>') +
      '<form id="invoiceForm" class="panel form" novalidate>' +
        customerBlock +
        '<div class="grid-2">' +
          '<label>Issue date<input id="invIssue" type="date" value="' + esc(issue) + '"></label>' +
        '</div>' +
        '<div class="table-wrap"><table class="table items">' +
          '<thead><tr><th>Product</th><th class="w-qty">Qty</th><th class="num w-price">Unit price</th><th class="num">Amount</th><th></th></tr></thead>' +
          '<tbody id="itemsBody">' + items.map(function (item) {
            return lineRow(item, products);
          }).join('') + '</tbody>' +
        '</table></div>' +
        '<div class="editor-foot">' +
          '<button type="button" class="btn ghost" data-action="add-line">Add line</button>' +
          '<div class="totals"><span>Total</span><strong class="total-amount" id="invoiceTotal">' + money(0) + '</strong></div>' +
        '</div>' +
        '<label>Notes<textarea id="invNotes" rows="3" maxlength="1000">' + esc((invoice && invoice.notes) || '') + '</textarea></label>' +
        '<p class="form-error" id="invoiceError" role="alert"></p>' +
        '<button class="btn primary" type="submit">Save invoice</button>' +
      '</form>';

    const itemsBody = document.getElementById('itemsBody');
    itemsBody.addEventListener('input', updateInvoiceTotals);
    // A product change swaps the price, so it needs its own redraw.
    itemsBody.addEventListener('change', updateInvoiceTotals);
    document.getElementById('invoiceForm').addEventListener('submit', function (event) {
      saveInvoice(event, route.id);
    });

    // Typing a customer's phone number fills their name, unless a name was
    // already typed. Works for "New customer…" in edit mode too.
    document.getElementById('newCustomerPhone').addEventListener('change', function (event) {
      const nameInput = document.getElementById('newCustomerName');
      if (nameInput.value.trim()) return;
      const match = customerByPhone(customers, event.target.value);
      if (match) nameInput.value = match.name;
    });

    if (isEdit) {
      const customerSelect = document.getElementById('invCustomer');
      customerSelect.addEventListener('change', function () {
        const isNew = customerSelect.value === 'new';
        document.getElementById('newCustomerFields').hidden = !isNew;
        if (isNew) document.getElementById('newCustomerName').focus();
      });
      if (selected === 'new') document.getElementById('newCustomerName').focus();
    } else {
      document.getElementById('newCustomerName').focus();
    }

    updateInvoiceTotals();
  }

  async function saveInvoice(event, id) {
    event.preventDefault();
    const errorEl = document.getElementById('invoiceError');
    const rows = readItemsTable().filter(function (item) { return item.description; });

    if (!rows.length) {
      errorEl.textContent = 'Pick a product for at least one line.';
      return;
    }
    for (const item of rows) {
      if (!(item.quantity > 0)) {
        errorEl.textContent = 'Every line needs a quantity above zero.';
        return;
      }
      if (!Number.isFinite(item.unit_price_cents) || item.unit_price_cents < 0) {
        errorEl.textContent = 'Unit prices must be zero or more.';
        return;
      }
    }

    const issueDate = document.getElementById('invIssue').value || Logic.todayISO();
    const items = rows.map(function (item, index) {
      return {
        description: item.description,
        quantity: item.quantity,
        unit_price_cents: item.unit_price_cents,
        position: index,
      };
    });

    let createdCustomer = null;
    try {
      // New invoices only ask for a name and phone. An existing customer with
      // the same name is reused so the CRM does not fill with duplicates.
      const select = document.getElementById('invCustomer');
      let customerId = select ? select.value : 'new';
      if (customerId === 'new') {
        const name = document.getElementById('newCustomerName').value.trim();
        const phone = document.getElementById('newCustomerPhone').value.trim();
        const existing = await DB.customers.list();
        // Reuse by name, or by phone when only a number was typed.
        const match =
          (name && existing.find(function (customer) {
            return customer.name.trim().toLowerCase() === name.toLowerCase();
          })) ||
          (phone && customerByPhone(existing, phone)) ||
          null;
        if (!name && !match) {
          errorEl.textContent = 'Enter a customer name.';
          return;
        }
        if (match) {
          customerId = match.id;
          // Fill a missing phone, never overwrite one that is already set.
          if (phone && !match.phone) await DB.customers.update(match.id, { phone: phone });
        } else {
          createdCustomer = await DB.customers.create({ name: name, phone: phone || null });
          customerId = createdCustomer.id;
        }
      }

      const statusSelect = document.getElementById('invStatus');
      // due_date is left out on purpose: new invoices have none, and edits
      // keep whatever the invoice already had.
      const payload = {
        customer_id: customerId,
        status: statusSelect ? statusSelect.value : 'draft',
        issue_date: issueDate,
        notes: document.getElementById('invNotes').value.trim() || null,
      };

      let invoiceId = id;
      if (id) {
        await DB.invoices.update(id, payload, items);
      } else {
        // shortcut: numbers are computed from the highest existing number in this
        // browser session. Two tabs saving at once can collide; the unique
        // constraint rejects the second one instead of duplicating it.
        const existing = await DB.invoices.list();
        payload.number = Logic.nextInvoiceNumber(existing, Number(issueDate.slice(0, 4)));
        const created = await DB.invoices.create(payload, items);
        invoiceId = created.id;
      }
      toast('Invoice saved.', 'success');
      location.hash = '#/invoices/' + invoiceId;
    } catch (error) {
      // Do not leave a half-saved customer behind if the invoice failed.
      if (createdCustomer) {
        try { await DB.customers.remove(createdCustomer.id); } catch (ignored) {}
      }
      errorEl.textContent = error.message;
    }
  }

  async function viewInvoice(id) {
    const invoice = await DB.invoices.get(id);
    if (!invoice) throw new Error('That invoice no longer exists.');

    const customer = invoice.customers || {};
    const items = (invoice.invoice_items || []).slice().sort(function (a, b) { return a.position - b.position; });
    const total = Logic.invoiceTotalCents(items);
    const status = Logic.statusOf(invoice);
    const business = CONFIG.BUSINESS || {};
    const statusAction = status === 'paid'
      ? '<button class="btn ghost" data-action="set-status" data-id="' + invoice.id + '" data-status="sent">Mark unpaid</button>'
      : '<button class="btn primary" data-action="set-status" data-id="' + invoice.id + '" data-status="paid">Mark paid</button>';

    function lines(value) {
      return esc(value || '\u2014').replace(/\n/g, '<br>');
    }

    viewEl.innerHTML =
      pageHead('Invoice ' + invoice.number,
        '<a class="btn ghost" href="#/invoices">All invoices</a>' +
        lockButton('<a class="btn ghost" href="#/invoices/' + invoice.id + '/edit">Edit</a>', 'Edit', 'ghost') +
        lockButton(statusAction, status === 'paid' ? 'Mark unpaid' : 'Mark paid',
          status === 'paid' ? 'ghost' : 'primary') +
        '<button class="btn ghost" data-action="print">Print / PDF</button>' +
        lockButton('<button class="btn ghost danger" data-action="delete-invoice" data-id="' + invoice.id + '">Delete</button>',
          'Delete', 'ghost danger')) +
      '<article class="sheet">' +
        '<header class="sheet-head">' +
          '<div class="biz">' +
            '<p class="biz-name">' + esc(business.name || 'Your business') + '</p>' +
            (business.email ? '<p class="muted">' + esc(business.email) + '</p>' : '') +
            (business.phone ? '<p class="muted">' + esc(business.phone) + '</p>' : '') +
            (business.address ? '<p class="muted">' + lines(business.address) + '</p>' : '') +
          '</div>' +
          '<div class="sheet-id">' +
            '<p class="label">Invoice</p>' +
            '<p class="invoice-number">' + esc(invoice.number) + '</p>' +
            pill(status) +
          '</div>' +
        '</header>' +
        '<div class="sheet-meta">' +
          '<div>' +
            '<p class="label">Billed to</p>' +
            '<p class="strong">' + esc(customer.name || '\u2014') + '</p>' +
            (customer.company ? '<p class="muted">' + esc(customer.company) + '</p>' : '') +
            (customer.email ? '<p class="muted">' + esc(customer.email) + '</p>' : '') +
            (customer.phone ? '<p class="muted">' + esc(customer.phone) + '</p>' : '') +
            (customer.address ? '<p class="muted">' + lines(customer.address) + '</p>' : '') +
          '</div>' +
          '<div class="dates">' +
            '<p class="label">Issued</p><p class="mono">' + Logic.dateDisplay(invoice.issue_date) + '</p>' +
            (invoice.due_date
              ? '<p class="label">Due</p><p class="mono">' + Logic.dateDisplay(invoice.due_date) + '</p>'
              : '') +
          '</div>' +
        '</div>' +
        '<table class="table sheet-items">' +
          '<thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Unit price</th><th class="num">Amount</th></tr></thead>' +
          '<tbody>' + items.map(function (item) {
            return '<tr>' +
              '<td>' + esc(item.description) + '</td>' +
              '<td class="num">' + Logic.formatQty(item.quantity) + '</td>' +
              '<td class="num">' + money(item.unit_price_cents) + '</td>' +
              '<td class="num">' + money(Logic.lineTotalCents(item)) + '</td>' +
              '</tr>';
          }).join('') + '</tbody>' +
        '</table>' +
        '<div class="sheet-total"><span>Total due</span><strong class="total-amount">' + money(total) + '</strong></div>' +
        (invoice.notes
          ? '<footer class="sheet-notes"><p class="label">Notes</p><p>' + lines(invoice.notes) + '</p></footer>'
          : '') +
      '</article>';
  }

  /* ------------------------------------------------------------------ */
  /* Actions                                                             */
  /* ------------------------------------------------------------------ */

  async function deleteCustomer(id) {
    const customer = await DB.customers.get(id);
    if (!customer) throw new Error('That customer no longer exists.');
    if (!confirm('Delete ' + customer.name + '? This cannot be undone.')) return;

    const invoices = await DB.invoices.list();
    if (invoices.some(function (invoice) { return invoice.customer_id === id; })) {
      throw new Error('This customer has invoices. Delete those first.');
    }

    await DB.customers.remove(id);
    toast('Customer deleted.', 'success');
    if (parseRoute().name === 'customer') location.hash = '#/customers';
    else navigate();
  }

  async function setInvoiceStatus(id, status) {
    await DB.invoices.setStatus(id, status);
    toast('Invoice marked ' + status + '.', 'success');
    navigate();
  }

  async function deleteInvoice(id) {
    if (!confirm('Delete this invoice? This cannot be undone.')) return;
    await DB.invoices.remove(id);
    toast('Invoice deleted.', 'success');
    location.hash = '#/invoices';
  }

  async function handleAction(event) {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;

    try {
      if (action === 'add-customer') {
        openCustomerDialog(null);
      } else if (action === 'edit-customer') {
        openCustomerDialog(await DB.customers.get(button.dataset.id));
      } else if (action === 'delete-customer') {
        await deleteCustomer(button.dataset.id);
      } else if (action === 'set-status') {
        await setInvoiceStatus(button.dataset.id, button.dataset.status);
      } else if (action === 'delete-invoice') {
        await deleteInvoice(button.dataset.id);
      } else if (action === 'add-product') {
        openProductDialog(null);
      } else if (action === 'edit-product') {
        openProductDialog(await DB.products.get(button.dataset.id));
      } else if (action === 'delete-product') {
        await deleteProduct(button.dataset.id);
      } else if (action === 'print') {
        window.print();
      } else if (action === 'add-line') {
        document.getElementById('itemsBody').insertAdjacentHTML('beforeend', lineRow({}, state.products));
        const rows = document.querySelectorAll('#itemsBody tr');
        rows[rows.length - 1].querySelector('[data-field="product"]').focus();
        updateInvoiceTotals();
      } else if (action === 'remove-line') {
        const row = button.closest('tr');
        const body = document.getElementById('itemsBody');
        if (row && body && body.children.length > 1) {
          row.remove();
          updateInvoiceTotals();
        } else {
          toast('An invoice needs at least one line.', 'error');
        }
      }
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Customer dialog                                                     */
  /* ------------------------------------------------------------------ */

  const CUSTOMER_FIELDS = {
    name: 'cName',
    phone: 'cPhone',
  };

  function openCustomerDialog(customer) {
    const dialog = document.getElementById('customerDialog');
    const form = document.getElementById('customerForm');
    form.reset();
    form.dataset.id = (customer && customer.id) || '';
    document.getElementById('customerDialogTitle').textContent = customer ? 'Edit customer' : 'Add customer';
    document.getElementById('customerError').textContent = '';

    if (customer) {
      Object.keys(CUSTOMER_FIELDS).forEach(function (key) {
        document.getElementById(CUSTOMER_FIELDS[key]).value = customer[key] || '';
      });
    }

    dialog.showModal();
    document.getElementById('cName').focus();
  }

  async function submitCustomer(event) {
    event.preventDefault();
    const form = event.target;
    const fields = {};
    Object.keys(CUSTOMER_FIELDS).forEach(function (key) {
      fields[key] = document.getElementById(CUSTOMER_FIELDS[key]).value.trim();
    });

    const errorEl = document.getElementById('customerError');
    if (!fields.name) {
      errorEl.textContent = 'A name is required.';
      return;
    }

    const id = form.dataset.id;
    try {
      if (id) await DB.customers.update(id, fields);
      else await DB.customers.create(fields);
      document.getElementById('customerDialog').close();
      toast(id ? 'Customer updated.' : 'Customer added.', 'success');
      navigate();
    } catch (error) {
      errorEl.textContent = error.message;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Product dialog                                                      */
  /* ------------------------------------------------------------------ */

  function openProductDialog(product) {
    const form = document.getElementById('productForm');
    form.reset();
    form.dataset.id = (product && product.id) || '';
    document.getElementById('productDialogTitle').textContent = product ? 'Edit product' : 'Add product';
    document.getElementById('productError').textContent = '';

    if (product) {
      document.getElementById('pName').value = product.name;
      document.getElementById('pPrice').value = Logic.centsToInput(product.unit_price_cents);
    }

    document.getElementById('productDialog').showModal();
    document.getElementById('pName').focus();
  }

  async function submitProduct(event) {
    event.preventDefault();
    const id = event.target.dataset.id;
    const name = document.getElementById('pName').value.trim();
    const cents = Logic.parseMoney(document.getElementById('pPrice').value);
    const errorEl = document.getElementById('productError');

    if (!name) {
      errorEl.textContent = 'A name is required.';
      return;
    }
    if (!Number.isFinite(cents) || cents < 0) {
      errorEl.textContent = 'Enter a price of zero or more.';
      return;
    }

    try {
      const fields = { name: name, unit_price_cents: cents };
      if (id) await DB.products.update(id, fields);
      else await DB.products.create(fields);
      document.getElementById('productDialog').close();
      toast(id ? 'Product updated.' : 'Product added.', 'success');
      navigate();
    } catch (error) {
      errorEl.textContent = error.message;
    }
  }

  async function deleteProduct(id) {
    const product = await DB.products.get(id);
    if (!product) throw new Error('That product no longer exists.');
    if (!confirm('Delete ' + product.name + '? Invoices already using it keep their lines.')) return;

    await DB.products.remove(id);
    toast('Product deleted.', 'success');
    navigate();
  }

  /* ------------------------------------------------------------------ */
  /* Auth                                                                */
  /* ------------------------------------------------------------------ */

  function setupAuth() {
    document.getElementById('authForm').addEventListener('submit', async function (event) {
      event.preventDefault();
      const errorEl = document.getElementById('authError');
      const submit = document.getElementById('authSubmit');
      const email = document.getElementById('authEmail').value.trim();
      const password = document.getElementById('authPassword').value;

      errorEl.textContent = '';
      if (!email || password.length < 6) {
        errorEl.textContent = 'Enter an email and a password of at least 6 characters.';
        return;
      }

      submit.disabled = true;
      try {
        await DB.auth.signIn(email, password);
      } catch (error) {
        errorEl.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });

    document.getElementById('signOut').addEventListener('click', async function () {
      try {
        await DB.auth.signOut();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                                */
  /* ------------------------------------------------------------------ */

  const state = { session: null };

  async function boot() {
    if (!window.DB) {
      throw new Error('Could not connect to Supabase. Check SUPABASE_URL and SUPABASE_ANON_KEY in config.js.');
    }
    setupAuth();
    if (CONFIG.DEMO && CONFIG.DEMO.email) {
      // One source for the credentials: config.js.
      const demoNote = document.getElementById('authDemo');
      demoNote.textContent = 'Demo email: ' + CONFIG.DEMO.email +
        '\nDemo password: ' + CONFIG.DEMO.password;
      demoNote.hidden = false;
    }
    document.getElementById('customerForm').addEventListener('submit', submitCustomer);
    document.getElementById('customerDialog').addEventListener('click', function (event) {
      if (event.target.closest('[data-close]')) event.currentTarget.close();
    });
    document.getElementById('productForm').addEventListener('submit', submitProduct);
    document.getElementById('productDialog').addEventListener('click', function (event) {
      if (event.target.closest('[data-close]')) event.currentTarget.close();
    });
    viewEl.addEventListener('click', handleAction);
    window.addEventListener('hashchange', navigate);

    DB.auth.onChange(function (session, event) {
      // A background token refresh must not redraw an invoice being edited.
      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') return;
      state.session = session;
      navigate();
    });

    state.session = await DB.auth.getSession();
    navigate();
  }

  boot().catch(function (error) {
    const message = String((error && error.message) || error);
    const escape = function (value) {
      return value.replace(/[&<>"]/g, function (character) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character];
      });
    };
    document.body.innerHTML =
      '<div class="fatal"><h1>Setup problem</h1><p>' + escape(message) + '</p>' +
      '<p>Check that <code>config.js</code> has your Supabase URL and anon key, then reload.</p></div>';
  });
})();
