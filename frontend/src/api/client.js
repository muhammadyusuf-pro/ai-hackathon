const INSPECTOR_API_KEY = import.meta.env.VITE_INSPECTOR_API_KEY || 'mizan-committee-2026-demo';

async function request(url, options = {}) {
  const res = await fetch(url, options);
  if (!res.ok) {
    let detail = `Xatolik (${res.status})`;
    try {
      const data = await res.json();
      detail = data.detail || detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json();
}

export const api = {
  // Consumer
  getProducts: () => request('/api/consumer/products'),
  getRegionalPrices: (product, lat = null, lon = null) => {
    const q = new URLSearchParams({ product });
    if (lat != null && lon != null) {
      q.set('lat', String(lat));
      q.set('lon', String(lon));
    }
    return request(`/api/consumer/regional-prices?${q.toString()}`);
  },
  getRegionalCheapest: (region = '') =>
    request(`/api/consumer/regional-cheapest${region ? `?region=${encodeURIComponent(region)}` : ''}`),
  getNearbyStores: (
    productsParam,
    lat,
    lon,
    { radiusKm = 2.0, minRating = 0, discountsOnly = false, sort = 'total_asc' } = {}
  ) =>
    request(
      `/api/consumer/stores/nearby?products=${encodeURIComponent(productsParam)}&lat=${lat}&lon=${lon}&radius_km=${radiusKm}&min_rating=${minRating}&discounts_only=${discountsOnly}&sort=${encodeURIComponent(sort)}`
    ),
  getAllStores: () => request('/api/consumer/stores/all'),
  trackStoreView: (storeId, productCode) =>
    request(`/api/consumer/stores/${storeId}/view?product_code=${encodeURIComponent(productCode)}`, { method: 'POST' }),
  getDiscounts: () => request('/api/consumer/discounts'),
  getWallet: (userId = 1) => request(`/api/consumer/wallet?user_id=${userId}`),
  scanReceipt: (payload) =>
    request('/api/consumer/rewards/scan-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  redeemPoints: (payload) =>
    request('/api/consumer/rewards/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  submitComplaint: (formData) =>
    request('/api/consumer/complaints', {
      method: 'POST',
      body: formData,
    }),
  getUserComplaints: (userId = 1) => request(`/api/consumer/complaints?user_id=${userId}`),
  sendConsumerChat: (complaintId, messageUz, userId = 1) =>
    request(`/api/consumer/complaints/${complaintId}/messages?user_id=${userId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message_uz: messageUz }),
    }),
  cancelConsumerComplaint: (complaintId, userId = 1) =>
    request(`/api/consumer/complaints/${complaintId}/cancel?user_id=${userId}`, {
      method: 'POST',
    }),

  // Store Owner
  getStoreDashboard: (storeId = 1) => request(`/api/store/${storeId}/dashboard`),
  simulateStoreCleanDays: (storeId = 1, days = 7) =>
    request(`/api/store/${storeId}/rating/simulate-clean-days`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days }),
    }),
  getStoreComplaints: (storeId = 1) => request(`/api/store/${storeId}/complaints`),
  sendStoreChat: (storeId, complaintId, messageUz) =>
    request(`/api/store/${storeId}/complaints/${complaintId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message_uz: messageUz }),
    }),
  resolveStoreComplaint: (storeId, complaintId, formData) =>
    request(`/api/store/${storeId}/complaints/${complaintId}/resolve`, {
      method: 'POST',
      body: formData,
    }),
  simulate3dPassed: (storeId, complaintId) =>
    request(`/api/store/${storeId}/complaints/${complaintId}/simulate-3d`, { method: 'POST' }),
  getStoreExpiryItems: (storeId = 1) => request(`/api/store/${storeId}/expiry-items`),
  putExpiryItemOnDiscount: (storeId, itemId, discountPercent) =>
    request(`/api/store/${storeId}/expiry-items/${itemId}/discount`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ discount_percent: discountPercent }),
    }),
  getStoreDemandInsights: (storeId = 1) => request(`/api/store/${storeId}/demand-insights`),
  getStorePricing: (storeId = 1) => request(`/api/store/${storeId}/pricing`),
  applyStoreDiscount: (storeId, productCode, discountPercent) =>
    request(`/api/store/${storeId}/pricing/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_code: productCode, discount_percent: discountPercent }),
    }),
  applyAllStoreDiscounts: (storeId = 1) =>
    request(`/api/store/${storeId}/pricing/apply-all`, { method: 'POST' }),
  toggleStoreProductStock: (storeId, productCode, inStock) =>
    request(`/api/store/${storeId}/pricing/availability`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_code: productCode, in_stock: inStock }),
    }),

  // Inspector / Business Ombudsman (X-API-Key header required)
  getInspectorCases: () =>
    request('/api/inspector/cases', { headers: { 'X-API-Key': INSPECTOR_API_KEY } }),
  getInspectorCaseDetail: (complaintId) =>
    request(`/api/inspector/cases/${complaintId}`, { headers: { 'X-API-Key': INSPECTOR_API_KEY } }),
  submitInspectorDecision: (complaintId, decision, note = '') =>
    request(`/api/inspector/cases/${complaintId}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': INSPECTOR_API_KEY,
      },
      body: JSON.stringify({ decision, note }),
    }),
  getInspectorAnalytics: () =>
    request('/api/inspector/analytics/overview', { headers: { 'X-API-Key': INSPECTOR_API_KEY } }),
  getCommitteeNotifications: (category = 'all', unreadOnly = false) => {
    const q = new URLSearchParams();
    if (category && category !== 'all') q.set('category', category);
    if (unreadOnly) q.set('unread_only', 'true');
    const qs = q.toString();
    return request(`/api/inspector/notifications${qs ? `?${qs}` : ''}`, {
      headers: { 'X-API-Key': INSPECTOR_API_KEY },
    });
  },
  markCommitteeNotificationRead: (notifId) =>
    request(`/api/inspector/notifications/${notifId}/read`, {
      method: 'POST',
      headers: { 'X-API-Key': INSPECTOR_API_KEY },
    }),
  markAllCommitteeNotificationsRead: () =>
    request('/api/inspector/notifications/read-all', {
      method: 'POST',
      headers: { 'X-API-Key': INSPECTOR_API_KEY },
    }),
  getInspectorDiscountAudit: (windowDays = 30) =>
    request(`/api/inspector/discount-audit?window_days=${windowDays}`, {
      headers: { 'X-API-Key': INSPECTOR_API_KEY },
    }),
  downloadAnalyticsCsv: async () => {
    const res = await fetch('/api/inspector/analytics/export-csv', {
      headers: { 'X-API-Key': INSPECTOR_API_KEY },
    });
    if (!res.ok) throw new Error('CSV yuklab olishda xatolik');
    return res.text();
  },
  sendShortageAlert: (regionCode, productCode) =>
    request('/api/inspector/analytics/shortage-alert', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': INSPECTOR_API_KEY,
      },
      body: JSON.stringify({ region_code: regionCode, product_code: productCode }),
    }),

  // Mock Government Integrations
  verifySoliqReceipt: (qrCode, storeId = null) =>
    request('/api/integrations/soliq/verify-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qr_code: qrCode, store_id: storeId }),
    }),
  verifyProductMarking: (markingCode) =>
    request('/api/integrations/marking/verify-product', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ marking_code: markingCode }),
    }),

  // Official SIAT ML Price & Inflation Forecasting (Phase 8)
  getForecastStatus: () => request('/api/v1/forecast/status'),
  postForecast: (payload) =>
    request('/api/v1/forecast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getForecastTrajectory: (product, region, marketType = 'markets_and_stores') =>
    request(
      `/api/v1/forecast/trajectory?product=${encodeURIComponent(product)}&region=${encodeURIComponent(region)}&market_type=${encodeURIComponent(marketType)}`
    ),
  getCommitteeInflationOutlook: (horizon = 1) =>
    request(`/api/v1/forecast/committee-outlook?horizon=${horizon}`),

  // Hidden Judge ML Lab (interactive custom-input verification for all 4 ML models)
  getMlLabMetadata: () => request('/api/ml-lab/metadata'),
  getMlLabSeriesDefaults: (product, region, marketType = 'markets') =>
    request(
      `/api/ml-lab/series-defaults?product=${encodeURIComponent(product)}&region=${encodeURIComponent(region)}&market_type=${encodeURIComponent(marketType)}`
    ),
  runIsolationForestLab: (payload) =>
    request('/api/ml-lab/isolation-forest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  runDbscanLab: (payload) =>
    request('/api/ml-lab/dbscan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  runLassoPriceLab: (payload) =>
    request('/api/ml-lab/lasso-price', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  runLassoInflationLab: (payload) =>
    request('/api/ml-lab/lasso-inflation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  runFakeDiscountLab: (payload) =>
    request('/api/ml-lab/fake-discount', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Demo reset
  resetDemo: () => request('/api/demo/reset', { method: 'POST' }),
};
