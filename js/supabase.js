// Arianet BaaS Connection

const ARIANET_URL =
  "https://svx6pa5m6gdoied61jqs.baas.arianet.app";

const ARIANET_ANON_KEY = "eyJhbGciOiJFUzI1NiIsImtpZCI6ImtfZDAwYjljZmFiMTVjOGZmNiIsInR5cCI6IkpXVCJ9.eyJleHAiOjIxMTI2MjU0NTIsImlhdCI6MTc5NzI2NTQ1MiwiaXNzIjoiaHR0cHM6Ly9zdng2cGE1bTZnZG9pZWQ2MWpxcy5iYWFzLmFyaWFuZXQuYXBwL2F1dGgvdjEiLCJyZWYiOiJzdng2cGE1bTZnZG9pZWQ2MWpxcyIsInJvbGUiOiJhbm9uIn0.KuLd4io_sermbef57m0iAOgbYj8G7FQFFR1qXsHbBbGILbQ7t2G1cUTPtnMGeR9cwkZFHCPUqj8ZNRzqzRjRfg";

const supabaseClient = window.supabase.createClient(
  ARIANET_URL,
  ARIANET_ANON_KEY
);