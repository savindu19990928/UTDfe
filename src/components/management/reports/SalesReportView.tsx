import { useState, useMemo } from 'react';
import {
  ShoppingCart,
  Banknote,
  CreditCard,
  Landmark,
  RotateCcw,
  Percent,
  Package,
  Users,
  Search,
  ChevronDown,
  ChevronUp,
  Layers,
  Receipt
} from 'lucide-react';
import {
  SalesReportData,
  SaleBillReportItem,
  SalesPaymentMethodItem,
  SalesProductSummaryItem,
  SalesByUserItem,
  SaleRefundReportItem
} from '../../../types/reports';
import { formatPrice, formatQuantity } from '../../../utils/format';

interface SalesReportViewProps {
  data: SalesReportData;
  startDate?: string;
  endDate?: string;
}

function parseAmount(val: any): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val == null || val === '') return 0;
  const num = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(num) ? num : 0;
}

function normalizePaymentMethod(method?: string): string {
  const m = String(method || '').toLowerCase().trim();
  if (m === 'transfer' || m === 'bank_transfer' || m === 'bank transfer') {
    return 'bank_transfer';
  }
  if (m === 'card') return 'card';
  return 'cash';
}

function getPaymentBadge(method?: string, display?: string) {
  const norm = normalizePaymentMethod(method || display);
  if (norm === 'card') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800">
        {display || 'Card'}
      </span>
    );
  }
  if (norm === 'bank_transfer') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800">
        {display || 'Bank Transfer'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
      {display || 'Cash'}
    </span>
  );
}

export function SalesReportView({
  data,
  startDate,
  endDate
}: SalesReportViewProps) {
  const [productSearch, setProductSearch] = useState('');
  const [billSearch, setBillSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [userFilter, setUserFilter] = useState<string>('all');
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  const bills: SaleBillReportItem[] = useMemo(() => {
    if (Array.isArray(data?.sales)) return data.sales;
    if (Array.isArray(data?.bills)) return data.bills;
    return [];
  }, [data]);

  const productsSummary: SalesProductSummaryItem[] = useMemo(() => {
    return Array.isArray(data?.products_summary) ? data.products_summary : [];
  }, [data]);

  const salesByUser: SalesByUserItem[] = useMemo(() => {
    return Array.isArray(data?.sales_by_user) ? data.sales_by_user : [];
  }, [data]);

  const refunds: SaleRefundReportItem[] = useMemo(() => {
    return Array.isArray(data?.refunds) ? data.refunds : [];
  }, [data]);

  const billsCount = data?.bills_count ?? data?.sales_count ?? bills.length;
  const grossSalesNum = parseAmount(data?.gross_sales);
  const totalDiscountNum = parseAmount(data?.total_discount);
  const totalSalesNum = parseAmount(data?.total_sales ?? data?.total_sale_income);
  const totalRefundsNum = parseAmount(data?.total_refunds);
  const refundsCount = data?.refunds_count ?? refunds.length;
  const netSalesNum =
    data?.net_sales != null
      ? parseAmount(data.net_sales)
      : totalSalesNum - totalRefundsNum;
  const averageBillNum =
    data?.average_bill_amount != null
      ? parseAmount(data.average_bill_amount)
      : billsCount > 0
      ? totalSalesNum / billsCount
      : 0;
  const totalQtySoldNum = parseAmount(data?.total_quantity_sold);
  const totalReturnedQtyNum = parseAmount(data?.total_returned_quantity);

  const cashPm: SalesPaymentMethodItem = data?.payment_methods?.cash ?? {
    name: 'Cash',
    count: bills.filter((b) => normalizePaymentMethod(b.payment_method) === 'cash').length,
    total_amount: parseAmount(data?.total_cash)
  };
  const cardPm: SalesPaymentMethodItem = data?.payment_methods?.card ?? {
    name: 'Card',
    count: bills.filter((b) => normalizePaymentMethod(b.payment_method) === 'card').length,
    total_amount: parseAmount(data?.total_card)
  };
  const bankPm: SalesPaymentMethodItem = data?.payment_methods?.bank_transfer ?? {
    name: 'Bank Transfer',
    count: bills.filter(
      (b) => normalizePaymentMethod(b.payment_method) === 'bank_transfer'
    ).length,
    total_amount: parseAmount(data?.total_bank_transfer)
  };

  const cashTotal = parseAmount(cashPm.total_amount ?? data?.total_cash);
  const cardTotal = parseAmount(cardPm.total_amount ?? data?.total_card);
  const bankTotal = parseAmount(bankPm.total_amount ?? data?.total_bank_transfer);

  const shareOf = (amt: number) =>
    totalSalesNum > 0 ? Math.round((amt / totalSalesNum) * 100) : 0;

  const userOptions = useMemo(() => {
    const set = new Set<string>();
    salesByUser.forEach((u) => {
      if (u.created_by) set.add(u.created_by);
    });
    bills.forEach((b) => {
      if (b.created_by) set.add(b.created_by);
    });
    return Array.from(set);
  }, [salesByUser, bills]);

  const filteredProducts = useMemo(() => {
    if (!productSearch.trim()) return productsSummary;
    const q = productSearch.toLowerCase().trim();
    return productsSummary.filter(
      (p) =>
        (p.product_name || '').toLowerCase().includes(q) ||
        (p.item_number || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
    );
  }, [productsSummary, productSearch]);

  const filteredProductsTotals = useMemo(() => {
    return filteredProducts.reduce(
      (acc, p) => ({
        qty: acc.qty + parseAmount(p.quantity_sold),
        returned: acc.returned + parseAmount(p.returned_quantity),
        total: acc.total + parseAmount(p.total_amount)
      }),
      { qty: 0, returned: 0, total: 0 }
    );
  }, [filteredProducts]);

  const filteredBills = useMemo(() => {
    return bills.filter((b) => {
      if (paymentFilter !== 'all') {
        const norm = normalizePaymentMethod(
          b.payment_method || b.payment_method_display
        );
        if (norm !== paymentFilter) return false;
      }
      if (userFilter !== 'all' && b.created_by !== userFilter) {
        return false;
      }
      if (billSearch.trim()) {
        const q = billSearch.toLowerCase().trim();
        const billMatch =
          (b.bill_number || '').toLowerCase().includes(q) ||
          (b.customer_name || '').toLowerCase().includes(q) ||
          (b.created_by || '').toLowerCase().includes(q) ||
          (b.date || '').toLowerCase().includes(q);
        const itemMatch = (b.items || []).some(
          (it) =>
            (it.product_name || '').toLowerCase().includes(q) ||
            (it.item_number || '').toLowerCase().includes(q)
        );
        if (!billMatch && !itemMatch) return false;
      }
      return true;
    });
  }, [bills, paymentFilter, userFilter, billSearch]);

  const filteredBillsTotals = useMemo(() => {
    return filteredBills.reduce(
      (acc, b) => ({
        gross: acc.gross + parseAmount(b.total_amount),
        discount: acc.discount + parseAmount(b.discount),
        final: acc.final + parseAmount(b.final_amount)
      }),
      { gross: 0, discount: 0, final: 0 }
    );
  }, [filteredBills]);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllBills = () => {
    if (
      filteredBills.length > 0 &&
      expandedIds.size === filteredBills.length
    ) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(filteredBills.map((b) => b.id)));
    }
  };

  const dateRangeLabel =
    startDate || endDate || data?.start_date || data?.end_date
      ? `${startDate || data?.start_date || 'Start'} → ${endDate || data?.end_date || 'Today'}`
      : 'Selected date range';

  return (
    <div className="space-y-6">
      {/* Row 1: Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Net Sales (Hero) */}
        <div className="bg-[#1a1a2e] rounded-xl p-5 border border-slate-700 text-white shadow-md">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#f5a623] uppercase tracking-wider">
              Net Sales
            </span>
            <div className="p-2 bg-[#f5a623]/20 text-[#f5a623] rounded-lg">
              <Banknote className="w-5 h-5" />
            </div>
          </div>
          <div
            className={`text-2xl font-black ${
              netSalesNum >= 0 ? 'text-white' : 'text-rose-400'
            }`}
          >
            {formatPrice(netSalesNum)}
          </div>
          <p className="text-xs text-slate-300 mt-1">
            Sales only (excludes rentals) · {dateRangeLabel}
          </p>
        </div>

        {/* Total Sales */}
        <div className="bg-white rounded-xl p-5 border border-emerald-200 shadow-sm bg-gradient-to-br from-white to-emerald-50/40">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
              Total Sales
            </span>
            <div className="p-2 bg-emerald-100 text-emerald-700 rounded-lg">
              <ShoppingCart className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl font-black text-emerald-700">
            {formatPrice(totalSalesNum)}
          </div>
          <p className="text-xs text-emerald-600/80 mt-1">
            {billsCount} bill{billsCount !== 1 ? 's' : ''} · Gross{' '}
            {formatPrice(grossSalesNum)}
          </p>
        </div>

        {/* Total Discount */}
        <div className="bg-white rounded-xl p-5 border border-blue-200 shadow-sm bg-gradient-to-br from-white to-blue-50/30">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-blue-700 uppercase tracking-wider">
              Total Discount
            </span>
            <div className="p-2 bg-blue-100 text-blue-700 rounded-lg">
              <Percent className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl font-black text-blue-800">
            {formatPrice(totalDiscountNum)}
          </div>
          <p className="text-xs text-blue-600/80 mt-1">
            Avg Bill: {formatPrice(averageBillNum)}
          </p>
        </div>

        {/* Sale Refunds */}
        <div className="bg-white rounded-xl p-5 border border-amber-200 shadow-sm bg-gradient-to-br from-white to-amber-50/30">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-amber-700 uppercase tracking-wider">
              Sale Refunds
            </span>
            <div className="p-2 bg-amber-100 text-amber-700 rounded-lg">
              <RotateCcw className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl font-black text-amber-700">
            {formatPrice(totalRefundsNum)}
          </div>
          <p className="text-xs text-amber-600/80 mt-1">
            {refundsCount} refund{refundsCount !== 1 ? 's' : ''} ·{' '}
            {formatQuantity(totalQtySoldNum)} sold /{' '}
            {formatQuantity(totalReturnedQtyNum)} returned
          </p>
        </div>
      </div>

      {/* Row 2: Payment Methods Breakdown */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-[#f5a623]" />
          Payment Methods Breakdown
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl p-5 border border-emerald-200 shadow-sm bg-gradient-to-br from-white to-emerald-50/30">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                <Banknote className="w-4 h-4 text-emerald-600" />
                Cash
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                {shareOf(cashTotal)}%
              </span>
            </div>
            <div className="text-2xl font-black text-emerald-700">
              {formatPrice(cashTotal)}
            </div>
            <p className="text-xs text-emerald-600/80 mt-1">
              {cashPm.count ?? 0} sale bill{cashPm.count !== 1 ? 's' : ''}
            </p>
          </div>

          <div className="bg-white rounded-xl p-5 border border-blue-200 shadow-sm bg-gradient-to-br from-white to-blue-50/30">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-blue-800 uppercase tracking-wider flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-blue-600" />
                Card
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                {shareOf(cardTotal)}%
              </span>
            </div>
            <div className="text-2xl font-black text-blue-700">
              {formatPrice(cardTotal)}
            </div>
            <p className="text-xs text-blue-600/80 mt-1">
              {cardPm.count ?? 0} sale bill{cardPm.count !== 1 ? 's' : ''}
            </p>
          </div>

          <div className="bg-white rounded-xl p-5 border border-indigo-200 shadow-sm bg-gradient-to-br from-white to-indigo-50/30">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-indigo-800 uppercase tracking-wider flex items-center gap-1.5">
                <Landmark className="w-4 h-4 text-indigo-600" />
                Bank Transfer
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                {shareOf(bankTotal)}%
              </span>
            </div>
            <div className="text-2xl font-black text-indigo-700">
              {formatPrice(bankTotal)}
            </div>
            <p className="text-xs text-indigo-600/80 mt-1">
              {bankPm.count ?? 0} sale bill{bankPm.count !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Row 3: Product Sales Summary */}
      {productsSummary.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-gray-50 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <Package className="w-4 h-4 text-[#f5a623]" />
              Product Sales Summary ({filteredProducts.length})
            </h3>
            <div className="relative no-print">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search product, item no, category..."
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#f5a623] outline-none w-64"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/60 text-[11px] font-bold text-gray-500 uppercase tracking-wider border-b border-gray-200">
                  <th className="py-2.5 px-4 w-10 text-center">#</th>
                  <th className="py-2.5 px-4">Item No</th>
                  <th className="py-2.5 px-4">Product</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Unit Price</th>
                  <th className="py-2.5 px-4 text-right">Qty Sold</th>
                  <th className="py-2.5 px-4 text-right">Returned</th>
                  <th className="py-2.5 px-4 text-right">Total Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-8 text-center text-xs text-gray-400"
                    >
                      No products match your search.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p, idx) => (
                    <tr
                      key={`${p.product_id}-${idx}`}
                      className={`${
                        idx % 2 === 1 ? 'bg-gray-50/40' : 'bg-white'
                      } hover:bg-orange-50/30 transition-colors`}
                    >
                      <td className="py-2.5 px-4 text-center text-xs text-gray-400 font-mono">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-gray-600 whitespace-nowrap">
                        {p.item_number || '-'}
                      </td>
                      <td className="py-2.5 px-4 font-bold text-slate-800">
                        {p.product_name}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-gray-600">
                        {p.category || '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-medium text-slate-700 tabular-nums whitespace-nowrap">
                        {formatPrice(parseAmount(p.unit_price))}
                      </td>
                      <td className="py-2.5 px-4 text-right font-medium text-slate-800 tabular-nums whitespace-nowrap">
                        {formatQuantity(parseAmount(p.quantity_sold))}{' '}
                        {p.unit ? (
                          <span className="text-xs text-gray-400">
                            {p.unit}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-4 text-right text-amber-700 tabular-nums whitespace-nowrap">
                        {parseAmount(p.returned_quantity) > 0
                          ? formatQuantity(parseAmount(p.returned_quantity))
                          : '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-black text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatPrice(parseAmount(p.total_amount))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredProducts.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 font-bold text-slate-800 border-t-2 border-gray-200 text-xs">
                    <td
                      colSpan={5}
                      className="py-3 px-4 text-right uppercase tracking-wider text-slate-600"
                    >
                      Total ({filteredProducts.length} products):
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      {formatQuantity(filteredProductsTotals.qty)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-amber-700">
                      {formatQuantity(filteredProductsTotals.returned)}
                    </td>
                    <td className="py-3 px-4 text-right font-black tabular-nums text-emerald-700">
                      {formatPrice(filteredProductsTotals.total)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* Row 4: Sales by Staff User */}
      {salesByUser.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <Users className="w-4 h-4 text-[#f5a623]" />
              Sales by Staff User
            </h3>
            <span className="text-xs text-gray-500 font-medium">
              {salesByUser.length} staff user{salesByUser.length !== 1 ? 's' : ''}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/60 text-[11px] font-bold text-gray-500 uppercase tracking-wider border-b border-gray-200">
                  <th className="py-2.5 px-4 w-10 text-center">#</th>
                  <th className="py-2.5 px-4">Staff User</th>
                  <th className="py-2.5 px-4 text-center">Bills Count</th>
                  <th className="py-2.5 px-4 text-right">Total Sales</th>
                  <th className="py-2.5 px-4 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {salesByUser.map((u, idx) => {
                  const amt = parseAmount(u.total_amount);
                  return (
                    <tr
                      key={`${u.created_by}-${idx}`}
                      className={`${
                        idx % 2 === 1 ? 'bg-gray-50/40' : 'bg-white'
                      } hover:bg-orange-50/30 transition-colors`}
                    >
                      <td className="py-2.5 px-4 text-center text-xs text-gray-400 font-mono">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4 font-bold text-slate-800">
                        {u.created_by || 'Unknown'}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                          {u.count}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-emerald-700 tabular-nums">
                        {formatPrice(amt)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs font-semibold text-gray-500 tabular-nums">
                        {shareOf(amt)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Row 5: Detailed Sale Bills */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 bg-gray-50 border-b border-gray-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#f5a623]" />
              Detailed Sale Bills ({filteredBills.length})
            </h3>
            <p className="text-xs text-gray-500">
              Non-cancelled sale bills only (excludes rental bills)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 no-print">
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-[#f5a623] outline-none font-medium text-gray-700"
            >
              <option value="all">All Payment Methods</option>
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>

            {userOptions.length > 1 && (
              <select
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-[#f5a623] outline-none font-medium text-gray-700"
              >
                <option value="all">All Staff Users</option>
                {userOptions.map((u) => (
                  <option key={u} value={u}>
                    Staff: {u}
                  </option>
                ))}
              </select>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search bill #, customer, item..."
                value={billSearch}
                onChange={(e) => setBillSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#f5a623] outline-none w-56"
              />
            </div>

            {filteredBills.length > 0 && (
              <button
                type="button"
                onClick={toggleAllBills}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
              >
                <Layers className="w-3.5 h-3.5 text-slate-500" />
                {expandedIds.size === filteredBills.length
                  ? 'Collapse All'
                  : 'Expand All Items'}
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/70 text-[11px] font-bold text-gray-500 uppercase tracking-wider border-b border-gray-200">
                <th className="py-3 px-3 w-10 text-center">#</th>
                <th className="py-3 px-3">Bill No</th>
                <th className="py-3 px-3">Date & Time</th>
                <th className="py-3 px-3">Customer</th>
                <th className="py-3 px-3">Payment</th>
                <th className="py-3 px-3">Staff</th>
                <th className="py-3 px-3 text-center">Items</th>
                <th className="py-3 px-3 text-right">Gross</th>
                <th className="py-3 px-3 text-right">Discount</th>
                <th className="py-3 px-3 text-right">Final Amount</th>
                <th className="py-3 px-3 w-10 text-center no-print"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredBills.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="py-12 text-center text-xs text-gray-400"
                  >
                    No sale bills found for the selected criteria.
                  </td>
                </tr>
              ) : (
                filteredBills.map((b, idx) => {
                  const isExpanded = expandedIds.has(b.id);
                  const lineItems = Array.isArray(b.items) ? b.items : [];
                  return (
                    <SaleBillRow
                      key={b.id || idx}
                      index={idx + 1}
                      bill={b}
                      lineItems={lineItems}
                      isExpanded={isExpanded}
                      onToggle={() => toggleExpand(b.id)}
                    />
                  );
                })
              )}
            </tbody>
            {filteredBills.length > 0 && (
              <tfoot>
                <tr className="bg-slate-50 font-bold text-slate-800 border-t-2 border-gray-200 text-xs">
                  <td
                    colSpan={7}
                    className="py-3 px-3 text-right uppercase tracking-wider text-slate-600"
                  >
                    Totals ({filteredBills.length} bill
                    {filteredBills.length !== 1 ? 's' : ''}):
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatPrice(filteredBillsTotals.gross)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums text-blue-700">
                    {formatPrice(filteredBillsTotals.discount)}
                  </td>
                  <td className="py-3 px-3 text-right font-black tabular-nums text-emerald-700">
                    {formatPrice(filteredBillsTotals.final)}
                  </td>
                  <td className="no-print"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Row 6: Sale Refunds */}
      {refunds.length > 0 && (
        <div className="bg-white rounded-xl border border-amber-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between">
            <h3 className="font-bold text-amber-900 text-sm flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-amber-600" />
              Sale Refunds ({refunds.length})
            </h3>
            <span className="text-xs font-bold text-amber-800">
              Total: {formatPrice(totalRefundsNum)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/60 text-[11px] font-bold text-gray-500 uppercase tracking-wider border-b border-gray-200">
                  <th className="py-2.5 px-4 w-10 text-center">#</th>
                  <th className="py-2.5 px-4">Bill No</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Date & Time</th>
                  <th className="py-2.5 px-4">Recorded By</th>
                  <th className="py-2.5 px-4">Reference / Notes</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {refunds.map((r, idx) => (
                  <tr
                    key={r.id || idx}
                    className={`${
                      idx % 2 === 1 ? 'bg-gray-50/40' : 'bg-white'
                    } hover:bg-amber-50/30 transition-colors`}
                  >
                    <td className="py-2.5 px-4 text-center text-xs text-gray-400 font-mono">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs font-bold text-slate-800 whitespace-nowrap">
                      {r.bill_number || '-'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {r.customer_name || 'Walk-in Customer'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-gray-600 whitespace-nowrap">
                      {r.created_at || '-'}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                        {r.created_by || 'System'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-gray-600">
                      {[r.reference, r.notes].filter(Boolean).join(' · ') || '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold text-rose-700 tabular-nums whitespace-nowrap">
                      {formatPrice(parseAmount(r.amount))}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-amber-50/50 font-bold text-amber-900 border-t-2 border-amber-200 text-xs">
                  <td
                    colSpan={6}
                    className="py-3 px-4 text-right uppercase tracking-wider"
                  >
                    Total Sale Refunds:
                  </td>
                  <td className="py-3 px-4 text-right font-black tabular-nums text-rose-700">
                    {formatPrice(totalRefundsNum)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function SaleBillRow({
  index,
  bill,
  lineItems,
  isExpanded,
  onToggle
}: {
  index: number;
  bill: SaleBillReportItem;
  lineItems: NonNullable<SaleBillReportItem['items']>;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const gross = parseAmount(bill.total_amount);
  const discount = parseAmount(bill.discount);
  const finalAmt = parseAmount(bill.final_amount);
  const itemsCount = bill.items_count ?? lineItems.length;
  const dateTimeStr =
    bill.created_at ||
    [bill.date, bill.time].filter(Boolean).join(' ') ||
    '-';

  return (
    <>
      <tr
        onClick={onToggle}
        className={`cursor-pointer transition-colors ${
          isExpanded
            ? 'bg-orange-50/60'
            : index % 2 === 1
            ? 'bg-gray-50/30'
            : 'bg-white'
        } hover:bg-orange-50/40`}
      >
        <td className="py-3 px-3 text-center text-xs text-gray-400 font-mono">
          {index}
        </td>
        <td className="py-3 px-3 whitespace-nowrap">
          <span className="font-mono font-bold text-xs bg-slate-100 text-slate-800 px-2 py-1 rounded border border-slate-200">
            {bill.bill_number}
          </span>
        </td>
        <td className="py-3 px-3 text-xs text-gray-600 whitespace-nowrap">
          {dateTimeStr}
        </td>
        <td className="py-3 px-3 font-medium text-slate-800">
          {bill.customer_name || 'Walk-in Customer'}
        </td>
        <td className="py-3 px-3 whitespace-nowrap">
          {getPaymentBadge(bill.payment_method, bill.payment_method_display)}
        </td>
        <td className="py-3 px-3 text-xs text-gray-700 whitespace-nowrap">
          {bill.created_by || '-'}
        </td>
        <td className="py-3 px-3 text-center">
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
            {itemsCount}
          </span>
        </td>
        <td className="py-3 px-3 text-right tabular-nums text-gray-700 whitespace-nowrap">
          {formatPrice(gross)}
        </td>
        <td className="py-3 px-3 text-right tabular-nums text-blue-700 whitespace-nowrap">
          {discount > 0 ? `-${formatPrice(discount)}` : '-'}
        </td>
        <td className="py-3 px-3 text-right font-black tabular-nums text-emerald-700 whitespace-nowrap">
          {formatPrice(finalAmt)}
        </td>
        <td className="py-3 px-3 text-center text-gray-400 no-print">
          {isExpanded ? (
            <ChevronUp className="w-4 h-4 inline" />
          ) : (
            <ChevronDown className="w-4 h-4 inline" />
          )}
        </td>
      </tr>

      {isExpanded && (
        <tr className="bg-orange-50/25">
          <td colSpan={11} className="px-6 py-3">
            {lineItems.length === 0 ? (
              <p className="text-xs text-gray-400 italic">
                No line item details available.
              </p>
            ) : (
              <div className="rounded-lg border border-orange-200/70 overflow-hidden bg-white">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50 text-[10px] font-bold text-gray-500 uppercase tracking-wider border-b border-gray-200">
                      <th className="py-2 px-3">Item No</th>
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Returned</th>
                      <th className="py-2 px-3 text-right">Unit Price</th>
                      <th className="py-2 px-3 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {lineItems.map((it, i) => (
                      <tr key={`${it.product_id}-${i}`}>
                        <td className="py-2 px-3 font-mono text-gray-500">
                          {it.item_number || '-'}
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-800">
                          {it.product_name}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {formatQuantity(parseAmount(it.quantity))}{' '}
                          {it.unit || ''}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-amber-700">
                          {parseAmount(it.returned_quantity) > 0
                            ? formatQuantity(parseAmount(it.returned_quantity))
                            : '-'}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {formatPrice(parseAmount(it.unit_price))}
                        </td>
                        <td className="py-2 px-3 text-right font-bold tabular-nums text-slate-800">
                          {formatPrice(parseAmount(it.subtotal))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
