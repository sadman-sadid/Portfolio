// Thin Supabase wrapper. Every query unwraps Supabase's { data, error } shape
// and throws a plain Error so the UI has one path for failures.
(function () {
  const CONFIG = window.CONFIG || {};
  if (!window.supabase) {
    throw new Error('The Supabase SDK did not load. Check your internet connection and reload.');
  }
  if (!CONFIG.SUPABASE_URL || CONFIG.SUPABASE_URL.indexOf('your-project-ref') !== -1) {
    throw new Error('Set SUPABASE_URL and SUPABASE_ANON_KEY in config.js before using the app.');
  }

  const client = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);

  async function unwrap(query) {
    const result = await query;
    if (result.error) throw new Error(result.error.message);
    return result.data;
  }

  const auth = {
    getSession: async function () {
      const result = await client.auth.getSession();
      if (result.error) throw new Error(result.error.message);
      return result.data.session;
    },
    signIn: function (email, password) {
      return unwrap(client.auth.signInWithPassword({ email: email, password: password }));
    },
    signOut: function () {
      return unwrap(client.auth.signOut());
    },
    onChange: function (callback) {
      client.auth.onAuthStateChange(function (event, session) {
        callback(session, event);
      });
    },
  };

  const customers = {
    list: function () {
      return unwrap(client.from('customers').select('*').order('name'));
    },
    get: function (id) {
      return unwrap(client.from('customers').select('*').eq('id', id).maybeSingle());
    },
    create: function (row) {
      return unwrap(client.from('customers').insert(row).select().single());
    },
    update: function (id, row) {
      return unwrap(client.from('customers').update(row).eq('id', id).select().single());
    },
    remove: function (id) {
      return unwrap(client.from('customers').delete().eq('id', id));
    },
  };

  function insertItems(invoiceId, items) {
    const rows = (items || []).map(function (item, index) {
      return {
        invoice_id: invoiceId,
        description: item.description,
        quantity: item.quantity,
        unit_price_cents: item.unit_price_cents,
        position: index,
      };
    });
    if (!rows.length) return Promise.resolve(null);
    return unwrap(client.from('invoice_items').insert(rows));
  }

  const invoices = {
    // One query for every list, the dashboard, and customer pages; views filter in memory.
    list: function () {
      return unwrap(client.from('invoice_totals').select('*').order('created_at', { ascending: false }));
    },
    // Statistics needs each line and the customer name, not just the totals.
    // shortcut: loads every invoice in one query. Move to a SQL aggregate view
    // once an account has more than PostgREST's row cap of invoices.
    listWithItems: function () {
      return unwrap(
        client.from('invoices').select('*, customers(name), invoice_items(description, quantity, unit_price_cents)')
      );
    },
    get: function (id) {
      return unwrap(
        client
          .from('invoices')
          .select('*, customers(*), invoice_items(*)')
          .eq('id', id)
          .order('position', { foreignTable: 'invoice_items' })
          .maybeSingle()
      );
    },
    create: async function (row, items) {
      const created = await unwrap(client.from('invoices').insert(row).select().single());
      try {
        await insertItems(created.id, items);
      } catch (error) {
        // Do not leave an orphan invoice with no lines behind.
        await client.from('invoices').delete().eq('id', created.id);
        throw error;
      }
      return created;
    },
    // shortcut: saving an existing invoice replaces its line items.
    // If the insert fails after the delete, those lines are gone; upgrade to
    // per-row upserts when more than one person edits invoices.
    update: async function (id, row, items) {
      const updated = await unwrap(client.from('invoices').update(row).eq('id', id).select().single());
      await unwrap(client.from('invoice_items').delete().eq('invoice_id', id));
      await insertItems(id, items);
      return updated;
    },
    setStatus: function (id, status) {
      return unwrap(client.from('invoices').update({ status: status }).eq('id', id));
    },
    remove: function (id) {
      return unwrap(client.from('invoices').delete().eq('id', id));
    },
  };

  const products = {
    list: function () {
      return unwrap(client.from('products').select('*').order('name'));
    },
    get: function (id) {
      return unwrap(client.from('products').select('*').eq('id', id).maybeSingle());
    },
    create: function (row) {
      return unwrap(client.from('products').insert(row).select().single());
    },
    update: function (id, row) {
      return unwrap(client.from('products').update(row).eq('id', id).select().single());
    },
    remove: function (id) {
      return unwrap(client.from('products').delete().eq('id', id));
    },
  };

  window.DB = { auth: auth, customers: customers, invoices: invoices, products: products };
})();
