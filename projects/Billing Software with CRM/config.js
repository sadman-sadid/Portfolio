// Fill these in from Supabase -> Project Settings -> API.
// Use the anon/public key. Never put the service_role key in this file;
// anyone who opens the app can read it.
window.CONFIG = {
  SUPABASE_URL: 'https://rueclcchllzkplarbaok.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_OnrUEqF74myOcVWedmvMow_UHsWgJQ-',

  // Used for every amount in the app.
  CURRENCY: { symbol: '$', decimals: 2, locale: 'en-US' },

  // Printed at the top of every invoice.
  BUSINESS: {
    name: 'Your Business',
    email: '',
    phone: '',
    address: '',
  },

  // Shown on the sign-in screen. Signed in as this account, the app is
  // read-only: creating customers, products and invoices is disabled.
  DEMO: { email: 'demo@gmail.com', password: 'demo123' },
};
