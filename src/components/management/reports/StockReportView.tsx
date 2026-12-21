import { useState, useMemo } from 'react';
import {
  Package,
  Tag,
  Layers,
  AlertTriangle,
  Search
} from 'lucide-react';
import { StockReportItem } from '../../../types/reports';
import { formatPrice, formatQuantity } from '../../../utils/format';

interface StockReportViewProps {
  data: StockReportItem[] | Record<string, any>;
  reportType: 'stock_all' | 'stock_sales' | 'stock_rentals';
}

function parsePriceValue(item: StockReportItem): number {
  const raw = item.price ?? item.unit_price ?? item.price_formatted;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (raw == null || raw === '') return 0;
  const num = parseFloat(String(raw).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(num) ? num : 0;
}

function isNoStock(val: string | number | undefined): boolean {
  if (val == null) return true;
  const s = String(val).trim().toLowerCase();
  return s === '' || s === 'no stock' || s === 'n/a';
}

function parseStockValue(val: string | number | undefined): number {
  if (isNoStock(val)) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const num = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(num) ? num : 0;
}

export function StockReportView({ data, reportType }: StockReportViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'sell' | 'rent'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const items: StockReportItem[] = useMemo(() => {
    if (Array.isArray(data)) return data;
    if (Array.isArray((data as any)?.items)) return (data as any).items;
    if (Array.isArray((data as any)?.products)) return (data as any).products;
    return [];
  }, [data]);

  const isRentalProduct = (item: StockReportItem): boolean => {
    if (item.category_type === 'rent') return true;
    if (item.category_type === 'sell') return false;
    if (item.product_type?.toLowerCase() === 'renting') return true;
    if (item.product_type?.toLowerCase() === 'selling') return false;
    return reportType === 'stock_rentals';
  };

  const getProductTypeLabel = (item: StockReportItem): string => {
    if (item.product_type) return item.product_type;
    return isRentalProduct(item) ? 'Renting' : 'Selling';
  };

  const stats = useMemo(() => {
    let sellingCount = 0;
    let rentingCount = 0;
    let trackedCount = 0;
    let untrackedCount = 0;
    let totalUnits = 0;
    let outOfStockCount = 0;

    items.forEach((item) => {
      if (isRentalProduct(item)) rentingCount += 1;
      else sellingCount += 1;

      if (isNoStock(item.current_stock)) {
        untrackedCount += 1;
      } else {
        trackedCount += 1;
        const qty = parseStockValue(item.current_stock);
        totalUnits += qty;
        if (qty <= 0) outOfStockCount += 1;
      }
    });

    return {
      sellingCount,
      rentingCount,
      trackedCount,
      untrackedCount,
      totalUnits,
      outOfStockCount
    };
  }, [items, reportType]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      if (it.category) set.add(it.category);
    });
    return Array.from(set).sort();
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const isRent = isRentalProduct(item);
      if (reportType === 'stock_all' && typeFilter !== 'all') {
        if (typeFilter === 'rent' && !isRent) return false;
        if (typeFilter === 'sell' && isRent) return false;
      }
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const typeLabel = getProductTypeLabel(item).toLowerCase();
        const match =
          (item.name || '').toLowerCase().includes(q) ||
          (item.item_number || '').toLowerCase().includes(q) ||
          (item.category || '').toLowerCase().includes(q) ||
          typeLabel.includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [items, reportType, typeFilter, categoryFilter, search]);

  return (
    <div className="space-y-6">
      {/* Row 1: Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#1a1a2e] rounded-xl p-5 border border-slate-700 text-white shadow-md">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#f5a623] uppercase tracking-wider">
              Total Products
            </span>
            <div className="p-2 bg-[#f5a623]/20 text-[#f5a623] rounded-lg">
              <Package className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl font-black text-white">
            {items.length.toLocaleString()}
          </div>
          <p className="text-xs text-slate-300 mt-1">
            {reportType === 'stock_all'
              ? `${stats.sellingCount} Selling · ${stats.rentingCount} Renting`
              : reportType === 'stock_rentals'
              ? 'Active rental products'
              : 'Active sale products'}
          </p>
        </div>

        <div className="bg-white rounded-xl p-5 border border-blue-200 shadow-sm bg-gradient-to-br from-white to-blue-50/30">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-blue-700 uppercase tracking-wider">
              {reportType === 'stock_all'
                ? 'Type Breakdown'
                : 'Stock Tracked'}
            </span>
            <div className="p-2 bg-blue-100 text-blue-700 rounded-lg">
              <Tag className="w-5 h-5" />
            </div>
          </div>
          {reportType === 'stock_all' ? (
            <>
              <div className="text-2xl font-black text-blue-800">
                {stats.sellingCount} / {stats.rentingCount}
              </div>
              <p className="text-xs text-blue-600/80 mt-1">
                Selling / Renting products
              </p>
            </>
          ) : (
            <>
              <div className="text-2xl font-black text-blue-800">
                {stats.trackedCount}
              </div>
              <p className="text-xs text-blue-600/80 mt-1">
                {stats.untrackedCount} untracked (No Stock)
              </p>
            </>
          )}
        </div>

        <div className="bg-white rounded-xl p-5 border border-emerald-200 shadow-sm bg-gradient-to-br from-white to-emerald-50/30">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
              Total Units in Stock
            </span>
            <div className="p-2 bg-emerald-100 text-emerald-700 rounded-lg">
              <Layers className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl font-black text-emerald-700">
            {formatQuantity(stats.totalUnits)}
          </div>
          <p className="text-xs text-emerald-600/80 mt-1">
            Across {stats.trackedCount} stock-tracked product
            {stats.trackedCount !== 1 ? 's' : ''}
          </p>
        </div>

        <div className="bg-white rounded-xl p-5 border border-rose-200 shadow-sm bg-gradient-to-br from-white to-rose-50/30">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-rose-700 uppercase tracking-wider">
              Out of Stock
            </span>
            <div className="p-2 bg-rose-100 text-rose-700 rounded-lg">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl font-black text-rose-700">
            {stats.outOfStockCount}
          </div>
          <p className="text-xs text-rose-600/80 mt-1">
            Tracked products with stock ≤ 0
          </p>
        </div>
      </div>

      {/* Row 2: Stock Table with Filter Toolbar */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 bg-gray-50 border-b border-gray-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <Package className="w-4 h-4 text-[#f5a623]" />
              Stock Inventory ({filteredItems.length})
            </h3>
            <p className="text-xs text-gray-500">
              Includes product prices for both sale and rental items
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 no-print">
            {reportType === 'stock_all' && (
              <select
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as 'all' | 'sell' | 'rent')
                }
                className="px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-[#f5a623] outline-none font-medium text-gray-700"
              >
                <option value="all">All Types</option>
                <option value="sell">Selling</option>
                <option value="rent">Renting</option>
              </select>
            )}

            {categories.length > 1 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-[#f5a623] outline-none font-medium text-gray-700"
              >
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search product, item no, category..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#f5a623] outline-none w-60"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/70 text-[11px] font-bold text-gray-500 uppercase tracking-wider border-b border-gray-200">
                <th className="py-3 px-4 w-10 text-center">#</th>
                <th className="py-3 px-4">Item No</th>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Price (Rs.)</th>
                <th className="py-3 px-4 text-right">Current Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-12 text-center text-xs text-gray-400"
                  >
                    No products found matching your criteria.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item, idx) => {
                  const isRent = isRentalProduct(item);
                  const typeLabel = getProductTypeLabel(item);
                  const priceVal = parsePriceValue(item);
                  const hasFormattedPrice =
                    item.price_formatted != null &&
                    String(item.price_formatted).trim() !== '';
                  const noStock = isNoStock(item.current_stock);
                  const stockNum = parseStockValue(item.current_stock);

                  return (
                    <tr
                      key={item.id ?? `${item.item_number}-${idx}`}
                      className={`${
                        idx % 2 === 1 ? 'bg-gray-50/40' : 'bg-white'
                      } hover:bg-orange-50/30 transition-colors`}
                    >
                      <td className="py-3 px-4 text-center text-xs text-gray-400 font-mono">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-gray-600 whitespace-nowrap">
                        {item.item_number || '-'}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-800">
                        {item.name}
                      </td>
                      <td className="py-3 px-4 text-xs text-gray-600">
                        {item.category || '-'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            isRent
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {typeLabel}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {hasFormattedPrice
                          ? `Rs. ${item.price_formatted}`
                          : formatPrice(priceVal)}
                        {isRent && (
                          <span className="ml-1 text-[10px] font-semibold text-blue-600">
                            /day
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {noStock ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-600">
                            No Stock
                          </span>
                        ) : (
                          <span
                            className={`font-bold tabular-nums ${
                              stockNum <= 0
                                ? 'text-rose-600'
                                : 'text-slate-800'
                            }`}
                          >
                            {formatQuantity(stockNum)}{' '}
                            {item.unit ? (
                              <span className="text-xs font-normal text-gray-500">
                                {item.unit}
                              </span>
                            ) : null}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
